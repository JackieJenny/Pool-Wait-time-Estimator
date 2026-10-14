// Where reception's live state and records are kept. On Vercel this is Upstash
// Redis; anywhere without its environment variables (a laptop demo) it is a
// JSON file under .data/, which is git-ignored.

import fs from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";

export interface ReceptionRecord {
  atMs: number;
  ymd: string;
  /** Auckland minutes since midnight. */
  minutes: number;
  /** Start of the timeline slot the record falls in; the model's hour feature uses it. */
  slotStart: number;
  action: "round" | "confirm" | "clear" | "start" | "end";
  spaces: number | null;
  line: number | null;
  publishedMinutes: number | null;
  modelMinutes: number | null;
  staffWait: number;
  tempC: number;
  rainMm: number;
  /** Entered while the pool was closed (staff trying the dashboard); never used for training. */
  outsideHours?: boolean;
}

export interface Store {
  getJson<T>(key: string): Promise<T | null>;
  setJson(key: string, value: unknown): Promise<void>;
  pushRecord(record: ReceptionRecord): Promise<void>;
  listRecords(): Promise<ReceptionRecord[]>;
}

interface FileData {
  kv: Record<string, unknown>;
  records: ReceptionRecord[];
}

export function createFileStore(file: string): Store {
  const read = (): FileData =>
    fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf-8")) as FileData) : { kv: {}, records: [] };
  const write = (data: FileData) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 1));
  };
  return {
    async getJson<T>(key: string) {
      return (read().kv[key] as T | undefined) ?? null;
    },
    async setJson(key, value) {
      const data = read();
      data.kv[key] = value;
      write(data);
    },
    async pushRecord(record) {
      const data = read();
      data.records.push(record);
      write(data);
    },
    async listRecords() {
      return read().records;
    },
  };
}

const RECORDS_KEY = "reception:records";

export function createRedisStore(url: string, token: string): Store {
  const redis = new Redis({ url, token });
  return {
    async getJson<T>(key: string) {
      return (await redis.get<T>(key)) ?? null;
    },
    async setJson(key, value) {
      await redis.set(key, value);
    },
    async pushRecord(record) {
      await redis.rpush(RECORDS_KEY, record);
    },
    async listRecords() {
      return redis.lrange<ReceptionRecord>(RECORDS_KEY, 0, -1);
    },
  };
}

let store: Store | null = null;

export function getStore(): Store {
  if (store) return store;
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  store = url && token ? createRedisStore(url, token) : createFileStore(path.join(process.cwd(), ".data", "reception.json"));
  return store;
}
