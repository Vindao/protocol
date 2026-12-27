import { multiaddr } from "@multiformats/multiaddr";

export const DEFAULT_LISTEN_ADDRESS = "/ip4/127.0.0.1/tcp/0";

/** Throws unless the address names both a location and the expected peer id. */
export function parsePeerAddress(address: string): { address: string; peerId: string } {
  const peerId = multiaddr(address)
    .getComponents()
    .findLast((component) => component.name === "p2p")?.value;
  if (!peerId) throw new Error("peer address must end in /p2p/<peer id>");
  return { address, peerId };
}

/** A relay is reached directly, so its address must not itself lead through a relay. */
export function parseRelayAddress(address: string): { address: string; peerId: string } {
  const parsed = parsePeerAddress(address);
  if (!address.endsWith(`/p2p/${parsed.peerId}`) || address.includes("/p2p-circuit")) {
    throw new Error("relay address must be a direct address ending in /p2p/<relay id>");
  }
  return parsed;
}

/** The id of the relay that an address leads through, if any. */
export function relayOf(address: string): string | undefined {
  const [relay, target] = address.split("/p2p-circuit");
  return relay && target ? parsePeerAddress(relay).peerId : undefined;
}
