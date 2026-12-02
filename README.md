# TrustNovaOps

ACCORD: compliance evidence operations for small and midsize U.S. defense contractors. ACCORD is the first product step toward the longer-term TrustNovaOps Secure AI Factory vision.

## Deployment

Static site deployed via Netlify. Push to `main` to trigger a deploy.

## Structure

```
├── index.html        # Homepage: ACCORD MVP positioning, design-partner pilot, roadmap
├── demo.html         # /demo: design-partner pilot request form (Netlify Forms: "demo-request")
├── accord.html       # /accord: ACCORD prototype (browser-only, sample data, localStorage)
├── platform.html     # /platform: NOVA concept demo (simulated data, fictional company)
├── warden.html       # /warden: WARDEN planned concept (not available)
├── 404.html          # Branded 404 page
├── _redirects        # Netlify route handling
├── netlify.toml      # Build config and headers
├── robots.txt        # Crawler directives
├── sitemap.xml       # SEO sitemap
└── .gitignore
```

## Content rules

- Only describe ACCORD capabilities that work in the prototype. Label everything else "In development", "Pilot scope", or "Planned".
- Label simulated demos and metrics wherever they appear.
- Don't claim certification, authorization, or guaranteed compliance.
- Forms must keep the notice: "Do not submit classified, CUI, export-controlled, personal, or sensitive security information."

## Links

- **Live site:** https://www.trustnovaops.com
- **Netlify dashboard:** https://app.netlify.com/projects/trustnovaops
