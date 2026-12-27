import { NetworkNode, type SyncResult } from "../network/index.ts";
import type { Workspace } from "./workspace.ts";

const POLL_MS = 500;
const RECONNECT_MS = 5_000;

export interface SyncLoopOptions {
  listen?: string[] | undefined;
  relay?: string | undefined;
  onSync?: (result: SyncResult) => void;
  onError?: (message: string) => void;
  /** Called after a peer or another local process has added something. */
  onChange?: () => void;
}

export interface SyncLoop {
  node: NetworkNode;
  /** Sends what this process has just written. Writes by other processes are noticed anyway. */
  announce(): void;
  stop(): Promise<void>;
}

/** Keeps a workspace in step with its peers and with other processes using the same database. */
export async function startSyncLoop(
  { identity, transportKey, store, ledger }: Workspace,
  { listen, relay, onSync, onError, onChange }: SyncLoopOptions,
): Promise<SyncLoop> {
  let version = store.externalVersion();
  const node = await NetworkNode.start({
    identity,
    transportKey,
    replica: {
      shareableWith: (peer) => ledger.shareableWith(peer),
      ingest: (raw) => {
        const result = ledger.ingest(raw);
        if (result.status === "accepted") onChange?.();
        return result;
      },
    },
    knownPeers: () => store.peers(),
    ...(listen ? { listen } : {}),
    ...(relay ? { relay } : {}),
    ...(onSync ? { onSync } : {}),
    ...(onError ? { onError } : {}),
  });
  const announce = () => {
    void node.maintain();
    void node.announce();
  };
  void node.maintain();
  const reconnect = setInterval(() => void node.maintain(), RECONNECT_MS);
  const poll = setInterval(() => {
    const current = store.externalVersion();
    if (current === version) return;
    version = current;
    onChange?.();
    announce();
  }, POLL_MS);
  return {
    node,
    announce,
    stop: async () => {
      clearInterval(reconnect);
      clearInterval(poll);
      await node.stop();
    },
  };
}

/** Resolves when the person running this process asks it to stop. */
export const interrupted = (): Promise<void> =>
  new Promise((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
