# 16. GitHub is a mirror, not a dependency

Principle accepted, 2026-12-27. Storing project data in the network is a proposal, and is deferred.

**Context.** Vindao should not depend on a central platform, including for its own code. The repository is at
`Vindao/protocol` on GitHub.

**Decision.** Use GitHub to back up and distribute code. Nothing in the protocol or software may require it.
Decisions, the roadmap and missions stay in the repository, so they survive a move. Git already gives every clone
the full history.

**What protocol 0.1 allows.** Work can be referenced independently of its host: a contribution's `evidence` can
name a Git commit id, which identifies the exact content wherever it is stored.

**Proposal for later.** Participants of an agreement exchange the project's files between their own nodes. Objects
would hold only content ids, and the data would travel separately. Putting files into objects does not fit: they
are limited to 64 KiB, can never be deleted, and every sync lists all of them.

**Open for that design.**

- Who stores the data, for how long, and with what limits?
- How is it deleted, or kept private to an agreement?
- Is an existing peer-to-peer Git network such as Radicle a better answer than building our own?

**Consequences.** The first collaboration uses an ordinary Git repository and records commit ids. Whether that is a
real problem for the participants is one of the lessons to collect.
