import { z } from "zod";
import { publicRoute, route } from "../router.js";
import { readJson, json, HttpError } from "../http.js";
import { getCtx, sessionCookie, clearCookie, oidcConfigured, demoAuthEnabled, oidcStart, oidcCallback, getCtxFor } from "../auth.js";
import { DEMO_TENANTS, PERSONAS, ensureSeeded } from "../seed.js";
import { audit } from "../audit.js";
import { ROLE_LABELS } from "../../shared/rbac.js";

publicRoute("GET", "/meta", async () => ({
  demoAuth: demoAuthEnabled(),
  oidc: { configured: oidcConfigured(), issuer: oidcConfigured() ? new URL(process.env.OIDC_ISSUER!).host : null },
  tenants: demoAuthEnabled() ? DEMO_TENANTS.map((t) => ({ id: t.id, name: t.name })) : [],
  personas: demoAuthEnabled() ? PERSONAS.map((p) => ({ id: p.id, name: p.name, role: p.role, roleLabel: ROLE_LABELS[p.role], title: p.title })) : [],
}), { limit: 300 });

publicRoute("GET", "/session", async ({ req, ip }) => {
  const ctx = await getCtx(req, ip);
  if (!ctx) return { authenticated: false };
  return { authenticated: true, mode: ctx.mode, tenant: { id: ctx.tenantId, name: ctx.tenantName }, user: ctx.user };
}, { limit: 300 });

const DemoLogin = z.object({ tenantId: z.string().max(64), personaId: z.string().max(64) });
publicRoute("POST", "/auth/demo-login", async ({ req, ip }) => {
  if (!demoAuthEnabled()) throw new HttpError(403, "Demo authentication is disabled");
  const body = DemoLogin.parse(await readJson(req));
  const tenant = DEMO_TENANTS.find((t) => t.id === body.tenantId);
  const persona = PERSONAS.find((p) => p.id === body.personaId);
  if (!tenant || !persona) throw new HttpError(400, "Unknown demo tenant or persona");
  await ensureSeeded(tenant.id);
  const ctx = await getCtxFor(tenant.id, persona.id, "demo", ip);
  await audit(ctx, "auth.login.demo", "user", persona.id, { note: "DEMO authentication — not production security" });
  return json({ ok: true }, 200, { "Set-Cookie": await sessionCookie(req, { uid: persona.id, tid: tenant.id, mode: "demo" }) });
}, { limit: 20 });

publicRoute("POST", "/auth/logout", async ({ req, ip }) => {
  const ctx = await getCtx(req, ip);
  if (ctx) await audit(ctx, "auth.logout", "user", ctx.user.id);
  return json({ ok: true }, 200, { "Set-Cookie": clearCookie(req) });
});

publicRoute("GET", "/auth/oidc/login", async ({ req }) => new Response(null, { status: 302, headers: { Location: await oidcStart(req) } }), { limit: 20 });
publicRoute("GET", "/auth/oidc/callback", async ({ req, ip }) => {
  try {
    const { cookie } = await oidcCallback(req, ip);
    return new Response(null, { status: 302, headers: { Location: "/factory/", "Set-Cookie": cookie } });
  } catch (e: any) {
    return new Response(null, { status: 302, headers: { Location: `/factory/login?error=${encodeURIComponent(e?.message || "OIDC login failed")}` } });
  }
}, { limit: 20 });

route("GET", "/whoami", async ({ ctx }) => ctx);
