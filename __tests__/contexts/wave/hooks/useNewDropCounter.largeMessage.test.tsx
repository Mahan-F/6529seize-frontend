import { renderHook, act, waitFor } from "@testing-library/react";
import React from "react";
import useNewDropCounter from "@/contexts/wave/hooks/useNewDropCounter";
import { createWaveUnreadStore } from "@/contexts/wave/hooks/waveUnreadStore";
import { AuthContext } from "@/components/auth/Auth";
import { mockRandomUnit } from "../../../helpers/mockRandomUnit";
import {
  WS_DROP_UPDATE_REASON_POLL_RESPONSE,
  WsMessageType,
} from "@/helpers/Types";

jest.mock("@/services/api/drop-api", () => ({
  fetchDropByIdBatched: jest.fn(),
}));
const { fetchDropByIdBatched } = require("@/services/api/drop-api");

jest.mock("@/services/websocket/useWebSocketMessage", () => ({
  useWebSocketMessage: jest.fn(),
}));

const {
  useWebSocketMessage,
} = require("@/services/websocket/useWebSocketMessage");

// Unknown-wave list refreshes wait a uniform 2-20 s.
const MAX_REFRESH_DELAY_MS = 20_000;

const waves = [
  { id: "wave1", metrics: { latest_drop_timestamp: 10 } },
  { id: "wave2", metrics: { latest_drop_timestamp: 20 } },
] as any;

/** The hook with a store of its own; returns the store with the result. */
function useTestNewDropCounter(
  activeWaveId: string | null,
  testWaves: Parameters<typeof useNewDropCounter>[1],
  refetchWaves: () => void,
  options: Omit<Parameters<typeof useNewDropCounter>[3], "store"> = {}
) {
  const [unreadStore] = React.useState(createWaveUnreadStore);
  return {
    ...useNewDropCounter(activeWaveId, testWaves, refetchWaves, {
      ...options,
      store: unreadStore,
    }),
    unreadStore,
  };
}

let wsCallback: any;
const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AuthContext.Provider
    value={{ connectedProfile: { id: "me-id", handle: "me" } } as any}
  >
    {children}
  </AuthContext.Provider>
);

const emitDropUpdate = ({
  authorHandle = "other",
  createdAt = 30,
  serverReceivedAt,
  reason,
  serialNo,
  waveId = "wave2",
  isReply = false,
}: {
  readonly authorHandle?: string;
  readonly createdAt?: number;
  readonly serverReceivedAt?: number;
  readonly reason?: string;
  readonly serialNo?: number;
  readonly waveId?: string;
  readonly isReply?: boolean;
} = {}) => {
  const message: Record<string, unknown> = {
    wave: { id: waveId },
    author: { handle: authorHandle },
    created_at: createdAt,
    ...(isReply ? { reply_to: { drop_id: "announcement" } } : {}),
  };

  if (reason !== undefined) {
    message.reason = reason;
  }
  if (serialNo !== undefined) {
    message.serial_no = serialNo;
  }

  act(() => {
    wsCallback(message, { receivedAt: Date.now(), serverReceivedAt });
  });
};

const emitDropUpdateRef = (
  message: Record<string, unknown>,
  serverReceivedAt?: number
) => {
  const compactCallback = (useWebSocketMessage as jest.Mock).mock.calls.find(
    ([messageType]) => messageType === WsMessageType.DROP_UPDATE_REF
  )?.[1];

  if (!compactCallback) {
    throw new Error("No compact drop-update callback registered");
  }

  act(() => {
    const data = { author_id: "other-id", ...message };
    if (serverReceivedAt === undefined) {
      compactCallback(data);
    } else {
      compactCallback(data, { receivedAt: Date.now(), serverReceivedAt });
    }
  });
};

describe("useNewDropCounter", () => {
  it("counts a new large message when its details cannot be loaded", async () => {
    jest.useFakeTimers();
    fetchDropByIdBatched.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(
      () => useTestNewDropCounter(null, waves, jest.fn()),
      { wrapper }
    );
    emitDropUpdateRef(
      {
        drop_id: "large-drop",
        wave_id: "wave2",
        serial_no: 23,
        update_type: WsMessageType.DROP_UPDATE,
      },
      2344
    );
    for (let step = 0; step < 30; step += 1) {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000);
      });
    }
    jest.useRealTimers();
    expect(result.current.unreadStore.getNewDropsCounts()["wave2"]?.count).toBe(
      1
    );
  });
});
