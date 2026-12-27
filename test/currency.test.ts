import assert from "node:assert/strict";
import { test } from "node:test";
import { editableAmount, formatMoney, parseAmount } from "../src/client/currency.ts";

test("amounts use the decimals of their currency and stay exact", () => {
  const cases: [number, string, string][] = [
    [50_000, "EUR", "EUR 500.00"],
    [5, "EUR", "EUR 0.05"],
    [0, "EUR", "EUR 0.00"],
    [1_234_567, "JPY", "JPY 1,234,567"],
    [1_234_567, "KWD", "KWD 1,234.567"],
    // Intl shows no decimals for these, which would misstate the amount a hundredfold or more.
    [50_000, "HUF", "HUF 500.00"],
    [50_000, "IQD", "IQD 50.000"],
    [Number.MAX_SAFE_INTEGER, "EUR", "EUR 90,071,992,547,409.91"],
    [50_000, "XYZ", "50000 XYZ (minor units)"],
  ];
  for (const [amountMinor, currency, shown] of cases) {
    const amount = { amountMinor, currency };
    assert.equal(formatMoney(amount).replace("\u00A0", " "), shown);
    assert.deepEqual(parseAmount(editableAmount(amount), currency), amount);
  }
});

test("typed amounts accept either decimal sign and refuse ambiguity", () => {
  const minor = (text: string, currency: string) => parseAmount(text, currency).amountMinor;
  assert.equal(minor("12.5", "EUR"), 1_250);
  assert.equal(minor(" 12,50 ", "EUR"), 1_250);
  assert.equal(minor("12", "KWD"), 12_000);
  const refused: [string, string][] = [
    ["1,234", "EUR"],
    ["1,234.50", "EUR"],
    ["1.000", "JPY"],
    ["12.5", "XYZ"],
    ["-1", "EUR"],
    ["1e3", "EUR"],
    ["", "EUR"],
    ["1", "eur"],
    ["99999999999999999", "EUR"],
  ];
  for (const [text, currency] of refused) assert.throws(() => parseAmount(text, currency), text);
});
