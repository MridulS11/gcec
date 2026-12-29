import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  SESSION_COOKIE_NAME,
  authCookieOptions,
  getServerSession,
} from "@/lib/demo-session";
import {
  listUserActiveSessions,
  revokeOtherUserSessions,
  revokeUserOwnedSession,
} from "@/lib/session-store";

const RevokeSessionSchema = z.object({
  sid: z.string().min(1).optional(),
  allOthers: z.boolean().optional(),
});

function parseDbUserId(userId: string): number | null {
  if (!userId.startsWith("user-")) return null;
  const n = Number(userId.slice(5));
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dbUserId = parseDbUserId(session.userId);
  if (!dbUserId) {
    return NextResponse.json({ sessions: [] });
  }

  const active = await listUserActiveSessions(dbUserId, session.sid);
  return NextResponse.json(
    { sessions: active },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dbUserId = parseDbUserId(session.userId);
  if (!dbUserId) {
    return NextResponse.json({ ok: true });
  }

  const body = await req.json().catch(() => null);
  const parsed = RevokeSessionSchema.safeParse(body);
  if (!parsed.success || (!parsed.data.sid && !parsed.data.allOthers)) {
    return NextResponse.json(
      { error: "Specify either a session ID or allOthers." },
      { status: 400 },
    );
  }

  if (parsed.data.allOthers) {
    await revokeOtherUserSessions(dbUserId, session.sid);
    return NextResponse.json(
      { ok: true, revokedAllOthers: true },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const targetSid = parsed.data.sid!;
  const revoked = await revokeUserOwnedSession(dbUserId, targetSid);
  if (!revoked) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }

  const res = NextResponse.json(
    { ok: true, revokedCurrent: targetSid === session.sid },
    { headers: { "Cache-Control": "private, no-store" } },
  );
  if (targetSid === session.sid) {
    res.cookies.set(SESSION_COOKIE_NAME, "", authCookieOptions(0));
  }
  return res;
}
