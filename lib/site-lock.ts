import { createHash, timingSafeEqual } from "node:crypto";

// Veřejný web je před spuštěním schovaný za stránkou "ve výstavbě".
// Spuštění webu = přepnout SITE_LOCKED na false a nasadit.
const SITE_LOCKED = true;

export const PREVIEW_COOKIE = "katafe_preview";

// Otisk hesla pro náhled (heslo samotné v kódu není).
const PREVIEW_HASH = "c8d4e20ae6bfc03b6aeebb9899a722d5548f330b330bcf0d2a82edea46a61e6a";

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
