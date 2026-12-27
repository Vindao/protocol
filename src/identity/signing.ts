import {
  type Body,
  computeId,
  InvalidObjectError,
  type ObjectOf,
  type ObjectType,
  PROTOCOL_VERSION,
  type ProtocolObject,
  parseObject,
  signingBytes,
} from "../protocol/index.ts";
import { type Identity, publicKeyToId, verifySignature } from "./keys.ts";

export function signObject<T extends ObjectType>(
  identity: Identity,
  type: T,
  body: Body<T>,
  createdAt = new Date(),
): ObjectOf<T> {
  const unsigned = {
    protocol: PROTOCOL_VERSION,
    type,
    author: identity.id,
    createdAt: createdAt.toISOString(),
    body,
  } as Omit<ProtocolObject, "id" | "signature">;
  const signed = {
    ...unsigned,
    id: computeId(unsigned),
    signature: identity.sign(signingBytes(unsigned)),
  };
  // Round-trip so that authors get the same errors a receiving peer would report.
  return verifyObject(JSON.parse(JSON.stringify(signed))) as ObjectOf<T>;
}

/** Full context-free validation: structure, content id and author signature. */
export function verifyObject(raw: unknown): ProtocolObject {
  const object = parseObject(raw);
  if (!verifySignature(object.author, signingBytes(object), object.signature)) {
    throw new InvalidObjectError("invalid signature");
  }
  if (object.type === "identity" && publicKeyToId(object.body.publicKey) !== object.author) {
    throw new InvalidObjectError("public key does not match identity");
  }
  return object;
}
