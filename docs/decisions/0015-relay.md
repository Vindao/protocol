# 15. A replaceable relay for people in different places

Accepted, 2026-12-27

**Context.** The first group is not on the same network, and home routers block incoming connections.
[Decision 14](0014-first-group.md) assumed a home network or a VPN.

**Decision.** Use libp2p's circuit relay. `vindao relay` runs one, and `--relay` makes a node reachable through
one. The first is to be hosted on Railway.

- Connections are encrypted between the two participants. The relay has no identity and no objects.
- It forwards only to the peers its operator lists, so strangers cannot use it for their own nodes.
- Only the person who wants to be reachable configures it. Others just use their address.

**Alternatives.** A VPN works too, but everyone must install and join it. A server that stores objects would also
help people who are offline, but it would see or hold more. Direct connections through NAT need more machinery and
still a relay as fallback.

**Consequences.** Two new dependencies, `@libp2p/circuit-relay-v2` and `@libp2p/identify`. The relay's operator
sees IP addresses, peer ids, times and amounts of traffic, and can refuse service. Nobody depends on one relay:
anyone can run another, and direct connections still work. Both people must still be online together. An address
that leads through a relay is reachable from the internet by anyone who has it.
