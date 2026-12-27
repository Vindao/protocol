import type { Approvals } from "../../coordination/index.ts";
import type { ObjectOf } from "../../protocol/index.ts";
import { t } from "../language.ts";
import { agree, field, formToken, optional, required, reviewId } from "./forms.ts";
import { type Content, type Html, html } from "./html.ts";
import { type Context, person, slug, warning } from "./layout.ts";

type Subject = ObjectOf<"agreement"> | ObjectOf<"settlement">;

const pathOf = (subject: Subject) => `/${subject.type}s/${slug(subject.id)}`;

/** Who has decided what, with the reasons given for rejections. */
export function approvalList(
  { me }: Pick<Context, "me">,
  subject: Subject,
  { approved, rejected, pending }: Approvals,
): Html {
  const reasons = me.ledger.store
    .list("decision")
    .filter((d) => d.body.subject === subject.id && d.body.reason !== undefined);
  const row = (id: string, text: string) =>
    html`<li>${person(me, id)} ${text}${reasons
      .filter((d) => d.author === id)
      .map((d) => html`<p class="prose quote">${d.body.reason}</p>`)}</li>`;
  return html`<ul class="approvals">${approved.map((id) => row(id, t("has approved")))}${rejected.map(
    (id) => row(id, t("has rejected")),
  )}${pending.map((id) => row(id, t("has not decided yet")))}</ul>`;
}

interface DecisionOptions {
  /** What approving commits this person to. */
  consequences: Content;
  /** Set when approving is not possible at the moment. */
  blocked?: Content;
  /** Something unusual that needs its own confirmation. */
  exception?: string | undefined;
}

export function decisionForms(
  context: Context,
  subject: Subject,
  approvals: Approvals,
  { consequences, blocked, exception }: DecisionOptions,
): Html {
  const { me, session } = context;
  if (approvals.approved.includes(me.identity.id)) {
    return html`<p>${t("You have approved this. Approvals are binding, so there is nothing more to decide.")}</p>`;
  }
  const action = `${session.base}${pathOf(subject)}/decide`;
  const rejected = approvals.rejected.includes(me.identity.id);
  return html`<section class="document" aria-labelledby="decide"><h2 id="decide">${t("Your decision")}</h2>
${rejected && html`<p>${t("You have rejected this. You can still approve it.")}</p>`}
${
  blocked ??
  html`${warning(consequences, " ", html`<strong>${t("Your approval is binding as soon as you sign it, even while others have not decided. You cannot withdraw it.")}</strong>`)}
<form method="post" action="${action}">${formToken(context)}${reviewId()}
${exception !== undefined && agree("exception", exception)}
${agree("binding", t("I have read this and understand that my approval is binding."))}
<div class="actions"><button name="verdict" value="approve">${t("Approve and sign")}</button></div></form>`
}
${
  !rejected &&
  html`<details><summary>${t("Reject instead")}</summary>
<form method="post" action="${action}">${formToken(context)}${reviewId()}
${field({ name: "reason", label: t("Reason"), values: new URLSearchParams(), rows: 3, max: 2000, hint: t("Everyone in the agreement can read it.") })}
<p>${t("The others will see that you rejected this. You can still approve it later.")}</p>
<div class="actions"><button class="danger" name="verdict" value="reject">${t("Reject and sign")}</button></div></form></details>`
}</section>`;
}

/** Records the decision and returns where to go next. */
export function decide(
  { app, me, request }: Context,
  subject: Subject,
  { exception }: Pick<DecisionOptions, "exception">,
): string {
  const { form } = request;
  const verdict = form.get("verdict");
  if (verdict !== "approve" && verdict !== "reject")
    throw new Error(t("Choose approve or reject."));
  if (verdict === "approve") {
    if (form.get("binding") !== "yes") {
      throw new Error(t("Confirm that you understand that your approval is binding."));
    }
    if (exception !== undefined && form.get("exception") !== "yes") {
      throw new Error(t("Confirm this first: {exception}", { exception }));
    }
  }
  return app.once(required(form, "reviewId", t("Review")), () => {
    me.decide(subject.id, verdict, optional(form, "reason"));
    return pathOf(subject);
  });
}
