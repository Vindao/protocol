import {
  type AgreementView,
  type Approvals,
  displayName,
  type Ledger,
  listingStatus,
} from "../coordination/index.ts";
import type { Money, ObjectOf } from "../protocol/index.ts";
import type { SettlementView } from "../settlement/index.ts";

/** Peer-supplied text must not be able to control the terminal or reorder what is displayed. */
export function safe(text: string): string {
  return text.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, (char) => (char === "\n" ? " " : "\uFFFD"));
}

export const shortId = (id: string): string => id.replace("sha256:", "").slice(0, 12);

/** Enough of an identity to tell people with the same display name apart. */
export const shortKey = (identity: string): string =>
  `${identity.slice(0, 16)}…${identity.slice(-6)}`;

/** Stays in minor units: the number of decimals depends on the currency. */
export const money = ({ amountMinor, currency }: Money): string =>
  `${amountMinor} ${currency} (minor units)`;

export function person(ledger: Ledger, identity: string): string {
  const name = displayName(ledger, identity);
  const key = shortKey(identity);
  const label = name === undefined ? key : `${safe(name)} <${key}>`;
  return identity === ledger.self ? `${label} (you)` : label;
}

export function listing(ledger: Ledger, item: ObjectOf<"demand"> | ObjectOf<"offer">): string {
  const head = `${shortId(item.id)}  [${listingStatus(ledger, item)}]  ${person(ledger, item.author)}`;
  if (item.type === "demand") {
    const { description, desiredOutcome, budget, deadline } = item.body;
    return lines(
      head,
      `  ${safe(description)}`,
      `  outcome: ${safe(desiredOutcome)}`,
      budget && `  budget: ${money(budget)}`,
      deadline && `  deadline: ${deadline}`,
    );
  }
  const { capabilities, description, availability, compensation } = item.body;
  return lines(
    head,
    `  offers: ${capabilities.map(safe).join(", ")}`,
    description && `  ${safe(description)}`,
    availability && `  availability: ${safe(availability)}`,
    compensation &&
      `  expects: ${money(compensation)}${compensation.per ? ` per ${safe(compensation.per)}` : ""}`,
  );
}

export function agreement(ledger: Ledger, view: AgreementView): string {
  const { body, id } = view.agreement;
  const { distribution, fallback } = body;
  return lines(
    `${shortId(id)}  [${view.status}]  proposed by ${person(ledger, view.agreement.author)}`,
    `  scope: ${safe(body.scope)}`,
    `  outcome: ${safe(body.expectedOutcomes)}`,
    `  demands: ${body.demands.map(shortId).join(", ") || "none"}`,
    `  offers: ${body.offers.map(shortId).join(", ") || "none"}`,
    `  compensation: ${money(body.compensation)}`,
    `  distribution: ${distribution.mechanism} ${safe(JSON.stringify(distribution.params))}`,
    `  fallback: ${fallback.type}${"description" in fallback ? `: ${safe(fallback.description)}` : ""}`,
    approvals(ledger, view.approvals),
    ...view.contributions.map(
      (c) => `  contribution by ${person(ledger, c.author)}: ${safe(c.body.description)}`,
    ),
    ...view.settlements.map((s) => `  settlement: ${shortId(s.id)}`),
  );
}

export function settlement(ledger: Ledger, view: SettlementView): string {
  const { body, id, author } = view.settlement;
  const { currency } = body;
  const matches =
    view.matchesAgreement === null
      ? "cannot be compared on this node"
      : view.matchesAgreement
        ? "same split as the agreement"
        : "DIFFERENT split from the agreement";
  return lines(
    `${shortId(id)}  [${view.status}]  proposed by ${person(ledger, author)}`,
    `  agreement: ${shortId(body.agreement)}`,
    `  revenue: ${money({ amountMinor: body.revenueMinor, currency })}`,
    ...body.expenses.map(
      (e) =>
        `  expense: ${safe(e.description)}, ${money({ amountMinor: e.amountMinor, currency })}, paid by ${person(ledger, e.paidBy)}`,
    ),
    `  distribution: ${matches}`,
    ...body.distribution.map(
      (s) => `    ${person(ledger, s.participant)}: ${money({ ...s, currency })}`,
    ),
    body.rationale && `  rationale: ${safe(body.rationale)}`,
    ...(body.paymentReferences ?? []).map((r) => `  payment reference (unverified): ${safe(r)}`),
    approvals(ledger, view.approvals),
    view.fallback && `  agreed fallback: ${view.fallback.type}`,
    view.fallback?.type === "dispute-process" && `    ${safe(view.fallback.description)}`,
  );
}

function approvals(ledger: Ledger, { approved, rejected, pending }: Approvals): string {
  const names = (ids: string[]) => ids.map((id) => person(ledger, id)).join(", ");
  return lines(
    approved.length > 0 && `  approved: ${names(approved)}`,
    rejected.length > 0 && `  rejected: ${names(rejected)}`,
    pending.length > 0 && `  waiting for: ${names(pending)}`,
  );
}

function lines(...parts: (string | false | undefined)[]): string {
  return parts.filter(Boolean).join("\n");
}
