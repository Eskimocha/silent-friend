/**
 * 确定性 / 不确定性负面情绪轻量特征层。
 * 对齐 docs/subtle-emotion-distinction.md 原型 A：作二次细辨 / 挑战提问的共享触发器。
 * 规则保守：宁可少触发二次，也不要把真·预期负荷（deadline 未完成）误推成害怕/委屈。
 */

export type CertaintyAxis = {
  /** 悬着、未完成、未知结果 → 焦虑更可辩护 */
  uncertain: boolean;
  /** 可指认威胁/不公/已发生对待 → 害怕/委屈/愤怒更可辩护 */
  certain: boolean;
  uncertainHits: string[];
  certainHits: string[];
};

/** 不确定轴线索（预期负荷、结果未定）。 */
const UNCERTAIN_CUES = [
  "还没",
  "尚未",
  "不知道",
  "不知能否",
  "万一",
  "悬着",
  "一直担心",
  "担心会",
  "结果未定",
  "不知道能不能",
  "不知道会不会",
  "会怎样",
  "能不能过",
  "还没动笔",
  "还没交",
  "没交",
  "未完成",
  "deadline",
  "截止日期",
  "明天要交",
  "下周要交",
] as const;

/** 确定轴：威胁通道 / 权力告状。 */
const CERTAIN_THREAT_CUES = [
  "打小报告",
  "小报告",
  "告状",
  "上报",
  "穿小鞋",
  "大老板",
  "影响很大",
  "对你影响",
  "会被开",
  "怕被",
  "穿小鞋",
] as const;

/** 确定轴：不公 / 受冤。 */
const CERTAIN_UNFAIR_CUES = [
  "凭什么",
  "背锅",
  "被冤枉",
  "冤枉",
  "当众",
  "当众批评",
  "忽视我",
  "忽视你",
] as const;

/** 确定轴：可指认权力施事（与对待动词同现时更强，这里先作弱命中）。 */
const CERTAIN_POWER_CUES = ["主管", "领导", "老板", "上司", "经理"] as const;

function collectHits(text: string, cues: readonly string[]): string[] {
  const hits: string[] = [];
  for (const cue of cues) {
    if (text.includes(cue) && !hits.includes(cue)) hits.push(cue);
  }
  return hits;
}

/**
 * 从用户原文抽确定/不确定轴。
 * 两边可同现；二次路径优先听确定轴（见 shouldRunSecondaryRefine）。
 */
export function detectCertaintyAxis(userText: string): CertaintyAxis {
  const text = userText.trim();
  const uncertainHits = collectHits(text, UNCERTAIN_CUES);
  const certainHits = [
    ...collectHits(text, CERTAIN_THREAT_CUES),
    ...collectHits(text, CERTAIN_UNFAIR_CUES),
  ];
  // 权力施事 alone 不够；与威胁/不公或「迟到」等落地对待同现才算确定
  const powerHits = collectHits(text, CERTAIN_POWER_CUES);
  const treatmentHits = collectHits(text, ["迟到", "骂", "批评", "打小报告", "告状", "忽视"]);
  if (powerHits.length > 0 && treatmentHits.length > 0) {
    for (const hit of [...powerHits, ...treatmentHits]) {
      if (!certainHits.includes(hit)) certainHits.push(hit);
    }
  }
  return {
    uncertain: uncertainHits.length > 0,
    certain: certainHits.length > 0,
    uncertainHits,
    certainHits,
  };
}

/**
 * 粗桶答案是否应走二次细辨 / 挑战提问。
 * - 不确定轴命中且无确定威胁/不公 → 不二次（保留焦虑等）
 * - 确定轴命中 → 二次
 * - 两轴皆无、但是高覆盖粗桶 → 二次（保守挑战，候选仍短）
 */
export function shouldRunSecondaryRefine(
  coarseEmotion: string,
  axis: CertaintyAxis,
  isCoarse: (emotion: string) => boolean,
): boolean {
  if (!isCoarse(coarseEmotion)) return false;
  if (axis.uncertain && !axis.certain) return false;
  if (axis.certain) return true;
  // 无轴线索的粗桶：仍挑战一次，避免「空泛难过/焦虑」直接落地
  return true;
}

/**
 * 二次后若仍停在粗桶：确定轴高置信时不采纳该粗词（调用方应继续尝试或沉默）。
 */
export function shouldRejectCoarseAfterSecondary(
  emotion: string,
  axis: CertaintyAxis,
  isCoarse: (emotion: string) => boolean,
): boolean {
  if (!isCoarse(emotion)) return false;
  return axis.certain && !axis.uncertain;
}
