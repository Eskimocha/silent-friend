import Foundation

/// 原生侧 GGUF 仓储：可多份并存；当前选用写在 UserDefaults。
/// 权重放 Application Support，不经 WKWebView。
enum LocalLlmModelStore {
    struct Spec: Sendable {
        let id: String
        let label: String
        let fileName: String
        let remoteURLs: [URL]
    }

    /// 可选中文小模型（Qwen2.5 Instruct GGUF）。默认 Q4；另备 Q5 便于「更换」。
    static let catalog: [Spec] = [
        Spec(
            id: "qwen25-05b-q4",
            label: "Qwen2.5 0.5B Instruct（Q4）",
            fileName: "qwen2.5-0.5b-instruct-q4_k_m.gguf",
            remoteURLs: [
                URL(string: "https://www.modelscope.cn/models/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/master/qwen2.5-0.5b-instruct-q4_k_m.gguf")!,
                URL(string: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf")!
            ]
        ),
        Spec(
            id: "qwen25-05b-q5",
            label: "Qwen2.5 0.5B Instruct（Q5）",
            fileName: "qwen2.5-0.5b-instruct-q5_k_m.gguf",
            remoteURLs: [
                URL(string: "https://www.modelscope.cn/models/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/master/qwen2.5-0.5b-instruct-q5_k_m.gguf")!,
                URL(string: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q5_k_m.gguf")!
            ]
        )
    ]

    private static let activeKey = "silent-friend.local-llm.active-model-id"
    private static let expectedMinBytes: Int64 = 50_000_000

    /// 兼容旧常量：当前选用的 HF 风格 id（展示用）。
    static var modelId: String { activeSpec.id }

    static var activeSpec: Spec {
        let saved = UserDefaults.standard.string(forKey: activeKey)
        if let saved, let hit = catalog.first(where: { $0.id == saved }) {
            return hit
        }
        // 旧版只写死 q4 文件名：若盘上已有该文件，视为默认。
        return catalog[0]
    }

    private static var directory: URL {
        let root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        let dir = root.appendingPathComponent("silent-friend-local-llm", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    static var modelURL: URL {
        directory.appendingPathComponent(activeSpec.fileName)
    }

    static func url(for spec: Spec) -> URL {
        directory.appendingPathComponent(spec.fileName)
    }

    static func modelFileSize(for spec: Spec? = nil) -> Int64 {
        let path = url(for: spec ?? activeSpec).path
        return (try? FileManager.default.attributesOfItem(atPath: path)[.size] as? NSNumber)?.int64Value ?? 0
    }

    static func isModelPresent(spec: Spec? = nil, expectedMinBytes: Int64 = expectedMinBytes) -> Bool {
        let target = spec ?? activeSpec
        let path = url(for: target).path
        return FileManager.default.fileExists(atPath: path) && modelFileSize(for: target) >= expectedMinBytes
    }

    static func setActiveModelId(_ id: String) throws {
        guard catalog.contains(where: { $0.id == id }) else {
            throw NSError(
                domain: "LocalLlm",
                code: 3,
                userInfo: [NSLocalizedDescriptionKey: "未知模型：\(id)"]
            )
        }
        UserDefaults.standard.set(id, forKey: activeKey)
    }

    /// 列出目录内已下载的模型（含未在 catalog 的残留文件）。
    static func listInstalled() -> [[String: Any]] {
        let active = activeSpec.id
        var rows: [[String: Any]] = []
        for spec in catalog {
            let present = isModelPresent(spec: spec)
            rows.append([
                "id": spec.id,
                "label": spec.label,
                "fileName": spec.fileName,
                "installed": present,
                "active": spec.id == active,
                "bytes": NSNumber(value: present ? modelFileSize(for: spec) : 0)
            ])
        }
        return rows
    }

    /// 只删未选用的完整/半截权重；正在用的那份不动。
    @discardableResult
    static func clearUnused() throws -> Int {
        let keep = Set(catalog.filter { $0.id == activeSpec.id }.map(\.fileName))
        let fm = FileManager.default
        let names = try fm.contentsOfDirectory(atPath: directory.path)
        var removed = 0
        for name in names {
            let base = name.replacingOccurrences(of: ".partial", with: "")
            if keep.contains(base) { continue }
            // 只清理本仓认识的 gguf / partial，避免误删别的文件
            let known = catalog.contains { $0.fileName == base }
            if !known && !name.hasSuffix(".gguf") && !name.hasSuffix(".gguf.partial") {
                continue
            }
            try? fm.removeItem(at: directory.appendingPathComponent(name))
            removed += 1
        }
        return removed
    }

    /// 分块下载到临时文件再替换；progress 0…1。
    static func ensureModel(
        specId: String? = nil,
        progress: @escaping @Sendable (Double, Int64, Int64) -> Void
    ) async throws {
        let spec: Spec
        if let specId {
            guard let found = catalog.first(where: { $0.id == specId }) else {
                throw NSError(
                    domain: "LocalLlm",
                    code: 3,
                    userInfo: [NSLocalizedDescriptionKey: "未知模型：\(specId)"]
                )
            }
            spec = found
        } else {
            spec = activeSpec
        }

        if isModelPresent(spec: spec) {
            let size = modelFileSize(for: spec)
            progress(1, size, size)
            return
        }

        var lastError: Error?
        for remote in spec.remoteURLs {
            do {
                try await download(spec: spec, from: remote, progress: progress)
                return
            } catch {
                lastError = error
            }
        }
        throw lastError ?? NSError(
            domain: "LocalLlm",
            code: 1,
            userInfo: [NSLocalizedDescriptionKey: "模型权重下载失败"]
        )
    }

    private static func download(
        spec: Spec,
        from remote: URL,
        progress: @escaping (Double, Int64, Int64) -> Void
    ) async throws {
        let dest = url(for: spec)
        let temp = directory.appendingPathComponent(spec.fileName + ".partial")
        if FileManager.default.fileExists(atPath: temp.path) {
            try? FileManager.default.removeItem(at: temp)
        }

        let (bytes, response) = try await URLSession.shared.bytes(from: remote)
        let total = response.expectedContentLength
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw NSError(
                domain: "LocalLlm",
                code: 2,
                userInfo: [NSLocalizedDescriptionKey: "下载 HTTP 失败：\(remote.host ?? "")"]
            )
        }

        FileManager.default.createFile(atPath: temp.path, contents: nil)
        let handle = try FileHandle(forWritingTo: temp)

        var written: Int64 = 0
        var buffer = Data()
        buffer.reserveCapacity(1024 * 256)
        do {
            for try await byte in bytes {
                buffer.append(byte)
                if buffer.count >= 256 * 1024 {
                    try handle.write(contentsOf: buffer)
                    written += Int64(buffer.count)
                    buffer.removeAll(keepingCapacity: true)
                    let pct = total > 0 ? Double(written) / Double(total) : 0
                    progress(min(0.99, pct), written, max(total, 0))
                }
            }
            if !buffer.isEmpty {
                try handle.write(contentsOf: buffer)
                written += Int64(buffer.count)
            }
            try handle.close()
        } catch {
            try? handle.close()
            throw error
        }

        if FileManager.default.fileExists(atPath: dest.path) {
            try FileManager.default.removeItem(at: dest)
        }
        try FileManager.default.moveItem(at: temp, to: dest)
        progress(1, written, written)
    }
}
