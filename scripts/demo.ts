/**
 * The Phase 1 demonstration: two separate node processes with their own identities and storage take a
 * demand all the way to an agreed settlement. All data is synthetic and no money moves.
 */
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CLI = join(import.meta.dirname, "../src/client/cli.ts");
const root = mkdtempSync(join(tmpdir(), "handslag-demo-"));
const running = new Set<ChildProcess>();

type Name = "alice" | "bob";
const home = (name: Name) => join(root, name);
const step = (title: string) => console.log(`\n== ${title}`);

/** Runs a command as one participant and shows it the way a person would type it. */
function handslag(name: Name, ...args: string[]) {
  console.log(`${name}$ handslag ${args.map((a) => (/[\s=:]/.test(a) ? `"${a}"` : a)).join(" ")}`);
  const run = (extra: string[]) =>
    execFileSync(process.execPath, [CLI, "--home", home(name), ...extra, ...args], {
      encoding: "utf8",
    });
  return JSON.parse(run(["--json"]));
}

function show(name: Name, ...args: string[]): void {
  console.log(`${name}$ handslag ${args.join(" ")}`);
  console.log(
    execFileSync(process.execPath, [CLI, "--home", home(name), ...args], { encoding: "utf8" }),
  );
}

async function startNode(name: Name): Promise<{ address: string; stop: () => Promise<void> }> {
  const child = spawn(process.execPath, [CLI, "--home", home(name), "--json", "node"], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  running.add(child);
  const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
  const address = await new Promise<string>((resolve, reject) => {
    child.once("exit", () => reject(new Error(`${name}'s node stopped unexpectedly`)));
    let buffered = "";
    child.stdout.on("data", (chunk) => {
      buffered += chunk;
      const line = buffered.split("\n").find((l) => l.includes('"listening"'));
      if (line) resolve(JSON.parse(line).addresses[0]);
    });
  });
  console.log(`${name}'s node (pid ${child.pid}) listens on ${address}`);
  return {
    address,
    stop: async () => {
      child.kill("SIGTERM");
      await exited;
      running.delete(child);
    },
  };
}

/** Polls one participant's local state until a peer's objects have arrived. */
async function eventually(name: Name, args: string[], ready: (data: never) => boolean) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const output = execFileSync(process.execPath, [CLI, "--home", home(name), "--json", ...args], {
      encoding: "utf8",
    });
    if (ready(JSON.parse(output) as never)) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`${name} did not reach the expected state: ${args.join(" ")}`);
}

const has = (id: string) => (items: { id: string }[]) => items.some((item) => item.id === id);
const status = (expected: string) => (view: { status: string }) => view.status === expected;

async function demo(): Promise<void> {
  step("Two identities with separate storage");
  handslag("alice", "init", "--name", "Alice");
  handslag("bob", "init", "--name", "Bob");
  const alice = await startNode("alice");
  let bob = await startNode("bob");
  handslag("bob", "peer", "add", alice.address);

  step("Alice publishes a demand, Bob receives it directly");
  const demand = handslag(
    "alice",
    ...["demand", "create", "--description", "Translate a 10-page guide into German"],
    ...["--outcome", "A reviewed German text", "--budget", "50000", "--currency", "EUR"],
  );
  await eventually("bob", ["demand", "list"], has(demand.id));
  show("bob", "demand", "list");

  step("Bob publishes an offer, Alice receives it");
  const offer = handslag("bob", "offer", "create", "--capability", "German translation");
  await eventually("alice", ["offer", "list"], has(offer.id));
  show("alice", "offer", "list");

  step("Alice proposes an agreement and both approve it");
  const agreement = handslag(
    "alice",
    ...["agreement", "propose", "--demand", demand.id, "--offer", offer.id],
    ...["--scope", "Translate and review the guide", "--outcome", "A reviewed German text"],
    ...["--amount", "50000", "--currency", "EUR", "--share", "me=20", "--share", "Bob=80"],
  );
  await eventually("bob", ["agreement", "list"], (views: { agreement: { id: string } }[]) =>
    views.some((view) => view.agreement.id === agreement.id),
  );
  handslag("alice", "agreement", "approve", agreement.id);
  handslag("bob", "agreement", "approve", agreement.id);
  await eventually("alice", ["agreement", "show", agreement.id], status("active"));
  await eventually("bob", ["agreement", "show", agreement.id], status("active"));

  step("Bob documents a contribution and proposes a settlement using the agreed split");
  handslag(
    "bob",
    ...["contribution", "add", "--agreement", agreement.id, "--description", "Translated 10 pages"],
  );
  const settlement = handslag(
    "bob",
    ...["settlement", "propose", "--agreement", agreement.id, "--revenue", "50000"],
    ...["--expense", "me:2000:Proofreading software"],
  );
  await eventually("alice", ["settlement", "list"], (views: { settlement: { id: string } }[]) =>
    views.some((view) => view.settlement.id === settlement.id),
  );
  handslag("alice", "settlement", "approve", settlement.id);
  handslag("bob", "settlement", "approve", settlement.id);
  await eventually("alice", ["settlement", "show", settlement.id], status("final"));
  await eventually("bob", ["settlement", "show", settlement.id], status("final"));

  step("Bob's node restarts with its state intact and catches up on what it missed");
  await bob.stop();
  const missed = handslag(
    "alice",
    ...["demand", "create", "--description", "Design a poster", "--outcome", "A printable file"],
  );
  bob = await startNode("bob");
  await eventually("bob", ["demand", "list"], has(missed.id));
  show("bob", "agreement", "show", agreement.id);
  show("bob", "settlement", "show", settlement.id);

  await Promise.all([alice.stop(), bob.stop()]);
  step("Demonstration complete. The settlement is an agreed record: no payment was made.");
}

try {
  await demo();
} finally {
  for (const child of running) child.kill("SIGKILL");
  rmSync(root, { recursive: true, force: true });
}
