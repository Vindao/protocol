import type { ObjectOf } from "../protocol/index.ts";
import type { Ledger } from "./ledger.ts";

export interface Approvals {
  approved: string[];
  rejected: string[];
  pending: string[];
  outcome: "accepted" | "rejected" | "pending";
}

/**
 * Unanimity of the participants. A signed approval is binding: it outweighs a rejection by the same
 * person regardless of timestamps, so arrival order never changes the result.
 */
export function approvalsFor(
  ledger: Ledger,
  subject: string,
  participants: readonly string[],
): Approvals {
  const decisions = ledger.store.list("decision").filter((d) => d.body.subject === subject);
  const decidedBy = (verdict: "approve" | "reject") =>
    new Set(decisions.filter((d) => d.body.verdict === verdict).map((d) => d.author));
  const approvers = decidedBy("approve");
  const rejecters = decidedBy("reject");

  const approved = participants.filter((p) => approvers.has(p));
  const rejected = participants.filter((p) => rejecters.has(p) && !approvers.has(p));
  const pending = participants.filter((p) => !approvers.has(p) && !rejecters.has(p));
  const outcome =
    approved.length === participants.length
      ? "accepted"
      : rejected.length > 0
        ? "rejected"
        : "pending";
  return { approved, rejected, pending, outcome };
}

export type ListingStatus = "open" | "expired" | "fulfilled" | "withdrawn";

export function listingStatus(
  ledger: Ledger,
  listing: ObjectOf<"demand"> | ObjectOf<"offer">,
  now = new Date(),
): ListingStatus {
  const closure = ledger.store.list("closure").find((c) => c.body.subject === listing.id);
  if (closure) return closure.body.reason;
  const deadline = listing.type === "demand" ? listing.body.deadline : undefined;
  return deadline && new Date(deadline) < now ? "expired" : "open";
}

export interface AgreementView {
  agreement: ObjectOf<"agreement">;
  status: "proposed" | "active" | "rejected" | "settled";
  approvals: Approvals;
  contributions: ObjectOf<"contribution">[];
  settlements: ObjectOf<"settlement">[];
}

export function agreementView(ledger: Ledger, id: string): AgreementView {
  const agreement = ledger.require(id, "agreement");
  const { participants } = agreement.body;
  const approvals = approvalsFor(ledger, id, participants);
  const settlements = ledger.store.list("settlement").filter((s) => s.body.agreement === id);
  const settled = settlements.some(
    (s) => approvalsFor(ledger, s.id, participants).outcome === "accepted",
  );
  const status = {
    pending: "proposed" as const,
    rejected: "rejected" as const,
    accepted: settled ? ("settled" as const) : ("active" as const),
  }[approvals.outcome];
  return {
    agreement,
    status,
    approvals,
    contributions: ledger.store.list("contribution").filter((c) => c.body.agreement === id),
    settlements,
  };
}

/** The most recent display name an identity has published for itself. Names are not unique. */
export function displayName(ledger: Ledger, identity: string): string | undefined {
  return ledger.store.list("identity").findLast((i) => i.author === identity)?.body.displayName;
}
