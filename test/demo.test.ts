import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";

test("the documented two-process demonstration works", { timeout: 120_000 }, () => {
  const output = execFileSync(process.execPath, [join(import.meta.dirname, "../scripts/demo.ts")], {
    encoding: "utf8",
  });
  assert.match(output, /Demonstration complete/);
});
