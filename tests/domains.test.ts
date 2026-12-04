import { describe, expect, it } from "vitest";
import { DEFAULT_PERSONAL_EMAIL_DOMAINS, isValidEmail } from "@/lib/constants";
import {
  emailMatchesCompanyDomain,
  extractEmailDomain,
  extractHostFromWebsite,
  getRegistrableDomain,
  isPersonalEmailDomain,
} from "@/lib/domains";

describe("domain checks", () => {
  it("enforces the PDF domain verification table", () => {
    expect(
      isPersonalEmailDomain(
        extractEmailDomain("jane@gmail.com"),
        extractHostFromWebsite("https://acme.com"),
        DEFAULT_PERSONAL_EMAIL_DOMAINS
      )
    ).toBe(true);

    expect(
      isPersonalEmailDomain(
        extractEmailDomain("jane@gmail.com"),
        extractHostFromWebsite("https://gmail.com"),
        DEFAULT_PERSONAL_EMAIL_DOMAINS
      )
    ).toBe(false);
    expect(
      emailMatchesCompanyDomain("gmail.com", "https://gmail.com", "Google")
    ).toBe(true);

    expect(
      emailMatchesCompanyDomain("otherco.com", "https://acme.com", "Acme Inc")
    ).toBe(false);

    expect(
      emailMatchesCompanyDomain("acme.io", "https://acme.com", "Acme Inc")
    ).toBe(true);

    expect(
      emailMatchesCompanyDomain("acme.com", "https://acme.com", "Acme Inc")
    ).toBe(true);

    expect(
      emailMatchesCompanyDomain("mail.acme.co.uk", "https://acme.com", "Acme Inc")
    ).toBe(true);

    expect(
      emailMatchesCompanyDomain("acme.com.other.io", "https://acme.com", "Acme Inc")
    ).toBe(false);

    expect(getRegistrableDomain("team.sydney.edu.au")).toBe("sydney.edu.au");
  });

  it("enforces strict RFC email validation checks", () => {
    expect(isValidEmail("jane.doe+vip@acme.co.uk")).toBe(true);
    expect(isValidEmail("")).toBe(false);
    expect(isValidEmail("bad@@x.com")).toBe(false);
    expect(isValidEmail("a..b@acme.com")).toBe(false);
    expect(isValidEmail(".jane@acme.com")).toBe(false);
    expect(isValidEmail("jane.@acme.com")).toBe(false);
    expect(isValidEmail(`${"a".repeat(65)}@acme.com`)).toBe(false);
  });
});
