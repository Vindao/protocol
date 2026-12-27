import { agreementView, listingStatus } from "../../coordination/index.ts";
import { t } from "../language.ts";
import { agreementCard } from "./agreements.ts";
import { html, phrase } from "./html.ts";
import { type Context, cards, page, person } from "./layout.ts";
import { type Listing, listingCard } from "./listings.ts";
import type { WebReply } from "./server.ts";
import { settlementCard } from "./settlements.ts";

const RECENT = 5;

export function home(context: Context): WebReply {
  const { me, app, session } = context;
  const { base } = session;
  const { store } = me.ledger;
  const self = me.identity.id;
  const mine = me.awaitingMyDecision();
  const agreements = store.list("agreement").map((object) => agreementView(me.ledger, object.id));
  const settlements = store.list("settlement").map((object) => me.settlement(object.id));
  const waitingForOthers = (view: { status: string; approvals: { pending: string[] } }) =>
    view.status === "proposed" && !view.approvals.pending.includes(self);
  const listings = [...store.list("demand"), ...store.list("offer")]
    .filter((item: Listing) => item.author !== self && listingStatus(me.ledger, item) === "open")
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, RECENT);
  const connected = app.node?.connectedPeers() ?? [];

  return page(
    context,
    { title: t("Home"), live: true },
    html`<section><h2>${t("Needs your decision")}</h2>
${cards(
  [
    ...mine.agreements.map((view) => agreementCard(context, view)),
    ...mine.settlements.map((view) => settlementCard(context, view)),
  ],
  t("Nothing is waiting for you."),
)}</section>
<section><h2>${t("Connection")}</h2>
<p>${
      connected.length === 0
        ? phrase("Nobody is connected. {link}.", {
            link: html`<a href="${base}/people">${t("Add someone or share your address")}</a>`,
          })
        : phrase("Connected with {people}", {
            people: connected.map((peer) => {
              const identity = app.identityOf(peer);
              return html`${identity === undefined ? t("someone who has not identified themselves yet") : person(me, identity)} `;
            }),
          })
    }</p></section>
<section><h2>${t("Waiting for others")}</h2>
${cards(
  [
    ...agreements.filter(waitingForOthers).map((view) => agreementCard(context, view)),
    ...settlements.filter(waitingForOthers).map((view) => settlementCard(context, view)),
  ],
  t("Nothing."),
)}</section>
<section><h2>${t("Work in progress")}</h2>
${cards(
  agreements.filter((view) => view.status === "active").map((view) => agreementCard(context, view)),
  t("No agreement is waiting for a settlement."),
)}</section>
<section><h2>${t("New from others")}</h2>
${cards(
  listings.map((item) => listingCard(context, item)),
  phrase("No demands or offers from others yet. You can {need} or {offer}.", {
    need: html`<a href="${base}/demands/new">${t("describe what you need")}</a>`,
    offer: html`<a href="${base}/offers/new">${t("offer something")}</a>`,
  }),
)}</section>`,
  );
}
