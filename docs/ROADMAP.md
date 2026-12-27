# Roadmap

## Phase 1: minimum viable network (done)

Signed objects, two or more directly connected peers, agreements, settlements, a CLI and documentation.

## Phase 2: the first economic cycle (in progress)

The next milestones are about people working together, not technology. Do not build speculative infrastructure
before both are complete.

### Milestone 1: the first real collaboration

Two or three people who know each other build one thing together through the network.
[Mission 1](missions/0001-darts-analytics.md) is the candidate. Complete when:

1. Everyone runs their own node on their own computer and is connected.
2. The person with the need writes the demand themselves.
3. The others publish offers, and everyone approves an agreement before the work starts.
4. A first version is delivered. Everyone records their contributions, including feedback and work by AI agents.
5. The author of the demand has used the result and closes the demand as fulfilled.
6. Everyone says whether they would do it again, and what got in the way.

### Milestone 2: the first settlement

A real payment is received, however small, each participant proposes or accepts a distribution, and everyone
approves the settlement. This tests the [fairness process](VISION.md#fairness). Payment happens outside Vindao,
which only records it. A later paying customer from outside the group would be stronger evidence of commercial
demand.

Track by hand in both: time from demand to delivery and settlement, actual revenue and expenses, contributions
and effort, satisfaction with the distribution, willingness to collaborate again, and reusable assets created.

### Work, in order

1. **Verify and document Phase 1.** Done on 2026-12-27.
2. **Local web interface.** Done, see [decision 8](decisions/0008-local-web-interface.md).
3. **Onboarding for the first group.** A short guide that takes someone who is not a developer from nothing to a
   connected node on another computer. The [guide](CONNECTING.md) and a
   [relay](decisions/0015-relay.md) exist, and a first relay is hosted. The interface is available in German, with a
   [setup for Windows](ERSTE_SCHRITTE.md). Still to do: try it with one person.
4. **Run milestones 1 and 2.** Fix only what blocks them.
5. **Document the lessons learned** and improve the protocol where coordination actually failed. This includes
   [settlement deadlock](decisions/0012-settlement-deadlock.md).

### Before inviting people outside the first group

[Decision 14](decisions/0014-first-group.md) lets a small known group start without these:

- Safer peers: allow and block lists, storage quotas and rate limits.
- Safer keys: passphrase encryption, backup, then rotation and revocation.
- Withdrawing proposals and approvals that expire, so nobody is bound indefinitely to a proposal.
- The rest of the list in the [threat model](THREAT_MODEL.md#before-inviting-people-outside-a-small-known-group).

## Phase 3: beyond the local network

Direct connections through NAT, more voluntary relays, opt-in discovery, encrypted delivery for offline participants, and more
efficient synchronisation.

## Phase 4: an ecosystem

- **Interoperability milestone:** a second, independent implementation, preferably in another language, completes
  an agreement and settlement with this one and passes shared conformance tests. See
  [decision 9](decisions/0009-language-independent-protocol.md).
- More distribution mechanisms.
- Open governance of the protocol.

## When a real need justifies it

- **Bounded delegation** to AI agents, see [decision 10](decisions/0010-agents-and-principals.md).
- **Project data between nodes**, see [decision 16](decisions/0016-code-hosting.md).
- **Structured physical goods** and partial fulfilment, see [decision 11](decisions/0011-physical-goods.md).

## Open questions

- How should a participant who disappears be handled without giving anyone central authority?
- How can data be deleted when signed objects are shared between peers?

## Not planned now

Cryptocurrency or a native token, blockchain or global consensus, a central user registry, payment
processing, complex reputation, automated pricing, AI matching, financial custody and production-scale
infrastructure. AI agents as participants are not AI matching: they act for a principal, who
approves every commitment.
