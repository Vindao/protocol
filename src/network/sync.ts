import type { Stream } from "@libp2p/interface";
import { lpStream } from "@libp2p/utils";
import { z } from "zod";
import type { Identity } from "../identity/index.ts";
import { objectIdSchema, type ProtocolObject } from "../protocol/index.ts";
import { createHello, verifyHello } from "./hello.ts";

export const SYNC_PROTOCOL = "/handslag/sync/0.1.0";
const MAX_FRAME_BYTES = 4 * 1024 * 1024;
const MAX_OBJECTS = 50_000;

/** The local state being synchronised. The network layer knows nothing about its rules. */
export interface Replica {
  ingest(raw: unknown): { status: string; reason?: string };
  shareableWith(peerIdentity: string): ProtocolObject[];
}

export interface SyncResult {
  identity: string;
  /** The transport peer that proved it controls `identity`. */
  peerId: string;
  sent: number;
  accepted: number;
  /** Reasons for every object that was not stored, excluding duplicates. */
  refused: string[];
}

const inventorySchema = z.strictObject({ have: z.array(objectIdSchema).max(MAX_OBJECTS) });
const countSchema = z.strictObject({ count: z.number().int().min(0).max(MAX_OBJECTS) });
const doneSchema = z.strictObject({ done: z.literal(true) });

/**
 * One symmetric exchange, run identically by both sides:
 * hello, then inventory of shareable ids, then a count followed by the objects the other side lacks,
 * then confirmation that everything received has been processed.
 */
export async function exchange(
  stream: Stream,
  context: {
    identity: Identity;
    localPeerId: string;
    remotePeerId: string;
    replica: Replica;
    signal: AbortSignal;
  },
): Promise<SyncResult> {
  const { identity, localPeerId, remotePeerId, replica, signal } = context;
  const frames = lpStream(stream, { maxDataLength: MAX_FRAME_BYTES });
  const send = (value: unknown) =>
    frames.write(new TextEncoder().encode(JSON.stringify(value)), { signal });
  const receive = async (): Promise<unknown> =>
    JSON.parse(new TextDecoder().decode((await frames.read({ signal })).subarray()));

  await send(createHello(identity, localPeerId));
  const remoteIdentity = verifyHello(await receive(), remotePeerId);

  const shareable = replica.shareableWith(remoteIdentity);
  const [, inventory] = await Promise.all([
    send({ have: shareable.map((object) => object.id) }),
    receive(),
  ]);
  const remoteHas = new Set(inventorySchema.parse(inventory).have);
  const missing = shareable.filter((object) => !remoteHas.has(object.id));

  const sendMissing = async () => {
    await send({ count: missing.length });
    for (const object of missing) await send(object);
  };
  let accepted = 0;
  const refused: string[] = [];
  const receiveMissing = async () => {
    const { count } = countSchema.parse(await receive());
    for (let i = 0; i < count; i++) {
      const result = replica.ingest(await receive());
      if (result.status === "accepted") accepted++;
      else if (result.reason) refused.push(result.reason);
    }
  };
  await Promise.all([sendMissing(), receiveMissing()]);
  // Only a peer that has processed everything confirms, so a finished sync means delivered.
  await send({ done: true });
  doneSchema.parse(await receive());
  return {
    identity: remoteIdentity,
    peerId: remotePeerId,
    sent: missing.length,
    accepted,
    refused,
  };
}
