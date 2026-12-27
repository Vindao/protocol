#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { agreementView } from "../coordination/index.ts";
import { DEFAULT_LISTEN_ADDRESS, parsePeerAddress } from "../network/address.ts";
import type { Body, ObjectType, ProtocolObject } from "../protocol/index.ts";
import { fixedShares } from "../settlement/index.ts";
import * as format from "./format.ts";
import { Participant } from "./participant.ts";
import { initWorkspace, openWorkspace, resolveHome, type Workspace } from "./workspace.ts";

const HELP = `vindao: decentralised economic coordination (prototype, moves no money)

Usage: vindao <command> [options]

Start here
  web [--port <n>] [--listen <multiaddr>]... [--relay <multiaddr>] [--open]
                                          Run your node with an interface in your browser.
                                          --open opens it, or the one already running

Setup
  init [--name <display name>] [--import <key.pem>]
  whoami
  node [--listen <multiaddr>]... [--relay <multiaddr>]
                                          Run your node. Default ${DEFAULT_LISTEN_ADDRESS}
                                          --relay (or $VINDAO_RELAY) lets others reach it
                                          from other networks
  peer add|remove <multiaddr>             Address as printed by the other node
  peer list
  relay --allow <address or peer id>... [--listen <multiaddr>]...
                                          Forward connections to these people. Needs no identity

Discover
  demand create --description <text> --outcome <text>
                [--budget <minor units> --currency <EUR>] [--deadline <ISO date>]
  offer create  --capability <text>... [--description <text>] [--availability <text>]
                [--rate <minor units> --currency <EUR> [--per <unit>]]
  demand|offer list
  demand|offer close <id> [--reason fulfilled|withdrawn]

Collaborate
  agreement propose --demand <id>... --offer <id>... --scope <text> --outcome <text>
                    --amount <minor units> --currency <EUR> --share <who>=<weight>...
                    [--dispute-process <text>]
  agreement list | show <id> | approve <id> | reject <id> [--reason <text>]
  contribution add --agreement <id> --description <text> [--evidence <text>]...
  settlement propose --agreement <id> --revenue <minor units>
                     [--expense <who>:<minor units>:<description>]...
                     [--share <who>=<minor units>]... [--rationale <text>]
                     [--payment-reference <text>]...
  settlement list | show <id> | approve <id> | reject <id> [--reason <text>]

<who> is "me", a did:key, or the unique display name of someone you have synced with.
<id> may be shortened to any unique prefix. Amounts are integers in minor units (cents).

Global options
  --home <directory>   Defaults to $VINDAO_HOME or ~/.vindao
  --json               Machine-readable output
`;

const text = { type: "string" } as const;
const many = { type: "string", multiple: true } as const;
const options = {
  home: text,
  json: { type: "boolean" },
  help: { type: "boolean", short: "h" },
  name: text,
  import: text,
  listen: many,
  relay: text,
  allow: many,
  port: text,
  open: { type: "boolean" },
  description: text,
  outcome: text,
  budget: text,
  currency: text,
  deadline: text,
  capability: many,
  availability: text,
  rate: text,
  per: text,
  reason: text,
  demand: many,
  offer: many,
  scope: text,
  amount: text,
  share: many,
  "dispute-process": text,
  agreement: text,
  evidence: many,
  revenue: text,
  expense: many,
  rationale: text,
  "payment-reference": many,
} as const;

const parse = (args: string[]) => parseArgs({ args, options, allowPositionals: true });
type Values = ReturnType<typeof parse>["values"];
type TextOption = {
  [K in keyof Values]-?: NonNullable<Values[K]> extends string ? K : never;
}[keyof Values];

interface Output {
  data: unknown;
  human: string;
}
const output = (data: unknown, human: string): Output => ({ data, human });

async function main(args: string[]): Promise<void> {
  const { values, positionals } = parse(args);
  const [command, action, argument] = positionals;
  if (values.help || !command) return console.log(HELP);

  const home = resolveHome(values.home);
  if (command === "init") return init(home, values);
  // An empty value counts as unset.
  const relay = values.relay ?? (process.env.VINDAO_RELAY || undefined);
  if (command === "relay") {
    const { runRelay } = await import("./run-relay.ts");
    return runRelay(home, {
      listen: values.listen ?? [DEFAULT_LISTEN_ADDRESS],
      allow: values.allow ?? process.env.VINDAO_RELAY_ALLOW?.split(/[\s,]+/).filter(Boolean) ?? [],
      json: values.json ?? false,
    });
  }
  if (command === "web") {
    const port = integer(values.port ?? "0");
    if (port > 65_535) throw new Error("--port must be at most 65535");
    const { runWeb } = await import("./web/run-web.ts");
    return runWeb(home, {
      listen: values.listen,
      relay,
      port,
      json: values.json ?? false,
      open: values.open ?? false,
    });
  }

  const workspace = openWorkspace(home);
  try {
    if (command === "node") {
      // Loaded on demand: the networking stack dominates start-up time.
      const { runNode } = await import("./run-node.ts");
      await runNode(workspace, { listen: values.listen, relay, json: values.json ?? false });
    } else {
      const { data, human } = run(workspace, values, command, action, argument);
      console.log(values.json ? JSON.stringify(data) : human);
    }
  } finally {
    workspace.store.close();
  }
}

async function init(home: string, values: Values): Promise<void> {
  const pem = values.import === undefined ? undefined : readFileSync(values.import, "utf8");
  const workspace = await initWorkspace(home, pem);
  new Participant(workspace.identity, workspace.ledger).publishIdentity(values.name);
  workspace.store.close();
  if (values.json) return console.log(JSON.stringify({ id: workspace.identity.id, home }));
  console.log(`Created ${workspace.identity.id}\nKeys and data: ${home}`);
  console.log(
    "Back up identity.key. It cannot be recovered, and anyone who has it can act as you.",
  );
}

function run(
  workspace: Workspace,
  values: Values,
  command: string,
  action?: string,
  argument?: string,
): Output {
  const { ledger, identity, store } = workspace;
  const me = new Participant(identity, ledger);

  const created = (object: ProtocolObject) =>
    output(object, `Created ${object.type} ${format.shortId(object.id)}`);
  const need = (name: TextOption): string => {
    const value = values[name]?.trim();
    if (!value) throw new Error(`--${name} is required`);
    return value;
  };
  const optional = <K extends string>(key: K, name: TextOption) => {
    const value = values[name]?.trim();
    return (value ? { [key]: value } : {}) as { [P in K]?: string };
  };
  const find = (type: ObjectType, prefix = argument) => {
    if (!prefix) throw new Error(`${type} id is required`);
    const id = prefix.startsWith("sha256:") ? prefix : `sha256:${prefix}`;
    const matches = store.list(type).filter((object) => object.id.startsWith(id));
    if (matches.length !== 1) {
      throw new Error(`${matches.length === 0 ? "no" : "more than one"} ${type} matches ${prefix}`);
    }
    return (matches[0] as ProtocolObject).id;
  };
  const who = (name: string): string => {
    if (name === "me") return identity.id;
    if (name.startsWith("did:key:")) return name;
    const authors = new Set(store.list("identity").map((object) => object.author));
    const matches = [...authors].filter((author) => displayNameOf(author) === name);
    if (matches.length !== 1) {
      throw new Error(
        `${matches.length === 0 ? "nobody is" : "several people are"} called "${name}". Use a did:key.`,
      );
    }
    return matches[0] as string;
  };
  const displayNameOf = (author: string) =>
    store.list("identity").findLast((object) => object.author === author)?.body.displayName;
  const shares = () =>
    (values.share ?? []).map((share) => {
      const split = share.lastIndexOf("=");
      if (split < 1) throw new Error("--share must look like <who>=<number>");
      return { participant: who(share.slice(0, split)), value: integer(share.slice(split + 1)) };
    });
  const decide = (type: "agreement" | "settlement", verdict: Body<"decision">["verdict"]) => {
    const id = find(type);
    const decision = me.decide(id, verdict, values.reason?.trim());
    const { status } = type === "agreement" ? agreementView(ledger, id) : me.settlement(id);
    return output(decision, `Recorded: ${verdict}. The ${type} is now ${status}.`);
  };

  switch (`${command} ${action ?? ""}`.trim()) {
    case "whoami":
      return output({ id: identity.id }, `${format.person(ledger, identity.id)}\n${identity.id}`);

    case "peer add":
      store.addPeer(parsePeerAddress(argument ?? "").address);
      return output({ added: argument }, "Peer added. A running node connects within seconds.");
    case "peer remove":
      if (!store.removePeer(argument ?? "")) throw new Error("no such peer");
      return output(
        { removed: argument },
        "Peer removed. Restart your node to drop the connection.",
      );
    case "peer list":
      return output(store.peers(), store.peers().join("\n") || "No peers.");

    case "demand create":
      return created(
        me.createDemand({
          description: need("description"),
          desiredOutcome: need("outcome"),
          ...(values.budget === undefined
            ? {}
            : { budget: { amountMinor: integer(values.budget), currency: need("currency") } }),
          ...(values.deadline === undefined ? {} : { deadline: isoDate(values.deadline) }),
        }),
      );
    case "offer create":
      return created(
        me.createOffer({
          capabilities: (values.capability ?? []).map((capability) => capability.trim()),
          ...optional("description", "description"),
          ...optional("availability", "availability"),
          ...(values.rate === undefined
            ? {}
            : {
                compensation: {
                  amountMinor: integer(values.rate),
                  currency: need("currency"),
                  ...optional("per", "per"),
                },
              }),
        }),
      );
    case "demand list":
    case "offer list": {
      const items = store.list(command as "demand" | "offer");
      const human = items.map((item) => format.listing(ledger, item)).join("\n\n");
      return output(items, human || `No ${command}s yet.`);
    }
    case "demand close":
    case "offer close": {
      const reason = values.reason ?? "withdrawn";
      if (reason !== "fulfilled" && reason !== "withdrawn") {
        throw new Error("--reason must be fulfilled or withdrawn");
      }
      return created(me.close(find(command as "demand" | "offer"), reason));
    }

    case "agreement propose": {
      const weights = shares();
      const process = values["dispute-process"]?.trim();
      return created(
        me.proposeAgreement({
          demands: (values.demand ?? []).map((id) => find("demand", id)),
          offers: (values.offer ?? []).map((id) => find("offer", id)),
          participants: weights.map((share) => share.participant),
          scope: need("scope"),
          expectedOutcomes: need("outcome"),
          compensation: { amountMinor: integer(need("amount")), currency: need("currency") },
          distribution: {
            mechanism: fixedShares.name,
            params: {
              weights: Object.fromEntries(weights.map((s) => [s.participant, s.value])),
            },
          },
          fallback: process
            ? { type: "dispute-process", description: process }
            : { type: "original-agreement" },
        }),
      );
    }
    case "agreement list": {
      const views = store.list("agreement").map((object) => agreementView(ledger, object.id));
      const human = views.map((view) => format.agreement(ledger, view)).join("\n\n");
      return output(views, human || "No agreements yet.");
    }
    case "agreement show": {
      const view = agreementView(ledger, find("agreement"));
      return output(view, format.agreement(ledger, view));
    }
    case "agreement approve":
      return decide("agreement", "approve");
    case "agreement reject":
      return decide("agreement", "reject");

    case "contribution add":
      return created(
        me.recordContribution({
          agreement: find("agreement", need("agreement")),
          description: need("description"),
          ...(values.evidence ? { evidence: values.evidence.map((e) => e.trim()) } : {}),
        }),
      );

    case "settlement propose": {
      const references = values["payment-reference"];
      return created(
        me.proposeSettlement({
          agreement: find("agreement", need("agreement")),
          revenueMinor: integer(need("revenue")),
          expenses: (values.expense ?? []).map((expense) => {
            const match = /^(did:key:[^:]+|[^:]+):(\d+):(.+)$/s.exec(expense);
            if (!match) throw new Error("--expense must look like <who>:<amount>:<description>");
            const [, payer = "", amount = "", description = ""] = match;
            return {
              description: description.trim(),
              amountMinor: integer(amount),
              paidBy: who(payer),
            };
          }),
          ...(values.share
            ? {
                distribution: shares().map(({ participant, value }) => ({
                  participant,
                  amountMinor: value,
                })),
              }
            : {}),
          ...optional("rationale", "rationale"),
          ...(references ? { paymentReferences: references.map((r) => r.trim()) } : {}),
        }),
      );
    }
    case "settlement list": {
      const views = store.list("settlement").map((object) => me.settlement(object.id));
      const human = views.map((view) => format.settlement(ledger, view)).join("\n\n");
      return output(views, human || "No settlements yet.");
    }
    case "settlement show": {
      const view = me.settlement(find("settlement"));
      return output(view, format.settlement(ledger, view));
    }
    case "settlement approve":
      return decide("settlement", "approve");
    case "settlement reject":
      return decide("settlement", "reject");

    default:
      throw new Error(`unknown command "${command} ${action ?? ""}". Try --help.`);
  }
}

function integer(value: string): number {
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number)) {
    throw new Error(`"${value}" is not a whole, non-negative number`);
  }
  return number;
}

function isoDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`"${value}" is not a date`);
  return date.toISOString();
}

main(process.argv.slice(2)).catch((error: Error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
