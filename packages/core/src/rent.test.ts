import { describe, expect, it } from "vitest";
import { crc16, maskPromptPay, prevMonth, promptPayPayload, rentNet, rentRateFor, type RentRate } from "./rent";

const rates: RentRate[] = [
  { id: "1", house: "26/147", fromMonth: "2570-01", amount: 18000, notify: false },
  { id: "2", house: "26/147", fromMonth: "2571-01", amount: 19000, notify: true },
  { id: "3", house: "26/148", fromMonth: "2570-01", amount: 15000, notify: false },
];

describe("rent", () => {
  it("picks the rate in force for a month", () => {
    expect(rentRateFor(rates, "26/147", "2569-12")).toBeNull();
    expect(rentRateFor(rates, "26/147", "2570-06")?.amount).toBe(18000);
    expect(rentRateFor(rates, "26/147", "2571-01")?.amount).toBe(19000);
    expect(rentRateFor(rates, "26/148", "2575-01")?.amount).toBe(15000);
  });
  it("deducts owner utilities only for the deducting house", () => {
    const d = { electric: 1407.34, water: 300, month: "2569-12", ready: true };
    expect(rentNet(18000, true, d)).toBe(16292.66);
    expect(rentNet(15000, false, null)).toBe(15000);
    expect(rentNet(18000, true, { ...d, ready: false })).toBeNull();
    expect(rentNet(null, false, null)).toBeNull();
  });
  it("prevMonth crosses the year", () => {
    expect(prevMonth("2570-01")).toBe("2569-12");
    expect(prevMonth("2570-05")).toBe("2570-04");
  });
});

describe("promptpay", () => {
  it("crc16 check value", () => expect(crc16("123456789")).toBe("29B1"));
  it("builds a dynamic phone payload with amount", () => {
    const p = promptPayPayload("phone", "081-234-5678", 31292.66);
    // ตรงกับไลบรารี promptpay-qr ทุกตัวอักษร
    expect(p).toBe("00020101021229370016A000000677010111011300668123456785802TH5303764540831292.666304EC31");
    expect(p.slice(-8, -4)).toBe("6304");
    expect(crc16(p.slice(0, -4))).toBe(p.slice(-4));
  });
  it("builds a national-id payload", () => {
    expect(promptPayPayload("id", "1234567890123", null)).toBe("00020101021129370016A000000677010111021312345678901235802TH53037646304EC40");
  });
  it("masks", () => expect(maskPromptPay("phone", "0812345678")).toBe("081-XXX-5678"));
});
