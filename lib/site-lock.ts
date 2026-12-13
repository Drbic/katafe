import { createHash, timingSafeEqual } from "node:crypto";

// Veřejný web je před spuštěním schovaný za stránkou "ve výstavbě".
// Spuštění webu = přepnout SITE_LOCKED na false a nasadit.
const SITE_LOCKED = true;

export const PREVIEW_COOKIE = "katafe_preview";

// Otisk hesla pro náhled (heslo samotné v kódu není).
const PREVIEW_HASH = "3a07d34308c1530c4ec1dbff5b4c852e7ac85e0ca7b7c0a0cbd08ad3c40ad1a9";

/** Zámek platí jen na nasazeném webu, na localhostu je web otevřený. */
export function siteLocked() {
  return SITE_LOCKED && process.env.NODE_ENV === "production";
}

export function isPreviewPassword(value: string | undefined) {
  if (!value || value.length > 100) return false;
  const given = createHash("sha256").update(value).digest();
  const expected = Buffer.from(PREVIEW_HASH, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
