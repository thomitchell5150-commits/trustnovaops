import { createHmac, randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import * as jose from "jose";
import { db, t } from "../db/index.js";
import { HttpError } from "./http.js";
import { can, type Permission, type Role, ROLES } from "../shared/rbac.js";
import { audit } from "./audit.js";

export interface Ctx {
  tenantId: string;
  tenantName: string;
  user: { id: string; name: string; email: string; role: Role };
  mode: "demo" | "oidc";
  ip: string;
}

const COOKIE = "tno_session";
const SESSION_TTL_S = 8 * 60 * 60;
let cachedSecret: string | null = null;

async function sessionSecret(): Promise<string> {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32) return process.env.SESSION_SECRET;
  if (cachedSecret) return cachedSecret;
  // Fallback: a random server-side key generated once and kept in the database (never exposed by the API).
  const candidate = randomBytes(32).toString("hex");
  await db.insert(t.appSecrets).values({ key: "session_signing_key", value: candidate }).onConflictDoNothing();
  const [row] = await db.select().from(t.appSecrets).where(eq(t.appSecrets.key, "session_signing_key"));
  if (!row) throw new HttpError(503, "Session signing key unavailable");
  cachedSecret = row.value;
  return row.value;
}

const b64 = (s: string) => Buffer.from(s).toString("base64url");
async function sign(payload: object) {
  const body = b64(JSON.stringify(payload));
  const mac = createHmac("sha256", await sessionSecret()).update(body).digest("base64url");
  return `${body}.${mac}`;
}
async function verify(token: string): Promise<any | null> {
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = createHmac("sha256", await sessionSecret()).update(body).digest("base64url");
  const a = Buffer.from(mac), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    if (!p.exp || p.exp < Math.floor(Date.now() / 1000)) return null;
    return p;
  } catch {
    return null;
  }
}

function readCookie(req: Request, name: string) {
  const raw = req.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

const isLocal = (req: Request) => new URL(req.url).protocol === "http:";
export async function sessionCookie(req: Request, payload: { uid: string; tid: string; mode: "demo" | "oidc" }) {
  const token = await sign({ ...payload, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_S });
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_S}${isLocal(req) ? "" : "; Secure"}`;
}
export const clearCookie = (req: Request) => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isLocal(req) ? "" : "; Secure"}`;

export const clientIp = (req: Request, ctxIp?: string) => ctxIp || req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

/** Resolves the caller. Returns null if there is no valid session (callers must fail closed). */
export async function getCtx(req: Request, ip: string): Promise<Ctx | null> {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const p = await verify(token);
  if (!p) return null;
  // Re-read the user on every request so role changes and deactivation take effect immediately.
  const [u] = await db.select().from(t.users).where(and(eq(t.users.tenantId, p.tid), eq(t.users.id, p.uid)));
  if (!u || u.status !== "active" || !(ROLES as readonly string[]).includes(u.role)) return null;
  const [tenant] = await db.select().from(t.tenants).where(eq(t.tenants.id, p.tid));
  if (!tenant) return null;
  return { tenantId: p.tid, tenantName: tenant.name, user: { id: u.id, name: u.name, email: u.email, role: u.role as Role }, mode: p.mode, ip };
}

export function requireCtx(ctx: Ctx | null): Ctx {
  if (!ctx) throw new HttpError(401, "Authentication required");
  return ctx;
}

export async function requirePerm(ctx: Ctx, perm: Permission, entity?: { type: string; id?: string }) {
  if (!can(ctx.user.role, perm)) {
    await audit(ctx, `authz.denied:${perm}`, entity?.type, entity?.id, { role: ctx.user.role }, "denied");
    throw new HttpError(403, `Your role (${ctx.user.role}) is not authorized for ${perm}`);
  }
}

// ---------- OIDC (authorization code + PKCE) ----------
export const oidcConfigured = () => Boolean(process.env.OIDC_ISSUER && process.env.OIDC_CLIENT_ID && process.env.OIDC_CLIENT_SECRET);
export const demoAuthEnabled = () => process.env.DEMO_AUTH_ENABLED !== "false";

let discovery: any = null;
async function oidcDiscovery() {
  if (discovery) return discovery;
  const issuer = process.env.OIDC_ISSUER!.replace(/\/$/, "");
  const res = await fetch(`${issuer}/.well-known/openid-configuration`);
  if (!res.ok) throw new HttpError(502, "OIDC discovery failed");
  discovery = await res.json();
  return discovery;
}
const redirectUri = (req: Request) => `${new URL(req.url).origin}/api/v1/auth/oidc/callback`;

export async function oidcStart(req: Request): Promise<string> {
  if (!oidcConfigured()) throw new HttpError(404, "OIDC is not configured");
  const d = await oidcDiscovery();
  const state = randomBytes(16).toString("base64url");
  const nonce = randomBytes(16).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  await db.insert(t.oidcStates).values({ state, nonce, codeVerifier: verifier });
  const u = new URL(d.authorization_endpoint);
  u.search = new URLSearchParams({
    response_type: "code", client_id: process.env.OIDC_CLIENT_ID!, redirect_uri: redirectUri(req),
    scope: process.env.OIDC_SCOPES || "openid profile email", state, nonce, code_challenge: challenge, code_challenge_method: "S256",
  }).toString();
  return u.toString();
}

const ROLE_CLAIM_MAP: Record<string, Role> = {
  "tno-admin": "administrator", "tno-security-admin": "security_administrator", "tno-analyst": "analyst",
  "tno-ai-engineer": "ai_engineer", "tno-compliance": "compliance_officer", "tno-executive": "executive_viewer",
};

export async function oidcCallback(req: Request, ip: string): Promise<{ cookie: string }> {
  if (!oidcConfigured()) throw new HttpError(404, "OIDC is not configured");
  const url = new URL(req.url);
  const code = url.searchParams.get("code"), state = url.searchParams.get("state");
  if (!code || !state) throw new HttpError(400, "Missing code or state");
  const [st] = await db.select().from(t.oidcStates).where(eq(t.oidcStates.state, state));
  if (!st || Date.now() - new Date(st.createdAt).getTime() > 10 * 60_000) throw new HttpError(400, "Invalid or expired state");
  await db.delete(t.oidcStates).where(eq(t.oidcStates.state, state));
  const d = await oidcDiscovery();
  const tokenRes = await fetch(d.token_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code", code, redirect_uri: redirectUri(req), code_verifier: st.codeVerifier,
      client_id: process.env.OIDC_CLIENT_ID!, client_secret: process.env.OIDC_CLIENT_SECRET!,
    }),
  });
  if (!tokenRes.ok) throw new HttpError(401, "OIDC token exchange failed");
  const tokens = await tokenRes.json();
  // Tokens are verified and then discarded: nothing is sent to or stored in the browser except the session cookie.
  const jwks = jose.createRemoteJWKSet(new URL(d.jwks_uri));
  const { payload } = await jose.jwtVerify(tokens.id_token, jwks, { issuer: d.issuer, audience: process.env.OIDC_CLIENT_ID! });
  if (payload.nonce !== st.nonce) throw new HttpError(401, "OIDC nonce mismatch");
  const tenantId = process.env.OIDC_TENANT_ID || "primary";
  const email = String(payload.email || "").toLowerCase();
  const sub = String(payload.sub);
  const claimName = process.env.OIDC_ROLE_CLAIM || "roles";
  const claimVals = ([] as unknown[]).concat((payload as any)[claimName] || []).map(String);
  const mapped = claimVals.map((v) => ROLE_CLAIM_MAP[v]).find(Boolean);
  await db.insert(t.tenants).values({ id: tenantId, name: process.env.OIDC_TENANT_NAME || "Primary Tenant", demo: false }).onConflictDoNothing();
  const existing = (await db.select().from(t.users).where(eq(t.users.tenantId, tenantId))).find((u) => u.oidcSubject === sub || (email && u.email.toLowerCase() === email));
  let userId: string;
  if (existing) {
    if (existing.status !== "active") throw new HttpError(403, "User is deactivated");
    userId = existing.id;
    await db.update(t.users).set({ oidcSubject: sub, lastLoginAt: new Date().toISOString(), authProvider: "oidc" }).where(and(eq(t.users.tenantId, tenantId), eq(t.users.id, userId)));
  } else {
    if (!mapped) throw new HttpError(403, "No authorized role is assigned to this identity (fail closed)");
    userId = `USR-${sub.slice(0, 12)}`;
    await db.insert(t.users).values({ tenantId, id: userId, email, name: String(payload.name || email || sub), role: mapped, authProvider: "oidc", oidcSubject: sub, lastLoginAt: new Date().toISOString() });
  }
  const ctx = await getCtxFor(tenantId, userId, "oidc", ip);
  await audit(ctx, "auth.login.oidc", "user", userId, {});
  return { cookie: await sessionCookie(req, { uid: userId, tid: tenantId, mode: "oidc" }) };
}

export async function getCtxFor(tenantId: string, userId: string, mode: "demo" | "oidc", ip: string): Promise<Ctx> {
  const [u] = await db.select().from(t.users).where(and(eq(t.users.tenantId, tenantId), eq(t.users.id, userId)));
  const [tenant] = await db.select().from(t.tenants).where(eq(t.tenants.id, tenantId));
  if (!u || !tenant) throw new HttpError(401, "Unknown user");
  return { tenantId, tenantName: tenant.name, user: { id: u.id, name: u.name, email: u.email, role: u.role as Role }, mode, ip };
}
