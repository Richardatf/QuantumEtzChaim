import {
  validateRunPassport,
  validateIvritCodeExchange,
  type QECRunPassport,
  type IvritCodeExchange,
} from "@qec/spec";

export type Handoff =
  | { kind: "passport"; record: QECRunPassport }
  | { kind: "exchange"; record: IvritCodeExchange };
export const MAX_HANDOFF_FILE_BYTES = 1_048_576;

export function parseHandoffRecord(
  text: string,
  expected?: Handoff["kind"],
): Handoff {
  if (new TextEncoder().encode(text).length > MAX_HANDOFF_FILE_BYTES)
    throw new Error("Artifact exceeds 1 MiB");
  const data: unknown = JSON.parse(text);
  if ((!expected || expected === "passport") && validateRunPassport(data))
    return { kind: "passport", record: data };
  if ((!expected || expected === "exchange") && validateIvritCodeExchange(data))
    return { kind: "exchange", record: data };
  throw new Error("Invalid IvritCode artifact format or recorded integrity");
}

export function readHandoffQuery(search: string): Handoff | null {
  const query = new URLSearchParams(search);
  if (query.getAll("passport").length + query.getAll("exchange").length > 1)
    throw new Error("Ambiguous artifact link");
  if (query.has("passport")) {
    const text = query.get("passport") ?? "";
    if (text.length > 250_000)
      throw new Error("Passport link is too large; use a local file instead");
    return parseHandoffRecord(text, "passport");
  }
  if (query.has("exchange")) {
    const text = query.get("exchange") ?? "";
    if (text.length > 20_000)
      throw new Error("Exchange link is too large; use a local file instead");
    return parseHandoffRecord(text, "exchange");
  }
  return null;
}
