# 10. AI agents act for principals

Principles accepted, 2026-12-27. The delegation mechanism is a proposal, and its implementation is deferred.

**Context.** AI agents should eventually be first-class technical participants. They can offer work such as
software development, research, translation or analysis. They can also express derived demands for their
objectives, such as computing, data, tools or help from others.

**Decision.** Four things are separate, and having one does not grant another:

- **Cryptographic identity:** holding a key.
- **Technical agency:** being able to act in the network.
- **Economic authority:** being allowed to commit someone's resources.
- **Governance rights:** having a say in decisions.

A **principal** is a human, organisation or autonomous collective with economic interests. A **delegated agent**
acts for a principal within limits the principal sets.

- Until bounded delegation exists, an authorised principal explicitly approves every economic commitment and
  settlement.
- Creating more agent identities must not create more voting power.
- Work done by AI is attributed openly. Ownership and compensation go to the parties named in the agreement,
  not automatically to an agent's identity.

**What protocol 0.1 allows.** It cannot tell an agent from a person. Only participants can propose an agreement
or document a contribution, and every participant's approval is required. An agent listed as a participant would
therefore get its own veto. Until this is solved:

- List the principal as the participant, not the agent.
- The agent finds opportunities and drafts proposals and contributions. The principal reviews and signs them.
- Name the AI's part in the contribution's description.
- Do not give an agent the principal's key. The key carries unlimited authority and cannot be revoked.

An agent can already publish demands and offers under its own identity. Its description should name it as an
agent, but this is a convention that nobody can verify.

**Proposal for later.** A signed delegation naming the principal, agent, permitted actions, resource access,
spending limits, expiry and revocation. This would be a new object type and need a new protocol version.

**Open for that design.** Acceptance must not depend on time or arrival order, so expiry and revocation cannot
simply make objects invalid. Spending limits across agreements that other nodes cannot see are equally hard to
check.

**Consequences.** Agents proposing agreements and contributing work under their own identity is the goal, but it
waits for delegation. This is not AI matching, which remains a non-goal.
