import { toLatinDigits } from "@/i18n/digits";
import { MESSAGE_LOCALES } from "@/i18n/locales";

describe("toLatinDigits", () => {
  it.each(MESSAGE_LOCALES)("reads the digits that %s shows", (locale) => {
    const shown = new Intl.NumberFormat(locale, { useGrouping: false }).format(
      1234567890
    );
    expect(toLatinDigits(shown)).toBe("1234567890");
  });

  it("reads Arabic digits and keeps other characters", () => {
    expect(toLatinDigits("-٠١٢٣٤٥٦٧٨٩, 12 ½ x")).toBe("-0123456789, 12 ½ x");
  });
});
