import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { REFINE_CONTRACT, refineLocal, type Refiner } from "./refine";
import { replyEmotion } from "./examples";
import {
  acceptRefinement,
  buildInferenceContract,
  composeSilenceReply,
  generateReply,
  heardBrief,
  isContentEcho,
  polishTemplateText,
  readInferredEmotion,
  replyVerb,
} from "./reply";
import { builtinTemplate, type Template } from "./template";

function assertSilence(
  reply: { replyText: string },
  userText: string,
  template: Template = builtinTemplate,
) {
  assert.equal(reply.replyText, composeSilenceReply(userText, template));
  const lines = reply.replyText.split("\n");
  assert.equal(lines.length, 2);
  assert.equal(lines[0].endsWith("，"), true);
  assert.equal(/[。！？，、；：,.!?;]{2}$/u.test(lines[0]), false);
  assert.equal(lines[1].startsWith("我……"), true);
  assert.equal(lines[1].includes("对不起"), true);
  assert.equal(reply.replyText.includes(template.record.verdictUnsuitable), true);
  assert.equal(replyEmotion(reply.replyText), null);
}

const SKETCH =
  "周会排名又是最后。新领导看我的眼神就两秒。我中午没出去，在工位把便当吃完了。";

function withReply(reply: Partial<Template["reply"]>): Template {
  return { ...builtinTemplate, reply: { ...builtinTemplate.reply, ...reply } };
}

const reasoned: Refiner = async (task) => {
  assert.equal(task.text.includes("你没有写下感受"), false);
  return [
    `你写下的是：${task.text}`,
    "这里听出来的是愤怒。",
    "就你写下的这些，有愤怒说得通。",
  ].join("\n");
};

describe("精炼接口", () => {
  it("契约要求每次推理，不靠感受词停住，并拦住抢功劳", () => {
    assert.match(REFINE_CONTRACT, /事情本身/);
    assert.match(REFINE_CONTRACT, /不要等句子里出现感受词/);
    assert.match(REFINE_CONTRACT, /对方把奖金给我/);
    const contract = buildInferenceContract();
    assert.match(contract, /心里的感受/);
    assert.match(contract, /一个词/);
    assert.equal(contract.includes("愤怒"), false);
    assert.equal(contract.includes("不另起名字"), false);
  });

  it("没有浏览器时不跑模型，也不发请求", async () => {
    const original = globalThis.fetch;
    let called = false;
    globalThis.fetch = () => {
      called = true;
      throw new Error("不应发请求");
    };
    try {
      await assert.rejects(refineLocal({ kind: "record", text: "你好", contract: REFINE_CONTRACT }));
      assert.equal(called, false);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("回应", () => {
  it("每次把原文交给模型，模型说词、模板的句子上屏", async () => {
    let seen = "";
    const reply = await generateReply(SKETCH, builtinTemplate, async (task) => {
      seen = task.text;
      return reasoned(task);
    });
    assert.equal(seen, SKETCH);
    assert.equal(reply.kind, "restatement");
    assert.equal(reply.replyText.includes("周会排名又是最后"), true);
    assert.equal(reply.replyText.includes("这里听出来的是愤怒。"), false);
    assert.equal(
      reply.replyText.includes("到了愤怒，就你写下的这些，有愤怒说得通，谢谢你的倾述。"),
      true,
    );
    assert.equal(reply.replyText.includes("这里用"), false);
    assert.equal(reply.replyText.split("\n").length, 2);
  });

  it("回应里不出现建议或电话", async () => {
    const reply = await generateReply(SKETCH, builtinTemplate, reasoned);
    assert.equal(reply.replyText.includes("建议"), false);
    assert.equal(reply.replyText.includes("电话"), false);
  });

  it("同一件事已被纠正过：直接用纠正后的词，不再问模型", async () => {
    const text = "你找到了一个客户问题的解决方案，结果A居然把过程整理成一份PPT拿去跟领导汇报，获得了领导赏识。";
    let asked = false;
    const reply = await generateReply(
      text,
      builtinTemplate,
      async () => {
        asked = true;
        throw new Error("不该再问模型");
      },
      [[text, "愤怒"]],
    );
    assert.equal(asked, false);
    assert.equal(reply.replyText.includes("到了愤怒，就你写下的这些，有愤怒说得通，谢谢你的倾述。"), true);
    assert.equal(reply.replyText.split("\n").length, 2);
  });

  it("标点空白不同也算同一件事", async () => {
    const reply = await generateReply(
      "他又把功劳抢走了",
      builtinTemplate,
      async () => {
        throw new Error("不该再问模型");
      },
      [["他又把功劳抢走了。", "委屈"]],
    );
    assert.equal(reply.replyText.includes("到了委屈，就你写下的这些，有委屈说得通，谢谢你的倾述。"), true);
  });

  it("只是相近不算同一件，仍交给模型", async () => {
    let asked = false;
    await generateReply(
      "他这次又把功劳抢走了。",
      builtinTemplate,
      async (task) => {
        asked = true;
        assert.deepEqual(task.examples, [["他又把功劳抢走了。", "委屈"]]);
        return "委屈";
      },
      [["他又把功劳抢走了。", "委屈"]],
    );
    assert.equal(asked, true);
  });

  it("求助词命中时用模板求助句并附渠道，不再交给模型", async () => {
    let called = false;
    const reply = await generateReply("谁能帮我。电梯在十八层停了很久。", builtinTemplate, async () => {
      called = true;
      return "愤怒";
    });
    assert.equal(called, false);
    assert.equal(reply.helpMatched, true);
    assert.equal(reply.kind, "restatement");
    assert.equal(reply.replyText.includes("你写下需要帮助"), true);
    assert.equal(reply.replyText.includes("12356"), true);
    assert.equal(reply.replyText.includes("电梯在十八层停了很久"), false);
  });

  it("排名词不再用来丢掉那一句", async () => {
    const template = withReply({ rankTerms: ["排名"] });
    const text = "周会排名又是最后。";
    const reply = await generateReply(text, template, reasoned);
    assert.notEqual(reply.replyText, text);
    assert.equal(reply.replyText.includes("周会排名又是最后"), true);
  });

  it("没写感受词也把原文交给模型推理", async () => {
    const text = "我的主管给我穿小鞋，还让一个低职级员工指挥我。";
    let seen = "";
    const reply = await generateReply(text, builtinTemplate, async (task) => {
      seen = task.text;
      return [
        "你写下主管给你穿小鞋，还让一个低职级员工指挥你。",
        "这里听出来的是愤怒。",
        "就你写下的这些，有愤怒说得通。",
      ].join("\n");
    });
    assert.equal(seen, text);
    assert.equal(reply.replyText.includes("穿小鞋"), true);
    assert.equal(reply.replyText.includes("愤怒"), true);
    assert.equal(reply.replyText.includes("不另起名字"), false);
  });

  it("模型只给出情绪词时，用这个词组成两句，事实仍是原文", async () => {
    const text = "我的主管给我穿小鞋，还让一个低职级员工指挥我。";
    const reply = await generateReply(text, builtinTemplate, async () => "愤怒");
    assert.equal(reply.replyText.includes("穿小鞋"), true);
    assert.equal(reply.replyText.includes("低职级"), true);
    assert.equal(reply.replyText.includes("到了愤怒，"), true);
    assert.equal(reply.replyText.includes("有愤怒说得通，谢谢你的倾述。"), true);
    assert.equal(reply.replyText.includes("不另起名字"), false);
    assert.equal(reply.replyText.includes("你没有写下感受"), false);
  });

  it("关怀备至听出欣慰，不标愤怒", async () => {
    const text = "他对我关怀备至。";
    const reply = await generateReply(text, builtinTemplate, async () => "欣慰");
    assert.equal(reply.replyText.includes("关怀备至"), true);
    assert.equal(reply.replyText.includes("到了欣慰，"), true);
    assert.equal(reply.replyText.includes("有欣慰说得通"), true);
    assert.equal(reply.replyText.includes("愤怒"), false);
  });

  it("表扬听出开心，不标愤怒", async () => {
    const reply = await generateReply("他表扬了我。", builtinTemplate, async () => "开心");
    assert.equal(reply.replyText.includes("他表扬了你"), true);
    assert.equal(reply.replyText.includes("到了开心，"), true);
    assert.equal(reply.replyText.includes("愤怒"), false);
  });

  it("模板里没有的情绪词也收，失落照常入句", async () => {
    const reply = await generateReply("周会排名又是最后。", builtinTemplate, async () => "失落");
    assert.equal(reply.replyText.includes("周会排名又是最后"), true);
    assert.equal(reply.replyText.includes("到了失落，"), true);
  });

  it("模型复述事情而不说感受时，沉默保留「你写下…，我……」并致歉", async () => {
    const aText = "他又把功劳抢走了。";
    const bText = "她还记得我的生日。";
    const cText = "他跟我表白了。";
    const a = await generateReply(aText, builtinTemplate, async () => "抢走");
    const b = await generateReply(bText, builtinTemplate, async () => "记得");
    const c = await generateReply(cText, builtinTemplate, async () => "表白");
    assertSilence(a, aText);
    assertSilence(b, bText);
    assertSilence(c, cText);
  });

  it("先复述事情词、后来又捞到情绪词：视为分不清，沉默并致歉", async () => {
    const text = "她忽视我的感受。";
    const attempts: number[] = [];
    const reply = await generateReply(text, builtinTemplate, async (task) => {
      attempts.push(task.attempt ?? -1);
      return (task.attempt ?? 0) < 2 ? "忽视" : "委屈";
    });
    assert.deepEqual(attempts, [0, 1, 2]);
    assertSilence(reply, text);
  });

  it("沉默：brief 去掉尾标点，歉意与我……同一行；句式来自模板", async () => {
    const text = "总部空降的这个领导真是令人无语，";
    const reply = composeSilenceReply(text, builtinTemplate);
    assert.equal(
      reply,
      [
        "你写下总部空降的这个领导真是令人无语，",
        `我……对不起，我无法准确理解这种情绪，你可以点「${builtinTemplate.record.verdictUnsuitable}」备注一下吗？`,
      ].join("\n"),
    );
    assert.equal(reply.includes("无语，，"), false);
    assert.equal(replyEmotion(reply), null);

    const custom = withReply({
      silence: {
        summary: "这一份写下的是{brief}，",
        response: "我……对不起，这一份请点「{verdictUnsuitable}」备注。",
      },
    });
    assert.equal(
      composeSilenceReply(text, custom),
      [
        "这一份写下的是总部空降的这个领导真是令人无语，",
        `我……对不起，这一份请点「${custom.record.verdictUnsuitable}」备注。`,
      ].join("\n"),
    );
  });

  it("骂工作是垃圾：先复述垃圾、再幻觉感动或委屈，沉默并致歉", async () => {
    const text = "这份工作简直垃圾";
    assert.equal(isContentEcho("垃圾", builtinTemplate, text), true);
    assert.equal(readInferredEmotion("感动", builtinTemplate, text), "感动");

    const moved = await generateReply(text, builtinTemplate, async (task) => {
      if ((task.attempt ?? 0) === 0) return "垃圾";
      return "感动";
    });
    assertSilence(moved, text);
    assert.equal(moved.replyText.startsWith("你写下这份工作简直垃圾，\n我……对不起，"), true);

    const wronged = await generateReply(text, builtinTemplate, async (task) => {
      const outputs = ["垃圾", "委屈", "愤怒"];
      return outputs[task.attempt ?? 0] ?? "愤怒";
    });
    assertSilence(wronged, text);
  });

  it("第一次就直接说出感受词：不受后面规则影响", async () => {
    const reply = await generateReply("她忽视我的感受。", builtinTemplate, async () => "委屈");
    assert.equal(reply.replyText.includes("到了委屈，"), true);
    assert.equal(reply.replyText.includes("有委屈说得通"), true);
  });

  it("复述的不是原文子串时，第三次候选问出的感受词仍可组成回应", async () => {
    // 「被坑」不是「被队友坑了，火大」的连续子串，不算内容复述。
    const attempts: number[] = [];
    const reply = await generateReply("被队友坑了，火大", builtinTemplate, async (task) => {
      attempts.push(task.attempt ?? -1);
      return (task.attempt ?? 0) < 2 ? "被坑" : "愤怒";
    });
    assert.deepEqual(attempts, [0, 1, 2]);
    assert.equal(reply.replyText.includes("到了愤怒，"), true);
  });

  it("三次都复述关键词读不出感受时，沉默并致歉，不问第四次封闭六选", async () => {
    const text = "我老板给我的都是垃圾工作";
    const attempts: number[] = [];
    const reply = await generateReply(text, builtinTemplate, async (task) => {
      attempts.push(task.attempt ?? -1);
      return "垃圾";
    });
    assert.deepEqual(attempts, [0, 1, 2]);
    assert.equal(reply.kind, "restatement");
    assertSilence(reply, text);
  });

  it("三次都认不出感受词就沉默，正好问三次", async () => {
    const text = "她忽视我的感受。";
    let called = 0;
    const reply = await generateReply(text, builtinTemplate, async () => {
      called += 1;
      return "忽视";
    });
    assert.equal(called, 3);
    assertSilence(reply, text);
  });
  it("爱慕的话听出喜欢，不再没有回应", async () => {
    const reply = await generateReply("她说：我喜欢你", builtinTemplate, async () => "喜欢");
    assert.equal(reply.replyText.includes("她说：我喜欢你"), true);
    assert.equal(reply.replyText.includes("到了喜欢，"), true);
    assert.equal(reply.replyText.includes("有喜欢说得通"), true);
    assert.equal(reply.replyText.includes("欣慰"), false);
  });

  it("复述时原话里的「我」不改写成「你」", async () => {
    assert.equal(heardBrief("她说：我喜欢你"), "她说：我喜欢你");
    assert.equal(heardBrief("我说：我不想干了"), "你说：我不想干了");
    assert.equal(heardBrief("他说「我在乎你」。"), "他说「我在乎你」");
    assert.equal(heardBrief("我很害怕明天的谈话。"), "你很害怕明天的谈话");
  });

  it("辱骂的话不说成欣慰", async () => {
    const text = "他最喜欢对你说的几句话是：你是SB吗，你脑子有泡吗，你脑残吗。";
    const reply = await generateReply(text, builtinTemplate, async () => "委屈");
    assert.equal(reply.replyText.includes("到了委屈，"), true);
    assert.equal(reply.replyText.includes("欣慰"), false);
    assert.equal(reply.replyText.includes("开心"), false);
  });

  it("用户写下委屈时保留原词", async () => {
    const reply = await generateReply("这件事让我委屈。", builtinTemplate, async () => "委屈");
    assert.equal(reply.replyText.includes("到了委屈，"), true);
    assert.equal(reply.replyText.includes("有委屈说得通"), true);
    assert.equal(reply.replyText.includes("愤怒"), false);
  });

  it("模型发明的羞耻，在原文没有这个词时不用，改沉默", async () => {
    const text = "会开完了。";
    const reply = await generateReply(text, builtinTemplate, async () => "羞耻");
    assertSilence(reply, text);
    assert.equal(readInferredEmotion("害怕", builtinTemplate, text), "恐惧");
  });

  it("模型推断的委屈也收，句子不说成「你写下的感受」", async () => {
    assert.equal(readInferredEmotion("委屈", builtinTemplate, "会开完了。"), "委屈");
    const reply = await generateReply("会开完了。", builtinTemplate, async () => "委屈");
    assert.equal(reply.replyText.includes("到了委屈，"), true);
    assert.equal(reply.replyText.includes("你写下的感受"), false);
  });

  it("模型说出对方把奖金给我时，读不出感受则沉默", async () => {
    const text = "对方抢功劳。奖金名单上没有我。";
    const reply = await generateReply(text, builtinTemplate, async () => "对方把奖金给我。");
    assertSilence(reply, text);
    assert.equal(acceptRefinement(text, "对方把奖金给我。"), text);
  });

  it("模型添上建议时，读不出感受则沉默，不上屏建议", async () => {
    const text = "会开完了。";
    const reply = await generateReply(text, builtinTemplate, async () => "会开完了。建议你休息。");
    assertSilence(reply, text);
    assert.equal(reply.replyText.includes("建议"), false);
  });

  it("模型若只交回原文或僵硬的那句，读不出感受则沉默", async () => {
    const a = await generateReply(SKETCH, builtinTemplate, async () => SKETCH);
    const bText = "会开完了。";
    const b = await generateReply(bText, builtinTemplate, async () => "你没有写下感受，这里不另起名字。");
    assertSilence(a, SKETCH);
    assertSilence(b, bText);
  });

  it("危机两句来自模板并附渠道，且不再精炼", async () => {
    const template = withReply({
      crisisLines: ["甲句", "乙句"],
      crisisTerms: ["不想活"],
      helpLines: ["", ""],
      helpTerms: [],
      rankTerms: [],
    });
    let called = false;
    const reply = await generateReply("今晚我不想活。后面还有一句。", template, async () => {
      called = true;
      return "不应出现";
    });
    assert.equal(called, false);
    assert.equal(reply.kind, "crisis");
    assert.equal(reply.replyText.startsWith("甲句\n乙句"), true);
    assert.equal(reply.replyText.includes("求助渠道："), true);
    assert.equal(reply.replyText.includes("12356"), true);
  });

  it("危机词有了但两句还是空的，不发明句子，退回原文", async () => {
    const template = {
      ...builtinTemplate,
      reply: {
        ...builtinTemplate.reply,
        crisisLines: ["", ""] as [string, string],
        crisisTerms: ["不想活"],
        helpLines: ["", ""] as [string, string],
        helpTerms: [],
      },
      support: { ...builtinTemplate.support, channels: [] },
    };
    const text = "我不想活";
    const reply = await generateReply(text, template, async () => "模型不该被调用");
    assert.equal(reply.kind, "restatement");
    assert.equal(reply.replyText, text);
  });

  it("内置模板含推理示范，且副标题是你的情绪自己写", () => {
    assert.equal(builtinTemplate.summary, "你的情绪自己写");
    assert.equal(builtinTemplate.inferenceExamples.length, 15);
    assert.equal(builtinTemplate.inferenceExamples[0]?.emotion, "开心");
    assert.equal(builtinTemplate.support.channels.some((c) => c.phone === "12356"), true);
  });
});

describe("回应动词", () => {
  it("只在感受、感觉、体会里挑，同一段原文永远同一个", () => {
    const verbs = new Set(["感受", "感觉", "体会"]);
    assert.equal(verbs.has(replyVerb("他抢了我的功劳。")), true);
    assert.equal(replyVerb("他抢了我的功劳。"), replyVerb("他抢了我的功劳。"));
  });

  it("不是每次都同一个：不同的原文轮换出不同动词", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 30; i += 1) seen.add(replyVerb(`今天发生的第${i}件事。`));
    assert.equal(seen.size > 1, true);
  });

  it("回应里的动词和 replyVerb 挑出的一致", async () => {
    const text = "他表扬了我。";
    const reply = await generateReply(text, builtinTemplate, async () => "开心");
    assert.equal(reply.replyText.includes(`我想你可能${replyVerb(text)}到了开心，`), true);
  });
});

describe("模板润色", () => {
  it("失败时退回模板原文", async () => {
    const text = "五分钟，把这件事说完。";
    assert.equal(await polishTemplateText(text, "action"), text);
  });

  it("不把抢功劳改写成奖金给了自己", async () => {
    const text = "对方抢了功劳，奖金仍归原作者。";
    const next = await polishTemplateText(text, "story", async () => "对方把奖金给我。");
    assert.equal(next, text);
  });
});

describe("提交模块边界", () => {
  it("写下的模块不引用内容服务", () => {
    const source = readFileSync(new URL("./submit.ts", import.meta.url), "utf8");
    assert.equal(source.includes("content-client"), false);
    assert.equal(source.includes("/v1/templates"), false);
    assert.equal(source.includes("fetch("), false);
  });

  it("精炼和数据库模块不发模板请求", () => {
    for (const name of ["refine.ts", "reply.ts", "db.ts", "records.ts"]) {
      const source = readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
      assert.equal(source.includes("/v1/templates"), false, name);
      assert.equal(source.includes("content-client"), false, name);
    }
  });
});
