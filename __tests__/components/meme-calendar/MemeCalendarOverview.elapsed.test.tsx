import { act, render, screen } from "@testing-library/react";
import { MemeCalendarOverviewNextMint } from "@/components/meme-calendar/MemeCalendarOverview";
import { getMintTimelineDetails } from "@/components/meme-calendar/meme-calendar.helpers";

jest.mock("@/hooks/useCapacitor", () => ({
  __esModule: true,
  default: () => ({ isCapacitor: false, isIos: false }),
}));

const DAY = 86_400_000;
const HOUR = 3_600_000;

afterEach(() => {
  jest.useRealTimers();
});

it.each([
  ["en-US", "3 days ago"],
  ["fr-FR", "il y a 3 jours"],
  ["es-ES", "hace 3 días"],
  ["de-DE", "vor 3 Tagen"],
  ["cs-CZ", "před 3 dny"],
  ["ar", "قبل 3 أيام"],
] as const)(
  "says how long ago a past mint was in %s word order",
  (locale, text) => {
    const { instantUtc } = getMintTimelineDetails(1);
    jest
      .useFakeTimers()
      .setSystemTime(instantUtc.getTime() + 3 * DAY + 4 * HOUR);
    render(
      <MemeCalendarOverviewNextMint displayTz="utc" id={1} locale={locale} />
    );
    act(() => jest.advanceTimersByTime(0));
    expect(screen.getByText(text)).toBeVisible();
  }
);
