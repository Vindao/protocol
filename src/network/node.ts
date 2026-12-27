import { circuitRelayTransport } from "@libp2p/circuit-relay-v2";
import { generateKeyPair, privateKeyFromProtobuf, privateKeyToProtobuf } from "@libp2p/crypto/keys";
import { identify } from "@libp2p/identify";
import type { Connection, Stream } from "@libp2p/interface";
import { noise } from "@libp2p/noise";
import { tcp } from "@libp2p/tcp";
import { yamux } from "@libp2p/yamux";
import { type Multiaddr, multiaddr } from "@multiformats/multiaddr";
import { createLibp2p, type Libp2p } from "libp2p";
import type { Identity } from "../identity/index.ts";
import { DEFAULT_LISTEN_ADDRESS, parsePeerAddress, parseRelayAddress, relayOf } from "./address.ts";
import { exchange, type Replica, SYNC_PROTOCOL, type SyncResult } from "./sync.ts";

export interface NetworkOptions {
  identity: Identity;
  /** Serialized transport key from `generateTransportKey`. Separate from the identity key. */
  transportKey: Uint8Array;
  replica: Replica;
  /** Addresses to keep connected to. Read repeatedly, so it may change while running. */
  knownPeers: () => string[];
  listen?: string[];
  /** A relay through which others can reach this node. Not needed to reach others through theirs. */
  relay?: string;
  syncTimeoutMs?: number;
  onSync?: (result: SyncResult) => void;
  onError?: (message: string) => void;
}

/** The part of libp2p that starts listening on another address while running. */
interface Listening {
  listen(addresses: Multiaddr[]): Promise<void>;
}

export async function generateTransportKey(): Promise<Uint8Array> {
  return privateKeyToProtobuf(await generateKeyPair("Ed25519"));
}

export class NetworkNode {
  readonly #libp2p: Libp2p;
  readonly #options: NetworkOptions;
  readonly #running = new Map<string, Promise<void>>();
  /** Connected peers that have not seen our latest state. */
  readonly #stale = new Set<string>();
  /** Relays only forward connections. They are not peers and never sync. */
  readonly #relays = new Set<string>();
  #listening: Listening | undefined;
  #joiningRelay: Promise<void> | undefined;

  private constructor(libp2p: Libp2p, options: NetworkOptions) {
    this.#libp2p = libp2p;
    this.#options = options;
    if (options.relay) this.#relays.add(parseRelayAddress(options.relay).peerId);
  }

  static async start(options: NetworkOptions): Promise<NetworkNode> {
    let listening: Listening | undefined;
    const libp2p = await createLibp2p({
      privateKey: privateKeyFromProtobuf(options.transportKey),
      addresses: { listen: options.listen ?? [DEFAULT_LISTEN_ADDRESS] },
      transports: [tcp(), circuitRelayTransport()],
      connectionEncrypters: [noise()],
      streamMuxers: [yamux()],
      services: {
        // Required by the relay transport.
        identify: identify(),
        // The only public way to reach the transport manager, needed to rejoin a relay.
        listening: ({ transportManager }: { transportManager: Listening }) => {
          listening = transportManager;
          return {};
        },
      },
      start: false,
    });
    const node = new NetworkNode(libp2p, options);
    node.#listening = listening;
    await libp2p.handle(
      SYNC_PROTOCOL,
      async (stream, connection) => {
        await node.#exchange(stream, connection);
      },
      { runOnLimitedConnection: true },
    );
    await libp2p.start();
    return node;
  }

  /** Dialable addresses including the peer id. While the relay is joined, its address comes first. */
  addresses(): string[] {
    const all = this.#libp2p.getMultiaddrs().map(String);
    const direct = all.filter((address) => !address.includes("/p2p-circuit"));
    // Built from the address we were given: a relay behind a proxy does not know its public one.
    return direct.length < all.length && this.#options.relay
      ? [`${this.#options.relay}/p2p-circuit/p2p/${this.#libp2p.peerId}`, ...direct]
      : direct;
  }

  connectedPeers(): string[] {
    return this.#libp2p
      .getPeers()
      .map(String)
      .filter((peer) => !this.#relays.has(peer));
  }

  /** Connects to known peers that are offline and retries unfinished syncs. Safe to call often. */
  async maintain(): Promise<void> {
    const connected = new Set(this.connectedPeers());
    await Promise.all([
      this.#joinRelay(),
      ...this.#options.knownPeers().map(async (known) => {
        try {
          const { address, peerId } = parsePeerAddress(known);
          const relay = relayOf(address);
          if (relay) this.#relays.add(relay);
          if (connected.has(peerId) || peerId === this.#libp2p.peerId.toString()) return;
          await this.#libp2p.dial(multiaddr(address), { signal: this.#timeout() });
          this.#stale.add(peerId);
        } catch (error) {
          this.#options.onError?.(`cannot reach ${known}: ${(error as Error).message}`);
        }
      }),
    ]);
    await this.#syncStale();
  }

  /** Tells connected peers about new local state. */
  async announce(except?: string): Promise<void> {
    for (const peer of this.connectedPeers()) if (peer !== except) this.#stale.add(peer);
    await this.#syncStale();
  }

  async stop(): Promise<void> {
    await this.#libp2p.stop();
  }

  /** Joins the relay, or joins it again after it was unavailable. */
  #joinRelay(): Promise<void> {
    const { relay, onError } = this.#options;
    const joined = this.#libp2p.getMultiaddrs().some((a) => `${a}`.includes("/p2p-circuit"));
    if (!relay || !this.#listening || joined) return Promise.resolve();
    this.#joiningRelay ??= this.#listening
      .listen([multiaddr(`${relay}/p2p-circuit`)])
      .catch((error: Error) => onError?.(`cannot use relay ${relay}: ${error.message}`))
      .finally(() => {
        this.#joiningRelay = undefined;
      });
    return this.#joiningRelay;
  }

  #timeout(): AbortSignal {
    return AbortSignal.timeout(this.#options.syncTimeoutMs ?? 30_000);
  }

  async #syncStale(): Promise<void> {
    await Promise.all([...this.#stale].map((peer) => this.#syncPeer(peer)));
  }

  /** At most one outgoing sync per peer. Changes made meanwhile are covered by another round. */
  #syncPeer(peer: string): Promise<void> {
    const running = this.#running.get(peer);
    if (running) return running;
    const run = (async () => {
      while (this.#stale.has(peer)) {
        const connection = this.#libp2p
          .getConnections()
          .find((c) => c.remotePeer.toString() === peer);
        this.#stale.delete(peer);
        if (!connection) return;
        try {
          const stream = await connection.newStream(SYNC_PROTOCOL, {
            signal: this.#timeout(),
            runOnLimitedConnection: true,
          });
          if (!(await this.#exchange(stream, connection))) {
            this.#stale.add(peer);
            return;
          }
        } catch (error) {
          this.#options.onError?.(`cannot sync with ${peer}: ${(error as Error).message}`);
          this.#stale.add(peer);
          return;
        }
      }
    })().finally(() => this.#running.delete(peer));
    this.#running.set(peer, run);
    return run;
  }

  async #exchange(stream: Stream, connection: Connection): Promise<boolean> {
    const remotePeerId = connection.remotePeer.toString();
    const { replica } = this.#options;
    let news = false;
    const tracked: Replica = {
      shareableWith: (peerIdentity) => replica.shareableWith(peerIdentity),
      ingest: (raw) => {
        const result = replica.ingest(raw);
        news ||= result.status === "accepted";
        return result;
      },
    };
    try {
      const signal = this.#timeout();
      const result = await exchange(stream, {
        identity: this.#options.identity,
        localPeerId: this.#libp2p.peerId.toString(),
        remotePeerId,
        replica: tracked,
        signal,
      });
      await stream.close({ signal });
      this.#options.onSync?.(result);
      return true;
    } catch (error) {
      stream.abort(error as Error);
      this.#options.onError?.(`sync with ${remotePeerId} failed: ${(error as Error).message}`);
      return false;
    } finally {
      // Pass news on to other peers, even after a partial sync, without waiting for them.
      if (news) void this.announce(remotePeerId);
    }
  }
}
