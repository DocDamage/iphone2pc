import XCTest

final class SyncPlannerTests: XCTestCase {
    private func action(
        _ direction: String,
        local: String?,
        remote: String?,
        previous: String?,
        policy: String = "archive"
    ) -> SyncAction? {
        func files(_ hash: String?) -> [String: String] { hash.map { ["a.txt": $0] } ?? [:] }
        return SyncPlanner.plan(
            direction: direction,
            deletionPolicy: policy,
            local: files(local),
            remote: files(remote),
            previous: files(previous)
        ).steps.first?.action
    }

    func testTwoWay() {
        let way = "two-way"
        XCTAssertEqual(action(way, local: "1", remote: "1", previous: nil), SyncAction.none)
        XCTAssertEqual(action(way, local: "2", remote: "1", previous: "1"), .upload)
        XCTAssertEqual(action(way, local: "1", remote: "2", previous: "1"), .download)
        XCTAssertEqual(action(way, local: "2", remote: "3", previous: "1"), .keepBoth(sendsCopy: true))
        XCTAssertEqual(action(way, local: "2", remote: "3", previous: nil), .keepBoth(sendsCopy: true))
        XCTAssertEqual(action(way, local: nil, remote: "1", previous: "1"), .archiveOnPC)
        XCTAssertEqual(action(way, local: nil, remote: "2", previous: "1"), .download)
        XCTAssertEqual(action(way, local: "1", remote: nil, previous: "1"), .archiveOnPhone)
        XCTAssertEqual(action(way, local: "2", remote: nil, previous: "1"), .upload)
        XCTAssertEqual(
            action(way, local: nil, remote: "1", previous: "1", policy: "ignore"), .download
        )
        XCTAssertEqual(
            action(way, local: "1", remote: nil, previous: "1", policy: "ignore"), .upload
        )
    }

    func testPhoneToPCNeverArchivesPhoneFiles() {
        let way = "iphone-to-pc"
        XCTAssertEqual(action(way, local: "1", remote: nil, previous: "1"), .upload)
        XCTAssertEqual(action(way, local: "1", remote: "2", previous: "1"), .upload)
        XCTAssertEqual(action(way, local: nil, remote: "1", previous: "1"), .archiveOnPC)
        XCTAssertEqual(action(way, local: nil, remote: "1", previous: nil), SyncAction.none)
    }

    func testPCToPhoneNeverChangesPCFiles() {
        let way = "pc-to-iphone"
        XCTAssertEqual(action(way, local: "2", remote: "1", previous: "1"), .keepBoth(sendsCopy: false))
        XCTAssertEqual(action(way, local: "1", remote: "2", previous: "1"), .download)
        XCTAssertEqual(action(way, local: nil, remote: "1", previous: "1"), .download)
        XCTAssertEqual(action(way, local: "1", remote: nil, previous: "1"), .archiveOnPhone)
        XCTAssertEqual(action(way, local: "2", remote: nil, previous: "1"), SyncAction.none)
        XCTAssertEqual(action(way, local: "1", remote: nil, previous: nil), SyncAction.none)
    }

    func testLeavesUnsafeNamesAndEvictedFilesAlone() {
        let previous = ["cloud.txt": "1", ".env": "1"]
        let plan = SyncPlanner.plan(
            direction: "two-way",
            deletionPolicy: "archive",
            local: ["a:b.txt": "1", "Note.txt": "1"],
            remote: [".env": "1", "note.txt": "2", "cloud.txt": "1", "con.txt": "1"],
            previous: previous,
            unavailable: ["cloud.txt"]
        )
        XCTAssertEqual(plan.changes, [])
        XCTAssertEqual(Set(plan.skipped), [
            "a:b.txt", "Note.txt", "note.txt", ".env", "cloud.txt", "con.txt"
        ])
        for (path, hash) in previous {
            XCTAssertEqual(plan.steps.first { $0.path == path }?.snapshot, hash)
        }
    }

    func testAsksForReviewWhenMostFilesLookDeleted() {
        let previous = Dictionary(uniqueKeysWithValues: (1...10).map { ("\($0).txt", "1") })
        func review(missing: Int) -> Bool {
            SyncPlanner.plan(
                direction: "two-way",
                deletionPolicy: "archive",
                local: previous.filter { Int($0.key.dropLast(4))! > missing },
                remote: previous,
                previous: previous
            ).needsReview
        }
        XCTAssertFalse(review(missing: 2))
        XCTAssertTrue(review(missing: 10))
    }
}
