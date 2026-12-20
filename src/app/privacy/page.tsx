import type { Metadata } from "next";
import {
  PRIVACY_POLICY_EFFECTIVE_LABEL,
  PRIVACY_POLICY_UPDATED_LABEL,
  PRIVACY_REQUIRED_SENTENCES,
} from "@/lib/case-share/privacy";

export const metadata: Metadata = {
  title: "隐私政策 · 寂静的朋友",
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto flex w-full max-w-[40rem] flex-col gap-4 px-5 py-12">
      <h1 className="font-serif text-[1.75rem] leading-tight">隐私政策</h1>
      <p className="text-sm leading-6 text-muted-foreground">
        寂静的朋友
        <br />
        生效日期：{PRIVACY_POLICY_EFFECTIVE_LABEL}
        <br />
        更新日期：{PRIVACY_POLICY_UPDATED_LABEL}
      </p>
      <p className="leading-7">
        寂静的朋友（下称「本应用」）由开发者方楷提供。本政策说明本应用如何处理与你有关的信息。本应用不要求注册账号，不接入广告或追踪 SDK，也不接入 Apple 或 Google 登录。
      </p>
      <h2 className="pt-2 text-lg font-medium">留在这台设备上的内容</h2>
      <p className="leading-7">下列内容只保存在你正在使用的这台设备上，不会上传：</p>
      <ul className="list-disc pl-5 leading-7">
        <li>你写下的原文</li>
        <li>没被你确认分享的记录里，本机模型给出的回应，以及「回应不合适」时写下的真实感受</li>
        <li>你对回应的个人判定（「回应准确 / 回应不合适」）</li>
        <li>没被你确认分享的记录，以及别的模板下的记录</li>
        <li>当前选用的模板、本机模型文件、设置，以及虚构笔名的记住方式</li>
      </ul>
      <p className="leading-7">
        卸载本应用或清掉本机数据会删掉这些内容，笔名也会消失。本应用不提供账号，换一台设备就是另一个笔名，不能登录后找回。
      </p>
      <h2 className="pt-2 text-lg font-medium">案例分享</h2>
      {PRIVACY_REQUIRED_SENTENCES.map((sentence) => (
        <p key={sentence} className="leading-7">
          {sentence}
        </p>
      ))}
      <p className="leading-7">
        你点「确认分享」之后，离开这台设备的只有：虚构笔名、各条脱敏后的写下、对应回应、有则真实感受、各段写下时间、当前模板和提交时间。确认层上改过的文字，以确认时看到的脱敏结果为准。一次勾选的多条会一条一条提交。已经申请过的相同内容不会再离开这台设备。看案例分享只拉取已经通过审核的公开帖，打开公开页不会上传你的日记。公开页上只能点「回应准确」或「回应不准确」，这两次计数进公开反馈库，不写进你的个人日记。
      </p>
      <p className="leading-7">
        这个匿名编号由这台设备生成，不是姓名、手机号或账号。它和案例编号一起留在公开反馈库里，公开页和管理列表都不显示它。投票的速率只在很短的时间里按 IP 计数，不写进案例库。确认分享的当天次数会按 IP 记到当天结束，过了这一天就删掉。这些地址不和日记正文放在一起，也不出现在公开页。
      </p>
      <h2 className="pt-2 text-lg font-medium">本机推理</h2>
      <p className="leading-7">
        回应和情绪词由设备上的小模型完成。你写下的正文不会被发送到服务器做生成或分析。敏感词过滤在服务器上做，不靠本机模型当这道关。
      </p>
      <h2 className="pt-2 text-lg font-medium">我们不收集的信息</h2>
      <ul className="list-disc pl-5 leading-7">
        <li>不要求姓名、手机号、邮箱或账号</li>
        <li>不接入 Apple 或 Google 登录</li>
        <li>不接入广告、不跨应用追踪、不出售个人信息</li>
        <li>不把记录用于训练模型</li>
      </ul>
      <h2 className="pt-2 text-lg font-medium">联系</h2>
      <p className="leading-7">
        对本政策有疑问，请写信至 <a href="mailto:kaiak.fang@gmail.com">kaiak.fang@gmail.com</a>。
      </p>
    </main>
  );
}
