# 5. Distribution mechanisms are chosen by each agreement

Accepted, 2026-12-27

**Context.** People disagree about what is fair, and the protocol should not decide for them.

**Decision.** An agreement names a versioned mechanism and its parameters. The protocol checks only that a
settlement adds up and lists all participants. Any participant can propose any distribution, and it becomes
final only with unanimous approval. The first mechanism is `fixed-shares/1`.

**Consequences.** New mechanisms need no protocol change, but every participant's software must support the
one they approve. Unanimity protects minorities and also lets one person block a result. Other approval rules
would need a new protocol version.
