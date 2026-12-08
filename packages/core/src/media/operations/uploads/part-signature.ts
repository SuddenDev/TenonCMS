const encoder = new TextEncoder();

const hmacKey = (secret: string, usage: "sign" | "verify") =>
  crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    usage,
  ]);

// The text names its purpose, so a signature made for another feature with the same secret never fits.
const signedText = (id: string, n: number, exp: number) =>
  encoder.encode(`upload-part:${id}:${n}:${exp}`);

const toHex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

const fromHex = (hex: string) =>
  /^([0-9a-f]{2})+$/.test(hex)
    ? Uint8Array.from(hex.match(/../g)!, (pair) => Number.parseInt(pair, 16))
    : undefined;

/**
 * Signs part `n` of the upload `id` until `exp`, a time in milliseconds. Whoever holds the result MAY send that part
 * without a credential.
 * @returns The query string `exp=<time>&sig=<hex>`.
 */
export async function signPart(secret: string, id: string, n: number, exp: number) {
  const mac = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret, "sign"),
    signedText(id, n, exp),
  );
  return `exp=${exp}&sig=${toHex(mac)}`;
}

/**
 * Whether `sig` signs this part of this upload and `exp` lies ahead. `subtle.verify` compares in constant time.
 * @param exp The `exp` of the URL, untrusted.
 * @param sig The `sig` of the URL, untrusted.
 */
export async function isSignedPart(
  secret: string,
  id: string,
  n: number,
  exp: string | undefined,
  sig: string | undefined,
) {
  const time = Number(exp);
  const mac = fromHex(sig ?? "");
  if (!mac || !exp || !Number.isSafeInteger(time) || time <= Date.now()) return false;
  return crypto.subtle.verify(
    "HMAC",
    await hmacKey(secret, "verify"),
    mac,
    signedText(id, n, time),
  );
}
