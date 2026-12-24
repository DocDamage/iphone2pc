import SwiftUI

struct SyncPreview: Identifiable {
    let profile: MobileSyncProfile
    let plan: SyncPlan
    var id: UUID { profile.id }
}

/// Lists what a folder sync would do before anything is changed.
struct SyncPreviewView: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss
    let preview: SyncPreview

    private struct Group: Identifiable {
        var id: String { title }
        let title: String
        let symbol: String
        let paths: [String]
    }

    private var groups: [Group] {
        func paths(_ matches: (SyncAction) -> Bool) -> [String] {
            preview.plan.changes.filter { matches($0.action) }.map(\.path)
        }
        return [
            Group(title: "Send to PC", symbol: "arrow.up.circle",
                  paths: paths { $0 == .upload }),
            Group(title: "Receive from PC", symbol: "arrow.down.circle",
                  paths: paths { $0 == .download }),
            Group(title: "Changed on both, keep both", symbol: "doc.on.doc",
                  paths: paths { if case .keepBoth = $0 { true } else { false } }),
            Group(title: "Archive on iPhone", symbol: "archivebox",
                  paths: paths { $0 == .archiveOnPhone }),
            Group(title: "Archive on PC", symbol: "archivebox",
                  paths: paths { $0 == .archiveOnPC }),
            Group(title: "Skipped", symbol: "exclamationmark.triangle",
                  paths: preview.plan.skipped)
        ].filter { !$0.paths.isEmpty }
    }

    var body: some View {
        NavigationStack {
            List {
                if preview.plan.needsReview {
                    Label(
                        "Many files look deleted. Check that the right folders are connected before you continue.",
                        systemImage: "exclamationmark.triangle.fill"
                    )
                    .foregroundStyle(.orange)
                }
                if preview.plan.changes.isEmpty {
                    Label("Both folders already match.", systemImage: "checkmark.circle")
                }
                ForEach(groups) { group in
                    Section {
                        ForEach(group.paths.prefix(100), id: \.self) { path in
                            Text(path).font(.callout)
                        }
                        if group.paths.count > 100 {
                            Text("and \(group.paths.count - 100) more")
                                .foregroundStyle(.secondary)
                        }
                    } header: {
                        Label("\(group.title) (\(group.paths.count))", systemImage: group.symbol)
                    } footer: {
                        if group.title == "Skipped" {
                            Text("These names do not work on both devices, or iCloud has not downloaded the file.")
                        }
                    }
                }
            }
            .navigationTitle(preview.profile.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Sync") {
                        dismiss()
                        Task { await model.applySync(preview) }
                    }
                    .disabled(preview.plan.changes.isEmpty)
                }
            }
        }
    }
}
