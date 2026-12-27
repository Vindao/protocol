import { circuitRelayServer } from "@libp2p/circuit-relay-v2";
import { privateKeyFromProtobuf } from "@libp2p/crypto/keys";
import { noise } from "@libp2p/noise";
import { tcp } from "@libp2p/tcp";
import { yamux } from "@libp2p/yamux";
import { createLibp2p } from "libp2p";

export interface RelayOptions {
  /** Serialized key from `generateTransportKey`. It determines the relay's address. */
  key: Uint8Array;
  listen: string[];
  /** Peer ids that may be reached through this relay. Anyone may connect to them. */
  allow: string[];
}

export interface Relay {
  peerId: string;
  addresses(): string[];
  stop(): Promise<void>;
}

/**
 * Forwards encrypted connections to peers that cannot be reached directly. It holds no identity or
 * objects and does not speak the sync protocol.
 */
export async function startRelay({ key, listen, allow }: RelayOptions): Promise<Relay> {
  const allowed = new Set(allow);
  const libp2p = await createLibp2p({
    privateKey: privateKeyFromProtobuf(key),
    addresses: { listen },
    transports: [tcp()],
    connectionEncrypters: [noise()],
    streamMuxers: [yamux()],
    connectionGater: {
      denyInboundRelayReservation: (source) => !allowed.has(source.toString()),
    },
    services: {
      // The default limits end every connection after two minutes or 128 KiB.
      relay: circuitRelayServer({ reservations: { applyDefaultLimit: false } }),
    },
  });
  return {
    peerId: libp2p.peerId.toString(),
    addresses: () => libp2p.getMultiaddrs().map(String),
    stop: async () => libp2p.stop(),
  };
}
