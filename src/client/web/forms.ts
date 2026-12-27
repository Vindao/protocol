import { randomUUID } from "node:crypto";
import type { Money } from "../../protocol/index.ts";
import { parseAmount } from "../currency.ts";
import { t, translateMessage } from "../language.ts";
import type { Participant } from "../participant.ts";
import { type Content, exact, type Html, html } from "./html.ts";
import { type Context, page, warning } from "./layout.ts";
import type { WebReply } from "./server.ts";

export const optional = (values: URLSearchParams, name: string): string | undefined =>
  values.get(name)?.trim() || undefined;

export function required(values: URLSearchParams, name: string, label: string): string {
  const value = optional(values, name);
  if (value === undefined) throw new Error(t('"{label}" is missing.', { label }));
  return value;
}

export const linesOf = (values: URLSearchParams, name: string): string[] =>
  (values.get(name) ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

const currencyOf = (values: URLSearchParams) =>
  required(values, "currency", t("Currency")).toUpperCase();

export const moneyFrom = (values: URLSearchParams, name: string, label: string): Money =>
  parseAmount(required(values, name, label), currencyOf(values));

export const optionalMoney = (values: URLSearchParams, name: string): Money | undefined => {
  const value = optional(values, name);
  return value === undefined ? undefined : parseAmount(value, currencyOf(values));
};

/** Omits absent fields, because the protocol has no "undefined". */
export const present = <K extends string, V>(key: K, value: V | undefined) =>
  (value === undefined ? {} : { [key]: value }) as { [P in K]?: V };

interface Field {
  name: string;
  label: Content;
  values: URLSearchParams;
  hint?: Content;
  required?: boolean;
  /** Set when the surrounding text explains when to fill this in. */
  conditional?: boolean;
  rows?: number;
  max?: number;
  type?: "text" | "date" | "number";
  decimal?: boolean;
}

export function field({
  name,
  label,
  values,
  hint,
  required = false,
  conditional = false,
  rows,
  max,
  type = "text",
  decimal = false,
}: Field): Html {
  const value = exact(values.get(name) ?? "");
  const attributes = html`id="${name}" name="${name}"${hint !== undefined && html` aria-describedby="${name}-hint"`}${
    required && html` required`
  }${max !== undefined && html` maxlength="${max}"`}`;
  return html`<div class="field">
<label for="${name}">${label}${!required && !conditional && html` <span class="optional">${t("optional")}</span>`}</label>
${hint !== undefined && html`<p class="hint" id="${name}-hint">${hint}</p>`}
${
  rows === undefined
    ? html`<input ${attributes} type="${type}" value="${value}" autocomplete="off"${decimal && html` inputmode="decimal"`}${type === "number" && html` min="0" step="1"`}>`
    : html`<textarea ${attributes} rows="${rows}">
${value}</textarea>`
}
</div>`;
}

export const currencyField = (values: URLSearchParams, needed = false): Html =>
  field({
    name: "currency",
    label: t("Currency"),
    values,
    max: 3,
    required: needed,
    hint: t("Three-letter code, for example EUR"),
  });

export function select(
  name: string,
  label: Content,
  options: { value: string; label: string }[],
  chosen: string | null,
): Html {
  return html`<div class="field"><label for="${name}">${label}</label>
<select id="${name}" name="${name}">${options.map(
    (o) =>
      html`<option value="${exact(o.value)}"${o.value === chosen && html` selected`}>${o.label}</option>`,
  )}</select></div>`;
}

export function choice(
  name: string,
  legend: string,
  options: { value: string; label: Content }[],
  chosen: string | null,
): Html {
  return html`<fieldset><legend>${legend}</legend>${options.map(
    (o) =>
      html`<label class="option"><input type="radio" name="${name}" value="${o.value}"${
        o.value === chosen && html` checked`
      } required> <span>${o.label}</span></label>`,
  )}</fieldset>`;
}

export const agree = (name: string, label: Content): Html =>
  html`<label class="option"><input type="checkbox" name="${name}" value="yes" required> <span>${label}</span></label>`;

export const formToken = ({ session }: Pick<Context, "session">): Html =>
  html`<input type="hidden" name="formToken" value="${session.formToken}">`;

export const problem = (message: string | undefined): Content =>
  message !== undefined &&
  html`<div class="problem" role="alert" tabindex="-1"><strong>${t("This did not work.")}</strong> ${translateMessage(message)}</div>`;

export const reviewId = (): Html =>
  html`<input type="hidden" name="reviewId" value="${randomUUID()}">`;

interface Signing<T> {
  title: string;
  /** Where the form is sent, below the session's path. */
  action: string;
  initial: URLSearchParams;
  fields: (values: URLSearchParams) => Html;
  /** Reads the form and performs the action. Called on a rehearsal first, for the review. */
  perform: (by: Participant, values: URLSearchParams) => T;
  review: (object: T) => Content;
  /** What signing means, shown on the review page. */
  consequences: Content;
  /** A further submit button that shows the form again, for example with more rows. */
  extra?: { step: string; label: string; apply: (values: URLSearchParams) => void };
  next: (object: T) => string;
}

const CONTROL_FIELDS = new Set(["step", "formToken", "reviewId"]);

/** Write, review exactly what will be signed, sign. Nothing is stored before the last step. */
export function signingFlow<T>(context: Context, flow: Signing<T>): WebReply {
  const { request, session, me, app } = context;
  const action = `${session.base}${flow.action}`;

  const write = (values: URLSearchParams, error?: string) =>
    page(
      context,
      { title: flow.title, status: error === undefined ? 200 : 422 },
      problem(error),
      html`<form method="post" action="${action}">${formToken(context)}
${flow.fields(values)}
<div class="actions"><button name="step" value="review">${t("Review before signing")}</button>
${flow.extra && html`<button class="secondary" name="step" value="${flow.extra.step}" formnovalidate>${flow.extra.label}</button>`}</div>
</form>`,
    );

  if (request.method === "GET") return write(flow.initial);
  const values = new URLSearchParams([...request.form].filter(([key]) => !CONTROL_FIELDS.has(key)));
  const step = request.form.get("step");
  try {
    if (step === "sign") {
      const id = required(request.form, "reviewId", t("Review"));
      return { redirect: app.once(id, () => flow.next(flow.perform(me, values))) };
    }
    if (step !== "review") {
      if (flow.extra && step === flow.extra.step) flow.extra.apply(values);
      return write(values);
    }
    const object = flow.perform(me.rehearsal(), values);
    return page(
      context,
      { title: t("Check before you sign") },
      html`<p>${flow.title}. ${t("Nothing has been signed or sent yet.")}</p>
<section class="document">${flow.review(object)}</section>
${warning(flow.consequences)}
<form method="post" action="${action}">${formToken(context)}${reviewId()}
${[...values].map(([name, value]) => html`<input type="hidden" name="${exact(name)}" value="${exact(value)}">`)}
<div class="actions"><button name="step" value="sign">${t("Sign and send")}</button>
<button class="secondary" name="step" value="edit">${t("Go back and change")}</button></div>
</form>`,
    );
  } catch (error) {
    return write(values, (error as Error).message);
  }
}
