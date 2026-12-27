# 2. Immutable signed objects with derived status

Accepted, 2026-12-27

**Context.** Several people change the status of the same demand or agreement on nodes that are often
offline, and no node has authority over the others.

**Decision.** Objects never change and are identified by the hash of their content. Approvals, contributions
and closures are separate signed objects. Status is computed from the set of objects. An approval always
outweighs a rejection by the same person, so timestamps, which authors can forge, never decide an outcome.

**Consequences.** Merging two nodes is a set union, without conflicts or a global order. Every status can be
checked against signatures. In return, approvals cannot be withdrawn, objects cannot be edited, and storage
only grows. The brief listed status and approvals as fields: here they are fields of the derived views.
