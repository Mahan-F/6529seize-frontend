import { fireEvent, render, screen } from "@testing-library/react";
import DecisionPointDropdown from "@/components/waves/create-wave/dates/DecisionPointDropdown";
import { Period } from "@/helpers/Types";
import type { MessageLocale } from "@/i18n/locales";

let mockLocale: MessageLocale = "en-US";
jest.mock("@/hooks/useBrowserLocale", () => ({
  useBrowserLocale: () => mockLocale,
}));

it.each([
  ["en-US", ["Weeks", "Days", "Hours"]],
  ["fr-FR", ["Semaines", "Jours", "Heures"]],
  ["ru-RU", ["Недели", "Дни", "Часы"]],
  ["fa-IR", ["هفته", "روز", "ساعت"]],
] as const)("names the interval units in %s", (locale, units) => {
  mockLocale = locale;
  render(<DecisionPointDropdown value={Period.DAYS} onChange={jest.fn()} />);
  const trigger = screen.getByRole("combobox");
  expect(trigger).toHaveTextContent(units[1]);
  fireEvent.click(trigger);
  expect(
    screen.getAllByRole("option").map((option) => option.textContent)
  ).toEqual(units);
});
