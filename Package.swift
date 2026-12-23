// swift-tools-version: 6.0
import PackageDescription

// Used by React Native's Swift Package Manager setup (React Native 0.87 and later).
// CocoaPods uses react-native-wavpack-decoder.podspec instead.
//
// React Native links this directory into the app as
// build/generated/autolinking/libs/ReactNativeTinyWavpackDecoder, and Swift Package Manager
// resolves the path of the ReactNative package from there. The package and product name must
// match "swiftpmConfig.name" in package.json.
let package = Package(
    name: "ReactNativeTinyWavpackDecoder",
    platforms: [.iOS(.v15)],
    products: [
        .library(name: "ReactNativeTinyWavpackDecoder", targets: ["ReactNativeTinyWavpackDecoder"]),
    ],
    dependencies: [
        .package(name: "ReactNative", path: "../../../../xcframeworks"),
    ],
    // Two targets keep each path narrow: a single target at the package root would also pick up
    // resources from node_modules and example when the library is linked from its repository.
    targets: [
        .target(
            name: "TinyWavPack",
            path: "src/tiny-wavpack",
            exclude: ["lib/license.txt", "lib/readme.txt"],
            publicHeadersPath: "common",
            cSettings: [.headerSearchPath("lib")]
        ),
        .target(
            name: "ReactNativeTinyWavpackDecoder",
            dependencies: [
                "TinyWavPack",
                .product(name: "ReactHeaders", package: "ReactNative"),
                .product(name: "ReactNativeHeaders", package: "ReactNative"),
                .product(name: "ReactNativeDependenciesHeaders", package: "ReactNative"),
            ],
            path: "ios",
            // The npm package ships the generated spec, so the codegen output of the app is not needed.
            sources: ["TinyWavPackDecoder.mm", "generated/RNTinyWavPackDecoderSpec"],
            publicHeadersPath: ".",
            cxxSettings: [
                .headerSearchPath("generated/RNTinyWavPackDecoderSpec"),
                // The prebuilt React Native is compiled with the same defines.
                .define("DEBUG", .when(configuration: .debug)),
                .define("NDEBUG", .when(configuration: .release)),
            ],
            linkerSettings: [.linkedFramework("AVFoundation")]
        ),
    ],
    cxxLanguageStandard: .cxx20
)
