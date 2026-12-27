import { listingStatus } from "../../coordination/index.ts";
import type { ObjectOf } from "../../protocol/index.ts";
import {
  choice,
  currencyField,
  field,
  linesOf,
  optional,
  optionalMoney,
  present,
  required,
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
  prose,
  slug,
} from "./layout.ts";
import type { WebReply } from "./server.ts";

export type Listing = ObjectOf<"demand"> | ObjectOf<"offer">;
type Kind = Listing["type"];

const PUBLIC_WARNING =
  "This is public. It is passed on to everyone you connect with and to the people they connect with. You can close it later, but you cannot change it or delete other people's copies.";

export const listingTitle = (item: Listing): string =>
  firstLine(item.type === "demand" ? item.body.description : item.body.capabilities.join(", "));

function details(context: Pick<Context, "me">, item: Listing): Html {
  if (item.type === "demand") {
    const { description, desiredOutcome, budget, deadline } = item.body;
    return facts(
      ["From", person(context.me, item.author)],
      ["What is needed", prose(description)],
      ["Desired outcome", prose(desiredOutcome)],
      budget && ["Budget", amount(budget.amountMinor, budget.currency)],
      deadline !== undefined && ["Deadline", date(deadline)],
    );
  }
  const { capabilities, description, availability, compensation } = item.body;
  return facts(
    ["From", person(context.me, item.author)],
    ["Offers", html`<ul>${capabilities.map((c) => html`<li>${c}</li>`)}</ul>`],
    description !== undefined && ["Description", prose(description)],
    availability !== undefined && ["Availability", prose(availability)],
    compensation && [
      "Expects",
      html`${amount(compensation.amountMinor, compensation.currency)}${compensation.per !== undefined && html` per ${compensation.per}`}`,
    ],
  );
}

const FILTERS = [
  ["open", "Open"],
  ["mine", "Mine"],
  ["closed", "Closed"],
] as const;

export function listings(context: Context, kind: Kind): WebReply {
  const { me, session, request } = context;
  const shown = request.query.get("show") ?? "open";
  const items = me.ledger.store
    .list(kind)
    .map((item) => ({ item, status: listingStatus(me.ledger, item) }))
    .filter(({ item, status }) =>
      shown === "mine"
        ? item.author === me.identity.id
        : (status === "open") === (shown === "open"),
    )
    .reverse();
  const path = `${session.base}/${kind}s`;
  return page(
    context,
    { title: kind === "demand" ? "Demands" : "Offers", live: true },
    html`<p>${kind === "demand" ? "What people need." : "What people can do."} Visible to everyone you connect with.</p>
<p><a class="button" href="${path}/new">${kind === "demand" ? "Describe what you need" : "Offer something"}</a></p>
<nav aria-label="Filter"><ul class="filter">${FILTERS.map(
      ([value, label]) =>
        html`<li><a href="${path}?show=${value}"${shown === value && html` aria-current="true"`}>${label}</a></li>`,
    )}</ul></nav>
${cards(
  items.map(({ item, status }) => listingCard(context, item, status)),
  `No ${shown === "mine" ? "" : `${shown} `}${kind}s${shown === "mine" ? " of yours" : ""} yet.`,
)}`,
  );
}

export function listingCard(
  { me, session }: Pick<Context, "me" | "session">,
  item: Listing,
  status = listingStatus(me.ledger, item),
): Html {
  const money = item.type === "demand" ? item.body.budget : item.body.compensation;
  return html`<h3><a href="${session.base}/${item.type}s/${slug(item.id)}">${listingTitle(item)}</a></h3>
<p>${person(me, item.author)} ${badge(status)}${money && html` ${amount(money.amountMinor, money.currency)}`}</p>`;
}

export function listing(context: Context, item: Listing): WebReply {
  const { me, session } = context;
  const status = listingStatus(me.ledger, item);
  const path = `${session.base}/${item.type}s/${slug(item.id)}`;
  return page(
    context,
    { title: listingTitle(item), live: true },
    html`<p>${item.type === "demand" ? "Demand" : "Offer"} ${badge(status)}</p>
${details(context, item)}
${
  status === "open" &&
  html`<div class="actions"><a class="button" href="${session.base}/agreements/new?${item.type}=${slug(item.id)}">Propose an agreement</a>
${item.author === me.identity.id && html`<a class="button secondary" href="${path}/close">Close this ${item.type}</a>`}</div>`
}`,
  );
}

const pathOf = (item: Listing) => `/${item.type}s/${slug(item.id)}`;

export function newDemand(context: Context): WebReply {
  return signingFlow(context, {
    title: "New demand",
    action: "/demands/new",
    initial: new URLSearchParams(),
    fields: (values) => html`
${field({ name: "description", label: "What do you need?", values, rows: 4, max: 4000, required: true })}
${field({ name: "desiredOutcome", label: "What should the result be?", values, rows: 3, max: 4000, required: true, hint: "Describe it so that both sides can tell when it is done." })}
${field({ name: "budget", label: "Budget", values, decimal: true, hint: "For example 500 or 500.00" })}
${currencyField(values)}
${field({ name: "deadline", label: "Deadline", values, type: "date", hint: "Until the end of this day" })}`,
    perform: (by, values) => {
      const deadline = optional(values, "deadline");
      return by.createDemand({
        description: required(values, "description", "What do you need?"),
        desiredOutcome: required(values, "desiredOutcome", "What should the result be?"),
        ...present("budget", optionalMoney(values, "budget")),
        ...present("deadline", deadline === undefined ? undefined : endOfDay(deadline)),
      });
    },
    review: (item) => details(context, item),
    consequences: PUBLIC_WARNING,
    next: pathOf,
  });
}

function endOfDay(day: string): string {
  const date = new Date(`${day}T23:59:59.999`);
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || Number.isNaN(date.getTime())) {
    throw new Error("The deadline is not a valid date.");
  }
  return date.toISOString();
}

export function newOffer(context: Context): WebReply {
  return signingFlow(context, {
    title: "New offer",
    action: "/offers/new",
    initial: new URLSearchParams(),
    fields: (values) => html`
${field({ name: "capabilities", label: "What do you offer?", values, rows: 3, required: true, hint: "One skill, service or resource per line" })}
${field({ name: "description", label: "Description", values, rows: 4, max: 4000 })}
${field({ name: "availability", label: "When are you available?", values, max: 500 })}
${field({ name: "compensation", label: "What do you expect in return?", values, decimal: true, hint: "An amount, for example 45.00" })}
${currencyField(values)}
${field({ name: "per", label: "The amount is per", values, max: 80, hint: "For example hour, page or project" })}`,
    perform: (by, values) => {
      required(values, "capabilities", "What do you offer?");
      const compensation = optionalMoney(values, "compensation");
      return by.createOffer({
        capabilities: linesOf(values, "capabilities"),
        ...present("description", optional(values, "description")),
        ...present("availability", optional(values, "availability")),
        ...present(
          "compensation",
          compensation && { ...compensation, ...present("per", optional(values, "per")) },
        ),
      });
    },
    review: (item) => details(context, item),
    consequences: PUBLIC_WARNING,
    next: pathOf,
  });
}

export function closeListing(context: Context, item: Listing): WebReply {
  const reasons = {
    fulfilled: "Fulfilled: it is done or no longer needed because it worked out",
    withdrawn: "Withdrawn: it is no longer available",
  };
  return signingFlow(context, {
    title: `Close this ${item.type}`,
    action: `${pathOf(item)}/close`,
    initial: new URLSearchParams(),
    fields: (values) =>
      html`${details(context, item)}${choice(
        "reason",
        "Why are you closing it?",
        Object.entries(reasons).map(([value, label]) => ({ value, label })),
        values.get("reason"),
      )}`,
    perform: (by, values) => {
      const reason = required(values, "reason", "Why are you closing it?");
      if (reason !== "fulfilled" && reason !== "withdrawn") throw new Error("Choose a reason.");
      return by.close(item.id, reason);
    },
    review: (closure) =>
      html`${details(context, item)}${facts(["Closing as", reasons[closure.body.reason]])}`,
    consequences: `A closed ${item.type} cannot be opened again. Others keep their copy and see that it is closed. Existing agreements are not affected.`,
    next: () => pathOf(item),
  });
}
