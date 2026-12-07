import { splitDetailTexts } from "./details";
import {
  BANNED_DISPLAY_TERMS,
  formatSupportChannels,
  inferencePairs,
  type Template,
} from "./template";
import { REFINE_CONTRACT, refineLocal, type Refiner } from "./refine";

export type ReplyKind = "restatement" | "crisis";

export type GeneratedReply = {
  kind: ReplyKind;
  replyText: string;
  /** 求助词命中与否都不改变 replyText。 */
  helpMatched: boolean;
};

/** brief 尾部标点：与成功回应规则一致，去掉后再填进句式。 */
const BRIEF_TRAILING_PUNCT = /[。！？，、；：,.!?;]+$/u;

/**
 * 分不清情绪时的沉默回应：句式从模板 `reply.silence` 读取，这里只替换槽位。
 * brief 先去尾标点；整段不含可解析情绪词 → 节律未识别紫线。
 */
export function composeSilenceReply(userText: string, template: Template): string {
  const brief = heardBrief(userText).replace(BRIEF_TRAILING_PUNCT, "");
  const { summary, response } = template.reply.silence;
  const first = summary.replaceAll("{brief}", brief);
  const second = response.replaceAll("{verdictUnsuitable}", template.record.verdictUnsuitable);
  return [first, second].join("\n");
}

const EXTRA_BLOCKS = ["建议", "电话", "对方把奖金给我"] as const;

const FILLERS = ["就是说", "那个", "然后", "其实", "话说", "就是", "嗯", "啊", "呃"];


/**
 * 模型结果若改了事实、加了建议或电话，退回对照句。
 */
export function acceptRefinement(source: string, refined: string): string {
  const next = refined.trim();
  if (!next) return source;
  for (const term of [...BANNED_DISPLAY_TERMS, ...EXTRA_BLOCKS]) {
    if (next.includes(term) && !source.includes(term)) return source;
  }
  return next;
}

/** 引号里和「说：」「问：」之后是别人的原话，那里的「我」不是写下的人，不复述成「你」。 */
const SPEECH = /「[^」]*」|"[^"]*"|"[^"]*"|[说问][:：][^。！？!?]*/g;

function secondPerson(text: string): string {
  let result = "";
  let cursor = 0;
  for (const match of text.matchAll(SPEECH)) {
    const index = match.index ?? 0;
    result += text.slice(cursor, index).replace(/我(?!们)/g, "你");
    result += match[0];
    cursor = index + match[0].length;
  }
  result += text.slice(cursor).replace(/我(?!们)/g, "你");
  return result;
}

/** 概述：去掉口头禅，用「你」再说一遍，细节都留下。不改写成另一件事。 */
export function heardBrief(userText: string): string {
  const original = userText.trim();
  let text = original;
  for (const word of FILLERS) text = text.replaceAll(word, "");
  text = text.replace(/\s+/g, "");
  text = secondPerson(text);
  const sentences = splitDetailTexts(text)
    .map((sentence) => sentence.replace(/[。！？，、；：,.!?;]+$/u, "").trim())
    .filter(Boolean);
  const brief = sentences.join("，");
  if (brief) return brief;
  const fallback = secondPerson(original).replace(/[。！？，、；：,.!?;]+/gu, "");
  return fallback || original;
}

/**
 * 让模型按事情本身说感受。不给候选词清单：只给沉重的候选时，半句大的模型会把好意也说成愤怒。
 */
export function buildInferenceContract(): string {
  return "读这句话，用一个词说出写的人心里的感受。只输出这一个词。";
}

/**
 * 模型可能说出的感受词。这不是回应逻辑：模型选词，这里只把复述事情、建议一类的回答挡在门外。
 * 不含用户原词（委屈、羞耻、无力），那些只有用户自己写下时才保留。
 * 导出给示例维护用：从真实感受和导入文本里找感受词。
 */
export const EMOTION_VOCAB = [
  "开心", "高兴", "欣慰", "感动", "感激", "温暖", "放松", "轻松", "平静", "踏实", "自豪", "骄傲",
  "希望", "期待", "惊喜", "安慰", "释怀", "喜欢", "喜悦", "甜蜜", "心动", "幸福", "爱慕", "暖心",
  "害羞",
  "生气", "恼火", "窝火", "难过", "伤心", "失落", "沮丧", "失望", "遗憾", "后悔", "懊恼",
  "郁闷", "憋屈", "心碎", "绝望", "委屈", "满足",
  "焦虑", "紧张", "不安", "恐慌", "心慌", "发慌", "疲惫", "孤独", "寂寞", "内疚", "愧疚",
  "尴尬", "难堪", "迷茫", "压抑", "烦闷", "烦躁", "麻木", "累",
];

/** 去掉思考标签与收尾标点，便于比对是不是复述了事情词。 */
function normalizeModelOutput(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/\s+/g, "")
    .replace(/[。！？，、.!?,~…]+$/g, "");
}

/** 从模型的回答里读情绪。只解释模型写下的词，不回头去用户原文里找感受词。 */
export function readInferredEmotion(raw: string, template: Template, userText: string): string | null {
  const output = normalizeModelOutput(raw);
  if (!output) return null;
  const slots = template.reply.acknowledgment;
  const own = [...slots.ownWords].filter(Boolean).sort((left, right) => right.length - left.length);
  for (const word of own) {
    if (userText.includes(word) && output.includes(word)) return word;
  }
  const names = slots.cues.map((cue) => cue.name).filter(Boolean);
  const named = earliest(output, names);
  if (named) return named;
  const feelings = slots.cues.flatMap((cue) =>
    cue.feelings.flatMap((feeling) =>
      [feeling.term, feeling.word]
        .filter(Boolean)
        .map((term) => ({ term, name: cue.name })),
    ),
  );
  feelings.sort((left, right) => right.term.length - left.term.length);
  for (const feeling of feelings) {
    if (output.includes(feeling.term)) return feeling.name;
  }
  const vocab = [...EMOTION_VOCAB].sort((left, right) => right.length - left.length);
  for (const word of vocab) {
    if (output === word) return word;
    if (output.startsWith(word) && output.length <= word.length + 2) return word;
  }
  return null;
}

/**
 * 模型明显在复述事情里的词（「垃圾」「忽视」「石头」），而不是感受词。
 * 一旦出现过这种复述，后面再从示范或候选里捞到的情绪词都不可信——应沉默，
 * 不要把宣泄/事实硬说成感动或委屈。
 */
export function isContentEcho(raw: string, template: Template, userText: string): boolean {
  const output = normalizeModelOutput(raw);
  if (!output) return false;
  if (readInferredEmotion(raw, template, userText)) return false;
  return userText.includes(output);
}

function earliest(output: string, words: string[]): string | null {
  let found: { index: number; word: string } | null = null;
  for (const word of words) {
    const index = output.indexOf(word);
    if (index < 0) continue;
    if (!found || index < found.index || (index === found.index && word.length > found.word.length)) {
      found = { index, word };
    }
  }
  return found?.word ?? null;
}

/**
 * 回应里的动词按原文轮换：感受、感觉、体会。同一段原文永远拿到同一个，
 * 标了不合适后主屏的「你{verb}：……」才能和这句对上。
 */
export function replyVerb(userText: string): "感受" | "感觉" | "体会" {
  const VERBS = ["感受", "感觉", "体会"] as const;
  let hash = 0;
  for (const ch of userText) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return VERBS[hash % VERBS.length];
}

function composeFromEmotion(userText: string, template: Template, emotion: string): string {
  const slots = template.reply.acknowledgment;
  const summary = slots.summary.replaceAll("{brief}", heardBrief(userText));
  const line = slots.responseNamed
    .replaceAll("{verb}", replyVerb(userText))
    .replaceAll("{emotion}", emotion);
  return [summary, line].join("\n");
}

/** 危机或求助两句正文后附上模板里的求助渠道。 */
function composeTemplatedLines(lines: readonly [string, string], template: Template): string {
  const body = `${lines[0]}\n${lines[1]}`;
  const channels = formatSupportChannels(template.support.channels);
  return channels ? `${body}\n${channels}` : body;
}

/**
 * 回应引擎。不读库，不把原文发到服务器。
 * 危机词命中且模板里有两句正文时，返回危机两句，不再交给模型。
 * 两句正文还没写上时，不发明句子，也不把原文交给模型，退回原文。
 * 其余情况每次都把原文交给本机模型推理出三句。模型没给出可用的三句就失败，不再退回感受词。
 * 回应里永远不加建议或电话。
 */
/** 比对两段事情是不是同一件：空白、标点和中英文大小写都不算差异。 */
export function normalizeExampleText(text: string): string {
  return text.replace(/[\s，。！？、；：,.!?;:""'「」『』()（）…~—-]/g, "").toLowerCase();
}

export async function generateReply(
  userText: string,
  template: Template,
  refine: Refiner = refineLocal,
  learnedExamples: ReadonlyArray<readonly [string, string]> = [],
): Promise<GeneratedReply> {
  const text = userText.trim();
  const crisisHit = template.reply.crisisTerms.some(
    (term) => term.length > 0 && text.includes(term),
  );
  if (crisisHit) {
    const [first, second] = template.reply.crisisLines;
    if (first.trim() && second.trim()) {
      return {
        kind: "crisis",
        replyText: composeTemplatedLines(template.reply.crisisLines, template),
        helpMatched: false,
      };
    }
    return { kind: "restatement", replyText: text, helpMatched: false };
  }

  const helpMatched = template.reply.helpTerms.some(
    (term) => term.length > 0 && text.includes(term),
  );
  if (helpMatched) {
    const [first, second] = template.reply.helpLines;
    if (first.trim() && second.trim()) {
      return {
        kind: "restatement",
        replyText: composeTemplatedLines(template.reply.helpLines, template),
        helpMatched: true,
      };
    }
  }

  // 同一件事已被用户纠正过：直接用纠正后的词组句，不再交给模型赌一次。
  const normalizedText = normalizeExampleText(text);
  const corrected = learnedExamples.find(
    ([example, emotion]) => emotion && normalizeExampleText(example) === normalizedText,
  );
  if (corrected?.[1]) {
    return { kind: "restatement", replyText: composeFromEmotion(text, template, corrected[1]), helpMatched };
  }

  // 模型只说感受词，句子由模板组：模型的整段输出不直接上屏，旧句式才不会漏回来。
  // few-shot 从当前模板的 inferenceExamples 读取；学来的示例仍在代码侧治理后追加。
  // 前两次不给候选词（给了候选小模型容易迁就候选）。两次都认不出词时第三次带一组冷热平衡的候选再问。
  // 若某一问已经复述事情词（如「垃圾」），说明小模型分不清宣泄/事实与情绪——后面再捞到的
  // 「感动」「委屈」不可信，整次写下改沉默（你写下……，我…… + 致歉）。三次都读不出同样沉默。
  // 不再封闭六选硬猜。模型加载/推理本身失败仍抛 LocalModelUnavailable。
  const contract = buildInferenceContract();
  const fewshot = inferencePairs(template);
  let sawContentEcho = false;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const raw = await refine({
      kind: "record",
      text,
      contract,
      attempt,
      examples: learnedExamples,
      fewshot,
    });
    if (isContentEcho(raw, template, text)) {
      sawContentEcho = true;
      continue;
    }
    const emotion = readInferredEmotion(raw, template, text);
    if (!emotion) continue;
    if (sawContentEcho) continue;
    return { kind: "restatement", replyText: composeFromEmotion(text, template, emotion), helpMatched };
  }
  return { kind: "restatement", replyText: composeSilenceReply(text, template), helpMatched };
}

/** 只润色模板里已有的一句。失败或越界时退回模板原文。 */
export async function polishTemplateText(
  text: string,
  kind: "action" | "story",
  refine: Refiner = refineLocal,
): Promise<string> {
  try {
    const refined = await refine({ kind, text, contract: REFINE_CONTRACT });
    return acceptRefinement(text, refined);
  } catch {
    return text;
  }
}
