/** 把空 Error / {} / DOMException 收成可读 detail，避免日志与 UI 只剩 `{}`。 */

const DEFAULT_MAX = 400;

function clip(text: string, maxLen: number): string {
  return text.length <= maxLen ? text : text.slice(0, maxLen);
}

/**
 * ORT 会话错误：务必保留完整 ERROR_CODE / ERROR_MESSAGE，不要在「Failed to load model becau」处截断。
 */
export function formatUnknownError(error: unknown, maxLen: number = DEFAULT_MAX): string {
  let raw: string;
  if (error instanceof Error) {
    const parts = [`${error.name}: ${error.message || "(empty message)"}`];
    const anyErr = error as Error & { code?: string | number; cause?: unknown };
    if (anyErr.code !== undefined) parts.push(`code=${String(anyErr.code)}`);
    if (anyErr.cause !== undefined) parts.push(`cause=${formatUnknownError(anyErr.cause, maxLen)}`);
    raw = parts.join(" ");
  } else if (typeof error === "string") {
    raw = error;
  } else if (error && typeof error === "object") {
    try {
      const json = JSON.stringify(error);
      if (json && json !== "{}") {
        raw = json;
      } else {
        const record = error as Record<string, unknown>;
        const name = typeof record.name === "string" ? record.name : "";
        const message = typeof record.message === "string" ? record.message : "";
        raw = name || message ? `${name || "Error"}: ${message || "(empty)"}` : "unknown error (empty object)";
      }
    } catch {
      const record = error as Record<string, unknown>;
      const name = typeof record.name === "string" ? record.name : "";
      const message = typeof record.message === "string" ? record.message : "";
      raw = name || message ? `${name || "Error"}: ${message || "(empty)"}` : "unknown error (empty object)";
    }
  } else {
    const asString = String(error);
    raw = asString && asString !== "[object Object]" ? asString : "unknown error (empty object)";
  }

  // 去掉层层 `Error: Error:` 前缀，方便 UI 直接展示。
  raw = raw.replace(/^(?:Error:\s*)+/g, (m) => (m.split("Error:").length > 2 ? "Error: " : m));

  const ort = /ERROR_CODE:\s*\d+\s*,\s*ERROR_MESSAGE:\s*[\s\S]+/i.exec(raw);
  if (ort) {
    // 保证 ERROR_MESSAGE 整段尽量留下：从 ERROR_CODE 起优先保留尾部。
    const idx = ort.index ?? 0;
    const tail = raw.slice(idx).trim();
    const head = raw.slice(0, idx).trim();
    const combined = head ? `${head} ${tail}` : tail;
    if (combined.length <= maxLen) return combined;
    // 头短尾长时保尾（含完整 ERROR_MESSAGE）
    if (tail.length >= maxLen - 20) return clip(tail, maxLen);
    return clip(combined, maxLen);
  }
  return clip(raw, maxLen);
}
