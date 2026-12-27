import { displayName } from "../../coordination/index.ts";
import { formatMoney } from "../currency.ts";
import { shortKey } from "../format.ts";
import type { Participant } from "../participant.ts";
import type { App } from "./app.ts";
import { type Content, type Html, html } from "./html.ts";
import type { Session, WebReply, WebRequest } from "./server.ts";

/** Everything a page needs to answer one request. */
export interface Context {
  app: App;
  session: Session;
  request: WebRequest;
  me: Participant;
}

const NAVIGATION = [
  ["/", "Home"],
  ["/demands", "Demands"],
  ["/offers", "Offers"],
  ["/agreements", "Agreements"],
  ["/people", "People"],
] as const;

interface PageOptions {
  title: string;
  /** Whether the page may refresh itself. Not for pages where someone is writing or signing. */
  live?: boolean;
  status?: number;
}

export function page(
  { app, session, request, me }: Omit<Context, "me"> & { me?: Participant },
  { title, live = false, status = 200 }: PageOptions,
  ...body: Content[]
): WebReply {
  const { base } = session;
  const waiting = me ? awaitingCount(me) : 0;
  const section = `/${request.path.split("/")[1]}`;
  return {
    status,
    page: html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${waiting > 0 && `(${waiting}) `}${title} – Handslag</title>
<link rel="stylesheet" href="${base}/style.css">
<script src="${base}/live.js" defer></script>
</head>
<body data-base="${base}" data-version="${app.version()}" data-live="${live ? "yes" : "no"}">
<a class="skip" href="#main">Skip to content</a>
<header>
<p class="brand">Handslag <span>prototype, not for real money</span></p>
${
  me &&
  html`<nav aria-label="Main"><ul>${NAVIGATION.map(
    ([path, label]) =>
      html`<li><a href="${base}${path}"${section === path && html` aria-current="page"`}>${label}${
        path === "/" &&
        waiting > 0 &&
        html` <span class="count">${waiting}<span class="hidden"> waiting for you</span></span>`
      }</a></li>`,
  )}</ul></nav><p class="self">You are ${person(me, me.identity.id)}</p>`
}
</header>
<div id="notice" role="status"></div>
<main id="main" tabindex="-1">
<h1>${title}</h1>
${body}
</main>
</body>
</html>`,
  };
}

function awaitingCount(me: Participant): number {
  const { agreements, settlements } = me.awaitingMyDecision();
  return agreements.length + settlements.length;
}

/** Names are not unique, so part of the key is always shown with them. */
export function person(me: Participant, identity: string): Html {
  const name = displayName(me.ledger, identity);
  return html`<span class="person">${name !== undefined && html`<bdi>${name}</bdi> `}<code>${shortKey(identity)}</code>${
    identity === me.identity.id && html` <span class="badge you">you</span>`
  }</span>`;
}

/** The same as `person`, for places that allow only plain text. */
export function personText(me: Participant, identity: string): string {
  const name = displayName(me.ledger, identity);
  return `${identity === me.identity.id ? "Me: " : ""}${name === undefined ? "" : `${name}, `}${shortKey(identity)}`;
}

export const amount = (amountMinor: number, currency: string): Html =>
  html`<span class="amount">${formatMoney({ amountMinor, currency })}</span>`;

const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
export const date = (iso: string): Html =>
  html`<time datetime="${iso}">${DATE.format(new Date(iso))}</time>`;

/** Text written by a person, with its line breaks. */
export const prose = (text: string): Html => html`<p class="prose">${text}</p>`;

export const facts = (...rows: ([label: string, value: Content] | false | undefined)[]): Html =>
  html`<dl>${rows.map((row) => row && html`<div><dt>${row[0]}</dt><dd>${row[1]}</dd></div>`)}</dl>`;

export const warning = (...content: Content[]): Html =>
  html`<div class="warning"><strong>Please note.</strong> ${content}</div>`;

const STATUS: Record<string, string> = {
  open: "Open",
  expired: "Deadline passed",
  fulfilled: "Fulfilled",
  withdrawn: "Withdrawn",
  proposed: "Waiting for approval",
  active: "Agreed by everyone",
  rejected: "Rejected",
  settled: "Agreed and settled",
  final: "Agreed record",
};
export const badge = (status: string): Html =>
  html`<span class="badge ${status}">${STATUS[status] ?? status}</span>`;

/** Object ids without their fixed prefix, for use in links. */
export const slug = (id: string): string => id.replace("sha256:", "");

export function cards(items: Html[], none: Content): Html {
  return items.length === 0
    ? html`<p class="none">${none}</p>`
    : html`<ul class="cards">${items.map((item) => html`<li>${item}</li>`)}</ul>`;
}

export const firstLine = (text: string): string => {
  const [line = ""] = text.split("\n");
  return line.length > 90 ? `${line.slice(0, 89)}…` : line;
};
