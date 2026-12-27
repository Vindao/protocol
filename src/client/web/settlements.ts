import type { Body, ObjectOf, Share } from "../../protocol/index.ts";
import {
  compareWithAgreement,
  type SettlementView,
  type SplitComparison,
} from "../../settlement/index.ts";
import { parseAmount } from "../currency.ts";
import { approvalList, decide, decisionForms } from "./decisions.ts";
import {
  choice,
  field,
  linesOf,
  optional,
  present,
  problem,
  required,
  select,
  signingFlow,
} from "./forms.ts";
import { type Html, html } from "./html.ts";
import {
  amount,
  badge,
  type Context,
  cards,
  date,
  facts,
  firstLine,
  page,
  person,
  personText,
  prose,
  slug,
  warning,
} from "./layout.ts";
import type { WebReply } from "./server.ts";

const NOT_A_PAYMENT =
  "A settlement records what you agree on. It does not move money and does not show that anyone was paid.";

const splitLabel = ({ matchesAgreement }: SplitComparison): Html =>
  matchesAgreement === null
    ? html`<span class="badge differs">Split cannot be compared</span>`
    : matchesAgreement
      ? html`<span class="badge">Split as agreed</span>`
      : html`<span class="badge differs">Different split</span>`;

const exceptionOf = ({ matchesAgreement }: SplitComparison): string | undefined =>
  matchesAgreement === null
    ? "I accept this split although this app cannot compare it with the agreement."
    : matchesAgreement
      ? undefined
      : "I accept that this split differs from the one in the agreement.";

function details(
  { me }: Pick<Context, "me">,
  body: Body<"settlement">,
  comparison: SplitComparison,
): Html {
  const { currency, expenses } = body;
  const agreed = new Map(
    comparison.agreedDistribution?.map((s) => [s.participant, s.amountMinor] as const),
  );
  const row = ({ participant, amountMinor }: Share) => {
    const repaid = expenses
      .filter((e) => e.paidBy === participant)
      .reduce((sum, e) => sum + e.amountMinor, 0);
    const expected = agreed.get(participant) ?? amountMinor;
    const difference = amountMinor - expected;
    return html`<p>${person(me, participant)}</p>${facts(
      ["Share", amount(amountMinor, currency)],
      comparison.matchesAgreement === false && [
        "As agreed it would be",
        html`${amount(expected, currency)} ${
          difference !== 0 &&
          html`<strong class="difference">(${amount(Math.abs(difference), currency)} ${difference > 0 ? "more" : "less"} than agreed)</strong>`
        }`,
      ],
      repaid > 0 && ["Expenses paid back", amount(repaid, currency)],
      repaid > 0 && ["Together", amount(amountMinor + repaid, currency)],
    )}`;
  };
  return html`${
    comparison.matchesAgreement === false &&
    warning(
      "This settlement does not share the result as the agreement says. Compare the amounts for each person below.",
    )
  }${
    comparison.matchesAgreement === null &&
    warning("This app cannot work out the split in the agreement, so it cannot compare the two.")
  }
${facts(
  ["Total brought in", amount(body.revenueMinor, currency)],
  [
    "Expenses paid back first",
    expenses.length === 0
      ? "None"
      : html`<ul>${expenses.map(
          (e) =>
            html`<li>${e.description}: ${amount(e.amountMinor, currency)}, paid by ${person(me, e.paidBy)}</li>`,
        )}</ul>`,
  ],
)}
<h3>Who should receive what</h3>
${cards(body.distribution.map(row), "")}
${facts(
  body.rationale !== undefined && ["Explanation", prose(body.rationale)],
  body.paymentReferences && [
    "Payment references, not checked by anyone",
    html`<ul>${body.paymentReferences.map((r) => html`<li>${r}</li>`)}</ul>`,
  ],
)}
<p class="hint">${NOT_A_PAYMENT}</p>`;
}

export function settlementCard(
  { me, session }: Pick<Context, "me" | "session">,
  view: SettlementView,
): Html {
  const { settlement, status } = view;
  const { body, author, id } = settlement;
  const { scope } = me.ledger.require(body.agreement, "agreement").body;
  return html`<h3><a href="${session.base}/settlements/${slug(id)}">Settlement of ${amount(body.revenueMinor, body.currency)}</a></h3>
<p>${badge(status)} ${splitLabel(view)}</p>
<p>For ${firstLine(scope)}, proposed by ${person(me, author)}</p>`;
}

export function settlement(context: Context, { id }: ObjectOf<"settlement">): WebReply {
  const { me, session, request } = context;
  const view = me.settlement(id);
  const exception = exceptionOf(view);
  let error: string | undefined;
  if (request.method === "POST") {
    try {
      return { redirect: decide(context, view.settlement, { exception }) };
    } catch (cause) {
      error = (cause as Error).message;
    }
  }
  const { settlement: object, status, approvals, fallback } = view;
  const { scope } = me.ledger.require(object.body.agreement, "agreement").body;
  const path = `${session.base}/agreements/${slug(object.body.agreement)}`;
  return page(
    context,
    {
      title: "Settlement",
      live: error === undefined,
      status: error === undefined ? 200 : 422,
    },
    problem(error),
    html`<p>${badge(status)} ${splitLabel(view)} proposed by ${person(me, object.author)}, dated ${date(object.createdAt)}</p>
<p>For the agreement <a href="${path}">${firstLine(scope)}</a></p>
${status === "final" && html`<p><strong>Everyone has approved this record.</strong> ${NOT_A_PAYMENT} Arrange and check payments yourselves.</p>`}
${
  fallback &&
  html`<div class="warning"><p><strong>Someone rejected this settlement.</strong> ${
    fallback.type === "original-agreement"
      ? "You agreed that the original split applies in this case. Propose a settlement that uses it, or talk about another one."
      : "You agreed to follow this procedure:"
  }</p>${fallback.type === "dispute-process" && prose(fallback.description)}
<p><a class="button" href="${path}/settle">Propose another settlement</a></p></div>`
}
<section><h2>What is settled</h2>${details(context, object.body, view)}</section>
<section><h2>Approvals</h2>${approvalList(context, object, approvals)}</section>
${decisionForms(context, object, approvals, {
  consequences: `By approving you agree that the result is shared as shown above. ${NOT_A_PAYMENT}`,
  exception,
})}`,
  );
}

const MAX_EXPENSES = 200;
const PAYOUT = "payout:";

export function newSettlement(context: Context, agreement: ObjectOf<"agreement">): WebReply {
  const { me } = context;
  const { participants, compensation } = agreement.body;
  const { currency } = compensation;
  const money = (values: URLSearchParams, name: string, label: string) =>
    parseAmount(required(values, name, label), currency).amountMinor;
  const rows = (values: URLSearchParams) =>
    Math.min(Math.max(Number.parseInt(values.get("rows") ?? "", 10) || 1, 1), MAX_EXPENSES);
  const people = participants.map((id) => ({ value: id, label: personText(me, id) }));

  return signingFlow(context, {
    title: "Propose a settlement",
    action: `/agreements/${slug(agreement.id)}/settle`,
    initial: new URLSearchParams({ split: "agreed" }),
    fields: (values) => html`
<p>For: ${firstLine(agreement.body.scope)}. ${NOT_A_PAYMENT}</p>
${field({ name: "revenue", label: `Total brought in, in ${currency}`, values, required: true, decimal: true, hint: "Before expenses, for example 500.00" })}
<fieldset><legend>Expenses to pay back first <span class="optional">optional</span></legend>
<input type="hidden" name="rows" value="${rows(values)}">
${Array.from({ length: rows(values) }, (_, i) => {
  const n = i + 1;
  return html`<div class="row" role="group" aria-label="Expense ${n}">
${field({ name: `expense-${n}`, label: `Expense ${n}: what for?`, values, max: 500 })}
${field({ name: `expenseAmount-${n}`, label: `Amount in ${currency}`, values, decimal: true })}
${select(`expensePayer-${n}`, "Paid by", people, values.get(`expensePayer-${n}`) ?? me.identity.id)}</div>`;
})}</fieldset>
${choice(
  "split",
  "How is the rest shared?",
  [
    { value: "agreed", label: "As in the agreement" },
    { value: "different", label: "Differently, with the amounts below" },
  ],
  values.get("split"),
)}
<fieldset><legend>Different amounts <span class="optional">only if you chose "Differently"</span></legend>
<p class="hint">Together with the expenses, they must add up to the total. Everyone will see how this differs from the agreement.</p>
${participants.map((id) => field({ name: PAYOUT + id, label: html`${person(me, id)} receives, in ${currency}`, conditional: true, values, decimal: true }))}</fieldset>
${field({ name: "rationale", label: "Explanation", values, rows: 3, max: 4000, hint: "Important if the split differs" })}
${field({ name: "paymentReferences", label: "Payment references", values, rows: 2, hint: "One per line, if a payment was made elsewhere. Nobody checks them, and they prove nothing." })}`,
    extra: {
      step: "more",
      label: "Add another expense",
      apply: (values) => values.set("rows", String(rows(values) + 1)),
    },
    perform: (by, values) => {
      const expenses = Array.from({ length: rows(values) }, (_, i) => i + 1)
        .filter((n) => optional(values, `expense-${n}`) ?? optional(values, `expenseAmount-${n}`))
        .map((n) => ({
          description: required(values, `expense-${n}`, `Expense ${n}: what for?`),
          amountMinor: money(values, `expenseAmount-${n}`, `Amount of expense ${n}`),
          paidBy: required(values, `expensePayer-${n}`, `Payer of expense ${n}`),
        }));
      const references = linesOf(values, "paymentReferences");
      return by.proposeSettlement({
        agreement: agreement.id,
        revenueMinor: money(values, "revenue", "Total brought in"),
        expenses,
        ...present(
          "distribution",
          values.get("split") === "different"
            ? participants.map((id) => ({
                participant: id,
                amountMinor: money(values, PAYOUT + id, `Amount for ${personText(me, id)}`),
              }))
            : undefined,
        ),
        ...present("rationale", optional(values, "rationale")),
        ...present("paymentReferences", references.length > 0 ? references : undefined),
      });
    },
    review: ({ body }) =>
      details(context, body, compareWithAgreement(me.mechanisms, agreement.body, body)),
    consequences:
      "Everyone in the agreement will receive this proposal. It cannot be changed or withdrawn. Proposing is not approving: you approve in the next step.",
    next: (object) => `/settlements/${slug(object.id)}`,
  });
}
