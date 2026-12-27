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
| `client`       | CLI, web interface and local user safeguards           | all                         |

## How an object travels

1. A CLI command or the web interface signs an object and passes it to `Ledger.ingest`, which validates and stores it.
2. The running node is told by the web interface, or notices that another process changed the database.
3. It syncs with each connected peer and offers only what that peer may see.
4. The receiving node passes each object to its own `Ledger.ingest`, which applies the same checks.
5. If anything was new, that node syncs with its other peers.

The CLI and the node share only the database. Commands therefore also work while the node is stopped.

## The web interface

`vindao web` runs the node and an HTTP server for one local person in one process. The code is in
`src/client/web/`:

- `server.ts` handles HTTP and access, and knows nothing about Vindao. `routes.ts` maps paths to pages.
- `app.ts` holds the running node. It is empty until an identity exists, so first run happens in the browser.
- Pages are HTML rendered on the server. The `html` tag in `html.ts` escapes every value and replaces control
  characters. There is no JSON API and no protocol rule in the browser.
- `forms.ts` runs every form as write, review, sign. The review performs the action on
  `Participant.rehearsal()`, whose ledger stores nothing, so it applies all rules and shows exactly the terms
  that will be signed.
- `static/live.js` asks every two seconds whether something changed. It never replaces a page that someone is
  using. Everything else works without it.

Text is written in English and wrapped in `t()`, or `phrase()` if it contains markup. `german.ts` holds the
translations, and a missing one is a type error. The browser decides the language of each request. What people
write and sign is never translated.

`interface.url` in the home directory holds the link while the interface runs, so that `--open` can show the running
one again. `windows/` contains the setup and start files for Windows.

`currency.ts` converts between typed amounts and minor units with a fixed ISO 4217 table. `Intl` is not used,
because it shows some currencies with other decimals. Unknown currencies stay in minor units.

## The relay

`vindao relay` forwards encrypted connections to listed peers that cannot be reached directly. It is in
`src/network/relay.ts`, and uses neither the ledger nor the sync protocol. `NetworkNode` joins a relay in
`maintain()`, so it rejoins after an outage, and never counts one as a peer.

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
- **User interface:** build on `Participant` and the views, as the CLI and the web interface do.

Projects coordinated through Vindao are not extensions of it. Their code belongs in their own repositories.

## Known scaling limits

Each sync sends the full list of ids and checks every shareable object. Views scan all objects of a type.
The web interface
runs these scans for every page. This suits thousands of objects. A sync fails above 50,000 objects.
