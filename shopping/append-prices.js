/* Fold the current shopping/data/stores.json prices into shopping/data/prices.json.
   One snapshot per asOf date. Running it again on the same day replaces that day's points.
   Usage: node shopping/append-prices.js
   A quote with estimated:true and estimatedFrom is kept and flagged. It is not used in trends or dinner totals. */
const fs = require('fs');
const path = require('path');
const P = require('../prices/prices.js');

const root = path.join(__dirname, '..');
const storesPath = path.join(root, 'shopping/data/stores.json');
const listsPath = path.join(root, 'shopping/data/lists.json');
const pricesPath = path.join(root, 'shopping/data/prices.json');
const stores = JSON.parse(fs.readFileSync(storesPath, 'utf8'));
const lists = JSON.parse(fs.readFileSync(listsPath, 'utf8'));
const current = fs.existsSync(pricesPath) ? JSON.parse(fs.readFileSync(pricesPath, 'utf8')) : P.emptyPrices(lists);
const snapshot = P.snapshotFromStores(stores);
const next = P.appendSnapshot(current, snapshot);
if (!next.categories || !next.categories.length) next.categories = P.emptyPrices(lists).categories;
fs.writeFileSync(pricesPath, JSON.stringify(next, null, 1) + '\n');
const estimated = snapshot.quotes.filter(function (quote) { return quote.estimated === true; }).length;
console.log(snapshot.date + ': ' + snapshot.quotes.length + ' prices, ' + estimated + ' estimated, ' + Object.keys(next.items).length + ' items');
