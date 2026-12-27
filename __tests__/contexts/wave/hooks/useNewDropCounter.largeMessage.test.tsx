import { act, renderHook } from "@testing-library/react";
import React from "react";
import useNewDropCounter from "@/contexts/wave/hooks/useNewDropCounter";
import { createWaveUnreadStore } from "@/contexts/wave/hooks/waveUnreadStore";
import { AuthContext } from "@/components/auth/Auth";
import { WsMessageType } from "@/helpers/Types";
import { fetchDropByIdBatched } from "@/services/api/drop-api";
import { useWebSocketMessage } from "@/services/websocket/useWebSocketMessage";

// Real: useNewDropCounter, its retries and its unread store. Stubbed: the
// socket subscription and the request that loads a drop.
jest.mock("@/services/api/drop-api", () => ({
  fetchDropByIdBatched: jest.fn(),
}));
jest.mock("@/services/websocket/useWebSocketMessage", () => ({
  useWebSocketMessage: jest.fn(),
}));

const loadDrop = fetchDropByIdBatched as jest.Mock;
const ATTEMPTS = 5;
const wave = { id: "wave2", metrics: { latest_drop_timestamp: 20 } };

type Frame = Record<string, unknown>;
const receive = (type: WsMessageType, data: Frame, serverReceivedAt?: number) =>
  act(() => {
    const [, callback] = (useWebSocketMessage as jest.Mock).mock.calls.findLast(
      ([messageType]) => messageType === type
    );
    callback(data, { receivedAt: Date.now(), serverReceivedAt });
  });

/** A frame that names the large drop but leaves its details out. */
const receiveLargeDrop = (serverReceivedAt: number, data: Frame = {}) =>
  receive(
    WsMessageType.DROP_UPDATE_REF,
    {
      drop_id: "large-drop",
      wave_id: "wave2",
      author_id: "other-id",
      serial_no: 23,
      update_type: WsMessageType.DROP_UPDATE,
      ...data,
    },
    serverReceivedAt
  );
const fullDrop = (data: Frame = {}) => ({
  id: "large-drop",
  wave: { id: "wave2" },
  author: { handle: "other" },
  serial_no: 23,
  created_at: 2345,
  ...data,
});

const setup = ({
  activeWaveId: initialWaveId = null,
  testWave = wave,
  otherWaves = [],
}: {
  readonly activeWaveId?: string | null;
  readonly testWave?: Frame;
  readonly otherWaves?: readonly Frame[];
} = {}) => {
  const store = createWaveUnreadStore();
  const refetchWaves = jest.fn();
  const waves = [testWave, ...otherWaves] as unknown as Parameters<
    typeof useNewDropCounter
  >[1];
  let profileId = "me-id";
  let activeWaveId = initialWaveId;
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <AuthContext.Provider
      value={
        {
          connectedProfile: { id: profileId, handle: "me" },
        } as React.ContextType<typeof AuthContext>
      }
    >
      {children}
    </AuthContext.Provider>
  );
  const { rerender, result } = renderHook(
    () => useNewDropCounter(activeWaveId, waves, refetchWaves, { store }),
    { wrapper }
  );
  return {
    unread: () => store.getNewDropsCounts()["wave2"],
    switchProfile: () => {
      profileId = "new-profile";
      rerender();
    },
    openWave: (waveId: string | null) => {
      activeWaveId = waveId;
      rerender();
    },
    resetAll: () => act(() => result.current.resetAllWavesNewDropsCount()),
  };
};

const finishRetries = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(60_000);
  });

describe("a new large message whose details cannot be loaded", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    (useWebSocketMessage as jest.Mock).mockClear();
    loadDrop.mockReset();
    loadDrop.mockRejectedValue(new Error("offline"));
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("is counted after the last attempt", async () => {
    const { unread } = setup();
    receiveLargeDrop(2344);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000);
    });
    expect(unread()).toBeUndefined();
    await finishRetries();
    expect(loadDrop).toHaveBeenCalledTimes(ATTEMPTS);
    expect(unread()).toEqual({
      count: 1,
      latestDropTimestamp: 2344,
      firstUnreadSerialNo: 23,
    });
  });

  it("is counted once when the last attempt loads it", async () => {
    const { unread } = setup();
    for (let attempt = 1; attempt < ATTEMPTS; attempt += 1) {
      loadDrop.mockRejectedValueOnce(new Error("offline"));
    }
    loadDrop.mockResolvedValue(fullDrop());
    receiveLargeDrop(2344);
    await finishRetries();
    expect(loadDrop).toHaveBeenCalledTimes(ATTEMPTS);
    expect(unread()).toMatchObject({ count: 1, latestDropTimestamp: 2345 });
  });

  it("is not counted again when a later boost loads it, or fails too", async () => {
    const { unread } = setup();
    receiveLargeDrop(2344);
    await finishRetries();
    receiveLargeDrop(2500);
    await finishRetries();
    expect(unread()?.count).toBe(1);

    loadDrop.mockResolvedValue(fullDrop());
    receiveLargeDrop(2600);
    await finishRetries();
    expect(unread()?.count).toBe(1);
  });

  it("is not counted again when the same frame is delivered twice", async () => {
    const { unread } = setup();
    receiveLargeDrop(2344);
    await finishRetries();
    loadDrop.mockResolvedValue(fullDrop());
    receiveLargeDrop(2344);
    await finishRetries();
    expect(unread()?.count).toBe(1);
  });

  it.each([
    ["before", true],
    ["after", false],
  ])(
    "is not counted again when a full frame without a server time comes %s the last attempt",
    async (_name, comesFirst) => {
      const { unread } = setup();
      receiveLargeDrop(2344);
      if (!comesFirst) await finishRetries();
      receive(WsMessageType.DROP_UPDATE, fullDrop());
      await finishRetries();
      expect(unread()?.count).toBe(1);
    }
  );

  it.each([
    ["loads", true],
    ["fails too", false],
  ])(
    "is counted once when a boost arrives between attempts and %s",
    async (_name, loads) => {
      const { unread } = setup();
      receiveLargeDrop(2344);
      receiveLargeDrop(2500);
      // The boost starts its own attempts when those of the first frame end.
      await act(async () => {
        await jest.advanceTimersByTimeAsync(5_499);
      });
      if (loads) {
        loadDrop.mockRejectedValueOnce(new Error("offline"));
        loadDrop.mockResolvedValue(fullDrop());
      }
      await finishRetries();
      expect(loadDrop.mock.calls.length).toBeGreaterThan(ATTEMPTS);
      expect(unread()).toMatchObject({ count: 1, firstUnreadSerialNo: 23 });
    }
  );

  it("is counted next to a drop that was posted just after it", async () => {
    const { unread } = setup();
    receive(
      WsMessageType.DROP_UPDATE,
      fullDrop({ id: "next-drop", serial_no: 24, created_at: 2350 }),
      2349
    );
    receiveLargeDrop(2344);
    await finishRetries();
    expect(unread()).toEqual({
      count: 2,
      latestDropTimestamp: 2350,
      firstUnreadSerialNo: 23,
    });
  });

  it("stays uncounted when it is an older drop that was boosted", async () => {
    const { unread } = setup();
    receive(
      WsMessageType.DROP_UPDATE,
      fullDrop({ id: "newer-drop", serial_no: 30, created_at: 2400 }),
      2399
    );
    receiveLargeDrop(2500);
    await finishRetries();
    expect(unread()).toEqual({
      count: 1,
      latestDropTimestamp: 2400,
      firstUnreadSerialNo: 30,
    });
  });

  it("stays uncounted when a newer drop came in another wave", async () => {
    const { unread } = setup({ otherWaves: [{ ...wave, id: "wave3" }] });
    receive(
      WsMessageType.DROP_UPDATE,
      fullDrop({
        id: "newer-drop",
        wave: { id: "wave3" },
        serial_no: 30,
        created_at: 2400,
      }),
      2399
    );
    receiveLargeDrop(2500);
    await finishRetries();
    expect(unread()).toBeUndefined();
  });

  it.each([
    ["it", { testWave: { ...wave, firstUnreadDropSerialNo: 23 } }],
    [
      "a newer drop in its wave",
      { testWave: { ...wave, firstUnreadDropSerialNo: 25 } },
    ],
    [
      "a newer drop in another wave",
      { otherWaves: [{ ...wave, id: "wave3", firstUnreadDropSerialNo: 25 }] },
    ],
    [
      "a newer drop in a followed subwave",
      { testWave: { ...wave, firstUnreadFollowedSubwaveDropSerialNo: 25 } },
    ],
  ])(
    "stays uncounted when the list was loaded with %s",
    async (_name, options) => {
      const { unread } = setup(options);
      receiveLargeDrop(2500);
      await finishRetries();
      expect(loadDrop).toHaveBeenCalledTimes(ATTEMPTS);
      expect(unread()).toBeUndefined();
    }
  );

  it("is counted when the list was loaded with older unread drops only", async () => {
    const { unread } = setup({
      testWave: { ...wave, firstUnreadDropSerialNo: 22 },
    });
    receiveLargeDrop(2344);
    await finishRetries();
    expect(unread()).toMatchObject({ count: 1, firstUnreadSerialNo: 23 });
  });

  describe.each([
    ["fails", false],
    ["loads it", true],
  ])("when the last attempt %s", (_name, loads) => {
    beforeEach(() => {
      if (!loads) return;
      for (let attempt = 1; attempt < ATTEMPTS; attempt += 1) {
        loadDrop.mockRejectedValueOnce(new Error("offline"));
      }
      loadDrop.mockResolvedValue(fullDrop({ created_at: 2344 }));
    });

    it("stays uncounted after its wave was opened and left", async () => {
      const { unread, openWave } = setup();
      receiveLargeDrop(2344);
      openWave("wave2");
      openWave(null);
      await finishRetries();
      expect(loadDrop).toHaveBeenCalledTimes(ATTEMPTS);
      expect(unread()).toMatchObject({ count: 0, latestDropTimestamp: 2344 });
    });

    it("stays uncounted after all counts were reset", async () => {
      const { unread, resetAll } = setup();
      receiveLargeDrop(2344);
      resetAll();
      await finishRetries();
      expect(loadDrop).toHaveBeenCalledTimes(ATTEMPTS);
      expect(unread()).toMatchObject({ count: 0, latestDropTimestamp: 2344 });
    });

    it("is counted after another wave was opened and left", async () => {
      const { unread, openWave } = setup({
        otherWaves: [{ ...wave, id: "wave3" }],
      });
      receiveLargeDrop(2344);
      openWave("wave3");
      openWave(null);
      await finishRetries();
      expect(unread()?.count).toBe(1);
    });
  });

  it("stays uncounted when it was counted before it grew too large", async () => {
    const { unread } = setup();
    receive(WsMessageType.DROP_UPDATE, fullDrop(), 2344);
    expect(unread()?.count).toBe(1);
    receiveLargeDrop(2500);
    await finishRetries();
    expect(unread()?.count).toBe(1);
  });

  it("stays uncounted after switching profiles", async () => {
    const { unread, switchProfile } = setup();
    receiveLargeDrop(2344);
    switchProfile();
    await finishRetries();
    expect(unread()).toBeUndefined();
  });

  it("stays uncounted where collapsed replies may hide it", async () => {
    const { unread } = setup({ testWave: { ...wave, repliesCollapsed: true } });
    receiveLargeDrop(2344);
    await finishRetries();
    expect(unread()).toBeUndefined();
  });

  it.each([
    ["the viewer's own", {}, { author_id: "me-id" }],
    ["in the open wave", { activeWaveId: "wave2" }, {}],
    ["in a muted wave", { testWave: { ...wave, muted: true } }, {}],
  ])("adds no unread message when it is %s", async (_name, options, data) => {
    const { unread } = setup(options);
    receiveLargeDrop(2344, data);
    await finishRetries();
    expect(unread()).toMatchObject({ count: 0, latestDropTimestamp: 2344 });
  });
});
