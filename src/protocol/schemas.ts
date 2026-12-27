import { z } from "zod";

export const PROTOCOL_VERSION = "handslag/0.1";
/** Largest accepted object, measured as canonical UTF-8 bytes. */
export const MAX_OBJECT_BYTES = 64 * 1024;

const text = (max: number) => z.string().trim().min(1).max(max);
const timestamp = z.iso.datetime({ precision: 3 });
const amountMinor = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const currency = z.string().regex(/^[A-Z]{3}$/);

export const identityIdSchema = z.string().regex(/^did:key:z6Mk[1-9A-HJ-NP-Za-km-z]{44}$/);
export const objectIdSchema = z.string().regex(/^sha256:[0-9a-f]{64}$/);
const signatureSchema = z.string().regex(/^[A-Za-z0-9_-]{86}$/);

/** Integer minor currency units (for example cents), never floating point. */
const moneySchema = z.strictObject({ amountMinor, currency });

const identityBody = z.strictObject({
  /** Raw 32-byte Ed25519 public key, base64url. Must match the author's did:key. */
  publicKey: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  displayName: text(80).optional(),
});

const demandBody = z.strictObject({
  description: text(4000),
  desiredOutcome: text(4000),
  budget: moneySchema.optional(),
  deadline: timestamp.optional(),
});

const offerBody = z.strictObject({
  /** Capabilities, resources or services being offered. */
  capabilities: z.array(text(200)).min(1).max(50),
  description: text(4000).optional(),
  availability: text(500).optional(),
  compensation: moneySchema.extend({ per: text(80).optional() }).optional(),
});

const agreementBody = z.strictObject({
  demands: z.array(objectIdSchema).max(20),
  offers: z.array(objectIdSchema).max(20),
  participants: z.array(identityIdSchema).min(2).max(50),
  scope: text(8000),
  expectedOutcomes: text(8000),
  compensation: moneySchema,
  distribution: z.strictObject({
    /** Names a replaceable distribution mechanism, for example "fixed-shares/1". */
    mechanism: z.string().regex(/^[a-z0-9-]+\/[0-9]+$/),
    /** Interpreted only by the named mechanism. */
    params: z.record(z.string(), z.json()),
  }),
  /** What participants agree to do if no alternative distribution is approved by everyone. */
  fallback: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("original-agreement") }),
    z.strictObject({ type: z.literal("dispute-process"), description: text(4000) }),
  ]),
});

const contributionBody = z.strictObject({
  agreement: objectIdSchema,
  description: text(4000),
  evidence: z.array(text(500)).max(20).optional(),
});

const settlementBody = z.strictObject({
  agreement: objectIdSchema,
  currency,
  revenueMinor: amountMinor,
  /** Reimbursed to `paidBy` before the remainder is distributed. */
  expenses: z
    .array(z.strictObject({ description: text(500), amountMinor, paidBy: identityIdSchema }))
    .max(200),
  /** One entry per agreement participant. Sums to revenue minus expenses. */
  distribution: z
    .array(z.strictObject({ participant: identityIdSchema, amountMinor }))
    .min(2)
    .max(50),
  rationale: text(4000).optional(),
  /** Free-text references to payments executed elsewhere. Never proof of payment. */
  paymentReferences: z.array(text(500)).max(50).optional(),
});

const decisionBody = z.strictObject({
  /** The agreement or settlement being decided on. */
  subject: objectIdSchema,
  verdict: z.enum(["approve", "reject"]),
  reason: text(2000).optional(),
});

const closureBody = z.strictObject({
  /** The author's own demand or offer. */
  subject: objectIdSchema,
  reason: z.enum(["fulfilled", "withdrawn"]),
});

const envelope = <T extends string, B extends z.ZodType>(type: T, body: B) =>
  z.strictObject({
    protocol: z.literal(PROTOCOL_VERSION),
    type: z.literal(type),
    id: objectIdSchema,
    author: identityIdSchema,
    createdAt: timestamp,
    body,
    signature: signatureSchema,
  });

/** One schema per object type. The first five are the fundamental primitives. */
export const objectSchemas = {
  identity: envelope("identity", identityBody),
  demand: envelope("demand", demandBody),
  offer: envelope("offer", offerBody),
  agreement: envelope("agreement", agreementBody),
  settlement: envelope("settlement", settlementBody),
  contribution: envelope("contribution", contributionBody),
  decision: envelope("decision", decisionBody),
  closure: envelope("closure", closureBody),
};

export const protocolObjectSchema = z.discriminatedUnion("type", [
  objectSchemas.identity,
  objectSchemas.demand,
  objectSchemas.offer,
  objectSchemas.agreement,
  objectSchemas.settlement,
  objectSchemas.contribution,
  objectSchemas.decision,
  objectSchemas.closure,
]);

export type ProtocolObject = z.infer<typeof protocolObjectSchema>;
export type ObjectType = ProtocolObject["type"];
export type ObjectOf<T extends ObjectType> = Extract<ProtocolObject, { type: T }>;
export type Body<T extends ObjectType> = ObjectOf<T>["body"];
export type Money = z.infer<typeof moneySchema>;
export type DistributionTerms = Body<"agreement">["distribution"];
export type Share = Body<"settlement">["distribution"][number];
