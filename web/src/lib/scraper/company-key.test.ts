import { describe, expect, it } from "vitest";
import { companyKey } from "./company-key";
import { findDuplicateJobId, makeCompanyTitleKey } from "./supabase-utils";

describe("companyKey", () => {
  it.each([
    "Acme",
    " ACME ",
    "Acme Pte. Ltd.",
    "Acme Pte Ltd",
    "ACME PRIVATE LIMITED",
    "Acme (Singapore) Pte. Ltd.",
    "Acme (S) Pte Ltd",
    "Acme, Inc.",
    "Acme L.L.C.",
    "Acme Co., Ltd.",
    "Acme GmbH & Co. KG",
    "Acme Sdn. Bhd.",
    "Acme S.A.",
    "Acme A/S",
    "Acme K.K.",
  ])("%s is Acme", (name) => expect(companyKey(name)).toBe("acme"));

  it("keeps names apart that can be other companies", () => {
    const names = ["Coca", "Coca-Cola", "Acme", "Acme Group", "Acme Holdings", "Acme Singapore", "Acme (Trading)", "Coop", "Hotel Spa", "Hotel"];
    expect(new Set(names.map(companyKey)).size).toBe(names.length);
  });

  it("keeps other scripts, accents, and names that are only a legal form", () => {
    expect(companyKey("Ørsted A/S")).toBe("ørsted");
    expect(companyKey("Яндекс")).toBe("яндекс");
    expect(companyKey("腾讯")).not.toBe(companyKey("百度"));
    expect(companyKey("Limited")).toBe("limited");
    expect(companyKey("???")).toBe("???");
  });
});

it("finds a saved job of the same company under another spelling", () => {
  const key = makeCompanyTitleKey("Acme", "Ward Nurse");
  const saved = { existingIds: new Set(["1"]), companyTitleKeys: new Set([key]), companyTitleToJobId: new Map([[key, "1"]]) };
  expect(findDuplicateJobId("2", "Acme Pte. Ltd.", "ward nurse", saved)).toBe("1");
  expect(findDuplicateJobId("2", "Acme Group", "ward nurse", saved)).toBeNull();
});
