import { describe, expect, it } from "vitest";
import { liveForRequest, readLiveOverride } from "./live";
import { INITIAL_STATE, type ReceptionState } from "./reception";
import type { Store } from "./store";

const NOW = Date.UTC(2026, 9, 17, 1, 50); // 2:50pm in Auckland
const roundsState: ReceptionState = {
  ...INITIAL_STATE,
  mode: "rounds",
  rounds: [{ atMs: NOW - 5 * 60_000, spaces: 10, line: 24 }],
};

function fakeStore(getJson: () => Promise<unknown>): Store {
  return {
    getJson: getJson as Store["getJson"],
    setJson: async () => {},
    pushRecord: async () => {},
    listRecords: async () => [],
  };
}

describe("readLiveOverride", () => {
  it("reads reception's current wait", async () => {
    const live = await readLiveOverride(fakeStore(async () => roundsState), NOW);
    expect(live).toMatchObject({ minutes: 40, updatedMs: NOW - 5 * 60_000 });
  });
  it("is null when nothing has been entered", async () => {
    expect(await readLiveOverride(fakeStore(async () => null), NOW)).toBeNull();
  });
  it("is null, not an error, when the store fails", async () => {
    expect(await readLiveOverride(fakeStore(async () => { throw new Error("down"); }), NOW)).toBeNull();
  });
  it("gives up on a store that never answers", async () => {
    const started = Date.now();
    expect(await readLiveOverride(fakeStore(() => new Promise(() => {})), NOW, 50)).toBeNull();
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("liveForRequest", () => {
  const live = { minutes: 40, underFifteen: false, updatedMs: 1, untilMs: 2 };
  it("never shows reception's wait in the demo view", () => {
    expect(liveForRequest(live, { demoMinutes: 780, demoYmd: null })).toBeNull();
    expect(liveForRequest(live, { demoMinutes: null, demoYmd: "2026-10-17" })).toBeNull();
  });
  it("passes it through otherwise", () => {
    expect(liveForRequest(live, { demoMinutes: null, demoYmd: null })).toBe(live);
  });
});
