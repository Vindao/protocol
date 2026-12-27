import { Participant } from "../../src/client/participant.ts";
import { Ledger } from "../../src/coordination/index.ts";
import { generateIdentity, type Identity } from "../../src/identity/index.ts";
import type { Body } from "../../src/protocol/index.ts";
import { fixedShares } from "../../src/settlement/index.ts";
import { SqliteStore } from "../../src/storage/store.ts";

export function person(path = ":memory:", identity: Identity = generateIdentity()): Participant {
  return new Participant(identity, new Ledger(new SqliteStore(path), identity.id));
}

export const demandBody: Body<"demand"> = {
  description: "Translate a guide",
  desiredOutcome: "A German text",
};

export function agreementBody(demand: string, participants: string[]): Body<"agreement"> {
  return {
    demands: [demand],
    offers: [],
    participants,
    scope: "Translate",
    expectedOutcomes: "A German text",
    compensation: { amountMinor: 10_000, currency: "EUR" },
    distribution: {
      mechanism: fixedShares.name,
      params: { weights: Object.fromEntries(participants.map((p) => [p, 1])) },
    },
    fallback: { type: "original-agreement" },
  };
}

/** Copies everything `from` may share with `to`, without a network. */
export function deliver(from: Participant, to: Participant) {
  return from.ledger.shareableWith(to.identity.id).map((object) => to.ledger.ingest(object));
}

/** Two people holding the same agreement, approved by both. */
export function activeAgreement() {
  const alice = person();
  const bob = person();
  const demand = alice.createDemand(demandBody);
  const agreement = alice.proposeAgreement(
    agreementBody(demand.id, [alice.identity.id, bob.identity.id]),
  );
  alice.decide(agreement.id, "approve");
  deliver(alice, bob);
  bob.decide(agreement.id, "approve");
  deliver(bob, alice);
  return { alice, bob, demand, agreement };
}
