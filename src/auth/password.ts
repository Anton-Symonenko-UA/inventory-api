import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

// Hides the argon2 parameters and the PHC string format from the rest of the app.

const argon2Async = promisify(argon2);

const ALGORITHM = "argon2id";
const VERSION = 19;
const PARAMETERS = { memory: 19456, passes: 2, parallelism: 1 };
const TAG_LENGTH = 32;
const SALT_LENGTH = 16;

const PHC_PATTERN =
  /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

// PHC strings use standard base64 without padding.
function toB64(bytes: Buffer): string {
  return bytes.toString("base64").replace(/=+$/, "");
}

/** Hashes a password into a PHC string that records its own parameters. */
export async function hash(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const tag = await argon2Async(ALGORITHM, {
    message: password,
    nonce: salt,
    tagLength: TAG_LENGTH,
    ...PARAMETERS,
  });
  const { memory, passes, parallelism } = PARAMETERS;
  return `$${ALGORITHM}$v=${VERSION}$m=${memory},t=${passes},p=${parallelism}$${toB64(salt)}$${toB64(tag)}`;
}

/**
 * Checks a password against a PHC string from `hash`, using the parameters
 * stored in it. Returns false for a malformed hash.
 */
export async function verify(
  password: string,
  phcHash: string,
): Promise<boolean> {
  const match = PHC_PATTERN.exec(phcHash);
  if (!match) return false;
  const [, memory, passes, parallelism, salt, expectedTag] = match;
  const expected = Buffer.from(expectedTag!, "base64");
  let actual: Buffer;
  try {
    actual = await argon2Async(ALGORITHM, {
      message: password,
      nonce: Buffer.from(salt!, "base64"),
      tagLength: expected.length,
      memory: Number(memory),
      passes: Number(passes),
      parallelism: Number(parallelism),
    });
  } catch {
    // Parameters out of range: the hash is not one we could have produced.
    return false;
  }
  return timingSafeEqual(actual, expected);
}
