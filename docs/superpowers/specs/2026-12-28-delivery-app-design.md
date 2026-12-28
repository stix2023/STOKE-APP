# Rural supply app: design (approved 28 Dec 2026)

**Why:** a Honiara trip costs rural shop owners fares, days away and closed doors. The operator, based in Honiara, buys what they need, ships it, and earns a fee.

**Goals:** shops order from a phone on weak signal, or by call/text with the operator entering it; the operator sees every order's stage; every dollar of a shop's money is accounted for.

**Not in this version:** online payment, automatic SMS, live boat tracking, credit to shops, several staff accounts.

**Must never happen:** goods bought before the shop accepts and pays; an order sent twice because the signal dropped; a shop seeing another shop's orders, or the operator's costs.

## Approaches
1. **Operator buys for shops (picked by the owner).** Simplest for shops; needs careful money tracking.
2. Shops buy, operator only moves goods. Less risk, more work for shops.

Technically: a web app in its own `delivery/` folder with Stoke's setup (Node, Express, SQLite, plain JS). A native app would need app stores and big downloads.

## Behaviour
- Stages: New → Quoted → Awaiting payment → Paid → Bought → On the way → Arrived → Collected (or Cancelled).
- Quote = goods + freight + fee, whole SBD cents. A changed quote must be accepted again; acceptance names the quote version seen.
- An order becomes Paid only when payments cover the total.
- Items that can't be bought reduce the total. Overpayment is shown as owed to the shop: refund it or use it on another order.
- A shipment (ship, plane, truck, canoe) carries many orders. Departure moves them together; arrival can be marked per order, since ships call at several places.
- Shops confirm what arrived. Shortages are flagged until the operator settles them, with a credit if due.
- Shops sign in with a private link or a 12-character code; the operator can replace it.
- Orders, acceptances and receipts made offline wait on the phone and are sent once.

## Builder's calls
Order numbers start at 1001. One operator password. Daily backups, 14 kept. A starter product list without prices.

## Build order
Rules and tests → HTTP and sign-in → shop page with offline sending → operator pages → browser check on a phone size.
