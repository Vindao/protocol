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
