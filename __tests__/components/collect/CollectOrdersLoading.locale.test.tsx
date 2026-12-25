import { CollectOrderBook } from "@/components/collect/CollectOrderPicker";
import CollectOrdersView from "@/components/collect/CollectOrdersView";
import CollectRulesPanel from "@/components/collect/CollectRulesPanel";
import CollectTradeControllerForm from "@/components/collect/CollectTradeControllerForm";
import type { CollectOrderView } from "@/components/collect/collect.types";
import type { MessageLocale } from "@/i18n/locales";
import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";

let mockLocale: MessageLocale = "en-US";
jest.mock("@/hooks/useBrowserLocale", () => ({
  useBrowserLocale: () => mockLocale,
}));
jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ isPending: true, isError: false, data: undefined }),
}));
jest.mock("@/components/auth/Auth", () => ({
  useAuth: () => ({
    connectedProfile: { id: "current" },
    isAuthenticated: true,
  }),
}));
jest.mock("@/components/react-query-wrapper/ReactQueryWrapper", () => ({
  QueryKey: { COLLECT_RULES: "collect-rules" },
}));
jest.mock("@/services/api/collect-rules-api", () => ({
  fetchCollectRules: jest.fn(),
}));
jest.mock("@/components/collect/CollectRuleCard", () => () => null);
jest.mock("@/components/collect/CollectTradeForm", () => () => null);

const order: CollectOrderView = {
  id: "order-1",
  title: "Age of Memes",
  tokenLabel: "The Memes #545",
  action: "offer",
  statusLabel: "Live",
  amountLabel: "0.0125 WETH",
  detail: "2 copies",
  makerLabel: "0x1111111111111111111111111111111111111111",
  updatedLabel: "Today at 12:00 PM",
  cancellable: true,
};

it.each([
  ["en-US", "Load more orders"],
  ["fr-FR", "Charger plus d’ordres"],
] as const)("loads more orders, not artwork, in %s", (locale, name) => {
  mockLocale = locale;
  render(
    <CollectOrdersView
      orders={[order]}
      loading={false}
      authenticated
      hasMore
      onConnect={jest.fn()}
      onRetry={jest.fn()}
      onInspect={jest.fn()}
      onCancel={jest.fn()}
      onLoadMore={jest.fn()}
    />
  );
  expect(screen.getByRole("button", { name })).toBeVisible();
});

it.each([
  ["en-US", "Loading orders"],
  ["fr-FR", "Chargement des ordres"],
] as const)("names the orders that are loading in %s", (locale, text) => {
  mockLocale = locale;
  const { unmount } = render(
    <CollectOrderBook
      loading
      failed={false}
      orders={[]}
      value={null}
      onChange={jest.fn()}
    />
  );
  expect(screen.getByRole("status")).toHaveTextContent(text);
  unmount();

  const props = {
    locale,
    action: "accept",
    needsOrder: true,
    inlineBuy: false,
    ordersLoading: true,
    orders: [],
    buyOrders: [],
    draft: { quantity: "1" },
    makerLabel: "payer.eth",
  } as unknown as ComponentProps<typeof CollectTradeControllerForm>;
  render(<CollectTradeControllerForm {...props} />);
  expect(screen.getByRole("status")).toHaveTextContent(text);
});

it.each([
  ["en-US", "Loading…"],
  ["fr-FR", "Chargement…"],
] as const)("does not call saved rules artwork in %s", (locale, text) => {
  mockLocale = locale;
  render(<CollectRulesPanel onOperation={jest.fn()} />);
  expect(screen.getByRole("status")).toHaveTextContent(text);
});
