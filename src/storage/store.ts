import { DatabaseSync } from "node:sqlite";
import type { ObjectOf, ObjectType, ProtocolObject } from "../protocol/index.ts";

/** Everything the rest of the system needs from persistence. */
export interface Store {
  /** Returns false if the object was already stored. */
  put(object: ProtocolObject): boolean;
  get(id: string): ProtocolObject | undefined;
  list<T extends ObjectType>(type: T): ObjectOf<T>[];
  addPeer(address: string): void;
  removePeer(address: string): boolean;
  peers(): string[];
  /** Changes whenever another process has written to the store. */
  externalVersion(): number;
  close(): void;
}

export class SqliteStore implements Store {
  readonly #db: DatabaseSync;

  constructor(path: string) {
    this.#db = new DatabaseSync(path);
    this.#db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS objects (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        created_at TEXT NOT NULL,
        json TEXT NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS objects_by_type ON objects (type, created_at, id);
      CREATE TABLE IF NOT EXISTS peers (address TEXT PRIMARY KEY) STRICT;
    `);
  }

  put(object: ProtocolObject): boolean {
    const result = this.#db
      .prepare("INSERT OR IGNORE INTO objects (id, type, created_at, json) VALUES (?, ?, ?, ?)")
      .run(object.id, object.type, object.createdAt, JSON.stringify(object));
    return result.changes === 1;
  }

  get(id: string): ProtocolObject | undefined {
    const row = this.#db.prepare("SELECT json FROM objects WHERE id = ?").get(id);
    return row && (JSON.parse(row.json as string) as ProtocolObject);
  }

  list<T extends ObjectType>(type: T): ObjectOf<T>[] {
    return this.#db
      .prepare("SELECT json FROM objects WHERE type = ? ORDER BY created_at, id")
      .all(type)
      .map((row) => JSON.parse(row.json as string) as ObjectOf<T>);
  }

  addPeer(address: string): void {
    this.#db.prepare("INSERT OR IGNORE INTO peers (address) VALUES (?)").run(address);
  }

  removePeer(address: string): boolean {
    return this.#db.prepare("DELETE FROM peers WHERE address = ?").run(address).changes === 1;
  }

  peers(): string[] {
    return this.#db
      .prepare("SELECT address FROM peers ORDER BY address")
      .all()
      .map((row) => row.address as string);
  }

  externalVersion(): number {
    return this.#db.prepare("PRAGMA data_version").get()?.data_version as number;
  }

  close(): void {
    this.#db.close();
  }
}
