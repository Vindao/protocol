# Architecture

One package, seven folders under `src/`. A test enforces which folder may import which.

| Module         | Responsibility                                         | May import                  |
| -------------- | ------------------------------------------------------ | --------------------------- |
| `protocol`     | Schemas, canonical form, content ids                   | nothing                     |
| `identity`     | Keys, signing, signature verification                  | protocol                    |
| `storage`      | `Store` interface and its SQLite implementation        | protocol                    |
| `network`      | Peer connections and synchronisation                   | protocol, identity          |
| `coordination` | Acceptance rules, sharing rules, approvals, agreements | protocol, identity, storage |
| `settlement`   | Distribution mechanisms and settlement status          | protocol, coordination      |
| `client`       | CLI and local user safeguards                          | all                         |

## How an object travels

1. A CLI command signs an object and passes it to `Ledger.ingest`, which validates and stores it.
2. The running node notices that another process changed the database.
3. It syncs with each connected peer and offers only what that peer may see.
4. The receiving node passes each object to its own `Ledger.ingest`, which applies the same checks.
5. If anything was new, that node syncs with its other peers.

The CLI and the node share only the database. Commands therefore also work while the node is stopped, and
there is no local API to secure.

## Principles

- **One gate.** Local and remote objects follow the same path, so a modified client gains nothing.
- **State is a set.** Nodes hold immutable signed objects and derive status from them. Merging is a union,
  so duplicates, reordering and long offline periods need no special handling.
- **Shared rules and local safeguards are separate.** `Ledger` enforces what all nodes must agree on.
  `Participant` adds checks that protect the local user, such as refusing to approve unknown mechanisms.
- **The network does not know the domain.** It uses a two-method `Replica` interface.

## Extending

- **Distribution mechanism:** implement `DistributionMechanism` and pass it to `MechanismRegistry`.
- **Storage:** implement `Store`.
- **Transport:** carry signed objects and call `Ledger.ingest`. Use `Ledger.shareableWith` to choose what
  to send, and only after authenticating the peer's identity.
- **User interface:** build on `Participant` and the views, as the CLI does.

## Known scaling limits

Each sync sends the full list of ids and checks every shareable object. Views scan all objects of a type.
This suits thousands of objects. A sync fails above 50,000 objects.
