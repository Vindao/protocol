import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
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
    const files = readdirSync(join(src, module), { recursive: true, encoding: "utf8" });
    for (const file of files.filter((name) => name.endsWith(".ts"))) {
      const path = join(src, module, file);
      const source = readFileSync(path, "utf8");
      for (const [, target = ""] of source.matchAll(/(?:from |import\()"(\.[^"]+)"/g)) {
        const [imported = ""] = relative(src, join(dirname(path), target)).split(sep);
        assert.ok(
          imported === module || dependencies.includes(imported),
          `${module}/${file} must not import ${imported}`,
        );
      }
    }
  }
});
