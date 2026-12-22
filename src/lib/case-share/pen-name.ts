/**
 * 虚构笔名。词表是固定意象，不从日记里抽，也不用姓氏当人名。
 * 四位数字只用来减少撞名，不是手机号，也不是第几条记录。
 */

const LEFT = [
  "晚潮", "霜灯", "远山", "空阶", "微雨", "旧巷", "星港", "薄雾",
  "夜航", "清溪", "枫岸", "雪线", "潮声", "竹影", "云阶", "灯塔",
  "沙洲", "月台", "松风", "溪口", "帆影", "苔痕", "露台", "渔火",
  "山径", "苇荡", "晴川", "冷泉", "疏林", "平湖",
];

const RIGHT = [
  "纸船", "旧信", "回声", "短笺", "风铃", "茶烟", "窗灯", "渡口",
  "细浪", "书签", "薄冰", "南枝", "孤帆", "慢钟", "浅湾", "野渡",
  "青苔", "夜色", "残荷", "新茗", "远钟", "小舟", "白露", "归鸟",
  "深潭", "暖阁", "听雨", "拾光", "未名", "长堤",
];

export const PEN_NAME_PATTERN = /^[\u4e00-\u9fff]{2}·[\u4e00-\u9fff]{2} \d{4}$/;

function cryptoRandom(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return (buf[0] ?? 0) / 2 ** 32;
}

/** 例如「晚潮·纸船 4821」。同一台设备之后都用记住的那一个，不在这里改。 */
export function createPenName(random: () => number = cryptoRandom): string {
  const left = LEFT[Math.floor(random() * LEFT.length)] ?? LEFT[0];
  const rightIndex = Math.floor(random() * RIGHT.length);
  let right = RIGHT[rightIndex] ?? RIGHT[0];
  if (right === left) {
    right = RIGHT[(rightIndex + 1) % RIGHT.length] ?? RIGHT[1];
  }
  const digits = String(Math.floor(random() * 10000)).padStart(4, "0");
  return `${left}·${right} ${digits}`;
}
