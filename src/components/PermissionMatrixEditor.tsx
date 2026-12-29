"use client";

export type AccessLevelChoice = "VC_REGISTRAR" | "CUSTOM";

export interface SectionPermissionState {
  view: boolean;
  manage: boolean;
  showSensitive?: boolean;
}

export interface PermissionsMatrixState {
  departments: SectionPermissionState;
  courses: SectionPermissionState;
  members: SectionPermissionState;
  referredStudents: SectionPermissionState;
  rolesAccess: SectionPermissionState;
  activity?: SectionPermissionState;
  sessions?: SectionPermissionState;
}

export interface DeptScopeItem {
  id: number;
  parentDepartmentId: number | null;
  code: string;
  name: string;
}

const SECTION_LABELS: {
  key: keyof PermissionsMatrixState;
  label: string;
  desc: string;
}[] = [
  {
    key: "departments",
    label: "Departments & Sub-Departments",
    desc: "View or create parent departments and sub-departments",
  },
  {
    key: "courses",
    label: "Courses",
    desc: "View or add courses within permitted departments",
  },
  {
    key: "members",
    label: "Members & Invites",
    desc: "View members or send new member invitations",
  },
  {
    key: "referredStudents",
    label: "Referred Students",
    desc: "View or process referred scholarship applicants",
  },
  {
    key: "rolesAccess",
    label: "Roles & Access",
    desc: "View or edit member RBAC access levels and scopes",
  },
  {
    key: "activity",
    label: "Activity Log",
    desc: "View recorded user activity within permitted departments",
  },
  {
    key: "sessions",
    label: "Active Sessions",
    desc: "View or revoke active portal sessions for institute members",
  },
];

export function PermissionMatrixEditor({
  accessLevel,
  onAccessLevelChange,
  permissions,
  onPermissionsChange,
  departments,
  scopedDepartmentIds,
  onScopedDepartmentIdsChange,
}: {
  accessLevel: AccessLevelChoice;
  onAccessLevelChange: (level: AccessLevelChoice) => void;
  permissions: PermissionsMatrixState;
  onPermissionsChange: (next: PermissionsMatrixState) => void;
  departments: DeptScopeItem[];
  scopedDepartmentIds: number[];
  onScopedDepartmentIdsChange: (ids: number[]) => void;
}) {
  const parentDepts = departments.filter((d) => !d.parentDepartmentId);
  const subDeptsByParent = new Map<number, DeptScopeItem[]>();
  for (const d of departments) {
    if (d.parentDepartmentId) {
      const list = subDeptsByParent.get(d.parentDepartmentId) ?? [];
      list.push(d);
      subDeptsByParent.set(d.parentDepartmentId, list);
    }
  }

  function togglePerm(
    section: keyof PermissionsMatrixState,
    field: "view" | "manage" | "showSensitive",
    checked: boolean,
  ) {
    const current = permissions[section] ?? { view: false, manage: false };
    const nextSection: SectionPermissionState =
      field === "showSensitive"
        ? {
            view: checked ? true : current.view,
            manage: current.manage,
            showSensitive: checked,
          }
        : field === "manage"
          ? { view: checked ? true : current.view, manage: checked }
          : {
              view: checked,
              manage: checked ? current.manage : false,
              ...(section === "activity"
                ? { showSensitive: checked ? current.showSensitive : false }
                : {}),
            };

    onPermissionsChange({
      ...permissions,
      [section]: nextSection,
    });
  }

  function toggleDeptScope(deptId: number) {
    if (scopedDepartmentIds.includes(deptId)) {
      onScopedDepartmentIdsChange(
        scopedDepartmentIds.filter((id) => id !== deptId),
      );
    } else {
      onScopedDepartmentIdsChange([...scopedDepartmentIds, deptId]);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div>
        <label className="block text-xs font-bold text-slate-600">
          Access Level
        </label>
        <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onAccessLevelChange("VC_REGISTRAR")}
            className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
              accessLevel === "VC_REGISTRAR"
                ? "border-brand bg-brand text-white"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <p className="font-bold">Vice-Chancellor / Registrar Office</p>
            <p
              className={`mt-0.5 text-xs ${
                accessLevel === "VC_REGISTRAR"
                  ? "text-amber-300"
                  : "text-slate-500"
              }`}
            >
              Full access across all sections &amp; departments
            </p>
          </button>
          <button
            type="button"
            onClick={() => onAccessLevelChange("CUSTOM")}
            className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
              accessLevel === "CUSTOM"
                ? "border-brand bg-brand text-white"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <p className="font-bold">Custom / Granular Access</p>
            <p
              className={`mt-0.5 text-xs ${
                accessLevel === "CUSTOM" ? "text-amber-300" : "text-slate-500"
              }`}
            >
              Choose exact section permissions &amp; department scope
            </p>
          </button>
        </div>
      </div>

      {accessLevel === "CUSTOM" && (
        <>
          <div>
            <p className="text-xs font-bold text-slate-600">
              Section Permissions
            </p>
            <div className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {SECTION_LABELS.map((sec) => (
                <div
                  key={sec.key}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-800">{sec.label}</p>
                    <p className="text-xs text-slate-500">{sec.desc}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={permissions[sec.key]?.view ?? false}
                        onChange={(e) =>
                          togglePerm(sec.key, "view", e.target.checked)
                        }
                        className="accent-brand"
                      />
                      View
                    </label>
                    {sec.key === "activity" ? (
                      <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={permissions[sec.key]?.showSensitive ?? false}
                          onChange={(e) =>
                            togglePerm(
                              sec.key,
                              "showSensitive",
                              e.target.checked,
                            )
                          }
                          className="accent-brand"
                        />
                        Show Sensitive Info
                      </label>
                    ) : (
                      <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={permissions[sec.key]?.manage ?? false}
                          onChange={(e) =>
                            togglePerm(sec.key, "manage", e.target.checked)
                          }
                          className="accent-brand"
                        />
                        Manage
                      </label>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-600">
                Department &amp; Sub-Department Scope
              </p>
              {scopedDepartmentIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onScopedDepartmentIdsChange([])}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Reset to All Departments
                </button>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Leave unchecked for access across all departments, or select
              specific departments/sub-departments.
            </p>
            {departments.length === 0 ? (
              <p className="mt-2 rounded-lg border border-dashed border-slate-200 bg-white p-3 text-xs text-slate-400">
                No departments created yet (applies to all departments).
              </p>
            ) : (
              <div className="mt-2 max-h-44 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3 text-xs">
                {parentDepts.map((parent) => {
                  const children = subDeptsByParent.get(parent.id) ?? [];
                  return (
                    <div key={parent.id} className="space-y-1">
                      <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          checked={scopedDepartmentIds.includes(parent.id)}
                          onChange={() => toggleDeptScope(parent.id)}
                          className="accent-brand"
                        />
                        <span>
                          {parent.name} ({parent.code})
                        </span>
                      </label>
                      {children.length > 0 && (
                        <div className="ml-5 space-y-1 border-l border-slate-200 pl-3">
                          {children.map((sub) => (
                            <label
                              key={sub.id}
                              className="flex cursor-pointer items-center gap-2 text-slate-600"
                            >
                              <input
                                type="checkbox"
                                checked={scopedDepartmentIds.includes(sub.id)}
                                onChange={() => toggleDeptScope(sub.id)}
                                className="accent-brand"
                              />
                              <span>
                                {sub.name} ({sub.code})
                              </span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
