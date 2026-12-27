import { z } from "zod";
import { type DistributionTerms, identityIdSchema, type Share } from "../protocol/index.ts";

/**
 * A replaceable rule for dividing value. The protocol does not define what is fair: every agreement
 * names the mechanism its participants chose. Mechanisms must be deterministic.
 */
export interface DistributionMechanism {
  /** Versioned name used in agreements. Changing behaviour requires a new version. */
  readonly name: string;
  /** Throws if the parameters are unusable for these participants. */
  distribute(
    netMinor: number,
    params: DistributionTerms["params"],
    participants: readonly string[],
  ): Share[];
}

const fixedSharesParams = z.strictObject({
  weights: z.record(identityIdSchema, z.number().int().min(0).max(1_000_000)),
});

/** Splits by weights agreed up front. Leftover minor units go to the largest remainders. */
export const fixedShares: DistributionMechanism = {
  name: "fixed-shares/1",
  distribute(netMinor, params, participants) {
    const { weights } = fixedSharesParams.parse(params);
    const listed = Object.keys(weights);
    if (listed.length !== participants.length || participants.some((p) => !(p in weights))) {
      throw new Error("weights must list exactly the agreement participants");
    }
    const total = BigInt(listed.reduce((sum, p) => sum + (weights[p] ?? 0), 0));
    if (total === 0n) throw new Error("at least one weight must be positive");

    const net = BigInt(netMinor);
    const parts = participants.map((participant) => {
      const product = net * BigInt(weights[participant] ?? 0);
      return { participant, amount: product / total, remainder: product % total };
    });
    let leftover = net - parts.reduce((sum, part) => sum + part.amount, 0n);
    const byRemainder = [...parts].sort((a, b) =>
      a.remainder === b.remainder
        ? a.participant < b.participant
          ? -1
          : 1
        : a.remainder > b.remainder
          ? -1
          : 1,
    );
    for (const part of byRemainder) {
      if (leftover === 0n) break;
      part.amount += 1n;
      leftover -= 1n;
    }
    return parts.map(({ participant, amount }) => ({ participant, amountMinor: Number(amount) }));
  },
};

export class MechanismRegistry {
  readonly #mechanisms = new Map<string, DistributionMechanism>();

  constructor(mechanisms: DistributionMechanism[] = [fixedShares]) {
    for (const mechanism of mechanisms) this.#mechanisms.set(mechanism.name, mechanism);
  }

  supports(name: string): boolean {
    return this.#mechanisms.has(name);
  }

  distribute(terms: DistributionTerms, netMinor: number, participants: readonly string[]): Share[] {
    const mechanism = this.#mechanisms.get(terms.mechanism);
    if (!mechanism) throw new Error(`unsupported distribution mechanism ${terms.mechanism}`);
    return mechanism.distribute(netMinor, terms.params, participants);
  }
}
