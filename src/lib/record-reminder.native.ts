import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { RecordReminder, Template } from "./template";
import { reminderBodyForTemplate } from "./intro-library";
import {
  RECORD_REMINDER_NOTIFICATION_ID,
  localDayKey,
  localStorageFireDayStore,
  nextSchedulableReminderAt,
  type ReminderFireDayStore,
} from "./record-reminder";

const SCHEDULED_DAY_KEY = "silent-friend.recordReminder.scheduledFireDay";
/** 日历日只尝试同步一次，避免 template effect / 重挂反复 schedule。 */
const SYNC_ATTEMPT_DAY_KEY = "silent-friend.recordReminder.syncAttemptDay";

export type ReminderSyncResult =
  | "skipped"
  | "cleared"
  | "scheduled"
  | "kept"
  | "denied"
  | "failed"
  | "deferred";

export type ReminderSyncOptions = {
  /** 通知已触发后的再约，忽略「一天一次」闸门。 */
  force?: boolean;
  /** 仅在用户明确关掉提醒/换模板时才 cancel；首启与失焦同步默认不 cancel。 */
  allowCancel?: boolean;
};

function readScheduledDay(): string | null {
  try {
    return localStorage.getItem(SCHEDULED_DAY_KEY);
  } catch {
    return null;
  }
}

function writeScheduledDay(day: string | null) {
  try {
    if (day === null) localStorage.removeItem(SCHEDULED_DAY_KEY);
    else localStorage.setItem(SCHEDULED_DAY_KEY, day);
  } catch {
    // 忽略
  }
}

function readSyncAttemptDay(): string | null {
  try {
    return localStorage.getItem(SYNC_ATTEMPT_DAY_KEY);
  } catch {
    return null;
  }
}

function writeSyncAttemptDay(day: string) {
  try {
    localStorage.setItem(SYNC_ATTEMPT_DAY_KEY, day);
  } catch {
    // 忽略
  }
}

function isTypingNow(): boolean {
  if (typeof document === "undefined") return false;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return false;
  return active.tagName === "TEXTAREA" || active.tagName === "INPUT" || active.isContentEditable;
}

async function pendingReminder(): Promise<{
  body?: string;
  extra?: { fireDay?: string };
} | null> {
  try {
    const pending = await LocalNotifications.getPending();
    return pending.notifications.find((item) => item.id === RECORD_REMINDER_NOTIFICATION_ID) ?? null;
  } catch (error) {
    console.warn("record reminder getPending failed", error);
    return null;
  }
}

async function hasPendingReminder(): Promise<boolean> {
  return (await pendingReminder()) !== null;
}

function dateFromDayKey(day: string, fallback: Date): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return fallback;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0);
}

async function cancelReminder(): Promise<void> {
  try {
    await LocalNotifications.cancel({
      notifications: [{ id: RECORD_REMINDER_NOTIFICATION_ID }],
    });
  } catch (error) {
    console.warn("record reminder cancel failed", error);
  }
}

/**
 * 在 Capacitor 原生壳里按模板调度本地通知。
 * 首启/输入中不要调用；由失焦或换模板显式触发。
 * 失败只打日志，不抛到 UI。
 */
export async function syncNativeRecordReminder(
  reminder: RecordReminder | undefined | null,
  store: ReminderFireDayStore = localStorageFireDayStore(),
  now: Date = new Date(),
  options: ReminderSyncOptions = {},
  template?: Pick<Template, "id" | "record" | "recordReminder"> | null,
): Promise<ReminderSyncResult> {
  if (!Capacitor.isNativePlatform()) return "skipped";

  // 输入中绝不碰通知 API（含 cancel / schedule / 权限框）。
  if (isTypingNow() && !options.force) return "deferred";

  try {
    if (!reminder?.enabled) {
      if (!options.allowCancel) return "skipped";
      await cancelReminder();
      writeScheduledDay(null);
      return "cleared";
    }

    const today = localDayKey(now);
    if (!options.force && readSyncAttemptDay() === today) {
      if (!template) return "kept";
      const existing = await pendingReminder();
      if (!existing) return "kept";
      const fireDay =
        (typeof existing.extra?.fireDay === "string" && existing.extra.fireDay) ||
        readScheduledDay() ||
        today;
      if (existing.body === reminderBodyForTemplate(template, dateFromDayKey(fireDay, now))) {
        return "kept";
      }
    }

    let status: string;
    try {
      const permission = await LocalNotifications.checkPermissions();
      status = permission.display;
      if (status !== "granted") {
        if (isTypingNow()) return "deferred";
        const asked = await LocalNotifications.requestPermissions();
        status = asked.display;
      }
    } catch (error) {
      console.warn("record reminder permission check failed", error);
      return "failed";
    }
    if (status !== "granted") {
      writeSyncAttemptDay(today);
      return "denied";
    }

    if (Capacitor.getPlatform() === "android") {
      try {
        await LocalNotifications.createChannel({
          id: "record-reminder",
          name: "记录提醒",
          description: "不定时提醒写一条记录",
          importance: 4,
          visibility: 1,
        });
      } catch {
        // 重复创建可忽略
      }
    }

    const pending = await hasPendingReminder();
    const scheduledDay = readScheduledDay();
    if (!pending && scheduledDay && scheduledDay <= today && store.getLastFireDay() !== scheduledDay) {
      store.setLastFireDay(scheduledDay);
      writeScheduledDay(null);
    }

    const existing = await pendingReminder();
    if (existing) {
      const fireDay =
        (typeof existing.extra?.fireDay === "string" && existing.extra.fireDay) ||
        readScheduledDay() ||
        today;
      const expectedBody = template
        ? reminderBodyForTemplate(template, dateFromDayKey(fireDay, now))
        : reminder.body;
      if (!template || existing.body === expectedBody) {
        writeSyncAttemptDay(today);
        return "kept";
      }
      await cancelReminder();
      writeScheduledDay(null);
    }

    const at = nextSchedulableReminderAt(reminder, store, now);
    if (!at) {
      writeSyncAttemptDay(today);
      return "cleared";
    }

    try {
      await LocalNotifications.schedule({
        notifications: [
          {
            id: RECORD_REMINDER_NOTIFICATION_ID,
            title: reminder.title,
            body: template
              ? reminderBodyForTemplate(template, at)
              : reminder.body,
            schedule: { at, allowWhileIdle: true },
            ...(Capacitor.getPlatform() === "android"
              ? { channelId: "record-reminder" }
              : {}),
            extra: {
              kind: "recordReminder",
              fireDay: localDayKey(at),
            },
          },
        ],
      });
    } catch (error) {
      console.warn("record reminder schedule failed", error);
      writeSyncAttemptDay(today);
      return "failed";
    }
    writeScheduledDay(localDayKey(at));
    writeSyncAttemptDay(today);
    return "scheduled";
  } catch (error) {
    console.warn("record reminder sync failed", error);
    return "failed";
  }
}

/** 通知送达或用户点开后记入当日已提醒，并按模板再约下一次。 */
export async function markRecordReminderFired(
  reminder: RecordReminder | undefined | null,
  store: ReminderFireDayStore = localStorageFireDayStore(),
  now: Date = new Date(),
  template?: Pick<Template, "id" | "record" | "recordReminder"> | null,
): Promise<void> {
  try {
    store.setLastFireDay(localDayKey(now));
    writeScheduledDay(null);
    await cancelReminder();
    await syncNativeRecordReminder(reminder, store, now, { force: true, allowCancel: true }, template);
  } catch (error) {
    console.warn("record reminder mark fired failed", error);
  }
}

export async function listenRecordReminderActions(
  getReminder: () => RecordReminder | undefined | null,
  getTemplate?: () => Pick<Template, "id" | "record" | "recordReminder"> | null,
): Promise<() => void> {
  if (!Capacitor.isNativePlatform()) return () => undefined;

  try {
    const received = await LocalNotifications.addListener(
      "localNotificationReceived",
      (notification) => {
        if (notification.id !== RECORD_REMINDER_NOTIFICATION_ID) return;
        void markRecordReminderFired(getReminder(), undefined, new Date(), getTemplate?.() ?? null);
      },
    );
    const action = await LocalNotifications.addListener(
      "localNotificationActionPerformed",
      (event) => {
        if (event.notification.id !== RECORD_REMINDER_NOTIFICATION_ID) return;
        void markRecordReminderFired(getReminder(), undefined, new Date(), getTemplate?.() ?? null);
      },
    );

    return () => {
      void received.remove();
      void action.remove();
    };
  } catch (error) {
    console.warn("record reminder listen failed", error);
    return () => undefined;
  }
}
