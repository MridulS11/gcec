import type { ActivityAuditMetadata } from "@/lib/activity-metadata";

export function maskIpAddress(
  ip: string | null | undefined,
): string | null {
  const val = ip?.trim();
  if (!val) return null;
  if (val.toLowerCase() === "unknown" || val === "::1" || val === "127.0.0.1") {
    return val;
  }
  if (val.includes(".")) {
    const parts = val.split(".");
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.•••.•••`;
    }
  }
  if (val.includes(":")) {
    const parts = val.split(":").filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0]}:${parts[1]}:••••`;
    }
  }
  return "•••.•••";
}

export function maskEmailAddress(email: string | null | undefined): string {
  const val = email?.trim();
  if (!val) return "";
  const atIdx = val.indexOf("@");
  if (atIdx <= 0) return "***";
  const local = val.slice(0, atIdx);
  const domain = val.slice(atIdx + 1);
  return `${local[0]}***@${domain}`;
}

export function maskSessionId(id: string | null | undefined): string | null {
  const val = id?.trim();
  if (!val) return null;
  if (val.length <= 4) return "••••";
  return `••••${val.slice(-4)}`;
}

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const URL_PATTERN = /https?:\/\/[^\s"'<>]+/gi;

export function redactTextSensitivePatterns(
  text: string | null | undefined,
): string | null {
  if (!text) return text ?? null;
  return text
    .replace(EMAIL_PATTERN, (match) => maskEmailAddress(match))
    .replace(URL_PATTERN, "[restricted-url]");
}

function cloneMetadataWithoutToken(
  raw: unknown,
): ActivityAuditMetadata | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const copy = structuredClone(raw) as ActivityAuditMetadata;
  if (copy.lifecycle && typeof copy.lifecycle === "object") {
    delete copy.lifecycle.token;
  }
  return copy;
}

export function sanitizeActivityForViewer<
  T extends {
    actorEmail: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    sessionId?: string | null;
    details?: string | null;
    metadata?: unknown;
  },
>(record: T, canViewSensitive: boolean): T & { sensitiveRedacted: boolean } {
  const safeMeta = cloneMetadataWithoutToken(record.metadata);

  if (canViewSensitive) {
    return {
      ...record,
      metadata: safeMeta ?? {},
      sensitiveRedacted: false,
    };
  }

  if (safeMeta) {
    if (safeMeta.request && typeof safeMeta.request === "object") {
      delete safeMeta.request.referer;
      delete safeMeta.request.origin;
      delete safeMeta.request.geoCity;
      delete safeMeta.request.acceptLanguage;
    }
    if (safeMeta.lifecycle && typeof safeMeta.lifecycle === "object") {
      safeMeta.lifecycle.documentUrl =
        "[Restricted — requires Show Sensitive Info permission]";
      if (Array.isArray(safeMeta.lifecycle.events)) {
        safeMeta.lifecycle.events = safeMeta.lifecycle.events.map((ev) => ({
          ...ev,
          detail: redactTextSensitivePatterns(ev.detail) ?? ev.detail,
        }));
      }
    }
  }

  return {
    ...record,
    actorEmail: maskEmailAddress(record.actorEmail),
    ipAddress: maskIpAddress(record.ipAddress),
    sessionId: maskSessionId(record.sessionId),
    userAgent: null,
    details: redactTextSensitivePatterns(record.details),
    metadata: safeMeta ?? {},
    sensitiveRedacted: true,
  };
}
