# 11. Physical goods extend the existing objects

Direction accepted, 2026-12-27. Design and implementation are deferred until a real exchange needs them.

**Context.** Offers and demands may concern goods, equipment, infrastructure or computing, not only work. For
example, someone may offer 20 kilograms of potatoes.

**Decision.** Goods use the same demands, offers, agreements and settlements as everything else. There will be
no separate protocol for them. The protocol coordinates and records an exchange. It cannot guarantee delivery
or quality.

**What protocol 0.1 allows**

| Need                            | Today                                                                 |
| ------------------------------- | --------------------------------------------------------------------- |
| Offering goods                  | Yes, as text: `capabilities: ["20 kg potatoes"]`                      |
| Availability, condition, pickup | As text in the offer or agreement                                     |
| Price per unit                  | Yes, `compensation.per` is free text                                  |
| Quantity software can calculate | No                                                                    |
| Reserving stock                 | No. Several agreements can refer to the same offer                    |
| Partial fulfilment              | Only as several agreements or settlements. A closure is for the whole |
| Confirming receipt              | Only as text in a contribution, or by approving the settlement        |

The field name `capabilities` is narrower than its meaning, which includes resources.

**Consequences.** Nothing in the current design prevents the extension. Schemas reject unknown fields, so
structured quantities or fulfilment need a new protocol version. Offers and demands are public and cannot be
deleted, so they must never need a precise location: an approximate area is enough, and an address belongs in a
private channel.
