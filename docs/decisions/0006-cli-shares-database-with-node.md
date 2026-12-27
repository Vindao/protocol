# 6. A CLI that shares its database with the node

Accepted, 2026-12-27

**Context.** The first exchange between peers matters more than a graphical interface. A long-running node
and short commands both need access to the same state.

**Decision.** Start with a CLI. Commands write to SQLite, and the running node checks twice a second whether
another process has changed the database.

**Consequences.** There is no local API to design or secure, and commands work while the node is stopped.
Changes take up to half a second to be sent. The web interface has its own
protection, see [decision 8](0008-local-web-interface.md).
