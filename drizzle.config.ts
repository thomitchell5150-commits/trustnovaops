// Plain config object (no import) so drizzle-kit can load it even before
// node_modules is installed.
export default {
  dialect: "postgresql",
  schema: "./db/schema.ts",
  out: "netlify/database/migrations",
};
