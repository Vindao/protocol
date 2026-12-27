# Vindao protocol 0.1

This document and the JSON Schemas in [`schemas/`](../schemas) describe what an independent
implementation needs. The protocol does not depend on a transport, database or user interface.

## Envelope

Every object is immutable and has the same envelope:

| Field       | Meaning                                                       |
| ----------- | ------------------------------------------------------------- |
| `protocol`  | `"vindao/0.1"`                                                |
| `type`      | One of the types below                                        |
| `id`        | `sha256:` and the lowercase hex SHA-256 of the signing input  |
| `author`    | The author's identity                                         |
| `createdAt` | UTC time with milliseconds. A claim by the author, not proof. |
| `body`      | Fields specific to the type                                   |
| `signature` | Ed25519 signature of the signing input, unpadded base64url    |

**Identity.** `did:key` for an Ed25519 key: `did:key:z` and the base58btc encoding of bytes `ed 01`
followed by the 32-byte public key.

**Signing input.** UTF-8 of `vindao-object`, a line feed, and the canonical JSON of the object without
`id` and `signature`.

**Canonical JSON.** [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785) with one restriction: numbers must
be integers between -(2^53-1) and 2^53-1.

[`test/vectors/demand.json`](../test/vectors/demand.json) contains a key, signing input and result.

## Fundamental objects

- **identity**: public key and optional display name. The newest one by an author applies. Names are
  not unique and prove nothing.
- **demand**: description, desired outcome, optional budget and deadline.
- **offer**: capabilities, resources or services, optional description, availability and compensation.
- **agreement**: referenced demands and offers, participants, scope, expected outcomes, compensation,
  distribution terms and fallback.
- **settlement**: agreement, revenue, expenses, distribution, optional rationale and references to
  payments made elsewhere. It records what participants agree on and never proves that a payment
  happened.

## Supporting objects

Objects are immutable, so changes in state are separate signed objects:

- **decision**: a participant approves or rejects an agreement or settlement.
- **contribution**: a participant documents their work on an agreement.
- **closure**: an author marks their own demand or offer as fulfilled or withdrawn.

## Validation

Reject an object if any of these fails:

1. It matches its schema, has no unknown fields, no surrounding whitespace in texts, and its canonical
   form is at most 64 KiB.
2. `id` and `signature` are correct. An identity's public key matches its author.
3. An agreement has unique participants including its author, and at least one demand or offer.
4. In a settlement, expenses plus distribution equal revenue exactly.
5. A closure is by the author of the demand or offer.
6. An agreement, contribution, settlement or decision is by a participant of the agreement, and the
   receiving node is a participant too.
7. A settlement uses the agreement's currency, lists exactly its participants, and only names
   participants as payers of expenses.

If a referenced object is unknown, **defer**: do not store the object, and accept it if offered again
once the reference is known. Because these rules use only immutable objects, nodes that hold the same
objects agree.

## Derived status

- **Demand or offer**: its closure reason, else `expired` after the deadline, else `open`. The earliest
  closure applies, by `createdAt` and then `id`.
- **Approval** needs every participant. An approval is binding: once signed, a rejection by the same
  person has no effect, whatever the timestamps say. A rejection can still be followed by approval.
- **Agreement**: `proposed`, `rejected` (someone rejected and has not approved), `active` (all approved),
  `settled` (active, with at least one final settlement).
- **Settlement**: `proposed`, `rejected`, or `final` (all approved, and the agreement is active).
  An agreement can have several final settlements, for example one per milestone. Each stands alone.

Authors do not approve implicitly. They sign a decision like everyone else.

## Distribution

Expenses are reimbursed to whoever paid them. The remainder is distributed. The protocol does not define
fairness: an agreement names a **mechanism** and its parameters, and participants accept both.

1. The agreement contains the provisional distribution.
2. Participants document contributions.
3. Any participant can propose a settlement with a different distribution and a rationale.
4. Everyone affected approves or rejects it.
5. If no alternative is accepted, the agreement's fallback applies: `original-agreement`, meaning a
   settlement with the original split, or `dispute-process`, a procedure described in the agreement.

A fallback is a commitment between people. Software cannot force anyone to sign, so a settlement without
unanimous approval never becomes final.

Implementations should not let a user approve a mechanism they cannot evaluate.

**`fixed-shares/1`** takes `{"weights": {<identity>: <integer from 0 to 1000000>}}` covering exactly the
participants, with a positive total. Each share is `floor(net * weight / total)`. Remaining minor units go
one each to the largest remainders, and ties go to the identity that sorts first.

## What 0.1 does not express

Each of these needs a new protocol version. None is planned before a real collaboration shows the need.

- **Delegation**, or whether an author is a person or an AI agent. See
  [decision 10](decisions/0010-agents-and-principals.md).
- **Structured quantities, reservations and partial fulfilment.** See
  [decision 11](decisions/0011-physical-goods.md).
- **An enforceable fallback.** One participant can block a settlement. See
  [decision 12](decisions/0012-settlement-deadlock.md).
- **Ownership and future revenue.** An agreement can only state them as text in its scope or expected outcomes.
- **Changing participants.** They are fixed when an agreement is proposed. Someone who joins later needs a new
  agreement.
- **Accepting a result.** The author of a demand can close it as `fulfilled`. Feedback can only be recorded as a
  contribution.

## Synchronisation over libp2p

Protocol id `/vindao/sync/0.1.0`, over TCP with Noise and Yamux. Frames are JSON, prefixed with their
length as an unsigned varint, at most 4 MiB. Both sides run the same steps at the same time:

1. Send `{protocol, identity, peerId, signature}`. The signature covers `vindao-node-binding`, a line
   feed, and the canonical JSON of the first three fields. The receiver checks that `peerId` is the peer
   authenticated by Noise.
2. Send `{"have": [ids]}` listing the objects this peer may see.
3. Send `{"count": n}` and then the `n` objects missing from the other side's list, references first.
4. After processing everything received, send `{"done": true}`.

Identities, demands, offers and closures may be shared with everyone and are passed on. All other
objects may only be shared with participants of their agreement.

A node syncs after connecting and whenever its state changes. Other transports can carry the same objects.

Peers can also meet through a libp2p circuit relay v2. The exchange is the same, and the relay does not take part.
