/**
 * 导出分享前的脱敏。纯函数，规则替换：电话、邮箱、链接、证件号、卡号、
 * 社交账号、地址、姓名和称呼。姓名先划完整跨度，再看谓语、状语和普通词
 * 边界；拿不准就留下，避免把日记里的意思涂掉。确认层仍要用户先预览再提交。
 */

const SURNAMES =
  "王李张刘陈杨黄赵周吴徐孙马朱胡郭何罗林郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武莫孔汤";

const COMPOUND_SURNAMES = [
  "欧阳", "司马", "上官", "诸葛", "东方", "皇甫", "司徒", "慕容", "令狐", "夏侯",
  "宇文", "长孙", "端木", "独孤", "南宫", "西门", "呼延", "申屠", "轩辕", "澹台",
  "公孙", "慕容", "尉迟", "公羊", "赫连", "澹台", "濮阳", "淳于", "单于", "太叔",
  "仲孙", "钟离", "闾丘", "子车", "亓官", "司寇", "巫马", "公西", "颛孙", "壤驷",
  "公良", "漆雕", "乐正", "宰父", "谷梁", "拓跋", "夹谷", "轩辕", "令狐", "百里",
  "东郭", "南门", "呼延", "羊舌", "微生", "梁丘", "左丘", "东门", "西门", "第五",
];

const COMPOUND_SORTED = [...new Set(COMPOUND_SURNAMES)].sort((a, b) => b.length - a.length);

/** 姓氏+称呼，先走这条，保住称呼。王总 → 某总。 */
const TITLES = [
  "总经理",
  "董事长",
  "总裁",
  "总监",
  "经理",
  "主任",
  "老师",
  "律师",
  "医生",
  "老板",
  "部长",
  "科长",
  "组长",
  "师傅",
  "同学",
  "同事",
  "先生",
  "女士",
  "小姐",
  "护士",
  "教授",
  "警官",
  "总",
  "董",
  "局",
  "处",
  "工",
  "姐",
  "哥",
  "弟",
  "妹",
  "叔",
  "婶",
  "伯",
  "舅",
  "姨",
  "姑",
];

const TITLES_SORTED = [...TITLES].sort((a, b) => b.length - a.length);

/** 名用字跨度上限：这些字几乎不作名尾，延长到此为止。 */
const GIVEN_STOP = new Set("的了在是和与我你他她这那不也都就还把被给到对从向吗呢吧啊".split(""));

/**
 * 名字候选（姓氏后面的两个字）是这些普通词时不换：
 * 首字也可能出现在真名里（东、学、工），单靠首字拦不住，整词拦。
 */
const GIVEN_WORD_STOP = new Set([
  "整理", "领导", "东西", "学习", "工作", "生活", "思想", "感情", "心情",
  "情况", "事情", "时间", "时候", "地方", "问题", "办法", "道理", "意思",
  "朋友", "手机", "电脑", "衣服", "裤子", "鞋子", "帽子", "书包", "桌子", "椅子",
  "排挤", "欺负", "孤立", "针对", "冷落", "嘲笑", "羞辱", "打压", "威胁", "指责",
]);

/** 姓氏开头的常见词，不是人名，不能动。 */
const STOPWORDS = new Set([
  "马上", "马路", "马虎", "马桶", "马戏",
  "周围", "周五", "周末", "周一", "周二", "周三", "周四", "周六", "周日",
  "周期", "周年", "周边", "周到", "周全", "周折",
  "高兴", "高中", "高考", "高速", "高铁", "高度", "高低", "高温", "高压",
  "高效", "高明", "高尚", "高档", "高等", "高峰", "高层", "高清",
  "石头", "石油", "石灰", "石子",
  "方便", "方向", "方法", "方式", "方面", "方言",
  "白天", "白色", "白云", "白酒", "白银", "白血病",
  "夏天", "夏季", "夏日",
  "万一", "万物", "万岁", "万分",
  "严重", "严格", "严厉", "严肃", "严谨",
  "历史", "史记",
  "金钱", "金色", "金子", "金黄", "金属", "金融",
  "毛巾", "毛病", "毛线", "毛衣", "毛孔", "毛笔", "毛利", "毛利率",
  "钱包", "钱财", "钱款",
  "汤圆", "汤面", "汤匙",
  "江湖", "江山", "江水", "江边",
  "王子", "王者", "王爷", "王妃", "王国",
  "李子", "孙子", "孙女", "孔子", "孔庙", "孟子",
  "叶子", "叶片",
  "田野", "田地", "田径",
  "树林", "森林", "林木",
  "杨树", "杨柳",
  "黄色", "黄金", "黄昏", "黄瓜", "黄豆", "黄河", "黄山",
  "胡子", "胡说", "胡椒", "胡乱", "胡同", "胡须",
  "何必", "何时", "何处", "何况", "何人", "何事", "何苦", "何止",
  "郑重", "郑州", "徐徐",
  "陈列", "陈旧", "陈醋",
  "龙舟", "龙头",
  "雷雨", "雷达", "雷声", "雷电",
  "段落", "候鸟",
  "陶瓷", "陶醉", "黎明",
  "贺卡", "贺礼",
  "顾客", "照顾", "顾虑", "顾问",
  "陆地", "陆续", "汪汪",
  "范围", "范例", "范畴",
  "熊猫", "熊市",
  "莫名", "莫非",
  "向左", "向右", "向前", "向来", "向往",
  "付出", "付款", "付钱", "付账", "付清",
  "武术", "武器", "武装", "武力",
  "谢谢", "感谢", "张开", "方言",
]);

/** 地址前面常带的行文动词，替换时把它们留在外面。 */
const ADDRESS_LEAD = new Set(
  "在去到住来从于和我你他她这那有没是很太都不又也就还了过们个说讲看听想会能要回出走吃喝玩买送接拨叫让把被将距靠位约搬觉得家".split(""),
);

const FIXED_PHRASES = [
  "谢谢你的倾述",
  "谢谢你的倾诉",
  "感谢你的倾述",
  "感谢你的倾诉",
];

const PLACEHOLDER_RE =
  /\[(?:电话|邮箱|链接|证件号|卡号|微信号|QQ号|微博|地址)\]/g;

const PREDICATE_WORDS = [
  "排挤", "欺负", "孤立", "针对", "冷落", "嘲笑", "羞辱", "打压", "威胁", "指责",
  "讽刺", "挖苦", "排揎", "整理", "领导", "推给", "骂我", "说我",
  "给我", "给你", "给他", "给她", "穿小鞋",
].sort((a, b) => b.length - a.length);

const PREDICATE_CHARS = new Set(
  "说看想问听读写讲告送接买卖开关走跑站坐哭喊唱吃喝推拉提抱扛挑摸抓握拍扔扫收搬叫骂责怪怨恨怕忘睡醒躺打骂给穿让".split(""),
);

const TIME_ADVERBS = [
  "每天", "天天", "总是", "经常", "一直", "刚才", "昨天", "今天", "明天", "当众", "也在", "又", "也",
].sort((a, b) => b.length - a.length);

const CONTINUATION_OK = ["说得", "说了", "说道", "说起", "说来", "讲了", "讲得", "讲过"];
const CONTINUATION_BLOCK = ["说明", "说话", "说法", "讲话", "讲解", "讲师", "演说"];

const GLUE_WORDS = new Set([
  ...PREDICATE_WORDS,
  ...GIVEN_WORD_STOP,
  "总是", "总结", "总共", "总和", "总算", "总体", "总裁",
  "说明", "说话", "说法", "讲话",
]);

const LEFT_CUES = ["我叫", "他叫", "她叫", "名叫", "叫做", "同事", "同学", "朋友", "姓名", "名字"];
const NAME_JOIN = ["和", "与", "跟", "及", "、"];
const NICK_LEFT = new Set("被让跟和与".split(""));
const NICK_STOP = new Set([
  "阿姨", "阿哥", "阿姐", "阿妹", "阿爸", "阿妈", "阿公", "阿婆",
  "小时", "小心", "小姐", "小孩", "小组", "小说",
  "老婆", "老公", "老家", "老师", "老板", "老大", "老二",
]);

const LEFT_BLOCK = new Set([
  "建国", "开国", "爱国", "卫国", "保国",
]);

const TITLE_FALSE_AFTER_ZONG = new Set("是结共核算体".split(""));

const GIVEN_CHARS = new Set(
  (
    "强弱伟芳敏静丽娜军杰勇艳涛明超秀英华慧巧美玲琳素云莲真环雪荣爱妹霞香月莺媛瑞凡佳嘉琼勤珍贞莉桂娣璧璐娅琦晶妍茜秋珊莎锦黛青倩婷姣婉娴瑾颖露瑶怡婵雁蓓纨仪荷丹蓉眉君琴蕊薇菁梦岚苑婕馨瑗琰韵融园艺咏卿聪澜纯毓悦昭冰爽琬茗羽希宁欣飘育滢馥筠柔竹霭凝晓欢霄枫芸菲寒伊亚宜可姬舒影荔枝思红梅兰凤洁晶鹏飞龙洋波斌浩宇轩昊然博文嘉豪俊凯鑫泽晨阳旭东升建成国庆春花平刚桂英"
  ).split(""),
);

type SpanKind = "full" | "compound" | "nick";

type NameSpan = {
  start: number;
  end: number;
  kind: SpanKind;
  surnameLen: number;
};

function isHan(ch: string | undefined): boolean {
  return !!ch && ch >= "一" && ch <= "龥";
}

function isBoundaryChar(ch: string | undefined): boolean {
  if (!ch) return true;
  if (/\s/.test(ch)) return true;
  return "。！？；：，、,.!?;:\"'“”‘’（）()[]【】《》<>…—-·".includes(ch);
}

function compoundAt(text: string, index: number): string | null {
  for (const item of COMPOUND_SORTED) {
    if (text.startsWith(item, index)) return item;
  }
  return null;
}

function startsWithAny(text: string, words: string[]): string | null {
  for (const word of words) {
    if (text.startsWith(word)) return word;
  }
  return null;
}

function startsWithPredicateWord(rest: string): boolean {
  if (/^PUA/i.test(rest)) return true;
  return startsWithAny(rest, PREDICATE_WORDS) !== null;
}

/** 剩余文本以谓语开头。说明、说话这类整词不算「说」起的谓语。 */
function startsWithPredicate(rest: string): boolean {
  if (!rest) return false;
  if (startsWithPredicateWord(rest)) return true;
  const first = rest[0] ?? "";
  if (!PREDICATE_CHARS.has(first)) return false;
  return startsWithAny(rest, CONTINUATION_BLOCK) === null;
}

function startsWithTimeAdverb(rest: string): string | null {
  return startsWithAny(rest, TIME_ADVERBS);
}

function startsWithContinuation(rest: string): boolean {
  if (!rest) return false;
  if (startsWithAny(rest, CONTINUATION_OK)) return true;
  const blocked = startsWithAny(rest, CONTINUATION_BLOCK);
  const ch = rest[0] ?? "";
  if (blocked) {
    if ((ch === "说" || ch === "讲") && startsWithTimeAdverb(rest.slice(1))) return true;
    return false;
  }
  return "的了着过说讲".includes(ch);
}

function adverbFollowedByPredicate(rest: string, adverb: string): boolean {
  if (adverb === "又" || adverb === "也" || adverb === "也在") return true;
  const after = rest.slice(adverb.length);
  if (!after) return false;
  if ("都也就还".includes(after[0] ?? "")) return true;
  if (startsWithPredicateWord(after) || PREDICATE_CHARS.has(after[0] ?? "")) return true;
  if (startsWithContinuation(after)) return true;
  return false;
}

function looksLikeRightBoundary(rest: string): boolean {
  if (!rest) return true;
  if (isBoundaryChar(rest[0])) return true;
  if (rest.startsWith("[") || rest.startsWith("某")) return true;
  if (startsWithPredicate(rest)) return true;
  const adverb = startsWithTimeAdverb(rest);
  if (adverb && adverbFollowedByPredicate(rest, adverb)) return true;
  if (startsWithContinuation(rest)) return true;
  // 给、把、被、都、就、还这类字几乎不作名尾，名字后面出现就是清楚的右边界。
  if (GIVEN_STOP.has(rest[0] ?? "")) return true;
  return false;
}

function hasLeftCue(text: string, start: number): boolean {
  if (start <= 0) return false;
  const left = text.slice(Math.max(0, start - 4), start);
  if (/[：:]$/.test(left)) return true;
  return LEFT_CUES.some((cue) => left.endsWith(cue));
}

function leftBlocked(text: string, start: number): boolean {
  if (start <= 0) return false;
  if (hasLeftCue(text, start)) return false;
  const prev = text[start - 1];
  if (!isHan(prev)) return false;
  return LEFT_BLOCK.has(`${prev}${text[start]}`);
}

function ordinaryWord(span: string): boolean {
  if (STOPWORDS.has(span)) return true;
  if (span.length >= 2 && STOPWORDS.has(span.slice(0, 2))) return true;
  if (span.length >= 3 && STOPWORDS.has(span.slice(0, 3))) return true;
  return false;
}

function nickAllowed(span: string): boolean {
  if (NICK_STOP.has(span)) return false;
  const prefix = span[0] ?? "";
  const ch = span[1] ?? "";
  if (!isHan(ch)) return false;
  if (prefix === "阿") return SURNAMES.includes(ch) || GIVEN_CHARS.has(ch) || COMPOUND_SORTED.some((item) => item.startsWith(ch));
  return SURNAMES.includes(ch) || GIVEN_CHARS.has(ch);
}

function trimGluedEnd(text: string, start: number, end: number, minLen: number): number {
  let nextEnd = end;
  while (nextEnd - start > minLen) {
    const glue = `${text[nextEnd - 1] ?? ""}${text[nextEnd] ?? ""}`;
    if (glue.length === 2 && GLUE_WORDS.has(glue)) {
      nextEnd -= 1;
      continue;
    }
    break;
  }
  if (nextEnd - start >= 3) {
    const tail = text.slice(nextEnd - 2, nextEnd);
    if (GIVEN_WORD_STOP.has(tail) || PREDICATE_WORDS.includes(tail)) {
      nextEnd -= 2;
    }
  }
  return nextEnd;
}

/** 动词后面的了/着/过、宾语代词或句读，说明末字是谓语，不是名字。 */
function restShowsVerbTail(rest: string): boolean {
  if (!rest) return true;
  if (isBoundaryChar(rest[0])) return true;
  return "了着过我你他她".includes(rest[0] ?? "");
}

function trimTrailingPredicate(text: string, start: number, end: number, minLen: number): number {
  let nextEnd = end;
  while (nextEnd - start >= minLen) {
    const rest = text.slice(nextEnd);
    if (!restShowsVerbTail(rest)) break;
    const tail = text.slice(nextEnd - 2, nextEnd);
    if (nextEnd - start - 2 >= minLen && PREDICATE_WORDS.includes(tail)) {
      nextEnd -= 2;
      continue;
    }
    const last = text[nextEnd - 1] ?? "";
    if (startsWithAny(text.slice(nextEnd - 1), CONTINUATION_BLOCK)) break;
    if (!PREDICATE_CHARS.has(last)) break;
    nextEnd -= 1;
    // 两字「姓+动词」再裁就不够人名长度，交给调用方丢掉。
    if (nextEnd - start < minLen) break;
  }
  return nextEnd;
}

function extendGiven(text: string, from: number, protectedMask: boolean[], maxGiven: number): number {
  let end = from;
  while (end < text.length && end - from < maxGiven) {
    if (protectedMask[end]) break;
    const ch = text[end] ?? "";
    if (!isHan(ch) || GIVEN_STOP.has(ch)) break;
    end += 1;
  }
  return end;
}

function collectCandidates(text: string, index: number, protectedMask: boolean[]): NameSpan[] {
  const out: NameSpan[] = [];
  const prefix = text[index] ?? "";
  if ((prefix === "阿" || prefix === "小" || prefix === "老") && isHan(text[index + 1]) && !protectedMask[index + 1]) {
    out.push({ start: index, end: index + 2, kind: "nick", surnameLen: 1 });
  }
  const compound = compoundAt(text, index);
  if (compound && !protectedMask[index]) {
    const givenEnd = extendGiven(text, index + compound.length, protectedMask, 3);
    for (let end = index + compound.length + 1; end <= givenEnd; end += 1) {
      out.push({ start: index, end, kind: "compound", surnameLen: compound.length });
    }
  }
  if (SURNAMES.includes(prefix) && !protectedMask[index]) {
    const givenEnd = extendGiven(text, index + 1, protectedMask, 3);
    for (let end = index + 2; end <= givenEnd; end += 1) {
      out.push({ start: index, end, kind: "full", surnameLen: 1 });
    }
  }
  return out;
}

function joinAfter(text: string, end: number): number | null {
  const rest = text.slice(end);
  const join = startsWithAny(rest, NAME_JOIN);
  if (!join) return null;
  return end + join.length;
}

function evidenceEnough(
  text: string,
  span: NameSpan,
  accepted: NameSpan[],
): boolean {
  const raw = text.slice(span.start, span.end);
  const rest = text.slice(span.end);
  if (span.kind === "nick") {
    if (!nickAllowed(raw)) return false;
    if (looksLikeRightBoundary(rest) || isBoundaryChar(rest[0]) || !rest) return true;
    const prev = text[span.start - 1];
    if (prev && NICK_LEFT.has(prev)) return true;
    if (hasLeftCue(text, span.start)) return true;
    return false;
  }
  if (ordinaryWord(raw)) return false;
  const given = raw.slice(span.surnameLen);
  if (GIVEN_WORD_STOP.has(given) || PREDICATE_WORDS.includes(given)) return false;
  if (hasLeftCue(text, span.start)) return true;
  if (looksLikeRightBoundary(rest)) return true;
  const joinAt = joinAfter(text, span.end);
  if (joinAt !== null) {
    if (accepted.some((item) => item.start === joinAt)) return true;
    const nextCands = collectCandidates(text, joinAt, Array(text.length).fill(false));
    if (nextCands.some((item) => item.kind !== "nick" && !ordinaryWord(text.slice(item.start, item.end)))) {
      const nextRest = text.slice(Math.max(...nextCands.map((item) => item.end)));
      if (looksLikeRightBoundary(text.slice(nextCands[0]?.end ?? joinAt)) || !nextRest || isBoundaryChar(nextRest[0])) {
        return raw.length >= 2;
      }
    }
  }
  return false;
}

function considerSpan(
  text: string,
  cand: NameSpan,
  accepted: NameSpan[],
  requirePredicateRest: boolean,
): NameSpan | null {
  const minLen = cand.kind === "compound" ? cand.surnameLen + 1 : 2;
  const gluedEnd = trimGluedEnd(text, cand.start, cand.end, minLen);
  const trimmedEnd = trimTrailingPredicate(text, cand.start, gluedEnd, minLen);
  if (trimmedEnd - cand.start < minLen) return null;
  const span: NameSpan = { ...cand, end: trimmedEnd };
  const raw = text.slice(span.start, span.end);
  if (span.kind !== "nick" && ordinaryWord(raw)) return null;
  if (span.kind === "nick" && !nickAllowed(raw)) return null;
  const rest = text.slice(span.end);
  if (requirePredicateRest && !startsWithPredicate(rest)) return null;
  if (!looksLikeRightBoundary(rest) && joinAfter(text, span.end) === null && !hasLeftCue(text, span.start)) {
    const prev = text[span.start - 1];
    if (!(span.kind === "nick" && prev && NICK_LEFT.has(prev))) return null;
  }
  if (evidenceEnough(text, span, accepted)) return span;
  return null;
}

function pickSpan(
  text: string,
  index: number,
  protectedMask: boolean[],
  accepted: NameSpan[],
): NameSpan | null {
  if (protectedMask[index] || leftBlocked(text, index)) return null;
  const candidates = collectCandidates(text, index, protectedMask);
  const ranked = [...candidates].sort((a, b) => b.end - a.end);
  // 先取后面已经是谓语的最长跨度，避免「说了」「穿了」把动词吃进名字。
  for (const cand of ranked) {
    const span = considerSpan(text, cand, accepted, true);
    if (span) return span;
  }
  for (const cand of ranked) {
    const span = considerSpan(text, cand, accepted, false);
    if (span) return span;
  }
  return null;
}

function findNameSpans(text: string, protectedMask: boolean[]): NameSpan[] {
  const accepted: NameSpan[] = [];
  const occupied = protectedMask.slice();
  const pending: NameSpan[] = [];

  const occupy = (span: NameSpan) => {
    for (let i = span.start; i < span.end; i += 1) occupied[i] = true;
    accepted.push(span);
  };

  for (let i = 0; i < text.length; i += 1) {
    if (occupied[i]) continue;
    const picked = pickSpan(text, i, occupied, accepted);
    if (picked) {
      occupy(picked);
      i = picked.end - 1;
      continue;
    }
    const candidates = collectCandidates(text, i, occupied);
    for (const cand of candidates) {
      const minLen = cand.kind === "compound" ? cand.surnameLen + 1 : 2;
      const end = trimGluedEnd(text, cand.start, cand.end, minLen);
      if (end - cand.start < minLen) continue;
      const span = { ...cand, end };
      if (joinAfter(text, span.end) !== null && span.kind !== "nick" && !ordinaryWord(text.slice(span.start, span.end))) {
        pending.push(span);
      }
    }
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const span of pending) {
      if (occupied[span.start]) continue;
      const joinAt = joinAfter(text, span.end);
      if (joinAt === null) continue;
      const linked = accepted.some((item) => item.start === joinAt || (item.start < joinAt && item.end > joinAt));
      if (!linked && !accepted.some((item) => item.start === joinAt)) continue;
      if (accepted.some((item) => item.start === joinAt)) {
        occupy(span);
        changed = true;
      }
    }
  }

  return accepted.sort((a, b) => a.start - b.start);
}

function maskNameSpan(text: string, span: NameSpan): string {
  const raw = text.slice(span.start, span.end);
  if (span.kind === "nick") return `${raw[0]}某`;
  if (span.kind === "compound") {
    const givenLen = raw.length - span.surnameLen;
    return `${raw.slice(0, span.surnameLen)}${"某".repeat(Math.max(1, givenLen === 1 ? 1 : 2))}`;
  }
  return raw.length === 2 ? `${raw[0]}某` : `${raw[0]}某某`;
}

function markRange(mask: boolean[], start: number, end: number) {
  for (let i = start; i < end && i < mask.length; i += 1) mask[i] = true;
}

function buildProtectedMask(text: string): boolean[] {
  const mask = Array.from({ length: text.length }, () => false);
  for (const phrase of FIXED_PHRASES) {
    let from = 0;
    while (from < text.length) {
      const at = text.indexOf(phrase, from);
      if (at < 0) break;
      markRange(mask, at, at + phrase.length);
      from = at + phrase.length;
    }
  }
  for (const match of text.matchAll(PLACEHOLDER_RE)) {
    if (match.index === undefined) continue;
    markRange(mask, match.index, match.index + match[0].length);
  }
  const titleAlt = TITLES_SORTED.join("|");
  const compoundAlt = COMPOUND_SORTED.join("|");
  const already = new RegExp(
    `(?:${compoundAlt})某{1,2}|[${SURNAMES}]某{1,2}|[阿小老]某|某(?:${titleAlt})`,
    "g",
  );
  for (const match of text.matchAll(already)) {
    if (match.index === undefined) continue;
    markRange(mask, match.index, match.index + match[0].length);
  }
  return mask;
}

function replaceTitles(text: string, protectedMask: boolean[]): { text: string; mask: boolean[] } {
  const titleAlt = TITLES_SORTED.join("|");
  const compoundAlt = COMPOUND_SORTED.join("|");
  const titleRe = new RegExp(`(?:${compoundAlt}|[${SURNAMES}])(?:${titleAlt})`, "g");
  let out = "";
  let last = 0;
  const nextMask: boolean[] = [];
  const pushPlain = (chunk: string, from: number) => {
    out += chunk;
    for (let i = 0; i < chunk.length; i += 1) nextMask.push(protectedMask[from + i] ?? false);
  };
  for (const match of text.matchAll(titleRe)) {
    const start = match.index ?? 0;
    const raw = match[0];
    if (protectedMask[start]) continue;
    const compound = compoundAt(text, start);
    const surnameLen = compound ? compound.length : 1;
    const title = raw.slice(surnameLen);
    const after = text[start + raw.length];
    if (title === "总" && after && TITLE_FALSE_AFTER_ZONG.has(after)) continue;
    pushPlain(text.slice(last, start), last);
    const replacement = `某${title}`;
    out += replacement;
    for (let i = 0; i < replacement.length; i += 1) nextMask.push(true);
    last = start + raw.length;
  }
  pushPlain(text.slice(last), last);
  return { text: out, mask: nextMask };
}

function maskNames(text: string): string {
  const protectedMask = buildProtectedMask(text);
  const titled = replaceTitles(text, protectedMask);
  const nameMask = buildProtectedMask(titled.text);
  for (let i = 0; i < titled.mask.length; i += 1) {
    if (titled.mask[i]) nameMask[i] = true;
  }
  const spans = findNameSpans(titled.text, nameMask);
  let out = titled.text;
  for (let i = spans.length - 1; i >= 0; i -= 1) {
    const span = spans[i];
    if (!span) continue;
    out = `${out.slice(0, span.start)}${maskNameSpan(out, span)}${out.slice(span.end)}`;
  }
  return out;
}

function maskAddresses(text: string): string {
  const patterns = [
    // 省市区县开头、带数字门牌的完整地址，门牌后面的楼栋房号一起吃掉
    /[一-龥]{2,}(?:省|自治区|市|区|县|州|盟|旗)(?:[一-龥]{2,}(?:市|区|县|州|盟|旗))?(?:[一-龥]{1,}?(?:路|街|巷|弄|镇|乡|村|大道|大街))?[一-龥]{0,}?\d+(?:[号栋座幢楼院单元室层房\d]{0,20})/g,
    // 路街 + 门牌号
    /[一-龥]{1,12}(?:路|街|巷|弄|大道|大街)\d+号(?:[一-龥\d]{0,8}?(?:栋|座|幢|楼|单元|室|层|房)\d*){0,2}/g,
    // 小区楼盘 + 楼栋房号，可能连着好几段（3栋502室）
    /[一-龥]{2,12}(?:小区|花园|大厦|广场|公寓|苑|府|庭|中心)(?:\d+(?:号|栋|座|幢|楼|单元|室|层|房))+/g,
  ];
  for (const pattern of patterns) {
    text = text.replace(pattern, (match) => {
      let lead = 0;
      while (lead < match.length - 2 && ADDRESS_LEAD.has(match[lead] ?? "")) lead += 1;
      return `${match.slice(0, lead)}[地址]`;
    });
  }
  return text;
}

export function deidentify(text: string): string {
  let out = text;
  out = out.replace(/(?:https?:\/\/|www\.)[^\s<>"'）)】\]]+/g, "[链接]");
  out = out.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[邮箱]");
  out = out.replace(/(?<!\d)\d{17}[\dXx](?!\d)/g, "[证件号]");
  out = out.replace(/(?<!\d)1[3-9]\d(?:[- ]?\d){8}(?!\d)/g, "[电话]");
  out = out.replace(/(?<!\d)400[- ]?\d{3}[- ]?\d{4}(?!\d)/g, "[电话]");
  out = out.replace(/(?<!\d)0\d{2,3}[- ]?\d{7,8}(?!\d)/g, "[电话]");
  out = out.replace(/(?<!\d)\d{16,19}(?!\d)/g, "[卡号]");
  out = out.replace(/微信(?:号)?\s*[:：]?\s*[A-Za-z][\w-]{5,19}/g, "[微信号]");
  out = out.replace(/QQ(?:号)?\s*[:：]?\s*\d{5,11}(?!\d)/gi, "[QQ号]");
  out = out.replace(/微博\s*[:：@]\s*@?[\w一-龥-]{2,30}/g, "[微博]");
  out = maskAddresses(out);
  out = maskNames(out);
  return out;
}
