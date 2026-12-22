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
    <main className="font-body mx-auto flex w-full max-w-[40rem] flex-col gap-4 px-5 py-12">
      <h1 className="font-serif text-[1.75rem] leading-tight">隐私政策</h1>
      <p className="text-sm leading-6 text-muted-foreground">
        寂静的朋友
        <br />
        生效日期：{PRIVACY_POLICY_EFFECTIVE_LABEL}
        <br />
        更新日期：{PRIVACY_POLICY_UPDATED_LABEL}
      </p>
      <p className="leading-7">
        寂静的朋友（下称「本应用」）由开发者方楷提供。本政策说明本应用如何处理与你有关的信息。本应用不要求注册账号，不接入广告或追踪 SDK，也不接入 Apple 或 Google 登录。你写下的原文留在这台设备上。只有你确认分享之后，脱敏后的写下、对应回应，以及有则真实感受，会按当前模板一条一条送去审核。
      </p>
      <h2 className="pt-2 text-lg font-medium">留在这台设备上的内容</h2>
      <p className="leading-7">下列内容只保存在你正在使用的这台设备上，不会上传到开发者的服务器：</p>
      <ul className="list-disc pl-5 leading-7">
        <li>你写下的原文</li>
        <li>没有被你确认分享的记录里，本机模型给出的回应，以及「回应不合适」时写下的真实感受</li>
        <li>你对回应的个人判定（「回应准确 / 回应不合适」）</li>
        <li>没有被你确认分享的记录，以及写在别的模板下的记录</li>
        <li>当前选用的模板、本机模型文件、你在本机更改的设置，以及虚构笔名的记住方式</li>
      </ul>
      <p className="leading-7">
        卸载本应用或清掉本机数据会删除这些内容，笔名也会一起消失。换一台设备就是另一个笔名。没有登录后找回。换模板只改变当前看到的记录范围，不会把另一套模板里的文字当成这一套的案例。
      </p>
      <h2 className="pt-2 text-lg font-medium">案例分享</h2>
      {PRIVACY_REQUIRED_SENTENCES.map((sentence) => (
        <p key={sentence} className="leading-7">
          {sentence}
        </p>
      ))}
      <p className="leading-7">
        脱敏会把电话、邮箱、链接、证件号、卡号、微信号、QQ、微博、住址换成占位；姓加称呼变成「某总」这类；姓名里的名字变成「某」。写下、回应和真实感受都走这套规则。规则会漏，也会误伤，所以确认前要先看完。
      </p>
      <p className="leading-7">
        机器拒绝的不能公开。还在审核时，不会出现在案例分享里。主屏「写下」下面只留入口，点开才看到当前模板已经公开的案例。同一批公开内容也出现在大屏案例馆和嵌入页。公开页和管理列表都不显示匿名编号。访客只能点「回应准确」或「回应不准确」。这些次数不写进你的个人日记，也不改变你自己的「回应准确 / 回应不合适」和真实感受。
      </p>
      <p className="leading-7">
        这个匿名编号由这台设备生成，不是姓名、手机号或账号。它和案例编号一起留在公开反馈库里，公开页和管理列表都不显示它。投票的速率只在很短的时间里按 IP 计数，不写进案例库。确认分享的当天次数会按 IP 记到当天结束，过了这一天就删掉。这些地址不和日记正文放在一起，也不出现在公开页。
      </p>
      <p className="leading-7">
        确认层上改过的文字，以确认时看到的脱敏结果为准。离开设备的只有你点「确认分享」时的那一份：虚构笔名、各条脱敏后的写下、对应回应、有则真实感受、各段写下时间、当前模板和提交时间。本应用不为普通使用者提供审核账号。看案例分享只拉取已经通过审核的公开帖，打开公开页不会上传你的日记。
      </p>
      <h2 className="pt-2 text-lg font-medium">本机推理</h2>
      <p className="leading-7">
        回应和情绪词由设备上的小模型完成。你写下的正文不会被发送到服务器做生成或分析。敏感词过滤在服务器上做，不靠本机模型当这道关。第一次给出较粗的情绪词时，本机可以再问一次更细的词；这一步也不上传写下的内容。
      </p>
      <p className="leading-7">
        首次使用某个模型时，本应用会从模型文件的公开分发地址（如 ModelScope、Hugging Face 或其镜像）下载权重到本机。这次下载不包含你的原文。提供这些文件的网站会按它们自己的政策处理连接信息（例如 IP 地址）。权重下载完成后，推理在本机进行。iOS 应用使用设备内的本地模型。
      </p>
      <h2 className="pt-2 text-lg font-medium">模板</h2>
      <p className="leading-7">
        本应用内置模板，没有网络时也可以写下。若配置了模板列表地址，本应用只会下载模板文案与词表，不会把你的正文回传。案例分享另按你确认过的那一份、按所属模板提交。
      </p>
      <h2 className="pt-2 text-lg font-medium">权限</h2>
      <ul className="list-disc pl-5 leading-7">
        <li>本地通知：仅在你愿意接收「写一条记录」一类提醒时使用。提醒由系统在本机触发，不经过开发者的推送服务器，也不通知案例审核结果。</li>
        <li>网络：用于下载模型权重和模板列表；也用于提交你确认过的脱敏案例、拉取已公开的案例分享，以及送出公开投票用的匿名设备编号。不用于上传原文、个人判定，以及没确认分享的回应与真实感受。</li>
      </ul>
      <p className="leading-7">
        本应用不使用 Face ID、通讯录、定位、麦克风或相机。导出 Markdown 由你主动发起，文件留在你这边，不进入审核，也不出现在案例分享里。本应用不再为记录生成长图。
      </p>
      <h2 className="pt-2 text-lg font-medium">我们不收集的信息</h2>
      <ul className="list-disc pl-5 leading-7">
        <li>不要求姓名、手机号、邮箱或账号</li>
        <li>不接入 Apple 或 Google 登录</li>
        <li>不接入广告、不跨应用追踪、不出售个人信息</li>
        <li>不接入第三方崩溃统计或行为分析</li>
        <li>不把记录用于训练模型</li>
      </ul>
      <p className="leading-7">危机或求助提示只在本机根据模板文案展示。本应用不会自动把你写下的内容发给援助机构。</p>
      <h2 className="pt-2 text-lg font-medium">儿童</h2>
      <p className="leading-7">
        本应用不是面向 13 岁以下儿童的服务，也不会明知地收集儿童的个人信息。若你认为有此类信息被保存在设备上，卸载应用即可从本机删除。
      </p>
      <h2 className="pt-2 text-lg font-medium">政策变更</h2>
      <p className="leading-7">
        2026年12月11日起，上面写明的案例分享窄例外生效。2026年12月16日起，公开投票的匿名设备编号，以及提交和投票时对 IP 地址的次数限制，按本页说明处理。同一天起，确认分享时离开设备的脱敏文字，包含写下、对应回应和有则真实感受；一次确认里的多条记录一条一条提交；同一笔名下已经申请过的相同内容不再提交、也不再展示。2026年12月20日按当前版本重写本页，补上公开后别人能看到的内容、审核入口，以及本机二次细辨。若以后还要要求账号，或接入分析与广告，会再更新本页并注明新的日期。
      </p>
      <h2 className="pt-2 text-lg font-medium">联系</h2>
      <p className="leading-7">
        对本政策有疑问，请写信至 <a href="mailto:kaiak.fang@gmail.com">kaiak.fang@gmail.com</a>。
      </p>
    </main>
  );
}
