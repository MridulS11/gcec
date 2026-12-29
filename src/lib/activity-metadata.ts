import { headers } from "next/headers";
import { getServerSession } from "@/lib/demo-session";

export type DocumentTriggerSource =
  | "mouse"
  | "keyboard"
  | "browser"
  | "toolbar";

export interface DocumentLifecycleEvent {
  at: string;
  offsetMs: number;
  type: string;
  trigger: DocumentTriggerSource;
  detail: string;
  target?: string;
}

export interface DocumentInteractionCounts {
  rightClick: number;
  copy: number;
  saveShortcut: number;
  printShortcut: number;
  screenshotKey: number;
  devToolsShortcut: number;
  selectAll: number;
  dragAttempt: number;
  viewSource: number;
  focusLossAfterContextMenu: number;
  other: number;
}

export interface DocumentLifecycleMetadata {
  token?: string;
  status: "OPEN" | "CLOSED";
  documentTitle: string;
  fileName: string;
  mimeType?: string | null;
  documentUrl: string;
  ownerType?: "STUDENT" | "INSTITUTE" | "OTHER";
  ownerLabel?: string | null;
  openedAt: string;
  closedAt: string | null;
  durationMs: number;
  closeReason?: string | null;
  viewport?: {
    width: number;
    height: number;
    devicePixelRatio?: number;
  } | null;
  clientTimezone?: string | null;
  interactionCounts: DocumentInteractionCounts;
  events: DocumentLifecycleEvent[];
}

export interface ParsedDeviceInfo {
  browser: string;
  os: string;
  deviceType: "Desktop" | "Mobile" | "Tablet" | "Bot" | "Unknown";
  summary: string;
}

export interface ActivityAuditMetadata {
  device?: ParsedDeviceInfo;
  request?: {
    referer?: string | null;
    origin?: string | null;
    acceptLanguage?: string | null;
    secChUaPlatform?: string | null;
    secChUaMobile?: string | null;
    geoCountry?: string | null;
    geoRegion?: string | null;
    geoCity?: string | null;
  };
  actor?: {
    portal?: string;
    role?: string;
    accessLevel?: string;
  };
  lifecycle?: DocumentLifecycleMetadata;
  [key: string]: unknown;
}

export interface CapturedAuditContext {
  ipAddress: string | null;
  userAgent: string | null;
  sessionId: string | null;
  metadata: ActivityAuditMetadata;
}

export function emptyInteractionCounts(): DocumentInteractionCounts {
  return {
    rightClick: 0,
    copy: 0,
    saveShortcut: 0,
    printShortcut: 0,
    screenshotKey: 0,
    devToolsShortcut: 0,
    selectAll: 0,
    dragAttempt: 0,
    viewSource: 0,
    focusLossAfterContextMenu: 0,
    other: 0,
  };
}

export function computeInteractionCounts(
  events: DocumentLifecycleEvent[],
): DocumentInteractionCounts {
  const counts = emptyInteractionCounts();
  for (const ev of events) {
    switch (ev.type) {
      case "RIGHT_CLICK":
        counts.rightClick += 1;
        break;
      case "COPY_EVENT":
      case "COPY_SHORTCUT":
        counts.copy += 1;
        break;
      case "SAVE_SHORTCUT":
        counts.saveShortcut += 1;
        break;
      case "PRINT_SHORTCUT":
      case "PRINT_DIALOG":
        counts.printShortcut += 1;
        break;
      case "SCREENSHOT_SHORTCUT":
        counts.screenshotKey += 1;
        break;
      case "DEVTOOLS_SHORTCUT":
        counts.devToolsShortcut += 1;
        break;
      case "SELECT_ALL_SHORTCUT":
        counts.selectAll += 1;
        break;
      case "DRAG_ATTEMPT":
        counts.dragAttempt += 1;
        break;
      case "VIEW_SOURCE_SHORTCUT":
        counts.viewSource += 1;
        break;
      case "FOCUS_LOSS_AFTER_CONTEXT_MENU":
        counts.focusLossAfterContextMenu += 1;
        break;
      case "DOCUMENT_OPENED":
      case "DOCUMENT_CLOSED":
      case "TAB_HIDDEN":
      case "TAB_VISIBLE":
        break;
      default:
        counts.other += 1;
        break;
    }
  }
  return counts;
}

export function parseUserAgent(
  ua: string | null | undefined,
  hints?: { platform?: string | null; mobile?: string | null },
): ParsedDeviceInfo {
  const raw = ua?.trim() || "";
  if (!raw) {
    return {
      browser: "Unknown Browser",
      os: "Unknown OS",
      deviceType: "Unknown",
      summary: "Unknown browser / device",
    };
  }

  let browser = "Browser";
  if (/EdgA?\/([\d.]+)/.test(raw)) {
    browser = `Edge ${RegExp.$1.split(".")[0]}`;
  } else if (/OPR\/([\d.]+)/.test(raw)) {
    browser = `Opera ${RegExp.$1.split(".")[0]}`;
  } else if (/Chrome\/([\d.]+)/.test(raw) && !/Chromium\//.test(raw)) {
    browser = `Chrome ${RegExp.$1.split(".")[0]}`;
  } else if (/Firefox\/([\d.]+)/.test(raw)) {
    browser = `Firefox ${RegExp.$1.split(".")[0]}`;
  } else if (/Version\/([\d.]+).*Safari\//.test(raw)) {
    browser = `Safari ${RegExp.$1.split(".")[0]}`;
  } else if (/Safari\//.test(raw)) {
    browser = "Safari";
  } else if (/curl\//i.test(raw)) {
    browser = "cURL";
  }

  let os = "Unknown OS";
  const cleanedPlatform = hints?.platform?.replace(/"/g, "").trim();
  if (/Windows NT 10\.0/.test(raw)) {
    os = "Windows 10/11";
  } else if (/Windows/.test(raw)) {
    os = "Windows";
  } else if (/iPhone|iPad|iPod/.test(raw)) {
    const iosMatch = /OS (\d+[_.]\d+)/.exec(raw);
    os = iosMatch ? `iOS ${iosMatch[1].replace("_", ".")}` : "iOS";
  } else if (/Android ([\d.]+)/.test(raw)) {
    os = `Android ${RegExp.$1.split(".")[0]}`;
  } else if (/Android/.test(raw)) {
    os = "Android";
  } else if (/Mac OS X (\d+[_.]\d+)/.test(raw)) {
    os = `macOS ${RegExp.$1.replace(/_/g, ".")}`;
  } else if (/Mac OS X/.test(raw)) {
    os = "macOS";
  } else if (/CrOS/.test(raw)) {
    os = "ChromeOS";
  } else if (/Linux/.test(raw)) {
    os = "Linux";
  } else if (cleanedPlatform) {
    os = cleanedPlatform;
  }

  let deviceType: ParsedDeviceInfo["deviceType"] = "Desktop";
  if (/bot|crawl|spider|slurp|headless/i.test(raw)) {
    deviceType = "Bot";
  } else if (/iPad|Tablet|PlayBook|Silk/i.test(raw)) {
    deviceType = "Tablet";
  } else if (
    hints?.mobile === "?1" ||
    /Mobi|iPhone|iPod|Android.*Mobile/i.test(raw)
  ) {
    deviceType = "Mobile";
  }

  return {
    browser,
    os,
    deviceType,
    summary: `${browser} on ${os} (${deviceType})`,
  };
}

/**
 * Extracts the client IP from trusted proxy headers only, mirroring `getClientIp`.
 */
export function extractClientIpFromHeaders(h: Headers): string {
  if (process.env.VERCEL === "1") {
    const vercelIp = h.get("x-vercel-forwarded-for");
    return vercelIp ? vercelIp.split(",")[0]!.trim() : "unknown";
  }

  const customHeader = process.env.TRUSTED_PROXY_HEADER?.trim().toLowerCase();
  if (customHeader) {
    const val = h.get(customHeader);
    if (val) return val.split(",")[0]!.trim();
  }

  const vercelIp = h.get("x-vercel-forwarded-for");
  if (vercelIp) return vercelIp.split(",")[0]!.trim();

  const cfIp = h.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();

  const xff = h.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1]!;
  }

  const realIp = h.get("x-real-ip");
  if (realIp) return realIp.trim();

  return "unknown";
}

function decodeHeaderValue(val: string | null): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}

export async function captureRequestAuditContext(
  extra?: Record<string, unknown>,
): Promise<CapturedAuditContext> {
  let ipAddress: string | null = null;
  let userAgent: string | null = null;
  let sessionId: string | null = null;
  const metadata: ActivityAuditMetadata = {};

  try {
    const h = await headers();
    ipAddress = extractClientIpFromHeaders(h);
    userAgent = h.get("user-agent")?.trim() || null;

    const secChUaPlatform = h.get("sec-ch-ua-platform")?.trim() || null;
    const secChUaMobile = h.get("sec-ch-ua-mobile")?.trim() || null;

    metadata.device = parseUserAgent(userAgent, {
      platform: secChUaPlatform,
      mobile: secChUaMobile,
    });

    const requestMeta: NonNullable<ActivityAuditMetadata["request"]> = {};
    const referer = h.get("referer")?.trim();
    const origin = h.get("origin")?.trim();
    const acceptLanguage = h.get("accept-language")?.trim();
    const geoCountry = decodeHeaderValue(h.get("x-vercel-ip-country"));
    const geoRegion = decodeHeaderValue(h.get("x-vercel-ip-country-region"));
    const geoCity = decodeHeaderValue(h.get("x-vercel-ip-city"));

    if (referer) requestMeta.referer = referer;
    if (origin) requestMeta.origin = origin;
    if (acceptLanguage) requestMeta.acceptLanguage = acceptLanguage;
    if (secChUaPlatform) requestMeta.secChUaPlatform = secChUaPlatform;
    if (secChUaMobile) requestMeta.secChUaMobile = secChUaMobile;
    if (geoCountry) requestMeta.geoCountry = geoCountry;
    if (geoRegion) requestMeta.geoRegion = geoRegion;
    if (geoCity) requestMeta.geoCity = geoCity;

    if (Object.keys(requestMeta).length > 0) {
      metadata.request = requestMeta;
    }
  } catch {
    // Outside a Next.js request context (e.g. script/test)
  }

  try {
    const session = await getServerSession();
    if (session) {
      sessionId = session.sid ?? null;
      metadata.actor = {
        portal: session.portal,
        role: session.role,
      };
    }
  } catch {
    // Outside a Next.js request context
  }

  if (extra && Object.keys(extra).length > 0) {
    Object.assign(metadata, extra);
  }

  return { ipAddress, userAgent, sessionId, metadata };
}

export function formatLifecycleDetailsSummary(
  lifecycle: Pick<
    DocumentLifecycleMetadata,
    | "fileName"
    | "documentTitle"
    | "ownerType"
    | "ownerLabel"
    | "durationMs"
    | "interactionCounts"
    | "status"
  >,
): string {
  const target = lifecycle.fileName || lifecycle.documentTitle || "document";
  const ownerPart = lifecycle.ownerLabel ? ` (${lifecycle.ownerLabel})` : "";
  const secs = Math.max(0, Math.round(lifecycle.durationMs / 1000));
  const durationPart =
    lifecycle.status === "OPEN" ? "currently open" : `viewed for ${secs}s`;

  const c = lifecycle.interactionCounts;
  const triggers: string[] = [];
  if (c.rightClick > 0)
    triggers.push(`${c.rightClick} right-click${c.rightClick === 1 ? "" : "s"}`);
  if (c.saveShortcut > 0)
    triggers.push(
      `${c.saveShortcut} save shortcut${c.saveShortcut === 1 ? "" : "s"}`,
    );
  if (c.printShortcut > 0)
    triggers.push(`${c.printShortcut} print trigger${c.printShortcut === 1 ? "" : "s"}`);
  if (c.copy > 0) triggers.push(`${c.copy} copy event${c.copy === 1 ? "" : "s"}`);
  if (c.screenshotKey > 0)
    triggers.push(
      `${c.screenshotKey} screenshot key${c.screenshotKey === 1 ? "" : "s"}`,
    );
  if (c.devToolsShortcut > 0)
    triggers.push(`${c.devToolsShortcut} DevTools shortcut`);
  if (c.dragAttempt > 0)
    triggers.push(
      `${c.dragAttempt} drag attempt${c.dragAttempt === 1 ? "" : "s"}`,
    );
  if (c.viewSource > 0) triggers.push(`${c.viewSource} view-source shortcut`);
  if (c.focusLossAfterContextMenu > 0)
    triggers.push(`${c.focusLossAfterContextMenu} post-menu focus loss`);

  const triggerPart =
    triggers.length > 0 ? triggers.join(", ") : "No copy/save triggers";

  return `${target}${ownerPart} · ${durationPart} · ${triggerPart}`;
}
