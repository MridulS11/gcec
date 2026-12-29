"use client";

import { PublishProfileDetails } from "./PortalProfileInfo";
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
import { PortalSessionsSection } from "./PortalSessionsSection";
import { SidebarToggle } from "./SidebarToggle";

export type A2ASidebarTab =
  | "STUDENTS"
  | "INSTITUTES"
  | "SCHOLARSHIPS"
  | "STAFF"
  | "ACTIVITY"
  | "SESSIONS";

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
    sessions: { view: true, manage: true },
  },
  scopedDepartmentIds: [],
};

export function A2AWorkspace({
  initialTab = "STUDENTS",
}: {
  initialTab?: A2ASidebarTab;
}) {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<A2ASidebarTab>(() => {
    if (typeof window === "undefined") return initialTab;
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("tab");
    if (
      t === "STUDENTS" ||
      t === "INSTITUTES" ||
      t === "SCHOLARSHIPS" ||
      t === "STAFF" ||
      t === "ACTIVITY" ||
      t === "SESSIONS"
    ) {
      return t;
    }
    if (window.location.pathname === "/a2a") {
      try {
        const saved = JSON.parse(
          window.sessionStorage.getItem("gcec_portal_nav_v1:A2A") || "null",
        ) as { tab?: string } | null;
        if (
          saved?.tab === "STUDENTS" ||
          saved?.tab === "INSTITUTES" ||
          saved?.tab === "SCHOLARSHIPS" ||
          saved?.tab === "STAFF" ||
          saved?.tab === "ACTIVITY" ||
          saved?.tab === "SESSIONS"
        ) {
          return saved.tab;
        }
      } catch {
        // ignore storage errors
      }
    }
    return initialTab;
  });
  const [studentSubTab, setStudentSubTab] = useState<
    "APPLICATIONS" | "VERIFIED"
  >(() => {
    if (typeof window === "undefined") return "APPLICATIONS";
    const sub = new URLSearchParams(window.location.search).get("sub");
    if (sub === "APPLICATIONS" || sub === "VERIFIED") return sub;
    try {
      const saved = JSON.parse(
        window.sessionStorage.getItem("gcec_portal_nav_v1:A2A") || "null",
      ) as { studentSub?: string } | null;
      if (saved?.studentSub === "APPLICATIONS" || saved?.studentSub === "VERIFIED") {
        return saved.studentSub;
      }
    } catch {
      // ignore
    }
    return "APPLICATIONS";
  });
  const [instituteSubTab, setInstituteSubTab] = useState<
    "PENDING" | "VALIDATED" | "CATALOG"
  >(() => {
    if (typeof window === "undefined") return "PENDING";
    const sub = new URLSearchParams(window.location.search).get("sub");
    if (sub === "PENDING" || sub === "VALIDATED" || sub === "CATALOG") return sub;
    try {
      const saved = JSON.parse(
        window.sessionStorage.getItem("gcec_portal_nav_v1:A2A") || "null",
      ) as { instituteSub?: string } | null;
      if (
        saved?.instituteSub === "PENDING" ||
        saved?.instituteSub === "VALIDATED" ||
        saved?.instituteSub === "CATALOG"
      ) {
        return saved.instituteSub;
      }
    } catch {
      // ignore
    }
    return "PENDING";
  });
  const [staffSubTab, setStaffSubTab] = useState<
    "STAFF_INVITES" | "ROLES_ACCESS" | "DEPARTMENTS"
  >(() => {
    if (typeof window === "undefined") return "STAFF_INVITES";
    const sub = new URLSearchParams(window.location.search).get("sub");
    if (
      sub === "STAFF_INVITES" ||
      sub === "ROLES_ACCESS" ||
      sub === "DEPARTMENTS"
    ) {
      return sub;
    }
    try {
      const saved = JSON.parse(
        window.sessionStorage.getItem("gcec_portal_nav_v1:A2A") || "null",
      ) as { staffSub?: string } | null;
      if (
        saved?.staffSub === "STAFF_INVITES" ||
        saved?.staffSub === "ROLES_ACCESS" ||
        saved?.staffSub === "DEPARTMENTS"
      ) {
        return saved.staffSub;
      }
    } catch {
      // ignore
    }
    return "STAFF_INVITES";
  });
  const [expandedMenus, setExpandedMenus] = useState<Record<string, boolean>>(
    {},
  );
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
    const activeSub =
      activeTab === "STUDENTS"
        ? studentSubTab
        : activeTab === "INSTITUTES"
          ? instituteSubTab
          : activeTab === "STAFF"
            ? staffSubTab
            : "";
    try {
      window.sessionStorage.setItem(
        "gcec_portal_nav_v1:A2A",
        JSON.stringify({
          tab: activeTab,
          studentSub: studentSubTab,
          instituteSub: instituteSubTab,
          staffSub: staffSubTab,
        }),
      );
      const url = new URL(window.location.href);
      url.searchParams.set("tab", activeTab);
      if (activeSub) {
        url.searchParams.set("sub", activeSub);
      } else {
        url.searchParams.delete("sub");
      }
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    } catch {
      // ignore
    }
  }, [activeTab, studentSubTab, instituteSubTab, staffSubTab]);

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
        tab === "ACTIVITY" ||
        tab === "SESSIONS"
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
        <div className="ui-section p-8 text-sm text-slate-500">
          Loading A2A Super-Admin workspace...
        </div>
      </div>
    );
  }

  if (rbac.isAuthorized === false) {
    return (
      <div className="mx-auto w-full max-w-3xl px-6 py-12">
        <div className="ui-section ui-section-warn p-8 text-center">
          <span className="inline-block rounded-sm bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 border border-amber-200">
            Invite-Only Portal
          </span>
          <h2 className="font-display mt-3 text-xl font-semibold text-brand">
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
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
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
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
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
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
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
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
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
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <circle cx="12" cy="12" r="9" />
          <polyline points="12 7 12 12 15 15" />
        </svg>
      ),
    },
    {
      id: "SESSIONS",
      label: "Active Sessions",
      allowed: rbac.isSuperAdmin || (rbac.permissions.sessions?.view ?? false),
      icon: (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
          <rect x="2" y="4" width="20" height="14" rx="2" />
          <path d="M8 20h8M12 18v2" />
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
      <h1 className="sr-only">A2A Portal workspace</h1>
      <aside className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:h-full lg:w-72 lg:border-b-0 lg:border-r ui-sidebar">
        <div className="border-b border-slate-100 p-5">
          <PublishProfileDetails
            heading="Portal information"
            name="A2A Portal"
            status="GCEC Headquarters"
            rows={[
              ["Portal ID", "A2A-HQ"],
              [
                "Your access",
                rbac.isSuperAdmin
                  ? "A2A Super-Admin"
                  : "Granular A2A Staff Access",
              ],
            ]}
          />
          <h2 className="font-display text-lg font-semibold leading-snug text-slate-900">
            A2A Portal
          </h2>
        </div>

        <div className="flex-1 overflow-y-auto">
          <nav
            aria-label="A2A Workspace"
            className="flex gap-1.5 overflow-x-auto lg:flex-col lg:gap-0 lg:divide-y lg:divide-slate-200 dark:divide-white/10"
          >
            {sidebarItems.map((item) => {
              const subItems: {
                id: string;
                label: string;
                active: boolean;
                onSelect: () => void;
              }[] =
                item.id === "STUDENTS"
                  ? [
                      {
                        id: "APPLICATIONS",
                        label: "Applications",
                        active:
                          currentTab === "STUDENTS" &&
                          studentSubTab === "APPLICATIONS",
                        onSelect: () => {
                          setActiveTab("STUDENTS");
                          setStudentSubTab("APPLICATIONS");
                        },
                      },
                      {
                        id: "VERIFIED",
                        label: "Verified Students",
                        active:
                          currentTab === "STUDENTS" &&
                          studentSubTab === "VERIFIED",
                        onSelect: () => {
                          setActiveTab("STUDENTS");
                          setStudentSubTab("VERIFIED");
                        },
                      },
                    ]
                  : item.id === "INSTITUTES"
                    ? [
                        {
                          id: "PENDING",
                          label: "Pending Validation",
                          active:
                            currentTab === "INSTITUTES" &&
                            instituteSubTab === "PENDING",
                          onSelect: () => {
                            setActiveTab("INSTITUTES");
                            setInstituteSubTab("PENDING");
                          },
                        },
                        {
                          id: "VALIDATED",
                          label: "Validated Institutes",
                          active:
                            currentTab === "INSTITUTES" &&
                            instituteSubTab === "VALIDATED",
                          onSelect: () => {
                            setActiveTab("INSTITUTES");
                            setInstituteSubTab("VALIDATED");
                          },
                        },
                        {
                          id: "CATALOG",
                          label: "Course Catalog",
                          active:
                            currentTab === "INSTITUTES" &&
                            instituteSubTab === "CATALOG",
                          onSelect: () => {
                            setActiveTab("INSTITUTES");
                            setInstituteSubTab("CATALOG");
                          },
                        },
                      ]
                    : item.id === "STAFF"
                      ? [
                          {
                            id: "STAFF_INVITES",
                            label: "Staff & Invites",
                            active:
                              currentTab === "STAFF" &&
                              staffSubTab === "STAFF_INVITES",
                            onSelect: () => {
                              setActiveTab("STAFF");
                              setStaffSubTab("STAFF_INVITES");
                            },
                          },
                          {
                            id: "ROLES_ACCESS",
                            label: "Roles & Access",
                            active:
                              currentTab === "STAFF" &&
                              staffSubTab === "ROLES_ACCESS",
                            onSelect: () => {
                              setActiveTab("STAFF");
                              setStaffSubTab("ROLES_ACCESS");
                            },
                          },
                          {
                            id: "DEPARTMENTS",
                            label: "Departments",
                            active:
                              currentTab === "STAFF" &&
                              staffSubTab === "DEPARTMENTS",
                            onSelect: () => {
                              setActiveTab("STAFF");
                              setStaffSubTab("DEPARTMENTS");
                            },
                          },
                        ]
                      : [];
              const hasSubs = subItems.length > 0;
              const isExpanded = Boolean(expandedMenus[item.id]);

              return (
                <div key={item.id} className="shrink-0 lg:w-full">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      if (hasSubs) {
                        setExpandedMenus((prev) =>
                          prev[item.id] ? {} : { [item.id]: true },
                        );
                      } else {
                        setExpandedMenus({});
                      }
                    }}
                    className={`flex shrink-0 items-center justify-between gap-2 px-5 py-3.5 text-left text-[0.95rem] font-semibold transition-colors lg:w-full ${
                      currentTab === item.id
                        ? "bg-blue-50 text-blue-800"
                        : "text-slate-700 hover:bg-slate-50 hover:text-brand"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        className={
                          currentTab === item.id
                            ? "text-blue-700"
                            : "text-slate-400"
                        }
                      >
                        {item.icon}
                      </span>
                      <span>{item.label}</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      {hasSubs && (
                        <svg aria-hidden="true"
                          viewBox="0 0 20 20"
                          fill="currentColor"
                          className={`h-3.5 w-3.5 transition-transform duration-300 ease-out ${
                            isExpanded ? "rotate-90" : ""
                          } ${
                            currentTab === item.id
                              ? "text-blue-700"
                              : "text-slate-400"
                          }`}
                        >
                          <path
                            fillRule="evenodd"
                            d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
                            clipRule="evenodd"
                          />
                        </svg>
                      )}
                      {typeof item.badge === "number" && (
                        <span
                          className={`min-w-6 text-right text-sm tabular-nums ${
                            currentTab === item.id
                              ? "text-blue-800"
                              : "text-slate-500"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </span>
                  </button>

                  {hasSubs && (
                    <div
                      aria-hidden={!isExpanded}
                      className={`hidden overflow-hidden transition-[grid-template-rows,opacity] duration-300 ease-out lg:grid ${
                        isExpanded
                          ? "grid-rows-[1fr] opacity-100"
                          : "pointer-events-none grid-rows-[0fr] opacity-0"
                      }`}
                    >
                      <div className="min-h-0 overflow-hidden">
                        <div
                          className={`ui-submenu ml-12 py-1.5 pr-3 transition-transform duration-300 ease-out dark:border-slate-700 ${
                            isExpanded ? "translate-y-0" : "-translate-y-1"
                          }`}
                        >
                          {subItems.map((sub) => (
                            <button
                              key={sub.id}
                              type="button"
                              tabIndex={isExpanded ? 0 : -1}
                              onClick={sub.onSelect}
                              className={`flex w-full items-center py-1.5 text-left text-sm underline-offset-4 transition-colors ${
                                sub.active
                                  ? "font-semibold text-blue-800 underline decoration-2"
                                  : "text-slate-600 hover:underline"
                              }`}
                            >
                              {sub.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        <div className="mt-auto shrink-0 border-t border-slate-200 px-5 py-4">
          <p className="text-xs text-slate-500">Portal ID</p>
          <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
            A2A-HQ
          </p>
        </div>
      </aside>
      <SidebarToggle />

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 bg-slate-50/70 p-4 lg:overflow-y-auto lg:p-6 dark:bg-canvas">
        <div className="w-full space-y-5">
          {error && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadWorkspace()}
                className="rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-100"
              >
                Retry
              </button>
            </div>
          )}
          {sidebarItems.length === 0 && (
            <div className="ui-section p-8 text-center text-sm text-slate-500">
              No A2A Portal sections have been assigned to your role yet.
              Contact your A2A Super-Admin.
            </div>
          )}

          {currentTab === "STUDENTS" && (
            <AdminStudentsClient
              canManage={rbac.isSuperAdmin || rbac.permissions.students.manage}
              onActivity={loadWorkspace}
              subTab={studentSubTab}
              onSubTabChange={setStudentSubTab}
            />
          )}

          {currentTab === "INSTITUTES" && (
            <AdminInstitutesClient
              canManage={
                rbac.isSuperAdmin || rbac.permissions.institutes.manage
              }
              onActivity={loadWorkspace}
              subTab={instituteSubTab}
              onSubTabChange={setInstituteSubTab}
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
              isSuperAdmin={rbac.isSuperAdmin && rbac.accessLevel === "SUPER_ADMIN"}
              canManageRoles={
                rbac.isSuperAdmin || rbac.permissions.rolesAccess.manage
              }
              onReload={loadWorkspace}
              onError={setError}
              subTab={staffSubTab}
              onSubTabChange={setStaffSubTab}
            />
          )}

          {currentTab === "SESSIONS" &&
            (rbac.isSuperAdmin || (rbac.permissions.sessions?.view ?? false)) && (
              <PortalSessionsSection
                portal="A2A"
                endpoint="/api/a2a/sessions"
                canManage={
                  rbac.isSuperAdmin ||
                  (rbac.permissions.sessions?.manage ?? false)
                }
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
