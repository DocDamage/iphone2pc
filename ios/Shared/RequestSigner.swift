import CryptoKit
import Foundation

/// Proves that a request comes from the paired device and not from someone who read its
/// token off the network. Must match electron/core/request-signing.ts on the PC.
enum RequestSigner {
    /// Marks bodies that already carry their own AES-GCM authentication tag.
    static let sealedBody = "sealed"

    private static let signingContext = Data("PocketDock request signing v1".utf8)
    private static let queryCharacters = CharacterSet(
        charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~/"
    )

    static func headers(
        method: String,
        target: String,
        body: Data?,
        sealed: Bool,
        deviceKey: Data,
        timestamp: Int64,
        nonce: String = UUID().uuidString.lowercased()
    ) -> [String: String] {
        let contentHash = sealed ? sealedBody : hex(SHA256.hash(data: body ?? Data()))
        let signingKey = SymmetricKey(data: HMAC<SHA256>.authenticationCode(
            for: signingContext,
            using: SymmetricKey(data: deviceKey)
        ))
        let message = [method.uppercased(), target, String(timestamp), nonce, contentHash]
            .joined(separator: "\n")
        let signature = HMAC<SHA256>.authenticationCode(
            for: Data(message.utf8),
            using: signingKey
        )
        return [
            "X-PocketDock-Timestamp": String(timestamp),
            "X-PocketDock-Nonce": nonce,
            "X-PocketDock-Content-SHA256": contentHash,
            "X-PocketDock-Signature": hex(signature)
        ]
    }

    /// The path and query exactly as they are sent.
    static func target(of url: URL) -> String {
        guard let parts = URLComponents(url: url.absoluteURL, resolvingAgainstBaseURL: true) else {
            return url.path
        }
        let path = parts.percentEncodedPath.isEmpty ? "/" : parts.percentEncodedPath
        return parts.percentEncodedQuery.map { "\(path)?\($0)" } ?? path
    }

    /// `.urlQueryAllowed` leaves "&", "+" and "=" alone, which corrupts file names using them.
    static func queryValue(_ value: String) -> String {
        value.addingPercentEncoding(withAllowedCharacters: queryCharacters) ?? ""
    }

    static func timestamp(clockOffset: Double) -> Int64 {
        Int64(Date().timeIntervalSince1970 * 1000 + clockOffset)
    }

    private static func hex<Bytes: Sequence>(_ bytes: Bytes) -> String where Bytes.Element == UInt8 {
        bytes.map { String(format: "%02x", $0) }.joined()
    }
}
