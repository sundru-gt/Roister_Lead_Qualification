export const DEFAULT_PERSONAL_EMAIL_DOMAINS: readonly string[] = [
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "ymail.com",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "protonmail.com",
  "proton.me",
];

export const DEFAULT_BATCH_SIZE = 500;
export const DEFAULT_LLM_MODEL =
  process.env.GEMINI_MODEL?.trim() ||
  process.env.LLM_MODEL?.trim() ||
  "gemini-3.1-flash-lite";

export const EMAIL_REGEX =
  /^[^\s@<>(),;:"\\[\]]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i;

export function isValidEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized.length > 254) return false;
  const atIndex = normalized.indexOf("@");
  if (atIndex <= 0) return false;
  const local = normalized.slice(0, atIndex);
  if (
    local.length > 64 ||
    local.startsWith(".") ||
    local.endsWith(".") ||
    local.includes("..")
  ) {
    return false;
  }
  return EMAIL_REGEX.test(normalized);
}

export const MAX_CSV_UPLOAD_BYTES = 48 * 1024 * 1024;
export const MAX_PDF_UPLOAD_BYTES = 10 * 1024 * 1024;
export const LLM_SUB_BATCH_SIZE = 60;
export const LLM_CONCURRENCY = 3;
export const WORKER_COUNT = 1;
export const STEP_TIME_BUDGET_MS = 15_000;
export const JOB_LEASE_MS = 45_000;
