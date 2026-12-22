# 大屏案例馆 · 部署与 WordPress 引用

品牌标题：**寂静的朋友**。这是与手机主屏分离的大屏路由，不是把手机栏拉宽。

## 路由

| 路径 | 用途 |
| --- | --- |
| `/gallery` | PC / 平板案例展示页（可加 `?templateId=`） |
| `/embed` | 博客 iframe 嵌入页（可投票，须与 API 同源） |
| `/api/oembed?url=` | oEmbed JSON，供 WordPress 等发现嵌入 HTML |
| `GET /api/cases?templateId=` | 公开案例列表（带 CORS） |
| `POST /api/cases/:id/feedback` | 「回应准确 / 回应不准确」（仅同源；跨站被拒） |

默认模板：`personal-growth-trauma-repair`（个人成长 · 创伤后修复）。

## 本地预览

```bash
npm install
npm run dev
```

- 大屏页：http://localhost:3847/gallery
- 嵌入页：http://localhost:3847/embed
- oEmbed：http://localhost:3847/api/oembed?url=http://localhost:3847/gallery

没有 `DATABASE_URL` 时用本机 PGlite；库是空的则列表为空，投票接口仍可用（需先有已通过案例）。

## WordPress 挂载

优先用 **iframe**（投票在嵌入页内完成，不触发跨站写入拦截）：

```html
<iframe
  src="https://你的域名/embed?templateId=personal-growth-trauma-repair"
  width="100%"
  height="900"
  loading="lazy"
  title="寂静的朋友"
  style="border:0;border-radius:12px;min-height:720px;"
></iframe>
```

短代码示例（把域名换成实际上线地址）：

```php
// functions.php 或小插件
add_shortcode('silent_friend_gallery', function ($atts) {
  $a = shortcode_atts([
    'src' => 'https://你的域名/embed',
    'template' => 'personal-growth-trauma-repair',
    'height' => '900',
  ], $atts);
  $url = esc_url($a['src'] . '?templateId=' . rawurlencode($a['template']));
  $h = intval($a['height']);
  return '<iframe src="' . $url . '" width="100%" height="' . $h . '" loading="lazy" title="寂静的朋友" style="border:0;border-radius:12px;"></iframe>';
});
```

正文写：`[silent_friend_gallery]`。

若主题支持 oEmbed，也可贴 `/gallery` 或 `/embed` 的完整 URL，并确保站点能访问 `/api/oembed`。

只读拉列表可直连 `GET /api/cases?templateId=...`（已开 CORS）。**不要**从博客域名用 JS 直接 `POST` 投票：服务端会按 `Sec-Fetch-Site` 拒绝跨站写入。

## Docker（ai-builders.space 目标）

仓库根目录 `Dockerfile`：多阶段构建后跑 Next standalone 的 `server.js`，监听 `PORT`（默认 8000），启动前跑 `scripts/migrate.mjs`。同一进程提供页面和 `/api/cases`。构建时跳过 Linux CUDA 版 onnxruntime 下载；页面里的本机模型仍用浏览器 wasm。

```bash
docker build -t silent-friend-gallery .
docker run --rm -p 8000:8000 \
  -e PORT=8000 \
  -e DATABASE_URL=postgres://... \
  silent-friend-gallery
```

环境变量：

- `DATABASE_URL`：Postgres（生产必需）
- `CASE_ADMIN_TOKEN` / Cursor 登录身份：仅审核页需要，展示与投票不需要登录
- `NEXT_PUBLIC_CASE_SHARE_ORIGIN`：仅当页面与 API 不同源时设置；**同容器同域部署时请留空**

## ai-builders.space 状态（未决）

目标域：`ai-builders.space`（任务 MSF-63 曾记证书 CN 与门户 HTML 问题：TLS 证书不像该子域、`-k` 仍返回门户页）。

本 PR **交付可部署产物与说明**，**不假装已上线**。未决阻塞：

1. 域名 / 证书仍指向门户或错误 CN 时，HTTPS 无法真正挂上案例馆。
2. 若平台只接受「纯静态导出 + 静态文件服务器」，则 **不能** 承载投票 API；需要 Node（本 Dockerfile）或把 `/gallery` `/embed` 指到已有 `next start` 源站。
3. 部署 API key / 控制台操作需用户侧完成，不进仓库。

证书与门户修好后：用本 Dockerfile 推到该域，确认 `https://<host>/gallery` 与 `https://<host>/embed` 可打开，再用上面的 iframe 挂到博客。
