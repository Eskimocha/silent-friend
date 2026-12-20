/**
 * 大权重放 Origin Private File System，避免 WebKit Cache.put 把流式 body
 * 在 WebContent 里聚成整包（再被 transformers arrayBuffer 读一遍 → 双份峰值）。
 */
import { attachDeferredWeightReader } from "./model-ort-load.browser";

const OPFS_DIR = "silent-friend-weights";

function fileNameForUrl(url: string): string {
  // 稳定、文件系统安全的名字；同 URL 始终同文件。
  let hash = 2166136261;
  for (let i = 0; i < url.length; i += 1) {
    hash ^= url.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, "0");
  const tail = url.slice(url.lastIndexOf("/") + 1).replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
  return `${hex}_${tail || "weights.bin"}`;
}

export function opfsAvailable(): boolean {
  return typeof navigator !== "undefined" && !!navigator.storage?.getDirectory;
}

async function weightsDir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(OPFS_DIR, { create: true });
}

export async function opfsHasWeights(url: string, expectedSize?: number): Promise<boolean> {
  if (!opfsAvailable()) return false;
  try {
    const dir = await weightsDir();
    const handle = await dir.getFileHandle(fileNameForUrl(url));
    const file = await handle.getFile();
    if (expectedSize && expectedSize > 0) return file.size === expectedSize;
    return file.size > 0;
  } catch {
    return false;
  }
}

export async function opfsOpenWeightsFile(url: string): Promise<File | null> {
  if (!opfsAvailable()) return null;
  try {
    const dir = await weightsDir();
    const handle = await dir.getFileHandle(fileNameForUrl(url));
    const file = await handle.getFile();
    return file.size > 0 ? file : null;
  } catch {
    return null;
  }
}

export async function opfsPartialSize(url: string): Promise<number> {
  const file = await opfsOpenWeightsFile(url);
  return file?.size ?? 0;
}

/**
 * 按块写入 OPFS。startOffset>0 时续传（keepExistingData + seek），失败不删半截文件。
 * 调用方每次只持有一块，不在 JS 堆拼整包。
 */
export async function opfsWriteWeightsChunked(
  url: string,
  total: number,
  startOffset: number,
  writeChunks: (write: (chunk: Blob) => Promise<void>) => Promise<void>,
): Promise<void> {
  if (!opfsAvailable()) throw new Error("此环境没有 OPFS，无法低峰值写入权重");
  if (startOffset < 0 || (total > 0 && startOffset > total)) {
    throw new Error(`OPFS 续传偏移非法：${startOffset}/${total}`);
  }
  const dir = await weightsDir();
  const handle = await dir.getFileHandle(fileNameForUrl(url), { create: true });
  const writable = await handle.createWritable({ keepExistingData: startOffset > 0 });
  try {
    if (startOffset > 0) await writable.seek(startOffset);
    await writeChunks(async (chunk) => {
      await writable.write(chunk);
    });
    await writable.close();
  } catch (error) {
    try {
      await writable.abort();
    } catch {
      // 忽略：保留已写入字节供下次续传
    }
    throw error;
  }
  const file = await handle.getFile();
  if (total > 0 && file.size !== total) {
    throw new Error(`OPFS 权重大小不对：期望 ${total}，实际 ${file.size}（可续传）`);
  }
}

/** 供 transformers customCache.match：用 File 做 Response，避免 Cache API 聚包。 */
export async function opfsMatchResponse(url: string): Promise<Response | undefined> {
  const file = await opfsOpenWeightsFile(url);
  if (!file) return undefined;
  const response = new Response(file, {
    status: 200,
    headers: {
      "content-length": String(file.size),
      "content-type": "application/octet-stream",
    },
  });
  // 大权重走哨兵 arrayBuffer → ORT File/Blob 装入（见 model-ort-load.browser.ts）
  attachDeferredWeightReader(response, file);
  return response;
}

/** 主 .onnx 与 external `.onnx_data` / `.onnx_data_N` 都算大权重。 */
export function isOnnxWeightsUrl(url: string): boolean {
  return /\/onnx\/model[^/?#]*\.onnx(_data(_\d+)?)?(\?|#|$)/i.test(url);
}

export type OpfsWeightEntry = {
  name: string;
  bytes: number;
};

/** 列出 OPFS 权重目录里的文件（模型管理用）。 */
export async function opfsListWeights(): Promise<OpfsWeightEntry[]> {
  if (!opfsAvailable()) return [];
  try {
    const dir = await weightsDir();
    const rows: OpfsWeightEntry[] = [];
    const iterator = (
      dir as FileSystemDirectoryHandle & {
        entries?: () => AsyncIterableIterator<[string, FileSystemHandle]>;
      }
    ).entries?.();
    if (!iterator) return rows;
    for await (const [name, handle] of iterator) {
      if (handle.kind !== "file") continue;
      const file = await (handle as FileSystemFileHandle).getFile();
      rows.push({ name, bytes: file.size });
    }
    return rows;
  } catch {
    return [];
  }
}

/** 按 OPFS 文件名删除；找不到则忽略。 */
export async function opfsDeleteWeight(name: string): Promise<boolean> {
  if (!opfsAvailable()) return false;
  try {
    const dir = await weightsDir();
    await dir.removeEntry(name);
    return true;
  } catch {
    return false;
  }
}

/** 供模型管理：一组权重 URL 对应的稳定文件名集合。 */
export function opfsFileNamesForUrls(urls: readonly string[]): Set<string> {
  return new Set(urls.map((url) => fileNameForUrl(url)));
}

/**
 * 在候选 URL 里找第一份 OPFS 已有且非空的权重。
 * 镜像不同则文件名不同；先写下的那份必须能被后一次装入找到。
 */
export async function opfsFindCachedWeightsUrl(
  candidateUrls: readonly string[],
): Promise<string | null> {
  for (const url of candidateUrls) {
    if (await opfsHasWeights(url)) return url;
  }
  return null;
}
