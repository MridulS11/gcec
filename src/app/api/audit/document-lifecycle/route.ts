import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withRlsContext, withSessionRls } from "@/db/rls";
import { a2aActivities, auditLogs, instituteActivities } from "@/db/schema";
import { getServerSession } from "@/lib/demo-session";
import { resolveA2AContext } from "@/lib/a2a-rbac";
import { resolveInstituteContext } from "@/lib/institute-rbac";
import {
  captureRequestAuditContext,
  computeInteractionCounts,
  emptyInteractionCounts,
  formatLifecycleDetailsSummary,
  type ActivityAuditMetadata,
  type DocumentLifecycleEvent,
  type DocumentLifecycleMetadata,
} from "@/lib/activity-metadata";

const EventSchema = z.object({
  at: z.string().max(64),
  offsetMs: z.number().int().min(0).max(86_400_000),
  type: z.string().trim().min(1).max(64),
  trigger: z.enum(["mouse", "keyboard", "browser", "toolbar"]),
  detail: z.string().trim().max(300),
  target: z.string().trim().max(120).optional(),
});

const OpenSchema = z.object({
  action: z.literal("OPEN").optional(),
  documentTitle: z.string().trim().min(1).max(200),
  fileName: z.string().trim().min(1).max(240),
  mimeType: z.string().trim().max(120).nullable().optional(),
  documentUrl: z.string().trim().min(1).max(1200),
  ownerType: z.enum(["STUDENT", "INSTITUTE", "OTHER"]).optional(),
  ownerLabel: z.string().trim().max(240).nullable().optional(),
  clientTimezone: z.string().trim().max(80).nullable().optional(),
  viewport: z
    .object({
      width: z.number().int().min(0).max(20000),
      height: z.number().int().min(0).max(20000),
      devicePixelRatio: z.number().min(0).max(10).optional(),
    })
    .nullable()
    .optional(),
});

const UpdateSchema = z.object({
  action: z.literal("UPDATE").optional(),
  logId: z.number().int().positive(),
  lifecycleToken: z.string().trim().min(16).max(128),
  events: z.array(EventSchema).max(60).optional(),
  closed: z.boolean().optional(),
  closeReason: z.string().trim().max(64).nullable().optional(),
  closedAt: z.string().max(64).nullable().optional(),
  durationMs: z.number().int().min(0).max(86_400_000).optional(),
});

const MAX_EVENTS = 100;

function tokensMatch(a: string | undefined, b: string): boolean {
  if (!a) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function mergeEvents(
  existing: DocumentLifecycleEvent[],
  incoming: DocumentLifecycleEvent[],
): DocumentLifecycleEvent[] {
  const seen = new Set<string>();
  const merged: DocumentLifecycleEvent[] = [];
  for (const ev of [...existing, ...incoming]) {
    const key = `${ev.at}|${ev.type}|${ev.offsetMs}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(ev);
  }
  merged.sort((x, y) => x.offsetMs - y.offsetMs);
  return merged.slice(0, MAX_EVENTS);
}

async function handleOpen(rawBody: unknown) {
  const session = await getServerSession();
  if (
    !session ||
    (session.portal !== "A2A" &&
      session.portal !== "INSTITUTE" &&
      session.portal !== "STUDENT")
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = OpenSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid document lifecycle payload." },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const nowIso = new Date().toISOString();
  const lifecycleToken = crypto.randomBytes(16).toString("hex");
  const audit = await captureRequestAuditContext();

  const initialEvents: DocumentLifecycleEvent[] = [
    {
      at: nowIso,
      offsetMs: 0,
      type: "DOCUMENT_OPENED",
      trigger: "toolbar",
      detail: `Opened ${data.fileName}`,
    },
  ];

  const lifecycle: DocumentLifecycleMetadata = {
    token: lifecycleToken,
    status: "OPEN",
    documentTitle: data.documentTitle,
    fileName: data.fileName,
    mimeType: data.mimeType ?? null,
    documentUrl: data.documentUrl,
    ownerType: data.ownerType ?? "OTHER",
    ownerLabel: data.ownerLabel ?? null,
    openedAt: nowIso,
    closedAt: null,
    durationMs: 0,
    closeReason: null,
    viewport: data.viewport ?? null,
    clientTimezone: data.clientTimezone ?? null,
    interactionCounts: emptyInteractionCounts(),
    events: initialEvents,
  };

  const metadata: ActivityAuditMetadata = {
    ...audit.metadata,
    lifecycle,
  };

  const entityLabel = data.ownerLabel
    ? `${data.documentTitle} · ${data.ownerLabel}`
    : data.documentTitle;
  const details = formatLifecycleDetailsSummary(lifecycle);

  if (session.portal === "A2A") {
    return withSessionRls(session, async () => {
      const ctx = await resolveA2AContext(session.email);
      if (!ctx.isAuthorized) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const [inserted] = await db
        .insert(a2aActivities)
        .values({
          actorEmail: session.email.trim().toLowerCase(),
          actorName: ctx.staff?.fullName ?? session.name ?? null,
          actorStaffCode: ctx.staff?.staffCode ?? null,
          action: "DOCUMENT_VIEWED",
          entityType: "DOCUMENT",
          entityLabel,
          departmentId: ctx.scopedDepartmentIds[0] ?? null,
          details,
          ipAddress: audit.ipAddress,
          userAgent: audit.userAgent,
          sessionId: audit.sessionId,
          metadata,
        })
        .returning({ id: a2aActivities.id });

      return NextResponse.json({
        ok: true,
        logId: inserted?.id ?? null,
        lifecycleToken,
        portal: "A2A",
      });
    });
  }

  if (session.portal === "INSTITUTE") {
    const instCtx = await resolveInstituteContext(session.email);
    if (!instCtx || instCtx.institute.validationStatus !== "VALIDATED") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return withSessionRls(
      session,
      async () => {
        const [inserted] = await db
          .insert(instituteActivities)
          .values({
            instituteId: instCtx.institute.id,
            actorEmail: session.email.trim().toLowerCase(),
            actorName: instCtx.member?.fullName ?? session.name ?? null,
            actorMemberCode: instCtx.member?.memberCode ?? null,
            action: "DOCUMENT_VIEWED",
            entityType: "DOCUMENT",
            entityLabel,
            departmentId: instCtx.scopedDepartmentIds[0] ?? null,
            details,
            ipAddress: audit.ipAddress,
            userAgent: audit.userAgent,
            sessionId: audit.sessionId,
            metadata,
          })
          .returning({ id: instituteActivities.id });

        return NextResponse.json({
          ok: true,
          logId: inserted?.id ?? null,
          lifecycleToken,
          portal: "INSTITUTE",
        });
      },
      { instituteId: instCtx.institute.id },
    );
  }

  // STUDENT portal: append-only audit_logs record
  await withRlsContext({ mode: "auth_system" }, (tx) =>
    tx.insert(auditLogs).values({
      actorUserId: session.userId ? Number(session.userId) || null : null,
      action: "DOCUMENT_VIEWED",
      entityType: "DOCUMENT",
      entityId: data.fileName,
      ipAddress: audit.ipAddress,
      metadata: {
        device: audit.metadata.device,
        documentTitle: data.documentTitle,
        fileName: data.fileName,
        ownerLabel: data.ownerLabel ?? null,
      },
    }),
  );

  return NextResponse.json({
    ok: true,
    logId: null,
    lifecycleToken: null,
    portal: "STUDENT",
  });
}

async function handleUpdate(rawBody: unknown) {
  const session = await getServerSession();
  if (!session || (session.portal !== "A2A" && session.portal !== "INSTITUTE")) {
    return NextResponse.json({ ok: true });
  }

  const parsed = UpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid lifecycle update payload." },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const actorEmail = session.email.trim().toLowerCase();

  if (session.portal === "A2A") {
    return withSessionRls(session, async () => {
      const [row] = await db
        .select()
        .from(a2aActivities)
        .where(
          and(
            eq(a2aActivities.id, data.logId),
            eq(a2aActivities.actorEmail, actorEmail),
            eq(a2aActivities.entityType, "DOCUMENT"),
          ),
        )
        .limit(1);

      if (!row) {
        return NextResponse.json({ error: "Log not found." }, { status: 404 });
      }
      const meta = (row.metadata ?? {}) as ActivityAuditMetadata;
      const lifecycle = meta.lifecycle;
      if (!lifecycle || !tokensMatch(lifecycle.token, data.lifecycleToken)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const incoming = data.events ?? [];
      const mergedEvents = mergeEvents(lifecycle.events ?? [], incoming);
      if (
        data.closed &&
        !mergedEvents.some((ev) => ev.type === "DOCUMENT_CLOSED")
      ) {
        const closedAt = data.closedAt ?? new Date().toISOString();
        const duration = Math.max(
          lifecycle.durationMs ?? 0,
          data.durationMs ?? 0,
        );
        mergedEvents.push({
          at: closedAt,
          offsetMs: duration,
          type: "DOCUMENT_CLOSED",
          trigger: data.closeReason === "ESCAPE_KEY" ? "keyboard" : "browser",
          detail: `Closed document viewer (${data.closeReason ?? "CLOSED"})`,
        });
      }

      const updatedLifecycle: DocumentLifecycleMetadata = {
        ...lifecycle,
        status: data.closed ? "CLOSED" : lifecycle.status,
        closedAt: data.closed
          ? (data.closedAt ?? lifecycle.closedAt ?? new Date().toISOString())
          : lifecycle.closedAt,
        durationMs: Math.max(lifecycle.durationMs ?? 0, data.durationMs ?? 0),
        closeReason: data.closed
          ? (data.closeReason ?? lifecycle.closeReason ?? "CLOSED")
          : lifecycle.closeReason,
        events: mergedEvents.slice(0, MAX_EVENTS),
        interactionCounts: computeInteractionCounts(mergedEvents),
      };

      const nextMeta: ActivityAuditMetadata = {
        ...meta,
        lifecycle: updatedLifecycle,
      };

      await db
        .update(a2aActivities)
        .set({
          metadata: nextMeta,
          details: formatLifecycleDetailsSummary(updatedLifecycle),
        })
        .where(eq(a2aActivities.id, row.id));

      return NextResponse.json({ ok: true });
    });
  }

  const instCtx = await resolveInstituteContext(session.email);
  if (!instCtx) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return withSessionRls(
    session,
    async () => {
      const [row] = await db
        .select()
        .from(instituteActivities)
        .where(
          and(
            eq(instituteActivities.id, data.logId),
            eq(instituteActivities.instituteId, instCtx.institute.id),
            eq(instituteActivities.actorEmail, actorEmail),
            eq(instituteActivities.entityType, "DOCUMENT"),
          ),
        )
        .limit(1);

      if (!row) {
        return NextResponse.json({ error: "Log not found." }, { status: 404 });
      }
      const meta = (row.metadata ?? {}) as ActivityAuditMetadata;
      const lifecycle = meta.lifecycle;
      if (!lifecycle || !tokensMatch(lifecycle.token, data.lifecycleToken)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const incoming = data.events ?? [];
      const mergedEvents = mergeEvents(lifecycle.events ?? [], incoming);
      if (
        data.closed &&
        !mergedEvents.some((ev) => ev.type === "DOCUMENT_CLOSED")
      ) {
        const closedAt = data.closedAt ?? new Date().toISOString();
        const duration = Math.max(
          lifecycle.durationMs ?? 0,
          data.durationMs ?? 0,
        );
        mergedEvents.push({
          at: closedAt,
          offsetMs: duration,
          type: "DOCUMENT_CLOSED",
          trigger: data.closeReason === "ESCAPE_KEY" ? "keyboard" : "browser",
          detail: `Closed document viewer (${data.closeReason ?? "CLOSED"})`,
        });
      }

      const updatedLifecycle: DocumentLifecycleMetadata = {
        ...lifecycle,
        status: data.closed ? "CLOSED" : lifecycle.status,
        closedAt: data.closed
          ? (data.closedAt ?? lifecycle.closedAt ?? new Date().toISOString())
          : lifecycle.closedAt,
        durationMs: Math.max(lifecycle.durationMs ?? 0, data.durationMs ?? 0),
        closeReason: data.closed
          ? (data.closeReason ?? lifecycle.closeReason ?? "CLOSED")
          : lifecycle.closeReason,
        events: mergedEvents.slice(0, MAX_EVENTS),
        interactionCounts: computeInteractionCounts(mergedEvents),
      };

      const nextMeta: ActivityAuditMetadata = {
        ...meta,
        lifecycle: updatedLifecycle,
      };

      await db
        .update(instituteActivities)
        .set({
          metadata: nextMeta,
          details: formatLifecycleDetailsSummary(updatedLifecycle),
        })
        .where(eq(instituteActivities.id, row.id));

      return NextResponse.json({ ok: true });
    },
    { instituteId: instCtx.institute.id },
  );
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.json();
    if (
      rawBody &&
      typeof rawBody === "object" &&
      ("logId" in rawBody || (rawBody as { action?: string }).action === "UPDATE")
    ) {
      return await handleUpdate(rawBody);
    }
    return await handleOpen(rawBody);
  } catch (err) {
    console.error("[document-lifecycle] POST error:", err);
    return NextResponse.json(
      { error: "Unable to record document lifecycle event." },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const rawBody = await req.json();
    return await handleUpdate(rawBody);
  } catch (err) {
    console.error("[document-lifecycle] PATCH error:", err);
    return NextResponse.json(
      { error: "Unable to update document lifecycle event." },
      { status: 500 },
    );
  }
}
