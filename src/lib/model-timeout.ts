/** 装入各阶段超时：卡住必须失败并带阶段名，不能无限停在准备文案。 */

export class StageTimeoutError extends Error {
  readonly stage: string;
  readonly timeoutMs: number;

  constructor(stage: string, timeoutMs: number) {
    super(`阶段超时（${Math.round(timeoutMs / 1000)}s）：${stage}`);
    this.name = "StageTimeoutError";
    this.stage = stage;
    this.timeoutMs = timeoutMs;
  }
}

export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  stage: string,
): Promise<T> {
  if (!(timeoutMs > 0)) return promise;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new StageTimeoutError(stage, timeoutMs));
    }, timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== null) clearTimeout(timer);
  }) as Promise<T>;
}

/** fetch 带 AbortSignal 超时；超时抛 StageTimeoutError。 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit | undefined,
  timeoutMs: number,
  stage: string,
): Promise<Response> {
  const controller = new AbortController();
  const outer = init?.signal;
  const onOuterAbort = () => controller.abort();
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener("abort", onOuterAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted && !outer?.aborted) {
      throw new StageTimeoutError(stage, timeoutMs);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    if (outer) outer.removeEventListener("abort", onOuterAbort);
  }
}

/** 进度 stall：超过 idleMs 无 progress 回调则失败。 */
export function createStallWatch(
  idleMs: number,
  stage: () => string,
): { touch: () => void; wrap: <T>(promise: Promise<T>) => Promise<T>; stop: () => void } {
  let last = Date.now();
  let timer: ReturnType<typeof setInterval> | null = null;
  let rejectIdle: ((error: Error) => void) | null = null;

  const touch = () => {
    last = Date.now();
  };

  const stop = () => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
    rejectIdle = null;
  };

  const wrap = <T>(promise: Promise<T>): Promise<T> => {
    touch();
    return new Promise<T>((resolve, reject) => {
      rejectIdle = reject;
      timer = setInterval(() => {
        if (Date.now() - last >= idleMs) {
          stop();
          reject(new StageTimeoutError(`${stage()}（进度停滞）`, idleMs));
        }
      }, Math.min(2000, Math.max(500, Math.floor(idleMs / 4))));
      promise.then(
        (value) => {
          stop();
          resolve(value);
        },
        (error) => {
          stop();
          reject(error);
        },
      );
    });
  };

  return { touch, wrap, stop };
}

/** 默认时限（毫秒）。真机下载大包可较长；create/探测必须有上限。 */
export const LOAD_TIMEOUTS = {
  moduleImportMs: 60_000,
  devicePickMs: 8_000,
  ortPatchMs: 45_000,
  ortRuntimeMs: 25_000,
  fileSizeMs: 30_000,
  chunkMs: 90_000,
  downloadIdleMs: 120_000,
  downloadTotalMs: 15 * 60_000,
  pipelineCreateMs: 180_000,
  inferenceMs: 120_000,
} as const;
