import type { Config, Context } from "@netlify/functions";
import { dispatch } from "../../server/router.js";
import "../../server/routes/session.js";
import "../../server/routes/dashboard.js";
import "../../server/routes/registry.js";
import "../../server/routes/operations.js";
import "../../server/routes/governance.js";
import "../../server/routes/reports.js";
import "../../server/routes/demos.js";

export default async (req: Request, context: Context) => dispatch(req, context.ip || req.headers.get("x-nf-client-connection-ip") || "unknown");

export const config: Config = {
  path: "/api/v1/*",
};
