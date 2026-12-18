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

### ai-builders.space（静态站，根目录 `Dockerfile`）

`CAPACITOR=1` 导出 + nginx，单进程监听 `PORT`（默认 8000）。构建用 `scripts/with-static-export.mjs web`（会暂时挪开 `src/app/api`）。

```bash
docker build -t silent-friend-static .
docker run --rm -p 8000:8000 -e PORT=8000 silent-friend-static
```

这是本机书写页部署路径。**不含**案例投票 API；`/gallery` 在静态站上没有后端。

### 案例馆 Node 容器（`Dockerfile.gallery`）

多阶段构建后 `next start`，监听 `PORT`（默认 3000），启动前跑 `scripts/migrate.mjs`。

```bash
docker build -f Dockerfile.gallery -t silent-friend-gallery .
docker run --rm -p 3000:3000 \
  -e PORT=3000 \
  -e DATABASE_URL=postgres://... \
  silent-friend-gallery
```

环境变量：

- `DATABASE_URL`：Postgres（生产必需）
- `CASE_ADMIN_TOKEN` / Cursor 登录身份：仅审核页需要，展示与投票不需要登录
- `NEXT_PUBLIC_CASE_SHARE_ORIGIN`：仅当页面与 API 不同源时设置；**同容器同域部署时请留空**

## ai-builders.space 状态（MSF-63）

目标域：`https://silent-friend.ai-builders.space`

已确认（2026-12-18，Asia/Shanghai）：

- DNS `silent-friend.ai-builders.space` → `45.63.66.158`
- TLS：`CN=*.ai-builders.space`（Let's Encrypt，有效至 2027-03-17）
- HTTPS 已返回「寂静的朋友」静态站（不再是门户 HTML）
- 线上内容仍是公开仓 `Eskimocha/silent-friend` 的旧快照（约 `0e867d6`，2026-12-07），**不是** Origin `main` 上含词表二次细辨的提交

部署方式（需用户侧密钥，不进仓库、不进对话）：

1. 把含静态 `Dockerfile` 的树推到公开仓 `https://github.com/Eskimocha/silent-friend` 的 `main`
2. 用 AI Builders API 触发部署：

```bash
curl -X POST "https://space.ai-builders.com/backend/v1/deployments" \
  -H "Authorization: Bearer $AI_BUILDER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "repo_url": "https://github.com/Eskimocha/silent-friend",
    "service_name": "silent-friend",
    "branch": "main",
    "port": 8000
  }'
```

3. 轮询 `GET /v1/deployments/silent-friend` 至 `HEALTHY`，再打开域名核对

未决阻塞：

1. **AI_BUILDER_TOKEN**：部署 API 需要用户自己的 key（面板：https://space.ai-builders.com/）；Agent 环境没有该密钥。
2. **GitHub 写入**：Cloud Agent 无法向 `github.com/Eskimocha/silent-friend` 推送（无 write token）；需本机或已登录 GitHub 的环境推送。
3. 案例馆投票 API **不能** 挂在该静态域上；需要 Node（`Dockerfile.gallery`）或其它 `next start` 源站（例如 Grok Build）。
