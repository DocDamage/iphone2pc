import CryptoKit
import Foundation

actor FolderSyncService {
    private struct HashedFile {
        let size: Int
        let modified: Date
        let hash: String
    }

    private struct LocalManifest {
        var files: [String: String] = [:]
        /// Files iCloud has moved off this iPhone. They exist, but cannot be compared.
        var unavailable: Set<String> = []
    }

    private let bookmarkPrefix = "PocketDock.sync-bookmark."
    private let snapshotPrefix = "PocketDock.sync-snapshot."
    /// Keeps a sync that follows a preview from hashing every file twice.
    private var hashes: [URL: HashedFile] = [:]

    func saveFolder(_ folder: URL, for profileId: UUID) throws {
        let scoped = folder.startAccessingSecurityScopedResource()
        defer { if scoped { folder.stopAccessingSecurityScopedResource() } }
        let bookmark = try folder.bookmarkData()
        let key = bookmarkPrefix + profileId.uuidString
        // The history describes the old folder. Against a new one it would read as deletions.
        if let current = self.folder(for: profileId),
           current.standardizedFileURL != folder.standardizedFileURL {
            UserDefaults.standard.removeObject(forKey: snapshotPrefix + profileId.uuidString)
        }
        UserDefaults.standard.set(bookmark, forKey: key)
    }

    func folder(for profileId: UUID) -> URL? {
        let key = bookmarkPrefix + profileId.uuidString
        guard let bookmark = UserDefaults.standard.data(forKey: key) else { return nil }
        var stale = false
        let url = try? URL(
            resolvingBookmarkData: bookmark,
            options: [.withoutUI],
            relativeTo: nil,
            bookmarkDataIsStale: &stale
        )
        if stale, let url {
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            if let refreshed = try? url.bookmarkData() {
                UserDefaults.standard.set(refreshed, forKey: key)
            }
        }
        return url
    }

    /// Compares both folders without changing anything.
    func preview(profile: MobileSyncProfile, client: PocketDockClient) async throws -> SyncPlan {
        let root = try requireFolder(profile)
        let scoped = root.startAccessingSecurityScopedResource()
        defer { if scoped { root.stopAccessingSecurityScopedResource() } }
        return try await compare(root: root, profile: profile, client: client).plan
    }

    /// Carries out `approved`. Stops if either folder has changed since it was made.
    func synchronize(
        profile: MobileSyncProfile,
        client: PocketDockClient,
        approved: SyncPlan,
        progress: @escaping @Sendable (String) -> Void
    ) async throws {
        let root = try requireFolder(profile)
        let scoped = root.startAccessingSecurityScopedResource()
        defer { if scoped { root.stopAccessingSecurityScopedResource() } }
        let (plan, remote) = try await compare(root: root, profile: profile, client: client)
        guard plan == approved else {
            throw PocketDockError.server(
                "Files changed after the preview, so nothing was synced. Preview the changes again."
            )
        }

        var snapshot = loadSnapshot(profile.id)
        // Save on every exit, so an interrupted sync continues where it stopped.
        defer { saveSnapshot(snapshot, profile.id) }
        for step in plan.steps where step.action == .none {
            snapshot[step.path] = step.snapshot
        }

        let stamp = Self.timestamp("yyyy-MM-dd HH-mm-ss")
        var completed = 0
        for step in plan.changes where step.action != .archiveOnPC {
            try Task.checkCancellation()
            let file = root.appendingPathComponent(step.path)
            switch step.action {
            case .none, .archiveOnPC:
                break
            case .upload:
                progress("Sending \(step.path)")
                try await send(file, as: step.path, profile: profile, client: client)
            case .download:
                progress("Receiving \(step.path)")
                try await receive(
                    remote[step.path], to: file, expecting: snapshot[step.path],
                    preserving: nil, profile: profile, client: client
                )
            case .keepBoth(let sendsCopy):
                progress("Keeping both versions of \(step.path)")
                let copy = conflictURL(for: file)
                try await receive(
                    remote[step.path], to: file, expecting: nil,
                    preserving: copy, profile: profile, client: client
                )
                if sendsCopy {
                    let copyPath = (step.path as NSString).deletingLastPathComponent
                    let name = copy.lastPathComponent
                    try await send(
                        copy,
                        as: copyPath.isEmpty ? name : "\(copyPath)/\(name)",
                        profile: profile,
                        client: client
                    )
                }
            case .archiveOnPhone:
                progress("Archiving \(step.path)")
                try requireUnchanged(file, hash: snapshot[step.path])
                let archive = root
                    .appendingPathComponent(".PocketDock Archive")
                    .appendingPathComponent(stamp)
                    .appendingPathComponent(step.path)
                try createParent(of: archive)
                try FileManager.default.moveItem(at: file, to: archive)
            }
            snapshot[step.path] = step.snapshot
            completed += 1
            if completed.isMultiple(of: 20) { saveSnapshot(snapshot, profile.id) }
        }

        let archivedOnPC = plan.changes.filter { $0.action == .archiveOnPC }.map(\.path)
        for start in stride(from: 0, to: archivedOnPC.count, by: 1_000) {
            let paths = Array(archivedOnPC[start..<min(start + 1_000, archivedOnPC.count)])
            progress("Archiving \(archivedOnPC.count) deleted PC files")
            try await client.archiveSyncFiles(profileId: profile.id, relativePaths: paths)
            for path in paths { snapshot[path] = nil }
        }
        progress(
            plan.skipped.isEmpty
                ? "Folder sync complete"
                : "Folder sync complete · \(plan.skipped.count) files skipped"
        )
    }

    private func requireFolder(_ profile: MobileSyncProfile) throws -> URL {
        guard let root = folder(for: profile.id) else {
            throw PocketDockError.server("Choose an iPhone Files folder for this profile.")
        }
        return root
    }

    private func compare(
        root: URL,
        profile: MobileSyncProfile,
        client: PocketDockClient
    ) async throws -> (plan: SyncPlan, remote: [String: MobileSyncManifestEntry]) {
        let entries = try await client.syncManifest(profileId: profile.id)
        let remote = Dictionary(entries.map { ($0.relativePath, $0) }) { first, _ in first }
        let local = try localManifest(root: root, extensions: profile.includeExtensions)
        let plan = SyncPlanner.plan(
            direction: profile.direction,
            deletionPolicy: profile.deletionPolicy,
            local: local.files,
            remote: remote.mapValues(\.sha256),
            previous: loadSnapshot(profile.id),
            unavailable: local.unavailable
        )
        return (plan, remote)
    }

    private func send(
        _ file: URL,
        as relativePath: String,
        profile: MobileSyncProfile,
        client: PocketDockClient
    ) async throws {
        try await client.upload(
            fileURL: file,
            syncProfileId: profile.id,
            relativePath: relativePath
        ) { _, _ in }
    }

    /// Downloads beside the folder first, so a failed transfer never damages the current file.
    private func receive(
        _ entry: MobileSyncManifestEntry?,
        to destination: URL,
        expecting previousHash: String?,
        preserving copy: URL?,
        profile: MobileSyncProfile,
        client: PocketDockClient
    ) async throws {
        guard let entry else { throw PocketDockError.integrityFailure }
        let files = FileManager.default
        let temporary = files.temporaryDirectory
            .appendingPathComponent("PocketDock-\(UUID().uuidString).sync")
        defer { try? files.removeItem(at: temporary) }
        try await client.downloadSyncFile(
            profileId: profile.id,
            entry: entry,
            destination: temporary
        )
        try? files.setAttributes(
            [.modificationDate: Date(timeIntervalSince1970: entry.modifiedAt / 1000)],
            ofItemAtPath: temporary.path
        )
        try createParent(of: destination)
        if let copy {
            try files.moveItem(at: destination, to: copy)
        } else if files.fileExists(atPath: destination.path) {
            try requireUnchanged(destination, hash: previousHash)
            _ = try files.replaceItemAt(destination, withItemAt: temporary)
            return
        }
        try files.moveItem(at: temporary, to: destination)
    }

    private func requireUnchanged(_ file: URL, hash: String?) throws {
        guard try sha256(file) == hash else {
            throw PocketDockError.server(
                "\(file.lastPathComponent) was edited during the sync. Sync again to include it."
            )
        }
    }

    private func createParent(of file: URL) throws {
        try FileManager.default.createDirectory(
            at: file.deletingLastPathComponent(),
            withIntermediateDirectories: true
        )
    }

    private func localManifest(root: URL, extensions: [String]) throws -> LocalManifest {
        let allowed = Set(extensions.map { $0.lowercased().replacingOccurrences(of: ".", with: "") })
        let keys: [URLResourceKey] = [
            .isRegularFileKey, .isDirectoryKey, .isSymbolicLinkKey,
            .fileSizeKey, .contentModificationDateKey
        ]
        var failure: Error?
        guard
            try root.checkResourceIsReachable(),
            let enumerator = FileManager.default.enumerator(
                at: root,
                includingPropertiesForKeys: keys,
                options: [.producesRelativePathURLs],
                errorHandler: { _, error in
                    failure = error
                    return false
                }
            )
        else { throw CocoaError(.fileReadNoPermission) }

        var result = LocalManifest()
        for case let file as URL in enumerator {
            let name = file.lastPathComponent
            let values = try file.resourceValues(forKeys: Set(keys))
            if name.hasPrefix(".") {
                if values.isDirectory == true { enumerator.skipDescendants() }
                if name.hasSuffix(".icloud") {
                    let original = String(name.dropFirst().dropLast(".icloud".count))
                    let parent = (file.relativePath as NSString).deletingLastPathComponent
                    result.unavailable.insert(parent.isEmpty ? original : "\(parent)/\(original)")
                }
                continue
            }
            guard values.isRegularFile == true, values.isSymbolicLink != true else { continue }
            if !allowed.isEmpty && !allowed.contains(file.pathExtension.lowercased()) { continue }
            result.files[file.relativePath] = try cachedHash(
                file.absoluteURL,
                size: values.fileSize,
                modified: values.contentModificationDate
            )
            if result.files.count > 50_000 {
                throw PocketDockError.server("A sync folder is limited to 50,000 files.")
            }
        }
        // A partial listing would make every unread file look deleted.
        if let failure { throw failure }
        return result
    }

    private func cachedHash(_ file: URL, size: Int?, modified: Date?) throws -> String {
        if let known = hashes[file], known.size == size, known.modified == modified {
            return known.hash
        }
        let hash = try sha256(file)
        if let size, let modified {
            hashes[file] = HashedFile(size: size, modified: modified, hash: hash)
        }
        return hash
    }

    private func sha256(_ url: URL) throws -> String {
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        var hasher = SHA256()
        while let data = try handle.read(upToCount: 1024 * 1024), !data.isEmpty {
            hasher.update(data: data)
        }
        return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }

    private static func timestamp(_ format: String) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = format
        return formatter.string(from: Date())
    }

    private func conflictURL(for file: URL) -> URL {
        let suffix = " (iPhone conflict \(Self.timestamp("yyyy-MM-dd HH-mm-ss")))"
        let base = file.deletingLastPathComponent()
            .appendingPathComponent(file.deletingPathExtension().lastPathComponent + suffix)
        return file.pathExtension.isEmpty ? base : base.appendingPathExtension(file.pathExtension)
    }

    private func loadSnapshot(_ id: UUID) -> [String: String] {
        guard
            let data = UserDefaults.standard.data(forKey: snapshotPrefix + id.uuidString),
            let snapshot = try? JSONDecoder().decode([String: String].self, from: data)
        else { return [:] }
        return snapshot
    }

    private func saveSnapshot(_ snapshot: [String: String], _ id: UUID) {
        UserDefaults.standard.set(
            try? JSONEncoder().encode(snapshot),
            forKey: snapshotPrefix + id.uuidString
        )
    }
}
