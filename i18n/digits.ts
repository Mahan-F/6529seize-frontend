// The digits 0 to 9 in each script, for the Arabic, Persian, Devanagari,
// Bengali and Burmese keyboards.
const NATIVE_DIGIT_SETS = [
  "٠١٢٣٤٥٦٧٨٩",
  "۰۱۲۳۴۵۶۷۸۹",
  "०१२३४५६७८९",
  "০১২৩৪৫৬৭৮৯",
  "၀၁၂၃၄၅၆၇၈၉",
];

const LATIN_DIGITS = new Map(
  NATIVE_DIGIT_SETS.flatMap((digits) =>
    Array.from(digits, (digit, value) => [digit, String(value)] as const)
  )
);

/**
 * Rewrites native digits as 0 to 9 and keeps every other character, so the
 * result has the same length as the text.
 */
export function toLatinDigits(text: string): string {
  return Array.from(
    text,
    (character) => LATIN_DIGITS.get(character) ?? character
  ).join("");
}
