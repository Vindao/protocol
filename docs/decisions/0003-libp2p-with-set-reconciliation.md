# 3. libp2p with one synchronisation protocol

Accepted, 2026-12-27

**Context.** Peers need authenticated, encrypted connections without a server. NAT traversal and relays will
be needed later.

**Decision.** Use libp2p with TCP, Noise and Yamux, and one symmetric exchange: compare ids, then send what
is missing. It runs after connecting and after every change. Pairing is manual.

**Alternatives.** Plain WebSockets would mean designing our own peer authentication. GossipSub delivers only
live messages, so it would still need this exchange for offline peers.

**Consequences.** One mechanism covers new, missed and duplicated objects. Its cost grows with the total
number of objects, which must be improved before large networks.
