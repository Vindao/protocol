import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { renderSchemas, schemaDirectory } from "../scripts/generate-schemas.ts";
import {
  generateIdentity,
  importIdentity,
  signObject,
  verifyObject,
} from "../src/identity/index.ts";
import { canonicalize, computeId, signingBytes } from "../src/protocol/index.ts";
import { demandBody } from "./helpers/people.ts";

const alice = generateIdentity();
const demand = signObject(alice, "demand", demandBody);

test("canonical JSON sorts keys, keeps array order and rejects ambiguous values", () => {
  assert.equal(
    canonicalize({ b: [2, 1], a: { d: null, c: "é\n" } }),
    '{"a":{"c":"é\\n","d":null},"b":[2,1]}',
  );
  for (const value of [1.5, Number.NaN, 2 ** 53, "\ud800", () => 1]) {
    assert.throws(() => canonicalize({ value }));
  }
});

test("a fixed key and body always give the same identity, id and signature", () => {
  const vector = JSON.parse(readFileSync(join(import.meta.dirname, "vectors/demand.json"), "utf8"));
  const identity = importIdentity(vector.testOnlyPrivateKey);
  const { body, createdAt } = vector.object;
  assert.deepEqual(signObject(identity, "demand", body, new Date(createdAt)), vector.object);
  assert.equal(new TextDecoder().decode(signingBytes(vector.object)), vector.signingInput);
});

test("signed objects survive serialization", () => {
  assert.deepEqual(verifyObject(JSON.parse(JSON.stringify(demand))), demand);
});

test("tampering is rejected, even when the id is recomputed", () => {
  const body = { ...demand.body, description: "Something else" };
  assert.throws(() => verifyObject({ ...demand, body }), /id does not match/);
  const forged = { ...demand, body };
  assert.throws(() => verifyObject({ ...forged, id: computeId(forged) }), /invalid signature/);
});

test("nobody can publish under another identity", () => {
  const forged = { ...demand, author: generateIdentity().id };
  assert.throws(() => verifyObject({ ...forged, id: computeId(forged) }), /invalid signature/);
});

test("an identity object must carry its own public key", () => {
  const { publicKey } = generateIdentity();
  assert.throws(() => signObject(alice, "identity", { publicKey }), /public key does not match/);
});

test("malformed objects are rejected", () => {
  const deep = JSON.parse(`${"[".repeat(20_000)}${"]".repeat(20_000)}`);
  const cases: unknown[] = [
    null,
    "text",
    [],
    {},
    deep,
    { ...demand, type: "token" },
    { ...demand, protocol: "handslag/9" },
    { ...demand, extra: true },
    { ...demand, body: { ...demand.body, extra: true } },
    { ...demand, body: { ...demand.body, description: "  padded  " } },
    { ...demand, body: { ...demand.body, budget: { amountMinor: 0.5, currency: "EUR" } } },
    { ...demand, body: { ...demand.body, budget: { amountMinor: -1, currency: "EUR" } } },
    { ...demand, createdAt: "yesterday" },
    { ...demand, signature: "" },
  ];
  for (const value of cases)
    assert.throws(() => verifyObject(value), { name: "InvalidObjectError" });
});

test("oversized objects are rejected", () => {
  const capabilities = Array.from({ length: 50 }, () => "é".repeat(200));
  signObject(alice, "offer", { capabilities });
  const params = { filler: "x".repeat(70_000) };
  assert.throws(
    () =>
      signObject(alice, "agreement", {
        demands: [demand.id],
        offers: [],
        participants: [alice.id, generateIdentity().id],
        scope: "s",
        expectedOutcomes: "o",
        compensation: { amountMinor: 0, currency: "EUR" },
        distribution: { mechanism: "other/1", params },
        fallback: { type: "original-agreement" },
      }),
    /exceeds/,
  );
});

test("published JSON Schemas are up to date (run: npm run schemas)", () => {
  const rendered = renderSchemas();
  assert.deepEqual(readdirSync(schemaDirectory).sort(), Object.keys(rendered).sort());
  for (const [file, content] of Object.entries(rendered)) {
    assert.equal(readFileSync(join(schemaDirectory, file), "utf8"), content, file);
  }
});
