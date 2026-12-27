import type { NetworkNode } from "../../network/index.ts";
import { Participant } from "../participant.ts";
import { type SyncLoop, startSyncLoop } from "../sync-loop.ts";
import type { Workspace } from "../workspace.ts";

/** The running state behind the interface: at first nothing, later one person and their node. */
export class App {
  readonly home: string;
  readonly listen: string[] | undefined;
  readonly relay: string | undefined;
  readonly #onError: (message: string) => void;
  #running: { workspace: Workspace; me: Participant; loop: SyncLoop } | undefined;
  #revision = 0;
  /** Identities that connected peers have proven, by peer id. */
  readonly #identities = new Map<string, string>();
  /** Results of forms already signed, so that a double click does not sign twice. */
  readonly #signed = new Map<string, string>();
  /** A new key was created here and its owner has not confirmed the backup warning yet. */
  backupPending = false;

  constructor(
    home: string,
    {
      listen,
      relay,
      onError,
    }: {
      listen?: string[] | undefined;
      relay?: string | undefined;
      onError: (message: string) => void;
    },
  ) {
    this.home = home;
    this.listen = listen;
    this.relay = relay;
    this.#onError = onError;
  }

  async start(workspace: Workspace): Promise<void> {
    const loop = await startSyncLoop(workspace, {
      listen: this.listen,
      relay: this.relay,
      onChange: () => this.#revision++,
      onError: this.#onError,
      onSync: ({ peerId, identity }) => {
        if (this.#identities.get(peerId) === identity) return;
        this.#identities.set(peerId, identity);
        this.#revision++;
      },
    });
    const me = new Participant(workspace.identity, workspace.ledger);
    this.#running = { workspace, me, loop };
    this.#revision++;
  }

  async stop(): Promise<void> {
    await this.#running?.loop.stop();
    this.#running?.workspace.store.close();
  }

  get me(): Participant | undefined {
    return this.#running?.me;
  }

  get node(): NetworkNode | undefined {
    return this.#running?.loop.node;
  }

  /** Changes whenever a page could look different. */
  version(): string {
    const { node } = this;
    return [
      this.#revision,
      ...(node?.addresses() ?? []),
      ...(node?.connectedPeers() ?? []).sort(),
    ].join(" ");
  }

  /** The identity a connected peer has proven, if it has completed a sync. */
  identityOf(peerId: string): string | undefined {
    return this.#identities.get(peerId);
  }

  /** Call after writing, so that peers and other open pages find out. */
  changed(): void {
    this.#revision++;
    this.#running?.loop.announce();
  }

  /** Runs `action` once per review page and returns where to go next. */
  once(reviewId: string, action: () => string): string {
    const known = this.#signed.get(reviewId);
    if (known !== undefined) return known;
    const location = action();
    this.#signed.set(reviewId, location);
    this.changed();
    return location;
  }
}
