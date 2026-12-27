import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { formatMoney } from "../src/client/currency.ts";
import { GERMAN } from "../src/client/german.ts";
import { inLanguage, preferredLanguage, t } from "../src/client/language.ts";
import { openInterface } from "./helpers/browser.ts";

const root = mkdtempSync(join(tmpdir(), "vindao-german-"));
after(() => rmSync(root, { recursive: true, force: true }));

test("translations keep every placeholder", () => {
  const names = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const [english, german] of Object.entries(GERMAN)) {
    assert.deepEqual(names(german), names(english), english);
  }
});

test("the language follows the browser's order of preference", () => {
  assert.equal(preferredLanguage("de-DE,de;q=0.9,en;q=0.8"), "de");
  assert.equal(preferredLanguage("fr-FR,en;q=0.8,de;q=0.7"), "en");
  assert.equal(preferredLanguage("fr"), "en");
  assert.equal(preferredLanguage(undefined), "en");
});

test("languages do not mix between requests handled at the same time", async () => {
  const slowly = (language: "en" | "de") =>
    inLanguage(language, async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return t("Demands");
    });
  assert.deepEqual(await Promise.all([slowly("de"), slowly("en")]), ["Gesuche", "Demands"]);
});

test("amounts are written the German way and mean the same", () => {
  const amount = { amountMinor: 123_450, currency: "EUR" };
  assert.equal(formatMoney(amount), "EUR\u00A01,234.50");
  assert.equal(
    inLanguage("de", () => formatMoney(amount)),
    "EUR\u00A01.234,50",
  );
});

test("a German browser gets a German interface, from first start to a signed demand", async () => {
  const ui = await openInterface(join(root, "bruno"), "de-DE,de;q=0.9,en;q=0.8");
  try {
    /** English that was left on the page, apart from words that are the same in both languages. */
    const leftovers = () => {
      const text = ui.page().replace(/<[^>]*>/g, "\n");
      const lines = new Set(text.split("\n").map((line) => line.trim()));
      return Object.entries(GERMAN)
        .filter(([english, german]) => english !== german && lines.has(english))
        .map(([english]) => english);
    };
    const shows = (pattern: RegExp) => {
      assert.match(ui.page(), pattern);
      assert.match(ui.page(), /<html lang="de">/);
      assert.deepEqual(leftovers(), []);
    };
    await ui.visit("/");
    shows(/Willkommen bei Vindao/);
    await ui.submit("Meine Identität erstellen", { displayName: "Bruno" });
    shows(/Sichere deinen Schlüssel/);
    await ui.submit("Weiter", { understood: "yes" });
    shows(/Nichts wartet auf dich/);
    for (const path of ["/people", "/offers", "/offers/new", "/agreements", "/demands"]) {
      await ui.visit(path);
      shows(/Hauptmenü/);
    }
    await ui.visit("/demands/new");
    const demand = {
      description: "Punkte beim Darts zählen",
      desiredOutcome: "Eine App mit Statistik",
      currency: "EUR",
    };
    const refused = await ui.submit("Vor dem Unterschreiben prüfen", {
      ...demand,
      budget: "1.000",
    });
    assert.equal(refused.status, 422);
    shows(/kein eindeutiger Betrag/);
    await ui.submit("Vor dem Unterschreiben prüfen", { ...demand, budget: "20,50" });
    shows(/Prüfe, bevor du unterschreibst[\s\S]*EUR\u00A020,50/);
    await ui.submit("Unterschreiben und senden");
    shows(/Punkte beim Darts zählen/);
    const [signed] = ui.app.me?.ledger.store.list("demand") ?? [];
    assert.deepEqual(signed?.body.budget, { amountMinor: 2050, currency: "EUR" });
    await ui.visit(`/agreements/new?demand=${signed?.id.replace("sha256:", "")}`);
    shows(/Vereinbarung vorschlagen/);
    assert.deepEqual(ui.errors, []);
  } finally {
    await ui.stop();
  }
});
