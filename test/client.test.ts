import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { safe } from "../src/client/format.ts";

const root = mkdtempSync(join(tmpdir(), "vindao-cli-"));
after(() => rmSync(root, { recursive: true, force: true }));
const CLI = join(import.meta.dirname, "../src/client/cli.ts");
const run = (home: string, ...args: string[]) =>
  spawnSync(process.execPath, [CLI, "--home", join(root, home), ...args], { encoding: "utf8" });

test("init creates private key files and never overwrites an identity", () => {
  assert.equal(run("a", "init", "--name", "Alice").status, 0);
  const key = join(root, "a", "identity.key");
  // Windows has no such modes. There the permissions of the user folder protect the key.
  if (process.platform !== "win32") {
    assert.equal(statSync(key).mode & 0o777, 0o600);
    assert.equal(statSync(join(root, "a")).mode & 0o777, 0o700);
  }
  const before = readFileSync(key, "utf8");
  const again = run("a", "init");
  assert.equal(again.status, 1);
  assert.match(again.stderr, /already exists/);
  assert.equal(readFileSync(key, "utf8"), before);
});

test("an identity can be loaded from an existing key", () => {
  run("original", "init");
  const imported = run("copy", "init", "--import", join(root, "original", "identity.key"));
  assert.equal(imported.status, 0);
  const id = (home: string) => JSON.parse(run(home, "whoami", "--json").stdout).id;
  assert.equal(id("copy"), id("original"));
});

test("mistakes give a short explanation", () => {
  run("b", "init");
  const cases: [string[], RegExp][] = [
    [["demand", "create", "--description", "x"], /--outcome is required/],
    [
      ["demand", "create", "--description", "x", "--outcome", "y", "--budget", "9.99"],
      /not a whole/,
    ],
    [["peer", "add", "/ip4/127.0.0.1/tcp/1"], /must end in \/p2p/],
    [["demand", "close", "abc"], /no demand matches/],
    [["nonsense"], /unknown command/],
  ];
  for (const [args, message] of cases) {
    const result = run("b", ...args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, message);
    assert.equal(result.stderr.trim().split("\n").length, 1);
  }
  assert.match(run("missing", "whoami").stderr, /Run "init" first/);
});

test("text from peers cannot control the terminal", () => {
  assert.equal(safe("a\u001b[2Jb\u202ec\nd"), "a\uFFFD[2Jb\uFFFDc d");
});
