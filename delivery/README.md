# Rural supply

Rural shops order goods from their phones. You price the order, buy it in Honiara, ship it, and keep track of every dollar.

## Try it with made-up data

You need Node.js 22.15 or newer.

```
cd delivery
npm install
npm run demo
```

It opens a made-up business with four months of orders. It prints an address for you and one for each shop. Your changes are kept; `npm run demo -- --reset` starts it over. It never touches real data.

## Run it for real

`npm start` runs the real app. The first start prints your password. Then, at `/staff`:

1. **Settings**: your business name, phone, how shops pay you, and your fee (10% of goods until you change it).
2. **Products**: the starter list has no prices. Add yours, and hide what you don't sell.
3. **Shops**: add each partner, then send them their private link by SMS or WhatsApp.

Shops can only reach it once it's on the internet:

- Use any host that runs Docker or Node and gives you **permanent storage**. A `Dockerfile` is in this folder; mount the disk at `/data`. Run a single copy.
- Set `APP_PASSWORD` to a long password.
- Use the **https** address. Working without signal needs it.

| Setting | Meaning | Default |
|---|---|---|
| `APP_PASSWORD` | Your password | made up on first start |
| `DATA_DIR` | Where data and backups are kept | `./data` |
| `PORT` | Port to listen on | `3000` |

## How an order moves

New → Quoted → Awaiting payment → Paid → Bought → On the way → Arrived → Collected

- You can't record buying until the shop has accepted the price and paid in full.
- If you can't get something, enter 0. Its price is owed back to the shop.
- Changing a quote means the shop must accept again.
- If goods arrive short or damaged, the order stays under **To settle** until you deal with it.
- Shops without internet can call or text; use **New order** and enter it for them.

## When there's no signal

After a shop has opened its link once, the page opens without signal. Orders, acceptances and receipts wait on the phone and send, once only, when the page is open with a connection.

## Backups

One copy a day is kept in `DATA_DIR/backups`, for 14 days. Download one from Settings now and then, because those copies are on the same disk. To restore, stop the app, delete `supply.db-wal` and `supply.db-shm`, replace `supply.db` with the copy, and start again.

## Tests

`npm test`
