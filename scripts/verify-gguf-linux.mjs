#!/usr/bin/env node
/**
 * Linux 侧验证：同一 Qwen2.5-0.5B Instruct GGUF + ChatML 能出中文 token。
 * 对应 iOS LlamaCppLocalLlmEngine 的权重与提示格式（无 Xcode 时的可执行证明）。
 *
 * 用法：npm run verify:gguf-linux
 */
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const cacheDir = join(root, ".cache", "gguf");
const fileName = "qwen2.5-0.5b-instruct-q4_k_m.gguf";
const modelPath = join(cacheDir, fileName);
const MIN_BYTES = 50_000_000;

const REMOTES = [
  "https://www.modelscope.cn/models/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/master/qwen2.5-0.5b-instruct-q4_k_m.gguf",
  "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf",
];

function hasCjk(s) {
  return /[\u4e00-\u9fff]/.test(s);
}

function formatChatMl(messages) {
  let out = "";
  for (const m of messages) {
    out += `<|im_start|>${m.role}\n${m.content}<|im_end|>\n`;
  }
  out += "<|im_start|>assistant\n";
  return out;
}

async function downloadIfNeeded() {
  mkdirSync(cacheDir, { recursive: true });
  if (existsSync(modelPath) && statSync(modelPath).size >= MIN_BYTES) {
    console.log(`GGUF 已缓存：${modelPath} (${statSync(modelPath).size} bytes)`);
    return;
  }
  let lastErr;
  for (const url of REMOTES) {
    try {
      console.log(`下载 ${url}`);
      const res = await fetch(url, { redirect: "follow" });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const partial = `${modelPath}.partial`;
      await pipeline(res.body, createWriteStream(partial));
      try {
        unlinkSync(modelPath);
      } catch {
        /* ignore */
      }
      renameSync(partial, modelPath);
      console.log(`下载完成：${statSync(modelPath).size} bytes`);
      return;
    } catch (e) {
      lastErr = e;
      console.warn(`失败：${url} → ${e.message}`);
    }
  }
  throw lastErr ?? new Error("GGUF 下载失败");
}

async function loadNodeLlamaCpp() {
  try {
    return await import("node-llama-cpp");
  } catch {
    console.log("安装 node-llama-cpp@3.22.4 …");
    execSync("npm install --no-save --no-fund --no-audit node-llama-cpp@3.22.4", {
      cwd: root,
      stdio: "inherit",
    });
    return await import("node-llama-cpp");
  }
}

async function main() {
  await downloadIfNeeded();
  const { getLlama, LlamaCompletion } = await loadNodeLlamaCpp();

  const llama = await getLlama();
  const model = await llama.loadModel({ modelPath });
  const context = await model.createContext({ contextSize: 1024 });
  const sequence = context.getSequence();
  const completion = new LlamaCompletion({ contextSequence: sequence });

  const prompt = formatChatMl([
    {
      role: "user",
      content:
        "这句话让写的人心里是什么感受？说心里的词，不重复事情。只输出这一个词。\n今天终于把作业做完了，轻松多了。",
    },
  ]);
  console.log("--- prompt (head) ---");
  console.log(prompt.slice(0, 180).replace(/\n/g, "\\n"));

  let text = await completion.generateCompletion(prompt, {
    maxTokens: 12,
    temperature: 0,
  });
  text = String(text || "")
    .replace(/<\|im_end\|>/g, "")
    .replace(/<\|endoftext\|>/g, "")
    .split(/\n/)[0]
    .trim();

  console.log("--- generated ---");
  console.log(JSON.stringify(text));
  if (!text) throw new Error("空输出");
  if (!hasCjk(text)) {
    throw new Error(`期望中文 token，得到：${JSON.stringify(text)}`);
  }
  console.log("OK：含中文 token");
  console.log("verify-gguf-linux: PASS");
}

main().catch((err) => {
  console.error("verify-gguf-linux: FAIL", err);
  process.exit(1);
});
