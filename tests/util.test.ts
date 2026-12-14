import { afterEach, describe, expect, it } from "vitest";
import { fmtDate, money } from "@/lib/util";

describe("money", () => {
  it.each([
    [1.234e12, "USD", "$1.23T"],
    [4.56e9, "USD", "$4.6B"],
    [120.4e6, "USD", "$120M"],
    [10900.16, "USD", "$10,900.16"],
    [-2.5e9, "USD", "−$2.5B"],
    [3.4e9, "GBP", "£3.4B"],
  ])("formats %s %s as %s", (v, currency, out) => {
    expect(money(v, currency)).toBe(out);
  });

  it("shows a currency code Intl doesn't know instead of throwing", () => {
    expect(money(1e9, "XXXX1")).toBe("XXXX1\u00a01.0B");
  });
});

describe("fmtDate", () => {
  const tz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = tz;
  });

  it.each(["Pacific/Kiritimati", "Pacific/Honolulu"])("keeps a plain date on its own day in %s", (zone) => {
    process.env.TZ = zone;
    expect(fmtDate("2026-12-13")).toBe("Dec 13, 2026");
  });

  it("passes through a value it can't read", () => {
    expect(fmtDate(undefined)).toBe("—");
    expect(fmtDate("soon")).toBe("soon");
  });
});
