import { createHash } from "node:crypto";
import { canonicalize } from "./canonical.ts";
import { MAX_OBJECT_BYTES, type ProtocolObject, protocolObjectSchema } from "./schemas.ts";

/** Raised for objects that break the protocol. The message is safe to log. */
export class InvalidObjectError extends Error {
  override name = "InvalidObjectError";
}

/** The exact bytes that are hashed for the id and signed by the author. */
export function signingBytes(object: Omit<ProtocolObject, "id" | "signature">): Uint8Array {
  const { protocol, type, author, createdAt, body } = object;
  return new TextEncoder().encode(
    `handslag-object\n${canonicalize({ protocol, type, author, createdAt, body })}`,
  );
}

export function computeId(object: Omit<ProtocolObject, "id" | "signature">): string {
  return `sha256:${createHash("sha256").update(signingBytes(object)).digest("hex")}`;
}

/** Checks everything that needs no key or other object: shape, size, id and internal arithmetic. */
export function parseObject(raw: unknown): ProtocolObject {
  let object: ProtocolObject;
  try {
    const result = protocolObjectSchema.safeParse(raw);
    if (!result.success) {
      const issue = result.error.issues[0];
      throw new InvalidObjectError(
        `malformed object at "${issue?.path.join(".") ?? ""}": ${issue?.message}`,
      );
    }
    object = result.data;
    // Compare against the raw input so that normalisation (such as trimming) is never silent.
    if (canonicalize(raw) !== canonicalize(object)) {
      throw new InvalidObjectError("object is not in normal form");
    }
    if (Buffer.byteLength(canonicalize(object)) > MAX_OBJECT_BYTES) {
      throw new InvalidObjectError(`object exceeds ${MAX_OBJECT_BYTES} bytes`);
    }
  } catch (error) {
    if (error instanceof InvalidObjectError) throw error;
    throw new InvalidObjectError(`malformed object: ${(error as Error).message}`);
  }
  if (computeId(object) !== object.id) throw new InvalidObjectError("id does not match content");
  checkBody(object);
  return object;
}

function checkBody(object: ProtocolObject): void {
  if (object.type === "agreement") {
    const { demands, offers, participants } = object.body;
    requireUnique(demands, "demands");
    requireUnique(offers, "offers");
    requireUnique(participants, "participants");
    if (demands.length + offers.length === 0) {
      throw new InvalidObjectError("agreement must reference a demand or an offer");
    }
    if (!participants.includes(object.author)) {
      throw new InvalidObjectError("agreement author must be a participant");
    }
  }
  if (object.type === "settlement") {
    const { revenueMinor, expenses, distribution } = object.body;
    requireUnique(
      distribution.map((share) => share.participant),
      "distribution participants",
    );
    const total = [...expenses, ...distribution].reduce(
      (sum, e) => sum + BigInt(e.amountMinor),
      0n,
    );
    if (total !== BigInt(revenueMinor)) {
      throw new InvalidObjectError("expenses plus distribution must equal revenue");
    }
  }
}

function requireUnique(values: string[], label: string): void {
  if (new Set(values).size !== values.length) {
    throw new InvalidObjectError(`${label} must be unique`);
  }
}
