# Money Manager

A personal, offline-first money tracker. No backend, no login, no ads, no tracking: data lives in this browser's IndexedDB.

```sh
npm install
npm run dev               # http://localhost:5173
npm run dev -- --host     # also reachable from a phone on the same Wi-Fi
npm test
npm run build
```

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | Data model, accounts, categories, add/edit, transactions list | Done |
| 2 | Home dashboard, period tabs, donut, category breakdown | Done |
| 3 | Merchants, trips, budgets, recurring payments (plus Excel/CSV import, brought forward) | Done |
| 4 | Charts, insights, no-spend streak, calendar heatmap, money owed | Done |
| 5 | Backup/restore, reminders, hide amounts and PIN, search, offline app install | Done (not yet tried on an iPhone) |

## Putting it on your iPhone

The phone needs an **https** address: offline use and installing don't work over `http://192.168…`.
Run `npm run build` and host the `dist` folder on any static host.

1. Open the address in Safari, tap Share, then **Add to Home Screen**.
2. Open it from the Home Screen. This app keeps its own data, separate from Safari.
3. In that installed app: More → Import from Money Manager, with an export covering your whole history.
4. Type your current balance under "Balance today".

## Keeping your data safe

- Settings → **Save a backup**, then keep the file in iCloud Drive or Files. Do it every couple of weeks; Home reminds you.
- Restoring replaces everything on the device (there's an Undo straight after).
- Backup files are not encrypted.
- The PIN only hides the app from someone holding your phone. It doesn't encrypt anything.
- Reminders show inside the app. Timed phone notifications would need a server.

## Layout

- `src/db` – schema, default categories, demo data, write operations
- `src/lib` – money, dates, calculator, balances, suggestions, CSV
- `src/components`, `src/screens` – UI

Amounts are stored as integer minor units (paise). Dates are local `YYYY-MM-DD` strings.
