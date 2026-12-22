"use client";

import { useCallback, useEffect, useState } from "react";
import { AdminStudentsClient } from "./AdminStudentsClient";
import { AdminInstitutesClient } from "./AdminInstitutesClient";
import {
  A2AScholarshipsSection,
  type A2AMasterCourseOption,
  type A2AValidatedInstituteOption,
  type ScholarshipRecord,
} from "./A2AScholarshipsSection";
import {
  A2AStaffSection,
  type A2ADepartmentItem,
  type A2APermissionsMatrixState,
  type A2ARoleRecord,
  type A2AStaffInvitationRecord,
  type A2AStaffMemberRecord,
} from "./A2AStaffSection";
import {
  A2AActivitySection,
  type A2AActivityRecord,
} from "./A2AActivitySection";

export type A2ASidebarTab =
  | "STUDENTS"
  | "INSTITUTES"
  | "SCHOLARSHIPS"
  | "STAFF"
  | "ACTIVITY";

interface A2ARbacState {
  isAuthorized?: boolean;
  hasPendingInvite?: boolean;
  isSuperAdmin: boolean;
  accessLevel: "SUPER_ADMIN" | "CUSTOM";
  permissions: A2APermissionsMatrixState;
  scopedDepartmentIds: number[];
}

const DEFAULT_A2A_RBAC: A2ARbacState = {
  isAuthorized: true,
  hasPendingInvite: false,
  isSuperAdmin: true,
  accessLevel: "SUPER_ADMIN",
  permissions: {
    students: { view: true, manage: true },
    institutes: { view: true, manage: true },
    scholarships: { view: true, manage: true },
    staff: { view: true, manage: true },
    rolesAccess: { view: true, manage: true },
    activity: { view: true, manage: true },
  },
  scopedDepartmentIds: [],
};

export function A2AWorkspace({
  initialTab = "STUDENTS",
}: {
  initialTab?: A2ASidebarTab;
}) {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<A2ASidebarTab>(initialTab);
  const [rbac, setRbac] = useState<A2ARbacState>(DEFAULT_A2A_RBAC);
  const [departments, setDepartments] = useState<A2ADepartmentItem[]>([]);
  const [roles, setRoles] = useState<A2ARoleRecord[]>([]);
  const [staffMembers, setStaffMembers] = useState<A2AStaffMemberRecord[]>([]);
  const [invitations, setInvitations] = useState<A2AStaffInvitationRecord[]>(
    [],
  );
  const [masterCourses, setMasterCourses] = useState<A2AMasterCourseOption[]>(
    [],
  );
  const [validatedInstitutes, setValidatedInstitutes] = useState<
    A2AValidatedInstituteOption[]
  >([]);
  const [scholarships, setScholarships] = useState<ScholarshipRecord[]>([]);
  const [activities, setActivities] = useState<A2AActivityRecord[]>([]);
  const [counts, setCounts] = useState<{
    pendingInstitutes: number;
    pendingStudents: number;
  }>({ pendingInstitutes: 0, pendingStudents: 0 });
  const [error, setError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    try {
      let res = await fetch("/api/a2a/workspace", { cache: "no-store" });
      if (!res.ok) {
        await new Promise((resolve) => setTimeout(resolve, 800));
        res = await fetch("/api/a2a/workspace", { cache: "no-store" });
      }
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setError(null);
        if (data.rbac) setRbac(data.rbac);
        setDepartments(data.departments || []);
        setRoles(data.roles || []);
        setStaffMembers(data.staffMembers || []);
        setInvitations(data.invitations || []);
        setMasterCourses(data.masterCourses || []);
        setValidatedInstitutes(data.validatedInstitutes || []);
        setScholarships(data.scholarships || []);
        setActivities(data.activities || []);
        if (data.counts) {
          setCounts({
            pendingInstitutes: Number(data.counts.pendingInstitutes ?? 0),
            pendingStudents: Number(data.counts.pendingStudents ?? 0),
          });
        }
      } else {
        setError(
          data?.error ||
            "Failed to load A2A workspace data. Please click Retry.",
        );
      }
    } catch {
      setError("Network error while loading A2A workspace. Please click Retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void loadWorkspace();
    });
    const onNavigateTab = (e: Event) => {
      const tab = (e as CustomEvent<{ tab?: string }>).detail?.tab;
      if (
        tab === "STUDENTS" ||
        tab === "INSTITUTES" ||
        tab === "SCHOLARSHIPS" ||
        tab === "STAFF" ||
        tab === "ACTIVITY"
      ) {
        setActiveTab(tab);
      }
    };
    window.addEventListener("gcec:navigate-tab", onNavigateTab);
    return () => {
      cancelled = true;
      window.removeEventListener("gcec:navigate-tab", onNavigateTab);
    };
  }, [loadWorkspace]);

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-5xl px-6 py-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          Loading A2A Super-Admin workspace...
        </div>
      </div>
    );
  }

  if (rbac.isAuthorized === false) {
    return (
      <div className="mx-auto w-full max-w-3xl px-6 py-12">
        <div className="rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-2xs">
          <span className="inline-block rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-800 border border-amber-200">
            Invite-Only Portal
          </span>
          <h2 className="font-display mt-3 text-xl font-semibold text-[#0B1F3A]">
            {rbac.hasPendingInvite
              ? "Accept Your A2A Staff Invitation"
              : "Access Denied — A2A Portal is invite-only."}
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {rbac.hasPendingInvite
              ? "You have a pending A2A staff invitation. Click the Invites notification button in the top-right header to accept it and unlock your assigned sections."
              : "Your account does not have an active A2A staff invitation or membership. Contact an A2A Super-Admin to receive an invitation."}
          </p>
        </div>
      </div>
    );
  }

  const allSidebarItems: {
    id: A2ASidebarTab;
    label: string;
    allowed: boolean;
    badge?: number;
    icon: React.ReactNode;
  }[] = [
    {
      id: "STUDENTS",
      label: "Manage Students",
      allowed: rbac.isSuperAdmin || rbac.permissions.students.view,
      badge: counts.pendingStudents,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
          <path d="M6 12v5c3 3 9 3 12 0v-5" />
        </svg>
      ),
    },
    {
      id: "INSTITUTES",
      label: "Manage Institutes",
      allowed: rbac.isSuperAdmin || rbac.permissions.institutes.view,
      badge: counts.pendingInstitutes,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />
        </svg>
      ),
    },
    {
      id: "SCHOLARSHIPS",
      label: "Publish Scholarships",
      allowed: rbac.isSuperAdmin || rbac.permissions.scholarships.view,
      badge: scholarships.length,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <circle cx="12" cy="8" r="5" />
          <path d="M8.21 13.89 7 23l5-3 5 3-1.21-9.12" />
        </svg>
      ),
    },
    {
      id: "STAFF",
      label: "Manage A2A Staff",
      allowed:
        rbac.isSuperAdmin ||
        rbac.permissions.staff.view ||
        rbac.permissions.rolesAccess.view,
      badge: staffMembers.length,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      ),
    },
    {
      id: "ACTIVITY",
      label: "Activity Log",
      allowed: rbac.isSuperAdmin || (rbac.permissions.activity?.view ?? false),
      badge: activities.length,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <circle cx="12" cy="12" r="9" />
          <polyline points="12 7 12 12 15 15" />
        </svg>
      ),
    },
  ];

  const sidebarItems = allSidebarItems.filter((item) => item.allowed);

  const currentTab: A2ASidebarTab = sidebarItems.some((i) => i.id === activeTab)
    ? activeTab
    : (sidebarItems[0]?.id ?? "STUDENTS");

  return (
    <div className="flex flex-1 min-h-0 flex-col lg:flex-row lg:overflow-hidden">
      {/* Full-Height Left Sidebar */}
      <aside className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:h-full lg:w-72 lg:border-b-0 lg:border-r">
        <div className="border-b border-slate-100 p-5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            GCEC Headquarters
          </span>
          <h2 className="font-display mt-2.5 text-lg font-semibold leading-snug text-[#0B1F3A]">
            A2A Portal
          </h2>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-900">
              {rbac.isSuperAdmin
                ? "A2A Super-Admin"
                : "Granular A2A Staff Access"}
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
            A2A Operations
          </p>
          <nav
            aria-label="A2A Workspace"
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
                      currentTab === item.id
                        ? "text-amber-400"
                        : "text-slate-400"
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
            Portal Tag
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="rounded-md bg-[#0B1F3A] px-2.5 py-1 font-mono text-xs font-bold text-amber-300">
              A2A-HQ
            </span>
            <span className="truncate font-mono text-xs font-semibold text-[#0B1F3A]">
              GCEC Central Control
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Admission to Alumni Authority
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 bg-slate-50/70 p-4 lg:overflow-y-auto lg:p-6 dark:bg-[#07111f]">
        <div className="w-full space-y-5">
          {error && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadWorkspace()}
                className="rounded-md border border-red-200 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-100"
              >
                Retry
              </button>
            </div>
          )}
          {sidebarItems.length === 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No A2A Portal sections have been assigned to your role yet.
              Contact your A2A Super-Admin.
            </div>
          )}

          {currentTab === "STUDENTS" && (
            <AdminStudentsClient
              canManage={rbac.isSuperAdmin || rbac.permissions.students.manage}
              onActivity={loadWorkspace}
            />
          )}

          {currentTab === "INSTITUTES" && (
            <AdminInstitutesClient
              canManage={
                rbac.isSuperAdmin || rbac.permissions.institutes.manage
              }
              onActivity={loadWorkspace}
            />
          )}

          {currentTab === "SCHOLARSHIPS" && (
            <A2AScholarshipsSection
              scholarships={scholarships}
              masterCourses={masterCourses}
              validatedInstitutes={validatedInstitutes}
              canManage={
                rbac.isSuperAdmin || rbac.permissions.scholarships.manage
              }
              onReload={loadWorkspace}
              onError={setError}
            />
          )}

          {currentTab === "STAFF" && (
            <A2AStaffSection
              departments={departments}
              roles={roles}
              staffMembers={staffMembers}
              invitations={invitations}
              canManageStaff={
                rbac.isSuperAdmin || rbac.permissions.staff.manage
              }
              canManageRoles={
                rbac.isSuperAdmin || rbac.permissions.rolesAccess.manage
              }
              onReload={loadWorkspace}
              onError={setError}
            />
          )}

          {currentTab === "ACTIVITY" && (
            <A2AActivitySection
              activities={activities}
              departments={departments}
              scopedDepartmentIds={rbac.scopedDepartmentIds}
              isSuperAdmin={rbac.isSuperAdmin}
              onRefresh={loadWorkspace}
            />
          )}
        </div>
      </div>
    </div>
  );
}
