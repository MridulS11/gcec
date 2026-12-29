import { type NextRequest } from "next/server";
import { STATE_CHANGING_METHODS } from "./csrf";

/** 6 MB allows a 5 MB file upload plus multipart/form-data boundary overhead. */
export const UPLOAD_MAX_BYTES = 6 * 1024 * 1024;
/** 1 MB cap for rich JSON payloads (custom sections, CSV course/subject imports, profiles). */
export const RICH_JSON_MAX_BYTES = 1 * 1024 * 1024;
/** 256 KB strict cap for all other JSON API routes. */
export const DEFAULT_JSON_MAX_BYTES = 256 * 1024;

const UPLOAD_ROUTE_PREFIXES = [
  "/api/images/upload",
  "/api/student/upload",
  "/api/institute/upload",
];

const RICH_JSON_ROUTE_PREFIXES = [
  "/api/institute/profile",
  "/api/institute/onboarding",
  "/api/student/profile",
  "/api/institute/courses",
  "/api/institute/course-subjects",
];

export function getPayloadLimitBytes(pathname: string): {
  maxBytes: number;
  isMultipartRoute: boolean;
} {
  if (UPLOAD_ROUTE_PREFIXES.some((p) => pathname.startsWith(p))) {
    return { maxBytes: UPLOAD_MAX_BYTES, isMultipartRoute: true };
  }
  if (RICH_JSON_ROUTE_PREFIXES.some((p) => pathname.startsWith(p))) {
    return { maxBytes: RICH_JSON_MAX_BYTES, isMultipartRoute: false };
  }
  return { maxBytes: DEFAULT_JSON_MAX_BYTES, isMultipartRoute: false };
}

export type PayloadLimitResult =
  | { ok: true }
  | { ok: false; status: 400 | 413; error: string };

/**
 * Enforces strict request payload size bounds across state-changing API routes
 * (#10, #11, #77), including a streaming byte-count fallback for chunked bodies.
 */
export async function enforcePayloadLimit(
  req: NextRequest,
): Promise<PayloadLimitResult> {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    return { ok: true };
  }

  const { maxBytes, isMultipartRoute } = getPayloadLimitBytes(
    req.nextUrl.pathname,
  );
  const contentLengthHeader = req.headers.get("content-length")?.trim();

  if (contentLengthHeader !== undefined && contentLengthHeader !== "") {
    if (!/^\d+$/.test(contentLengthHeader)) {
      return {
        ok: false,
        status: 400,
        error: "Invalid Content-Length header.",
      };
    }
    const contentLength = Number(contentLengthHeader);
    if (!Number.isSafeInteger(contentLength) || contentLength < 0) {
      return {
        ok: false,
        status: 400,
        error: "Invalid Content-Length header.",
      };
    }
    if (contentLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: "Request payload exceeds the maximum allowed size.",
      };
    }
    return { ok: true };
  }

  // Fallback for chunked requests missing Content-Length on non-multipart JSON routes.
  if (!isMultipartRoute && req.body) {
    try {
      const cloned = req.clone();
      const reader = cloned.body?.getReader();
      if (reader) {
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            return {
              ok: false,
              status: 413,
              error: "Request payload exceeds the maximum allowed size.",
            };
          }
        }
      }
    } catch {
      // Allow downstream route handler to reject malformed bodies.
    }
  }

  return { ok: true };
}
