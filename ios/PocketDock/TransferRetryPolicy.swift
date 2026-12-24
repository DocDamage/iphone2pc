import Foundation

/// A request that failed on the way to the PC, or that the PC answered with an error.
struct PocketDockRequestError: LocalizedError, Sendable {
    /// Missing when no answer arrived.
    var status: Int?
    var code: String?
    var message: String
    /// The PC's clock in milliseconds, sent when this device's clock is too far off.
    var serverTime: Double?

    var errorDescription: String? { message }

    static func unreachable(_ message: String) -> PocketDockRequestError {
        PocketDockRequestError(status: nil, code: nil, message: message, serverTime: nil)
    }

    static func response(status: Int, data: Data) -> PocketDockRequestError {
        let body = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        return PocketDockRequestError(
            status: status,
            code: body?["code"] as? String,
            message: body?["error"] as? String ?? "PocketDock rejected the request.",
            serverTime: (body?["serverTime"] as? NSNumber)?.doubleValue
        )
    }
}

/// Decides which failures are worth repeating and how long to wait first.
enum TransferRetryPolicy {
    static let chunkAttempts = 6
    /// Verifying a large file on the PC can outlast several request timeouts.
    static let completionAttempts = 12

    /// Seconds to wait before the next attempt, or nil when repeating cannot help.
    static func delay(
        afterAttempt attempt: Int,
        of limit: Int,
        status: Int?,
        code: String?
    ) -> Double? {
        guard attempt < limit, isTemporary(status: status, code: code) else { return nil }
        return min(15, pow(2, Double(attempt - 1)))
    }

    static func isTemporary(status: Int?, code: String?) -> Bool {
        guard let status else { return true }
        switch status {
        case 409: return code == "CHUNK_IN_PROGRESS" || code == "OFFSET_MISMATCH"
        case 408, 425, 429, 500, 502, 503, 504: return true
        default: return false
        }
    }
}
