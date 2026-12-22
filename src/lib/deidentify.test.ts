import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deidentify } from "./deidentify";

describe("脱敏", () => {
  it("手机号，连写和带分隔的都去掉", () => {
    assert.equal(deidentify("打 13812345678 找我"), "打 [电话] 找我");
    assert.equal(deidentify("打138-1234-5678找我"), "打[电话]找我");
    assert.equal(deidentify("电话是 139 1111 2222。"), "电话是 [电话]。");
  });

  it("座机和 400", () => {
    assert.equal(deidentify("打010-12345678"), "打[电话]");
    assert.equal(deidentify("客服400-123-4567"), "客服[电话]");
    assert.equal(deidentify("客服4001234567"), "客服[电话]");
  });

  it("邮箱和链接", () => {
    assert.equal(deidentify("发到 kai.fang@example.com 吧"), "发到 [邮箱] 吧");
    assert.equal(deidentify("看 https://example.com/a?b=1 这个"), "看 [链接] 这个");
    assert.equal(deidentify("看 www.example.com 这个"), "看 [链接] 这个");
  });

  it("证件号和银行卡号", () => {
    assert.equal(deidentify("身份证 110101199003077777 别写"), "身份证 [证件号] 别写");
    assert.equal(deidentify("卡号 6222021234567890123"), "卡号 [卡号]");
  });

  it("微信、QQ、微博", () => {
    assert.equal(deidentify("微信：abc_12345 加一下"), "[微信号] 加一下");
    assert.equal(deidentify("微信号 abcde99"), "[微信号]");
    assert.equal(deidentify("QQ：12345678 联系"), "[QQ号] 联系");
    assert.equal(deidentify("微博@某某日常 发的"), "[微博] 发的");
  });

  it("地址：带门牌的整条换掉，前面的行文留下", () => {
    assert.equal(
      deidentify("我家在北京市朝阳区建国路88号院3栋2单元502室"),
      "我家在[地址]",
    );
    assert.equal(deidentify("送到建国路88号3栋502室"), "送到[地址]");
    assert.equal(deidentify("住在阳光花园3栋502室"), "住在[地址]");
  });

  it("称呼和全名", () => {
    assert.equal(deidentify("王总又把活推给我"), "某总又把活推给我");
    assert.equal(deidentify("李姐人很好"), "某姐人很好");
    assert.equal(deidentify("王晓峰当众说我"), "王某某当众说我");
    assert.equal(deidentify("李雷也在场"), "李某也在场");
  });

  it("姓氏开头的普通词不动", () => {
    const untouched = [
      "周五下午开会",
      "我马上回来",
      "今天很高兴",
      "周围很安静",
      "夏天的白天很长",
      "这件事很严重",
      "方法对不对",
      "他说的我不信",
      "王晓峰说得对",
    ];
    for (const line of untouched) {
      assert.equal(deidentify(line), line === "王晓峰说得对" ? "王某某说得对" : line);
    }
  });

  it("普通行文不受影响", () => {
    assert.equal(deidentify("今天在公司开了三个会，累得说不出话。"), "今天在公司开了三个会，累得说不出话。");
  });

  it("普通动词名词不当人名：整理、领导这类词不换", () => {
    const untouched = [
      "他整理了一下房间。",
      "领导讲话的时候很安静。",
      "张整理了桌子。",
      "王领导大家干活。",
      "李东西收好了。",
      "他学习了两个小时。",
    ];
    for (const line of untouched) {
      assert.equal(deidentify(line), line);
    }
  });

  it("真名仍然替换：姓加名、姓加称谓", () => {
    assert.equal(deidentify("王晓峰当众说我"), "王某某当众说我");
    assert.equal(deidentify("李雷也在场"), "李某也在场");
    assert.equal(deidentify("张总又改需求"), "某总又改需求");
  });

  it("语义优先：谓语前结束人名，固定回应和普通词留下", () => {
    assert.equal(deidentify("毛某排挤我"), "毛某排挤我");
    assert.equal(deidentify("谢谢你的倾述"), "谢谢你的倾述");
    assert.equal(deidentify("谢谢你的倾诉"), "谢谢你的倾诉");
    assert.equal(deidentify("阿毛排挤我"), "阿某排挤我");
    assert.equal(deidentify("方举旗每天都PUA我"), "方某某每天都PUA我");
    assert.equal(deidentify("王晓峰当众说我"), "王某某当众说我");
    assert.equal(deidentify("李雷排挤我"), "李某排挤我");
    assert.equal(deidentify("李雷也在场"), "李某也在场");
    assert.equal(deidentify("老李排挤我"), "老某排挤我");
    assert.equal(deidentify("老师说得对"), "老师说得对");
    assert.equal(deidentify("我老婆回来了"), "我老婆回来了");
    assert.equal(deidentify("王总又把活推给我"), "某总又把活推给我");
    assert.equal(deidentify("总是这样"), "总是这样");
    assert.equal(deidentify("阿姨排挤我"), "阿姨排挤我");
    assert.equal(deidentify("欧阳娜娜每天都PUA我"), "欧阳某某每天都PUA我");
    assert.equal(deidentify("王国的军队"), "王国的军队");
    assert.equal(deidentify("毛利很低"), "毛利很低");
    assert.equal(deidentify("张三和李四"), "张某和李某");
    assert.equal(deidentify("对我说谢谢"), "对我说谢谢");
    assert.equal(deidentify("谢谢"), "谢谢");
    assert.equal(deidentify("方举旗"), "方某某");
    assert.equal(deidentify("方举旗排挤我"), "方某某排挤我");
    assert.equal(deidentify("王排军排挤我"), "王某某排挤我");
    assert.equal(
      deidentify("我想你可能感受到了委屈，就你写下的这些，有委屈说得通，谢谢你的倾述。"),
      "我想你可能感受到了委屈，就你写下的这些，有委屈说得通，谢谢你的倾述。",
    );
    assert.equal(deidentify(deidentify("阿毛排挤我")), "阿某排挤我");
    assert.equal(deidentify(deidentify("李雷排挤我")), "李某排挤我");
  });

  it("句首主语人名：给我、穿、说这类清楚右边界仍要脱敏", () => {
    assert.equal(
      deidentify("张永祥给我穿小鞋，不如给我安排工作"),
      "张某某给我穿小鞋，不如给我安排工作",
    );
    assert.equal(deidentify("张永祥给我穿小鞋"), "张某某给我穿小鞋");
    assert.equal(deidentify("李四给我穿小鞋"), "李某给我穿小鞋");
    assert.equal(deidentify("张永祥穿小鞋"), "张某某穿小鞋");
    assert.equal(deidentify("张永祥穿了小鞋"), "张某某穿了小鞋");
    assert.equal(deidentify("张永祥说了实话"), "张某某说了实话");
    assert.equal(deidentify("王晓峰说了实话"), "王某某说了实话");
    assert.equal(deidentify("你写下张永祥给我穿小鞋"), "你写下张某某给我穿小鞋");
    assert.equal(deidentify("阿毛给我穿小鞋"), "阿某给我穿小鞋");
    assert.equal(deidentify("老李给我穿小鞋"), "老某给我穿小鞋");
    assert.equal(deidentify("欧阳娜娜给我穿小鞋"), "欧阳某某给我穿小鞋");
    assert.equal(deidentify("张永祥让我加班"), "张某某让我加班");
    assert.equal(deidentify("张永祥把我晾着"), "张某某把我晾着");
    assert.equal(deidentify("张穿了衣服"), "张穿了衣服");
    assert.equal(deidentify("谢谢你的倾诉"), "谢谢你的倾诉");
    assert.equal(deidentify("谢谢你的倾述"), "谢谢你的倾述");
    assert.equal(deidentify("李雷排挤我"), "李某排挤我");
    assert.equal(deidentify("毛某排挤我"), "毛某排挤我");
    assert.equal(
      deidentify(deidentify("张永祥给我穿小鞋，不如给我安排工作")),
      "张某某给我穿小鞋，不如给我安排工作",
    );
  });
});
