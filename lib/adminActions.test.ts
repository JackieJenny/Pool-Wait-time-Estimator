import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runAction, type ActionDeps } from "./adminActions";
import { STATE_KEY } from "./live";
import type { ReceptionState } from "./reception";
import { createFileStore } from "./store";
import { buildDayTimeline } from "./timeline";

const today = buildDayTimeline("2026-10-17", { model: null, forecast: {} });
// Saturday 17 October 2026 in Auckland (NZDT, UTC+13).
const at = (h: number, m: number) => Date.UTC(2026, 9, 17, h - 13, m);

function deps(overrides: Partial<ActionDeps> = {}): ActionDeps {
  const store = createFileStore(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "admin-")), "r.json"));
  return { store, nowMs: at(14, 45), authed: true, today, forecast: {}, ...overrides };
}

describe("runAction", () => {
  it("refuses without a staff login and records nothing", async () => {
    const d = deps({ authed: false });
    expect(await runAction(d, { kind: "start" })).toEqual({ ok: false, error: "Please log in again." });
    expect(await d.store.listRecords()).toEqual([]);
  });
  it("works outside opening hours, so staff can try it any time", async () => {
    const d = deps({ nowMs: at(19, 10) });
    expect((await runAction(d, { kind: "start" })).ok).toBe(true);
    expect((await runAction(d, { kind: "round", spaces: "10", line: "24" })).ok).toBe(true);
    const records = await d.store.listRecords();
    expect(records[1]).toMatchObject({
      slotStart: 1140, publishedMinutes: 45, modelMinutes: null, staffWait: 0, outsideHours: true,
    });
  });
  it("clears until the end of the hour outside opening hours", async () => {
    const result = await runAction(deps({ nowMs: at(19, 10) }), { kind: "clear" });
    expect(result.ok && result.state.clearedUntilMs).toBe(at(20, 0));
  });
  it("saves a round and records what was published", async () => {
    const d = deps();
    expect(await runAction(d, { kind: "start" })).toMatchObject({ ok: true, action: "start" });
    const result = await runAction(d, { kind: "round", spaces: "10", line: "24" });
    expect(result.ok).toBe(true);
    const records = await d.store.listRecords();
    expect(records).toHaveLength(2);
    expect(records[1]).toMatchObject({
      action: "round", spaces: 10, line: 24, publishedMinutes: 45, ymd: "2026-10-17", minutes: 885, slotStart: 840,
      modelMinutes: null, staffWait: 45,
    });
    expect(typeof records[1].tempC).toBe("number");
  });
  it("rejects a bad number and changes nothing", async () => {
    const d = deps();
    await runAction(d, { kind: "start" });
    const before = await d.store.getJson<ReceptionState>(STATE_KEY);
    expect(await runAction(d, { kind: "round", spaces: "7", line: "24" })).toEqual({
      ok: false, error: "That isn't available right now.",
    });
    expect(await d.store.getJson(STATE_KEY)).toEqual(before);
    expect(await d.store.listRecords()).toHaveLength(1);
  });
  it("clears the wait until the end of the current hour", async () => {
    const d = deps();
    const result = await runAction(d, { kind: "clear" });
    expect(result.ok && result.state.clearedUntilMs).toBe(at(15, 0));
  });
});

describe("runAction when the store fails", () => {
  it("returns a message instead of crashing", async () => {
    const store = {
      getJson: async () => null,
      setJson: async () => { throw new Error("EROFS"); },
      pushRecord: async () => {},
      listRecords: async () => [],
    };
    expect(await runAction(deps({ store }), { kind: "start" })).toEqual({
      ok: false, error: "Couldn't save. Please try again.",
    });
  });
});
