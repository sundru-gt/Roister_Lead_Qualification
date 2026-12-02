import psl from "psl";

export function extractEmailDomain(email: string): string {
  const atIndex = email.lastIndexOf("@");
  if (atIndex === -1) return "";
  return email
    .slice(atIndex + 1)
    .trim()
    .toLowerCase();
}

export function extractHostFromWebsite(website: string | null | undefined): string {
  if (!website) return "";
  const trimmed = website.trim().toLowerCase();
  if (!trimmed) return "";
  try {
    const normalized =
      trimmed.startsWith("http://") || trimmed.startsWith("https://")
        ? trimmed
        : `https://${trimmed}`;
    const host = new URL(normalized).hostname.toLowerCase();
    return host.replace(/^www\.|\.$/g, "");
  } catch {
    return (
      trimmed
        .replace(/^https?:\/\//, "")
        .replace(/^www\./, "")
        .split("/")[0]
        ?.split("?")[0]
        ?.replace(/\.$/, "") ?? ""
    );
  }
}

export function getRegistrableDomain(host: string): string {
  const clean = host.trim().toLowerCase().replace(/^www\.|\.$/g, "");
  if (!clean) return "";
  const parsed = psl.parse(clean);
  if (!parsed.error && parsed.listed && parsed.domain) {
    return parsed.domain;
  }
  const parts = clean.split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  return parts.slice(-2).join(".");
}

function getSecondLevelLabel(registrableDomain: string): string {
  if (!registrableDomain) return "";
  return registrableDomain.split(".")[0] ?? "";
}

function normalizeAlphaNum(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function isPersonalEmailDomain(
  emailDomain: string,
  companyHost: string,
  personalDomains: readonly string[]
): boolean {
  const cleanEmailDomain = emailDomain.trim().toLowerCase();
  if (!cleanEmailDomain) return false;
  const emailRoot = getRegistrableDomain(cleanEmailDomain);
  const personalSet = new Set(personalDomains.map((d) => d.trim().toLowerCase()));

  if (!personalSet.has(cleanEmailDomain) && !personalSet.has(emailRoot)) {
    return false;
  }

  const companyRoot = getRegistrableDomain(companyHost);
  if (
    companyRoot &&
    (companyRoot === cleanEmailDomain || companyRoot === emailRoot)
  ) {
    return false;
  }
  return true;
}

export function emailMatchesCompanyDomain(
  emailDomain: string,
  companyWebsite: string | null | undefined,
  companyName: string | null | undefined
): boolean {
  const cleanEmailDomain = emailDomain.trim().toLowerCase();
  if (!cleanEmailDomain) return false;

  const companyHost = extractHostFromWebsite(companyWebsite);
  const emailRoot = getRegistrableDomain(cleanEmailDomain);
  const emailSld = getSecondLevelLabel(emailRoot);

  if (!companyHost) {
    if (!companyName) return true;
    const brand = normalizeAlphaNum(companyName);
    return (
      brand.length >= 4 &&
      (emailSld === brand ||
        emailSld.startsWith(brand) ||
        (brand.startsWith(emailSld) && emailSld.length >= 5))
    );
  }

  const companyRoot = getRegistrableDomain(companyHost);
  if (cleanEmailDomain === companyHost || emailRoot === companyRoot) {
    return true;
  }

  const companySld = getSecondLevelLabel(companyRoot);
  if (emailSld && companySld && emailSld === companySld) {
    return true;
  }

  if (
    emailSld.length >= 5 &&
    companySld.length >= 5 &&
    (companySld.startsWith(emailSld) || emailSld.startsWith(companySld))
  ) {
    return true;
  }

  if (companyName) {
    const brand = normalizeAlphaNum(companyName);
    if (
      brand.length >= 4 &&
      (emailSld === brand ||
        emailSld.startsWith(brand) ||
        (brand.startsWith(emailSld) && emailSld.length >= 5))
    ) {
      return true;
    }
  }

  return false;
}
