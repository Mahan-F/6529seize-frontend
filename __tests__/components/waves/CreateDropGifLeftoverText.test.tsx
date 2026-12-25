import React, { useState } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CreateDrop from "@/components/waves/CreateDrop";
import BrainContentInput from "@/components/brain/content/input/BrainContentInput";
import MyStreamWaveMyVotes from "@/components/brain/my-stream/votes/MyStreamWaveMyVotes";
import CompetitionMyVotes from "@/components/competitions/CompetitionMyVotes";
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
import { writeChainPollCreate } from "@/lib/chain-waves/pollWriters";
import { resetChainPollsForTests } from "@/components/waves/create-drop-content/useChainPollSender";
import { WagmiContext } from "wagmi";

// Real: MyStreamWaveMyVotes, CompetitionMyVotes, BrainContentInput, CreateDrop
// (queue, reply target), CreateDropContent, its draft state and its submission
// code, with the sender of polls on the 6529 Network. Stubbed: the rich-text
// editor (a textarea that keeps its text until it is cleared or unmounted), the
// GIF picker, the poll form, eligibility checks, sign-in, uploads, the wallet
// that makes a poll and the network.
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
    <button
      type="button"
      onClick={() =>
        p.handleFileChange([
          new File(["%PDF-"], "notes.pdf", {
            type: "application/pdf",
            lastModified: 1,
          }),
        ])
      }
    >
      attach notes
    </button>
    <button type="button" onClick={p.onTogglePoll}>
      add poll
    </button>
  </>
));
jest.mock("@/components/waves/CreateDropPoll", () => ({
  ...jest.requireActual("@/components/waves/CreateDropPoll"),
  __esModule: true,
  default: (p: any) => (
    <>
      <output data-testid="poll">{p.draft.options.join(", ")}</output>
      <button
        type="button"
        onClick={() => p.onChange({ ...p.draft, options: ["Red", "Blue"] })}
      >
        fill poll
      </button>
    </>
  ),
}));
jest.mock("@/components/waves/create-wave/services/multiPartUpload", () => ({
  multiPartAttachmentUpload: async ({ file }: { file: File }) => ({
    attachment_id: "attachment-1",
    file_name: file.name,
    status: "READY",
  }),
}));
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
      // Like the real editor, report the prepared text of a vote explanation.
      ReactLib.useEffect(() => {
        if (textRef.current) change(textRef.current);
      }, []);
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
  CreateDropContentFiles: (p: any) => (
    <output data-testid="files">
      {p.files.map((file: File) => file.name).join(", ")}
    </output>
  ),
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
let mockChainPolls = false;
jest.mock("@/hooks/useWavesMovePhase", () => ({
  useWavesWritesPaused: () => false,
  useWaveMovedToChain: () => false,
  useChainPollsActive: () => mockChainPolls,
  useChainWavesActive: () => false,
}));
jest.mock("@/hooks/device-signing/useDeviceSigningPrewarm", () => ({
  useDeviceSigningPrewarm: () => undefined,
}));
jest.mock("@/components/waves/create-drop-content/useChainEntrySender", () => ({
  useChainEntrySender: () => ({ stage: null, send: null }),
}));
jest.mock("@/components/waves-move/WavesMoveScope", () => ({
  ...jest.requireActual("@/components/waves-move/WavesMoveScope"),
  useWavesMoveWriteCheck: () => "known",
}));
jest.mock("@/components/chain-identity/useChainSigner", () => ({
  useChainSigner: () => () => "0xviewer",
}));
jest.mock("@/hooks/desktop/useIsDesktopBrowserWallet", () => ({
  useIsDesktopBrowserWallet: () => false,
}));
jest.mock("wagmi/actions", () => ({
  ...jest.requireActual("wagmi/actions"),
  getAccount: () => ({ address: "0xviewer" }),
}));
jest.mock("@/lib/chain-waves/pollWriters", () => ({
  ...jest.requireActual("@/lib/chain-waves/pollWriters"),
  writeChainPollCreate: jest.fn(),
}));
jest.mock("@/lib/chain-waves/optimistic", () => ({
  ...jest.requireActual("@/lib/chain-waves/optimistic"),
  scheduleIndexRefresh: jest.fn(),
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
jest.mock("@/hooks/useInView", () => ({
  useInView: () => [{ current: null }, true],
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
  () => (p: any) =>
    p.voteInput ?? (
      <button type="button" onClick={() => p.onExplainVote(p.drop, 2, 1)}>
        Explain vote
      </button>
    )
);
jest.mock(
  "@/components/brain/my-stream/votes/MyStreamWaveMyVotesReset",
  () => () => null
);
jest.mock("@/components/competitions/CompetitionVote", () => ({
  CompetitionVoteForm: (p: any) => (
    <button type="button" onClick={() => p.onExplainVote(2, 1)}>
      Explain vote
    </button>
  ),
}));
jest.mock("@/components/chain-waves/useChainWavesWriters", () => ({
  useChainWavesWriters: () => null,
}));
jest.mock("@/contexts/CompetitionContext", () => ({
  useCompetition: () => ({
    competition: {
      id: "competition-1",
      wave_id: "wave-1",
      type: "RANK",
      voting: { credit_scope: "WAVE" },
      permissions: { vote: true },
    },
    wave: mockWave,
  }),
}));
jest.mock("@/services/api/competitions-api", () => ({
  ...jest.requireActual("@/services/api/competitions-api"),
  fetchCompetitionCredits: async () => ({ remaining: 10 }),
}));
jest.mock("@/hooks/competitions/useCompetitionSignature", () => ({
  useCompetitionSignatureFor: () => jest.fn(),
}));
jest.mock("@/hooks/competitions/useCompetitionQueries", () => ({
  useCompetitionViewer: () => "viewer-id",
  useCompetitionResource: () => ({
    isPending: false,
    refetch: jest.fn(),
    data: mockVotes,
  }),
}));
jest.mock("@/hooks/competitions/useCompetitionEntryDrops", () => ({
  useCompetitionEntryDrops: () => [
    { data: { entry: { status: "ACTIVE" }, drop: mockTarget } },
  ],
}));
jest.mock("@/hooks/competitions/useCompetitionDropNavigation", () => ({
  useCompetitionDropNavigation: () => jest.fn(),
}));
jest.mock("@/hooks/useWaveData", () => ({
  useWaveData: () => ({ data: mockWave, isError: false }),
}));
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
const mockWave = {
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
const mockTarget = {
  id: "question-drop",
  wave: { id: "wave-1", authenticated_user_eligible_to_chat: true },
  parts: [{ part_id: 1 }],
  context_profile_context: { rating: 2, max_rating: 10 },
} as any;
const mockVotes = {
  pages: [
    {
      data: [
        {
          entry_id: "entry-1",
          drop_id: "question-drop",
          entry_status: "ACTIVE",
          value: 2,
        },
      ],
    },
  ],
};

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
function WaveChat({
  replyTo,
  wave = mockWave,
}: {
  readonly replyTo: ActiveDropState | null;
  readonly wave?: typeof mockWave;
}) {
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
  drop: mockTarget,
  partId: 1,
};
const settle = () => act(async () => undefined);
const editor = () => screen.queryByRole("textbox", { name: "message" });
/** Holds the next post until its reply target turns out to be gone. */
const holdPostForMissingTarget = () => {
  let refuse: (error: unknown) => void = () => undefined;
  post.mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        refuse = reject;
      })
  );
  return async () => {
    await act(async () =>
      refuse(
        Object.assign(new Error("Invalid reply."), {
          status: 400,
          response: { body: { code: "REPLY_TARGET_UNAVAILABLE" } },
        })
      )
    );
    await waitFor(() => expect(setToast).toHaveBeenCalled());
  };
};
/** A wave whose composer offers polls. */
const adminWave = {
  ...mockWave,
  wave: { ...mockWave.wave, authenticated_user_eligible_for_admin: true },
};
const attachNotes = async () => {
  await userEvent.click(screen.getByText("attach notes"));
  await waitFor(() =>
    expect(screen.getByTestId("files")).toHaveTextContent("notes.pdf")
  );
};
const savedParts = () =>
  screen.queryAllByRole("listitem").map((part) => part.textContent);
const toastText = () => setToast.mock.calls.at(-1)?.[0].description;

describe("text left in the editor after a GIF is posted (#5673)", () => {
  beforeAll(() => {
    (global as any).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });
  beforeEach(() => {
    mockChainPolls = false;
    resetChainPollsForTests();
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
      ...mockWave,
      chat: {
        ...mockWave.chat,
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
    const refuseReply = holdPostForMissingTarget();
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
    await refuseReply();
    expect(toastText()).toContain("Your draft was restored");
    expect(savedParts()).toEqual(["part one, already saved", GIF]);
    expect(editor()).toHaveValue("part two");
    expect(screen.queryByTestId("reply-target")).not.toBeInTheDocument();

    // It goes out as the storm it was, now as a new message.
    await userEvent.click(screen.getByText("send"));
    await waitFor(() => expect(savedParts()).toHaveLength(3));
    await userEvent.click(screen.getByText("send"));
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1].reply_to).toBeUndefined();
    expect(sent()[1].parts.map((p: any) => p.content)).toEqual([
      "part one, already saved",
      GIF,
      "part two",
    ]);
  });

  it("gives back the storm parts next to a part saved in the meantime", async () => {
    const refuseReply = holdPostForMissingTarget();
    render(providers(<WaveChat replyTo={reply} />));
    await userEvent.type(editor()!, "part one");
    await userEvent.click(screen.getByText("break into storm"));
    await waitFor(() => expect(savedParts()).toEqual(["part one"]));
    await userEvent.type(editor()!, "part two");
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await settle();
    await userEvent.click(screen.getByText("break into storm"));
    await waitFor(() => expect(savedParts()).toEqual(["part two"]));
    await refuseReply();
    expect(savedParts()).toEqual(["part two", "part one", GIF]);
    expect(toastText()).toContain("Your draft was restored");
  });

  it("gives back a file and a poll that went with the GIF", async () => {
    const refuseReply = holdPostForMissingTarget();
    render(providers(<WaveChat replyTo={reply} wave={adminWave} />));
    await userEvent.type(editor()!, "which one?");
    await userEvent.click(screen.getByText("add poll"));
    await userEvent.click(screen.getByText("fill poll"));
    await attachNotes();
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await waitFor(() =>
      expect(screen.queryByTestId("poll")).not.toBeInTheDocument()
    );
    expect(screen.getByTestId("files")).toBeEmptyDOMElement();

    await refuseReply();
    expect(editor()).toHaveValue("which one?");
    expect(screen.getByTestId("files")).toHaveTextContent("notes.pdf");
    expect(screen.getByTestId("poll")).toHaveTextContent("Red, Blue");
    expect(toastText()).toContain("Your draft was restored");
  });

  it("leaves a message with a poll on the 6529 Network to its Post again", async () => {
    mockChainPolls = true;
    (writeChainPollCreate as jest.Mock).mockResolvedValue({
      pollId: "0xpoll",
      txId: "0xtx",
      documentCid: "0xdocument",
    });
    const refuseReply = holdPostForMissingTarget();
    render(
      providers(
        <WagmiContext.Provider value={{ chains: [] } as any}>
          <WaveChat replyTo={reply} wave={adminWave} />
        </WagmiContext.Provider>
      )
    );
    await userEvent.type(editor()!, "my answer");
    await userEvent.click(screen.getByText("add poll"));
    await userEvent.click(screen.getByText("fill poll"));
    await attachNotes();
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await waitFor(() =>
      expect(screen.queryByTestId("poll")).not.toBeInTheDocument()
    );
    setToast.mockClear();
    await refuseReply();

    // The file goes with Post again, so it must not wait in the composer too.
    expect(editor()).toHaveValue("my answer");
    expect(screen.getByTestId("files")).toBeEmptyDOMElement();
    expect(screen.queryByTestId("poll")).not.toBeInTheDocument();
    const toasts = setToast.mock.calls.map(([toast]) => toast);
    expect(toasts[0].description).toContain("Your current draft was kept");
    const postAgain = toasts.filter(
      (toast) => toast.action?.label === "Post again"
    );
    expect(postAgain).toHaveLength(1);

    await act(async () => postAgain[0].action.onClick());
    await waitFor(() => expect(sent()).toHaveLength(2));
    await userEvent.click(screen.getByText("send"));
    await waitFor(() => expect(sent()).toHaveLength(3));
    const attached = sent().map((drop: any) =>
      drop.parts.flatMap((part: any) => part.attachments ?? [])
    );
    expect(attached.map((files: any[]) => files.length)).toEqual([1, 1, 0]);
    expect(sent()[2].parts.map((p: any) => p.content)).toEqual(["my answer"]);
    expect(writeChainPollCreate).toHaveBeenCalledTimes(1);
  });

  it("lists a file once when it was attached again before the refusal", async () => {
    const refuseReply = holdPostForMissingTarget();
    render(providers(<WaveChat replyTo={reply} />));
    await userEvent.type(editor()!, "my answer");
    await attachNotes();
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await waitFor(() =>
      expect(screen.getByTestId("files")).toBeEmptyDOMElement()
    );
    await attachNotes();
    await refuseReply();
    expect(screen.getByTestId("files").textContent).toBe("notes.pdf");
    expect(toastText()).toContain("Your current draft was kept");
  });

  it("lists a file of a saved storm part once when it was attached again", async () => {
    const refuseReply = holdPostForMissingTarget();
    render(providers(<WaveChat replyTo={reply} />));
    await userEvent.type(editor()!, "part one");
    await attachNotes();
    await userEvent.click(screen.getByText("break into storm"));
    await waitFor(() => expect(savedParts()).toEqual(["part one"]));
    await userEvent.type(editor()!, "part two");
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await waitFor(() =>
      expect(screen.queryByTestId("saved-parts")).not.toBeInTheDocument()
    );
    await attachNotes();
    await refuseReply();
    expect(savedParts()).toEqual(["part one", GIF]);
    expect(screen.getByTestId("files")).toBeEmptyDOMElement();
  });

  it("says the draft was kept when only the GIF was refused", async () => {
    const refuseReply = holdPostForMissingTarget();
    render(providers(<WaveChat replyTo={reply} />));
    await userEvent.type(editor()!, "my answer");
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await settle();
    await refuseReply();
    expect(editor()).toHaveValue("my answer");
    expect(savedParts()).toEqual([]);
    expect(toastText()).toContain("Your current draft was kept");
  });

  it.each([
    ["nothing", ""],
    ["only spaces", "   "],
  ])("closes the reply after a GIF with %s typed", async (_name, text) => {
    render(providers(<WaveChat replyTo={reply} />));
    if (text) await userEvent.type(editor()!, text);
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await settle();
    expect(sent()[0].reply_to.drop_id).toBe("question-drop");
    expect(screen.queryByTestId("reply-target")).not.toBeInTheDocument();
  });

  it("closes the reply when the GIF ends a storm with nothing left to send", async () => {
    render(providers(<WaveChat replyTo={reply} />));
    await userEvent.type(editor()!, "part one");
    await userEvent.click(screen.getByText("break into storm"));
    await waitFor(() => expect(savedParts()).toEqual(["part one"]));
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await settle();
    expect(sent()[0].parts.map((p: any) => p.content)).toEqual([
      "part one",
      GIF,
    ]);
    expect(screen.queryByTestId("reply-target")).not.toBeInTheDocument();
  });

  it("keeps a reply from the notifications open after its GIF is posted", async () => {
    function NotificationReply() {
      const [activeDrop, setActiveDrop] = useState<ActiveDropState | null>(
        reply
      );
      return activeDrop ? (
        <BrainContentInput
          activeDrop={activeDrop}
          onCancelReplyQuote={() => setActiveDrop(null)}
        />
      ) : null;
    }
    render(providers(<NotificationReply />));
    await userEvent.type(editor()!, "my answer");
    await userEvent.click(screen.getByText("pick gif"));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await settle();
    expect(editor()).toHaveValue("my answer");

    await userEvent.click(screen.getByText("send"));
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1].reply_to.drop_id).toBe("question-drop");
    await waitFor(() => expect(editor()).not.toBeInTheDocument());
  });

  describe.each([
    [
      "My Votes",
      () => <MyStreamWaveMyVotes wave={mockWave} onDropClick={jest.fn()} />,
    ],
    ["the My Votes of a competition", () => <CompetitionMyVotes />],
  ])("a vote explanation on %s", (_name, page) => {
    beforeEach(() => {
      (useWaveDropsLeaderboard as jest.Mock).mockReturnValue({
        drops: [mockTarget],
        fetchNextPage: jest.fn(),
        hasNextPage: false,
        isFetching: false,
        isFetchingNextPage: false,
      });
    });

    it("stays open with its text after a GIF, then closes when it is sent", async () => {
      render(providers(page()));
      await userEvent.click(screen.getByText("Explain vote"));
      await userEvent.type(editor()!, "because the light is great");
      const explanation = (editor() as HTMLTextAreaElement).value;
      await userEvent.click(screen.getByText("pick gif"));
      await waitFor(() => expect(sent()).toHaveLength(1));
      await settle();
      expect(sent()[0].parts.map((p: any) => p.content)).toEqual([GIF]);
      expect(editor()).toHaveValue(explanation);

      await userEvent.click(screen.getByText("send"));
      await waitFor(() => expect(sent()).toHaveLength(2));
      expect(sent()[1].parts.map((p: any) => p.content)).toEqual([explanation]);
      expect(sent()[1].reply_to.drop_id).toBe("question-drop");
      await waitFor(() => expect(editor()).not.toBeInTheDocument());
    });

    it("closes after a GIF when the text was cleared", async () => {
      render(providers(page()));
      await userEvent.click(screen.getByText("Explain vote"));
      await userEvent.clear(editor()!);
      await userEvent.click(screen.getByText("pick gif"));
      await waitFor(() => expect(sent()).toHaveLength(1));
      await waitFor(() => expect(editor()).not.toBeInTheDocument());
    });
  });
});
