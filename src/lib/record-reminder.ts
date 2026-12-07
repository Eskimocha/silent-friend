import type { RecordReminder } from "./template";

/** 本地通知固定 id；取消/改约时复用。 */
export const RECORD_REMINDER_NOTIFICATION_ID = 81427;

export type ReminderFireDayStore = {
  getLastFireDay(): string | null;
  setLastFireDay(day: string): void;
};

/** 本地日历日 YYYY-MM-DD（用户时区）。 */
export function localDayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * 免打扰 [startHour, endHour)，可跨午夜。
 * start=23 end=9 → 23:00 起至 9:00 前为静默。
 */
export function isInQuietHours(
  date: Date,
  startHour: number,
  endHour: number,
): boolean {
  const hour = date.getHours();
  if (startHour === endHour) return false;
  if (startHour < endHour) {
    return hour >= startHour && hour < endHour;
  }
  return hour >= startHour || hour < endHour;
}

/** 当天可提示的分钟区间（不含免打扰），按本地时区。 */
export function allowedMinuteRanges(
  startQuiet: number,
  endQuiet: number,
): Array<{ fromMinute: number; toMinute: number }> {
  const day = 24 * 60;
  if (startQuiet === endQuiet) {
    return [{ fromMinute: 0, toMinute: day }];
  }
  const quietStart = startQuiet * 60;
  const quietEnd = endQuiet * 60;
  if (startQuiet < endQuiet) {
    // 静默在白天中间：可提示 = 日初→静默前 + 静默后→日末
    const ranges: Array<{ fromMinute: number; toMinute: number }> = [];
    if (quietStart > 0) ranges.push({ fromMinute: 0, toMinute: quietStart });
    if (quietEnd < day) ranges.push({ fromMinute: quietEnd, toMinute: day });
    return ranges;
  }
  // 跨午夜静默：可提示 = endQuiet → startQuiet（如 9:00–23:00）
  return [{ fromMinute: quietEnd, toMinute: quietStart }];
}

function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

function atLocalMinutes(base: Date, minuteOfDay: number): Date {
  const next = new Date(base);
  next.setHours(0, 0, 0, 0);
  next.setMinutes(minuteOfDay);
  return next;
}

/**
 * 在「此刻之后」的允许窗口里挑一个不定时时刻。
 * maxPerDay 已在调用方用本地日计数约束；此处只负责落在免打扰外。
 */
export function pickNextReminderAt(
  reminder: Pick<RecordReminder, "quietHoursStartHour" | "quietHoursEndHour">,
  now: Date = new Date(),
  random: () => number = Math.random,
): Date | null {
  const ranges = allowedMinuteRanges(
    reminder.quietHoursStartHour,
    reminder.quietHoursEndHour,
  );
  if (ranges.length === 0) return null;

  for (let dayOffset = 0; dayOffset < 3; dayOffset += 1) {
    const dayBase = new Date(now);
    dayBase.setDate(now.getDate() + dayOffset);
    dayBase.setHours(0, 0, 0, 0);
    const nowMinute = dayOffset === 0 ? minutesOfDay(now) + 1 : 0;

    const candidates: Array<{ from: number; to: number }> = [];
    for (const range of ranges) {
      const from = Math.max(range.fromMinute, nowMinute);
      const to = range.toMinute;
      if (from < to) candidates.push({ from, to });
    }
    if (candidates.length === 0) continue;

    const total = candidates.reduce((sum, c) => sum + (c.to - c.from), 0);
    let ticket = Math.floor(random() * total);
    for (const c of candidates) {
      const span = c.to - c.from;
      if (ticket < span) {
        return atLocalMinutes(dayBase, c.from + ticket);
      }
      ticket -= span;
    }
  }
  return null;
}

/** 今天是否已达到模板规定的提醒上限。 */
export function reachedDailyCap(
  reminder: Pick<RecordReminder, "maxPerDay">,
  lastFireDay: string | null,
  now: Date = new Date(),
): boolean {
  if (reminder.maxPerDay < 1) return true;
  if (!lastFireDay) return false;
  // 产品 maxPerDay=1：同一本地日已响过则不再约。
  if (reminder.maxPerDay === 1) {
    return lastFireDay === localDayKey(now);
  }
  return lastFireDay === localDayKey(now);
}

export function memoryFireDayStore(): ReminderFireDayStore {
  let day: string | null = null;
  return {
    getLastFireDay: () => day,
    setLastFireDay: (value) => {
      day = value;
    },
  };
}

const STORAGE_KEY = "silent-friend.recordReminder.lastFireDay";

export function localStorageFireDayStore(
  storage: Pick<Storage, "getItem" | "setItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): ReminderFireDayStore {
  return {
    getLastFireDay() {
      if (!storage) return null;
      try {
        return storage.getItem(STORAGE_KEY);
      } catch {
        return null;
      }
    },
    setLastFireDay(day: string) {
      if (!storage) return;
      try {
        storage.setItem(STORAGE_KEY, day);
      } catch {
        // 存不住就不记，下次仍可能多约一次，可接受。
      }
    },
  };
}

/** 根据模板算出下一次应调度的时间；已达日上限则顺延到次日允许窗口。 */
export function nextSchedulableReminderAt(
  reminder: RecordReminder,
  store: ReminderFireDayStore,
  now: Date = new Date(),
  random: () => number = Math.random,
): Date | null {
  if (!reminder.enabled) return null;
  let probe = new Date(now);
  if (reachedDailyCap(reminder, store.getLastFireDay(), probe)) {
    probe = new Date(probe);
    probe.setDate(probe.getDate() + 1);
    probe.setHours(0, 0, 0, 0);
  }
  return pickNextReminderAt(reminder, probe, random);
}
