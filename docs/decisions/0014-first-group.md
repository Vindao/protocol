# 14. A small known group may start before the protections are complete

Accepted, 2026-12-27

**Context.** The threat model asked for encrypted keys, quotas, blocklists and an independent review before any
real participant. The first project is between two or three people who know each other personally. Building all
of that first would delay learning whether the workflow helps at all.

**Decision.** This group may use Vindao for a real collaboration and a small real payment. Work goes into the
workflow first. The remaining protections are required before anyone outside such a group is invited.

The group keeps to a few habits instead:

- Connect only to each other, over a home network, a private VPN or the relay from
  [decision 15](0015-relay.md). Do not open a port to the internet, and share relay addresses only in the group.
- Each person runs their own node, signs for themselves and backs up `identity.key`.
- Compare identities once over another channel, for example by phone.
- Write nothing confidential in demands and offers, including details of client work. They are passed on to
  every peer and cannot be deleted.
- Pay outside Vindao, and only amounts whose loss would not matter.

**Consequences.** The group accepts the known risks in the [threat model](../THREAT_MODEL.md), such as unencrypted
keys and the lack of recovery. A lost key means starting again with a new identity.
