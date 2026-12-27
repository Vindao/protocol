import { type Identity, signObject, verifyObject } from "../identity/index.ts";
import {
  type Body,
  InvalidObjectError,
  type ObjectOf,
  type ObjectType,
  type ProtocolObject,
} from "../protocol/index.ts";
import type { Store } from "../storage/store.ts";

export type IngestResult =
  | { status: "accepted" | "duplicate"; object: ProtocolObject }
  /** Valid so far, but refers to an object we do not hold yet. It can be offered again later. */
  | { status: "deferred"; reason: string }
  | { status: "rejected"; reason: string };

class MissingReferenceError extends Error {}

/** Referenced objects always come before the objects that refer to them. */
const DEPENDENCY_ORDER = [
  "identity",
  "demand",
  "offer",
  "closure",
  "agreement",
  "contribution",
  "settlement",
  "decision",
] as const satisfies ObjectType[];

/**
 * The single gate into local state. Local and remote objects pass the same checks, which depend only
 * on immutable objects, so nodes holding the same objects reach the same conclusions.
 */
export class Ledger {
  readonly store: Store;
  readonly self: string;

  constructor(store: Store, self: string) {
    this.store = store;
    this.self = self;
  }

  ingest(raw: unknown): IngestResult {
    try {
      const object = verifyObject(raw);
      if (this.store.get(object.id)) return { status: "duplicate", object };
      this.#checkContext(object);
      return { status: this.store.put(object) ? "accepted" : "duplicate", object };
    } catch (error) {
      if (error instanceof MissingReferenceError) {
        return { status: "deferred", reason: error.message };
      }
      if (error instanceof InvalidObjectError) return { status: "rejected", reason: error.message };
      throw error;
    }
  }

  /** Signs and stores an object authored on this node. */
  publish<T extends ObjectType>(identity: Identity, type: T, body: Body<T>): ObjectOf<T> {
    const result = this.ingest(signObject(identity, type, body));
    if ("reason" in result) throw new Error(result.reason);
    return result.object as ObjectOf<T>;
  }

  /**
   * Objects a peer may see, in dependency order. Agreements and everything below them are only
   * shared with their participants.
   */
  shareableWith(peerIdentity: string): ProtocolObject[] {
    return DEPENDENCY_ORDER.flatMap((type) => this.store.list(type) as ProtocolObject[]).filter(
      (object) => {
        const agreement = this.#agreementOf(object);
        return !agreement || agreement.body.participants.includes(peerIdentity);
      },
    );
  }

  /** Typed lookup that fails when the object is absent or of another type. */
  require<T extends ObjectType>(id: string, ...types: T[]): ObjectOf<T> {
    const object = this.store.get(id);
    if (!object) throw new MissingReferenceError(`unknown object ${id}`);
    if (!(types as ObjectType[]).includes(object.type)) {
      throw new InvalidObjectError(`${id} is not a ${types.join(" or ")}`);
    }
    return object as ObjectOf<T>;
  }

  #agreementOf(object: ProtocolObject): ObjectOf<"agreement"> | undefined {
    switch (object.type) {
      case "agreement":
        return object;
      case "contribution":
      case "settlement":
        return this.require(object.body.agreement, "agreement");
      case "decision":
        return this.#agreementOf(this.require(object.body.subject, "agreement", "settlement"));
      default:
        return undefined;
    }
  }

  #checkContext(object: ProtocolObject): void {
    if (object.type === "closure") {
      const subject = this.require(object.body.subject, "demand", "offer");
      if (subject.author !== object.author) {
        throw new InvalidObjectError("only its author can close a demand or offer");
      }
    }
    const agreement = this.#agreementOf(object);
    if (!agreement) return;

    const { participants, compensation } = agreement.body;
    if (!participants.includes(this.self)) {
      throw new InvalidObjectError("this node is not a participant in the agreement");
    }
    if (!participants.includes(object.author)) {
      throw new InvalidObjectError("author is not a participant in the agreement");
    }
    if (object.type === "agreement") {
      for (const id of object.body.demands) this.require(id, "demand");
      for (const id of object.body.offers) this.require(id, "offer");
    }
    if (object.type === "settlement") {
      const { currency, distribution, expenses } = object.body;
      if (currency !== compensation.currency) {
        throw new InvalidObjectError("settlement currency differs from the agreement");
      }
      const recipients = new Set(distribution.map((share) => share.participant));
      if (recipients.size !== participants.length || participants.some((p) => !recipients.has(p))) {
        throw new InvalidObjectError("distribution must list exactly the agreement participants");
      }
      if (expenses.some((expense) => !participants.includes(expense.paidBy))) {
        throw new InvalidObjectError("expenses must be paid by agreement participants");
      }
    }
  }
}
