/**
 * iOS / Android 静态导出不能带会读请求的接口，也不带管理后台页。
 * 构建时先把它们挪开，结束后放回来。网页版 next dev / next start 仍使用这些路径。
 * 案例分享走已部署站点：打包前设置 NEXT_PUBLIC_CASE_SHARE_ORIGIN（站点根地址，不是密钥）。
 */
import { spawn } from "node:child_process";
import { access, mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const holdRoot = path.join(root, ".capacitor-api-hold");
const moves = [
  { live: path.join(root, "src", "app", "api"), hold: path.join(holdRoot, "api") },
  { live: path.join(root, "src", "app", "admin"), hold: path.join(holdRoot, "admin") },
];
const platform = process.argv[2];

if (platform !== "ios" && platform !== "android") {
  console.error("用法：node scripts/with-static-export.mjs ios|android");
  process.exit(1);
}

async function exists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

function run(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", env });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} 退出码 ${code}`));
    });
  });
}

const moved = [];
try {
  if (await exists(holdRoot)) {
    throw new Error("上次静态导出没有把接口目录放回去。请先处理 .capacitor-api-hold。");
  }
  await mkdir(holdRoot, { recursive: true });
  for (const item of moves) {
    if (await exists(item.live)) {
      await rename(item.live, item.hold);
      moved.push(item);
    }
  }
  const origin = process.env.NEXT_PUBLIC_CASE_SHARE_ORIGIN;
  if (origin) {
    console.log(`案例分享接口：${origin.replace(/\/$/, "")}`);
  } else {
    console.warn(
      "未设置 NEXT_PUBLIC_CASE_SHARE_ORIGIN：壳内可打开确认层，但公开列表与确认提交连不上已部署接口。",
    );
  }
  await run("npx", ["next", "build"], { ...process.env, CAPACITOR: "1" });
  await run("npx", ["cap", "sync", platform], process.env);
} finally {
  let restored = true;
  for (const item of moved.reverse()) {
    if ((await exists(item.hold)) && !(await exists(item.live))) {
      try {
        await rename(item.hold, item.live);
      } catch {
        restored = false;
      }
    } else if (await exists(item.hold)) {
      restored = false;
    }
  }
  if (restored && (await exists(holdRoot))) {
    await rm(holdRoot, { recursive: true, force: true });
  }
}
