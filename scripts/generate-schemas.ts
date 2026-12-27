/** Writes the JSON Schemas that independent implementations can validate against. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { objectSchemas, PROTOCOL_VERSION } from "../src/protocol/index.ts";

export function renderSchemas(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(objectSchemas).map(([type, schema]) => [
      `${type}.schema.json`,
      `${JSON.stringify({ title: `${PROTOCOL_VERSION} ${type}`, ...z.toJSONSchema(schema) }, null, 2)}\n`,
    ]),
  );
}

export const schemaDirectory = join(import.meta.dirname, "../schemas");

if (import.meta.main) {
  mkdirSync(schemaDirectory, { recursive: true });
  for (const [file, content] of Object.entries(renderSchemas())) {
    writeFileSync(join(schemaDirectory, file), content);
  }
}
