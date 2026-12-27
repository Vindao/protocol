import { type Approvals, agreementView, approvalsFor, type Ledger } from "../coordination/index.ts";
import type { Body, ObjectOf, Share } from "../protocol/index.ts";
import type { MechanismRegistry } from "./distribution.ts";

export interface SplitComparison {
  /** What the agreed split would give for this result. Null if this node cannot compute it. */
  agreedDistribution: Share[] | null;
  /** Whether the split equals the one agreed up front. Null if this node cannot compute it. */
  matchesAgreement: boolean | null;
}

export interface SettlementView extends SplitComparison {
  settlement: ObjectOf<"settlement">;
  /** "final" means everyone approved the record. It is not evidence that money moved. */
  status: "proposed" | "final" | "rejected";
  approvals: Approvals;
  /** The agreed way forward, present once a proposal has been rejected. */
  fallback?: Body<"agreement">["fallback"];
}

export function netMinor(body: Pick<Body<"settlement">, "revenueMinor" | "expenses">): number {
  return body.expenses.reduce((net, expense) => net - expense.amountMinor, body.revenueMinor);
}

export function compareWithAgreement(
  mechanisms: MechanismRegistry,
  { distribution, participants }: Body<"agreement">,
  settlement: Body<"settlement">,
): SplitComparison {
  try {
    const agreed = mechanisms.distribute(distribution, netMinor(settlement), participants);
    const proposed = new Map(settlement.distribution.map((s) => [s.participant, s.amountMinor]));
    return {
      agreedDistribution: agreed,
      matchesAgreement: agreed.every((s) => proposed.get(s.participant) === s.amountMinor),
    };
  } catch {
    // Unknown mechanism or unusable parameters: leave the comparison undecided.
    return { agreedDistribution: null, matchesAgreement: null };
  }
}

export function settlementView(
  ledger: Ledger,
  mechanisms: MechanismRegistry,
  id: string,
): SettlementView {
  const settlement = ledger.require(id, "settlement");
  const { agreement, status: agreementStatus } = agreementView(ledger, settlement.body.agreement);
  const { participants, fallback } = agreement.body;
  const approvals = approvalsFor(ledger, id, participants);
  const agreementActive = agreementStatus === "active" || agreementStatus === "settled";

  const comparison = compareWithAgreement(mechanisms, agreement.body, settlement.body);

  const status =
    approvals.outcome === "rejected"
      ? "rejected"
      : approvals.outcome === "accepted" && agreementActive
        ? "final"
        : "proposed";
  return {
    settlement,
    status,
    approvals,
    ...comparison,
    ...(status === "rejected" ? { fallback } : {}),
  };
}
