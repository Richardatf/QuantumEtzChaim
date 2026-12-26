import { defaultOptions, parse, PROFILE, LEGACY_PROFILE } from "./ivrit-torus";
export type TorusHandoff =
  | { kind: "none" }
  | { kind: "error"; message: string }
  | { kind: "ready"; source: string; count: number };
/** Parse only the optional profile-specific hash. Never execute source. */
export function inspectTorusSourceHash(hash: string): TorusHandoff {
  if (!hash.startsWith("#torus-profile=")) return { kind: "none" };
  if (hash.length > 12000)
    return { kind: "error", message: "Source link is too long." };
  const params = new URLSearchParams(hash.slice(1));
  if (
    [...params.keys()].length !== 2 ||
    params.getAll("torus-profile").length !== 1 ||
    params.getAll("source").length !== 1
  )
    return {
      kind: "error",
      message: "Invalid or duplicate source-link fields.",
    };
  const version = params.get("torus-profile");
  if (version !== PROFILE && version !== LEGACY_PROFILE)
    return { kind: "error", message: "Unknown optical profile." };
  const source = params.get("source");
  if (source === null) return { kind: "error", message: "Missing source." };
  try {
    const commands = parse(
      source,
      defaultOptions().addresses,
      version === PROFILE,
    );
    return { kind: "ready", source, count: commands.length };
  } catch (error) {
    return {
      kind: "error",
      message:
        error instanceof Error ? error.message : "Invalid optical source.",
    };
  }
}
