# 1. TypeScript on Node.js, with few dependencies

Accepted, 2026-12-27

**Context.** The repository was empty. The reference implementation should be easy to read and quick to set up.

**Decision.** TypeScript on Node.js 24 or newer, in a single package. Node provides type stripping, the test
runner, SQLite and Ed25519. The runtime dependencies are libp2p and its modules, `multiformats` for
`did:key`, and `zod` for schemas. Biome handles formatting and linting.

**Consequences.** Sources run without a build step. Older Node versions are not supported. Module boundaries
are kept by a test rather than by separate packages, which can come later if modules are published.
