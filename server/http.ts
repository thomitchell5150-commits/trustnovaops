import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export const SECURITY_HEADERS: Record<string, string> = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
};

// Postgres renders timestamptz as "2026-01-02 03:04:05.678+00", which JS Date can't parse reliably.
const PG_TS = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d+)?)([+-]\d{2})(?::?(\d{2}))?$/;
const isoReplacer = (_k: string, v: unknown) => {
  if (typeof v !== "string" || v.length < 19 || v[10] !== " ") return v;
  const m = PG_TS.exec(v);
  return m ? new Date(`${m[1]}T${m[2]}${m[3]}:${m[4] || "00"}`).toISOString() : v;
};

export function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data, isoReplacer), { status, headers: { ...SECURITY_HEADERS, ...extra } });
}

export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) return json({ error: err.message, details: err.details }, err.status);
  if (err instanceof ZodError) {
    return json({ error: "Validation failed", details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, 400);
  }
  console.error("Unhandled API error", err);
  return json({ error: "Internal server error" }, 500);
}

export async function readJson(req: Request): Promise<unknown> {
  const len = Number(req.headers.get("content-length") || "0");
  if (len > 256_000) throw new HttpError(413, "Request body too large");
  const text = await req.text();
  if (text.length > 256_000) throw new HttpError(413, "Request body too large");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON body");
  }
}
