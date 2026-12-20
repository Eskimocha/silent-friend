import { allCurrentWeightUrls, siblingWeightUrls } from "./model-cache-lookup";
import { planChunks, receivedBytes, WEIGHT_CHUNK_SIZE } from "./model-download";
import {
  opfsAvailable,
  opfsFindCachedWeightsUrl,
  opfsHasWeights,
  opfsPartialSize,
  opfsWriteWeightsChunked,
} from "./model-opfs.browser";
import {
  LOAD_TIMEOUTS,
  createStallWatch,
  fetchWithTimeout,
  withTimeout,
} from "./model-timeout";

/**
 * 权重分块写入 OPFS（不是 Cache API），支持断点续传与有限预取。
 * WebKit 对 Cache.put(流) 会在 WebContent 里聚成整包 → 双份峰值 / jetsam。
 */

const MAX_CHUNK_RETRIES = 5;
/** 同时在飞的分块数（有序写入）；2×16MB 峰值可控，显著缩短国内 CDN 等待。 */
const PREFETCH_CHUNKS = 2;

/**
 * 读文件总大小。ModelScope 网关常不给 Content-Length，需 Range: 0-0 解析 Content-Range。
 */
export async function readFileSize(url: string): Promise<number> {
  const stage = `探测权重大小 ${url.slice(-40)}`;
  // 1) 优先 Range 探针（ModelScope → 国内 CDN 会回 Content-Range: bytes 0-0/TOTAL）
  try {
    const ranged = await fetchWithTimeout(
      url,
      { headers: { Range: "bytes=0-0" }, redirect: "follow" },
      LOAD_TIMEOUTS.fileSizeMs,
      stage,
    );
    const contentRange = ranged.headers.get("content-range");
    if (contentRange) {
      const match = /\/(\d+)\s*$/.exec(contentRange);
      if (match) {
        const total = Number(match[1]);
        if (total > 0) {
          try {
            await ranged.body?.cancel();
          } catch {
            // 忽略
          }
          return total;
        }
      }
    }
    const linked = Number(ranged.headers.get("x-linked-size") ?? 0);
    if (ranged.ok || ranged.status === 206) {
      try {
        await ranged.body?.cancel();
      } catch {
        // 忽略
      }
      if (linked > 0) return linked;
      const len = Number(ranged.headers.get("content-length") ?? 0);
      // 单字节 Range 时 content-length 常为 1，不能当总量
      if (len > 1) return len;
    } else {
      try {
        await ranged.body?.cancel();
      } catch {
        // 忽略
      }
    }
  } catch (error) {
    // 超时直接抛；其它再试普通探测
    if (error instanceof Error && error.name === "StageTimeoutError") throw error;
  }

  const probe = await fetchWithTimeout(
    url,
    { redirect: "follow" },
    LOAD_TIMEOUTS.fileSizeMs,
    stage,
  );
  const total = Number(
    probe.headers.get("x-linked-size") ?? probe.headers.get("content-length") ?? 0,
  );
  try {
    await probe.body?.cancel();
  } catch {
    // 忽略
  }
  if (!probe.ok || !(total > 0)) throw new Error("模型站没有给出文件大小");
  return total;
}

async function fetchChunk(url: string, start: number, end: number): Promise<Blob> {
  let lastError: unknown = null;
  const stage = `分块下载 ${start}-${end} ${url.slice(-32)}`;
  for (let attempt = 0; attempt < MAX_CHUNK_RETRIES; attempt += 1) {
    try {
      const response = await fetchWithTimeout(
        url,
        {
          headers: { Range: `bytes=${start}-${end}` },
          redirect: "follow",
        },
        LOAD_TIMEOUTS.chunkMs,
        stage,
      );
      if (!response.ok && response.status !== 206) {
        throw new Error(`分块下载失败：${response.status}`);
      }
      const blob = await withTimeout(response.blob(), LOAD_TIMEOUTS.chunkMs, `${stage} 读 body`);
      if (blob.size !== end - start + 1) throw new Error("分块大小不对");
      return blob;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("分块下载失败");
}

/** filename → 最近成功写入 OPFS 的完整 URL（customCache URL 略有差异时回退）。 */
const lastCachedByFile = new Map<string, string>();

function fileTail(url: string): string {
  const clean = url.split("?")[0]?.split("#")[0] ?? url;
  return clean.slice(clean.lastIndexOf("/") + 1);
}

export function getCachedWeightsUrlHint(requestUrl: string): string | undefined {
  return lastCachedByFile.get(fileTail(requestUrl));
}

/** 当前 URL 或任一镜像已在 OPFS 里的完整权重地址。 */
export async function findCachedWeightsUrl(requestUrl: string): Promise<string | null> {
  const hit = await opfsFindCachedWeightsUrl(siblingWeightUrls(requestUrl));
  if (hit) lastCachedByFile.set(fileTail(requestUrl), hit);
  return hit;
}

/** 当前模型是否已有任意镜像的权重缓存。 */
export async function browserWeightsAlreadyCached(): Promise<boolean> {
  if (!opfsAvailable()) return false;
  const first = allCurrentWeightUrls()[0];
  if (!first) return false;
  return (await findCachedWeightsUrl(first)) !== null;
}

/** @deprecated 用 getCachedWeightsUrlHint */
export function getLastCachedWeightsUrl(): string | null {
  const first = lastCachedByFile.values().next();
  return first.done ? null : first.value;
}

async function ensureOneWeightsFile(
  url: string,
  onFileProgress: (ratio: number) => void,
): Promise<void> {
  const cachedUrl = await findCachedWeightsUrl(url);
  if (cachedUrl) {
    lastCachedByFile.set(fileTail(url), cachedUrl);
    onFileProgress(1);
    return;
  }

  const total = await readFileSize(url);
  if (await opfsHasWeights(url, total)) {
    lastCachedByFile.set(fileTail(url), url);
    onFileProgress(1);
    return;
  }

  const chunks = planChunks(total, WEIGHT_CHUNK_SIZE);
  if (chunks.length === 0) throw new Error("模型站没有给出文件大小");

  let partial = await opfsPartialSize(url);
  if (partial > total) partial = 0;
  const aligned = Math.floor(partial / WEIGHT_CHUNK_SIZE) * WEIGHT_CHUNK_SIZE;
  let done = 0;
  while (done < chunks.length && chunks[done].end < aligned) done += 1;
  const startOffset = aligned;

  onFileProgress(receivedBytes(chunks, done) / total);
  if (done > 0) {
    console.info("opfs resume", { url: url.slice(-48), startOffset, done, chunks: chunks.length });
  }

  const inflight = new Map<number, Promise<Blob>>();
  const ensurePrefetch = (index: number) => {
    if (index < done || index >= chunks.length || inflight.has(index)) return;
    const range = chunks[index];
    inflight.set(index, fetchChunk(url, range.start, range.end));
  };

  await opfsWriteWeightsChunked(url, total, startOffset, async (write) => {
    while (done < chunks.length) {
      for (let ahead = 0; ahead < PREFETCH_CHUNKS; ahead += 1) {
        ensurePrefetch(done + ahead);
      }
      const blob = await inflight.get(done)!;
      inflight.delete(done);
      await write(blob);
      done += 1;
      onFileProgress(Math.min(0.99, receivedBytes(chunks, done) / total));
    }
  });
  lastCachedByFile.set(fileTail(url), url);
  onFileProgress(1);
}

/**
 * 预写入一组权重（主 .onnx + external data）。按总字节合并进度。
 * 失败时抛错；半截文件保留以便续传。调用方换镜像，绝不让 transformers 整包再拉。
 */
export async function ensureWeightsCached(
  urls: string | readonly string[],
  onProgress: (pct: number) => void,
): Promise<void> {
  if (!opfsAvailable()) {
    throw new Error("无 OPFS：真机装入需要 OPFS 以免 Cache 双份权重抬高峰值");
  }
  const list = typeof urls === "string" ? [urls] : [...urls];
  if (list.length === 0) throw new Error("没有权重 URL");

  const stall = createStallWatch(LOAD_TIMEOUTS.downloadIdleMs, () => "OPFS/分块下载");
  const run = async () => {
    // 先探测各文件大小，用于合并进度；已在 OPFS 的记为完成。
    const sizes: number[] = [];
    for (const url of list) {
      stall.touch();
      onProgress(0);
      const cachedUrl = await findCachedWeightsUrl(url);
      if (cachedUrl) {
        const partial = await opfsPartialSize(cachedUrl);
        sizes.push(partial > 0 ? partial : 1);
        lastCachedByFile.set(fileTail(url), cachedUrl);
      } else {
        sizes.push(await readFileSize(url));
      }
      stall.touch();
    }
    const grandTotal = sizes.reduce((a, b) => a + b, 0) || 1;
    let completedBytes = 0;

    const report = () => {
      stall.touch();
      onProgress(Math.min(100, Math.round((completedBytes / grandTotal) * 100)));
    };
    report();

    for (let i = 0; i < list.length; i += 1) {
      const url = list[i];
      const fileSize = sizes[i];
      await ensureOneWeightsFile(url, (ratio) => {
        const within = fileSize * Math.min(1, Math.max(0, ratio));
        completedBytes = sizes.slice(0, i).reduce((a, b) => a + b, 0) + within;
        report();
      });
      completedBytes = sizes.slice(0, i + 1).reduce((a, b) => a + b, 0);
      report();
      console.info("weights cached in OPFS", url.slice(-48), fileSize);
    }
    onProgress(100);
  };

  try {
    await withTimeout(stall.wrap(run()), LOAD_TIMEOUTS.downloadTotalMs, "下载本机小模型总时长");
  } finally {
    stall.stop();
  }
}
