# @silent-friend/local-llm

iOS 原生壳本机推理桥。业务仍走 `refineLocal`，原生平台用**进程内 llama.cpp**，不走 WKWebView + onnxruntime-web。

## 为何不用 WebView ORT

真机 WebContent jetsam ≈ **1GB**。ONNX 权重 + ORT 装入峰值易超限。  
手机上跑小模型应使用 **llama.cpp / MLX / Core ML** 原生推理。

## 当前状态

| 能力 | 状态 |
|------|------|
| Capacitor 插件 `LocalLlm` | ✅ |
| GGUF 下载（Qwen2.5-0.5B Instruct q4_k_m） | ✅ |
| `LocalLlmEngine.generate` → llama.cpp | ✅ `LlamaCppLocalLlmEngine` |
| SPM 依赖 `mattt/llama.swift` 3.0.0 | ✅ |
| Linux 上用同一 GGUF 出中文 token | ✅ `npm run verify:gguf-linux` |
| Android 原生推理 | ❌ `available: false` 占位 |

## Xcode 还要点的一步

本云环境无 Xcode；Mac 上装包后：

1. `npm install && npm run build:ios`
2. 打开 `ios/App/App.xcodeproj`
3. **File → Packages → Resolve Package Versions**（拉下 `llama.swift` → XCFramework）
4. 确认 **Deployment Target ≥ iOS 16**（工程已改为 16.0）
5. **选真机**（不要 Simulator）：上游 `llama-b12359` XCFramework **只有 ios-arm64**，无 Simulator slice
6. Run → 点「写下」：应先下载 GGUF，再在进程内生成中文情绪词

若 Resolve 失败或未链上：`generate` 会 `reject` 明确错误（JS 侧抛 `原生推理失败：…`），**不会**静默回 WebView ORT。

## Linux 验证（无 Xcode）

```bash
npm run verify:gguf-linux
```

用 `node-llama-cpp` 加载同一 Qwen2.5-0.5B Instruct GGUF，按 ChatML 出中文 token，证明权重与提示格式可用。Swift 侧走同一 C API 路径（`llama_model_load_from_file` / `llama_decode` / greedy sample）。

## JS

`src/lib/local-model.native.ts` → `LocalLlm.ensureReady` / `generate`。  
`refine.ts`：iOS 且 `isAvailable` 时走原生；浏览器仍 ORT。
