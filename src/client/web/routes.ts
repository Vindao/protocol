import { t } from "../language.ts";
import { agreement, agreements, newAgreement, newContribution } from "./agreements.ts";
import type { App } from "./app.ts";
import { home } from "./home.ts";
import { html } from "./html.ts";
import { type Context, page } from "./layout.ts";
import { closeListing, listing, listings, newDemand, newOffer } from "./listings.ts";
import { people } from "./people.ts";
import type { Handler, Session, WebReply } from "./server.ts";
import { newSettlement, settlement } from "./settlements.ts";
import { backup, setup } from "./setup.ts";

export const createHandler =
  (app: App) =>
  (session: Session): Handler =>
  (request) => {
    if (request.path === "/version") return { text: app.version() };
    const { me } = app;
    if (!me) {
      return request.path === "/setup" ? setup({ app, session, request }) : { redirect: "/setup" };
    }
    if (request.path === "/backup") return backup({ app, session, request, me });
    if (app.backupPending) return { redirect: "/backup" };
    const context = { app, session, request, me };
    return route(context) ?? notFound(context);
  };

function route(context: Context): WebReply | undefined {
  const { me, request } = context;
  const [, section = "", item = "", action = "", ...rest] = request.path.split("/");
  if (rest.length > 0) return undefined;
  const reads = request.method === "GET";

  if (item === "") {
    if (section === "people") return people(context);
    if (!reads) return undefined;
    if (section === "") return home(context);
    if (section === "setup") return { redirect: "/" };
    if (section === "demands") return listings(context, "demand");
    if (section === "offers") return listings(context, "offer");
    if (section === "agreements") return agreements(context);
    return undefined;
  }
  if (item === "new" && action === "") {
    if (section === "demands") return newDemand(context);
    if (section === "offers") return newOffer(context);
    if (section === "agreements") return newAgreement(context);
    return undefined;
  }

  const object = me.ledger.store.get(`sha256:${item}`);
  if (!object || `${object.type}s` !== section) return undefined;
  const decides = action === "decide" && !reads;
  switch (object.type) {
    case "demand":
    case "offer":
      if (action === "" && reads) return listing(context, object);
      if (action === "close") return closeListing(context, object);
      return undefined;
    case "agreement":
      if ((action === "" && reads) || decides) return agreement(context, object);
      if (action === "contribute") return newContribution(context, object);
      if (action === "settle") return newSettlement(context, object);
      return undefined;
    case "settlement":
      if ((action === "" && reads) || decides) return settlement(context, object);
      return undefined;
    default:
      return undefined;
  }
}

const notFound = (context: Context): WebReply =>
  page(
    context,
    { title: t("Not found"), status: 404 },
    html`<p>${t("There is nothing here. It may not have arrived from the other person yet.")}</p>
<p><a href="${context.session.base}/">${t("Go to Home")}</a></p>`,
  );
