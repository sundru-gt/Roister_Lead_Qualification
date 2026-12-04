import { describe, expect, it } from "vitest";
import { cleanCompanyName, cleanFirstName } from "@/lib/cleaning";
import { escapeCsvCell } from "@/server/campaigns";

describe("cleanFirstName", () => {
  it("matches all PDF examples", () => {
    expect(cleanFirstName("Dr. Mary Ann")).toBe("Mary");
    expect(cleanFirstName("Jane Smith")).toBe("Jane Smith");
    expect(cleanFirstName("Dr. Jane")).toBe("Jane");
    expect(cleanFirstName("Prof. John")).toBe("John");
  });

  it("handles all title prefixes with or without periods", () => {
    expect(cleanFirstName("Professor Alan Turing")).toBe("Alan");
    expect(cleanFirstName("Mr David")).toBe("David");
    expect(cleanFirstName("Mrs. Clara Oswald")).toBe("Clara");
    expect(cleanFirstName("Ms. Kate")).toBe("Kate");
    expect(cleanFirstName("Miss Evelyn Hope")).toBe("Evelyn");
    expect(cleanFirstName("Sir Thomas More")).toBe("Thomas");
  });

  it("removes emojis and symbols and keeps only first word when stripped", () => {
    expect(cleanFirstName("🚀 Mary Ann")).toBe("Mary");
    expect(cleanFirstName("★ Elena")).toBe("Elena");
    expect(cleanFirstName("Mary-Kate")).toBe("Mary-Kate");
    expect(cleanFirstName("José María")).toBe("José María");
    expect(cleanFirstName("Dr. François O'Connor")).toBe("François");
  });
});

describe("cleanCompanyName", () => {
  it("matches all PDF examples", () => {
    expect(
      cleanCompanyName("Forceget Supply Chain Logistics - Powered by AI")
    ).toBe("Forceget Supply Chain Logistics");
    expect(cleanCompanyName("TFWW, Inc (TForce Worldwide)")).toBe(
      "TForce Worldwide"
    );
    expect(cleanCompanyName("Acme Inc")).toBe("Acme");
    expect(cleanCompanyName("Northwind LLC")).toBe("Northwind");
    expect(cleanCompanyName("Example Ltd.")).toBe("Example");
  });

  it("handles chained suffixes, commas, periods, and acronym parentheticals", () => {
    expect(cleanCompanyName("Automated Logistics Systems, LLC.")).toBe(
      "Automated Logistics Systems"
    );
    expect(cleanCompanyName("Golden Star Technology Inc (GST)")).toBe(
      "Golden Star Technology"
    );
    expect(cleanCompanyName("Pharmacy Healthcare Solutions, LLC (PHSL)")).toBe(
      "Pharmacy Healthcare Solutions"
    );
    expect(cleanCompanyName("Example Pte. Ltd.")).toBe("Example");
    expect(cleanCompanyName("Atlas Pte., Ltd.")).toBe("Atlas");
    expect(cleanCompanyName("Quantum Outsourcing Group®")).toBe(
      "Quantum Outsourcing Group"
    );
  });
});

describe("escapeCsvCell", () => {
  it("neutralizes spreadsheet formula prefixes and preserves RFC 4180 quoting", () => {
    expect(escapeCsvCell("=CMD()")).toBe("'=CMD()");
    expect(escapeCsvCell("+1-2")).toBe("'+1-2");
    expect(escapeCsvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(escapeCsvCell("-10")).toBe("'-10");
    expect(escapeCsvCell("=x,y")).toBe('"\'=x,y"');
    expect(escapeCsvCell("Normal Co")).toBe("Normal Co");
  });
});
