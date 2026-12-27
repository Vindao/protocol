import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { Ledger } from "../coordination/index.ts";
import { generateIdentity, type Identity, importIdentity } from "../identity/index.ts";
import { SqliteStore, type Store } from "../storage/store.ts";

/** One participant's private directory: two keys and a database. */
export interface Workspace {
  home: string;
  identity: Identity;
  transportKey: Uint8Array;
  store: Store;
  ledger: Ledger;
}

export const resolveHome = (home?: string): string =>
  resolve(home ?? process.env.HANDSLAG_HOME ?? join(homedir(), ".handslag"));

const identityFile = (home: string) => join(home, "identity.key");
const transportFile = (home: string) => join(home, "transport.key");

export const hasIdentity = (home: string): boolean => existsSync(identityFile(home));

/** Creates a workspace. Never overwrites an existing identity. */
export async function initWorkspace(home: string, importPem?: string): Promise<Workspace> {
  if (hasIdentity(home)) throw new Error(`an identity already exists in ${home}`);
  const identity = importPem === undefined ? generateIdentity() : importIdentity(importPem);
  mkdirSync(home, { recursive: true, mode: 0o700 });
  chmodSync(home, 0o700);
  const secret = { mode: 0o600, flag: "wx" } as const;
  if (!existsSync(transportFile(home))) {
    const { generateTransportKey } = await import("../network/index.ts");
    writeFileSync(transportFile(home), await generateTransportKey(), secret);
  }
  writeFileSync(identityFile(home), identity.exportPrivateKey(), secret);
  return openWorkspace(home);
}

export function openWorkspace(home: string): Workspace {
  if (!hasIdentity(home)) {
    throw new Error(`no identity in ${home}. Run "init" first.`);
  }
  const identity = importIdentity(readFileSync(identityFile(home), "utf8"));
  const store = new SqliteStore(join(home, "handslag.sqlite"));
  return {
    home,
    identity,
    transportKey: readFileSync(transportFile(home)),
    store,
    ledger: new Ledger(store, identity.id),
  };
}
