import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, test } from "node:test";
import { exact, html } from "../src/client/web/html.ts";
import { signObject } from "../src/identity/index.ts";
import { openInterface, send } from "./helpers/browser.ts";
import { person } from "./helpers/people.ts";

const root = mkdtempSync(join(tmpdir(), "handslag-web-"));
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});
after(() => rmSync(root, { recursive: true, force: true }));

let count = 0;
const newHome = () => join(root, `home-${++count}`);
async function open(home = newHome()) {
  const ui = await openInterface(home);
  cleanups.push(ui.stop);
  return ui;
}
async function openWithIdentity(home = newHome()) {
  const ui = await open(home);
  await ui.visit("/");
  await ui.submit("Create my identity", { displayName: "Alice" });
  await ui.submit("Continue", { understood: "yes" });
  return ui;
}

const FORM = "application/x-www-form-urlencoded";

test("only the exact Host is accepted, so a rebound DNS name gets nothing", async () => {
  const ui = await openWithIdentity();
  const port = new URL(ui.origin).port;
  const page = `${ui.origin}${ui.base}/`;
  assert.equal((await send(page, { headers: { cookie: ui.cookie } })).status, 200);
  for (const host of ["evil.example", `evil.example:${port}`, `localhost:${port}`, "127.0.0.1"]) {
    const refused = await send(page, { headers: { cookie: ui.cookie, host } });
    assert.equal(refused.status, 403, host);
    assert.doesNotMatch(refused.body, /Alice/);
    // The link's token must not help either.
    assert.equal((await send(ui.url, { headers: { host } })).status, 403);
  }
});

test("the server cannot be reached from other machines", async () => {
  const ui = await open();
  const { port } = new URL(ui.origin);
  const others = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i?.family === "IPv4" && !i.internal);
  for (const other of others) {
    await assert.rejects(send(`http://${other?.address}:${port}/`), /ECONNREFUSED/);
  }
});

test("pages need the session cookie, the secret path and a valid link", async () => {
  const ui = await openWithIdentity();
  const status = async (url: string, headers = {}) => (await send(url, { headers })).status;
  const page = `${ui.origin}${ui.base}/`;
  assert.equal(await status(page), 403);
  assert.equal(await status(page, { cookie: "handslag=guess" }), 403);
  assert.equal(await status(`${ui.origin}${ui.base}/version`), 403);
  assert.equal(await status(`${ui.origin}/`, { cookie: ui.cookie }), 403);
  assert.equal(await status(`${page}open`), 403);
  assert.equal(await status(`${page}open?token=guess`), 403);
  assert.equal(await status(`${ui.url}x`), 403);
});

test("the cookie is out of reach of scripts, other sites and other local servers", async () => {
  const ui = await open();
  const [cookie = ""] = (await send(ui.url)).headers["set-cookie"] ?? [];
  assert.match(cookie, /; HttpOnly/);
  assert.match(cookie, /; SameSite=Strict/);
  assert.match(cookie, /; Path=\/[0-9a-f]{32}\/;/);
  const token = new URL(ui.url).searchParams.get("token") ?? "";
  assert.ok(!cookie.includes(token));
  const second = await open();
  assert.notEqual(second.base, ui.base);
  const foreign = await send(`${second.origin}${second.base}/`, { headers: { cookie: ui.cookie } });
  assert.equal(foreign.status, 403);
});

test("other websites cannot send requests, even with the cookie", async () => {
  const ui = await openWithIdentity();
  const { body } = await ui.visit("/people");
  const formToken = /name="formToken" value="([^"]+)"/.exec(body)?.[1] ?? "";
  const address = "/ip4/10.0.0.1/tcp/1/p2p/12D3KooWGtcVcBs6HYk5USiaWHrbTr6hTCBBkQMKHSVhdHSgERqF";
  const post = (headers: Record<string, string>, form: Record<string, string>) =>
    send(
      `${ui.origin}${ui.base}/people`,
      { method: "POST", headers: { cookie: ui.cookie, "content-type": FORM, ...headers } },
      new URLSearchParams({ action: "add", address, ...form }).toString(),
    );
  const peers = () => ui.app.me?.ledger.store.peers();

  const { origin } = ui;
  const refused: [string, Record<string, string>, Record<string, string>][] = [
    ["foreign origin", { origin: "https://evil.example" }, { formToken }],
    ["another local port", { origin: "http://127.0.0.1:1" }, { formToken }],
    ["opaque origin", { origin: "null" }, { formToken }],
    ["no origin", {}, { formToken }],
    ["cross-site fetch", { origin, "sec-fetch-site": "cross-site" }, { formToken }],
    ["missing form token", { origin }, {}],
    ["wrong form token", { origin }, { formToken: "guess" }],
  ];
  for (const [name, headers, form] of refused) {
    assert.equal((await post(headers, form)).status, 403, name);
  }
  assert.deepEqual(peers(), []);
  assert.equal((await post({ origin, "content-type": "text/plain" }, { formToken })).status, 415);
  assert.equal((await post({ origin }, { formToken })).status, 303);
  assert.deepEqual(peers(), [address]);

  for (const site of ["cross-site", "same-site"]) {
    const headers = { cookie: ui.cookie, "sec-fetch-site": site };
    assert.equal((await send(`${ui.origin}${ui.base}/`, { headers })).status, 403, site);
  }
});

test("oversized forms and other methods are refused", async () => {
  const ui = await openWithIdentity();
  const { origin, cookie } = ui;
  const url = `${origin}${ui.base}/people`;
  const headers = { origin, cookie, "content-type": FORM };
  const large = await send(url, { method: "POST", headers }, `x=${"a".repeat(300_000)}`).catch(
    (error: NodeJS.ErrnoException) => error,
  );
  // The server may close the connection before everything has been sent.
  if ("status" in large) assert.equal(large.status, 413);
  else assert.match(String(large.code), /ECONNRESET|EPIPE/);
  for (const method of ["PUT", "DELETE", "OPTIONS"]) {
    assert.equal((await send(url, { method, headers })).status, 405);
  }
  assert.equal((await ui.visit("/")).status, 200);
});

test("every response forbids framing, foreign content and inline code", async () => {
  const ui = await openWithIdentity();
  const headers = { cookie: ui.cookie };
  for (const path of ["/", "/style.css", "/live.js", "/version", "/nothing"]) {
    const answer = await send(`${ui.origin}${ui.base}${path}`, { headers });
    const policy = String(answer.headers["content-security-policy"]);
    assert.match(policy, /default-src 'none'/);
    assert.match(policy, /frame-ancestors 'none'/);
    assert.doesNotMatch(policy, /unsafe|http|\*/);
    assert.equal(answer.headers["x-content-type-options"], "nosniff");
    assert.equal(answer.headers["cache-control"], "no-store");
    assert.equal(answer.headers["access-control-allow-origin"], undefined);
    if (answer.headers["content-type"]?.startsWith("text/html")) {
      assert.doesNotMatch(answer.body, /<style|<script(?! src="\/)|\son\w+=|\sstyle=|https?:\/\//);
    }
  }
});

test("hostile text from peers stays text everywhere", async () => {
  const ui = await openWithIdentity();
  const me = ui.app.me;
  assert.ok(me);
  const attack = `"><img src=x onerror=alert(1)>'</textarea></title><script>alert(1)</script>\u202e\u001b`;
  const mallory = person();
  const receive = (object: unknown) => assert.equal(me.ledger.ingest(object).status, "accepted");
  receive(mallory.publishIdentity(attack.slice(0, 80)));
  const demand = mallory.createDemand({ description: attack, desiredOutcome: attack });
  const offer = mallory.createOffer({ capabilities: [attack], availability: attack });
  receive(demand);
  receive(offer);
  const ids = [me.identity.id, mallory.identity.id];
  const terms = {
    demands: [demand.id],
    offers: [offer.id],
    participants: ids,
    scope: attack,
    expectedOutcomes: attack,
    compensation: { amountMinor: 100, currency: "EUR" },
    fallback: { type: "dispute-process" as const, description: attack },
  };
  const agreement = signObject(mallory.identity, "agreement", {
    ...terms,
    distribution: {
      mechanism: "fixed-shares/1",
      params: { weights: { [ids[0] as string]: 1, [ids[1] as string]: 1 } },
    },
  });
  const unknown = signObject(mallory.identity, "agreement", {
    ...terms,
    distribution: { mechanism: "magic/1", params: { [attack]: attack } },
  });
  const settlement = signObject(mallory.identity, "settlement", {
    agreement: agreement.id,
    currency: "EUR",
    revenueMinor: 100,
    expenses: [{ description: attack, amountMinor: 1, paidBy: mallory.identity.id }],
    distribution: ids.map((participant, i) => ({ participant, amountMinor: i * 99 })),
    rationale: attack,
    paymentReferences: [attack],
  });
  receive(agreement);
  receive(unknown);
  receive(settlement);
  receive(
    signObject(mallory.identity, "contribution", {
      agreement: agreement.id,
      description: attack,
      evidence: [attack],
    }),
  );
  receive(
    signObject(mallory.identity, "decision", {
      subject: agreement.id,
      verdict: "reject",
      reason: attack,
    }),
  );
  const slug = (object: { id: string }) => object.id.replace("sha256:", "");
  const paths = [
    "/",
    "/people",
    "/demands",
    "/offers",
    "/agreements",
    `/demands/${slug(demand)}`,
    `/offers/${slug(offer)}`,
    `/agreements/new?demand=${slug(demand)}`,
    `/agreements/new?offer=${slug(offer)}`,
    `/agreements/${slug(agreement)}`,
    `/agreements/${slug(unknown)}`,
    `/agreements/${slug(agreement)}/settle`,
    `/settlements/${slug(settlement)}`,
  ];
  for (const path of paths) {
    const { status, body } = await ui.visit(path);
    assert.equal(status, 200, path);
    assert.match(body, /&lt;img/, path);
    assert.doesNotMatch(body, /<img|<script>/, path);
    assert.ok(!body.includes("\u001b"), path);
    assert.ok(!body.includes("\u202e"), path);
  }
  const [, unsupported = ""] = (await ui.visit(`/agreements/${slug(unknown)}`)).body.split("<main");
  assert.doesNotMatch(unsupported, /Approve and sign/);
  assert.deepEqual(ui.errors, []);
});

test("the private key never reaches the browser, and a wrong key path reveals nothing", async () => {
  const original = newHome();
  const first = await openWithIdentity(original);
  const key = readFileSync(join(original, "identity.key"), "utf8");
  const secret = key.split("\n")[1] ?? "";
  assert.ok(secret.length > 40);
  for (const path of ["/", "/backup", "/people"]) {
    assert.ok(!(await first.visit(path)).body.includes(secret.slice(0, 20)));
  }

  const second = await open();
  await second.visit("/");
  const wrong = join(root, "private.txt");
  writeFileSync(wrong, "my secret diary");
  for (const path of [wrong, root, join(root, "missing"), "/dev/zero"]) {
    const answer = await second.submit("Use this key", { keyFile: path });
    assert.equal(answer.status, 422);
    assert.match(answer.body, /no usable Handslag key/);
    assert.doesNotMatch(answer.body, /diary/);
  }
  const loaded = await second.submit("Use this key", { keyFile: join(original, "identity.key") });
  assert.match(loaded.body, /Back up your key/);
  assert.ok(!loaded.body.includes(secret.slice(0, 20)));
  assert.equal(second.app.me?.identity.id, first.app.me?.identity.id);
});

test("templates escape every value that is not markup already", () => {
  const text = `<b title="x">'&'</b>`;
  const escaped = "&lt;b title=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/b&gt;";
  assert.equal(html`<p>${text}</p>`.markup, `<p>${escaped}</p>`);
  assert.equal(html`${[text, html`<i>${1}</i>`, false, undefined]}`.markup, `${escaped}<i>1</i>`);
  assert.equal(html`${"a\u202eb\nc"}`.markup, "a\uFFFDb\nc");
  assert.equal(exact("a\u202e<").markup, "a\u202e&lt;");
});
