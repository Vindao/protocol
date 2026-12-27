import { AsyncLocalStorage } from "node:async_hooks";
import { GERMAN } from "./german.ts";

export type Language = "en" | "de";

/** English text is its own key. A text without a translation is a type error. */
export type Text = keyof typeof GERMAN;

type Names<T extends string> = T extends `${string}{${infer Name}}${infer Rest}`
  ? Name | Names<Rest>
  : never;
/** One value for each {placeholder} in the text, and no argument at all if there is none. */
export type Values<K extends Text, V> = [Names<K>] extends [never] ? [] : [Record<Names<K>, V>];

const current = new AsyncLocalStorage<Language>();

/** Runs `action`, including everything it awaits, in one language. Outside it, text is English. */
export const inLanguage = <T>(chosen: Language, action: () => T): T => current.run(chosen, action);

export const language = (): Language => current.getStore() ?? "en";

/** Follows the order of preference that browsers and operating systems send, such as "de-DE,en;q=0.8". */
export function preferredLanguage(preferences: string | undefined): Language {
  const tags = (preferences ?? "").split(",").map((tag) => tag.trim().slice(0, 2).toLowerCase());
  return tags.find((tag): tag is Language => tag === "de" || tag === "en") ?? "en";
}

export const translation = (key: Text): string => (language() === "de" ? GERMAN[key] : key);

/** Plain text. The `html` tag still escapes it. */
export function t<K extends Text>(key: K, ...[values]: Values<K, string | number>): string {
  const given = values as Record<string, string | number> | undefined;
  return translation(key).replace(/\{(\w+)\}/g, (_, name) => String(given?.[name]));
}

/** For messages from code that does not know about languages. Unknown ones stay as they are. */
export const translateMessage = (message: string): string =>
  Object.hasOwn(GERMAN, message) ? translation(message as Text) : message;
