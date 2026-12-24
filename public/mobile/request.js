(() => {
  "use strict";

  const CHUNK_SIZE = 4 * 1024 * 1024;
  const id = new URLSearchParams(location.search).get("id") || "";
  const fragment = new URLSearchParams(location.hash.slice(1));
  const token = fragment.get("token") || "";
  const rawKey = fragment.get("key") || "";
  const browserCrypto = globalThis.crypto;
  const picker = document.getElementById("request-files");
  const send = document.getElementById("request-send");
  const queue = document.getElementById("request-queue");
  const title = document.getElementById("request-title");
  const detail = document.getElementById("request-detail");
  const limits = document.getElementById("request-limits");
  const error = document.getElementById("request-error");
  const toast = document.getElementById("toast");
  let requestInfo;
  let importedKey;

  function base64UrlBytes(value) {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
    return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
  }

  function secureRandomBytes(length) {
    const bytes = new Uint8Array(length);
    if (browserCrypto?.getRandomValues) {
      browserCrypto.getRandomValues(bytes);
      return bytes;
    }
    throw new Error("This browser cannot generate secure encryption nonces.");
  }

  function formatBytes(bytes) {
    const units = ["B", "KB", "MB", "GB"];
    const power = Math.min(Math.floor(Math.log(Math.max(1, bytes)) / Math.log(1024)), 3);
    return `${(bytes / 1024 ** power).toFixed(power ? 1 : 0)} ${units[power]}`;
  }

  function showToast(message) {
    toast.textContent = message;
    toast.hidden = false;
    requestAnimationFrame(() => toast.classList.add("show"));
    setTimeout(() => {
      toast.classList.remove("show");
      setTimeout(() => { toast.hidden = true; }, 220);
    }, 4_500);
  }

  async function encryptionKey() {
    if (!importedKey) {
      const raw = base64UrlBytes(rawKey);
      if (browserCrypto?.subtle) {
        try {
          importedKey = {
            mode: "webcrypto",
            value: await browserCrypto.subtle.importKey(
              "raw",
              raw,
              "AES-GCM",
              false,
              ["encrypt"]
            )
          };
        } catch {
          // iOS does not expose Web Crypto to ordinary HTTP LAN origins.
        }
      }
      if (!importedKey && globalThis.PocketDockCrypto?.encrypt) {
        importedKey = { mode: "portable", value: raw };
      }
      if (!importedKey) {
        throw new Error("PocketDock encryption could not start in this browser.");
      }
    }
    return importedKey;
  }

  async function encryptChunk(offset, plaintext) {
    const iv = secureRandomBytes(12);
    const aad = new TextEncoder().encode(`file-request:${id}:${offset}:${plaintext.length}`);
    const key = await encryptionKey();
    const ciphertext = key.mode === "webcrypto"
      ? new Uint8Array(
          await browserCrypto.subtle.encrypt(
            { name: "AES-GCM", iv, additionalData: aad, tagLength: 128 },
            key.value,
            plaintext
          )
        )
      : globalThis.PocketDockCrypto.encrypt(key.value, iv, aad, plaintext);
    const header = new Uint8Array(16);
    new DataView(header.buffer).setUint32(0, plaintext.length, false);
    header.set(iv, 4);
    return [header, ciphertext];
  }

  async function encryptFile(file, onProgress) {
    const parts = [];
    for (let offset = 0; offset < file.size; offset += CHUNK_SIZE) {
      const slice = file.slice(offset, Math.min(file.size, offset + CHUNK_SIZE));
      const plaintext = new Uint8Array(await slice.arrayBuffer());
      const frame = await encryptChunk(offset, plaintext);
      parts.push(...frame);
      if (onProgress) onProgress(Math.min(100, Math.round(((offset + plaintext.length) / file.size) * 100)));
    }
    return new Blob(parts, { type: "application/octet-stream" });
  }

  async function authenticatedFetch(route, options = {}) {
    const headers = new Headers(options.headers || {});
    headers.set("X-PocketDock-Request-Token", token);
    const response = await fetch(route, { ...options, headers });
    if (!response.ok) {
      let message = `File request failed (${response.status}).`;
      try { message = (await response.json()).error || message; } catch {}
      throw new Error(message);
    }
    return response;
  }

  function renderQueue() {
    const selected = [...picker.files];
    queue.innerHTML = "";
    for (const file of selected) {
      const row = document.createElement("article");
      row.className = "request-file";
      const name = document.createElement("strong");
      name.textContent = file.name;
      const size = document.createElement("span");
      size.textContent = formatBytes(file.size);
      row.append(name, size);
      queue.append(row);
    }
    const tooMany = requestInfo && selected.length > requestInfo.remainingFiles;
    const tooLarge = requestInfo && selected.some((file) => file.size > requestInfo.maxFileSize);
    error.textContent = tooMany
      ? `Choose no more than ${requestInfo.remainingFiles} files.`
      : tooLarge
        ? `Each file must be ${formatBytes(requestInfo.maxFileSize)} or smaller.`
        : "";
    send.disabled = !selected.length || tooMany || tooLarge;
  }

  async function upload() {
    const selected = [...picker.files];
    send.disabled = true;
    send.setAttribute("aria-busy", "true");
    error.textContent = "";
    try {
      for (let index = 0; index < selected.length; index += 1) {
        const file = selected[index];
        if (!file.size) throw new Error(`${file.name} is empty.`);
        send.textContent = `Encrypting ${index + 1} of ${selected.length}…`;
        const encryptedBody = await encryptFile(file, (percent) => {
          send.textContent = `Encrypting ${index + 1} of ${selected.length} (${percent}%)…`;
        });
        send.textContent = `Sending ${index + 1} of ${selected.length}…`;
        const response = await authenticatedFetch(`/api/file-requests/${id}/files`, {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
            "X-PocketDock-Encrypted": "chunked-aes-256-gcm",
            "X-PocketDock-File-Name": encodeURIComponent(file.name),
            "X-PocketDock-File-Mime": file.type || "application/octet-stream",
            "X-PocketDock-Plain-Size": String(file.size)
          },
          body: encryptedBody
        });
        const result = await response.json();
        showToast(
          result.pendingApproval
            ? `${file.name} encrypted & waiting for approval`
            : `${file.name} encrypted & arrived safely`
        );
      }
      picker.value = "";
      queue.innerHTML = "";
      detail.textContent = "Transfer complete. You can close this page.";
    } catch (caught) {
      error.textContent = caught.message;
    } finally {
      send.textContent = "Send to PC";
      send.removeAttribute("aria-busy");
      renderQueue();
    }
  }

  async function boot() {
    if (!id || !token || !rawKey) {
      title.textContent = "Request unavailable";
      error.textContent = "This file request link is incomplete.";
      return;
    }
    try {
      const response = await authenticatedFetch(`/api/file-requests/${id}`);
      requestInfo = await response.json();
      title.textContent = requestInfo.name;
      detail.textContent = requestInfo.requiresApproval
        ? "Files are AES-256-GCM encrypted before leaving this device and held for PC approval."
        : "Files are AES-256-GCM encrypted before leaving this device and travel directly to the PC.";
      limits.textContent =
        `${requestInfo.remainingFiles} files remaining · ${formatBytes(requestInfo.maxFileSize)} each`;
    } catch (caught) {
      title.textContent = "Request unavailable";
      error.textContent = caught.message;
    }
  }

  picker.addEventListener("change", renderQueue);
  send.addEventListener("click", upload);
  boot();
})();
