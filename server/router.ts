import { HttpError, json, errorResponse, SECURITY_HEADERS } from "./http.js";
import { getCtx, requireCtx, type Ctx } from "./auth.js";
import { rateLimit } from "./ratelimit.js";

export type Handler = (a: { ctx: Ctx; req: Request; params: Record<string, string>; url: URL; ip: string }) => Promise<unknown>;
export type PublicHandler = (a: { req: Request; params: Record<string, string>; url: URL; ip: string }) => Promise<Response | unknown>;
interface Route { method: string; re: RegExp; keys: string[]; handler: Handler | PublicHandler; public: boolean; limit?: number }
const routes: Route[] = [];

function compile(path: string) {
  const keys: string[] = [];
  const re = new RegExp("^" + path.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "/?$");
  return { re, keys };
}
export function route(method: string, path: string, handler: Handler, opts: { limit?: number } = {}) {
  routes.push({ method, ...compile(path), handler, public: false, limit: opts.limit });
}
export function publicRoute(method: string, path: string, handler: PublicHandler, opts: { limit?: number } = {}) {
  routes.push({ method, ...compile(path), handler, public: true, limit: opts.limit });
}

const PREFIX = "/api/v1";
export async function dispatch(req: Request, ip: string): Promise<Response> {
  try {
    const url = new URL(req.url);
    const path = url.pathname.startsWith(PREFIX) ? url.pathname.slice(PREFIX.length) || "/" : url.pathname;
    const method = req.method.toUpperCase();
    if (method === "OPTIONS") return new Response(null, { status: 204, headers: SECURITY_HEADERS });
    const mutating = !["GET", "HEAD"].includes(method);
    if (mutating && req.headers.get("x-tno-request") !== "1") throw new HttpError(403, "Missing anti-CSRF request header");
    let matchedPath = false;
    for (const r of routes) {
      const m = path.match(r.re);
      if (!m) continue;
      matchedPath = true;
      if (r.method !== method) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      if (r.public) {
        await rateLimit(`ip:${ip}:public:${r.re.source}`, r.limit ?? 60);
        const out = await (r.handler as PublicHandler)({ req, params, url, ip });
        return out instanceof Response ? out : json(out);
      }
      const ctx = requireCtx(await getCtx(req, ip)); // fail closed
      await rateLimit(`u:${ctx.tenantId}:${ctx.user.id}`, 300);
      if (r.limit) await rateLimit(`u:${ctx.tenantId}:${ctx.user.id}:${r.re.source}`, r.limit);
      const out = await (r.handler as Handler)({ ctx, req, params, url, ip });
      return out instanceof Response ? out : json(out ?? { ok: true });
    }
    throw new HttpError(matchedPath ? 405 : 404, matchedPath ? "Method not allowed" : "Not found");
  } catch (e) {
    return errorResponse(e);
  }
}
