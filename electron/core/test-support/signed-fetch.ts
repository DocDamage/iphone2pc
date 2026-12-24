import { SEALED_BODY, signRequest } from "../request-signing.js";
import { StateStore } from "../store.js";

/** fetch() that signs requests as a paired phone would, for services running in this process. */
const deviceKeys = new Map<string, string>();
const tokenDevices = new Map<string, string>();

const createDeviceTransferKey = StateStore.prototype.createDeviceTransferKey;
StateStore.prototype.createDeviceTransferKey = function (deviceId: string): string {
  const key = createDeviceTransferKey.call(this, deviceId);
  deviceKeys.set(deviceId.toLowerCase(), key);
  return key;
};

export async function signedFetch(url: string | URL, init: RequestInit = {}): Promise<Response> {
  const target = new URL(url);
  const headers = new Headers(init.headers);
  const isReconnect = target.pathname === "/api/reconnect";
  const token = headers.get("authorization")?.replace(/^Bearer /, "");
  const deviceId = isReconnect
    ? (JSON.parse(String(init.body)) as { deviceId: string }).deviceId
    : token && tokenDevices.get(token);
  const key = deviceId && deviceKeys.get(deviceId.toLowerCase());
  if (key && !headers.has("x-pocketdock-signature")) {
    const body =
      init.body === undefined || init.body === null
        ? undefined
        : typeof init.body === "string"
          ? init.body
          : SEALED_BODY;
    const signed = signRequest(key, init.method ?? "GET", target.pathname + target.search, body);
    for (const [name, value] of Object.entries(signed)) headers.set(name, value);
  }
  const response = await fetch(url, { ...init, headers });
  if (response.ok && (isReconnect || target.pathname === "/api/pair")) {
    const session = (await response.clone().json()) as { token: string; deviceId?: string };
    const id = session.deviceId ?? deviceId;
    if (id) tokenDevices.set(session.token, id);
  }
  return response;
}
