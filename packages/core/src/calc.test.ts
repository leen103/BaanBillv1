import { describe, expect, it } from "vitest";
import { splitElectric, splitWater, tierCost } from "./calc";
import { DEFAULT_TARIFFS } from "./tariffs";
import { tenantMessage } from "./format";

describe("PEA tiers match real bills", () => {
  it("ก.ย. 69: 1,294 หน่วย = 5,328.00", () => {
    expect(tierCost(1294, DEFAULT_TARIFFS.electric.tiers).cost).toBe(5328);
  });
  it("ต.ค. 69: 1,266 หน่วย = 5,205.97", () => {
    expect(tierCost(1266, DEFAULT_TARIFFS.electric.tiers).cost).toBe(5205.97);
  });
});

describe("electric split", () => {
  it("ก.ย. 69 matches bill 5,952.02 to the satang", () => {
    const r = splitElectric({ mainPrev: 4222, mainCur: 5516, subPrev: 2743.6, subCur: 3149.7, ft: 0.1623, billTotal: 5952.02 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.owner.units).toBe(406);
    expect(r.tenant.units).toBe(888);
    expect(r.ftTotal).toBe(210.02);
    expect(r.vatTotal).toBe(389.38);
    expect(r.owner.total).toBe(1872.38);
    expect(r.tenant.total).toBe(4079.64);
    expect(r.matchesBill).toBe(true);
  });
  it("ต.ค. 69 matches bill 5,816.58", () => {
    const r = splitElectric({ mainPrev: 5516, mainCur: 6782, subPrev: 3149.7, subCur: 3449.6, ft: 0.1623, billTotal: 5816.58 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.owner).toMatchObject({ units: 300, base: 1233.64, ft: 48.69, service: 12.31, vat: 90.62, total: 1385.26 });
    expect(r.tenant).toMatchObject({ units: 966, base: 3972.33, ft: 156.78, service: 12.31, vat: 289.9, total: 4431.32 });
    expect(r.total).toBe(5816.58);
    expect(r.matchesBill).toBe(true);
  });
  it("rejects sub meter larger than main", () => {
    const r = splitElectric({ mainPrev: 0, mainCur: 100, subPrev: 0, subCur: 200, ft: 0.1623 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("sub_exceeds_main");
  });
});

describe("electric split · พ.ย. 69", () => {
  it("matches PEA bill 5,434.46 (owner 1,407.34 / tenant 4,027.12)", () => {
    const r = splitElectric({ mainPrev: 6782, mainCur: 7969, subPrev: 3449.6, subCur: 3755.9, ft: 0.1623, billTotal: 5434.46 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.base).toBe(4861.66);
    expect(r.owner.total).toBe(1407.34);
    expect(r.tenant.total).toBe(4027.12);
    expect(r.owner.ft).toBe(49.66);
    expect(r.tenant.vat).toBe(263.46);
    expect(r.matchesBill).toBe(true);
  });
});

describe("water split", () => {
  it("main 0 units without special agreement → flagged, not auto-split", () => {
    const r = splitWater({ mainPrev: 1455, mainCur: 1455, subPrev: 52.416, subCur: 78.777 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("no_usage");
  });
  it("ต.ค. 69 special case (accident): split in half as agreed, 96.30 each", () => {
    const r = splitWater({ mainPrev: 1455, mainCur: 1455, zeroShare: 0.5, billTotal: 192.6 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.owner.total).toBe(96.3);
    expect(r.tenant.total).toBe(96.3);
    expect(r.total).toBe(192.6);
    expect(r.matchesBill).toBe(true);
  });
  it("uses type-3 rate from the 81st m³", () => {
    // 80 m³ = 10×18 + 10×21 + 10×22 + 20×23 + 30×24 = 1,790 ; +1 m³ at 32.50
    expect(tierCost(80, DEFAULT_TARIFFS.water.tiers).cost).toBe(1790);
    expect(tierCost(81, DEFAULT_TARIFFS.water.tiers).cost).toBe(1822.5);
  });
  it("splits by sub-meter share when main moved", () => {
    const r = splitWater({ mainPrev: 1455, mainCur: 1490, subPrev: 52.416, subCur: 78.777 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.totalUnits).toBe(35);
    expect(r.owner.total + r.tenant.total).toBeCloseTo(r.total, 2);
  });
  it("flags sub > main (stuck main meter)", () => {
    const r = splitWater({ mainPrev: 1455, mainCur: 1460, subPrev: 52.416, subCur: 78.777 });
    expect(r.ok).toBe(false);
  });
});

describe("tenant message", () => {
  it("builds a LINE-ready message", () => {
    const e = splitElectric({ mainPrev: 5516, mainCur: 6782, subPrev: 3149.7, subCur: 3449.6, ft: 0.1623 });
    const w = splitWater({ mainPrev: 1455, mainCur: 1455, zeroShare: 0.5 });
    if (!e.ok || !w.ok) throw new Error("bad");
    const msg = tenantMessage({ month: "2569-10", electric: e, water: w });
    expect(msg).toContain("รวมโอน 4,527.62 บาท");
  });
});
