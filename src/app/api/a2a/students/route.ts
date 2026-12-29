import { NextRequest, NextResponse } from "next/server";
import {
  and,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNotNull,
  or,
} from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withRlsContext, withSessionRls } from "@/db/rls";
import {
  a2aDepartments,
  courses,
  institutes,
  scholarships,
  studentReferrals,
  studentSubmissions,
  users,
} from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { recordA2AActivity, resolveA2AContext } from "@/lib/a2a-rbac";
import { sendBrevoRegistrationReminderEmail } from "@/lib/otp";
import { consumeRateLimit } from "@/lib/rate-limit";
import {
  checkWriteBurstGuard,
  claimIdempotencyKey,
} from "@/lib/request-guards";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";
import { formatZodError } from "@/lib/form-errors";

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveA2AContext(session.email);
  if (!ctx.isSuperAdmin && !ctx.permissions.students.view) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Enforce geographic/country scoping for non-Super-Admin officers assigned to
  // departments with a specific `regionOrCountryScope` (e.g., Mission / Zonal desks).
  let allowedRegionTokens: string[] = [];
  if (!ctx.isSuperAdmin && ctx.scopedDepartmentIds.length > 0) {
    const deptRows = await db
      .select({ regionOrCountryScope: a2aDepartments.regionOrCountryScope })
      .from(a2aDepartments)
      .where(inArray(a2aDepartments.id, ctx.scopedDepartmentIds));
    const tokens = new Set<string>();
    for (const row of deptRows) {
      const raw = row.regionOrCountryScope?.trim();
      if (!raw) continue;
      for (const part of raw.split(",")) {
        const cleaned = part.trim().toLowerCase();
        if (cleaned && cleaned !== "all" && cleaned !== "global") {
          tokens.add(cleaned);
        }
      }
    }
    allowedRegionTokens = Array.from(tokens);
  }

  const matchesRegionScope = (personalInfo: unknown): boolean => {
    if (allowedRegionTokens.length === 0) return true;
    const info =
      personalInfo && typeof personalInfo === "object"
        ? (personalInfo as Record<string, unknown>)
        : {};
    const nationality = String(info.nationality ?? "").trim().toLowerCase();
    const country = String(info.country ?? "").trim().toLowerCase();
    return allowedRegionTokens.some(
      (token) =>
        (nationality && nationality.includes(token)) ||
        (country && country.includes(token)),
    );
  };

  const statusParam = req.nextUrl.searchParams.get("status")?.toUpperCase();
  const usePaginatedMode =
    statusParam === "PENDING" || statusParam === "VALIDATED";

  const rawValidatedInstitutes = await db
    .select({
      id: institutes.id,
      instituteCode: institutes.instituteCode,
      name: institutes.name,
    })
    .from(institutes)
    .where(eq(institutes.validationStatus, "VALIDATED"));

  const activeCourseRows = await db
    .select({
      id: courses.id,
      instituteId: courses.instituteId,
      masterCourseId: courses.masterCourseId,
      courseId: courses.courseId,
      title: courses.title,
    })
    .from(courses)
    .where(and(eq(courses.isActive, true), isNotNull(courses.masterCourseId)));

  const offeredMap = new Map<number, Set<number>>();
  const offeredCoursesMap = new Map<
    number,
    {
      id: number;
      courseId: string;
      title: string;
      masterCourseId: number | null;
    }[]
  >();
  for (const row of activeCourseRows) {
    if (row.masterCourseId === null) continue;
    let set = offeredMap.get(row.instituteId);
    if (!set) {
      set = new Set<number>();
      offeredMap.set(row.instituteId, set);
    }
    set.add(row.masterCourseId);

    const list = offeredCoursesMap.get(row.instituteId) ?? [];
    list.push({
      id: row.id,
      courseId: row.courseId,
      title: row.title,
      masterCourseId: row.masterCourseId,
    });
    offeredCoursesMap.set(row.instituteId, list);
  }

  const validatedInstitutes = rawValidatedInstitutes.map((inst) => ({
    ...inst,
    offeredMasterCourseIds: Array.from(offeredMap.get(inst.id) ?? []),
    offeredCourses: offeredCoursesMap.get(inst.id) ?? [],
  }));

  const publishedScholarships = await db
    .select()
    .from(scholarships)
    .where(eq(scholarships.isPublished, true))
    .orderBy(desc(scholarships.createdAt));

  const instMap = new Map(validatedInstitutes.map((i) => [i.id, i]));

  async function fetchSignedUpOnlyApplicants() {
    const [applicantUsers, submittedEmailsRows] = await Promise.all([
      withRlsContext({ mode: "auth_system" }, (tx) =>
        tx
          .select({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            phone: users.phone,
            createdAt: users.createdAt,
          })
          .from(users)
          .where(
            and(
              eq(users.userCategory, "APPLICANT"),
              eq(users.isActive, true),
            ),
          )
          .orderBy(desc(users.createdAt), desc(users.id)),
      ),
      db
        .select({ email: studentSubmissions.email })
        .from(studentSubmissions),
    ]);

    const submittedEmails = new Set(
      submittedEmailsRows.map((r) => r.email.trim().toLowerCase()),
    );

    return applicantUsers
      .filter((u) => !submittedEmails.has(u.email.trim().toLowerCase()))
      .map((u) => ({
        id: -u.id,
        userId: u.id,
        applicantId: "Not submitted",
        fullName: u.fullName,
        email: u.email,
        photoUrl: null as string | null,
        isValidated: false,
        validatedAt: null as Date | null,
        reviewRequired: false,
        reviewComment: null as string | null,
        reviewMarkedAt: null as Date | null,
        personalInfo: { phone: u.phone ?? "" },
        meritCredentials: {},
        educationalInfo: {},
        coursePreference: "",
        subjectPreferences: [] as string[],
        institutePreferences: [] as string[],
        appliedPreferences: {
          mappings: [] as unknown[],
          institutes: [] as unknown[],
          courses: [] as unknown[],
          scholarships: [] as unknown[],
          interestedCourses: [] as unknown[],
          appliedAt: null as string | null,
        },
        referredInstituteId: null as number | null,
        referredAt: null as Date | null,
        referrals: [],
        createdAt: u.createdAt,
        applicationStatus: "SIGNED_UP" as const,
        isSignedUpOnly: true,
      }));
  }

  function enrichStudents(
    rows: (typeof studentSubmissions.$inferSelect)[],
    refsList: {
      id: number;
      studentId: number;
      instituteId: number;
      instituteName: string;
      instituteCode: string;
      courseId: number | null;
      courseCode: string | null;
      courseTitle: string | null;
      scholarshipId: number | null;
      scholarshipTitle: string | null;
      scholarshipPercentage: number | null;
      status: string;
      referredAt: Date;
      offeredAt: Date | null;
      acceptedAt: Date | null;
    }[],
  ) {
    const referralsByStudent = new Map<number, typeof refsList>();
    for (const ref of refsList) {
      const list = referralsByStudent.get(ref.studentId) ?? [];
      list.push(ref);
      referralsByStudent.set(ref.studentId, list);
    }

    return rows.map((s) => {
      const refs = [...(referralsByStudent.get(s.id) ?? [])];
      if (
        s.referredInstituteId &&
        !refs.some((r) => r.instituteId === s.referredInstituteId)
      ) {
        const inst = instMap.get(s.referredInstituteId);
        if (inst) {
          refs.push({
            id: -s.id,
            studentId: s.id,
            instituteId: inst.id,
            instituteName: inst.name,
            instituteCode: inst.instituteCode,
            courseId: null,
            courseCode: null,
            courseTitle: null,
            scholarshipId: null,
            scholarshipTitle: null,
            scholarshipPercentage: null,
            status: "REFERRED",
            referredAt: s.referredAt ?? s.createdAt,
            offeredAt: null,
            acceptedAt: null,
          });
        }
      }

      let applicationStatus:
        | "PENDING"
        | "VERIFIED"
        | "REFERRED"
        | "OFFERED"
        | "ACCEPTED" = s.isValidated ? "VERIFIED" : "PENDING";

      if (s.isValidated && refs.length > 0) {
        if (refs.some((r) => r.status === "ACCEPTED")) {
          applicationStatus = "ACCEPTED";
        } else if (refs.some((r) => r.status === "OFFERED")) {
          applicationStatus = "OFFERED";
        } else {
          applicationStatus = "REFERRED";
        }
      }

      const rawPrefs = s.appliedPreferences as
        | {
            mappings?: unknown[];
            institutes?: unknown[];
            courses?: unknown[];
            scholarships?: unknown[];
            interestedCourses?: unknown[];
            appliedAt?: string | null;
          }
        | null
        | undefined;

      return {
        ...s,
        appliedPreferences: {
          mappings: Array.isArray(rawPrefs?.mappings) ? rawPrefs.mappings : [],
          institutes: Array.isArray(rawPrefs?.institutes)
            ? rawPrefs.institutes
            : [],
          courses: Array.isArray(rawPrefs?.courses) ? rawPrefs.courses : [],
          scholarships: Array.isArray(rawPrefs?.scholarships)
            ? rawPrefs.scholarships
            : [],
          interestedCourses: Array.isArray(rawPrefs?.interestedCourses)
            ? rawPrefs.interestedCourses
            : [],
          appliedAt:
            typeof rawPrefs?.appliedAt === "string" ? rawPrefs.appliedAt : null,
        },
        referrals: refs,
        applicationStatus,
      };
    });
  }

  if (usePaginatedMode) {
    const { page, pageSize, offset, pattern } = parsePaginationParams(
      req.nextUrl.searchParams,
      { defaultPageSize: 10 },
    );

    const statusCond = eq(
      studentSubmissions.isValidated,
      statusParam === "VALIDATED",
    );

    const searchCond = pattern
      ? or(
          ilike(studentSubmissions.fullName, pattern),
          ilike(studentSubmissions.applicantId, pattern),
          ilike(studentSubmissions.email, pattern),
          ilike(studentSubmissions.coursePreference, pattern),
          exists(
            db
              .select({ one: studentReferrals.id })
              .from(studentReferrals)
              .innerJoin(
                institutes,
                eq(studentReferrals.instituteId, institutes.id),
              )
              .where(
                and(
                  eq(studentReferrals.studentId, studentSubmissions.id),
                  or(
                    ilike(institutes.name, pattern),
                    ilike(institutes.instituteCode, pattern),
                    ilike(studentReferrals.scholarshipTitle, pattern),
                    ilike(studentReferrals.status, pattern),
                  ),
                ),
              ),
          ),
        )
      : undefined;

    const whereClause = searchCond ? and(statusCond, searchCond) : statusCond;
    const signedUpAll = await fetchSignedUpOnlyApplicants();

    if (statusParam === "PENDING") {
      const qRaw = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
      const filteredSignedUp = qRaw
        ? signedUpAll.filter(
            (u) =>
              u.fullName.toLowerCase().includes(qRaw) ||
              u.email.toLowerCase().includes(qRaw) ||
              "signed-up".includes(qRaw) ||
              "signed up".includes(qRaw),
          )
        : signedUpAll;

      const [[pendingRow], [validatedRow], allPendingRows] = await Promise.all([
        db
          .select({ total: count() })
          .from(studentSubmissions)
          .where(eq(studentSubmissions.isValidated, false)),
        db
          .select({ total: count() })
          .from(studentSubmissions)
          .where(eq(studentSubmissions.isValidated, true)),
        db
          .select()
          .from(studentSubmissions)
          .where(whereClause)
          .orderBy(desc(studentSubmissions.createdAt), desc(studentSubmissions.id)),
      ]);

      type PendingEntry =
        | { kind: "SUBMISSION"; createdAtMs: number; id: number; row: typeof studentSubmissions.$inferSelect }
        | { kind: "SIGNUP"; createdAtMs: number; id: number; row: (typeof signedUpAll)[number] };

      const combined: PendingEntry[] = [
        ...allPendingRows.map((row) => ({
          kind: "SUBMISSION" as const,
          createdAtMs: new Date(row.createdAt).getTime(),
          id: row.id,
          row,
        })),
        ...filteredSignedUp.map((row) => ({
          kind: "SIGNUP" as const,
          createdAtMs: new Date(row.createdAt).getTime(),
          id: row.id,
          row,
        })),
      ].sort((a, b) => b.createdAtMs - a.createdAtMs || b.id - a.id);

      const pageSlice = combined.slice(offset, offset + pageSize);
      const pageSubRows = pageSlice
        .filter((e): e is Extract<PendingEntry, { kind: "SUBMISSION" }> => e.kind === "SUBMISSION")
        .map((e) => e.row);

      const pageIds = pageSubRows.map((s) => s.id);
      const pageReferrals =
        pageIds.length > 0
          ? await db
              .select({
                id: studentReferrals.id,
                studentId: studentReferrals.studentId,
                instituteId: studentReferrals.instituteId,
                instituteName: institutes.name,
                instituteCode: institutes.instituteCode,
                courseId: studentReferrals.courseId,
                courseCode: studentReferrals.courseCode,
                courseTitle: studentReferrals.courseTitle,
                scholarshipId: studentReferrals.scholarshipId,
                scholarshipTitle: studentReferrals.scholarshipTitle,
                scholarshipPercentage: studentReferrals.scholarshipPercentage,
                status: studentReferrals.status,
                referredAt: studentReferrals.referredAt,
                offeredAt: studentReferrals.offeredAt,
                acceptedAt: studentReferrals.acceptedAt,
              })
              .from(studentReferrals)
              .innerJoin(
                institutes,
                eq(studentReferrals.instituteId, institutes.id),
              )
              .where(inArray(studentReferrals.studentId, pageIds))
              .orderBy(desc(studentReferrals.referredAt))
          : [];

      const enrichedSubById = new Map(
        enrichStudents(pageSubRows, pageReferrals).map((s) => [s.id, s]),
      );

      const pageItems = pageSlice.map((e) =>
        e.kind === "SUBMISSION" ? enrichedSubById.get(e.id)! : e.row,
      );

      return NextResponse.json({
        students: pageItems,
        pagination: buildPaginationMeta(page, pageSize, combined.length),
        counts: {
          applications: Number(pendingRow?.total ?? 0) + signedUpAll.length,
          verified: Number(validatedRow?.total ?? 0),
        },
        validatedInstitutes,
        scholarships: publishedScholarships,
      });
    }

    const [[totalRow], [pendingRow], [validatedRow], pageRows] =
      await Promise.all([
        db
          .select({ total: count() })
          .from(studentSubmissions)
          .where(whereClause),
        db
          .select({ total: count() })
          .from(studentSubmissions)
          .where(eq(studentSubmissions.isValidated, false)),
        db
          .select({ total: count() })
          .from(studentSubmissions)
          .where(eq(studentSubmissions.isValidated, true)),
        db
          .select()
          .from(studentSubmissions)
          .where(whereClause)
          .orderBy(desc(studentSubmissions.createdAt), desc(studentSubmissions.id))
          .limit(pageSize)
          .offset(offset),
      ]);

    const pageIds = pageRows.map((s) => s.id);
    const pageReferrals =
      pageIds.length > 0
        ? await db
            .select({
              id: studentReferrals.id,
              studentId: studentReferrals.studentId,
              instituteId: studentReferrals.instituteId,
              instituteName: institutes.name,
              instituteCode: institutes.instituteCode,
              courseId: studentReferrals.courseId,
              courseCode: studentReferrals.courseCode,
              courseTitle: studentReferrals.courseTitle,
              scholarshipId: studentReferrals.scholarshipId,
              scholarshipTitle: studentReferrals.scholarshipTitle,
              scholarshipPercentage: studentReferrals.scholarshipPercentage,
              status: studentReferrals.status,
              referredAt: studentReferrals.referredAt,
              offeredAt: studentReferrals.offeredAt,
              acceptedAt: studentReferrals.acceptedAt,
            })
            .from(studentReferrals)
            .innerJoin(
              institutes,
              eq(studentReferrals.instituteId, institutes.id),
            )
            .where(inArray(studentReferrals.studentId, pageIds))
            .orderBy(desc(studentReferrals.referredAt))
        : [];

    const total = Number(totalRow?.total ?? 0);
    return NextResponse.json({
      students: enrichStudents(pageRows, pageReferrals),
      pagination: buildPaginationMeta(page, pageSize, total),
      counts: {
        applications: Number(pendingRow?.total ?? 0) + signedUpAll.length,
        verified: Number(validatedRow?.total ?? 0),
      },
      validatedInstitutes,
      scholarships: publishedScholarships,
    });
  }

  const signedUpAll = await fetchSignedUpOnlyApplicants();
  const allStudents = await db
    .select()
    .from(studentSubmissions)
    .orderBy(desc(studentSubmissions.createdAt), desc(studentSubmissions.id));
  const allReferrals = await db
    .select({
      id: studentReferrals.id,
      studentId: studentReferrals.studentId,
      instituteId: studentReferrals.instituteId,
      instituteName: institutes.name,
      instituteCode: institutes.instituteCode,
      courseId: studentReferrals.courseId,
      courseCode: studentReferrals.courseCode,
      courseTitle: studentReferrals.courseTitle,
      scholarshipId: studentReferrals.scholarshipId,
      scholarshipTitle: studentReferrals.scholarshipTitle,
      scholarshipPercentage: studentReferrals.scholarshipPercentage,
      status: studentReferrals.status,
      referredAt: studentReferrals.referredAt,
      offeredAt: studentReferrals.offeredAt,
      acceptedAt: studentReferrals.acceptedAt,
    })
    .from(studentReferrals)
    .innerJoin(institutes, eq(studentReferrals.instituteId, institutes.id))
    .orderBy(desc(studentReferrals.referredAt));

  const enriched = enrichStudents(allStudents, allReferrals).filter((s) =>
    matchesRegionScope(s.personalInfo),
  );
  return NextResponse.json({
    pending: [
      ...enriched.filter((s) => !s.isValidated),
      ...signedUpAll,
    ].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    ),
    validated: enriched.filter((s) => s.isValidated),
    validatedInstitutes,
    scholarships: publishedScholarships,
  });
  });
}

const ActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("NOTIFY_SIGNUP"),
    userId: z.number().int().positive(),
  }),
  z.object({
    action: z.literal("VALIDATE"),
    studentId: z.number().int().positive(),
  }),
  z.object({
    action: z.literal("MARK_REVIEW"),
    studentId: z.number().int().positive(),
    comment: z
      .string()
      .trim()
      .min(3, "Please provide a review comment for re-application.")
      .max(2000),
  }),
  z.object({
    action: z.literal("REFER"),
    studentId: z.number().int().positive(),
    instituteIds: z.array(z.number().int().positive()).min(1).optional(),
    instituteId: z.number().int().positive().optional(),
    scholarshipId: z.number().int().positive().nullable().optional(),
    courseByInstitute: z
      .record(z.string(), z.number().int().positive())
      .optional(),
    confirmDuplicateMapping: z.boolean().optional(),
    reReferNote: z.string().trim().max(1000).optional(),
  }),
]);

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.portal !== "A2A") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withSessionRls(session, async () => {
const ctx = await resolveA2AContext(session.email);
  if (!ctx.isSuperAdmin && !ctx.permissions.students.manage) {
    return NextResponse.json(
      { error: "You do not have permission to manage students." },
      { status: 403 },
    );
  }

  const burst = await checkWriteBurstGuard({
    key: `a2a-students-patch:${session.userId}`,
    maxInWindow: 8,
    windowSec: 10,
  });
  if (!burst.allowed) {
    return NextResponse.json(
      { error: "Too many concurrent requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(burst.retryAfterSec) } },
    );
  }

  const idem = await claimIdempotencyKey(
    `a2a-students:${session.userId}`,
    req.headers.get("idempotency-key"),
  );
  if (!idem.ok) {
    return NextResponse.json({ error: idem.error }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  const parsed = ActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      formatZodError(parsed.error, "Invalid action payload"),
      { status: 400 },
    );
  }

  if (parsed.data.action === "NOTIFY_SIGNUP") {
    const targetUserId = parsed.data.userId;
    const cooldown = await consumeRateLimit({
      key: `notify-signup:${targetUserId}`,
      maxAttempts: 1,
      windowSec: 300,
      lockoutSec: 300,
    });
    if (!cooldown.allowed) {
      return NextResponse.json(
        {
          error: `A reminder email was already sent recently. Please wait ${cooldown.retryAfterSec}s before notifying again.`,
        },
        { status: 429, headers: { "Retry-After": String(cooldown.retryAfterSec) } },
      );
    }

    const [targetUser] = await withRlsContext({ mode: "auth_system" }, (tx) =>
      tx
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
        })
        .from(users)
        .where(
          and(
            eq(users.id, targetUserId),
            eq(users.userCategory, "APPLICANT"),
            eq(users.isActive, true),
          ),
        )
        .limit(1),
    );

    if (!targetUser) {
      return NextResponse.json(
        { error: "Signed-up student not found." },
        { status: 404 },
      );
    }

    const normalizedEmail = targetUser.email.trim().toLowerCase();
    const [existingSub] = await db
      .select({ id: studentSubmissions.id })
      .from(studentSubmissions)
      .where(eq(studentSubmissions.email, normalizedEmail))
      .limit(1);

    if (existingSub) {
      return NextResponse.json(
        { error: "This student has already submitted their application." },
        { status: 409 },
      );
    }

    const mailRes = await sendBrevoRegistrationReminderEmail(targetUser.email, {
      recipientName: targetUser.fullName,
      recipientEmail: targetUser.email,
      portalUrl: req.nextUrl.origin,
    });

    if (!mailRes.sent) {
      return NextResponse.json(
        { error: mailRes.reason || "Unable to send reminder email." },
        { status: 502 },
      );
    }

    await recordA2AActivity({
      actorEmail: session.email,
      actorName: ctx.staff?.fullName ?? session.name,
      actorStaffCode: ctx.staff?.staffCode ?? null,
      action: "STUDENT_SIGNUP_NOTIFIED",
      entityType: "STUDENT",
      entityLabel: `${targetUser.fullName} (${targetUser.email})`,
      departmentId: null,
      details: "Sent registration completion reminder email to signed-up student",
    });

    return NextResponse.json({
      ok: true,
      message: `Reminder email sent to ${targetUser.email}.`,
    });
  }

  if (parsed.data.action === "VALIDATE") {
    const [updated] = await db
      .update(studentSubmissions)
      .set({
        isValidated: true,
        validatedAt: new Date(),
        reviewRequired: false,
        reviewComment: null,
        reviewMarkedAt: null,
      })
      .where(eq(studentSubmissions.id, parsed.data.studentId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    await recordA2AActivity({
      actorEmail: session.email,
      actorName: ctx.staff?.fullName ?? session.name,
      actorStaffCode: ctx.staff?.staffCode ?? null,
      action: "STUDENT_VERIFIED",
      entityType: "STUDENT",
      entityLabel: `${updated.fullName} (${updated.applicantId})`,
      departmentId: null,
      details: "Approved student application and credentials",
    });

    return NextResponse.json({ ok: true, student: updated });
  }

  if (parsed.data.action === "MARK_REVIEW") {
    const [updated] = await db
      .update(studentSubmissions)
      .set({
        isValidated: false,
        validatedAt: null,
        reviewRequired: true,
        reviewComment: parsed.data.comment,
        reviewMarkedAt: new Date(),
      })
      .where(eq(studentSubmissions.id, parsed.data.studentId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    await recordA2AActivity({
      actorEmail: session.email,
      actorName: ctx.staff?.fullName ?? session.name,
      actorStaffCode: ctx.staff?.staffCode ?? null,
      action: "STUDENT_MARKED_FOR_REVIEW",
      entityType: "STUDENT",
      entityLabel: `${updated.fullName} (${updated.applicantId})`,
      departmentId: null,
      details: `Marked for review / re-application: ${parsed.data.comment}`,
    });

    return NextResponse.json({ ok: true, student: updated });
  }

  const targetIds =
    parsed.data.instituteIds && parsed.data.instituteIds.length > 0
      ? parsed.data.instituteIds
      : parsed.data.instituteId
        ? [parsed.data.instituteId]
        : [];

  if (targetIds.length === 0) {
    return NextResponse.json(
      { error: "Select at least one validated institute to refer." },
      { status: 400 },
    );
  }

  const [student] = await db
    .select()
    .from(studentSubmissions)
    .where(eq(studentSubmissions.id, parsed.data.studentId))
    .limit(1);

  if (!student || !student.isValidated) {
    return NextResponse.json(
      { error: "Student must be verified before referral." },
      { status: 400 },
    );
  }

  const targetInsts = await db
    .select()
    .from(institutes)
    .where(
      and(
        inArray(institutes.id, targetIds),
        eq(institutes.validationStatus, "VALIDATED"),
      ),
    );

  if (targetInsts.length === 0) {
    return NextResponse.json(
      { error: "No validated target institutes found." },
      { status: 400 },
    );
  }

  let scholarshipRow: typeof scholarships.$inferSelect | null = null;
  if (parsed.data.scholarshipId) {
    const [found] = await db
      .select()
      .from(scholarships)
      .where(eq(scholarships.id, parsed.data.scholarshipId))
      .limit(1);
    if (!found) {
      return NextResponse.json(
        { error: "Selected scholarship not found." },
        { status: 400 },
      );
    }
    scholarshipRow = found;
  }

  const activeInstCourses = await db
    .select({
      id: courses.id,
      instituteId: courses.instituteId,
      courseId: courses.courseId,
      title: courses.title,
    })
    .from(courses)
    .where(and(inArray(courses.instituteId, targetIds), eq(courses.isActive, true)));

  const coursesByInstId = new Map<number, typeof activeInstCourses>();
  for (const c of activeInstCourses) {
    const list = coursesByInstId.get(c.instituteId) ?? [];
    list.push(c);
    coursesByInstId.set(c.instituteId, list);
  }

  const existingReferrals = await db
    .select()
    .from(studentReferrals)
    .where(
      and(
        eq(studentReferrals.studentId, student.id),
        inArray(
          studentReferrals.instituteId,
          targetInsts.map((i) => i.id),
        ),
      ),
    );
  const existingByInstId = new Map<
    number,
    (typeof existingReferrals)[number]
  >();
  for (const ref of existingReferrals) {
    existingByInstId.set(ref.instituteId, ref);
  }

  const chosenCoursesLog: string[] = [];
  const plannedReferrals: {
    inst: (typeof targetInsts)[number];
    chosenCourse: (typeof activeInstCourses)[number] | null;
  }[] = [];
  const duplicateMappings: {
    instituteId: number;
    instituteName: string;
    instituteCode: string;
    courseTitle: string;
    scholarshipTitle: string | null;
    scholarshipPercentage: number | null;
    previousStatus: string;
  }[] = [];

  for (const inst of targetInsts) {
    const instCourses = coursesByInstId.get(inst.id) ?? [];
    const requestedCourseId = parsed.data.courseByInstitute?.[String(inst.id)];
    let chosenCourse: (typeof activeInstCourses)[number] | null = null;

    if (requestedCourseId) {
      const found = instCourses.find((c) => c.id === requestedCourseId);
      if (!found) {
        return NextResponse.json(
          { error: `Selected course does not belong to ${inst.name}.` },
          { status: 400 },
        );
      }
      chosenCourse = found;
    } else if (instCourses.length > 1) {
      return NextResponse.json(
        {
          error: `Please select a course for ${inst.name} before referring.`,
        },
        { status: 400 },
      );
    } else if (instCourses.length === 1) {
      chosenCourse = instCourses[0];
    }

    const existing = existingByInstId.get(inst.id);

    if (
      existing &&
      (existing.status === "ACCEPTED" ||
        ((existing.courseId ?? null) === (chosenCourse?.id ?? null) &&
          (existing.scholarshipId ?? null) === (scholarshipRow?.id ?? null)))
    ) {
      duplicateMappings.push({
        instituteId: inst.id,
        instituteName: inst.name,
        instituteCode: inst.instituteCode,
        courseTitle: chosenCourse?.title ?? "General / Unspecified Course",
        scholarshipTitle: scholarshipRow?.title ?? null,
        scholarshipPercentage: scholarshipRow?.percentage ?? null,
        previousStatus: existing.status,
      });
    }

    if (chosenCourse) {
      chosenCoursesLog.push(`${inst.instituteCode}: ${chosenCourse.title}`);
    } else {
      chosenCoursesLog.push(inst.instituteCode);
    }

    plannedReferrals.push({ inst, chosenCourse });
  }

// Validates duplicate referrals against exact (institute, course, scholarship) mapping
// or any prior ACCEPTED offer before applying writes, so a 409 never leaves partial rows.
  if (duplicateMappings.length > 0 && !parsed.data.confirmDuplicateMapping) {
    return NextResponse.json(
      {
        requiresConfirmation: true,
        duplicateMappings,
        error:
          "Student has already been referred with the same institute, course, and scholarship mapping.",
      },
      { status: 409 },
    );
  }

  // Upsert resets status/timestamps so a re-referred student reappears as a fresh
  // REFERRED row at the top of the institute's Referred Students list.
  const now = new Date();
  const updated = await db.transaction(async (tx) => {
    const [updatedStudent] = await tx
      .update(studentSubmissions)
      .set({
        referredInstituteId: targetInsts[0].id,
        referredAt: now,
      })
      .where(
        and(
          eq(studentSubmissions.id, student.id),
          eq(studentSubmissions.isValidated, true),
        ),
      )
      .returning();

    if (!updatedStudent) return null;

    for (const { inst, chosenCourse } of plannedReferrals) {
      await tx
        .insert(studentReferrals)
        .values({
          studentId: student.id,
          instituteId: inst.id,
          courseId: chosenCourse?.id ?? null,
          courseCode: chosenCourse?.courseId ?? null,
          courseTitle: chosenCourse?.title ?? null,
          scholarshipId: scholarshipRow?.id ?? null,
          scholarshipTitle: scholarshipRow?.title ?? null,
          scholarshipPercentage: scholarshipRow?.percentage ?? null,
          status: "REFERRED",
          referredByEmail: session.email,
          referredAt: now,
        })
        .onConflictDoUpdate({
          target: [studentReferrals.studentId, studentReferrals.instituteId],
          set: {
            courseId: chosenCourse?.id ?? null,
            courseCode: chosenCourse?.courseId ?? null,
            courseTitle: chosenCourse?.title ?? null,
            scholarshipId: scholarshipRow?.id ?? null,
            scholarshipTitle: scholarshipRow?.title ?? null,
            scholarshipPercentage: scholarshipRow?.percentage ?? null,
            status: "REFERRED",
            referredByEmail: session.email,
            referredAt: now,
            offeredAt: null,
            acceptedAt: null,
          },
        });
    }

    return updatedStudent;
  });

  if (!updated) {
    return NextResponse.json(
      { error: "Student is no longer validated and cannot be referred." },
      { status: 409 },
    );
  }

  await recordA2AActivity({
    actorEmail: session.email,
    actorName: ctx.staff?.fullName ?? session.name,
    actorStaffCode: ctx.staff?.staffCode ?? null,
    action: "STUDENT_REFERRED",
    entityType: "STUDENT",
    entityLabel: `${student.fullName} (${student.applicantId})`,
    departmentId: null,
    details: `Referred to ${chosenCoursesLog.join(", ")}${
      scholarshipRow
        ? ` · Scholarship: ${scholarshipRow.title} (${scholarshipRow.percentage}%)`
        : ""
    }${parsed.data.reReferNote ? ` · Note: ${parsed.data.reReferNote}` : ""}`,
  });

  return NextResponse.json({ ok: true, student: updated });
  });
}
