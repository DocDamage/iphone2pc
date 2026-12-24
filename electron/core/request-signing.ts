import crypto from "node:crypto";
import { secureHexEqual } from "./crypto-utils.js";
import { RemoteReplayGuard } from "./remote-replay-guard.js";

/**
 * Bearer tokens travel over plain HTTP on the local network, so possession of a
 * token must never be enough to act as a paired device. Every authenticated
 * request also carries an HMAC made with the device key, which only ever leaves
 * the PC wrapped in AES-GCM during pairing.
 */
export const SIGNATURE_WINDOW_MS = 5 * 60_000;
export const EMPTY_BODY_SHA256 = crypto.createHash("sha256").digest("hex");
/** Marks bodies that are already authenticated by the AES-GCM transfer envelope. */
export const SEALED_BODY = "sealed";

const SIGNING_CONTEXT = "PocketDock request signing v1";

export interface SignedRequestParts {
  method: string;
  /** Path and query exactly as sent on the wire. */
  target: string;
  timestamp: number;
  nonce: string;
  contentHash: string;
}

export interface SignatureHeaders {
  "X-PocketDock-Timestamp": string;
  "X-PocketDock-Nonce": string;
  "X-PocketDock-Content-SHA256": string;
  "X-PocketDock-Signature": string;
}

export type SignatureFailure = "SIGNATURE_REQUIRED" | "SIGNATURE_INVALID" | "CLOCK_SKEW";

export function requestSignature(transferKey: string, parts: SignedRequestParts): string {
  const signingKey = crypto
    .createHmac("sha256", Buffer.from(transferKey, "base64url"))
    .update(SIGNING_CONTEXT)
    .digest();
  return crypto
    .createHmac("sha256", signingKey)
    .update(
      [
        parts.method.toUpperCase(),
        parts.target,
        String(parts.timestamp),
        parts.nonce,
        parts.contentHash
      ].join("\n")
    )
    .digest("hex");
}

export function signRequest(
  transferKey: string,
  method: string,
  target: string,
  body?: string | Buffer | typeof SEALED_BODY,
  timestamp = Date.now()
): SignatureHeaders {
  const contentHash =
    body === SEALED_BODY
      ? SEALED_BODY
      : body === undefined
        ? EMPTY_BODY_SHA256
        : crypto.createHash("sha256").update(body).digest("hex");
  const nonce = crypto.randomUUID();
  return {
    "X-PocketDock-Timestamp": String(timestamp),
    "X-PocketDock-Nonce": nonce,
    "X-PocketDock-Content-SHA256": contentHash,
    "X-PocketDock-Signature": requestSignature(transferKey, {
      method,
      target,
      timestamp,
      nonce,
      contentHash
    })
  };
}

export class RequestSignatureVerifier {
  // Remember nonces for longer than a signature can stay valid in either direction.
  private readonly replayGuard = new RemoteReplayGuard(2 * SIGNATURE_WINDOW_MS + 60_000, 250_000);

  verify(
    transferKey: string,
    request: {
      method: string;
      target: string;
      header: (name: string) => string | undefined;
    },
    now = Date.now()
  ): { contentHash: string } | { failure: SignatureFailure } {
    const signature = request.header("x-pocketdock-signature");
    if (!signature) return { failure: "SIGNATURE_REQUIRED" };
    const timestamp = Number(request.header("x-pocketdock-timestamp"));
    const nonce = request.header("x-pocketdock-nonce") ?? "";
    const contentHash = (request.header("x-pocketdock-content-sha256") ?? "").toLowerCase();
    if (
      !Number.isSafeInteger(timestamp) ||
      (contentHash !== SEALED_BODY && !/^[a-f0-9]{64}$/.test(contentHash))
    ) {
      return { failure: "SIGNATURE_INVALID" };
    }
    const expected = requestSignature(transferKey, {
      method: request.method,
      target: request.target,
      timestamp,
      nonce,
      contentHash
    });
    if (!secureHexEqual(expected, signature)) return { failure: "SIGNATURE_INVALID" };
    if (Math.abs(now - timestamp) > SIGNATURE_WINDOW_MS) return { failure: "CLOCK_SKEW" };
    if (!this.replayGuard.accept(nonce, now)) return { failure: "SIGNATURE_INVALID" };
    return { contentHash };
  }
}
