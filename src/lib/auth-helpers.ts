import { and, eq, inArray } from "drizzle-orm";
import { withRlsContext } from "@/db/rls";
import { a2aStaffInvitations, a2aStaffMembers } from "@/db/schema";

export type AuthPortal = "STUDENT" | "INSTITUTE" | "A2A";
export type UserCategory = "APPLICANT" | "INSTITUTE_STAFF" | "A2A_STAFF";

export const PORTAL_TO_CATEGORY: Record<AuthPortal, UserCategory> = {
  STUDENT: "APPLICANT",
  INSTITUTE: "INSTITUTE_STAFF",
  A2A: "A2A_STAFF",
};

/**
 * Checks whether an email belongs to an active A2A staff member or holds a
 * PENDING / ACCEPTED A2A invitation (enforcing invite-only A2A portal access).
 */
export async function hasA2AInviteOrMembership(email: string): Promise<boolean> {
  return withRlsContext({ mode: "auth_system" }, async (tx) => {
    const [staff] = await tx
      .select({ id: a2aStaffMembers.id })
      .from(a2aStaffMembers)
      .where(eq(a2aStaffMembers.email, email))
      .limit(1);

    if (staff) return true;

    const [invite] = await tx
      .select({ id: a2aStaffInvitations.id })
      .from(a2aStaffInvitations)
      .where(
        and(
          eq(a2aStaffInvitations.invitedEmail, email),
          inArray(a2aStaffInvitations.status, ["PENDING", "ACCEPTED"]),
        ),
      )
      .limit(1);

    return Boolean(invite);
  });
}
