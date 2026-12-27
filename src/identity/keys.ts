import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
  sign,
  verify,
} from "node:crypto";
import { base58btc } from "multiformats/bases/base58";

/** Multicodec prefix for an Ed25519 public key, as required by did:key. */
const ED25519_PREFIX = Uint8Array.of(0xed, 0x01);

export interface Identity {
  /** did:key identifier derived from the public key. */
  readonly id: string;
  /** Raw public key, base64url. */
  readonly publicKey: string;
  sign(bytes: Uint8Array): string;
  /** PKCS#8 PEM. Only for writing to the owner's own key file. */
  exportPrivateKey(): string;
}

export function generateIdentity(): Identity {
  return fromPrivateKey(generateKeyPairSync("ed25519").privateKey);
}

export function importIdentity(pem: string): Identity {
  return fromPrivateKey(createPrivateKey(pem));
}

function fromPrivateKey(privateKey: KeyObject): Identity {
  if (privateKey.asymmetricKeyType !== "ed25519") throw new Error("identity key must be Ed25519");
  const publicKey = createPublicKey(privateKey).export({ format: "jwk" }).x as string;
  return {
    id: publicKeyToId(publicKey),
    publicKey,
    sign: (bytes) => sign(null, bytes, privateKey).toString("base64url"),
    exportPrivateKey: () => privateKey.export({ format: "pem", type: "pkcs8" }) as string,
  };
}

export function publicKeyToId(publicKey: string): string {
  const raw = Buffer.from(publicKey, "base64url");
  return `did:key:${base58btc.encode(Buffer.concat([ED25519_PREFIX, raw]))}`;
}

export function verifySignature(id: string, bytes: Uint8Array, signature: string): boolean {
  try {
    const decoded = Buffer.from(base58btc.decode(id.slice("did:key:".length)));
    if (decoded.length !== 34 || !decoded.subarray(0, 2).equals(ED25519_PREFIX)) return false;
    const x = decoded.subarray(2).toString("base64url");
    const key = createPublicKey({ format: "jwk", key: { kty: "OKP", crv: "Ed25519", x } });
    return verify(null, bytes, key, Buffer.from(signature, "base64url"));
  } catch {
    return false;
  }
}
