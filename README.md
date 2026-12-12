# TrustNovaOps

Secure AI Factory™ — engineering trusted, governed AI for regulated enterprises.

## Deployment

Netlify. The build command (`node scripts/write-runtime-config.mjs && npm run build`) writes public runtime config from environment variables, builds the Secure AI Factory app into `dist/factory` with Vite, and copies the static marketing site into `dist/` (`scripts/copy-static.mjs`). Netlify publishes `dist`, deploys the functions in `netlify/functions/` and applies database migrations. Push to `main` to deploy. Production should always be published from `main` (see `docs/phase1/PHASE1_WEBSITE_AUDIT.md`, finding A1).

## Structure

```
├── index.html                  # Secure AI Factory homepage
├── ai-factory-assessment.html  # AI Factory Assessment landing page + form
├── contact.html                # Contact, discovery call, partner, investor inquiries
├── platform.html / accord.html / warden.html   # Interactive demonstrations (simulated data)
├── demo.html                   # Guided demo request
├── privacy.html / terms.html / cookies.html / acceptable-use.html / privacy-contact.html  # Legal (DRAFT, noindex)
├── security.html, .well-known/security.txt     # Security posture & vulnerability reporting
├── 404.html
├── assets/
│   ├── vanguard.css            # Design system tokens
│   ├── site-chrome.css         # Shared header/footer, focus, disclosure, consent styles
│   ├── pages.css               # Legal, form and contact page styles
│   ├── site.js                 # Nav toggle, reveal animation, factory pipeline
│   ├── analytics.js            # Consent-gated, PII-safe analytics service (GA4)
│   ├── disclosure.js           # Reusable demonstration-disclosure component
│   ├── forms.js                # Accessible Netlify Forms handler
│   ├── preferences.js          # Cookie preferences page
│   ├── runtime-config.js       # Generated at build (public values only)
│   └── img/                    # Share image, logo
├── netlify/functions/lead-validation.mjs  # Server-side form re-validation
├── app/                        # Secure AI Factory SPA (React + TypeScript + Tailwind), served at /factory/
├── server/, shared/            # Factory API implementation, RBAC + catalogs
├── db/schema.ts                # Drizzle schema (Netlify Database / Postgres)
├── netlify/functions/api.mts   # Factory API at /api/v1/*
├── netlify/database/migrations/  # SQL migrations (applied automatically on deploy)
├── scripts/write-runtime-config.mjs, scripts/copy-static.mjs
├── tests/regression.mjs        # Zero-dependency regression suite
├── docs/phase1/                # Phase 1 audit, reports, readiness dashboard
├── netlify.toml                # Build, redirects, headers (single source of truth)
├── robots.txt, sitemap.xml
```

## Environment variables (optional, all public/non-secret)
| Name | Purpose |
|---|---|
| `GA4_MEASUREMENT_ID` | Enables Google Analytics 4 after visitor consent |
| `ANALYTICS_ENABLED_CONTEXTS` | Contexts allowed to load GA4 (default `production`) |
| `GSC_VERIFICATION` | Search Console HTML-tag token (DNS verification preferred) |

## Secure AI Factory (/factory/)

Environment variables (all optional except where noted; set them in Netlify, never in code):

| Variable | Purpose |
|---|---|
| `SESSION_SECRET` | HMAC key for session cookies (≥32 chars). If unset, a random key is generated once and kept server-side in the database. |
| `DEMO_AUTH_ENABLED` | Set to `false` to disable demo persona sign-in (recommended for production). |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | Enable OIDC SSO (authorization code + PKCE). Redirect URI: `https://<host>/api/v1/auth/oidc/callback`. |
| `OIDC_ROLE_CLAIM`, `OIDC_TENANT_ID`, `OIDC_TENANT_NAME`, `OIDC_SCOPES` | Role claim name (default `roles`; values `tno-admin`, `tno-security-admin`, `tno-analyst`, `tno-ai-engineer`, `tno-compliance`, `tno-executive`), tenant for SSO users. Users without a mapped role or pre-provisioned record are refused (fail closed). |
| Connector credentials | See **Administration → Integrations** for each connector's variable names (e.g. `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `SPLUNK_HEC_URL`/`SPLUNK_HEC_TOKEN`, `SERVICENOW_*`, `AZURE_*`, `ENTRA_*`). A connector shows CONNECTED only after a real health check succeeds. |

### Security model

- **Authentication:** HttpOnly, SameSite=Lax, Secure session cookie signed with HMAC-SHA256 (8h). No tokens in browser storage. OIDC tokens are verified (issuer, audience, nonce, JWKS) and discarded. Demo sign-in is labeled in the UI as *not production security*.
- **Authorization:** server-side RBAC (`shared/rbac.ts`) for administrator, security administrator, analyst, AI engineer, compliance officer and executive viewer. The user's role and status are re-read on every request; missing session/role ⇒ 401/403 (fail closed). Denials are audit-logged.
- **Tenant isolation:** every table is keyed by `(tenant_id, id)` and every query filters by the session's tenant.
- **Integrity:** events, evidence, policy versions, assurance reviews and audit logs are append-only (Postgres triggers reject UPDATE/DELETE; events may only change triage status). Evidence carries a SHA-256 over canonical JSON and is re-verified on read.
- **Input validation & abuse protection:** zod schemas on every write, 256 KB body cap, anti-CSRF request header, Postgres-backed rate limits (per user, per IP for public routes, tighter for the gateway/demos/reports), security headers and CSP.
- **Data protection:** prompt/request text is redacted (SSN, email, phone, card, account, MRN, CUI markings, API keys, private keys, passwords) before it is stored.
- **Separation of duties:** requesters cannot approve their own SENTINEL approvals or policy exceptions; assessors cannot make the final Mission Assurance decision.

### Core flow

Agent request → identity verification → WARDEN classification → deterministic SENTINEL policy evaluation → **ALLOW / DENY / REQUIRE APPROVAL** → NOVA events (shared `correlation_id`) → ACCORD evidence linked to controls → investigations → executive dashboard. A simulated LLM advisory is shown for analysts but can never override the decision. Only ALLOW executes (simulated).

### API (`/api/v1`)

All non-GET requests require `Content-Type: application/json` and `X-TNO-Request: 1`.

| Area | Endpoints |
|---|---|
| Session | `GET /meta`, `GET /session`, `POST /auth/demo-login`, `POST /auth/logout`, `GET /auth/oidc/login`, `GET /auth/oidc/callback` |
| Dashboard | `GET /dashboard?range&businessUnit&platform&application&model&agent&severity&status` |
| Assets | `GET/POST /assets`, `GET/PATCH /assets/:id`, `POST /assets/:id/deactivate|activate`, `POST /assets/discover` (demo), `GET /graph`, `POST /relationships`, `DELETE /relationships/:id` |
| Agents | `GET/POST /agents`, `GET/PATCH /agents/:id`, `POST /agents/:id/reviews`, `POST /agents/:id/verify-identity` (simulated) |
| Policies | `GET/POST /policies`, `GET/PUT /policies/:id` (PUT creates a new version), `GET/POST /exceptions`, `POST /exceptions/:id/decide` |
| SENTINEL | `POST /gateway/evaluate`, `GET /gateway/decisions`, `GET /gateway/decisions/:id`, `POST /gateway/decisions/:id/approve|reject` |
| WARDEN | `POST /warden/classify`, `POST /warden/scan/:assetId`, `GET /warden/overview` |
| NOVA | `GET /events`, `GET /events/:id`, `PATCH /events/:id/status`, `GET/POST /investigations`, `GET/PATCH /investigations/:id`, `POST /investigations/:id/notes|links`, `GET/POST /remediations`, `PATCH /remediations/:id` |
| Posture & testing | `GET /posture`, `POST /posture/assess`, `GET/POST /findings`, `GET/PATCH /findings/:id`, `POST /findings/:id/notes|evidence`, `GET /tests`, `POST /tests/run`, `POST /tests/runs/:id/finding` |
| ACCORD | `GET/POST /evidence`, `GET /evidence/:id`, `POST /evidence/:id/links`, `GET /controls`, `GET/PATCH /controls/:id`, `GET /frameworks`, `PUT /frameworks/:key`, `GET/POST /risks`, `PATCH /risks/:id` |
| Mission Assurance | `GET/POST /assessments`, `GET /assessments/:id`, `POST /assessments/:id/recompute`, `POST /assessments/:id/review` |
| Admin | `GET /connectors`, `POST /connectors/:id/test`, `GET/POST /users`, `PATCH /users/:id`, `GET/PUT /settings`, `GET /audit` |
| Reports & demos | `GET /reports`, `GET /reports/:type` (executive, assets, agent-trust, posture, incidents, governance, evidence), `POST /demos/:n/run` (1–5) |

### Demo data

Two synthetic demo tenants are seeded deterministically on first sign-in. All records are fictional and labeled DEMO/SIMULATED; framework mappings are labeled VERIFIED, PROPOSED or NOT ASSESSED, and evidence alone does not demonstrate compliance. No certification, customer or performance claims are made.

## Testing
```
netlify dev --port 8889 &          # local server
node tests/regression.mjs          # or BASE_URL=https://<deploy-preview> node tests/regression.mjs
STATIC_ONLY=1 node tests/regression.mjs
```
The suite never submits forms.

## Links
- **Live site:** https://www.trustnovaops.com
- **Netlify dashboard:** https://app.netlify.com/projects/trustnovaops
