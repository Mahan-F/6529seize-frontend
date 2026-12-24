import HeaderSearchModal from "@/components/header/header-search/HeaderSearchModal";
import { MEMES_CONTRACT } from "@/constants/constants";
import { saveLanguagePreference } from "@/i18n/languagePreference";
import { loadLocaleMessages } from "@/i18n/messages";
import { commonApiFetch } from "@/services/api/common-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DEFAULT_DROP_FORGE_PERMISSIONS } from "../../../helpers/dropForgePermissions";

const push = jest.fn();

jest.mock("react-use", () => jest.requireActual("react-use"));
jest.mock("@/services/api/common-api", () => ({ commonApiFetch: jest.fn() }));
jest.mock("@/services/api/waves-v2-api", () => ({
  searchWavesByName: jest.fn(() => Promise.resolve([])),
}));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock("@/components/auth/SeizeConnectContext", () => ({
  useSeizeConnectContext: () => ({
    connectionState: "disconnected",
    address: undefined,
  }),
}));
jest.mock("@/components/app-wallets/AppWalletsContext", () => ({
  useAppWallets: () => ({ appWalletsSupported: false }),
}));
jest.mock("@/components/cookies/CookieConsentContext", () => ({
  useCookieConsent: () => ({ country: "US" }),
}));
jest.mock("@/hooks/useCapacitor", () => ({
  __esModule: true,
  default: () => ({ isIos: false, isCapacitor: false }),
}));
jest.mock("@/hooks/useDeviceInfo", () => ({
  __esModule: true,
  default: () => ({ isApp: false }),
}));
jest.mock("@/hooks/useDropForgePermissions", () => ({
  useDropForgePermissions: () => DEFAULT_DROP_FORGE_PERMISSIONS,
}));

const identity = (handle: string, id: number) => {
  const wallet = `0x${String(id).padStart(40, "0")}`;
  return {
    id: `profile-${id}`,
    chain_id: null,
    handle,
    normalised_handle: handle,
    primary_wallet: wallet,
    display: handle,
    consolidation_key: wallet,
    wallets: [],
    tdh: 10,
    level: 1,
    cic: 0,
    pfp: null,
  };
};
const nft = (id: number, name: string) => ({
  id,
  name,
  contract: MEMES_CONTRACT,
  icon_url: "",
  thumbnail_url: "",
  image_url: "",
});

let resolveNfts: (nfts: unknown[]) => void;

function renderSearch() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <HeaderSearchModal onClose={jest.fn()} wave={null} />
    </QueryClientProvider>
  );
  return screen.getByRole("combobox");
}

// The matched text sits in a <mark>, so look an option up by its whole text.
const findOption = (text: string) =>
  waitFor(
    () => {
      const option = screen
        .getAllByRole("option")
        .find((candidate) => candidate.textContent?.includes(text));
      if (!option) throw new Error(`No search result shows "${text}"`);
      return option;
    },
    { timeout: 5000 }
  );

const expectActive = (option: HTMLElement) => {
  expect(option).toHaveAttribute("aria-selected", "true");
  expect(screen.getAllByRole("option", { selected: true })).toEqual([option]);
  expect(screen.getByRole("combobox")).toHaveAttribute(
    "aria-activedescendant",
    option.id
  );
};

beforeEach(() => {
  push.mockClear();
  sessionStorage.clear();
  localStorage.clear();
  (commonApiFetch as jest.Mock).mockImplementation(
    ({ endpoint }: { endpoint: string }) =>
      endpoint === "nfts_search"
        ? new Promise((resolve) => {
            resolveNfts = resolve;
          })
        : Promise.resolve([identity("punk6529", 1), identity("punkster", 2)])
  );
});

describe("HeaderSearchModal selection", () => {
  it("keeps the selected result when slower results appear above it", async () => {
    const user = userEvent.setup();
    await user.type(renderSearch(), "punk");
    const punkster = await findOption("punkster");
    await user.keyboard("{ArrowDown}");
    expectActive(punkster);

    await act(async () =>
      resolveNfts([nft(1, "Punk One"), nft(2, "Punk Two")])
    );
    await findOption("Punk Two");
    expectActive(await findOption("punkster"));

    await user.keyboard("{Enter}");
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith(expect.stringContaining("punkster"));
  });

  it("selects a result when the pointer moves, not when the list moves under it", async () => {
    const user = userEvent.setup();
    await user.type(renderSearch(), "punk");
    await findOption("punkster");
    await user.keyboard("{ArrowDown}");
    const first = await findOption("punk6529");

    // Browsers send mouseenter without mousemove when the list moves.
    fireEvent.mouseEnter(first);
    expectActive(await findOption("punkster"));

    fireEvent.mouseMove(first);
    expectActive(first);
  });

  it("starts a new query from the first result", async () => {
    const user = userEvent.setup();
    const input = renderSearch();
    await user.type(input, "punk");
    await findOption("punkster");
    await user.keyboard("{ArrowDown}");
    expectActive(await findOption("punkster"));

    await user.type(input, "s");
    await waitFor(() => expect(screen.queryByRole("option")).toBeNull());
    expectActive(await findOption("punk6529"));
  });

  it("keeps the selected page when the display language reorders the list", async () => {
    await loadLocaleMessages("de-DE");
    localStorage.setItem("headerSearchCategoryFilter", JSON.stringify("PAGES"));
    const user = userEvent.setup();
    await user.type(renderSearch(), "network");
    await screen.findAllByRole("option");
    await user.keyboard("{ArrowDown}{ArrowDown}");
    const selectedPage = () =>
      screen.getByRole("option", { selected: true }).getAttribute("href");
    expect(selectedPage()).toBe("/network");

    try {
      act(() => saveLanguagePreference("de-DE"));
      await waitFor(() =>
        expect(screen.getByRole("dialog")).toHaveAttribute("lang", "de-DE")
      );
      expect(selectedPage()).toBe("/network");
    } finally {
      act(() => saveLanguagePreference(null));
    }
  });
});
