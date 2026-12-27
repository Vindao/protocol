import { type AgreementView, agreementView, listingStatus } from "../../coordination/index.ts";
import type { Body, ObjectOf, Share } from "../../protocol/index.ts";
import { fixedShares } from "../../settlement/index.ts";
import { editableAmount } from "../currency.ts";
import { t } from "../language.ts";
import { approvalList, decide, decisionForms } from "./decisions.ts";
import {
  choice,
  currencyField,
  field,
  linesOf,
  moneyFrom,
  present,
  problem,
  required,
  select,
  signingFlow,
} from "./forms.ts";
import { type Content, type Html, html, phrase, readable } from "./html.ts";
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
import { type Listing, listingCard, listingTitle } from "./listings.ts";
import { knownPeople } from "./people.ts";
import type { WebReply } from "./server.ts";
import { settlementCard } from "./settlements.ts";

const SHARE = "share:";

function plannedSplit({ me }: Pick<Context, "me">, body: Body<"agreement">): Share[] | undefined {
  try {
    return me.mechanisms.distribute(
      body.distribution,
      body.compensation.amountMinor,
      body.participants,
    );
  } catch {
    return undefined;
  }
}

function terms(context: Pick<Context, "me" | "session">, body: Body<"agreement">): Html {
  const { me } = context;
  const { compensation, distribution, fallback } = body;
  const split = plannedSplit(context, body);
  // Only read after the mechanism has accepted its own parameters.
  const weights =
    split && distribution.mechanism === fixedShares.name
      ? (distribution.params.weights as Record<string, number>)
      : undefined;
  const total = Object.values(weights ?? {}).reduce((sum, weight) => sum + weight, 0);
  const percent = (id: string) => Math.round(((weights?.[id] ?? 0) / total) * 10_000) / 100;
  const linked = [...body.demands, ...body.offers].map(
    (id) => me.ledger.require(id, "demand", "offer") as Listing,
  );
  return html`${facts(
    [t("Work to be done"), prose(body.scope)],
    [t("Expected result"), prose(body.expectedOutcomes)],
    [t("Compensation"), amount(compensation.amountMinor, compensation.currency)],
  )}
<h3>${t("Who takes part and how it is shared")}</h3>
<p>${t("Expenses are paid back first. What remains is shared like this. The amounts assume there are no expenses.")}</p>
${
  split
    ? cards(
        split.map(
          (share) =>
            html`<p>${person(me, share.participant)}</p><p>${weights && html`<strong>${percent(share.participant)}%</strong>, `}${amount(share.amountMinor, compensation.currency)}</p>`,
        ),
        "",
      )
    : html`${warning(t("This app cannot work out how this agreement would share the result, so you cannot approve it here."))}
<ul>${body.participants.map((id) => html`<li>${person(me, id)}</li>`)}</ul>
<p>${t("Rule:")} <code>${distribution.mechanism}</code> <code>${JSON.stringify(distribution.params)}</code></p>`
}
<h3>${t("If you later disagree about a different split")}</h3>
${
  fallback.type === "original-agreement"
    ? html`<p>${t("The split above applies. This is a promise between you: no software can force anyone to sign.")}</p>`
    : html`<p>${t("You follow this procedure. It is a promise between you: no software can enforce it.")}</p>${prose(fallback.description)}`
}
<h3>${t("Based on")}</h3>
${cards(
  linked.map((item) => listingCard(context, item)),
  "",
)}`;
}

export function agreements(context: Context): WebReply {
  const { me } = context;
  const views = me.ledger.store
    .list("agreement")
    .map((object) => agreementView(me.ledger, object.id))
    .reverse();
  return page(
    context,
    { title: t("Agreements"), live: true },
    html`<p>${t("Only the people in an agreement can see it. To propose one, open a demand or an offer.")}</p>
${cards(
  views.map((view) => agreementCard(context, view)),
  t("No agreements yet."),
)}`,
  );
}

export function agreementCard(
  { me, session }: Pick<Context, "me" | "session">,
  { agreement, status }: AgreementView,
): Html {
  const { scope, compensation, participants } = agreement.body;
  return html`<h3><a href="${session.base}/agreements/${slug(agreement.id)}">${firstLine(scope)}</a></h3>
<p>${badge(status)} ${amount(compensation.amountMinor, compensation.currency)}</p>
<p>${phrase("With {people}", { people: participants.filter((id) => id !== me.identity.id).map((id) => html`${person(me, id)} `) })}</p>`;
}

export function agreement(context: Context, { id }: ObjectOf<"agreement">): WebReply {
  const { me, session, request } = context;
  const view = agreementView(me.ledger, id);
  let error: string | undefined;
  if (request.method === "POST") {
    try {
      return { redirect: decide(context, view.agreement, {}) };
    } catch (cause) {
      error = (cause as Error).message;
    }
  }
  const { agreement: object, status, approvals, contributions, settlements } = view;
  const active = status === "active" || status === "settled";
  const path = `${session.base}/agreements/${slug(id)}`;
  const guidance: Record<AgreementView["status"], Content> = {
    proposed: t("It takes effect once everyone in it has approved."),
    rejected: t(
      "Someone has rejected this. It takes effect only if they change their mind. You can propose a new agreement instead.",
    ),
    active: t("Everyone has approved. Record what you contribute, then propose a settlement."),
    settled: t(
      "At least one settlement has been approved by everyone. You can add more, for example one per milestone.",
    ),
  };
  return page(
    context,
    {
      title: firstLine(object.body.scope),
      live: error === undefined,
      status: error === undefined ? 200 : 422,
    },
    problem(error),
    html`<p>${phrase("Agreement {status} proposed by {person}, dated {date}", { status: badge(status), person: person(me, object.author), date: date(object.createdAt) })}</p>
<p>${guidance[status]}</p>
${
  active &&
  html`<div class="actions"><a class="button" href="${path}/contribute">${t("Record a contribution")}</a> <a class="button" href="${path}/settle">${t("Propose a settlement")}</a></div>`
}
<section><h2>${t("Terms")}</h2>${terms(context, object.body)}</section>
<section><h2>${t("Approvals")}</h2>${approvalList(context, object, approvals)}</section>
${decisionForms(context, object, approvals, {
  consequences: t(
    "By approving you accept the work, the amount, the split and the fallback above.",
  ),
  ...(plannedSplit(context, object.body)
    ? {}
    : {
        blocked: html`<p>${t("You cannot approve this here, because this app does not support its way of sharing.")}</p>`,
      }),
})}
<section><h2>${t("Contributions")}</h2>
<p class="hint">${t("Each entry is what its author says. The others have not confirmed it.")}</p>
${cards(
  contributions.map((c) => contributionBody(context, c)),
  t("None recorded yet."),
)}</section>
<section><h2>${t("Settlements")}</h2>
${cards(
  settlements.map((s) => settlementCard(context, me.settlement(s.id))),
  t("None proposed yet."),
)}</section>`,
  );
}

const contributionBody = (
  { me }: Pick<Context, "me">,
  { author, createdAt, body }: ObjectOf<"contribution">,
): Html =>
  html`<p>${phrase("{person}, dated {date}", { person: person(me, author), date: date(createdAt) })}</p>${prose(body.description)}${
    body.evidence && html`<ul>${body.evidence.map((e) => html`<li>${e}</li>`)}</ul>`
  }`;

export function newContribution(context: Context, { id }: ObjectOf<"agreement">): WebReply {
  const path = `/agreements/${slug(id)}`;
  return signingFlow(context, {
    title: t("Record a contribution"),
    action: `${path}/contribute`,
    initial: new URLSearchParams(),
    fields: (values) => html`
${field({ name: "description", label: t("What did you do?"), values, rows: 5, max: 4000, required: true })}
${field({ name: "evidence", label: t("Where can the others see it?"), values, rows: 3, hint: t("One link or reference per line") })}`,
    perform: (by, values) => {
      const evidence = linesOf(values, "evidence");
      return by.recordContribution({
        agreement: id,
        description: required(values, "description", t("What did you do?")),
        ...present("evidence", evidence.length > 0 ? evidence : undefined),
      });
    },
    review: (object) => contributionBody(context, object),
    consequences: t(
      "Everyone in the agreement can read this. It cannot be changed or deleted, but you can add another entry.",
    ),
    next: () => path,
  });
}

export function newAgreement(context: Context): WebReply {
  const { me, request } = context;
  const values = request.method === "POST" ? request.form : request.query;
  const linked = (["demand", "offer"] as const).flatMap((type) =>
    values.getAll(type).flatMap((id): Listing[] => {
      const item = me.ledger.store.get(`sha256:${id}`);
      return item?.type === type ? [item as Listing] : [];
    }),
  );
  const [subject] = linked;
  if (!subject) return { redirect: "/demands" };

  const self = me.identity.id;
  const others = knownPeople(context);
  const authors = [...new Set(linked.map((item) => item.author))].filter((id) => id !== self);
  const chosen = others.filter((id) => !authors.includes(id) && values.get(SHARE + id));
  const listed = [self, ...authors, ...chosen];
  const rest = others.filter((id) => !listed.includes(id));

  const shareField = (from: URLSearchParams) => (id: string) =>
    field({
      name: SHARE + id,
      label: person(me, id),
      values: from,
      type: "number",
      conditional: true,
    });

  return signingFlow(context, {
    title: t("Propose an agreement"),
    action: "/agreements/new",
    initial: initialTerms(subject),
    fields: (from) => html`
<p>${t("Based on:")}</p>${cards(
      linked.map(
        (item) =>
          html`${listingCard(context, item)}${item === subject && html`<input type="hidden" name="${item.type}" value="${slug(item.id)}">`}`,
      ),
      "",
    )}
${counterpartSelect(context, subject, from)}
${field({ name: "scope", label: t("What work will be done?"), values: from, rows: 5, max: 8000, required: true })}
${field({ name: "expectedOutcomes", label: t("What should the result be?"), values: from, rows: 3, max: 8000, required: true })}
${field({ name: "compensation", label: t("Compensation in total"), values: from, required: true, decimal: true, hint: t("For everyone together, for example 500.00") })}
${currencyField(from, true)}
<fieldset><legend>${t("Who takes part, and with which share?")}</legend>
<p class="hint">${t("Shares are proportions in whole numbers. 20 and 80 means 20% and 80%, and so does 1 and 4. Leave a share empty if that person does not take part. You will see the amounts before you sign.")}</p>
${listed.map(shareField(from))}
${rest.length > 0 && html`<details><summary>${t("Add someone else")}</summary>${rest.map(shareField(from))}</details>`}
${others.length === 0 && warning(t("You do not know anyone yet. Connect with someone on the People page first."))}
</fieldset>
${choice(
  "fallback",
  t("If you later disagree about a different split"),
  [
    { value: "original-agreement", label: t("The shares above apply") },
    { value: "dispute-process", label: t("We follow a procedure described here:") },
  ],
  from.get("fallback"),
)}
${field({ name: "disputeProcess", label: t("Procedure"), values: from, rows: 3, max: 4000, hint: t("Only if you chose a procedure, for example who mediates") })}`,
    perform: (by, from) => {
      const weights = [...from]
        .filter(([name, value]) => name.startsWith(SHARE) && value.trim() !== "")
        .map(([name, value]) => [name.slice(SHARE.length), wholeNumber(value)] as const);
      if (weights.length < 2 || !weights.some(([id]) => id === self)) {
        throw new Error(t("Enter a share for yourself and for at least one other person."));
      }
      const process = from.get("fallback") === "dispute-process";
      const ids = (type: Listing["type"]) =>
        from
          .getAll(type)
          .filter(Boolean)
          .map((id) => `sha256:${id}`);
      return by.proposeAgreement({
        demands: ids("demand"),
        offers: ids("offer"),
        participants: weights.map(([id]) => id),
        scope: required(from, "scope", t("What work will be done?")),
        expectedOutcomes: required(from, "expectedOutcomes", t("What should the result be?")),
        compensation: moneyFrom(from, "compensation", t("Compensation in total")),
        distribution: {
          mechanism: fixedShares.name,
          params: { weights: Object.fromEntries(weights) },
        },
        fallback: process
          ? {
              type: "dispute-process",
              description: required(from, "disputeProcess", t("Procedure")),
            }
          : { type: "original-agreement" },
      });
    },
    review: (object) => terms(context, object.body),
    consequences: t(
      "The people taking part will receive this proposal. It cannot be changed or withdrawn. Proposing is not approving: you approve in the next step.",
    ),
    next: (object) => `/agreements/${slug(object.id)}`,
  });
}

/** Lets a demand and an offer that belong together both be named. */
function counterpartSelect(
  { me }: Pick<Context, "me">,
  subject: Listing,
  values: URLSearchParams,
): Content {
  const type = subject.type === "demand" ? "offer" : "demand";
  const open = (me.ledger.store.list(type) as Listing[]).filter(
    (item) => listingStatus(me.ledger, item) === "open",
  );
  if (open.length === 0) return false;
  return select(
    type,
    html`${type === "offer" ? t("Matching offer") : t("Matching demand")} <span class="optional">${t("optional")}</span>`,
    [
      { value: "", label: t("None") },
      ...open.map((item) => ({
        value: slug(item.id),
        label: `${listingTitle(item)} (${personText(me, item.author)})`,
      })),
    ],
    values.get(type),
  );
}

/** Copied from a peer, so cleaned first: this person is about to edit and sign it as their own. */
function initialTerms({ body }: Listing): URLSearchParams {
  const isDemand = "desiredOutcome" in body;
  const money = isDemand ? body.budget : body.compensation;
  const scope = isDemand ? body.description : (body.description ?? body.capabilities.join("\n"));
  return new URLSearchParams({
    scope: readable(scope),
    ...(isDemand ? { expectedOutcomes: readable(body.desiredOutcome) } : {}),
    ...(money ? { compensation: editableAmount(money), currency: money.currency } : {}),
    fallback: "original-agreement",
  });
}

function wholeNumber(text: string): number {
  if (!/^\d{1,7}$/.test(text.trim())) {
    throw new Error(t('Shares are whole numbers such as 20, not "{text}".', { text: text.trim() }));
  }
  return Number(text);
}
