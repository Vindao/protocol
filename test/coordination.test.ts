import assert from "node:assert/strict";
import { test } from "node:test";
import { agreementView, listingStatus } from "../src/coordination/index.ts";
import { signObject } from "../src/identity/index.ts";
import { activeAgreement, agreementBody, deliver, demandBody, person } from "./helpers/people.ts";

test("duplicates are recognised and stored once", () => {
  const [alice, bob] = [person(), person()];
  const demand = alice.createDemand(demandBody);
  assert.equal(bob.ledger.ingest(demand).status, "accepted");
  assert.equal(bob.ledger.ingest(demand).status, "duplicate");
  assert.equal(bob.ledger.store.list("demand").length, 1);
});

test("only the author can close a demand", () => {
  const [alice, bob] = [person(), person()];
  const demand = alice.createDemand(demandBody);
  deliver(alice, bob);
  assert.throws(() => bob.close(demand.id, "withdrawn"), /only its author/);
  assert.equal(listingStatus(alice.ledger, demand), "open");
  alice.close(demand.id, "fulfilled");
  assert.equal(listingStatus(alice.ledger, demand), "fulfilled");
});

test("a demand expires at its deadline", () => {
  const alice = person();
  const demand = alice.createDemand({ ...demandBody, deadline: "2026-01-01T00:00:00.000Z" });
  assert.equal(listingStatus(alice.ledger, demand, new Date("2025-12-31")), "open");
  assert.equal(listingStatus(alice.ledger, demand, new Date("2026-01-02")), "expired");
});

test("an agreement becomes active only when every participant has approved", () => {
  const [alice, bob] = [person(), person()];
  const demand = alice.createDemand(demandBody);
  const { id } = alice.proposeAgreement(
    agreementBody(demand.id, [alice.identity.id, bob.identity.id]),
  );
  assert.equal(agreementView(alice.ledger, id).status, "proposed");
  alice.decide(id, "approve");
  assert.equal(agreementView(alice.ledger, id).status, "proposed");
  assert.throws(
    () => alice.recordContribution({ agreement: id, description: "Early work" }),
    /not been approved/,
  );
  deliver(alice, bob);
  bob.decide(id, "approve");
  deliver(bob, alice);
  assert.equal(agreementView(alice.ledger, id).status, "active");
  assert.equal(agreementView(bob.ledger, id).status, "active");
});

test("approval is binding whatever order decisions arrive in", () => {
  const { alice, bob, agreement } = activeAgreement();
  assert.throws(() => bob.decide(agreement.id, "reject"), /binding/);
  // A modified client can still sign a rejection. It must not undo the approval.
  const reject = signObject(bob.identity, "decision", { subject: agreement.id, verdict: "reject" });
  assert.equal(alice.ledger.ingest(reject).status, "accepted");
  assert.equal(agreementView(alice.ledger, agreement.id).status, "active");
});

test("outsiders neither receive agreements nor influence them", () => {
  const { alice, agreement } = activeAgreement();
  const mallory = person();
  deliver(alice, mallory);
  assert.equal(mallory.ledger.store.list("demand").length, 1);
  for (const type of ["agreement", "decision"] as const) {
    assert.equal(mallory.ledger.store.list(type).length, 0);
  }
  assert.equal(mallory.ledger.ingest(agreement).status, "rejected");
  const vote = signObject(mallory.identity, "decision", {
    subject: agreement.id,
    verdict: "reject",
  });
  assert.equal(alice.ledger.ingest(vote).status, "rejected");
});

test("an object that arrives before what it refers to is deferred, not lost", () => {
  const { alice, bob, agreement } = activeAgreement();
  const settlement = alice.proposeSettlement({
    agreement: agreement.id,
    revenueMinor: 100,
    expenses: [],
  });
  const decision = alice.decide(settlement.id, "approve");
  assert.equal(bob.ledger.ingest(decision).status, "deferred");
  assert.equal(bob.ledger.ingest(settlement).status, "accepted");
  assert.equal(bob.ledger.ingest(decision).status, "accepted");
});

test("references must have the right type", () => {
  const [alice, bob] = [person(), person()];
  const offer = alice.createOffer({ capabilities: ["Translation"] });
  assert.throws(
    () => alice.proposeAgreement(agreementBody(offer.id, [alice.identity.id, bob.identity.id])),
    /is not a demand/,
  );
});
