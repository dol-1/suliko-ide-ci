/**
 * The BB releases that Suliko tested, one by one. Do not edit here: change "tested" in
 * config/bb-compat/recorded-newer-bb.json and run `node scripts/d113-tested-bb.mjs --write`.
 */
export const TESTED_BB_VERSIONS: readonly string[] = ["0.49.0", "0.52.0"];
/** The same list as package.json declares it to BB (engines.bb). */
export const ALLOWED_BB_VERSION_RANGE = TESTED_BB_VERSIONS.join(" || ");

// Matches a tested release (optional semver build metadata), never prereleases or
// versions in between or later. BB itself reads 0.52.0-rc.1 as 0.52.0 and lets it into
// engines.bb, so only this check refuses it. No extra semver package needed.
export function isCompatibleBbVersion(value: unknown): value is string {
  return typeof value === "string" && TESTED_BB_VERSIONS.includes(value.replace(/\+[0-9A-Za-z.-]+$/, ""));
}

/**
 * Return only a bounded release for a status label, never raw SDK text. A numbered alpha, beta
 * or rc is kept: BB lets such a build of a tested release load, so the warning has to name it.
 */
export function publicBbVersion(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 64) return null;
  const match = /^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})(-(?:alpha|beta|rc)\.\d{1,4})?(?:\+[0-9A-Za-z.-]{1,32})?$/.exec(value);
  return match ? `${match[1]}.${match[2]}.${match[3]}${match[4] ?? ""}` : null;
}
