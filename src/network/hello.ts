import { z } from "zod";
import { type Identity, verifySignature } from "../identity/index.ts";
import { canonicalize, identityIdSchema, PROTOCOL_VERSION } from "../protocol/index.ts";

/**
 * Links an economic identity to a transport peer. The transport already proves who owns the peer id,
 * so a copied hello is useless on any other connection.
 */
const helloSchema = z.strictObject({
  protocol: z.literal(PROTOCOL_VERSION),
  identity: identityIdSchema,
  peerId: z.string().max(200),
  signature: z.string().max(200),
});

type Hello = z.infer<typeof helloSchema>;

const bindingBytes = (identity: string, peerId: string) =>
  new TextEncoder().encode(
    `handslag-node-binding\n${canonicalize({ protocol: PROTOCOL_VERSION, identity, peerId })}`,
  );

export function createHello(identity: Identity, peerId: string): Hello {
  return {
    protocol: PROTOCOL_VERSION,
    identity: identity.id,
    peerId,
    signature: identity.sign(bindingBytes(identity.id, peerId)),
  };
}

/** Returns the authenticated identity of the remote peer, or throws. */
export function verifyHello(raw: unknown, remotePeerId: string): string {
  const { identity, peerId, signature } = helloSchema.parse(raw);
  if (
    peerId !== remotePeerId ||
    !verifySignature(identity, bindingBytes(identity, peerId), signature)
  ) {
    throw new Error("peer failed identity authentication");
  }
  return identity;
}
