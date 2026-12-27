import assert from "node:assert/strict";
import { test } from "node:test";
import { Participant } from "../src/client/participant.ts";
import { agreementView } from "../src/coordination/index.ts";
import { generateIdentity, signObject } from "../src/identity/index.ts";
import {
  type DistributionMechanism,
  fixedShares,
  MechanismRegistry,
} from "../src/settlement/index.ts";
import { activeAgreement, agreementBody, deliver, demandBody, person } from "./helpers/people.ts";

test("fixed shares always distribute every minor unit, independent of participant order", () => {
  const people = [generateIdentity().id, generateIdentity().id, generateIdentity().id];
  const params = { weights: Object.fromEntries(people.map((p, i) => [p, i + 1])) };
  for (const net of [0, 1, 7, 100, 99_999, Number.MAX_SAFE_INTEGER]) {
    const shares = fixedShares.distribute(net, params, people);
    assert.equal(
      shares.reduce((sum, s) => sum + BigInt(s.amountMinor), 0n),
      BigInt(net),
    );
    const reversed = fixedShares.distribute(net, params, [...people].reverse()).reverse();
    assert.deepEqual(reversed, shares);
  }
});

test("fixed shares reject weights that do not fit the participants", () => {
  const [a, b, c] = [generateIdentity().id, generateIdentity().id, generateIdentity().id];
  for (const weights of [{ [a]: 1 }, { [a]: 1, [c]: 1 }, { [a]: 0, [b]: 0 }, { [a]: -1, [b]: 2 }]) {
    assert.throws(() => fixedShares.distribute(100, { weights }, [a, b]));
  }
});

test("a settlement applies the agreed split and is final once everyone approves", () => {
  const { alice, bob, agreement } = activeAgreement();
  const { id, body } = bob.proposeSettlement({
    agreement: agreement.id,
    revenueMinor: 10_001,
    expenses: [{ description: "Software", amountMinor: 1_000, paidBy: bob.identity.id }],
  });
  assert.deepEqual(body.distribution.map((s) => s.amountMinor).sort(), [4_500, 4_501]);
  bob.decide(id, "approve");
  assert.equal(bob.settlement(id).status, "proposed");
  deliver(bob, alice);
  alice.decide(id, "approve");
  deliver(alice, bob);
  for (const who of [alice, bob]) {
    assert.equal(who.settlement(id).status, "final");
    assert.equal(who.settlement(id).matchesAgreement, true);
    assert.equal(agreementView(who.ledger, agreement.id).status, "settled");
  }
});

test("competing proposals can be rejected, leaving the original agreement as fallback", () => {
  const { alice, bob, agreement } = activeAgreement();
  const draft = { agreement: agreement.id, revenueMinor: 100, expenses: [] };
  const greedy = bob.proposeSettlement({
    ...draft,
    distribution: [
      { participant: bob.identity.id, amountMinor: 100 },
      { participant: alice.identity.id, amountMinor: 0 },
    ],
  });
  deliver(bob, alice);
  assert.equal(alice.settlement(greedy.id).matchesAgreement, false);
  alice.decide(greedy.id, "reject", "Not what we agreed");
  const rejected = alice.settlement(greedy.id);
  assert.equal(rejected.status, "rejected");
  assert.deepEqual(rejected.fallback, { type: "original-agreement" });

  const original = alice.proposeSettlement(draft);
  assert.equal(alice.settlement(original.id).matchesAgreement, true);
});

test("settlements that do not add up or change the terms are rejected", () => {
  const { alice, bob, agreement } = activeAgreement();
  const outsider = generateIdentity().id;
  const share = (participant: string, amountMinor: number) => ({ participant, amountMinor });
  const [a, b] = [alice.identity.id, bob.identity.id];
  const valid = {
    agreement: agreement.id,
    currency: "EUR",
    revenueMinor: 100,
    expenses: [],
    distribution: [share(a, 50), share(b, 50)],
  };
  assert.throws(() => signObject(bob.identity, "settlement", { ...valid, revenueMinor: 99 }));
  for (const change of [
    { currency: "USD" },
    { distribution: [share(a, 50), share(outsider, 50)] },
    { distribution: [share(a, 50), share(b, 0), share(outsider, 50)] },
    { revenueMinor: 110, expenses: [{ description: "x", amountMinor: 10, paidBy: outsider }] },
  ]) {
    const object = signObject(bob.identity, "settlement", { ...valid, ...change });
    assert.equal(alice.ledger.ingest(object).status, "rejected", JSON.stringify(change));
  }
  assert.throws(
    () =>
      alice.proposeSettlement({
        agreement: agreement.id,
        revenueMinor: 1,
        expenses: [{ description: "x", amountMinor: 2, paidBy: a }],
      }),
    /exceed/,
  );
});

test("mechanisms are replaceable, and nobody approves one their node cannot evaluate", () => {
  const firstTakesAll: DistributionMechanism = {
    name: "first-takes-all/1",
    distribute: (net, _params, participants) =>
      participants.map((participant, i) => ({ participant, amountMinor: i === 0 ? net : 0 })),
  };
  const base = person();
  const alice = new Participant(
    base.identity,
    base.ledger,
    new MechanismRegistry([fixedShares, firstTakesAll]),
  );
  const bob = person();
  const demand = alice.createDemand(demandBody);
  const agreement = alice.proposeAgreement({
    ...agreementBody(demand.id, [alice.identity.id, bob.identity.id]),
    distribution: { mechanism: firstTakesAll.name, params: {} },
  });
  deliver(alice, bob);
  assert.throws(() => bob.decide(agreement.id, "approve"), /unsupported distribution mechanism/);
  bob.decide(agreement.id, "reject");
  assert.equal(agreementView(bob.ledger, agreement.id).status, "rejected");
});

test("open proposals await a decision until this person has made one", () => {
  const { alice, bob, agreement } = activeAgreement();
  assert.deepEqual(alice.awaitingMyDecision(), { agreements: [], settlements: [] });
  const { id } = bob.proposeSettlement({
    agreement: agreement.id,
    revenueMinor: 100,
    expenses: [],
  });
  deliver(bob, alice);
  assert.deepEqual(
    alice.awaitingMyDecision().settlements.map((view) => view.settlement.id),
    [id],
  );
  alice.decide(id, "approve");
  assert.deepEqual(alice.awaitingMyDecision().settlements, []);
  assert.equal(bob.awaitingMyDecision().settlements.length, 1);
});

test("a rehearsal applies every check but stores nothing", () => {
  const { alice, agreement } = activeAgreement();
  const draft = { agreement: agreement.id, revenueMinor: 100, expenses: [] };
  const { id, body } = alice.rehearsal().proposeSettlement(draft);
  assert.equal(alice.ledger.store.get(id), undefined);
  assert.deepEqual(alice.proposeSettlement(draft).body, body);
  assert.throws(
    () => alice.rehearsal().proposeSettlement({ ...draft, distribution: [] }),
    /malformed/,
  );
});
