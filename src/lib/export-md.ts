import { deidentify } from "./deidentify";
import type { Entry } from "./entry";

export function formatRecordTime(createdAt: number): string {
  const date = new Date(createdAt);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 勾选的记录拼成一份 Markdown，旧的在前，像一本流水账。全部先过脱敏。 */
export function buildExportMarkdown(entries: Entry[]): string {
  const ordered = [...entries].sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);
  const lines: string[] = [
    "# 寂静的朋友 · 记录",
    "",
    `共 ${ordered.length} 条。姓名、称呼、电话、地址等已自动替换，分享前请再看一遍。`,
    "",
  ];
  for (const entry of ordered) {
    lines.push(`## ${formatRecordTime(entry.createdAt)}`, "");
    lines.push("**我写的**", "", deidentify(entry.userText), "");
    lines.push("**回应**", "", deidentify(entry.replyText), "");
    if (entry.verdict) {
      lines.push(`**反馈**：${entry.verdict === "accurate" ? "回应准确" : "回应不合适"}`, "");
    }
    if (entry.trueFeeling) {
      lines.push(`**真实感受**：${deidentify(entry.trueFeeling)}`, "");
    }
  }
  return lines.join("\n");
}
