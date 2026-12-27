# 8. A local web interface rendered by the node

Accepted, 2026-12-27

**Context.** People who do not use a terminal need to go from a new identity to an agreed settlement and
understand what they sign. Any website can send requests to localhost, and other programs may run servers
there too.

**Decision.** `handslag web` runs the node and an HTTP server in one process. The server renders HTML with
plain forms, one stylesheet and one small script for live updates. There are no new dependencies.

- It listens on `127.0.0.1` only and checks `Host` on every request and `Origin` on every form.
- A random token in the printed link is exchanged for an `HttpOnly`, `SameSite=Strict` cookie. Forms carry a
  second token. All of them end with the process.
- Browsers share cookies between ports, so each session lives under its own random path. That keeps two
  identities apart and does not hand the cookie to other local servers.
- An existing key is loaded by its file path, so it never passes through the browser.
- Everything written in a form is reviewed before it is signed. Approving needs a separate confirmation, and
  a second one if a settlement's split differs from the agreement.

**Alternatives.** A single-page application would need a framework or much more own code, a build step and a
JSON API that repeats the protocol's concepts. A desktop shell would add a large dependency. A file picker
for keys is friendlier, but sends the key through the browser.

**Consequences.** Rules exist only in `Participant`, the ledger and the views. Each click loads a page, which
is fast enough locally. The link must be opened again after every restart. By default the node is reachable
only from the same computer. Making it easy to reach others waits for the "Safer peers" roadmap item.
