# Instructions for contributors, human and AI

Read [ARCHITECTURE](docs/ARCHITECTURE.md) before changing code and [PROTOCOL](docs/PROTOCOL.md) before
changing anything a peer can observe. [VISION](docs/VISION.md) explains the purpose and marks what is confirmed,
proposed or only a hypothesis. Keep that distinction in documentation.

## Commands

- `npm ci`: install exactly what the lockfile specifies
- `npm run check`: lint, type check, test and build. It must pass before a change is finished.
- `npm run format`: fix formatting and import order
- `npm run schemas`: regenerate `schemas/` after editing `src/protocol/schemas.ts`
- `node --test test/settlement.test.ts`: run one test file

Node runs the TypeScript sources directly, so use only erasable syntax (no `enum`, no parameter
properties) and import with the `.ts` extension.

## Rules that must hold

- Everything entering local state goes through `Ledger.ingest`, including objects created locally.
- Acceptance depends only on the object and the immutable objects it references. Never on time, arrival
  order or local settings, or nodes will disagree.
- Objects are never changed or deleted. Status is derived in views, not stored.
- Money is an integer number of minor units. Use `BigInt` where products or sums could overflow.
- Private keys are never logged, sent or stored in the database.
- Agreements, contributions, settlements and decisions only go to their participants.
- Text in the web interface goes through `t()` or `phrase()` and has a German translation.
- Text from peers passes through `safe()` before it is printed.
- Do not define fairness in the protocol. Add a new distribution mechanism instead.
- Nothing approves an agreement or settlement without an explicit decision by the principal it binds. Do not
  automate approvals, see [decision 10](docs/decisions/0010-agents-and-principals.md).
- The specification, schemas and test vectors must suffice to implement the protocol in another language.
- A changed object format needs a new protocol version. A changed mechanism needs a new mechanism
  version. Never edit `test/vectors/` to make a test pass within the same version.

## Scope

The non-goals in the [roadmap](docs/ROADMAP.md) are deliberate. Do not add tokens, blockchains, payment
processing, custody, central registries, reputation scores or AI matching without an accepted decision
record. Prefer the smallest change that works, and justify every new dependency.

Prioritise what the [first economic cycle](docs/ROADMAP.md#phase-2-the-first-economic-cycle-in-progress) needs. Do not implement
delegation or features for physical goods yet. Projects coordinated through Vindao, such as those in
`docs/missions/`, keep their code and business logic outside this repository.

Do not publish the repository, a package or a release without the maintainer's explicit request.

The name in protocol identifiers is frozen once real objects exist, see [decision 13](docs/decisions/0013-name.md).
