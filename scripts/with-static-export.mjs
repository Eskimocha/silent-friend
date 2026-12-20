/**
 * 静态导出（iOS / Android / AI Builders web）不能带会读请求的接口。
 * 构建时先把 src/app/api 挪开，结束后放回来。网页版 next dev / next start 仍使用这些接口。
 * platform=web：只做 CAPACITOR=1 的 next build，不跑 cap sync（Docker / ai-builders.space）。
 *
 * Docker overlayfs 上对目录做 rename 会报 EXDEV（cross-device link）。
 * 这时改成复制再删源目录，本机同一文件系统仍走 rename。
 */
import { spawn } from "node:child_process";
import { access, cp, rename, rm } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const apiDir = path.join(root, "src", "app", "api");
const holdDir = path.join(root, ".capacitor-api-hold");
const platform = process.argv[2];

if (platform !== "ios" && platform !== "android" && platform !== "web") {
  console.error("用法：node scripts/with-static-export.mjs ios|android|web");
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

async function moveDir(from, to) {
  try {
    await rename(from, to);
  } catch (error) {
    if (!error || error.code !== "EXDEV") {
      throw error;
    }
    await cp(from, to, { recursive: true });
    await rm(from, { recursive: true, force: true });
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

let moved = false;
try {
  if (await exists(holdDir)) {
    throw new Error("上次静态导出没有把接口目录放回去。请先处理 .capacitor-api-hold。");
  }
  if (await exists(apiDir)) {
    await moveDir(apiDir, holdDir);
    moved = true;
  }
  await run("npx", ["next", "build"], { ...process.env, CAPACITOR: "1" });
  if (platform !== "web") {
    await run("npx", ["cap", "sync", platform], process.env);
  }
} finally {
  if (moved && (await exists(holdDir)) && !(await exists(apiDir))) {
    await moveDir(holdDir, apiDir);
  }
}
