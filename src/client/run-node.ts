import { displayName } from "../coordination/index.ts";
import { NetworkNode } from "../network/index.ts";
import { person, safe } from "./format.ts";
import type { Workspace } from "./workspace.ts";

const POLL_MS = 500;
const RECONNECT_MS = 5_000;

/** Runs until SIGINT or SIGTERM. Other commands talk to it only through the shared database. */
export async function runNode(
  { identity, transportKey, store, ledger }: Workspace,
  { listen, json }: { listen: string[] | undefined; json: boolean },
): Promise<void> {
  const log = (event: string, data: object, human: string) =>
    console.log(json ? JSON.stringify({ event, ...data }) : human);

  let version = store.externalVersion();
  const node = await NetworkNode.start({
    identity,
    transportKey,
    replica: ledger,
    knownPeers: () => store.peers(),
    ...(listen ? { listen } : {}),
    onSync: (result) => {
      const refused = result.refused.map((reason) => `\n  refused: ${safe(reason)}`).join("");
      const name = displayName(ledger, result.identity);
      log(
        "sync",
        { ...result, displayName: name },
        `Synced with ${person(ledger, result.identity)}: received ${result.accepted}, sent ${result.sent}${refused}`,
      );
    },
    onError: (message) => log("error", { message }, `Warning: ${safe(message)}`),
  });
  const addresses = node.addresses();
  log(
    "listening",
    { addresses },
    `Running as ${person(ledger, identity.id)}\nShare one of these addresses with your peer:\n  ${addresses.join("\n  ")}\nPress Ctrl+C to stop.`,
  );

  const stopped = new Promise<void>((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
  void node.maintain();
  const reconnect = setInterval(() => void node.maintain(), RECONNECT_MS);
  const poll = setInterval(() => {
    const current = store.externalVersion();
    if (current === version) return;
    version = current;
    void node.maintain();
    void node.announce();
  }, POLL_MS);

  await stopped;
  clearInterval(reconnect);
  clearInterval(poll);
  await node.stop();
}
