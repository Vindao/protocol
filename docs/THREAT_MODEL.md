# Threat model

Vindao is a prototype for people who know each other. It has not been audited. A small first group may use it for
real work under the conditions in [decision 14](decisions/0014-first-group.md).

## What is protected

| Threat                                       | Protection                                                                               |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Forged or altered objects                    | Ed25519 signatures and content ids, checked before storage                               |
| Reading or changing traffic between peers    | Noise encryption with authenticated peer ids                                             |
| Obtaining agreements by claiming an identity | Each connection proves control of the identity key                                       |
| Outsiders voting on an agreement             | Only participants' objects are accepted                                                  |
| Replayed or duplicated messages              | Content ids make them harmless                                                           |
| Malformed or oversized input                 | Strict schemas, 64 KiB objects, 4 MiB frames, 30 s time limit                            |
| Terminal control codes in peer text          | Replaced before printing                                                                 |
| Script or markup in peer text                | Escaped by default, and a content security policy without inline code or foreign sources |
| Websites sending requests to the interface   | Exact `Origin`, `SameSite=Strict` cookie and a token in every form                       |
| DNS rebinding                                | Exact `Host`, which must be `127.0.0.1` and the port                                     |
| Clickjacking                                 | Framing is forbidden                                                                     |
| Other machines opening the interface         | It listens on `127.0.0.1` only, and this cannot be changed                               |
| The identity key leaking through the browser | It is never sent there. An existing key is loaded by its path                            |
| Other local users reading keys               | Owner-only directory and key files                                                       |

## What is not protected

**Identity and keys**

- Keys are stored unencrypted. Malware or a copied backup means full impersonation.
- Whoever has the interface's link can act as you until Vindao stops. It is printed in the terminal,
  stored next to the key while Vindao runs, and may remain in browser history. Other programs running under your account can already read your keys.
- Browser extensions with access to the page can read and change everything in the interface.
- The interface has no timeout and no lock. Anyone at your unlocked computer can use an open session.
- There is no recovery, rotation or revocation.
- On Windows, only the permissions of your user folder protect the key and database.
- There is no delegation. An AI agent or program that holds your key has your full authority.
- Nothing shows whether an identity belongs to a person or an AI agent.
- Anyone can create any number of identities and choose any display name. Verify a `did:key` through
  another channel before relying on it.

**Privacy**

- Demands and offers are public to every peer and are passed on. Closing one does not delete it, and
  deletion cannot be enforced. This has consequences for data protection law that need advice before real
  personal data is used.
- Text in demands and offers is published as written. Do not include a home address or precise location.
- One identity key signs everything, so a person's activity can be linked.
- Peers see your IP address, peer id and identity. Any peer that can reach your node can connect to it.
- Participants can disclose an agreement to anyone, with signatures that prove its authenticity.
- An agreement's id is visible only to participants, but network observers can see traffic timing and size.

**Truth and fairness**

- Signatures prove who said something, not that it is true. Contributions, revenue, expenses and payment
  references are claims. A final settlement is not proof of payment.
- `createdAt` can be set to any time by its author.
- Approval is unanimous, so one person can block a settlement by refusing or disappearing. The fallback is
  a social commitment that software cannot enforce.
- Approval is binding immediately, even while others have not decided. There is no way to withdraw it.
- This software makes no claim about the legal effect of an agreement.

**Availability**

- There are no rate limits, storage quotas or blocklists. A hostile peer can fill the disk.
- A peer can withhold objects, and you cannot detect it.

## Networking limits

- **Discovery:** none. Peers exchange addresses manually.
- **NAT traversal:** none. Peers need a direct route, such as the same machine or network, a VPN or a forwarded
  port, or a [relay](CONNECTING.md). The default address accepts only local connections.
- **Relays:** a relay cannot read or alter traffic. Its operator sees IP addresses, peer ids, times and amounts of
  traffic, and can refuse service. Anyone who has a relayed address can connect to that node from the internet.
- **Offline peers:** two peers must be online together. Shared peers pass on public objects, but agreements
  move only between participants.
- **Listening publicly** exposes the node to all the availability risks above. Do not do it yet.

## Before inviting people outside a small known group

Encrypted keys with rotation and recovery, rate limits and quotas, peer allow and block lists, a data
protection review, a private channel for security reports, and an independent security review.
