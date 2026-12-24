/** Encrypts small secrets with an operating-system key (DPAPI on Windows). */
export interface SecretProtector {
  encrypt(plaintext: string): string;
  decrypt(ciphertext: string): string;
}

const PREFIX = "pdsec1:";

export function isProtected(value: string): boolean {
  return value.startsWith(PREFIX);
}

export function protect(protector: SecretProtector | null, plaintext: string): string {
  return protector ? `${PREFIX}${protector.encrypt(plaintext)}` : plaintext;
}

/** Returns null when a protected value belongs to another Windows user or PC. */
export function unprotect(protector: SecretProtector | null, stored: string): string | null {
  if (!isProtected(stored)) return stored;
  if (!protector) return null;
  try {
    return protector.decrypt(stored.slice(PREFIX.length));
  } catch {
    return null;
  }
}
