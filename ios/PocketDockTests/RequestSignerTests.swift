import CryptoKit
import XCTest

final class RequestSignerTests: XCTestCase {
    /// The same vector is checked by electron/core/transfer-reliability.test.ts.
    func testMatchesThePCImplementation() {
        let headers = RequestSigner.headers(
            method: "POST",
            target: "/api/sync/abc/file?path=A%20%26%20B.txt",
            body: Data("{}".utf8),
            sealed: false,
            deviceKey: Data(0..<32),
            timestamp: 1_800_000_000_000,
            nonce: "0123456789abcdef"
        )
        XCTAssertEqual(
            headers["X-PocketDock-Signature"],
            "bbee79669a991ae4617fbf84e3ce3a1756523468e96e665b88484e1ed524ab84"
        )
    }

    func testTargetKeepsTheEncodingThatIsSent() throws {
        let name = RequestSigner.queryValue("A & B+1=é.txt")
        XCTAssertEqual(name, "A%20%26%20B%2B1%3D%C3%A9.txt")
        let base = try XCTUnwrap(URL(string: "http://192.168.1.5:42890/"))
        let url = try XCTUnwrap(URL(string: "/api/drive?path=\(name)", relativeTo: base))
        XCTAssertEqual(RequestSigner.target(of: url), "/api/drive?path=\(name)")
    }
}
