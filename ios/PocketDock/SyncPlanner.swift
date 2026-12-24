import Foundation

enum SyncAction: Equatable, Sendable {
    case none
    case upload
    case download
    /// Both sides changed. The iPhone version is kept under a new name.
    case keepBoth(sendsCopy: Bool)
    case archiveOnPhone
    case archiveOnPC
}

struct SyncStep: Equatable, Sendable, Identifiable {
    var id: String { path }
    let path: String
    let action: SyncAction
    /// Hash to remember once the step succeeds. Nil forgets the file.
    let snapshot: String?
}

struct SyncPlan: Equatable, Sendable {
    var steps: [SyncStep] = []
    /// Files left alone because their names or contents cannot be synchronized safely.
    var skipped: [String] = []
    var needsReview = false

    var changes: [SyncStep] { steps.filter { $0.action != .none } }
}

/// Decides what a folder sync does, without touching any files.
/// Hashes are compared with the last state both sides agreed on (`previous`).
enum SyncPlanner {
    static func plan(
        direction: String,
        deletionPolicy: String,
        local: [String: String],
        remote: [String: String],
        previous: [String: String],
        unavailable: Set<String> = []
    ) -> SyncPlan {
        let present = Set(local.keys).union(remote.keys).union(unavailable)
        // Windows treats "A.txt" and "a.txt" as one file, so syncing both would lose one.
        let spellings = Dictionary(grouping: present) { $0.lowercased() }
        var plan = SyncPlan()

        for path in present.union(previous.keys).sorted() {
            let isBlocked = !isPortable(path) || unavailable.contains(path) ||
                (spellings[path.lowercased()]?.count ?? 0) > 1
            if isBlocked {
                if present.contains(path) { plan.skipped.append(path) }
                plan.steps.append(SyncStep(path: path, action: .none, snapshot: previous[path]))
                continue
            }
            plan.steps.append(step(
                path: path,
                direction: direction,
                archives: deletionPolicy == "archive",
                local: local[path],
                remote: remote[path],
                previous: previous[path]
            ))
        }

        // A folder that looks mostly deleted is more often a missing drive or a wrong folder.
        let archived = plan.steps.filter {
            $0.action == .archiveOnPhone || $0.action == .archiveOnPC
        }.count
        plan.needsReview = archived >= 3 && archived * 2 >= previous.count
        return plan
    }

    private static func step(
        path: String,
        direction: String,
        archives: Bool,
        local: String?,
        remote: String?,
        previous: String?
    ) -> SyncStep {
        let sends = direction != "pc-to-iphone"
        let receives = direction != "iphone-to-pc"
        func result(_ action: SyncAction, _ snapshot: String?) -> SyncStep {
            SyncStep(path: path, action: action, snapshot: snapshot)
        }

        switch (local, remote) {
        case (nil, nil):
            return result(.none, nil)

        case let (local?, remote?):
            if local == remote { return result(.none, local) }
            if !receives { return result(.upload, local) }
            if local == previous { return result(.download, remote) }
            if !sends { return result(.keepBoth(sendsCopy: false), remote) }
            if remote == previous { return result(.upload, local) }
            return result(.keepBoth(sendsCopy: true), remote)

        case let (nil, remote?):
            let deletedOnPhone = remote == previous
            if sends && deletedOnPhone && archives { return result(.archiveOnPC, nil) }
            return receives ? result(.download, remote) : result(.none, nil)

        case let (local?, nil):
            let deletedOnPC = local == previous
            // A one-way phone backup restores files that disappeared from the PC.
            if receives && deletedOnPC && archives { return result(.archiveOnPhone, nil) }
            return sends ? result(.upload, local) : result(.none, previous)
        }
    }

    /// True when the name survives a round trip through Windows and the iPhone unchanged.
    /// Dot files are excluded because the iPhone hides them, which would look like deletions.
    static func isPortable(_ path: String) -> Bool {
        let parts = path.split(separator: "/", omittingEmptySubsequences: false)
        return !parts.isEmpty && parts.allSatisfy { isPortableName(String($0)) }
    }

    private static let reservedCharacters = CharacterSet(charactersIn: "<>:\"\\|?*")
        .union(CharacterSet(charactersIn: "\u{0}"..."\u{1F}"))
    private static let deviceNames: Set<String> = Set(
        ["con", "prn", "aux", "nul"] +
            (1...9).flatMap { ["com\($0)", "lpt\($0)"] }
    )

    private static func isPortableName(_ name: String) -> Bool {
        guard
            let first = name.first, let last = name.last,
            first != ".", last != ".",
            !first.isWhitespace, !last.isWhitespace,
            name.utf16.count <= 240,
            name.rangeOfCharacter(from: reservedCharacters) == nil,
            !name.contains("  "),
            !name.contains(where: { $0.isWhitespace && $0 != " " })
        else { return false }
        let stem = name.split(separator: ".").first.map { $0.lowercased() } ?? ""
        return !deviceNames.contains(stem)
    }
}
