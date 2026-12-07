/** 权重的分块下载计划。纯计算，不碰网络，方便单测。 */

export type ChunkRange = { start: number; end: number };

export const WEIGHT_CHUNK_SIZE = 16 * 1024 * 1024;

export function planChunks(total: number, chunkSize = WEIGHT_CHUNK_SIZE): ChunkRange[] {
  if (!Number.isFinite(total) || total <= 0 || chunkSize <= 0) return [];
  const chunks: ChunkRange[] = [];
  for (let start = 0; start < total; start += chunkSize) {
    chunks.push({ start, end: Math.min(total, start + chunkSize) - 1 });
  }
  return chunks;
}

/** 已完成前 doneCount 块时，一共拿到了多少字节。 */
export function receivedBytes(chunks: ChunkRange[], doneCount: number): number {
  let total = 0;
  const done = Math.min(Math.max(doneCount, 0), chunks.length);
  for (let index = 0; index < done; index += 1) {
    total += chunks[index].end - chunks[index].start + 1;
  }
  return total;
}
