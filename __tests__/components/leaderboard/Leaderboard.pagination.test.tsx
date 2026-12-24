import Leaderboard from "@/components/leaderboard/Leaderboard";
import { ApiConsolidatedTdhView } from "@/generated/models/ApiConsolidatedTdhView";
import { LeaderboardFocus } from "@/types/enums";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const commonApiFetch = jest.fn();

jest.mock("@/services/api/common-api", () => ({
  commonApiFetch: (...args: unknown[]) => commonApiFetch(...args),
}));

jest.mock("@/services/6529api", () => ({
  fetchUrl: jest.fn().mockResolvedValue({ data: [] }),
}));

jest.mock("next/navigation", () => ({
  usePathname: () => "/network/nerd/cards-collected",
}));

const PAGE_SIZE = 50;
const COLLECTORS = Array.from(
  { length: 200 },
  (_, index) => `collector-${index + 1}`
);
const WALLET = "collector-7";
const GENESIS_HOLDERS = ["collector-3", WALLET];

function matchingCollectors(params: URLSearchParams) {
  const search = params.get("search");
  if (search) return COLLECTORS.filter((handle) => handle === search);
  return params.get("collector") ? GENESIS_HOLDERS : COLLECTORS;
}

// Like the API, a page past the end has the full count and no rows.
function answer(endpoint: string) {
  const [path, query] = endpoint.split("?");
  if (path !== "tdh/consolidated_metrics" && path !== "aggregated-activity") {
    return [];
  }
  const params = new URLSearchParams(query);
  const page = Number(params.get("page"));
  const matches = matchingCollectors(params);
  return {
    count: matches.length,
    page,
    next: null,
    data: matches
      .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
      .map((handle) => ({
        handle,
        consolidation_key: handle,
        consolidation_display: handle,
        cic_score: 0,
        level: 1,
      })),
  };
}

describe.each([
  ["Cards Collected", LeaderboardFocus.TDH],
  ["Interactions", LeaderboardFocus.INTERACTIONS],
])("Nerd leaderboard pagination in %s", (_name, focus) => {
  beforeEach(() => {
    commonApiFetch.mockReset();
    commonApiFetch.mockImplementation(({ endpoint }: { endpoint: string }) =>
      Promise.resolve(answer(endpoint))
    );
  });

  async function openPageTwo() {
    const user = userEvent.setup();
    render(
      <Leaderboard
        focus={focus}
        setFocus={jest.fn()}
        tdhView={ApiConsolidatedTdhView.Boosted}
        setTdhView={jest.fn()}
      />
    );
    await screen.findByText("collector-1");
    await user.click(screen.getByRole("button", { name: /next page/i }));
    await screen.findByText("collector-51");
    return user;
  }

  async function expectFirstPageRow(handle: string, rank: number) {
    await waitFor(() =>
      expect(screen.queryByText("collector-51")).not.toBeInTheDocument()
    );
    expect(screen.queryByText(/No results found/)).not.toBeInTheDocument();
    const row = await screen.findByRole("row", { name: new RegExp(handle) });
    expect(within(row).getAllByRole("cell")[0]).toHaveTextContent(String(rank));
  }

  it("finds a wallet that is searched for from a later page", async () => {
    const user = await openPageTwo();

    await user.click(
      screen.getByRole("button", { name: "Filter by identity" })
    );
    await user.type(await screen.findByRole("textbox"), `${WALLET}{Enter}`);
    await user.click(screen.getByRole("button", { name: "Done" }));

    await expectFirstPageRow(WALLET, 1);
  });

  it("returns to the first page when a filter changes on a later page", async () => {
    const user = await openPageTwo();

    await user.click(screen.getByRole("button", { name: "Collectors: All" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Genesis Set" })
    );

    await expectFirstPageRow(WALLET, 2);
  });
});
