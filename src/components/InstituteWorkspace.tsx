"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { type PermissionsMatrixState } from "./PermissionMatrixEditor";
import { InstituteMembersSection } from "./InstituteMembersSection";
import {
  FULL_PERMS_MATRIX,
  InstituteRolesSection,
  type InvitationRecord,
  type MemberRecord,
  type RoleRecord,
} from "./InstituteRolesSection";

interface ValidatedInstituteOption {
  id: number;
  instituteCode: string;
  name: string;
}

interface DocItem {
  name: string;
  sizeBytes: number;
  mimeType: string;
  url: string;
}

interface InstituteRecord {
  id: number;
  instituteCode: string;
  shortTag: string;
  name: string;
  website: string | null;
  address: string | null;
  countryCode: string;
  stateCode: string;
  cityCode: string;
  validationStatus: string;
  documents: DocItem[];
}

interface DepartmentRecord {
  id: number;
  parentDepartmentId: number | null;
  code: string;
  name: string;
}

interface CourseRecord {
  id: number;
  courseId: string;
  courseCode: string;
  title: string;
  instituteDepartmentId: number;
}

interface RbacState {
  accessLevel: "SUPER_ADMIN" | "VC_REGISTRAR" | "CUSTOM";
  isSuperAdmin: boolean;
  permissions: PermissionsMatrixState;
  scopedDepartmentIds: number[];
}

interface ReferredStudentRecord {
  id: number;
  applicantId: string;
  fullName: string;
  email: string;
  coursePreference: string;
  subjectPreferences: string[];
  educationalInfo: Record<string, string>;
}

type SidebarTab =
  | "DEPARTMENTS"
  | "COURSES"
  | "MEMBERS"
  | "REFERRED_STUDENTS"
  | "ROLES_ACCESS";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function InstituteWorkspace() {
  const [loading, setLoading] = useState(true);
  const [institute, setInstitute] = useState<InstituteRecord | null>(null);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [allDepartments, setAllDepartments] = useState<DepartmentRecord[]>([]);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [rbac, setRbac] = useState<RbacState>({
    accessLevel: "SUPER_ADMIN",
    isSuperAdmin: true,
    permissions: FULL_PERMS_MATRIX,
    scopedDepartmentIds: [],
  });
  const [referredStudents, setReferredStudents] = useState<
    ReferredStudentRecord[]
  >([]);
  const [activeTab, setActiveTab] = useState<SidebarTab>("DEPARTMENTS");
  const [error, setError] = useState<string | null>(null);
  const [entryChoice, setEntryChoice] = useState<
    "CHOOSE" | "ONBOARD_INSTITUTE" | "WORK_IN_INSTITUTE"
  >("CHOOSE");
  const [validatedInstitutes, setValidatedInstitutes] = useState<
    ValidatedInstituteOption[]
  >([]);
  const [instSearch, setInstSearch] = useState("");
  const [selectedInst, setSelectedInst] =
    useState<ValidatedInstituteOption | null>(null);
  const [joinRequestSent, setJoinRequestSent] = useState(false);

  // Onboarding Form State
  const [name, setName] = useState("");
  const [country, setCountry] = useState("");
  const [stateName, setStateName] = useState("");
  const [city, setCity] = useState("");
  const [pincode, setPincode] = useState("");
  const [website, setWebsite] = useState("");
  const [registrarPhone, setRegistrarPhone] = useState("");
  const [address, setAddress] = useState("");
  const [documents, setDocuments] = useState<DocItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Department, Sub-Department Batch & Course State
  const [deptCode, setDeptCode] = useState("");
  const [deptName, setDeptName] = useState("");
  const [activeSubDeptParentId, setActiveSubDeptParentId] = useState<
    number | null
  >(null);
  const [subDeptRows, setSubDeptRows] = useState<
    { code: string; name: string }[]
  >([{ code: "", name: "" }]);
  const [savingSubDepts, setSavingSubDepts] = useState(false);
  const [courseCode, setCourseCode] = useState("");
  const [courseTitle, setCourseTitle] = useState("");
  const [courseParentDeptId, setCourseParentDeptId] = useState<number>(0);
  const [courseSubDeptId, setCourseSubDeptId] = useState<number>(0);

  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/institute/onboarding");
      const data = await res.json();
      if (res.ok) {
        setInstitute(data.institute);
        setDepartments(data.departments || []);
        setAllDepartments(data.allDepartments || data.departments || []);
        setCourses(data.courses || []);
        setInvitations(data.invitations || []);
        setMembers(data.members || []);
        setRoles(data.roles || []);
        if (data.rbac) {
          setRbac(data.rbac);
        }
        if (
          data.institute?.validationStatus === "VALIDATED" &&
          (!data.rbac || data.rbac.permissions?.referredStudents?.view)
        ) {
          const refRes = await fetch("/api/institute/referred-students");
          const refData = await refRes.json().catch(() => ({}));
          if (refRes.ok && Array.isArray(refData.students)) {
            setReferredStudents(refData.students);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (entryChoice !== "WORK_IN_INSTITUTE") return;
    let active = true;
    fetch("/api/institutes/validated")
      .then((r) => r.json())
      .then((data) => {
        if (active && Array.isArray(data.institutes)) {
          setValidatedInstitutes(data.institutes);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [entryChoice]);

  const filteredValidatedInstitutes = useMemo(() => {
    const q = instSearch.trim().toLowerCase();
    if (!q) return validatedInstitutes;
    return validatedInstitutes.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.instituteCode.toLowerCase().includes(q),
    );
  }, [instSearch, validatedInstitutes]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        if (file.size > MAX_FILE_BYTES) {
          setError(`"${file.name}" exceeds the 5 MB per-document limit.`);
          continue;
        }
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch("/api/institute/upload", {
          method: "POST",
          body: fd,
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Document upload failed.");
          continue;
        }
        setDocuments((prev) => [...prev, data.document]);
      }
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleOnboardingSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (documents.length === 0) {
      setError("Please upload at least one valid document (up to 5 MB each).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/institute/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          country,
          state: stateName,
          city,
          pincode,
          website,
          registrarPhone,
          address,
          documents,
        }),
      });
      const raw = await res.text();
      let data: { error?: string; institute?: InstituteRecord } = {};
      try {
        data = JSON.parse(raw);
      } catch {
        setError(`Server returned ${res.status} (non-JSON response).`);
        return;
      }
      if (!res.ok) {
        setError(data.error || `Submission failed (${res.status}).`);
        return;
      }
      if (data.institute) {
        setInstitute(data.institute);
      }
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? `Submission error: ${err.message}`
          : "Network error while submitting. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddDepartment(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/institute/departments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: deptCode,
        name: deptName,
        parentDepartmentId: null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to add department.");
      return;
    }
    setDeptCode("");
    setDeptName("");
    await loadData();
    if (data.department?.id) {
      setCourseParentDeptId(data.department.id);
      setCourseSubDeptId(0);
    }
  }

  function openSubDeptEditor(parentId: number) {
    setError(null);
    if (activeSubDeptParentId === parentId) {
      setActiveSubDeptParentId(null);
      return;
    }
    setActiveSubDeptParentId(parentId);
    setSubDeptRows([{ code: "", name: "" }]);
  }

  function updateSubDeptRow(
    idx: number,
    field: "code" | "name",
    value: string,
  ) {
    setSubDeptRows((prev) =>
      prev.map((row, i) =>
        i === idx
          ? { ...row, [field]: field === "code" ? value.toUpperCase() : value }
          : row,
      ),
    );
  }

  async function handleSaveSubDepartments(
    e: React.FormEvent,
    parentDepartmentId: number,
  ) {
    e.preventDefault();
    setError(null);
    const valid = subDeptRows.filter((r) => r.code.trim() && r.name.trim());
    if (valid.length === 0) {
      setError("Please fill in at least one sub-department code and name.");
      return;
    }
    setSavingSubDepts(true);
    try {
      const res = await fetch("/api/institute/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentDepartmentId,
          subDepartments: valid,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to add sub-departments.");
        return;
      }
      setActiveSubDeptParentId(null);
      setSubDeptRows([{ code: "", name: "" }]);
      await loadData();
    } finally {
      setSavingSubDepts(false);
    }
  }

  async function handleAddCourse(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!effectiveCourseDeptId) {
      setError("Please select a department or sub-department first.");
      return;
    }
    const res = await fetch("/api/institute/courses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        courseCode,
        title: courseTitle,
        departmentId: effectiveCourseDeptId,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to add course.");
      return;
    }
    setCourseCode("");
    setCourseTitle("");
    await loadData();
  }

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-5xl px-6 py-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          Loading institute status...
        </div>
      </div>
    );
  }

  // 1. Entry Choice / Onboarding / Joining Request (When not yet linked to an institute)
  if (!institute) {
    if (entryChoice === "CHOOSE") {
      return (
        <div className="mx-auto w-full max-w-5xl space-y-6 px-6 py-10">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
            <h2 className="font-display text-2xl font-semibold text-[#0B1F3A]">
              Welcome to the Institute Portal
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Choose how you would like to proceed with your institute account.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <button
              type="button"
              onClick={() => setEntryChoice("ONBOARD_INSTITUTE")}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 text-left shadow-2xs transition-all hover:border-blue-400 hover:shadow-md"
            >
              <div>
                <span className="rounded-md bg-amber-100 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-900">
                  New Institution
                </span>
                <h3 className="font-display mt-3 text-xl font-semibold text-[#0B1F3A]">
                  Onboard your institute
                </h3>
                <p className="mt-2 text-sm text-slate-600">
                  Register your university or college, submit registrar details,
                  and upload verification documents for A2A Admin approval.
                </p>
              </div>
              <span className="mt-6 text-xs font-bold text-blue-700">
                Start Onboarding →
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setJoinRequestSent(false);
                setEntryChoice("WORK_IN_INSTITUTE");
              }}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 text-left shadow-2xs transition-all hover:border-blue-400 hover:shadow-md"
            >
              <div>
                <span className="rounded-md bg-blue-50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-blue-800">
                  Existing Member
                </span>
                <h3 className="font-display mt-3 text-xl font-semibold text-[#0B1F3A]">
                  I work in an institute
                </h3>
                <p className="mt-2 text-sm text-slate-600">
                  Search for your validated university or college and send a
                  joining request to your institution&apos;s administration.
                </p>
              </div>
              <span className="mt-6 text-xs font-bold text-blue-700">
                Search Validated Institutes →
              </span>
            </button>
          </div>
        </div>
      );
    }

    if (entryChoice === "WORK_IN_INSTITUTE") {
      return (
        <div className="mx-auto w-full max-w-3xl px-6 py-10">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs sm:p-8">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0B1F3A]">
                Find Your Institute
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Search validated institutes and send a joining request.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEntryChoice("CHOOSE")}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              ← Back to options
            </button>
          </div>

          <div className="mt-5 space-y-4">
            <input
              type="search"
              value={instSearch}
              onChange={(e) => setInstSearch(e.target.value)}
              placeholder="Search by institute name or ID (e.g. PC-USCASA-26)"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
            />

            <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
              {filteredValidatedInstitutes.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">
                  No validated institutes match your search.
                </p>
              ) : (
                filteredValidatedInstitutes.map((inst) => (
                  <button
                    key={inst.id}
                    type="button"
                    onClick={() => {
                      setSelectedInst(inst);
                      setJoinRequestSent(false);
                    }}
                    className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm transition-colors ${
                      selectedInst?.id === inst.id
                        ? "bg-blue-50 font-semibold text-blue-900"
                        : "bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span>{inst.name}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
                      {inst.instituteCode}
                    </span>
                  </button>
                ))
              )}
            </div>

            {joinRequestSent && selectedInst && (
              <p className="rounded-lg bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
                Joining request sent for {selectedInst.name} (
                {selectedInst.instituteCode}).
              </p>
            )}

            <button
              type="button"
              disabled={!selectedInst}
              onClick={() => setJoinRequestSent(true)}
              className="rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
            >
              Send Joining Request
            </button>
          </div>
        </div>
        </div>
      );
    }

    return (
      <div className="mx-auto w-full max-w-4xl px-6 py-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs sm:p-8">
        <div className="flex items-start justify-between border-b border-slate-100 pb-4">
          <div>
            <span className="rounded-md bg-amber-100 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-900">
              Step 1 · Verification Required
            </span>
            <h2 className="font-display mt-2 text-xl font-semibold text-[#0B1F3A]">
              Institute Onboarding &amp; Document Submission
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Complete this form and upload supporting accreditation documents (up
              to 5 MB each). Operations remain locked until A2A Admin approves
              your institute.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEntryChoice("CHOOSE")}
            className="shrink-0 text-xs font-semibold text-blue-700 hover:underline"
          >
            ← Back to options
          </button>
        </div>

        {error && (
          <p className="mt-4 rounded-lg bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
            {error}
          </p>
        )}

        <form onSubmit={handleOnboardingSubmit} className="mt-6 space-y-5">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
              Institute Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Princeton College"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              System automatically generates a unique short tag (max 4 letters)
              and canonical Institute ID.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                Country
              </label>
              <input
                type="text"
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="e.g. United States"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                State
              </label>
              <input
                type="text"
                required
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="e.g. California"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                City
              </label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Sacramento"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                Pincode / Postal Code
              </label>
              <input
                type="text"
                required
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                placeholder="e.g. 95814"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                Registrar Office Contact Number
              </label>
              <input
                type="tel"
                required
                value={registrarPhone}
                onChange={(e) => setRegistrarPhone(e.target.value)}
                placeholder="e.g. +1-916-555-0199"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                Official Website (Optional)
              </label>
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://institute.edu"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
              Campus Address
            </label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="City, State, Country"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
              Verification Documents (PDF / JPG / PNG, max 5 MB each)
            </label>
            <input
              type="file"
              multiple
              accept=".pdf,image/jpeg,image/png,image/webp"
              onChange={handleFileSelect}
              disabled={uploading}
              className="mt-1.5 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
            />
            {uploading && (
              <p className="mt-1.5 text-xs text-blue-700">Uploading document...</p>
            )}
            {documents.length > 0 && (
              <ul className="mt-2.5 space-y-1.5">
                {documents.map((doc, idx) => (
                  <li
                    key={`${doc.name}-${idx}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-slate-800">{doc.name}</span>
                    <span className="text-slate-500">
                      {(doc.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || uploading}
            className="rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
          >
            {submitting
              ? "Submitting for Validation..."
              : "Submit Institute for Admin Validation"}
          </button>
        </form>
        </div>
      </div>
    );
  }

  // 2. Locked State (Approval Awaited)
  if (institute.validationStatus !== "VALIDATED") {
    return (
      <div className="mx-auto w-full max-w-4xl px-6 py-10">
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6 sm:p-8">
        <span className="rounded-md bg-amber-200/80 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-950">
          Approval Awaited · Operations Locked
        </span>
        <h2 className="font-display mt-3 text-xl font-semibold text-[#0B1F3A]">
          {institute.name} ({institute.instituteCode})
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-700">
          Your institute has been submitted for A2A Admin validation. Approval is
          awaited—sidebar options to add courses, invite members, and view
          referred students will unlock automatically once approved.
        </p>

        <div className="mt-5 rounded-xl border border-amber-200 bg-white p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Submitted Documents
          </p>
          <ul className="mt-2 space-y-1 text-xs text-slate-700">
            {institute.documents.map((doc, idx) => (
              <li key={`${doc.name}-${idx}`}>
                • {doc.name} ({(doc.sizeBytes / (1024 * 1024)).toFixed(2)} MB)
              </li>
            ))}
          </ul>
        </div>
        </div>
      </div>
    );
  }

  // 3. Validated Institute Workspace with Full-Height Left Sidebar
  const allSidebarItems: {
    id: SidebarTab;
    label: string;
    allowed: boolean;
    badge?: number;
    icon: React.ReactNode;
  }[] = [
    {
      id: "DEPARTMENTS",
      label: "Departments",
      allowed: rbac.permissions.departments.view,
      badge: departments.length,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />
        </svg>
      ),
    },
    {
      id: "COURSES",
      label: "Add Courses",
      allowed: rbac.permissions.courses.view,
      badge: courses.length,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
        </svg>
      ),
    },
    {
      id: "MEMBERS",
      label: "Members & Invites",
      allowed: rbac.permissions.members.view,
      badge: members.length,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      ),
    },
    {
      id: "REFERRED_STUDENTS",
      label: "Referred Students",
      allowed: rbac.permissions.referredStudents.view,
      badge: referredStudents.length,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
          <path d="M6 12v5c3 3 9 3 12 0v-5" />
        </svg>
      ),
    },
    {
      id: "ROLES_ACCESS",
      label: "Roles & Access",
      allowed: rbac.permissions.rolesAccess.view,
      badge: roles.length,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      ),
    },
  ];

  const sidebarItems = allSidebarItems.filter((item) => item.allowed);
  const currentTab: SidebarTab = sidebarItems.some((i) => i.id === activeTab)
    ? activeTab
    : sidebarItems[0]?.id ?? "DEPARTMENTS";

  const parentDepartments = departments.filter((d) => !d.parentDepartmentId);
  const subDeptsByParent = new Map<number, DepartmentRecord[]>();
  for (const d of departments) {
    if (d.parentDepartmentId) {
      const list = subDeptsByParent.get(d.parentDepartmentId) ?? [];
      list.push(d);
      subDeptsByParent.set(d.parentDepartmentId, list);
    }
  }

  function formatDeptLabel(dept: DepartmentRecord): string {
    if (!dept.parentDepartmentId) return dept.name;
    const parent =
      allDepartments.find((p) => p.id === dept.parentDepartmentId) ??
      departments.find((p) => p.id === dept.parentDepartmentId);
    return parent ? `${parent.name} → ${dept.name}` : dept.name;
  }

  // Course Department & Sub-Department derived selection
  const courseParentOptions: DepartmentRecord[] = [];
  const seenParentIds = new Set<number>();
  for (const d of parentDepartments) {
    seenParentIds.add(d.id);
    courseParentOptions.push(d);
  }
  for (const d of departments) {
    if (d.parentDepartmentId && !seenParentIds.has(d.parentDepartmentId)) {
      const parent = allDepartments.find((p) => p.id === d.parentDepartmentId);
      if (parent) {
        seenParentIds.add(parent.id);
        courseParentOptions.push(parent);
      }
    }
  }

  const effectiveCourseParentId = courseParentOptions.some(
    (p) => p.id === courseParentDeptId,
  )
    ? courseParentDeptId
    : (courseParentOptions[0]?.id ?? 0);

  const availableCourseSubDepts = subDeptsByParent.get(effectiveCourseParentId) ?? [];
  const hasDirectParentAccess = parentDepartments.some(
    (p) => p.id === effectiveCourseParentId,
  );
  const effectiveCourseSubDeptValue =
    availableCourseSubDepts.length === 0
      ? 0
      : courseSubDeptId === -1 && hasDirectParentAccess
        ? -1
        : availableCourseSubDepts.some((s) => s.id === courseSubDeptId)
          ? courseSubDeptId
          : availableCourseSubDepts[0].id;

  const effectiveCourseDeptId =
    availableCourseSubDepts.length > 0 && effectiveCourseSubDeptValue > 0
      ? effectiveCourseSubDeptValue
      : effectiveCourseParentId;

  const accessBadgeText =
    rbac.accessLevel === "SUPER_ADMIN"
      ? "Institute Super-Admin"
      : rbac.accessLevel === "VC_REGISTRAR"
        ? "VC / Registrar (Full Access)"
        : "Granular Member Access";

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      {/* Full-Height Left Sidebar */}
      <aside className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:sticky lg:top-0 lg:h-[calc(100vh-92px)] lg:w-72 lg:border-b-0 lg:border-r">
        <div className="border-b border-slate-100 p-5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800 border border-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Approved &amp; Listed
          </span>
          <h2 className="font-display mt-2.5 text-lg font-semibold leading-snug text-[#0B1F3A]">
            {institute.name}
          </h2>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                ID
              </span>
              <span className="font-mono text-xs font-bold text-[#0B1F3A]">
                {institute.instituteCode}
              </span>
            </span>
            <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-900">
              {accessBadgeText}
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
            Institute Operations
          </p>
          <nav
            aria-label="Institute Workspace"
            className="flex gap-1.5 overflow-x-auto lg:flex-col lg:space-y-1 lg:gap-0"
          >
            {sidebarItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex shrink-0 items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition-colors lg:w-full ${
                  currentTab === item.id
                    ? "bg-[#0B1F3A] text-white shadow-xs"
                    : "text-slate-700 hover:bg-slate-50 hover:text-[#0B1F3A]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className={
                      currentTab === item.id ? "text-amber-400" : "text-slate-400"
                    }
                  >
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </span>
                {typeof item.badge === "number" && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      currentTab === item.id
                        ? "bg-amber-400 text-slate-950"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="mt-auto shrink-0 border-t border-slate-200 bg-slate-50/90 p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
            Institute Tag
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="rounded-md bg-[#0B1F3A] px-2.5 py-1 font-mono text-xs font-bold text-amber-300">
              {institute.shortTag}
            </span>
            <span className="truncate font-mono text-xs font-semibold text-[#0B1F3A]">
              {institute.instituteCode}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            {institute.cityCode}, {institute.stateCode}, {institute.countryCode}
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 bg-slate-50/70 p-6 lg:p-10">
        <div className="mx-auto max-w-5xl space-y-6">
          {error && (
            <p className="rounded-lg bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}
          {sidebarItems.length === 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No sections have been assigned to your role yet. Contact your
              Vice-Chancellor / Registrar Office.
            </div>
          )}

          {currentTab === "DEPARTMENTS" && rbac.permissions.departments.view && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <h3 className="text-base font-bold text-[#0B1F3A]">
                Departments &amp; Sub-Departments
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Add a department first, then add one or multiple sub-departments
                directly underneath it.
              </p>

              {rbac.permissions.departments.manage && (
                <form
                  onSubmit={handleAddDepartment}
                  className="mt-4 flex flex-col gap-2.5 sm:flex-row"
                >
                  <input
                    type="text"
                    required
                    value={deptCode}
                    onChange={(e) => setDeptCode(e.target.value.toUpperCase())}
                    placeholder="Code (e.g. ENG)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs uppercase sm:w-36"
                  />
                  <input
                    type="text"
                    required
                    value={deptName}
                    onChange={(e) => setDeptName(e.target.value)}
                    placeholder="Department Name (e.g. School of Engineering)"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c]"
                  >
                    Add Department
                  </button>
                </form>
              )}

              <div className="mt-5 space-y-3 text-xs">
                {departments.length === 0 ? (
                  <p className="py-3 text-slate-400">
                    No departments added yet.
                  </p>
                ) : (
                  parentDepartments.map((parent) => {
                    const children = subDeptsByParent.get(parent.id) ?? [];
                    const isAddingSub = activeSubDeptParentId === parent.id;
                    return (
                      <div
                        key={parent.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-[#0B1F3A]">
                              {parent.name}
                            </span>
                            <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                              {parent.code}
                            </span>
                          </div>
                          {rbac.permissions.departments.manage && (
                            <button
                              type="button"
                              onClick={() => openSubDeptEditor(parent.id)}
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                            >
                              {isAddingSub
                                ? "Cancel"
                                : "+ Add Sub-Departments"}
                            </button>
                          )}
                        </div>

                        {children.length > 0 && (
                          <ul className="mt-3 space-y-1.5 border-l-2 border-amber-400 pl-3">
                            {children.map((sub) => (
                              <li
                                key={sub.id}
                                className="flex items-center justify-between rounded-lg border border-slate-100 bg-white px-3 py-1.5"
                              >
                                <span className="flex items-center gap-2 font-semibold text-slate-700">
                                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                    Sub-Dept
                                  </span>
                                  {sub.name}
                                </span>
                                <span className="font-mono text-[11px] text-slate-500">
                                  {sub.code}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}

                        {isAddingSub && (
                          <form
                            onSubmit={(e) =>
                              handleSaveSubDepartments(e, parent.id)
                            }
                            className="mt-3 space-y-2.5 rounded-xl border border-blue-200 bg-white p-3.5"
                          >
                            <div className="flex items-center justify-between">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-blue-800">
                                Add Sub-Departments under {parent.name}
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  setSubDeptRows((prev) => [
                                    ...prev,
                                    { code: "", name: "" },
                                  ])
                                }
                                className="text-[11px] font-bold text-blue-700 hover:underline"
                              >
                                + Add another row
                              </button>
                            </div>

                            <div className="space-y-2">
                              {subDeptRows.map((row, idx) => (
                                <div key={idx} className="flex gap-2">
                                  <input
                                    type="text"
                                    required
                                    value={row.code}
                                    onChange={(e) =>
                                      updateSubDeptRow(
                                        idx,
                                        "code",
                                        e.target.value,
                                      )
                                    }
                                    placeholder="Code (e.g. AI_ML)"
                                    className="w-32 rounded-lg border border-slate-300 px-3 py-1.5 text-xs uppercase"
                                  />
                                  <input
                                    type="text"
                                    required
                                    value={row.name}
                                    onChange={(e) =>
                                      updateSubDeptRow(
                                        idx,
                                        "name",
                                        e.target.value,
                                      )
                                    }
                                    placeholder="Sub-Department Name"
                                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                                  />
                                  {subDeptRows.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSubDeptRows((prev) =>
                                          prev.filter((_, i) => i !== idx),
                                        )
                                      }
                                      className="rounded-lg border border-slate-200 px-2.5 text-xs text-slate-500 hover:bg-slate-50"
                                    >
                                      ✕
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>

                            <button
                              type="submit"
                              disabled={savingSubDepts}
                              className="rounded-lg bg-[#0B1F3A] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
                            >
                              {savingSubDepts
                                ? "Saving..."
                                : `Save ${subDeptRows.length} Sub-Department${subDeptRows.length > 1 ? "s" : ""}`}
                            </button>
                          </form>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {currentTab === "COURSES" && rbac.permissions.courses.view && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <h3 className="text-base font-bold text-[#0B1F3A]">
                Courses
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Course IDs are automatically generated from your institute tag (
                <code>{institute.shortTag}-&lt;COURSE&gt;-26</code>).
              </p>

              {rbac.permissions.courses.manage && (
                <form onSubmit={handleAddCourse} className="mt-4 space-y-3">
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Department
                      </label>
                      <select
                        value={effectiveCourseParentId}
                        onChange={(e) => {
                          setCourseParentDeptId(Number(e.target.value));
                          setCourseSubDeptId(0);
                        }}
                        disabled={courseParentOptions.length === 0}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        {courseParentOptions.length === 0 ? (
                          <option value={0}>Add a department first</option>
                        ) : (
                          courseParentOptions.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name} ({d.code})
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Sub-Department
                      </label>
                      <select
                        value={effectiveCourseSubDeptValue}
                        onChange={(e) =>
                          setCourseSubDeptId(Number(e.target.value))
                        }
                        disabled={availableCourseSubDepts.length === 0}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-50 disabled:text-slate-400"
                      >
                        {availableCourseSubDepts.length === 0 ? (
                          <option value={0}>
                            No sub-departments (uses parent department)
                          </option>
                        ) : (
                          <>
                            {availableCourseSubDepts.map((sub) => (
                              <option key={sub.id} value={sub.id}>
                                {sub.name} ({sub.code})
                              </option>
                            ))}
                            {hasDirectParentAccess && (
                              <option value={-1}>
                                Parent Department Only (No Sub-Dept)
                              </option>
                            )}
                          </>
                        )}
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <input
                      type="text"
                      required
                      value={courseCode}
                      onChange={(e) =>
                        setCourseCode(e.target.value.toUpperCase())
                      }
                      placeholder="Course Code (e.g. BEAI)"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs uppercase"
                    />
                    <div className="flex gap-2.5 sm:col-span-2">
                      <input
                        type="text"
                        required
                        value={courseTitle}
                        onChange={(e) => setCourseTitle(e.target.value)}
                        placeholder="Course Title (e.g. BE in Artificial Intelligence)"
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={courseParentOptions.length === 0}
                        className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14325c] disabled:opacity-50"
                      >
                        Add Course
                      </button>
                    </div>
                  </div>
                </form>
              )}

              <ul className="mt-4 divide-y divide-slate-100 text-xs">
                {courses.length === 0 ? (
                  <li className="py-3 text-slate-400">
                    No courses added yet.
                  </li>
                ) : (
                  courses.map((c) => {
                    const dept =
                      allDepartments.find(
                        (d) => d.id === c.instituteDepartmentId,
                      ) ??
                      departments.find(
                        (d) => d.id === c.instituteDepartmentId,
                      );
                    return (
                      <li
                        key={c.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                      >
                        <div>
                          <span className="font-semibold text-slate-800">
                            {c.title}
                          </span>
                          {dept && (
                            <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              {formatDeptLabel(dept)}
                            </span>
                          )}
                        </div>
                        <span className="rounded bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-800">
                          {c.courseId}
                        </span>
                      </li>
                    );
                  })
                )}
              </ul>
            </div>
          )}

          {currentTab === "MEMBERS" && rbac.permissions.members.view && (
            <InstituteMembersSection
              members={members}
              invitations={invitations}
              roles={roles}
              allDepartments={allDepartments}
              canManageMembers={rbac.permissions.members.manage}
              canManageRoles={
                rbac.isSuperAdmin ||
                rbac.accessLevel === "VC_REGISTRAR" ||
                rbac.permissions.rolesAccess.manage
              }
              onReload={loadData}
              onError={setError}
              onNavigateToRoles={() => setActiveTab("ROLES_ACCESS")}
            />
          )}

          {currentTab === "REFERRED_STUDENTS" &&
            rbac.permissions.referredStudents.view && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
                <h3 className="text-base font-bold text-[#0B1F3A]">
                  Referred Students ({referredStudents.length})
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Validated scholarship applicants referred to your institute by
                  A2A staff.
                </p>

                {referredStudents.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    No students have been referred to your institute yet.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-slate-100">
                    {referredStudents.map((st) => (
                      <div key={st.id} className="py-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-sm font-bold text-[#0B1F3A]">
                              {st.fullName}
                            </span>{" "}
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                              {st.applicantId}
                            </span>
                          </div>
                          <span className="text-xs font-medium text-blue-700">
                            {st.coursePreference}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {st.email}
                        </p>
                        {st.subjectPreferences?.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {st.subjectPreferences.map((sub) => (
                              <span
                                key={sub}
                                className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700"
                              >
                                {sub}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

          {currentTab === "ROLES_ACCESS" &&
            rbac.permissions.rolesAccess.view && (
              <InstituteRolesSection
                roles={roles}
                members={members}
                allDepartments={allDepartments}
                canManageRoles={
                  rbac.isSuperAdmin ||
                  rbac.accessLevel === "VC_REGISTRAR" ||
                  rbac.permissions.rolesAccess.manage
                }
                onReload={loadData}
                onError={setError}
              />
            )}
        </div>
      </div>
    </div>
  );
}
