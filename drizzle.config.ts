import { defineConfig } from "drizzle-kit";

function normalizeUrl(raw: string): string {
  if (!raw) return raw;
  try {
    const url = new URL(raw);
    if (
      url.searchParams.get("sslmode") === "require" &&
      !url.searchParams.has("uselibpqcompat")
    ) {
      url.searchParams.set("sslmode", "verify-full");
    }
    return url.toString();
  } catch {
    return raw;
  }
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: normalizeUrl(process.env.DATABASE_URL ?? ""),
  },
});
