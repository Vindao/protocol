# Roadmap

## Phase 1: minimum viable network (this version)

Signed objects, two or more directly connected peers, agreements, settlements, a CLI and documentation.

## Phase 2: usable by a small trusted group (next)

In order of priority:

1. **Local web interface.** Served by the node on localhost only, built on `Participant` and the existing
   views. It needs a per-session token and origin checks, because any website can send requests to localhost.
2. **Safer peers.** Allow and block lists, storage quotas and rate limits.
3. **Safer keys.** Passphrase encryption, backup, then rotation and revocation.
4. **Withdrawing proposals** and approvals that expire, so nobody is bound indefinitely to a proposal.
5. **Trial with synthetic data** by a group of three to five people, before any real use.

## Phase 3: beyond the local network

NAT traversal and voluntary relays, opt-in discovery, encrypted delivery for offline participants, and more
efficient synchronisation.

## Phase 4: an ecosystem

A second independent implementation with shared conformance tests, more distribution mechanisms, and open
governance of the protocol.

## Blocking any distribution

- [Choose the license](decisions/0007-license.md) and check the name for trademark conflicts. Until then the
  repository stays private and nothing is released.

## Open questions

- How should a participant who disappears be handled without giving anyone central authority?
- How can data be deleted when signed objects are shared between peers?

## Not planned now

Cryptocurrency or a native token, blockchain or global consensus, a central user registry, payment
processing, complex reputation, automated pricing, AI matching, financial custody and production-scale
infrastructure.
