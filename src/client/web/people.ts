import { parsePeerAddress } from "../../network/address.ts";
import { t } from "../language.ts";
import { field, formToken, problem } from "./forms.ts";
import { exact, html } from "./html.ts";
import { type Context, cards, page, person, warning } from "./layout.ts";
import type { WebReply } from "./server.ts";

/** Everyone who has introduced themselves with an identity object, except this person. */
export const knownPeople = ({ me }: Pick<Context, "me">): string[] => [
  ...new Set(
    me.ledger.store
      .list("identity")
      .map((object) => object.author)
      .filter((author) => author !== me.identity.id),
  ),
];

export function people(context: Context): WebReply {
  const { app, me, request, session } = context;
  const { store } = me.ledger;
  const all = app.node?.addresses() ?? [];
  const relayed = all.filter((address) => address.includes("/p2p-circuit"));
  // The others would only confuse: the relayed address works from everywhere.
  const addresses = relayed.length > 0 ? relayed : all;
  let error: string | undefined;
  if (request.method === "POST") {
    const address = request.form.get("address")?.trim() ?? "";
    if (request.form.get("action") === "remove") {
      store.removePeer(address);
      app.changed();
      return { redirect: "/people" };
    }
    try {
      const { peerId } = parsePeerAddress(address);
      if (addresses.some((own) => parsePeerAddress(own).peerId === peerId)) {
        error = t("This is your own address. Enter the one the other person gave you.");
      }
    } catch {
      error = t(
        "This is not a complete Vindao address. It starts with a slash and ends in /p2p/ and a long code.",
      );
    }
    if (error === undefined) {
      store.addPeer(address);
      app.changed();
      return { redirect: "/people" };
    }
  }

  const connected = app.node?.connectedPeers() ?? [];
  const connectedIdentities = new Set(connected.map((peer) => app.identityOf(peer)));
  const onlyHere = addresses.every((address) => /^\/(ip4\/127\.|ip6\/::1\/)/.test(address));
  const others = knownPeople(context);
  const online = (yes: boolean) =>
    html`<span class="badge ${yes ? "active" : "expired"}">${yes ? t("Connected") : t("Not connected")}</span>`;

  return page(
    context,
    { title: t("People"), live: error === undefined, status: error === undefined ? 200 : 422 },
    problem(error),
    html`<section><h2>${t("Your address")}</h2>
<p>${t("Give this to the other person. Only one of you needs to add the other.")}</p>
${addresses.map(
  (address, i) =>
    html`<p class="copyable"><code id="address-${i}">${address}</code> <button type="button" class="secondary" data-copy="address-${i}" hidden>${t("Copy")}</button></p>`,
)}
${
  onlyHere &&
  warning(
    app.relay
      ? t(
          "Your relay cannot be reached right now, so this address works only on this same computer. Vindao keeps trying, and the right address will appear here.",
        )
      : t(
          "This address works only for another Vindao on this same computer. For someone on another computer, Vindao must be started with the --relay option. You can still add the address of someone who uses a relay.",
        ),
  )
}
${!app.listen && relayed.length === 0 && html`<p class="hint">${t("The address changes when you restart Vindao. Then share the new one.")}</p>`}
<h3>${t("Your identity")}</h3>
<p>${t("Others can compare this with what they see, for example over the phone, to be sure it is you.")}</p>
<p class="copyable"><code id="identity">${me.identity.id}</code> <button type="button" class="secondary" data-copy="identity" hidden>${t("Copy")}</button></p>
</section>
<section><h2>${t("Add someone")}</h2>
<form method="post" action="${session.base}/people">${formToken(context)}
${field({ name: "address", label: t("Their address"), values: request.form, required: true, hint: t("They find it on their own People page.") })}
<div class="actions"><button name="action" value="add">${t("Add and connect")}</button></div></form></section>
<section><h2>${t("People you know of")}</h2>
<p>${t("Anyone can choose any name. Compare the full identity over another channel before you rely on it.")}</p>
${cards(
  others.map(
    (id) =>
      html`<p>${person(me, id)} ${online(connectedIdentities.has(id))}</p><details><summary>${t("Full identity")}</summary><p><code>${id}</code></p></details>`,
  ),
  t("Nobody yet. Add an address, or give someone yours."),
)}</section>
<section><h2>${t("Saved addresses")}</h2>
<p class="hint">${t("Vindao keeps trying to connect to these. Removing one does not end a connection that is already open.")}</p>
${cards(
  store.peers().map((address) => {
    const { peerId } = parsePeerAddress(address);
    const identity = app.identityOf(peerId);
    return html`<p>${identity !== undefined && html`${person(me, identity)} `}${online(connected.includes(peerId))}</p><p><code>${address}</code></p>
<form method="post" action="${session.base}/people">${formToken(context)}<input type="hidden" name="address" value="${exact(address)}">
<button class="secondary" name="action" value="remove" aria-label="${t("Remove address {address}", { address })}">${t("Remove")}</button></form>`;
  }),
  t("None."),
)}</section>`,
  );
}
