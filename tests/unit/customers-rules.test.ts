import { describe, expect, it } from "vitest";
import {
  buildPhoneLookupVariants,
  computeNextCustomerStage,
  normalizeBrazilianPhone,
} from "@/modules/customers/rules";

describe("customers rules", () => {
  it("normalizes Brazilian phone numbers across DDI, trunk zero, and formatting", () => {
    expect(normalizeBrazilianPhone("(31) 96666-2222")).toBe("+5531966662222");
    expect(normalizeBrazilianPhone("031 96666-2222")).toBe("+5531966662222");
    expect(normalizeBrazilianPhone("553166662222")).toBe("+553166662222");
    expect(normalizeBrazilianPhone("+55 11 99999-1111")).toBe("+5511999991111");
    expect(normalizeBrazilianPhone("123")).toBeNull();
  });

  it("builds lookup variants with and without 9th digit and +55 prefix", () => {
    const variants = buildPhoneLookupVariants("(31) 96666-2222");
    expect(variants).toContain("+5531966662222");
    expect(variants).toContain("+553166662222");
    expect(variants).toContain("5531966662222");
    expect(variants).toContain("553166662222");
    expect(variants).toContain("31966662222");
    expect(variants).toContain("3166662222");
  });

  it("computes CRM stage progression from confirmed appointments count", () => {
    expect(computeNextCustomerStage("novo", 0)).toBe("em_atendimento");
    expect(computeNextCustomerStage("em_atendimento", 1)).toBe("agendada");
    expect(computeNextCustomerStage("agendada", 2)).toBe("recorrente");
    expect(computeNextCustomerStage("inativa", 0)).toBe("inativa");
  });
});
