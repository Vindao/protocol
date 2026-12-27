import { type AgreementView, agreementView, approvalsFor, Ledger } from "../coordination/index.ts";
import type { Identity } from "../identity/index.ts";
import type { Body, ObjectOf } from "../protocol/index.ts";
import {
  MechanismRegistry,
  netMinor,
  type SettlementView,
  settlementView,
} from "../settlement/index.ts";
import type { Store } from "../storage/store.ts";

type SettlementDraft = Omit<Body<"settlement">, "currency" | "distribution"> &
  Partial<Pick<Body<"settlement">, "distribution">>;

/**
 * What a person can do, independent of any user interface. Adds safeguards for the local user on top
 * of the ledger, which only enforces what every node must agree on.
 */
export class Participant {
  readonly identity: Identity;
  readonly ledger: Ledger;
  readonly mechanisms: MechanismRegistry;

  constructor(identity: Identity, ledger: Ledger, mechanisms = new MechanismRegistry()) {
    this.identity = identity;
    this.ledger = ledger;
    this.mechanisms = mechanisms;
  }

  publishIdentity(displayName?: string): ObjectOf<"identity"> {
    return this.ledger.publish(this.identity, "identity", {
      publicKey: this.identity.publicKey,
      ...(displayName === undefined ? {} : { displayName }),
    });
  }

  createDemand(body: Body<"demand">): ObjectOf<"demand"> {
    return this.ledger.publish(this.identity, "demand", body);
  }

  createOffer(body: Body<"offer">): ObjectOf<"offer"> {
    return this.ledger.publish(this.identity, "offer", body);
  }

  close(subject: string, reason: Body<"closure">["reason"]): ObjectOf<"closure"> {
    return this.ledger.publish(this.identity, "closure", { subject, reason });
  }

  proposeAgreement(body: Body<"agreement">): ObjectOf<"agreement"> {
    this.#checkTerms(body);
    return this.ledger.publish(this.identity, "agreement", body);
  }

  recordContribution(body: Body<"contribution">): ObjectOf<"contribution"> {
    this.#requireActive(body.agreement);
    return this.ledger.publish(this.identity, "contribution", body);
  }

  /** Without an explicit distribution, applies the one agreed before the collaboration. */
  proposeSettlement(draft: SettlementDraft): ObjectOf<"settlement"> {
    const { agreement } = this.#requireActive(draft.agreement);
    const net = netMinor(draft);
    if (net < 0) throw new Error("expenses exceed revenue");
    const { distribution, participants, compensation } = agreement.body;
    return this.ledger.publish(this.identity, "settlement", {
      ...draft,
      currency: compensation.currency,
      distribution:
        draft.distribution ?? this.mechanisms.distribute(distribution, net, participants),
    });
  }

  decide(
    subject: string,
    verdict: Body<"decision">["verdict"],
    reason?: string,
  ): ObjectOf<"decision"> {
    const target = this.ledger.require(subject, "agreement", "settlement");
    const participants =
      target.type === "agreement"
        ? target.body.participants
        : this.ledger.require(target.body.agreement, "agreement").body.participants;
    if (approvalsFor(this.ledger, subject, participants).approved.includes(this.identity.id)) {
      throw new Error("you have already approved this, and approvals are binding");
    }
    if (verdict === "approve") {
      if (target.type === "agreement") this.#checkTerms(target.body);
      else this.#requireActive(target.body.agreement);
    }
    return this.ledger.publish(this.identity, "decision", {
      subject,
      verdict,
      ...(reason === undefined ? {} : { reason }),
    });
  }

  settlement(id: string): SettlementView {
    return settlementView(this.ledger, this.mechanisms, id);
  }

  /** Open proposals this person has not decided on yet. */
  awaitingMyDecision(): { agreements: AgreementView[]; settlements: SettlementView[] } {
    const { store } = this.ledger;
    const isMine = (view: AgreementView | SettlementView) =>
      view.status === "proposed" && view.approvals.pending.includes(this.identity.id);
    return {
      agreements: store
        .list("agreement")
        .map((object) => agreementView(this.ledger, object.id))
        .filter(isMine),
      settlements: store
        .list("settlement")
        .map((object) => this.settlement(object.id))
        .filter(isMine),
    };
  }

  /**
   * The same person with a ledger that stores nothing. Runs every check and returns the exact object
   * an action would publish, so that it can be reviewed first.
   */
  rehearsal(): Participant {
    const { store, self } = this.ledger;
    const discarding: Store = {
      put: () => true,
      get: (id) => store.get(id),
      list: (type) => store.list(type),
      addPeer: () => {},
      removePeer: () => false,
      peers: () => store.peers(),
      externalVersion: () => store.externalVersion(),
      close: () => {},
    };
    return new Participant(this.identity, new Ledger(discarding, self), this.mechanisms);
  }

  /** Nobody should sign terms their own node cannot evaluate. */
  #checkTerms(body: Body<"agreement">): void {
    this.mechanisms.distribute(body.distribution, body.compensation.amountMinor, body.participants);
  }

  #requireActive(id: string) {
    const view = agreementView(this.ledger, id);
    if (view.status !== "active" && view.status !== "settled") {
      throw new Error("the agreement has not been approved by all participants");
    }
    return view;
  }
}
