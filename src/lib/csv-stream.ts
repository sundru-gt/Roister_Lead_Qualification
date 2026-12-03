import { Readable } from "node:stream";
import { parse } from "csv-parse";
import type { ImportErrorEntry } from "@/db/schema";

export interface ParsedLeadRow {
  rowIndex: number;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  title: string | null;
  seniority: string | null;
  department: string | null;
  email: string | null;
  companyName: string | null;
  companyWebsite: string | null;
  companyIndustry: string | null;
  companyIndustryTags: string | null;
  companyEmployeeCount: string | null;
  companySize: string | null;
  companyDescription: string | null;
  companyProducts: string | null;
  companyLocation: string | null;
  companyCountry: string | null;
  linkedin: string | null;
}

export interface StreamCsvResult {
  totalImported: number;
  parseErrorCount: number;
  importErrors: ImportErrorEntry[];
  totalBatches: number;
}

const COLUMN_ALIASES = {
  firstName: ["first name", "firstname", "first_name"],
  lastName: ["last name", "lastname", "last_name"],
  fullName: ["full name", "fullname", "full_name", "name"],
  title: ["title", "job title", "job_title", "role"],
  seniority: ["seniority"],
  department: ["department"],
  email: ["email", "email address", "email_address", "work email"],
  companyName: [
    "company name",
    "company",
    "organization",
    "organization name",
    "company_name",
    "account name",
  ],
  companyWebsite: [
    "company website",
    "website",
    "company domain",
    "domain",
    "company_website",
    "url",
    "organization website",
    "organization domain",
    "company website url",
    "website url",
    "company root domain",
    "organization website url",
    "company website domain",
    "company url",
    "root domain",
    "primary domain",
  ],
  companyIndustry: ["company industry", "industry", "company_industry"],
  companyIndustryTags: [
    "company industry tags",
    "industry tags",
    "keywords",
    "specialties",
    "specialty",
    "technologies",
    "technology",
  ],
  companyEmployeeCount: [
    "company employee count",
    "employee count",
    "employees",
    "headcount",
  ],
  companySize: ["company size", "size"],
  companyDescription: [
    "company description",
    "description",
    "company seo description",
    "short description",
    "company short description",
  ],
  companyProducts: [
    "company product and services",
    "products and services",
    "company sector",
    "sector",
  ],
  companyLocation: ["company location", "location", "headquarters", "hq"],
  companyCountry: ["company country", "country"],
  linkedin: ["linkedin", "linkedin url"],
} as const;

function pickField(
  record: Record<string, string>,
  aliases: readonly string[]
): string | null {
  for (const alias of aliases) {
    const val = record[alias];
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (trimmed.length > 0) return trimmed;
    }
  }
  return null;
}

function normalizeRecordKeys(
  raw: Record<string, unknown>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    const normalizedKey = key.replace(/^\uFEFF/, "").trim().toLowerCase();
    if (normalizedKey && typeof value === "string") {
      out[normalizedKey] = value;
    }
  }
  return out;
}

export async function streamCsvInBatches(
  stream: Readable,
  batchSize: number,
  onBatch: (rows: ParsedLeadRow[], batchNumber: number) => Promise<void>
): Promise<StreamCsvResult> {
  const emailAliases = new Set<string>(COLUMN_ALIASES.email);
  const parser = parse({
    bom: true,
    columns: (headers: string[]) => {
      const cleanedHeaders = headers.map((h) => h.replace(/^\uFEFF/, "").trim());
      const normalized = cleanedHeaders.map((h) => h.toLowerCase());
      if (normalized.length === 0 || normalized.some((h) => !h)) {
        throw new Error("CSV must have valid non-empty column headers.");
      }
      if (!normalized.some((h) => emailAliases.has(h))) {
        throw new Error("CSV must include an Email column.");
      }
      return cleanedHeaders;
    },
    skip_empty_lines: true,
    skip_records_with_error: true,
    relax_column_count: true,
    trim: true,
  });

  const importErrors: ImportErrorEntry[] = [];
  let parseErrorCount = 0;
  let totalImported = 0;
  let batchNumber = 0;
  let buffer: ParsedLeadRow[] = [];

  parser.on("skip", (err: Error & { lines?: number }) => {
    parseErrorCount += 1;
    if (importErrors.length < 100) {
      importErrors.push({
        row: err.lines ?? totalImported + parseErrorCount,
        message: err.message,
      });
    }
  });

  const readable = stream.pipe(parser);

  for await (const rawRecord of readable as AsyncIterable<
    Record<string, unknown>
  >) {
    const normalized = normalizeRecordKeys(rawRecord);
    const hasAnyValue = Object.values(normalized).some(
      (v) => v.trim().length > 0
    );
    if (!hasAnyValue) continue;

    totalImported += 1;
    const currentBatch = Math.ceil(totalImported / batchSize);

    buffer.push({
      rowIndex: totalImported,
      firstName: pickField(normalized, COLUMN_ALIASES.firstName),
      lastName: pickField(normalized, COLUMN_ALIASES.lastName),
      fullName: pickField(normalized, COLUMN_ALIASES.fullName),
      title: pickField(normalized, COLUMN_ALIASES.title),
      seniority: pickField(normalized, COLUMN_ALIASES.seniority),
      department: pickField(normalized, COLUMN_ALIASES.department),
      email: pickField(normalized, COLUMN_ALIASES.email),
      companyName: pickField(normalized, COLUMN_ALIASES.companyName),
      companyWebsite: pickField(normalized, COLUMN_ALIASES.companyWebsite),
      companyIndustry: pickField(normalized, COLUMN_ALIASES.companyIndustry),
      companyIndustryTags: pickField(
        normalized,
        COLUMN_ALIASES.companyIndustryTags
      ),
      companyEmployeeCount: pickField(
        normalized,
        COLUMN_ALIASES.companyEmployeeCount
      ),
      companySize: pickField(normalized, COLUMN_ALIASES.companySize),
      companyDescription: pickField(
        normalized,
        COLUMN_ALIASES.companyDescription
      ),
      companyProducts: pickField(normalized, COLUMN_ALIASES.companyProducts),
      companyLocation: pickField(normalized, COLUMN_ALIASES.companyLocation),
      companyCountry: pickField(normalized, COLUMN_ALIASES.companyCountry),
      linkedin: pickField(normalized, COLUMN_ALIASES.linkedin),
    });

    if (buffer.length >= batchSize) {
      batchNumber = currentBatch;
      await onBatch(buffer, batchNumber);
      buffer = [];
    }
  }

  if (buffer.length > 0) {
    batchNumber = Math.ceil(totalImported / batchSize);
    await onBatch(buffer, batchNumber);
  }

  if (totalImported === 0 && parseErrorCount === 0) {
    throw new Error("Leads CSV does not contain any lead rows.");
  }

  return {
    totalImported,
    parseErrorCount,
    importErrors,
    totalBatches: batchNumber,
  };
}
