import { safe } from "../format.ts";

/** Markup that is safe to send. Only the `html` tag and `exact` create it. */
export class Html {
  readonly markup: string;
  constructor(markup: string) {
    this.markup = markup;
  }
}

export type Content = Html | string | number | false | null | undefined | Content[];

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ENTITIES[char] as string);

/** Replaces control and text direction characters, but keeps line breaks. */
export const readable = (text: string): string => text.split("\n").map(safe).join("\n");

/** Escaped but otherwise unchanged. Only for form values, which are sent back as they are. */
export const exact = (text: string): Html => new Html(escapeHtml(text));

function render(content: Content): string {
  if (content instanceof Html) return content.markup;
  if (Array.isArray(content)) return content.map(render).join("");
  if (content === false || content === null || content === undefined) return "";
  return escapeHtml(readable(String(content)));
}

/** Template tag that treats every inserted value as hostile text unless it is already `Html`. */
export const html = (parts: TemplateStringsArray, ...values: Content[]): Html =>
  new Html(parts.reduce((page, part, i) => page + render(values[i - 1]) + part));
