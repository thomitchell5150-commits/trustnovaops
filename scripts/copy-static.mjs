// Copies the existing static marketing site into the publish directory alongside the
// Secure AI Factory app (built by Vite into dist/factory).
import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const out = join(root, "dist");
mkdirSync(out, { recursive: true });
const files = readdirSync(root).filter((f) => f.endsWith(".html") || ["_redirects", "robots.txt", "sitemap.xml"].includes(f));
for (const f of files) cpSync(join(root, f), join(out, f));
for (const dir of ["assets", "images", "img", ".well-known"]) if (existsSync(join(root, dir))) cpSync(join(root, dir), join(out, dir), { recursive: true });
console.log(`Copied ${files.length} static files to dist/`);
