import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const src = join(import.meta.dirname, "../src");

/** The only modules each module may import. Keep in step with docs/ARCHITECTURE.md. */
const allowed: Record<string, string[]> = {
  protocol: [],
  identity: ["protocol"],
  storage: ["protocol"],
  network: ["protocol", "identity"],
  coordination: ["protocol", "identity", "storage"],
  settlement: ["protocol", "coordination"],
  client: ["protocol", "identity", "storage", "network", "coordination", "settlement"],
};

test("modules only depend on the modules they are allowed to", () => {
  assert.deepEqual(readdirSync(src).sort(), Object.keys(allowed).sort());
  for (const [module, dependencies] of Object.entries(allowed)) {
    for (const file of readdirSync(join(src, module))) {
      const source = readFileSync(join(src, module, file), "utf8");
      for (const [, imported = ""] of source.matchAll(/(?:from |import\()"\.\.\/([^/"]+)\//g)) {
        assert.ok(dependencies.includes(imported), `${module}/${file} must not import ${imported}`);
      }
    }
  }
});
