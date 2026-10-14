import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createFileStore, type ReceptionRecord } from "./store";

function tempPath(): string {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), "store-")), "nested", "reception.json");
}

const record = (atMs: number): ReceptionRecord => ({
  atMs, ymd: "2026-10-17", minutes: 885, slotStart: 840, action: "round", spaces: 10, line: 24,
  publishedMinutes: 45, modelMinutes: 40, staffWait: 45, tempC: 18, rainMm: 0,
});

describe("createFileStore", () => {
  it("returns null for a missing key", async () => {
    expect(await createFileStore(tempPath()).getJson("missing")).toBeNull();
  });
  it("round-trips a value, creating the file and folder on first write", async () => {
    const file = tempPath();
    const store = createFileStore(file);
    await store.setJson("reception:state", { mode: "rounds" });
    expect(await store.getJson("reception:state")).toEqual({ mode: "rounds" });
    expect(fs.existsSync(file)).toBe(true);
  });
  it("lists records in the order they were pushed", async () => {
    const store = createFileStore(tempPath());
    await store.pushRecord(record(1));
    await store.pushRecord(record(2));
    expect((await store.listRecords()).map((r) => r.atMs)).toEqual([1, 2]);
  });
  it("persists across store instances on the same file", async () => {
    const file = tempPath();
    await createFileStore(file).setJson("k", 5);
    await createFileStore(file).pushRecord(record(3));
    const again = createFileStore(file);
    expect(await again.getJson("k")).toBe(5);
    expect(await again.listRecords()).toHaveLength(1);
  });
});
