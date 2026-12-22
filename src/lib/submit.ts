import { splitDetailTexts } from "./details";
import { addSubmission, getCurrentTemplateId, listLearnedExamples } from "./db";
import { canSubmit, trimEntryText, type Entry } from "./entry";
import { generateReply } from "./reply";
import { repairStoredBuiltin } from "./template-repair";

/** 学来的示例一次最多带这么几条进提示词，最新的优先。 */
const LEARNED_EXAMPLE_LIMIT = 8;

/**
 * 「写下」停在这里。
 * 这个文件不引用内容服务客户端，也不拼接模板地址。
 */
export async function submitEntry(userText: string): Promise<Entry> {
  const trimmed = trimEntryText(userText);
  if (!canSubmit(trimmed)) {
    throw new Error("空白或超过 2000 字时不能写下");
  }
  const templateId = await getCurrentTemplateId();
  const stored = await repairStoredBuiltin(templateId);
  if (!stored) {
    throw new Error("没有当前模板");
  }
  const learned = await listLearnedExamples(LEARNED_EXAMPLE_LIMIT).catch(() => []);
  const learnedExamples = learned.map((row) => [row.text, row.emotion] as const);
  const reply = await generateReply(trimmed, stored.package, undefined, learnedExamples);
  const createdAt = Date.now();
  const details =
    reply.kind === "crisis"
      ? []
      : splitDetailTexts(reply.replyText).map((text) => ({
          templateId: stored.id,
          text,
          createdAt,
        }));
  return addSubmission({
    entry: {
      templateId: stored.id,
      userText: trimmed,
      replyText: reply.replyText,
      kind: reply.kind,
      verdict: null,
      trueFeeling: null,
      correctedEmotion: null,
      createdAt,
    },
    details,
  });
}
