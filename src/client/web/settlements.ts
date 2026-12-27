import type { Body, ObjectOf, Share } from "../../protocol/index.ts";
import {
  compareWithAgreement,
  type SettlementView,
  type SplitComparison,
} from "../../settlement/index.ts";
import { parseAmount } from "../currency.ts";
import { t } from "../language.ts";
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
import { type Html, html, phrase } from "./html.ts";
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
    ? html`<span class="badge differs">${t("Split cannot be compared")}</span>`
    : matchesAgreement
      ? html`<span class="badge">${t("Split as agreed")}</span>`
      : html`<span class="badge differs">${t("Different split")}</span>`;

const exceptionOf = ({ matchesAgreement }: SplitComparison): string | undefined =>
  matchesAgreement === null
    ? t("I accept this split although this app cannot compare it with the agreement.")
    : matchesAgreement
      ? undefined
      : t("I accept that this split differs from the one in the agreement.");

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
      [t("Share"), amount(amountMinor, currency)],
      comparison.matchesAgreement === false && [
        t("As agreed it would be"),
        html`${amount(expected, currency)} ${
          difference !== 0 &&
          html`<strong class="difference">${phrase(difference > 0 ? "({amount} more than agreed)" : "({amount} less than agreed)", { amount: amount(Math.abs(difference), currency) })}</strong>`
        }`,
      ],
      repaid > 0 && [t("Expenses paid back"), amount(repaid, currency)],
      repaid > 0 && [t("Together"), amount(amountMinor + repaid, currency)],
    )}`;
  };
  return html`${
    comparison.matchesAgreement === false &&
    warning(
      t(
        "This settlement does not share the result as the agreement says. Compare the amounts for each person below.",
      ),
    )
  }${
    comparison.matchesAgreement === null &&
    warning(t("This app cannot work out the split in the agreement, so it cannot compare the two."))
  }
${facts(
  [t("Total brought in"), amount(body.revenueMinor, currency)],
  [
    t("Expenses paid back first"),
    expenses.length === 0
      ? t("None")
      : html`<ul>${expenses.map(
          (e) =>
            html`<li>${phrase("{description}: {amount}, paid by {person}", { description: e.description, amount: amount(e.amountMinor, currency), person: person(me, e.paidBy) })}</li>`,
        )}</ul>`,
  ],
)}
<h3>${t("Who should receive what")}</h3>
${cards(body.distribution.map(row), "")}
${facts(
  body.rationale !== undefined && [t("Explanation"), prose(body.rationale)],
  body.paymentReferences && [
    t("Payment references, not checked by anyone"),
    html`<ul>${body.paymentReferences.map((r) => html`<li>${r}</li>`)}</ul>`,
  ],
)}
<p class="hint">${t(NOT_A_PAYMENT)}</p>`;
}

export function settlementCard(
  { me, session }: Pick<Context, "me" | "session">,
  view: SettlementView,
): Html {
  const { settlement, status } = view;
  const { body, author, id } = settlement;
  const { scope } = me.ledger.require(body.agreement, "agreement").body;
  return html`<h3><a href="${session.base}/settlements/${slug(id)}">${phrase("Settlement of {amount}", { amount: amount(body.revenueMinor, body.currency) })}</a></h3>
<p>${badge(status)} ${splitLabel(view)}</p>
<p>${phrase("For {scope}, proposed by {person}", { scope: firstLine(scope), person: person(me, author) })}</p>`;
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
      title: t("Settlement"),
      live: error === undefined,
      status: error === undefined ? 200 : 422,
    },
    problem(error),
    html`<p>${phrase("{status} proposed by {person}, dated {date}", { status: html`${badge(status)} ${splitLabel(view)}`, person: person(me, object.author), date: date(object.createdAt) })}</p>
<p>${phrase("For the agreement {link}", { link: html`<a href="${path}">${firstLine(scope)}</a>` })}</p>
${status === "final" && html`<p><strong>${t("Everyone has approved this record.")}</strong> ${t(NOT_A_PAYMENT)} ${t("Arrange and check payments yourselves.")}</p>`}
${
  fallback &&
  html`<div class="warning"><p><strong>${t("Someone rejected this settlement.")}</strong> ${
    fallback.type === "original-agreement"
      ? t(
          "You agreed that the original split applies in this case. Propose a settlement that uses it, or talk about another one.",
        )
      : t("You agreed to follow this procedure:")
  }</p>${fallback.type === "dispute-process" && prose(fallback.description)}
<p><a class="button" href="${path}/settle">${t("Propose another settlement")}</a></p></div>`
}
<section><h2>${t("What is settled")}</h2>${details(context, object.body, view)}</section>
<section><h2>${t("Approvals")}</h2>${approvalList(context, object, approvals)}</section>
${decisionForms(context, object, approvals, {
  consequences: `${t("By approving you agree that the result is shared as shown above.")} ${t(NOT_A_PAYMENT)}`,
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
    title: t("Propose a settlement"),
    action: `/agreements/${slug(agreement.id)}/settle`,
    initial: new URLSearchParams({ split: "agreed" }),
    fields: (values) => html`
<p>${t("For: {scope}.", { scope: firstLine(agreement.body.scope) })} ${t(NOT_A_PAYMENT)}</p>
${field({ name: "revenue", label: t("Total brought in, in {currency}", { currency }), values, required: true, decimal: true, hint: t("Before expenses, for example 500.00") })}
<fieldset><legend>${t("Expenses to pay back first")} <span class="optional">${t("optional")}</span></legend>
<input type="hidden" name="rows" value="${rows(values)}">
${Array.from({ length: rows(values) }, (_, i) => {
  const n = i + 1;
  return html`<div class="row" role="group" aria-label="${t("Expense {n}", { n })}">
${field({ name: `expense-${n}`, label: t("Expense {n}: what for?", { n }), values, max: 500 })}
${field({ name: `expenseAmount-${n}`, label: t("Amount in {currency}", { currency }), values, decimal: true })}
${select(`expensePayer-${n}`, t("Paid by"), people, values.get(`expensePayer-${n}`) ?? me.identity.id)}</div>`;
})}</fieldset>
${choice(
  "split",
  t("How is the rest shared?"),
  [
    { value: "agreed", label: t("As in the agreement") },
    { value: "different", label: t("Differently, with the amounts below") },
  ],
  values.get("split"),
)}
<fieldset><legend>${t("Different amounts")} <span class="optional">${t('only if you chose "Differently"')}</span></legend>
<p class="hint">${t("Together with the expenses, they must add up to the total. Everyone will see how this differs from the agreement.")}</p>
${participants.map((id) => field({ name: PAYOUT + id, label: phrase("{person} receives, in {currency}", { person: person(me, id), currency }), conditional: true, values, decimal: true }))}</fieldset>
${field({ name: "rationale", label: t("Explanation"), values, rows: 3, max: 4000, hint: t("Important if the split differs") })}
${field({ name: "paymentReferences", label: t("Payment references"), values, rows: 2, hint: t("One per line, if a payment was made elsewhere. Nobody checks them, and they prove nothing.") })}`,
    extra: {
      step: "more",
      label: t("Add another expense"),
      apply: (values) => values.set("rows", String(rows(values) + 1)),
    },
    perform: (by, values) => {
      const expenses = Array.from({ length: rows(values) }, (_, i) => i + 1)
        .filter((n) => optional(values, `expense-${n}`) ?? optional(values, `expenseAmount-${n}`))
        .map((n) => ({
          description: required(values, `expense-${n}`, t("Expense {n}: what for?", { n })),
          amountMinor: money(values, `expenseAmount-${n}`, t("Amount of expense {n}", { n })),
          paidBy: required(values, `expensePayer-${n}`, t("Payer of expense {n}", { n })),
        }));
      const references = linesOf(values, "paymentReferences");
      return by.proposeSettlement({
        agreement: agreement.id,
        revenueMinor: money(values, "revenue", t("Total brought in")),
        expenses,
        ...present(
          "distribution",
          values.get("split") === "different"
            ? participants.map((id) => ({
                participant: id,
                amountMinor: money(
                  values,
                  PAYOUT + id,
                  t("Amount for {person}", { person: personText(me, id) }),
                ),
              }))
            : undefined,
        ),
        ...present("rationale", optional(values, "rationale")),
        ...present("paymentReferences", references.length > 0 ? references : undefined),
      });
    },
    review: ({ body }) =>
      details(context, body, compareWithAgreement(me.mechanisms, agreement.body, body)),
    consequences: t(
      "Everyone in the agreement will receive this proposal. It cannot be changed or withdrawn. Proposing is not approving: you approve in the next step.",
    ),
    next: (object) => `/settlements/${slug(object.id)}`,
  });
}
