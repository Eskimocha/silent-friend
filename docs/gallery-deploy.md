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

## Docker

仓库根目录 `Dockerfile`：多阶段构建后跑 Next standalone 的 `server.js`，监听 `PORT`（默认 8000），启动前跑 `scripts/migrate.mjs`。同一进程提供页面和 `/api/cases`。构建时跳过 Linux CUDA 版 onnxruntime 下载；页面里的本机模型仍用浏览器 wasm。

```bash
docker build -t silent-friend-gallery .
docker run --rm -p 8000:8000 \
  -e PORT=8000 \
  -e DATABASE_URL=postgres://... \
  -e CASE_ADMIN_TOKEN=replace-with-a-long-random-string \
  silent-friend-gallery
```

环境变量：

- `DATABASE_URL`：Postgres。Grok Build 已发布站点必需。AI Builders 没有自带库，要跨重启保留案例时也必须自备外部 Postgres。
- `CASE_ADMIN_TOKEN`：AI Builders 等没有 Cursor 登录门的生产站点，审核页必需。Grok Build 继续只用 Cursor 登录身份。
- `SQLITE_PATH`：AI Builders 等生产环境没有 `DATABASE_URL` 时的 SQLite 文件；默认 `data/cases.sqlite`。本机 `npm run dev` 仍用 PGlite。
- `NEXT_PUBLIC_CASE_SHARE_ORIGIN`：仅当页面与 API 不同源时设置；**同容器同域部署时请留空**。

## ai-builders.space

目标域：`https://silent-friend.ai-builders.space`。平台按仓库根目录 `Dockerfile` 构建，跑 Node，并可通过部署 API 的 `env_vars` 注入环境变量。它不提供 Postgres，也不提供持久盘；Koyeb 实例本地盘在重新部署或迁移后清空。

没有外部库时，应用仍能提交、审核和投票，数据只留在当前实例的 `data/cases.sqlite`。PGlite 在该平台约 256MB 内存里会超限，所以生产不用它。容器盘是临时的，重新部署、休眠或实例迁移后 SQLite 数据会丢。要长期保留，准备一个公网可达的 Postgres，把连接串放进部署请求的 `DATABASE_URL`。审核口令放进 `CASE_ADMIN_TOKEN`。这两项不要写进仓库。平台文档写明 `env_vars` 可能出现在部署日志或审计记录里。

部署 API key 由用户自己持有，不进仓库、不进对话。推 GitHub 时用新分支，不要 force `main`。
