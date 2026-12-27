import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateTransportKey, parsePeerAddress, startRelay } from "../network/index.ts";
import { interrupted } from "./sync-loop.ts";

/** Runs a relay until SIGINT or SIGTERM. It needs no identity, only a key that keeps its address stable. */
export async function runRelay(
  home: string,
  { listen, allow, json }: { listen: string[]; allow: string[]; json: boolean },
): Promise<void> {
  if (allow.length === 0) {
    throw new Error("name at least one person to forward to, with --allow or VINDAO_RELAY_ALLOW");
  }
  const allowed = allow.map((entry) =>
    parsePeerAddress(entry.startsWith("/") ? entry : `/p2p/${entry}`),
  );
  const keyFile = join(home, "relay.key");
  if (!existsSync(keyFile)) {
    mkdirSync(home, { recursive: true, mode: 0o700 });
    writeFileSync(keyFile, await generateTransportKey(), { mode: 0o600, flag: "wx" });
  }
  const relay = await startRelay({
    key: readFileSync(keyFile),
    listen,
    allow: allowed.map(({ peerId }) => peerId),
  });
  const { peerId } = relay;
  const addresses = relay.addresses();
  console.log(
    json
      ? JSON.stringify({ event: "relaying", peerId, addresses })
      : `Relay ${peerId} is running on:\n  ${addresses.join("\n  ")}\nBehind a proxy, use its public address followed by /p2p/${peerId}`,
  );
  await interrupted();
  await relay.stop();
}
