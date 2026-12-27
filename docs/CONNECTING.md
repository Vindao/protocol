# Connecting from different places

Two computers in different homes usually cannot reach each other directly. A small relay forwards the
connection. It cannot read or change what you send, see
[decision 15](decisions/0015-relay.md). One person in the group uses the relay. Everyone else only needs that
person's address.

## Joining someone

On Windows, [this German guide](ERSTE_SCHRITTE.md) needs no terminal.

1. Install [Node.js](https://nodejs.org) 24 or newer.
2. Get the Vindao folder from the person who invited you and open a terminal in it.
3. Run `npm ci` once, then `npm start`. Open the link it prints.
4. Create your identity and make the backup it asks for.
5. Open **People**, paste the address you were given under **Add someone**, and wait for **Connected**.
6. Compare your identities over the phone.

Both of you must have Vindao running at the same time to exchange anything. Next time, only `npm start` is
needed.

## Being reachable

Start with the relay's address:

```sh
npm start -- --relay /dns4/<host>/tcp/<port>/p2p/<relay id>
```

Setting `VINDAO_RELAY` to that address has the same effect. **People** then shows an address that contains
`p2p-circuit`. It stays the same after a restart. Give it only to people you want to connect with, because anyone
who has it can.

## Running a relay

A relay needs a public TCP port and one folder that survives restarts. It needs no identity and stores only its own
key.

```sh
npm run vindao -- relay --home /data --listen /ip4/0.0.0.0/tcp/4001 --allow <address or peer id>
```

`--allow` names who may be reached through it, and can be repeated. Your peer id is the last part of your address on
the **People** page. `VINDAO_RELAY_ALLOW` takes the same values, separated by commas.

On Railway, as one example:

1. Use the command above as the start command. The default, `npm start`, would run the interface instead.
2. Attach a volume at `/data`. Without it, the relay's address changes on every deployment.
3. Set `VINDAO_RELAY_ALLOW` instead of `--allow`.
4. Add a TCP proxy to port 4001. An HTTP domain does not work.
5. The relay's address is `/dns4/<proxy host>/tcp/<proxy port>/p2p/<relay id>`. The log shows the id.
