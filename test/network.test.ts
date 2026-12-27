import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, test } from "node:test";
import { noise } from "@libp2p/noise";
import { tcp } from "@libp2p/tcp";
import { lpStream } from "@libp2p/utils";
import { yamux } from "@libp2p/yamux";
import { multiaddr } from "@multiformats/multiaddr";
import { createLibp2p } from "libp2p";
import { Participant } from "../src/client/participant.ts";
import { initWorkspace, openWorkspace, type Workspace } from "../src/client/workspace.ts";
import { agreementView } from "../src/coordination/index.ts";
import { generateIdentity, signObject } from "../src/identity/index.ts";
import { createHello, verifyHello } from "../src/network/hello.ts";
import {
  generateTransportKey,
  NetworkNode,
  type Replica,
  SYNC_PROTOCOL,
  startRelay,
} from "../src/network/index.ts";
import { agreementBody, demandBody } from "./helpers/people.ts";

const root = mkdtempSync(join(tmpdir(), "vindao-test-"));
const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});
after(() => rmSync(root, { recursive: true, force: true }));

async function start(workspace: Workspace, replica: Replica = workspace.ledger, relay?: string) {
  const { identity, transportKey, store, ledger } = workspace;
  const errors: string[] = [];
  const refused: string[] = [];
  const network = await NetworkNode.start({
    identity,
    transportKey,
    replica,
    knownPeers: () => store.peers(),
    ...(relay ? { relay } : {}),
    syncTimeoutMs: 5_000,
    onError: (message) => errors.push(message),
    onSync: (result) => refused.push(...result.refused),
  });
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    await network.stop();
    store.close();
  };
  cleanups.push(stop);
  const address = network.addresses()[0] as string;
  return { me: new Participant(identity, ledger), network, store, address, errors, refused, stop };
}

const create = async (name: string) =>
  start(await initWorkspace(join(root, `${name}-${cleanups.length}-${Date.now()}`)));

async function eventually(condition: () => boolean, message: string): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (!condition()) {
    if (Date.now() > deadline) assert.fail(`timed out: ${message}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

test("demands, offers, an agreement and a settlement travel directly between two nodes", async () => {
  const [a, b] = [await create("a"), await create("b")];
  const demand = a.me.createDemand(demandBody);
  b.store.addPeer(a.address);
  await b.network.maintain();
  assert.deepEqual(b.store.get(demand.id), demand);

  const offer = b.me.createOffer({ capabilities: ["Translation"] });
  await b.network.announce();
  assert.deepEqual(a.store.get(offer.id), offer);

  const agreement = a.me.proposeAgreement({
    ...agreementBody(demand.id, [a.me.identity.id, b.me.identity.id]),
    offers: [offer.id],
  });
  a.me.decide(agreement.id, "approve");
  await a.network.announce();
  b.me.decide(agreement.id, "approve");
  const settlement = b.me.proposeSettlement({
    agreement: agreement.id,
    revenueMinor: 10_000,
    expenses: [],
  });
  b.me.decide(settlement.id, "approve");
  await b.network.announce();
  a.me.decide(settlement.id, "approve");
  await a.network.announce();

  assert.equal(a.me.settlement(settlement.id).status, "final");
  assert.equal(b.me.settlement(settlement.id).status, "final");
  assert.deepEqual([a.errors, b.errors, a.refused, b.refused], [[], [], [], []]);
});

test("state and addresses survive a restart, and missed objects are caught up", async () => {
  const a = await create("a");
  const home = join(root, "restarting");
  const first = await start(await initWorkspace(home));
  first.store.addPeer(a.address);
  const offer = first.me.createOffer({ capabilities: ["Translation"] });
  await first.network.maintain();
  await first.stop();

  const missed = a.me.createDemand(demandBody);
  const second = await start(openWorkspace(home));
  assert.equal(second.me.identity.id, first.me.identity.id);
  assert.equal(second.address.split("/p2p/")[1], first.address.split("/p2p/")[1]);
  assert.deepEqual(second.store.get(offer.id), offer);
  await second.network.maintain();
  assert.deepEqual(second.store.get(missed.id), missed);
});

test("public objects spread through a shared peer, agreements stay with participants", async () => {
  const [a, hub, c] = [await create("a"), await create("hub"), await create("c")];
  a.store.addPeer(hub.address);
  c.store.addPeer(hub.address);
  await a.network.maintain();
  await c.network.maintain();

  const demand = a.me.createDemand(demandBody);
  const agreement = a.me.proposeAgreement(
    agreementBody(demand.id, [a.me.identity.id, hub.me.identity.id]),
  );
  await a.network.announce();
  await eventually(() => c.store.get(demand.id) !== undefined, "demand reaches c");
  assert.equal(agreementView(hub.me.ledger, agreement.id).status, "proposed");
  await hub.network.announce();
  assert.equal(c.store.get(agreement.id), undefined);
});

test("forged and malformed objects from a peer are refused without blocking valid ones", async () => {
  const a = await create("a");
  const workspace = await initWorkspace(join(root, "malicious"));
  const valid = signObject(workspace.identity, "demand", demandBody);
  const forged = { ...valid, id: `sha256:${"0".repeat(64)}` };
  const unsigned = {
    ...signObject(workspace.identity, "demand", { ...demandBody, description: "Unsigned" }),
    signature: "A".repeat(86),
  };
  const malformed = { ...valid, id: `sha256:${"1".repeat(64)}`, body: {} };
  const m = await start(workspace, {
    ingest: () => ({ status: "duplicate" }),
    shareableWith: () => [forged, unsigned, malformed, valid] as never,
  });
  m.store.addPeer(a.address);
  await m.network.maintain();
  await eventually(() => a.refused.length === 3, "all three refused");
  assert.match(a.refused.join("\n"), /id does not match[\s\S]*invalid signature[\s\S]*malformed/);
  assert.deepEqual(a.store.list("demand"), [valid]);
});

test("a hello cannot be replayed from another peer or altered", () => {
  const identity = generateIdentity();
  const hello = createHello(identity, "peer-a");
  assert.equal(verifyHello(hello, "peer-a"), identity.id);
  assert.throws(() => verifyHello(hello, "peer-b"), /authentication/);
  assert.throws(() => verifyHello({ ...hello, peerId: "peer-b" }, "peer-b"), /authentication/);
  const impostor = { ...hello, identity: generateIdentity().id };
  assert.throws(() => verifyHello(impostor, "peer-a"), /authentication/);
});

test("a peer claiming someone else's identity receives nothing, and the node keeps working", async () => {
  const a = await create("a");
  a.me.createDemand(demandBody);
  const intruder = await createLibp2p({
    transports: [tcp()],
    connectionEncrypters: [noise()],
    streamMuxers: [yamux()],
  });
  cleanups.push(() => intruder.stop());
  const stream = await intruder.dialProtocol(multiaddr(a.address), SYNC_PROTOCOL);
  const frames = lpStream(stream);
  const signal = AbortSignal.timeout(5_000);
  await frames.read({ signal });
  const hello = createHello(generateIdentity(), "someone-else");
  await frames.write(new TextEncoder().encode(JSON.stringify(hello)), { signal });
  await assert.rejects(frames.read({ signal }));
  assert.match(a.errors.join(), /authentication/);

  const b = await create("b");
  b.store.addPeer(a.address);
  await b.network.maintain();
  assert.equal(b.store.list("demand").length, 1);
});

test("an unreachable peer is reported and does not stop the node", async () => {
  const [a, b] = [await create("a"), await create("b")];
  await b.stop();
  a.store.addPeer(b.address);
  await a.network.maintain();
  assert.match(a.errors.join(), /cannot reach/);
});

async function relayFor(allow: string[], key: Uint8Array, listen = "/ip4/127.0.0.1/tcp/0") {
  const relay = await startRelay({ key, listen: [listen], allow });
  cleanups.push(relay.stop);
  return { ...relay, address: relay.addresses()[0] as string };
}

const transportId = (address: string) => address.split("/p2p/").at(-1) as string;

test("two people meet through a relay, which can restart and learns nothing", async () => {
  const workspace = await initWorkspace(join(root, `relayed-${Date.now()}`));
  const known = await start(workspace);
  const id = transportId(known.address);
  await known.stop();

  const key = await generateTransportKey();
  const relay = await relayFor([id], key);
  const a = await start(openWorkspace(workspace.home), undefined, relay.address);
  await a.network.maintain();
  const address = a.network.addresses()[0] as string;
  assert.equal(address, `${relay.address}/p2p-circuit/p2p/${id}`);

  const b = await create("b");
  const demand = a.me.createDemand(demandBody);
  b.store.addPeer(address);
  await b.network.maintain();
  assert.deepEqual(b.store.get(demand.id), demand);
  assert.deepEqual(b.network.connectedPeers(), [id], "the relay does not count as a peer");

  await relay.stop();
  await eventually(
    () => a.network.connectedPeers().length + b.network.connectedPeers().length === 0,
    "both notice that the relay is gone",
  );
  await a.network.maintain();
  assert.match(a.errors.join(), /cannot use relay/);
  assert.ok(!a.network.addresses().join().includes("p2p-circuit"), "no address that cannot work");

  await relayFor([id], key, relay.address.split("/p2p/")[0]);
  const missed = b.me.createOffer({ capabilities: ["Translation"] });
  await a.network.maintain();
  await b.network.maintain();
  assert.deepEqual(a.store.get(missed.id), missed);
  assert.deepEqual(b.errors, []);
});

test("a relay forwards only to people it was told to", async () => {
  const relay = await relayFor(
    [transportId((await create("known")).address)],
    await generateTransportKey(),
  );
  const stranger = await start(
    await initWorkspace(join(root, `stranger-${Date.now()}`)),
    undefined,
    relay.address,
  );
  await stranger.network.maintain();
  assert.match(stranger.errors.join(), /cannot use relay/);
  assert.ok(!stranger.network.addresses().join().includes("p2p-circuit"));
});
