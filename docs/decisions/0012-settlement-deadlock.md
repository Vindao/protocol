# 12. How to settle when someone blocks

**Open.** Should be resolved before people outside the first known group depend on it.

**Context.** The project wants to avoid unrestricted vetoes that prevent settlement indefinitely. Under
[decision 5](0005-replaceable-distribution.md) a settlement needs unanimous approval. The agreed fallback is a
social commitment: even a settlement with the original split stays `proposed` if one person refuses or
disappears. So the current protocol permits exactly such a veto.

**Goals**

- An agreed fallback can take effect without everyone's renewed approval.
- Nobody receives less than they agreed to without their consent.
- Nodes still reach the same result without relying on time or arrival order.

**Options**

- **Keep unanimity** and rely on the social commitment. No change. Acceptable while people know each other.
- **Fallback already approved:** everyone approved the original split with the agreement, so a settlement that
  follows it exactly needs fewer approvals. Revenue and expenses are still claims that someone must confirm.
- **Agreed threshold:** the agreement names how many approvals are enough. A majority could then overrule a
  minority, and extra identities could gain votes.
- **Named arbiter:** the agreement names someone whose decision counts. Needs trust and a new role.

All except the first need a new protocol version.

**Current leaning, not a decision.** Keep unanimity for the first economic cycle, record where it fails, and
then examine the pre-approved fallback first.
