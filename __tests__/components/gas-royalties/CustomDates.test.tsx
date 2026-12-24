import Gas from "@/components/gas-royalties/Gas";
import Royalties from "@/components/gas-royalties/Royalties";
import { TitleProvider } from "@/contexts/TitleContext";
import { fetchUrl } from "@/services/6529api";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockRouter = { push: jest.fn() };

jest.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  usePathname: () => "/meme-gas",
  useSearchParams: () => new URLSearchParams("focus=the-memes"),
}));

jest.mock("@/services/6529api", () => ({
  fetchUrl: jest.fn(),
}));

const fetchUrlMock = fetchUrl as jest.Mock;

const reportRequests = () =>
  fetchUrlMock.mock.calls
    .map(([url]) => new URL(url as string))
    .filter(({ pathname }) => pathname.includes("/collection/"));

describe.each([
  ["gas", Gas],
  ["royalties", Royalties],
])("Custom Dates in the %s report", (report, Report) => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetchUrlMock.mockResolvedValue([]);
  });

  it.each([
    [
      "Start date",
      "2026-01-05",
      "from_date",
      "to_date",
      "Period: from: 2026-01-05",
    ],
    [
      "End date",
      "2026-01-31",
      "to_date",
      "from_date",
      "Period: to: 2026-01-31",
    ],
  ])(
    "leaves the other end open when only %s is filled in",
    async (field, day, sent, omitted, label) => {
      const user = userEvent.setup();
      render(
        <TitleProvider>
          <Report />
        </TitleProvider>
      );
      await waitFor(() => expect(reportRequests()).not.toHaveLength(0));
      const requestsBefore = reportRequests().length;

      await user.click(await screen.findByRole("button", { name: /^Period/ }));
      await user.click(
        await screen.findByRole("menuitem", { name: "Custom Dates" })
      );
      fireEvent.change(await screen.findByLabelText(field), {
        target: { value: day },
      });
      await user.click(screen.getByRole("button", { name: "Apply" }));
      await waitFor(() =>
        expect(reportRequests().length).toBeGreaterThan(requestsBefore)
      );

      const request = reportRequests().at(-1)!;
      expect(request.pathname).toBe(`/api/${report}/collection/memes`);
      expect(request.searchParams.get(sent)).toBe(day);
      expect(request.searchParams.get(omitted)).toBeNull();
      expect(
        screen.getByRole("button", { name: /^Period/ })
      ).toHaveAccessibleName(label);
    }
  );
});
