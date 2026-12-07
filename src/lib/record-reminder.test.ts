import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  allowedMinuteRanges,
  isInQuietHours,
  localDayKey,
  memoryFireDayStore,
  nextSchedulableReminderAt,
  pickNextReminderAt,
  reachedDailyCap,
} from "./record-reminder";
import type { RecordReminder } from "./template";

const reminder: RecordReminder = {
  enabled: true,
  maxPerDay: 1,
  quietHoursStartHour: 23,
  quietHoursEndHour: 9,
  title: "写一条记录？",
  body: "想记的时候写一笔就好。",
};

describe("recordReminder 频控与免打扰", () => {
  it("23:00–9:00 为免打扰，9:00–23:00 可提示", () => {
    assert.equal(isInQuietHours(new Date(2026, 10, 27, 23, 0), 23, 9), true);
    assert.equal(isInQuietHours(new Date(2026, 10, 27, 8, 59), 23, 9), true);
    assert.equal(isInQuietHours(new Date(2026, 10, 27, 9, 0), 23, 9), false);
    assert.equal(isInQuietHours(new Date(2026, 10, 27, 22, 59), 23, 9), false);
  });

  it("允许窗口是 9:00 到 23:00", () => {
    assert.deepEqual(allowedMinuteRanges(23, 9), [{ fromMinute: 9 * 60, toMinute: 23 * 60 }]);
  });

  it("不定时落点不进免打扰", () => {
    const now = new Date(2026, 10, 27, 10, 0, 0);
    for (let i = 0; i < 40; i += 1) {
      const at = pickNextReminderAt(reminder, now, () => i / 40);
      assert.ok(at);
      assert.equal(isInQuietHours(at, 23, 9), false);
      assert.ok(at.getTime() > now.getTime());
    }
  });

  it("免打扰时段内则约到之后的允许窗口", () => {
    const now = new Date(2026, 10, 27, 23, 30, 0);
    const at = pickNextReminderAt(reminder, now, () => 0);
    assert.ok(at);
    assert.equal(at.getDate(), 28);
    assert.equal(at.getHours(), 9);
    assert.equal(at.getMinutes(), 0);
  });

  it("同一天已提醒过则次日再约", () => {
    const store = memoryFireDayStore();
    const now = new Date(2026, 10, 27, 15, 0, 0);
    store.setLastFireDay(localDayKey(now));
    assert.equal(reachedDailyCap(reminder, store.getLastFireDay(), now), true);
    const at = nextSchedulableReminderAt(reminder, store, now, () => 0);
    assert.ok(at);
    assert.equal(localDayKey(at), "2026-11-28");
    assert.equal(isInQuietHours(at, 23, 9), false);
  });

  it("关闭时不调度", () => {
    const store = memoryFireDayStore();
    assert.equal(
      nextSchedulableReminderAt({ ...reminder, enabled: false }, store, new Date(2026, 10, 27, 12)),
      null,
    );
  });
});
