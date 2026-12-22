import type { SqlQuery } from "../app-db";

/**
 * 写入限制。设备去重仍在投票服务里做，这里只加 IP / 调用方的频率和日上限。
 * 数值是默认值，改这里即可，不要绕过设备去重。
 *
 * 提交：同一 IP 每 10 分钟最多 5 次，上海自然日最多 20 次。
 * 投票：同一 IP 每 60 秒最多 30 次。
 */

export const SUBMIT_WINDOW_MS = 10 * 60 * 1000;
export const SUBMIT_WINDOW_MAX = 5;
export const SUBMIT_DAY_MAX = 20;
export const VOTE_WINDOW_MS = 60 * 1000;
export const VOTE_WINDOW_MAX = 30;

export type WriteLimitRefusal = { ok: false; status: number; error: string };
export type WriteLimitResult = { ok: true } | WriteLimitRefusal;

export type VoteWriteLimitInput = {
  request: Request;
  caseId: string;
  deviceId: string;
};

export type SubmitWriteLimitInput = {
  request: Request;
};

export type DailySubmitStore = {
  /** 把这一天的计数加一，并返回加完后的次数。 */
  increment(ip: string, day: string): Promise<number>;
};

type WindowBucket = { hits: number[] };

const submitWindows = new Map<string, WindowBucket>();
const voteWindows = new Map<string, WindowBucket>();
const memoryDaily = new Map<string, number>();
let dailyStore: DailySubmitStore = memoryDailyStore();
let nowFn = () => Date.now();

function memoryDailyStore(): DailySubmitStore {
  return {
    async increment(ip, day) {
      const key = `${day}\0${ip}`;
      const next = (memoryDaily.get(key) ?? 0) + 1;
      memoryDaily.set(key, next);
      return next;
    },
  };
}

export function shanghaiDay(now: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
}

/** 平台若改写了转发头，用第一段。没有可用地址时归到 unknown，共用一个桶。 */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const real = request.headers.get("x-real-ip")?.trim() ?? "";
  const value = (forwarded || real).slice(0, 128);
  return value.length > 0 ? value : "unknown";
}

function takeWindow(store: Map<string, WindowBucket>, key: string, now: number, windowMs: number, max: number): boolean {
  const bucket = store.get(key) ?? { hits: [] };
  bucket.hits = bucket.hits.filter((at) => now - at < windowMs);
  if (bucket.hits.length >= max) {
    store.set(key, bucket);
    return false;
  }
  bucket.hits.push(now);
  store.set(key, bucket);
  return true;
}

export function bindDailySubmitStore(store: DailySubmitStore): void {
  dailyStore = store;
}

export function setLimitClockForTests(now: (() => number) | null): void {
  nowFn = now ?? (() => Date.now());
}

export function resetWriteLimitsForTests(): void {
  submitWindows.clear();
  voteWindows.clear();
  memoryDaily.clear();
  dailyStore = memoryDailyStore();
  nowFn = () => Date.now();
}

export function createSqlDailySubmitStore(query: SqlQuery): DailySubmitStore {
  return {
    async increment(ip, day) {
      await query("delete from case_submit_daily where day < $1", [day]);
      const rows = await query<{ count: number | string }>(
        `insert into case_submit_daily (ip, day, count) values ($1, $2, 1)
         on conflict (ip, day) do update set count = case_submit_daily.count + 1
         returning count`,
        [ip, day],
      );
      const count = rows[0]?.count;
      return typeof count === "number" ? count : Number(count ?? 0);
    },
  };
}

/** 投票前的 IP 短时上限。设备去重不在这里。 */
export function voteWriteAllowed(input: VoteWriteLimitInput): WriteLimitResult {
  void input.caseId;
  void input.deviceId;
  const ip = clientIp(input.request);
  if (!takeWindow(voteWindows, ip, nowFn(), VOTE_WINDOW_MS, VOTE_WINDOW_MAX)) {
    return { ok: false, status: 429, error: "投票太频繁，请稍后再试。" };
  }
  return { ok: true };
}

/** 确认分享：同一 IP 的短时频率和上海自然日上限。 */
export async function submitWriteAllowed(input: SubmitWriteLimitInput): Promise<WriteLimitResult> {
  const ip = clientIp(input.request);
  const now = nowFn();
  if (!takeWindow(submitWindows, ip, now, SUBMIT_WINDOW_MS, SUBMIT_WINDOW_MAX)) {
    return { ok: false, status: 429, error: "提交太频繁，请稍后再试。" };
  }
  try {
    const count = await dailyStore.increment(ip, shanghaiDay(now));
    if (count > SUBMIT_DAY_MAX) {
      return { ok: false, status: 429, error: "今天提交的次数已经用完。" };
    }
  } catch {
    return { ok: false, status: 503, error: "没有提交出去。" };
  }
  return { ok: true };
}
