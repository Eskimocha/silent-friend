// swift-tools-version: 6.0
import PackageDescription

/// Capacitor 本地推理插件：通过 mattt/llama.swift 链接 llama.cpp XCFramework。
///
/// Xcode 注意：
/// 1. Deployment Target ≥ iOS 16（与 llama.swift 一致）
/// 2. **真机**编译（上游 XCFramework 无 iOS Simulator slice）
/// 3. File → Packages → Resolve Package Versions
let package = Package(
    name: "SilentFriendLocalLlm",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "SilentFriendLocalLlm",
            targets: ["LocalLlmPlugin"]
        )
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0"),
        // llama.cpp C API via prebuilt XCFramework (device arm64)
        .package(url: "https://github.com/mattt/llama.swift.git", exact: "3.0.0"),
    ],
    targets: [
        .target(
            name: "LocalLlmPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                .product(name: "LlamaSwift", package: "llama.swift"),
            ],
            path: "ios/Sources/LocalLlmPlugin"
        )
    ]
)
