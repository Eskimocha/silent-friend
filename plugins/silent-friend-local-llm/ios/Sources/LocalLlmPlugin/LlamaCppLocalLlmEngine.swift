import Foundation
import LlamaSwift

/// 进程内 llama.cpp 推理（Metal/CPU），不经 WKWebView。
/// 依赖 mattt/llama.swift@3.0.0 → ggml-org XCFramework（llama.cpp b12359）。
///
/// Xcode：Deployment Target ≥ iOS 16；**真机**编译（上游 XCFramework 无 Simulator slice）。
final class LlamaCppLocalLlmEngine: LocalLlmEngine {
    let engineId = "llama.cpp"
    let isLinked = true

    init() {}

    func generate(messages: [[String: String]], maxNewTokens: Int) async throws -> String {
        // 每次读当前选用的 GGUF 路径，支持设置里切换模型后无需重建引擎。
        // 只捕获值类型，避免 Task.detached 的 sending 闭包带上 self。
        let path = LocalLlmModelStore.modelURL.path
        let capped = max(1, min(maxNewTokens, 64))
        let promptMessages = messages
        return try await Task.detached(priority: .userInitiated) {
            try Self.runOnce(modelPath: path, messages: promptMessages, maxNewTokens: capped)
        }.value
    }

    private static func runOnce(
        modelPath: String,
        messages: [[String: String]],
        maxNewTokens: Int
    ) throws -> String {
        guard FileManager.default.fileExists(atPath: modelPath) else {
            throw makeError(code: 11, "GGUF 不存在：\(modelPath)。请先 ensureReady 下载。")
        }

        llama_backend_init()
        defer { llama_backend_free() }

        var modelParams = llama_model_default_params()
        // 真机走 Metal；层数交给后端
        modelParams.n_gpu_layers = 99

        guard let model = llama_model_load_from_file(modelPath, modelParams) else {
            throw makeError(code: 12, "llama_model_load_from_file 失败：\(modelPath)")
        }
        defer { llama_model_free(model) }

        // mattt/llama.swift 3.0.0：`llama_model_get_vocab` → OpaquePointer?；直接 unwrap，勿再包 OpaquePointer(...)
        guard let vocab = llama_model_get_vocab(model) else {
            throw makeError(code: 13, "llama_model_get_vocab 失败")
        }

        let prompt = formatChatPrompt(messages: messages)
        var promptTokens = try tokenize(vocab: vocab, text: prompt, addSpecial: true)
        if promptTokens.isEmpty {
            throw makeError(code: 14, "提示词 tokenize 为空")
        }

        var ctxParams = llama_context_default_params()
        ctxParams.n_ctx = UInt32(promptTokens.count + maxNewTokens + 32)
        ctxParams.n_batch = UInt32(max(promptTokens.count, 1))
        ctxParams.no_perf = true

        guard let ctx = llama_init_from_model(model, ctxParams) else {
            throw makeError(code: 15, "llama_init_from_model 失败")
        }
        defer { llama_free(ctx) }

        var samplerParams = llama_sampler_chain_default_params()
        samplerParams.no_perf = true
        guard let sampler = llama_sampler_chain_init(samplerParams) else {
            throw makeError(code: 16, "llama_sampler_chain_init 失败")
        }
        defer { llama_sampler_free(sampler) }
        // 情绪词任务要稳定：贪心
        llama_sampler_chain_add(sampler, llama_sampler_init_greedy())

        var batch = promptTokens.withUnsafeMutableBufferPointer { buf in
            llama_batch_get_one(buf.baseAddress, Int32(buf.count))
        }

        var generated = ""
        var nPos = 0

        while nPos + Int(batch.n_tokens) < promptTokens.count + maxNewTokens {
            if llama_decode(ctx, batch) != 0 {
                throw makeError(code: 17, "llama_decode 失败（pos=\(nPos)）")
            }
            nPos += Int(batch.n_tokens)

            let nextId = llama_sampler_sample(sampler, ctx, -1)
            if llama_vocab_is_eog(vocab, nextId) {
                break
            }

            generated += try tokenToPiece(vocab: vocab, token: nextId)
            if generated.contains("\n") {
                break
            }

            var next = nextId
            batch = withUnsafeMutablePointer(to: &next) { ptr in
                llama_batch_get_one(ptr, 1)
            }
        }

        let trimmed = generated
            .replacingOccurrences(of: "<|im_end|>", with: "")
            .replacingOccurrences(of: "<|endoftext|>", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty {
            throw makeError(code: 18, "模型没有生成文字")
        }
        let firstLine = trimmed.split(whereSeparator: \.isNewline).first.map(String.init) ?? trimmed
        return firstLine.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Qwen2.5 Instruct ChatML；与 `buildRefineMessages` 对齐。
    private static func formatChatPrompt(messages: [[String: String]]) -> String {
        var out = ""
        for msg in messages {
            let role = msg["role"] ?? "user"
            let content = msg["content"] ?? ""
            out += "<|im_start|>\(role)\n\(content)<|im_end|>\n"
        }
        out += "<|im_start|>assistant\n"
        return out
    }

    private static func tokenize(
        vocab: OpaquePointer,
        text: String,
        addSpecial: Bool
    ) throws -> [llama_token] {
        let bytes = Array(text.utf8)
        let nNeeded: Int32 = bytes.withUnsafeBufferPointer { ptr in
            ptr.baseAddress!.withMemoryRebound(to: CChar.self, capacity: bytes.count) { cptr in
                -llama_tokenize(vocab, cptr, Int32(bytes.count), nil, 0, addSpecial, true)
            }
        }
        if nNeeded <= 0 {
            throw makeError(code: 19, "tokenize 计数失败（n=\(nNeeded)）")
        }
        var tokens = [llama_token](repeating: 0, count: Int(nNeeded))
        let wrote: Int32 = tokens.withUnsafeMutableBufferPointer { tokPtr in
            bytes.withUnsafeBufferPointer { ptr in
                ptr.baseAddress!.withMemoryRebound(to: CChar.self, capacity: bytes.count) { cptr in
                    llama_tokenize(
                        vocab,
                        cptr,
                        Int32(bytes.count),
                        tokPtr.baseAddress,
                        nNeeded,
                        addSpecial,
                        true
                    )
                }
            }
        }
        if wrote < 0 {
            throw makeError(code: 20, "tokenize 写入失败")
        }
        return Array(tokens.prefix(Int(wrote)))
    }

    /// llama_token_to_piece **不**写 '\0'，按返回长度解码。
    private static func tokenToPiece(vocab: OpaquePointer, token: llama_token) throws -> String {
        var buf = [CChar](repeating: 0, count: 256)
        let n = llama_token_to_piece(vocab, token, &buf, Int32(buf.count), 0, true)
        if n < 0 {
            var big = [CChar](repeating: 0, count: Int(-n) + 4)
            let n2 = llama_token_to_piece(vocab, token, &big, Int32(big.count), 0, true)
            if n2 < 0 {
                throw makeError(code: 21, "token_to_piece 失败")
            }
            return stringFromPiece(big, count: Int(n2))
        }
        return stringFromPiece(buf, count: Int(n))
    }

    private static func stringFromPiece(_ buf: [CChar], count: Int) -> String {
        if count <= 0 { return "" }
        let bytes = buf.prefix(count).map { UInt8(bitPattern: $0) }
        return String(bytes: bytes, encoding: .utf8) ?? ""
    }

    private static func makeError(code: Int, _ message: String) -> NSError {
        NSError(domain: "LocalLlm", code: code, userInfo: [NSLocalizedDescriptionKey: message])
    }
}
