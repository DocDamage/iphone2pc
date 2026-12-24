import XCTest

final class TransferRetryPolicyTests: XCTestCase {
    private func delay(_ attempt: Int, status: Int?, code: String? = nil) -> Double? {
        TransferRetryPolicy.delay(afterAttempt: attempt, of: 6, status: status, code: code)
    }

    func testRetriesTemporaryFailuresWithGrowingDelays() {
        XCTAssertEqual((1...5).map { delay($0, status: nil) }, [1, 2, 4, 8, 15])
        XCTAssertNil(delay(6, status: nil))
        XCTAssertEqual(delay(1, status: 429), 1)
        XCTAssertEqual(delay(1, status: 409, code: "CHUNK_IN_PROGRESS"), 1)
    }

    func testStopsWhenRepeatingCannotHelp() {
        for status in [400, 401, 403, 404, 410, 413, 422, 423, 507] {
            XCTAssertNil(delay(1, status: status), "\(status)")
        }
        XCTAssertNil(delay(1, status: 409, code: "INCOMPLETE"))
    }

    func testReadsErrorDetailsFromThePC() {
        let body = Data(#"{"code":"CLOCK_SKEW","error":"Clocks differ.","serverTime":1800000000000}"#.utf8)
        let error = PocketDockRequestError.response(status: 401, data: body)
        XCTAssertEqual(error.code, "CLOCK_SKEW")
        XCTAssertEqual(error.serverTime, 1_800_000_000_000)
        XCTAssertEqual(error.localizedDescription, "Clocks differ.")
    }
}
