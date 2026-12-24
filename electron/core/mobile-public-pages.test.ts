import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("PocketDock public mobile pages", () => {
  it("loads the portable crypto bundle before private-share code", async () => {
    const [html, share, cryptoEntry] = await Promise.all([
      readFile("public/mobile/share.html", "utf8"),
      readFile("public/mobile/share.js", "utf8"),
      readFile("scripts/mobile-crypto-entry.ts", "utf8")
    ]);

    expect(html.indexOf('/mobile-crypto.js')).toBeGreaterThan(-1);
    expect(html.indexOf('/mobile-crypto.js')).toBeLessThan(html.indexOf('/share.js'));
    expect(share).toContain("globalThis.PocketDockCrypto.decrypt");
    expect(share).toContain("globalThis.PocketDockCrypto.sha256");
    expect(cryptoEntry).toContain("sha256,");
  });

  it("keeps private bearer fragments available across refresh and copy", async () => {
    const [share, request] = await Promise.all([
      readFile("public/mobile/share.js", "utf8"),
      readFile("public/mobile/request.js", "utf8")
    ]);

    expect(share).not.toContain("history.replaceState");
    expect(request).not.toContain("history.replaceState");
  });

  it("encrypts file request uploads with AES-256-GCM and loads portable crypto", async () => {
    const [requestHtml, requestJs] = await Promise.all([
      readFile("public/mobile/request.html", "utf8"),
      readFile("public/mobile/request.js", "utf8")
    ]);
    expect(requestHtml).toContain("/mobile-crypto.js");
    expect(requestJs).toContain("X-PocketDock-Encrypted");
    expect(requestJs).toContain("chunked-aes-256-gcm");
    expect(requestJs).toContain("AES-256-GCM");
  });

  it("supports recoverable renderer interactions without browser dialogs", async () => {
    const [app, clipboardPage, mobile] = await Promise.all([
      readFile("src/App.tsx", "utf8"),
      readFile("src/pages/ClipboardPage.tsx", "utf8"),
      readFile("public/mobile/mobile.js", "utf8")
    ]);

    expect(app).not.toContain("window.prompt(");
    expect(clipboardPage).not.toContain("window.prompt(");
    expect(clipboardPage).toContain("await onSend(content);");
    expect(clipboardPage.indexOf("await onSend(content);")).toBeLessThan(
      clipboardPage.indexOf('setContent("");')
    );
    expect(mobile).toContain('["completed", "cancelled", "failed"]');
  });
});
