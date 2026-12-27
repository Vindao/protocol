import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, test } from "node:test";
import { openInterface } from "./helpers/browser.ts";

const root = mkdtempSync(join(tmpdir(), "handslag-flow-"));
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});
after(() => rmSync(root, { recursive: true, force: true }));

type Interface = Awaited<ReturnType<typeof openInterface>>;

let count = 0;
async function arrive(name: string): Promise<Interface> {
  const ui = await openInterface(join(root, `${name}-${++count}`));
  cleanups.push(ui.stop);
  assert.match((await ui.visit("/")).body, /Welcome to Handslag/);
  await ui.submit("Create my identity", { displayName: name });
  assert.match(ui.page(), /Back up your key/);
  // Nothing else is available until the warning has been confirmed.
  assert.match((await ui.visit("/people")).body, /Back up your key/);
  assert.equal((await ui.submit("Continue")).status, 422);
  assert.match((await ui.submit("Continue", { understood: "yes" })).body, /Nothing is waiting/);
  return ui;
}

async function until(ui: Interface, path: string, pattern: RegExp): Promise<string> {
  const deadline = Date.now() + 10_000;
  while (true) {
    const { body } = await ui.visit(path);
    if (pattern.test(body)) return body;
    if (Date.now() > deadline) assert.fail(`${path} never showed ${pattern}:\n${body}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function connected() {
  const alice = await arrive("Alice");
  const bob = await arrive("Bob");
  const [, address = ""] =
    /<code id="address-0">([^<]+)</.exec((await alice.visit("/people")).body) ?? [];
  await bob.visit("/people");
  await bob.submit("Add and connect", { address });
  await until(bob, "/people", /<bdi>Alice<\/bdi>[\s\S]*?Connected/);
  await until(alice, "/", /Connected with[\s\S]*<bdi>Bob<\/bdi>/);
  return { alice, bob, a: alice.app.me?.identity.id ?? "", b: bob.app.me?.identity.id ?? "" };
}

const linkTo = (page: string, section: string) =>
  new RegExp(`(/${section}/[0-9a-f]{64})"`).exec(page)?.[1] ?? assert.fail(`no ${section} link`);

test("two people go from new identities to an agreed settlement", { timeout: 60_000 }, async () => {
  const { alice, bob, a, b } = await connected();

  await alice.visit("/demands/new");
  await alice.submit("Review before signing", {
    description: "Translate a guide\r\nand check it",
    desiredOutcome: "A German text",
    budget: "500",
    currency: "eur",
  });
  assert.match(alice.page(), /Check before you sign[\s\S]*EUR\u00A0500\.00/);
  assert.equal(alice.app.me?.ledger.store.list("demand").length, 0);
  await alice.submit("Sign and send");
  assert.equal(
    alice.app.me?.ledger.store.list("demand")[0]?.body.description,
    "Translate a guide\nand check it",
  );

  const demand = linkTo(await until(bob, "/demands", /Translate a guide/), "demands");
  await bob.visit(`/agreements/new?demand=${demand.split("/")[2]}`);
  const terms = {
    scope: "Translate the guide",
    expectedOutcomes: "A German text",
    compensation: "500,00",
    currency: "EUR",
    fallback: "original-agreement",
  };
  const incomplete = await bob.submit("Review before signing", { ...terms, [`share:${b}`]: "80" });
  assert.equal(incomplete.status, 422);
  assert.match(incomplete.body, /at least one other person/);
  await bob.submit("Review before signing", {
    ...terms,
    [`share:${a}`]: "20",
    [`share:${b}`]: "80",
  });
  assert.match(bob.page(), /20%[\s\S]*EUR\u00A0100\.00|80%[\s\S]*EUR\u00A0400\.00/);
  await bob.submit("Sign and send");
  const agreement = bob.path();
  assert.match(agreement, /^\/agreements\/[0-9a-f]{64}$/);

  const waiting = await until(alice, "/", /\(1\) Home/);
  assert.equal(linkTo(waiting, "agreements"), agreement);
  await alice.visit(agreement);
  assert.match(alice.page(), /cannot withdraw/);
  assert.equal((await alice.submit("Approve and sign")).status, 422);
  assert.equal(alice.app.me?.ledger.store.list("decision").length, 0);
  await alice.submit("Approve and sign", { binding: "yes" });
  assert.match(alice.page(), /Approvals are binding/);
  await bob.visit(agreement);
  await bob.submit("Approve and sign", { binding: "yes" });
  await until(alice, agreement, /Agreed by everyone/);
  await until(bob, agreement, /Agreed by everyone/);

  await bob.visit(`${agreement}/contribute`);
  await bob.submit("Review before signing", { description: "Translated 10 pages" });
  await bob.submit("Sign and send");
  await until(alice, agreement, /Translated 10 pages/);

  // A split that differs is compared and needs its own confirmation.
  const settle = async (values: Record<string, string>) => {
    await bob.visit(`${agreement}/settle`);
    await bob.submit("Add another expense", { revenue: "500" });
    await bob.submit("Review before signing", {
      revenue: "500",
      "expense-2": "Proofreading software",
      "expenseAmount-2": "20",
      "expensePayer-2": b,
      ...values,
    });
  };
  await settle({ split: "different", [`payout:${a}`]: "0", [`payout:${b}`]: "100" });
  assert.match(bob.page(), /must equal revenue/);
  await settle({ split: "different", [`payout:${a}`]: "0", [`payout:${b}`]: "480" });
  assert.match(bob.page(), /does not share the result as the agreement says/);
  await bob.submit("Sign and send");
  const unequal = bob.path();
  await until(alice, unequal, /Different split/);
  assert.match(alice.page(), /EUR\u00A096\.00<\/span> less than agreed/);
  const unconfirmed = await alice.submit("Approve and sign", { binding: "yes" });
  assert.equal(unconfirmed.status, 422);
  await alice.visit(unequal);
  await alice.submit("Reject and sign", { reason: "Not what we agreed" });
  await until(bob, unequal, /Not what we agreed/);
  assert.match(bob.page(), /original split applies/);

  await settle({ split: "agreed" });
  assert.match(bob.page(), /EUR\u00A096\.00[\s\S]*EUR\u00A0384\.00|EUR\u00A0384\.00[\s\S]*96\.00/);
  await bob.submit("Sign and send");
  const settlement = bob.path();
  await bob.submit("Approve and sign", { binding: "yes" });
  await until(alice, settlement, /Split as agreed/);
  await alice.submit("Approve and sign", { binding: "yes" });
  for (const ui of [alice, bob]) {
    await until(ui, settlement, /Everyone has approved this record/);
    assert.match(ui.page(), /does not show that anyone was paid/);
    await until(ui, agreement, /Agreed and settled/);
    assert.deepEqual(ui.errors, []);
  }
});

test("sending a review twice signs once", async () => {
  const ui = await arrive("Alice");
  await ui.visit("/offers/new");
  await ui.submit("Review before signing", { capabilities: "German\nEnglish" });
  const review = await ui.submit("Go back and change");
  assert.match(review.body, /German\nEnglish/);
  await ui.submit("Review before signing", { capabilities: "German" });
  const page = ui.page();
  const { store } = ui.app.me?.ledger ?? assert.fail();
  const [, reviewId = ""] = /name="reviewId" value="([^"]+)"/.exec(page) ?? [];
  await ui.submit("Sign and send");
  await ui.visit("/offers/new");
  await ui.submit("Review before signing", { capabilities: "German" });
  await ui.submit("Sign and send", { reviewId });
  assert.equal(store.list("offer").length, 1);
});

test("the author can close a listing, and only with a reason", async () => {
  const ui = await arrive("Alice");
  await ui.visit("/offers/new");
  await ui.submit("Review before signing", { capabilities: "German" });
  await ui.submit("Sign and send");
  const offer = ui.path();
  await ui.visit(`${offer}/close`);
  assert.equal((await ui.submit("Review before signing")).status, 422);
  await ui.submit("Review before signing", { reason: "withdrawn" });
  await ui.submit("Sign and send");
  assert.match(ui.page(), /Withdrawn/);
  assert.match((await ui.visit("/offers")).body, /No open offers/);
  assert.match((await ui.visit("/offers?show=closed")).body, /German/);
});

test("the command line keeps working next to the interface", async () => {
  const home = join(root, "shared");
  const ui = await openInterface(home);
  cleanups.push(ui.stop);
  await ui.visit("/");
  await ui.submit("Create my identity", { displayName: "Alice" });
  await ui.submit("Continue", { understood: "yes" });
  const version = ui.app.version();
  const cli = join(import.meta.dirname, "../src/client/cli.ts");
  const args = ["--home", home, "demand", "create", "--description", "From CLI", "--outcome", "x"];
  assert.equal(spawnSync(process.execPath, [cli, ...args]).status, 0);
  await until(ui, "/demands?show=mine", /From CLI/);
  const deadline = Date.now() + 5_000;
  while (ui.app.version() === version) {
    assert.ok(Date.now() < deadline, "an open page must learn about the change");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
});

test("mistakes in an address are explained", async () => {
  const ui = await arrive("Alice");
  const [, own = ""] = /<code id="address-0">([^<]+)</.exec((await ui.visit("/people")).body) ?? [];
  for (const [address, message] of [
    ["", /not a complete Handslag address/],
    ["hello", /not a complete Handslag address/],
    [own, /your own address/],
  ] as const) {
    const answer = await ui.submit("Add and connect", { address });
    assert.equal(answer.status, 422);
    assert.match(answer.body, message);
  }
});
