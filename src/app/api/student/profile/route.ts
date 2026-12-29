import { NextRequest, NextResponse } from "next/server";
import { and, count, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, isUniqueViolation } from "@/db";
import { withSessionRls } from "@/db/rls";
import {
  institutes,
  studentReferrals,
  studentSubmissions,
} from "@/db/schema";
import {
  extractGcecCloudinaryImagePublicId,
  sanitizeFolderId,
} from "@/lib/cloudinary";
import { getServerSession } from "@/lib/demo-session";
import { formatApplicantId } from "@/lib/id-generator";
import { validatePhoneForCountry } from "@/lib/locations";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";
import {
  checkWriteBurstGuard,
  claimIdempotencyKey,
} from "@/lib/request-guards";
import { formatZodError } from "@/lib/form-errors";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

const SubjectRowSchema = z.object({
  subject: z.string().min(1),
  score: z.string().min(1),
});

const TranscriptSchema = z.object({
  name: z.string().min(1),
  sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
  mimeType: z.string().min(1),
  url: z
    .string()
    .min(1)
    .refine((val) => {
      try {
        const parsed = new URL(val);
        return (
          parsed.protocol === "https:" &&
          parsed.hostname === "res.cloudinary.com" &&
          /\/(image|raw)\/(upload|authenticated)\/.*\/gcec\/student\//i.test(
            parsed.pathname,
          )
        );
      } catch {
        return false;
      }
    }, "Document URL must be a trusted uploaded student asset."),
});

const SubjectScoringSchema = z.object({
  useScore: z.boolean(),
  maxScore: z.string().optional(),
  useGrade: z.boolean(),
  maxGrade: z.string().optional(),
});

const InterestedCourseSchema = z.object({
  masterCourseId: z.number().int().positive(),
  code: z.string().min(1).max(30),
  title: z.string().min(1).max(160),
});

const StudentProfileSchema = z.object({
  personal: z.object({
    fullName: z.string().min(2),
    dateOfBirth: z.string().min(4),
    nationality: z.string().min(2),
    passportNo: z.string().min(4),
    phone: z.string().min(6),
    photoUrl: z.string().min(1, "Please upload your profile photo."),
  }),
  interestedCourses: z
    .array(InterestedCourseSchema)
    .min(1, "Please select at least 1 course of interest.")
    .max(5, "You can select up to 5 courses of interest."),
  secondarySchool: z.object({
    institutionName: z.string().min(2),
    passingYear: z.string().min(4),
    overallCriteria: z.string().optional(),
    overallScore: z.string().min(1),
    subjectScoring: SubjectScoringSchema.optional(),
    subjects: z
      .array(SubjectRowSchema)
      .min(1, "Please add at least one secondary school subject and score"),
    transcript: TranscriptSchema,
  }),
  graduation: z
    .object({
      degreeName: z.string().min(2),
      institutionName: z.string().min(2),
      graduationYear: z.string().min(4),
      overallCriteria: z.string().optional(),
      overallScore: z.string().min(1),
      subjectScoring: SubjectScoringSchema.optional(),
      subjects: z
        .array(SubjectRowSchema)
        .min(1, "Please add at least one graduation subject and score"),
      transcript: TranscriptSchema,
    })
    .optional(),
});

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const email = session.email.trim().toLowerCase();
  const [profile] = await db
    .select()
    .from(studentSubmissions)
    .where(eq(studentSubmissions.email, email))
    .limit(1);

  if (!profile) {
    return NextResponse.json({
      profile: null,
      accountName: session.name || "",
      referrals: [],
      applicationStatus: null,
    });
  }

  const sp = req.nextUrl.searchParams;
  const section = sp.get("section");

  if (section === "referrals") {
    const { page, pageSize, offset, pattern } = parsePaginationParams(sp, {
      defaultPageSize: 10,
    });

    const baseCond = eq(studentReferrals.studentId, profile.id);
    const searchCond = pattern
      ? or(
          ilike(institutes.name, pattern),
          ilike(institutes.instituteCode, pattern),
          ilike(studentReferrals.scholarshipTitle, pattern),
          ilike(studentReferrals.status, pattern),
        )
      : undefined;
    const whereClause = searchCond ? and(baseCond, searchCond) : baseCond;

    const [[totalRow], rows] = await Promise.all([
      db
        .select({ total: count() })
        .from(studentReferrals)
        .innerJoin(institutes, eq(studentReferrals.instituteId, institutes.id))
        .where(whereClause),
      db
        .select({
          id: studentReferrals.id,
          instituteId: studentReferrals.instituteId,
          instituteName: institutes.name,
          instituteCode: institutes.instituteCode,
          courseCode: studentReferrals.courseCode,
          courseTitle: studentReferrals.courseTitle,
          scholarshipTitle: studentReferrals.scholarshipTitle,
          scholarshipPercentage: studentReferrals.scholarshipPercentage,
          status: studentReferrals.status,
          referredAt: studentReferrals.referredAt,
          offeredAt: studentReferrals.offeredAt,
          acceptedAt: studentReferrals.acceptedAt,
        })
        .from(studentReferrals)
        .innerJoin(institutes, eq(studentReferrals.instituteId, institutes.id))
        .where(whereClause)
        .orderBy(desc(studentReferrals.referredAt), desc(studentReferrals.id))
        .limit(pageSize)
        .offset(offset),
    ]);

    return NextResponse.json({
      referrals: rows,
      pagination: buildPaginationMeta(
        page,
        pageSize,
        Number(totalRow?.total ?? 0),
      ),
    });
  }

  if (section === "history") {
    const { q, page, pageSize, offset } = parsePaginationParams(sp, {
      defaultPageSize: 5,
    });

    interface MappingLike {
      key: string;
      instituteName: string;
      instituteCode: string;
      courseTitle: string;
      courseCode: string;
      scholarshipTitle: string | null;
      scholarshipPercentage: number | null;
    }
    interface HistoryEntryLike {
      appliedAt: string;
      mappings: MappingLike[];
    }

    const rawPrefs = profile.appliedPreferences as {
      history?: HistoryEntryLike[];
      mappings?: MappingLike[];
      appliedAt?: string | null;
    } | null;

    let allEntries: HistoryEntryLike[] = [];
    if (Array.isArray(rawPrefs?.history) && rawPrefs.history.length > 0) {
      allEntries = rawPrefs.history;
    } else if (
      rawPrefs?.appliedAt &&
      Array.isArray(rawPrefs?.mappings) &&
      rawPrefs.mappings.length > 0
    ) {
      allEntries = [
        { appliedAt: rawPrefs.appliedAt, mappings: rawPrefs.mappings },
      ];
    }

    const needle = q.toLowerCase();
    const filtered = needle
      ? allEntries
          .map((entry) => ({
            appliedAt: entry.appliedAt,
            mappings: entry.mappings.filter((m) =>
              [
                m.instituteName,
                m.instituteCode,
                m.courseTitle,
                m.courseCode,
                m.scholarshipTitle || "",
              ]
                .join(" ")
                .toLowerCase()
                .includes(needle),
            ),
          }))
          .filter((entry) => entry.mappings.length > 0)
      : allEntries;

    const total = filtered.length;
    const paged = filtered.slice(offset, offset + pageSize);

    return NextResponse.json({
      historyEntries: paged,
      pagination: buildPaginationMeta(page, pageSize, total),
    });
  }

  const referrals = await db
    .select({
      id: studentReferrals.id,
      instituteId: studentReferrals.instituteId,
      instituteName: institutes.name,
      instituteCode: institutes.instituteCode,
      courseCode: studentReferrals.courseCode,
      courseTitle: studentReferrals.courseTitle,
      scholarshipTitle: studentReferrals.scholarshipTitle,
      scholarshipPercentage: studentReferrals.scholarshipPercentage,
      status: studentReferrals.status,
      referredAt: studentReferrals.referredAt,
      offeredAt: studentReferrals.offeredAt,
      acceptedAt: studentReferrals.acceptedAt,
    })
    .from(studentReferrals)
    .innerJoin(institutes, eq(studentReferrals.instituteId, institutes.id))
    .where(eq(studentReferrals.studentId, profile.id))
    .orderBy(desc(studentReferrals.referredAt));

  let applicationStatus:
    | "PENDING"
    | "VERIFIED"
    | "REFERRED"
    | "OFFERED"
    | "ACCEPTED" = profile.isValidated ? "VERIFIED" : "PENDING";

  if (profile.isValidated && referrals.length > 0) {
    if (referrals.some((r) => r.status === "ACCEPTED")) {
      applicationStatus = "ACCEPTED";
    } else if (referrals.some((r) => r.status === "OFFERED")) {
      applicationStatus = "OFFERED";
    } else {
      applicationStatus = "REFERRED";
    }
  }

  return NextResponse.json({
    profile: {
      ...profile,
      reviewComment: profile.reviewRequired ? profile.reviewComment : null,
    },
    accountName: session.name || "",
    referrals,
    applicationStatus,
  });
  });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const burst = await checkWriteBurstGuard({
    key: `student-profile-post:${session.userId}`,
    maxInWindow: 5,
    windowSec: 10,
  });
  if (!burst.allowed) {
    return NextResponse.json(
      { error: "Too many concurrent submissions. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(burst.retryAfterSec) } },
    );
  }

  const idem = await claimIdempotencyKey(
    `student-profile-post:${session.userId}`,
    req.headers.get("idempotency-key"),
  );
  if (!idem.ok) {
    return NextResponse.json({ error: idem.error }, { status: 409 });
  }

  return withSessionRls(session, async () => {
const normalizedEmail = session.email.trim().toLowerCase();
  const existing = await db
    .select()
    .from(studentSubmissions)
    .where(eq(studentSubmissions.email, normalizedEmail))
    .limit(1);

  const resubmittingRecord =
    existing.length > 0 && existing[0].reviewRequired ? existing[0] : null;

  if (existing.length > 0 && !resubmittingRecord) {
    return NextResponse.json(
      { error: "Student profile already submitted." },
      { status: 409 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = StudentProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodError(parsed.error, "Invalid student form"),
      { status: 400 },
    );
  }

  const seqRes = await db.execute(
    sql`SELECT nextval('student_applicant_id_seq')::int AS seq`,
  );
  const globalSequence = Number(
    (seqRes.rows?.[0] as { seq?: number } | undefined)?.seq ?? 1,
  );

  const applicantId = formatApplicantId({
    year: 2026,
    courseCode: "GEN",
    globalSequence,
  });

  const { personal, secondarySchool, graduation, interestedCourses } = parsed.data;
  const fallbackId = sanitizeFolderId(
    session.userId || normalizedEmail.split("@")[0] || "user",
  );
  const allowedStudentPhotoPrefixes = [`gcec/student/${fallbackId}/`];
  if (resubmittingRecord?.applicantId) {
    allowedStudentPhotoPrefixes.push(
      `gcec/student/${sanitizeFolderId(resubmittingRecord.applicantId)}/`,
    );
  }
  const photoPublicId = extractGcecCloudinaryImagePublicId(
    personal.photoUrl.trim(),
  );
  if (
    !photoPublicId ||
    !allowedStudentPhotoPrefixes.some((p) =>
      photoPublicId.toLowerCase().startsWith(p.toLowerCase()),
    )
  ) {
    return NextResponse.json(
      { error: "Profile photo must belong to your own upload folder." },
      { status: 400 },
    );
  }
  const phoneCheck = validatePhoneForCountry(personal.phone, personal.nationality);
  if (!phoneCheck.valid) {
    return NextResponse.json(
      { error: phoneCheck.error || "Please enter a valid contact number for your selected country." },
      { status: 400 },
    );
  }
  const normalizedPhone = `${phoneCheck.dialCode} ${phoneCheck.formatted}`;
  const cleanedInterested = (interestedCourses ?? []).slice(0, 5);
  const secondarySubjectNames = secondarySchool.subjects.map(
    (s) => `${s.subject.trim()} (${s.score.trim()})`,
  );

  const meritCredentials: Record<string, string> = {
    secondaryOverallScore: secondarySchool.overallScore.trim(),
  };

  const educationalInfo: Record<string, string> = {
    secondarySchool: secondarySchool.institutionName.trim(),
    secondaryPassingYear: secondarySchool.passingYear.trim(),
    secondaryOverallScore: secondarySchool.overallScore.trim(),
    secondarySubjects: secondarySubjectNames.join(", "),
    secondaryTranscriptUrl: secondarySchool.transcript.url,
    secondaryTranscriptName: secondarySchool.transcript.name,
    secondaryTranscriptMime: secondarySchool.transcript.mimeType,
  };

  if (secondarySchool.overallCriteria?.trim()) {
    educationalInfo.secondaryOverallCriteria =
      secondarySchool.overallCriteria.trim();
  }
  if (secondarySchool.subjectScoring) {
    educationalInfo.secondarySubjectScoring = JSON.stringify(
      secondarySchool.subjectScoring,
    );
  }

  if (graduation) {
    const gradSubjectNames = graduation.subjects.map(
      (s) => `${s.subject.trim()} (${s.score.trim()})`,
    );
    meritCredentials.graduationDegree = graduation.degreeName.trim();
    meritCredentials.graduationOverallScore = graduation.overallScore.trim();

    educationalInfo.graduationDegree = graduation.degreeName.trim();
    educationalInfo.graduationInstitution = graduation.institutionName.trim();
    educationalInfo.graduationYear = graduation.graduationYear.trim();
    educationalInfo.graduationOverallScore = graduation.overallScore.trim();
    educationalInfo.graduationSubjects = gradSubjectNames.join(", ");
    educationalInfo.graduationTranscriptUrl = graduation.transcript.url;
    educationalInfo.graduationTranscriptName = graduation.transcript.name;
    educationalInfo.graduationTranscriptMime = graduation.transcript.mimeType;

    if (graduation.overallCriteria?.trim()) {
      educationalInfo.graduationOverallCriteria =
        graduation.overallCriteria.trim();
    }
    if (graduation.subjectScoring) {
      educationalInfo.graduationSubjectScoring = JSON.stringify(
        graduation.subjectScoring,
      );
    }
  }

  try {
    const txResult = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(studentSubmissions)
        .where(eq(studentSubmissions.email, normalizedEmail))
        .limit(1);

      if (current && !current.reviewRequired) {
        return { status: "EXISTS" as const };
      }

      if (current) {
        const prevApplied = (current.appliedPreferences ?? {}) as Record<
          string,
          unknown
        >;
        const nextAppliedPreferences = {
          ...prevApplied,
          mappings: Array.isArray(prevApplied.mappings)
            ? prevApplied.mappings
            : [],
          institutes: Array.isArray(prevApplied.institutes)
            ? prevApplied.institutes
            : [],
          courses: Array.isArray(prevApplied.courses) ? prevApplied.courses : [],
          scholarships: Array.isArray(prevApplied.scholarships)
            ? prevApplied.scholarships
            : [],
          history: Array.isArray(prevApplied.history) ? prevApplied.history : [],
          appliedAt:
            typeof prevApplied.appliedAt === "string"
              ? prevApplied.appliedAt
              : null,
          interestedCourses: cleanedInterested,
        };

        const [updated] = await tx
          .update(studentSubmissions)
          .set({
            fullName: personal.fullName.trim(),
            photoUrl: personal.photoUrl.trim(),
            isValidated: false,
            validatedAt: null,
            reviewRequired: false,
            reviewComment: null,
            reviewMarkedAt: null,
            personalInfo: {
              nationality: personal.nationality.trim(),
              passportNo: personal.passportNo.trim(),
              dateOfBirth: personal.dateOfBirth,
              phone: normalizedPhone,
              photoUrl: personal.photoUrl.trim(),
            },
            meritCredentials,
            educationalInfo,
            coursePreference:
              cleanedInterested.length > 0
                ? cleanedInterested.map((c) => c.title).join(", ")
                : current.coursePreference,
            appliedPreferences: nextAppliedPreferences,
          })
          .where(eq(studentSubmissions.id, current.id))
          .returning();

        return {
          status: "UPDATED" as const,
          profile: { ...updated, reviewComment: null },
        };
      }

      const [created] = await tx
        .insert(studentSubmissions)
        .values({
          applicantId,
          fullName: personal.fullName.trim(),
          email: normalizedEmail,
          photoUrl: personal.photoUrl.trim(),
          isValidated: false,
          reviewRequired: false,
          reviewComment: null,
          reviewMarkedAt: null,
          personalInfo: {
            nationality: personal.nationality.trim(),
            passportNo: personal.passportNo.trim(),
            dateOfBirth: personal.dateOfBirth,
            phone: normalizedPhone,
            photoUrl: personal.photoUrl.trim(),
          },
          meritCredentials,
          educationalInfo,
          coursePreference: cleanedInterested.map((c) => c.title).join(", "),
          subjectPreferences: [],
          institutePreferences: [],
          appliedPreferences: {
            mappings: [],
            institutes: [],
            courses: [],
            scholarships: [],
            interestedCourses: cleanedInterested,
            history: [],
            appliedAt: null,
          },
        })
        .returning();

      return { status: "CREATED" as const, profile: created };
    });

    if (txResult.status === "EXISTS") {
      return NextResponse.json(
        { error: "Student profile already submitted." },
        { status: 409 },
      );
    }

    return NextResponse.json({ ok: true, profile: txResult.profile });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return NextResponse.json(
        { error: "Student profile already submitted." },
        { status: 409 },
      );
    }
    throw err;
  }
  });
}

const AppliedMappingSchema = z.object({
  key: z.string().min(1),
  instituteId: z.number().int().positive(),
  instituteName: z.string().min(1),
  instituteCode: z.string().min(1),
  courseId: z.number().int().positive(),
  courseCode: z.string().min(1),
  courseTitle: z.string().min(1),
  masterCourseId: z.number().int().positive().nullable().optional(),
  scholarshipId: z.number().int().positive().nullable().optional(),
  scholarshipTitle: z.string().nullable().optional(),
  scholarshipPercentage: z.number().int().min(1).max(100).nullable().optional(),
});

const CertificationInputSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(2, "Certification title is required").max(160),
  issuer: z.string().trim().min(2, "Issuing organization is required").max(140),
  year: z.string().trim().max(20).optional().default(""),
  document: TranscriptSchema.optional().nullable(),
});

const ExtracurricularInputSchema = z.object({
  id: z.string().min(1),
  activity: z.string().trim().min(2, "Activity name is required").max(160),
  roleOrAchievement: z.string().trim().max(200).optional().default(""),
  year: z.string().trim().max(20).optional().default(""),
});

const PatchStudentSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("ACCEPT_OFFER"),
    referralId: z.number().int().positive(),
  }),
  z.object({
    action: z.literal("REJECT_OFFER"),
    referralId: z.number().int().positive(),
  }),
  z.object({
    action: z.literal("SAVE_PREFERENCES"),
    mappings: z
      .array(AppliedMappingSchema)
      .min(
        1,
        "Please add at least one complete Institute + Course preference before applying.",
      ),
  }),
  z.object({
    action: z.literal("UPDATE_PROFILE_EXTRAS"),
    certifications: z.array(CertificationInputSchema).default([]),
    extracurriculars: z.array(ExtracurricularInputSchema).default([]),
    interestedCourses: z
      .array(InterestedCourseSchema)
      .min(1, "Please select at least 1 course of interest.")
      .max(5, "You can select up to 5 courses of interest.")
      .optional(),
  }),
]);

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const body = await req.json().catch(() => null);
  const parsed = PatchStudentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodError(parsed.error, "Invalid request"),
      { status: 400 },
    );
  }

  const email = session.email.trim().toLowerCase();
  const [profile] = await db
    .select()
    .from(studentSubmissions)
    .where(eq(studentSubmissions.email, email))
    .limit(1);

  if (!profile) {
    return NextResponse.json(
      { error: "Student profile not found." },
      { status: 404 },
    );
  }

  if (parsed.data.action === "SAVE_PREFERENCES") {
    if (!profile.isValidated) {
      return NextResponse.json(
        {
          error:
            "Your profile must be approved by A2A before applying preferences.",
        },
        { status: 403 },
      );
    }

    const acceptedRefs = await db
      .select({ id: studentReferrals.id })
      .from(studentReferrals)
      .where(
        and(
          eq(studentReferrals.studentId, profile.id),
          eq(studentReferrals.status, "ACCEPTED"),
        ),
      )
      .limit(1);

    if (acceptedRefs.length > 0) {
      return NextResponse.json(
        { error: "Preferences are locked after accepting an admission offer." },
        { status: 400 },
      );
    }

    const { mappings } = parsed.data;

    const instMap = new Map<
      number,
      { id: number; instituteCode: string; name: string }
    >();
    const courseMap = new Map<
      string,
      {
        key: string;
        courseId: number;
        masterCourseId?: number | null;
        code: string;
        title: string;
        instituteName: string;
        instituteCode: string;
      }
    >();
    const schMap = new Map<
      number,
      { id: number; title: string; percentage: number }
    >();

    for (const m of mappings) {
      if (!instMap.has(m.instituteId)) {
        instMap.set(m.instituteId, {
          id: m.instituteId,
          instituteCode: m.instituteCode,
          name: m.instituteName,
        });
      }
      const cKey = `inst-course-${m.courseId}`;
      if (!courseMap.has(cKey)) {
        courseMap.set(cKey, {
          key: cKey,
          courseId: m.courseId,
          masterCourseId: m.masterCourseId ?? null,
          code: m.courseCode,
          title: m.courseTitle,
          instituteName: m.instituteName,
          instituteCode: m.instituteCode,
        });
      }
      if (
        m.scholarshipId &&
        m.scholarshipTitle &&
        typeof m.scholarshipPercentage === "number" &&
        !schMap.has(m.scholarshipId)
      ) {
        schMap.set(m.scholarshipId, {
          id: m.scholarshipId,
          title: m.scholarshipTitle,
          percentage: m.scholarshipPercentage,
        });
      }
    }

    const instList = Array.from(instMap.values());
    const courseList = Array.from(courseMap.values());
    const schList = Array.from(schMap.values());

    const nowIso = new Date().toISOString();
    const prevApplied = (profile.appliedPreferences ?? {}) as {
      history?: { appliedAt: string; mappings: typeof mappings }[];
      interestedCourses?: unknown[];
    };
    const prevHistory = Array.isArray(prevApplied.history)
      ? prevApplied.history
      : [];
    const nextHistory = [{ appliedAt: nowIso, mappings }, ...prevHistory].slice(
      0,
      20,
    );

    const appliedPreferences = {
      mappings,
      institutes: instList,
      courses: courseList,
      scholarships: schList,
      interestedCourses: Array.isArray(prevApplied.interestedCourses)
        ? prevApplied.interestedCourses
        : [],
      history: nextHistory,
      appliedAt: nowIso,
    };

    const uniqueCourseTitles = Array.from(
      new Set(mappings.map((m) => m.courseTitle)),
    );
    const uniqueInstLabels = instList.map(
      (i) => `${i.name} (${i.instituteCode})`,
    );

    const [updated] = await db
      .update(studentSubmissions)
      .set({
        appliedPreferences,
        coursePreference: uniqueCourseTitles.join(", "),
        institutePreferences: uniqueInstLabels,
      })
      .where(eq(studentSubmissions.id, profile.id))
      .returning();

    return NextResponse.json({ ok: true, profile: updated });
  }

  if (parsed.data.action === "UPDATE_PROFILE_EXTRAS") {
    const existingRefs = await db
      .select({ id: studentReferrals.id })
      .from(studentReferrals)
      .where(eq(studentReferrals.studentId, profile.id))
      .limit(1);

    if (existingRefs.length > 0 || profile.referredInstituteId !== null) {
      return NextResponse.json(
        {
          error:
            "Your profile is frozen because you have already been referred to an institute.",
        },
        { status: 403 },
      );
    }

    const existingMerit =
      profile.meritCredentials && typeof profile.meritCredentials === "object"
        ? (profile.meritCredentials as Record<string, unknown>)
        : {};

    const prevCerts = Array.isArray(existingMerit.certifications)
      ? existingMerit.certifications
      : [];
    const prevExtras = Array.isArray(existingMerit.extracurriculars)
      ? existingMerit.extracurriculars
      : [];
    const credentialsChanged =
      JSON.stringify(prevCerts) !== JSON.stringify(parsed.data.certifications) ||
      JSON.stringify(prevExtras) !== JSON.stringify(parsed.data.extracurriculars);

    const nextMerit = {
      ...existingMerit,
      certifications: parsed.data.certifications,
      extracurriculars: parsed.data.extracurriculars,
    };

    const existingApplied =
      profile.appliedPreferences &&
      typeof profile.appliedPreferences === "object"
        ? (profile.appliedPreferences as Record<string, unknown>)
        : {};

    const updatePayload: {
      meritCredentials: Record<string, unknown>;
      appliedPreferences?: Record<string, unknown>;
      coursePreference?: string;
      isValidated?: boolean;
      validatedAt?: Date | null;
    } = {
      meritCredentials: nextMerit,
    };

    if (profile.isValidated && credentialsChanged) {
      updatePayload.isValidated = false;
      updatePayload.validatedAt = null;
    }

    if (parsed.data.interestedCourses) {
      const cleaned = parsed.data.interestedCourses.slice(0, 5);
      updatePayload.appliedPreferences = {
        ...existingApplied,
        interestedCourses: cleaned,
      };
      updatePayload.coursePreference = cleaned.map((c) => c.title).join(", ");
    }

    const [updated] = await db
      .update(studentSubmissions)
      .set(updatePayload)
      .where(eq(studentSubmissions.id, profile.id))
      .returning();

    return NextResponse.json({
      ok: true,
      profile: updated,
      approvalReset: Boolean(profile.isValidated && credentialsChanged),
    });
  }

  if (parsed.data.action === "REJECT_OFFER") {
    const [rejected] = await db
      .update(studentReferrals)
      .set({
        status: "DECLINED",
      })
      .where(
        and(
          eq(studentReferrals.id, parsed.data.referralId),
          eq(studentReferrals.studentId, profile.id),
          eq(studentReferrals.status, "OFFERED"),
        ),
      )
      .returning();

    if (!rejected) {
      return NextResponse.json(
        { error: "Pending offer not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({ ok: true, referral: rejected });
  }

  const { referralId } = parsed.data;
  try {
    const acceptResult = await db.transaction(async (tx) => {
      const [alreadyAccepted] = await tx
        .select({ id: studentReferrals.id })
        .from(studentReferrals)
        .where(
          and(
            eq(studentReferrals.studentId, profile.id),
            eq(studentReferrals.status, "ACCEPTED"),
          ),
        )
        .limit(1);

      if (alreadyAccepted) {
        return { status: "ALREADY_ACCEPTED" as const };
      }

      const [accepted] = await tx
        .update(studentReferrals)
        .set({
          status: "ACCEPTED",
          acceptedAt: new Date(),
        })
        .where(
          and(
            eq(studentReferrals.id, referralId),
            eq(studentReferrals.studentId, profile.id),
            eq(studentReferrals.status, "OFFERED"),
          ),
        )
        .returning();

      if (!accepted) {
        return { status: "NOT_FOUND" as const };
      }

      // Offer acceptance automatically declines all other pending offers for this student
      // and returns `autoRejectedCount` so the UI can inform the student.
      const declinedOthers = await tx
        .update(studentReferrals)
        .set({ status: "DECLINED" })
        .where(
          and(
            eq(studentReferrals.studentId, profile.id),
            eq(studentReferrals.status, "OFFERED"),
            ne(studentReferrals.id, accepted.id),
          ),
        )
        .returning({ id: studentReferrals.id });

      return {
        status: "ACCEPTED" as const,
        referral: accepted,
        autoRejectedCount: declinedOthers.length,
      };
    });

    if (acceptResult.status === "ALREADY_ACCEPTED") {
      return NextResponse.json(
        { error: "You have already accepted an admission offer." },
        { status: 409 },
      );
    }

    if (acceptResult.status === "NOT_FOUND") {
      return NextResponse.json(
        { error: "No pending admission offer found to accept." },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ok: true,
      referral: acceptResult.referral,
      autoRejectedCount: acceptResult.autoRejectedCount,
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return NextResponse.json(
        { error: "You have already accepted an admission offer." },
        { status: 409 },
      );
    }
    throw err;
  }
  });
}
