import React, { useState } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CreateDrop from "@/components/waves/CreateDrop";
import MyStreamWaveMyVotes from "@/components/brain/my-stream/votes/MyStreamWaveMyVotes";
import { AuthContext } from "@/components/auth/Auth";
import { ReactQueryWrapperContext } from "@/components/react-query-wrapper/ReactQueryWrapper";
import { ApiWaveType } from "@/generated/models/ApiWaveType";
import { useWaveDropsLeaderboard } from "@/hooks/useWaveDropsLeaderboard";
import { DropMode } from "@/components/waves/dropComposer.types";
import {
  ActiveDropAction,
  type ActiveDropState,
} from "@/types/dropInteractionTypes";
import { commonApiPost } from "@/services/api/common-api";

// Real: MyStreamWaveMyVotes, CreateDrop (queue, reply target), CreateDropContent,
// its draft state and its submission code. Stubbed: the rich-text editor (a
// textarea that keeps its text until it is cleared or unmounted), the GIF
// picker, eligibility checks, sign-in and the network.
const GIF = "https://media.tenor.com/test.gif";

jest.mock("next/dynamic", () => () => () => null);
jest.mock("@/contexts/EditingDropContext", () => ({
  useEditingDrop: () => ({ editingDropId: null, setEditingDropId: jest.fn() }),
}));
jest.mock("@/hooks/useDeviceInfo", () => ({
  __esModule: true,
  default: () => ({ isApp: false }),
}));
jest.mock(
  "@/components/waves/CreateDropReplyingWrapper",
  () => (p: any) =>
    p.activeDrop ? (
      <div data-testid="reply-target">{p.activeDrop.drop.id}</div>
    ) : null
);
jest.mock("@/components/waves/CreateDropStormParts", () => (p: any) => (
  <ol data-testid="saved-parts">
    {p.parts.map((part: any, index: number) => (
      <li key={index}>{part.content}</li>
    ))}
  </ol>
));
jest.mock("@/components/waves/CreateDropActions", () => (p: any) => (
  <>
    <button type="button" onClick={p.breakIntoStorm}>
      break into storm
    </button>
    <button
      type="button"
      onClick={() => p.onGifDrop("https://media.tenor.com/test.gif")}
    >
      pick gif
    </button>
  </>
));
jest.mock("@/components/waves/CreateDropInput", () => {
  const ReactLib = require("react");
  return {
    __esModule: true,
    default: ReactLib.forwardRef(function Editor(props: any, ref: any) {
      const [text, setText] = ReactLib.useState(props.initialMarkdown ?? "");
      const textRef = ReactLib.useRef(text);
      const change = (next: string) => {
        textRef.current = next;
        setText(next);
        props.onEditorState({ __markdown: next, toJSON: () => ({}) });
      };
      ReactLib.useImperativeHandle(ref, () => ({
        clearEditorState: () => change(""),
        setMarkdown: change,
        expandMentionAliases: async () => ({
          completed: true,
          editorState: { __markdown: textRef.current },
        }),
        focus: () => undefined,
      }));
      return (
        <>
          <textarea
            aria-label="message"
            value={text}
            onChange={(event) => change(event.target.value)}
          />
          <button
            type="button"
            onClick={() => {
              props.onMentionedUser({
                mentioned_profile_id: "bob-id",
                handle_in_content: "bob",
              });
              change("hi @[bob]");
            }}
          >
            mention bob
          </button>
        </>
      );
    }),
  };
});
jest.mock("@/components/waves/drops/normalizeDropMarkdown", () => ({
  exportDropMarkdown: (state: { __markdown?: string } | null) =>
    state?.__markdown ?? "",
}));
jest.mock(
  "@/components/drops/create/lexical/utils/groupMentionDetection",
  () => ({ getMentionedGroupsFromEditorState: () => [] })
);
jest.mock(
  "@/components/drops/create/lexical/utils/userMentionDetection",
  () => ({
    ...jest.requireActual(
      "@/components/drops/create/lexical/utils/userMentionDetection"
    ),
    getMentionedUsersFromEditorState: () => [],
  })
);
jest.mock(
  "@/components/drops/create/lexical/utils/nftReferenceDetection",
  () => ({
    ...jest.requireActual(
      "@/components/drops/create/lexical/utils/nftReferenceDetection"
    ),
    getReferencedNftsFromEditorState: () => [],
  })
);
jest.mock(
  "@/components/drops/create/lexical/utils/waveMentionDetection",
  () => ({
    ...jest.requireActual(
      "@/components/drops/create/lexical/utils/waveMentionDetection"
    ),
    getMentionedWavesFromEditorState: () => [],
  })
);
jest.mock("@/components/waves/CreateDropContentFiles", () => ({
  CreateDropContentFiles: () => null,
}));
jest.mock("@/components/waves/CreateDropSubmit", () => ({
  CreateDropSubmit: (p: any) => (
    <button type="button" onClick={() => void p.onDrop()}>
      send
    </button>
  ),
}));
jest.mock("@/components/waves/utils/getOptimisticDrop", () => ({
  getOptimisticDrop: () => null,
}));
jest.mock("@/contexts/wave/MyStreamContext", () => ({
  useMyStreamActions: () => ({
    applyOptimisticDropUpdate: jest.fn(),
    processDropRemoved: jest.fn(),
    processIncomingDrop: jest.fn(),
  }),
}));
jest.mock("@/components/waves/hooks/useLatestEditableChatDropTarget", () => ({
  useLatestEditableChatDropTarget: () => null,
}));
jest.mock("@/hooks/drops/useDropSignature", () => ({
  useDropSignature: () => ({ signDrop: jest.fn() }),
}));
jest.mock("@/services/websocket", () => ({
  useWebSocket: () => ({ send: jest.fn() }),
}));
jest.mock("@/components/auth/SeizeConnectContext", () => ({
  useSeizeConnectContext: () => ({
    isSafeWallet: false,
    address: "0xviewer",
    hasValidWalletAuth: true,
    connectionState: "connected",
  }),
}));
jest.mock("@/hooks/useWavesMovePhase", () => ({
  useWavesWritesPaused: () => false,
  useWaveMovedToChain: () => false,
  useChainPollsActive: () => false,
  useChainWavesActive: () => false,
}));
jest.mock("@/hooks/device-signing/useDeviceSigningPrewarm", () => ({
  useDeviceSigningPrewarm: () => undefined,
}));
jest.mock("@/components/waves/create-drop-content/useChainEntrySender", () => ({
  useChainEntrySender: () => ({ stage: null, send: null }),
}));
jest.mock("@/components/waves/create-drop-content/useChainPollSender", () => ({
  isChatPollDrop: () => false,
  useChainPollDraftRefusal: () => () => null,
  useChainPollSender: () => ({ stage: null, send: null }),
}));
jest.mock("@/hooks/competitions/useCompetitionEntrySubmit", () => ({
  useCompetitionEntrySubmit: () => jest.fn(),
}));
jest.mock(
  "@/components/waves/create-drop-content/useWaveGuidelinesSubmission",
  () => ({ useWaveGuidelinesSubmission: ({ enqueueDrop }: any) => enqueueDrop })
);
jest.mock("@/services/api/common-api", () => ({
  ...jest.requireActual("@/services/api/common-api"),
  commonApiPost: jest.fn(),
}));

jest.mock(
  "@/hooks/content-moderation/usePublicProfileModerationStatus",
  () => ({
    usePublicProfileModerationStatus: () => ({
      isLoading: false,
      isSuspended: false,
    }),
  })
);
jest.mock("@/contexts/wave/WaveEligibilityContext", () => ({
  useWaveEligibility: () => ({ updateEligibility: jest.fn() }),
}));
jest.mock("@/hooks/useWaveDropsLeaderboard");
jest.mock("@/hooks/useIntersectionObserver", () => ({
  useIntersectionObserver: () => ({ current: null }),
}));
jest.mock("@/hooks/waves/useApprovalWaveStatus", () => ({
  useApprovalWaveStatus: () => ({
    isApprovalStatusLoading: false,
    isVotingClosed: false,
    isVotingControlsLocked: false,
  }),
}));
jest.mock("@/components/brain/my-stream/layout/LayoutContext", () => ({
  useLayout: () => ({ myVotesViewStyle: {} }),
}));
jest.mock(
  "@/components/brain/my-stream/votes/MyStreamWaveMyVote",
  () => (p: any) => (
    <button type="button" onClick={() => p.onExplainVote(p.drop, 2, 1)}>
      Explain vote
    </button>
  )
);
jest.mock(
  "@/components/brain/my-stream/votes/MyStreamWaveMyVotesReset",
  () => () => null
);
// Only the eligibility checks are left out.
jest.mock("@/components/waves/PrivilegedDropCreator", () => {
  const Real = require("@/components/waves/CreateDrop").default;
  return {
    __esModule: true,
    DropMode: require("@/components/waves/dropComposer.types").DropMode,
    default: (p: any) => (
      <Real
        {...p}
        privileges={{ submissionRestriction: null, chatRestriction: null }}
      />
    ),
  };
});

const post = commonApiPost as jest.Mock;
const sent = () => post.mock.calls.map(([request]) => request.body);
const setToast = jest.fn();
const wave = {
  id: "wave-1",
  author: { handle: "creator" },
  wave: {
    type: ApiWaveType.Rank,
    authenticated_user_eligible_for_admin: false,
  },
  chat: {
    enabled: true,
    links_disabled: false,
    authenticated_user_eligible: true,
  },
  voting: { period: null },
  participation: {
    authenticated_user_eligible: true,
    required_metadata: [],
    required_media: [],
  },
  metrics: { your_drops_count: 1, your_participation_drops_count: 0 },
} as any;
const target = {
  id: "question-drop",
  wave: { id: "wave-1", authenticated_user_eligible_to_chat: true },
  parts: [{ part_id: 1 }],
  context_profile_context: { rating: 2, max_rating: 10 },
} as any;

const providers = (children: React.ReactNode) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
  >
    <AuthContext.Provider
      value={
        {
          requestAuth: async () => ({ success: true }),
          setToast,
          connectedProfile: {
            id: "viewer-id",
            handle: "viewer",
            primary_wallet: "0xviewer",
          },
        } as any
      }
    >
      <ReactQueryWrapperContext.Provider
        value={
          {
            addOptimisticDrop: jest.fn(),
            waitAndInvalidateDrops: jest.fn(),
          } as any
        }
      >
        {children}
      </ReactQueryWrapperContext.Provider>
    </AuthContext.Provider>
  </QueryClientProvider>
);

// The same wiring as MyStreamWaveChat: a queued drop clears the reply target.
function WaveChat({ replyTo }: { readonly replyTo: ActiveDropState | null }) {
  const [activeDrop, setActiveDrop] = useState(replyTo);
  return (
    <CreateDrop
      activeDrop={activeDrop}
      onCancelReplyQuote={() => setActiveDrop(null)}
      onReplyTargetUnavailable={() => setActiveDrop(null)}
      onDropAddedToQueue={() => setActiveDrop(null)}
      wave={wave}
      dropId={null}
      fixedDropMode={DropMode.CHAT}
      privileges={{ submissionRestriction: null, chatRestriction: null } as any}
    />
  );
}
const reply: ActiveDropState = {
  action: ActiveDropAction.REPLY,
  drop: target,
  partId: 1,
};
const settle = () => act(async () => undefined);
const editor = () => screen.queryByRole("textbox", { name: "message" });

describe("text left in the editor after a GIF is posted (#5673)", () => {
  beforeAll(() => {
    (global as any).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });
  beforeEach(() => {
    setToast.mockClear();
    post.mockReset();
    post.mockResolvedValue({ id: "server-drop", wave: { id: "wave-1" } });
  });

  it("control: outside a reply the text stays and is sent next", async () => {
    render(providers(<WaveChat replyTo={null} />));
    await userEvent.type(editor()!, "my answer");
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await settle();
    expect(sent()[0].parts.map((p: any) => p.content)).toEqual([GIF]);
    expect(editor()).toHaveValue("my answer");

    await userEvent.click(screen.getByText("send"));
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1].parts.map((p: any) => p.content)).toEqual(["my answer"]);
  });

  it("control: the text that stays keeps its own mentions", async () => {
    render(providers(<WaveChat replyTo={null} />));
    await userEvent.click(screen.getByText("mention bob"));
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await settle();
    expect(sent()[0].mentioned_users).toEqual([]);
    await userEvent.click(screen.getByText("send"));
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1].mentioned_users).toEqual([
      { mentioned_profile_id: "bob-id", handle_in_content: "bob" },
    ]);
  });

  it("keeps the text of someone who may reply but not chat", async () => {
    const RealComposer = jest.requireActual(
      "@/components/waves/PrivilegedDropCreator"
    ).default;
    const openReplies = {
      ...wave,
      chat: {
        ...wave.chat,
        authenticated_user_eligible: false,
        replies: { authenticated_user_eligible: true },
      },
    };
    function OpenReplyChat() {
      const [activeDrop, setActiveDrop] = useState<ActiveDropState | null>(
        reply
      );
      return (
        <RealComposer
          activeDrop={activeDrop}
          onCancelReplyQuote={() => setActiveDrop(null)}
          onDropAddedToQueue={() => setActiveDrop(null)}
          wave={openReplies}
          dropId={null}
          fixedDropMode={DropMode.CHAT}
        />
      );
    }
    render(providers(<OpenReplyChat />));
    await userEvent.type(editor()!, "my answer");
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await settle();
    expect(JSON.stringify(sent())).not.toContain("my answer");
    expect(editor()).toHaveValue("my answer");
  });

  it("keeps the reply target of an unfinished reply", async () => {
    render(providers(<WaveChat replyTo={reply} />));
    await userEvent.type(editor()!, "my answer");
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await settle();
    expect(sent()[0].reply_to.drop_id).toBe("question-drop");
    expect(editor()).toHaveValue("my answer");

    await userEvent.click(screen.getByText("send"));
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1].parts.map((p: any) => p.content)).toEqual(["my answer"]);
    // The answer must still be an answer, not a new message to the wave.
    expect(sent()[1].reply_to?.drop_id).toBe("question-drop");
  });

  it("gives back the saved storm parts when the reply target is gone", async () => {
    let refuse: (error: unknown) => void = () => undefined;
    post.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          refuse = reject;
        })
    );
    render(providers(<WaveChat replyTo={reply} />));
    await userEvent.type(editor()!, "part one, already saved");
    await userEvent.click(screen.getByText("break into storm"));
    await waitFor(() =>
      expect(screen.getByTestId("saved-parts")).toHaveTextContent("part one")
    );
    await userEvent.type(editor()!, "part two");
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await settle();
    expect(sent()[0].parts.map((p: any) => p.content)).toEqual([
      "part one, already saved",
      GIF,
    ]);
    // The server answers after the composer has moved on. The closing
    // animation shows the old parts a moment longer, so wait for its end.
    await waitFor(() =>
      expect(screen.queryByTestId("saved-parts")).not.toBeInTheDocument()
    );
    await act(async () =>
      refuse(
        Object.assign(new Error("Invalid reply."), {
          status: 400,
          response: { body: { code: "REPLY_TARGET_UNAVAILABLE" } },
        })
      )
    );
    await waitFor(() => expect(setToast).toHaveBeenCalled());
    // The toast says "Your current draft was kept".
    const everythingLeft = [
      screen.queryByTestId("saved-parts")?.textContent ?? "",
      (editor() as HTMLTextAreaElement).value,
    ].join(" | ");
    expect(everythingLeft).toContain("part one, already saved");
    expect(everythingLeft).toContain("part two");
  });

  it("keeps a vote explanation when a GIF is chosen on My Votes", async () => {
    (useWaveDropsLeaderboard as jest.Mock).mockReturnValue({
      drops: [target],
      fetchNextPage: jest.fn(),
      hasNextPage: false,
      isFetching: false,
      isFetchingNextPage: false,
    });
    render(
      providers(<MyStreamWaveMyVotes wave={wave} onDropClick={jest.fn()} />)
    );
    await userEvent.click(screen.getByText("Explain vote"));
    await userEvent.type(editor()!, "because the light is great");
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await settle();
    const wasSent = JSON.stringify(sent()).includes("the light is great");
    const isStillThere =
      (editor() as HTMLTextAreaElement | null)?.value.includes(
        "the light is great"
      ) ?? false;
    expect({ wasSent, isStillThere, kept: wasSent || isStillThere }).toEqual(
      expect.objectContaining({ kept: true })
    );
  });
});
