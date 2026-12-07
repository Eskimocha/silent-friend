import Foundation

/// 原生推理引擎协议。真正推理在进程内跑（llama.cpp），不经过 WKWebView。
protocol LocalLlmEngine: AnyObject {
    var engineId: String { get }
    var isLinked: Bool { get }
    func generate(messages: [[String: String]], maxNewTokens: Int) async throws -> String
}

/// 后备：Package 解析失败或未链上 LlamaSwift 时仍给出明确错误（不静默）。
final class UnlinkedLocalLlmEngine: LocalLlmEngine {
    let engineId = "unlinked-stub"
    let isLinked = false

    func generate(messages: [[String: String]], maxNewTokens: Int) async throws -> String {
        let _ = (messages, maxNewTokens)
        throw NSError(
            domain: "LocalLlm",
            code: 10,
            userInfo: [
                NSLocalizedDescriptionKey:
                    "原生推理后端尚未链接。权重可经 ensureReady 下载到 Application Support；"
                    + "请确认 Package.swift 已依赖 mattt/llama.swift，且 Xcode 真机编译成功。"
            ]
        )
    }
}

enum LocalLlmEngineFactory {
    /// 工厂入口：返回已链接的 llama.cpp 引擎（路径按当前选用模型动态解析）。
    static func makeEngine() -> LocalLlmEngine {
        LlamaCppLocalLlmEngine()
    }
}
