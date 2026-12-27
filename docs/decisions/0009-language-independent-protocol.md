# 9. TypeScript stays, the protocol is independent of it

Accepted, 2026-12-27

**Context.** Go was considered for the reference implementation after Phase 1 was finished.

**Decision.** TypeScript remains the language of the first reference implementation, as in
[decision 1](0001-typescript-on-node.md). The protocol must stay independent of any language, so that others
can implement it in Go, Rust or anything else.

**Consequences.** Rewriting working code brings no benefit now. The specification, JSON Schemas and test
vectors must be enough to build a compatible node, without reading the TypeScript sources. Whether they are
is unproven until an independent implementation works with this one. That is a milestone in the
[roadmap](../ROADMAP.md).
