# Vindao

An open, peer-to-peer protocol that connects what people need with what others can do or provide. Participants
publish demands and offers, form agreements, and record how they share the value they create. There is
no central server, account registry, token or mandatory fee.

**Status: prototype.** It works between directly connected peers. It is meant for small groups who know each
other, see [decision 14](docs/decisions/0014-first-group.md), and not for strangers or sensitive data. Read the [threat model](docs/THREAT_MODEL.md) first.

## Install

Requires Node.js 24 or newer.

```sh
npm ci
```

## See it work

```sh
npm run demo
```

This starts two separate node processes, each with its own identity and database. They exchange a
demand and an offer, approve an agreement and a settlement, and then one of them restarts. All data is
synthetic, no payment is made, and the temporary files are removed afterwards.

## Use it in your browser

```sh
npm start
```

This runs your node and prints a link. Open the link and follow the steps: create an identity, back up your
key, and connect with someone. The interface covers everything up to an agreed settlement. Keep the terminal
window open while you use it, and do not share the link: it lets anyone on your computer act as you.

To try both sides on one computer, start one interface per person in two terminals and open each link in
its own window:

```sh
npm start -- --home .vindao/alice
npm start -- --home .vindao/bob
```

On one side, copy the address from **People**. On the other, paste it under **Add someone**. By default the
address works only on the same computer and changes on every restart. To connect from different places, follow
[this guide](docs/CONNECTING.md). On the same network, `npm start -- --listen /ip4/0.0.0.0/tcp/4001` is enough. Read the [networking limits](docs/THREAT_MODEL.md#networking-limits)
first.

## Use it from the command line

The interface and the commands can be used side by side. Use three terminals in this directory. Define these helpers in each one:

```sh
alice() { node src/client/cli.ts --home .vindao/alice "$@"; }
bob()   { node src/client/cli.ts --home .vindao/bob "$@"; }
```

1. In terminal 1, create Alice and start her node. It prints an address.

   ```sh
   alice init --name Alice
   alice node
   ```

2. In terminal 2, create Bob, add Alice's address and start his node.

   ```sh
   bob init --name Bob
   bob peer add <Alice's address>
   bob node
   ```

3. In terminal 3, act as both people. Changes reach the other node within about a second.

   ```sh
   alice demand create --description "Translate a guide" --outcome "A German text" \
     --budget 50000 --currency EUR
   bob demand list
   bob offer create --capability "German translation"
   alice offer list
   ```

4. Agree on the work. Amounts are in minor units, so `50000 EUR` is 500 euros. Shares are weights.

   ```sh
   alice agreement propose --demand <demand id> --offer <offer id> \
     --scope "Translate the guide" --outcome "A German text" \
     --amount 50000 --currency EUR --share me=20 --share Bob=80
   alice agreement approve <agreement id>
   bob agreement show <agreement id>
   bob agreement approve <agreement id>
   ```

5. Record the result. Without `--share`, a settlement uses the split agreed in step 4.

   ```sh
   bob contribution add --agreement <agreement id> --description "Translated 10 pages"
   bob settlement propose --agreement <agreement id> --revenue 50000 \
     --expense "me:2000:Proofreading software"
   bob settlement approve <settlement id>
   alice settlement show <settlement id>
   alice settlement approve <settlement id>
   ```

Stop a node with Ctrl+C and start it again: its state is still there. Alice's port changes on restart
unless you fix it, for example with `alice node --listen /ip4/127.0.0.1/tcp/4001`.

Run `alice --help` for every command. Add `--json` for machine-readable output.

## Your keys

`identity.key` in your home directory **is** your identity. Back it up. It is stored unencrypted with
owner-only permissions, it cannot be recovered or revoked, and anyone who copies it can act as you.

## Documentation

- [Vision](docs/VISION.md): purpose, principles and untested assumptions
- [Erste Schritte](docs/ERSTE_SCHRITTE.md): a guide in German for Windows, without a terminal
- [Connecting from different places](docs/CONNECTING.md): joining someone, and running a relay
- [Protocol](docs/PROTOCOL.md): objects, signatures and synchronisation
- [Architecture](docs/ARCHITECTURE.md) and [decisions](docs/decisions/)
- [Threat model](docs/THREAT_MODEL.md): what is and is not protected
- [Roadmap](docs/ROADMAP.md) and [missions](docs/missions/): projects that could be coordinated through Vindao
- [Contributing](CONTRIBUTING.md) and [instructions for AI agents](AGENTS.md)

## License

[MIT](LICENSE), see [decision 7](docs/decisions/0007-license.md).
