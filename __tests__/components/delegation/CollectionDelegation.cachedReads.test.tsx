import { DELEGATION_ABI } from "@/abis/abis";
import CollectionDelegationComponent from "@/components/delegation/CollectionDelegation";
import { MEMES_COLLECTION } from "@/components/delegation/delegation-constants";
import QueryClientSetup from "@/components/providers/QueryClientSetup";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  decodeFunctionData,
  encodeFunctionResult,
  getAddress,
  numberToHex,
  type Abi,
  type Hex,
} from "viem";
import { createConfig, custom, WagmiProvider } from "wagmi";
import { mainnet } from "wagmi/chains";

const WALLET_A = getAddress(`0x${"a1".repeat(20)}`);
const WALLET_B = getAddress(`0x${"b2".repeat(20)}`);
const DELEGATE_OF_A = getAddress(`0x${"da".repeat(20)}`);
const DELEGATE_OF_B = getAddress(`0x${"db".repeat(20)}`);
const DELEGATOR = getAddress(`0x${"de".repeat(20)}`);
const MINTING_USE_CASE = 2n;
const NEVER_EXPIRES = 64060588800n;

let mockAddress: string = WALLET_A;
jest.mock("@/components/auth/SeizeConnectContext", () => ({
  useSeizeConnectContext: () => ({
    address: mockAddress,
    isConnected: true,
    isWalletConnectionPending: false,
    connectionState: "connected",
    seizeConnect: jest.fn(),
  }),
}));

function readDelegationContract(
  functionName: string,
  args: readonly unknown[]
): unknown {
  const [wallet, , useCase] = args;
  const oneRow = (counterparty: string) =>
    useCase === MINTING_USE_CASE
      ? [[counterparty], [NEVER_EXPIRES], [true], [0n]]
      : [[], [], [], []];
  switch (functionName) {
    case "retrieveDelegationAddressesTokensIDsandExpiredDates":
      return oneRow(wallet === WALLET_A ? DELEGATE_OF_A : DELEGATE_OF_B);
    case "retrieveDelegatorsTokensIDsandExpiredDates":
      return oneRow(DELEGATOR);
    default:
      return false;
  }
}

const request = jest.fn(
  async ({ method, params }: { method: string; params?: unknown }) => {
    if (method === "eth_chainId") return numberToHex(mainnet.id);
    if (method !== "eth_call") throw new Error(`Unexpected ${method}`);
    const [{ data }] = params as [{ data: Hex }];
    const abi = DELEGATION_ABI as Abi;
    const { functionName, args } = decodeFunctionData({ abi, data });
    return encodeFunctionResult({
      abi,
      functionName,
      result: readDelegationContract(functionName, args ?? []),
    });
  }
);

// Without a multicall contract, viem sends each read as its own eth_call.
const chain = { ...mainnet, contracts: {} };
const config = createConfig({
  chains: [chain],
  transports: { [chain.id]: custom({ request }, { retryCount: 0 }) },
});

function App({ onCollectionPage }: Readonly<{ onCollectionPage: boolean }>) {
  return (
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientSetup>
        {onCollectionPage && (
          <CollectionDelegationComponent
            collection={MEMES_COLLECTION}
            setSection={jest.fn()}
          />
        )}
      </QueryClientSetup>
    </WagmiProvider>
  );
}

const PANELS = ["Outgoing Delegations", "Incoming Delegations"] as const;

function openPanels() {
  for (const name of PANELS) {
    const toggle = screen.getByRole("button", { name });
    if (toggle.getAttribute("aria-expanded") === "false") {
      fireEvent.click(toggle);
    }
  }
}

function panelTexts() {
  return PANELS.map((name) => {
    const toggle = screen.getByRole("button", { name });
    const panelId = toggle.getAttribute("aria-controls") ?? "";
    return document.getElementById(panelId)?.textContent;
  });
}

async function expectRows(delegate: string) {
  openPanels();
  await waitFor(() =>
    expect(panelTexts()).toEqual([
      expect.stringContaining(delegate),
      expect.stringContaining(DELEGATOR),
    ])
  );
}

describe("CollectionDelegationComponent with cached delegation reads", () => {
  beforeEach(() => {
    mockAddress = WALLET_A;
  });

  it("shows the rows when the page is opened again", async () => {
    const { rerender } = render(<App onCollectionPage />);
    await expectRows(DELEGATE_OF_A);

    rerender(<App onCollectionPage={false} />);
    expect(screen.queryByText(DELEGATE_OF_A)).not.toBeInTheDocument();

    rerender(<App onCollectionPage />);
    await expectRows(DELEGATE_OF_A);
  });

  it("shows each wallet's own rows when the account changes and changes back", async () => {
    const { rerender } = render(<App onCollectionPage />);
    await expectRows(DELEGATE_OF_A);

    mockAddress = WALLET_B;
    rerender(<App onCollectionPage />);
    expect(screen.queryByText(DELEGATE_OF_A)).not.toBeInTheDocument();
    await expectRows(DELEGATE_OF_B);

    mockAddress = WALLET_A;
    rerender(<App onCollectionPage />);
    await expectRows(DELEGATE_OF_A);
    expect(screen.queryByText(DELEGATE_OF_B)).not.toBeInTheDocument();
  });
});
