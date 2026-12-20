/**
 * 和当前模板是否相配。本机和服务器用同一套判断。
 * 判断不了就当 unknown：本机不提醒，服务器也不因此拒绝。
 * 不调用写下用的模型。
 */

export type TemplateFit = "related" | "unrelated" | "unknown";

const EMOTION_TEMPLATE = /情绪|创伤|成长|感受|倾述|心情|修复/;

const FEELING =
  /委屈|难过|害怕|恐惧|愤怒|伤心|焦虑|崩溃|失眠|心里|难受|受伤|孤独|羞耻|无力|发抖|恐慌|想哭|被骂|被批评|压抑|绝望|痛苦|悲伤|开心|生气|失望|紧张|慌|哭了|流泪/;

/** 明显是另一类正文。只在情绪类模板上当成「和这套模板无关」。 */
const OTHER_GENRE = [
  /做法[:：]|食谱|烤箱|炒糖色|小火炖|\d+\s*克/,
  /比分|进球|积分榜|欧冠|世界杯/,
  /function\s|const\s|import\s|console\.log|算法题/,
  /股价|涨停|基金净值|市盈率/,
  /快递单号|运单号|物流单/,
  /购物清单|加入购物车/,
];

const STEMS = ["创伤", "修复", "成长", "情绪", "感受", "倾述", "心情", "个人"];

function themeTokens(template: { name: string; summary?: string }): string[] {
  const raw = `${template.name} ${template.summary ?? ""}`;
  const found = new Set<string>();
  for (const part of raw.split(/[·\s、，。：:]+/)) {
    const token = part.trim();
    if (token.length >= 2) found.add(token);
    for (const stem of STEMS) {
      if (token.includes(stem)) found.add(stem);
    }
  }
  return [...found];
}

export function assessTemplateFit(
  template: { name: string; summary?: string },
  texts: readonly string[],
): TemplateFit {
  const joined = texts.join("\n").trim();
  if (!joined) return "unknown";
  const tokens = themeTokens(template);
  if (tokens.some((token) => token.length >= 2 && joined.includes(token))) return "related";
  const emotionTemplate = EMOTION_TEMPLATE.test(`${template.name}${template.summary ?? ""}`);
  if (!emotionTemplate) return "unknown";
  if (FEELING.test(joined)) return "related";
  if (OTHER_GENRE.some((pattern) => pattern.test(joined))) return "unrelated";
  return "unknown";
}
