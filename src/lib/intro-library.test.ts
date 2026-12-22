import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  builtinIntroLibrary,
  dayPromptIndex,
  memoryIntroOpenStore,
  parseIntroLibrary,
  promptForLocalDay,
  reminderBodyForTemplate,
  resetIntroOpenForTests,
  takeIntroForOpen,
} from "./intro-library";
import { localDayKey } from "./record-reminder";
import { BANNED_DISPLAY_TERMS, builtinTemplate } from "./template";

const root = fileURLToPath(new URL("../..", import.meta.url));

describe("创伤后修复 intro 库", () => {
  it("公开库能解析，条目是给用户的提示，且不含禁词", () => {
    const raw = JSON.parse(
      readFileSync(
        join(root, "public/v1/templates/personal-growth-trauma-repair/intros.json"),
        "utf8",
      ),
    ) as unknown;
    const library = parseIntroLibrary(raw);
    assert.equal(library.templateId, builtinTemplate.id);
    assert.equal(library.prompts.length, builtinIntroLibrary.prompts.length);
    assert.equal(library.prompts.length, 33);
    assert.deepEqual(
      library.prompts.slice(0, 28).map((item) => item.id),
      [
        "aftertaste",
        "who-said-what",
        "credit-taken",
        "left-out",
        "body-signal",
        "held-back",
        "rules-changed",
        "public-sting",
        "asked-too-much",
        "sleep-replay",
        "small-slight",
        "help-refused",
        "trust-shift",
        "place-avoid",
        "unfair-load",
        "silence-after",
        "old-scene",
        "boundary-crossed",
        "blame-turned",
        "alone-after",
        "promise-broken",
        "name-called",
        "work-after-hours",
        "witnessed",
        "almost-spoke",
        "safe-enough",
        "still-carrying",
        "fact-not-verdict",
      ],
    );
    assert.deepEqual(
      library.prompts.slice(28).map((item) => item.id),
      ["talked-over", "acted-fine", "compared", "unanswered-message", "thin-apology"],
    );
    const questions = [
      "今天有没有一件事，事后还在脑子里转？",
      "有没有谁说了一句话，你到现在还记得原话？",
      "有没有你做完的事，后来被说成别人的？",
      "有没有一次你本该在场，却没被叫上？",
      "今天身体有没有先紧起来：肩、胃、心跳？",
      "有没有一句你当时没说出口的话？",
      "有没有规则忽然变了，却没人提前告诉你？",
      "有没有被当众点名、比较或拿来开玩笑？",
      "有没有一次你已经撑不住，还是把事情接下来了？",
      "昨晚或今天，有没有一段对话在脑子里重播？",
      "有没有一件看起来很小、你却一直忘不掉的事？",
      "有没有一次你开口求助，得到的是推开、敷衍或反过来怪你？",
      "有没有一个你以前信得过的人，后来让你开始提防？",
      "有没有一个地方、一条消息或一个人，你今天特意躲开了？",
      "有没有活落到你头上，功劳却不在你这边？",
      "有没有一件事发生后，周围忽然都不提了？",
      "今天有没有一个声音、气味或场景，忽然把以前的事带回来？",
      "有没有人越过你已经说过的界限？",
      "有没有一次出错之后，责任被转到你身上？",
      "有没有事后只剩你一个人消化的时刻？",
      "有没有一句答应过的话后来没兑现？",
      "有没有一个称呼或评价，你听了之后整个人停住？",
      "有没有下班后还被一条消息拽回去？",
      "有没有你看见别人被那样对待，自己也跟着紧了一整天？",
      "有没有一次你准备开口，又把话咽回去了？",
      "今天有没有一小段时间，你觉得可以喘口气？",
      "有没有一件旧事，今天又被一件小事勾起来？",
      "如果只写今天发生的事实，不写谁对谁错，你会先写下哪一件？",
      "有没有一次你正在说话，被人打断或接过去？",
      "有没有一次你表面应了一声，心里却停了很久？",
      "有没有一次你被拿来和别人比？",
      "有没有一条你发出去的消息，迟迟没有回音？",
      "有没有一句道歉，听完你仍觉得事情没被说清楚？",
    ];
    assert.deepEqual(
      library.prompts.map((item) => item.question),
      questions,
    );
    const uniqueQuestions = new Set(library.prompts.map((item) => item.question));
    assert.equal(uniqueQuestions.size, library.prompts.length);
    const ids = new Set(library.prompts.map((item) => item.id));
    assert.equal(ids.size, library.prompts.length);
    for (const prompt of library.prompts) {
      assert.ok(prompt.question.length >= 8);
      assert.equal(prompt.question.endsWith("？"), true);
      if (prompt.hint) assert.equal(prompt.question.includes(prompt.hint), false);
      for (const term of BANNED_DISPLAY_TERMS) {
        assert.equal(prompt.question.includes(term), false);
        assert.equal((prompt.hint ?? "").includes(term), false);
      }
    }
    assert.equal(library.prompts[0]?.hint, "把当时的场面写下来就好。");
    assert.equal(library.prompts[27]?.hint, undefined);
  });

  it("坏库不通过", () => {
    assert.throws(() => parseIntroLibrary({ schemaVersion: 1, templateId: "x", prompts: [] }));
    assert.throws(() =>
      parseIntroLibrary({
        schemaVersion: 1,
        templateId: "x",
        prompts: [{ id: "a", question: "这里保证治愈。" }],
      }),
    );
  });

  it("当天第一次打开与当天通知用同一条，再次打开换下一条", () => {
    resetIntroOpenForTests();
    const store = memoryIntroOpenStore();
    const morning = new Date(2026, 11, 22, 9, 10, 0);
    const later = new Date(2026, 11, 22, 18, 40, 0);
    const nextDay = new Date(2026, 11, 23, 10, 0, 0);
    const first = takeIntroForOpen(builtinTemplate, { now: morning, store });
    const dayPrompt = promptForLocalDay(builtinIntroLibrary, morning);
    const dayText = dayPrompt.question;
    assert.equal(first, dayText);
    assert.equal(first.includes("？"), true);
    if (dayPrompt.hint) assert.equal(first.includes(dayPrompt.hint), false);
    assert.equal(reminderBodyForTemplate(builtinTemplate, later), dayText);
    assert.equal(reminderBodyForTemplate(builtinTemplate, later).includes("写下"), false);
    assert.equal(
      reminderBodyForTemplate(builtinTemplate, morning),
      reminderBodyForTemplate(builtinTemplate, later),
    );

    const second = takeIntroForOpen(builtinTemplate, { now: later, store, resume: true });
    assert.notEqual(second, first);
    assert.equal(builtinIntroLibrary.prompts.some((item) => item.question === second), true);
    assert.equal(
      builtinIntroLibrary.prompts.some((item) => item.hint && second.includes(item.hint)),
      false,
    );

    const nextFirst = takeIntroForOpen(builtinTemplate, { now: nextDay, store });
    assert.equal(nextFirst, promptForLocalDay(builtinIntroLibrary, nextDay).question);
    assert.equal(localDayKey(nextDay), "2026-12-23");
  });

  it("日期下标落在库长度内，相邻两天可以不同", () => {
    const length = builtinIntroLibrary.prompts.length;
    assert.equal(length, 33);
    const a = dayPromptIndex("2026-12-22", length);
    const b = dayPromptIndex("2026-12-23", length);
    assert.ok(a >= 0 && a < length);
    assert.ok(b >= 0 && b < length);
    if (length > 1) assert.notEqual(a, b);
    assert.equal(dayPromptIndex("2026-12-22", 28) === a, false);
  });

  it("没有 intro 库的模板仍用自己的固定 intro 和通知正文", () => {
    const other = {
      ...builtinTemplate,
      id: "other-template",
      record: { ...builtinTemplate.record, intro: "另一套开场。" },
    };
    const store = memoryIntroOpenStore();
    assert.equal(takeIntroForOpen(other, { store, now: new Date(2026, 11, 22, 12) }), "另一套开场。");
    assert.equal(
      reminderBodyForTemplate(other, new Date(2026, 11, 22, 12)),
      builtinTemplate.recordReminder?.body,
    );
  });

  it("网页与原生通知调度都从同一 intro 库取正文", () => {
    const page = readFileSync(join(root, "src/components/record-page.tsx"), "utf8");
    const native = readFileSync(join(root, "src/lib/record-reminder.native.ts"), "utf8");
    const builtin = readFileSync(join(root, "src/lib/template.ts"), "utf8");
    assert.equal(page.includes("takeIntroForOpen"), true);
    assert.equal(native.includes("reminderBodyForTemplate"), true);
    assert.equal(builtin.includes("personal-growth-trauma-repair/2026-12-03.json"), true);
    assert.equal(
      readFileSync(join(root, "src/lib/intro-library.ts"), "utf8").includes(
        "personal-growth-trauma-repair/intros.json",
      ),
      true,
    );
  });

  it("写到一半时再次打开不换当前 intro", () => {
    const store = memoryIntroOpenStore();
    const now = new Date(2026, 11, 22, 11, 0, 0);
    const first = takeIntroForOpen(builtinTemplate, { now, store });
    const session = {
      getItem(key: string) {
        if (key === "silent-friend-draft") return "还没写完的一句";
        return null;
      },
    };
    const kept = takeIntroForOpen(builtinTemplate, {
      now,
      store,
      resume: true,
      session,
    });
    assert.equal(kept, first);
    assert.equal(kept.endsWith("？"), true);
  });
});
