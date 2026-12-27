import type { Money } from "../protocol/index.ts";
import { money } from "./format.ts";
import { language, t } from "./language.ts";

/**
 * Decimals per currency, from ISO 4217. `Intl` is not usable for this: it follows everyday usage, for
 * example 0 decimals for HUF, and its data changes between versions. Two people must read the same
 * signed integer as the same amount.
 */
const CODES_BY_DECIMALS: Record<number, string> = {
  0: "BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF",
  2: `AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BMD BND BOB BRL BSD BTN BWP BYN BZD CAD
    CDF CHF CNY COP CRC CUP CVE CZK DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD
    HKD HNL HTG HUF IDR ILS INR IRR JMD KES KGS KHR KPW KYD KZT LAK LBP LKR LRD LSL MAD MDL MGA MKD
    MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD PAB PEN PGK PHP PKR PLN QAR RON
    RSD RUB SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TOP TRY TTD TWD
    TZS UAH USD UYU UZS VED VES WST XCD XCG YER ZAR ZMW ZWG`,
  3: "BHD IQD JOD KWD LYD OMR TND",
  4: "CLF UYW",
};
const DECIMALS = new Map(
  Object.entries(CODES_BY_DECIMALS).flatMap(([decimals, codes]) =>
    codes.split(/\s+/).map((code) => [code, Number(decimals)] as const),
  ),
);

/** An exact decimal string without grouping, such as "12.50". Undefined for unknown currencies. */
function toDecimal({ amountMinor, currency }: Money): string | undefined {
  const decimals = DECIMALS.get(currency);
  if (decimals === undefined) return undefined;
  if (decimals === 0) return String(amountMinor);
  const digits = String(amountMinor).padStart(decimals + 1, "0");
  return `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}`;
}

/** For example "EUR 1,234.50", or "EUR 1.234,50" in German. Unknown currencies stay in minor units rather than being guessed. */
export function formatMoney(amount: Money): string {
  const decimal = toDecimal(amount);
  if (decimal === undefined) return money(amount);
  const [whole = "", fraction] = decimal.split(".");
  const [group, point] = language() === "de" ? [".", ","] : [",", "."];
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, group);
  return `${amount.currency}\u00A0${grouped}${fraction === undefined ? "" : `${point}${fraction}`}`;
}

/** The text a person would type for this amount. */
export const editableAmount = (amount: Money): string =>
  (toDecimal(amount) ?? String(amount.amountMinor)).replace(".", language() === "de" ? "," : ".");

/** Reads a typed amount. Refuses anything that could be read in two ways. */
export function parseAmount(text: string, currency: string): Money {
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Error("Currency must be a three-letter code such as EUR.");
  }
  const decimals = DECIMALS.get(currency) ?? 0;
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(text.trim());
  const [, whole = "", fraction = ""] = match ?? [];
  if (!match || fraction.length > decimals) {
    const rule = !DECIMALS.has(currency)
      ? t(
          "{currency} is not a currency this app knows, so enter whole minor units, for example 5000.",
          { currency },
        )
      : decimals === 0
        ? t("{currency} has no decimals, for example 5000.", { currency })
        : t("{currency} has up to {decimals} decimals, for example {example}.", {
            currency,
            decimals,
            example: editableAmount({ amountMinor: 5 * 10 ** (decimals + 2), currency }),
          });
    throw new Error(
      t('"{text}" is not a clear amount. {rule} Do not separate thousands.', {
        text: text.trim(),
        rule,
      }),
    );
  }
  const amountMinor = Number(whole + fraction.padEnd(decimals, "0"));
  if (!Number.isSafeInteger(amountMinor)) throw new Error(t("That amount is too large."));
  return { amountMinor, currency };
}
