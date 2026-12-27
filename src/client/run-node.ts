import { displayName } from "../coordination/index.ts";
import { person, safe } from "./format.ts";
import { interrupted, startSyncLoop } from "./sync-loop.ts";
import type { Workspace } from "./workspace.ts";

/** Runs until SIGINT or SIGTERM. Other commands talk to it only through the shared database. */
export async function runNode(
  workspace: Workspace,
  {
    listen,
    relay,
    json,
  }: { listen: string[] | undefined; relay: string | undefined; json: boolean },
): Promise<void> {
  const { identity, ledger } = workspace;
  const log = (event: string, data: object, human: string) =>
    console.log(json ? JSON.stringify({ event, ...data }) : human);

  const loop = await startSyncLoop(workspace, {
    listen,
    relay,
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
  // Joins the relay first, so that its address is among those printed.
  if (relay) await loop.node.maintain();
  const addresses = loop.node.addresses();
  log(
    "listening",
    { addresses },
    `Running as ${person(ledger, identity.id)}\nShare one of these addresses with your peer:\n  ${addresses.join("\n  ")}\nPress Ctrl+C to stop.`,
  );
  await interrupted();
  await loop.stop();
}
