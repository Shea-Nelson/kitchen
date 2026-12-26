/* Keep shopping/data/stores.json top-level asOf and about in sync with each store's asOf.
   Run after a store deal refresh. Does not change prices, deals, or per-store dates.
   Usage: node shopping/sync-store-dates.js */
const fs = require('fs');
const path = require('path');
const ST = require('./stores.js');

const storesPath = path.join(__dirname, 'data/stores.json');
const text = fs.readFileSync(storesPath, 'utf8');
const doc = JSON.parse(text);
const asOf = ST.latestStoreAsOf(doc);
if (!asOf) throw new Error('stores.json needs a store asOf date');
const about = ST.storesAbout(doc);
if (doc.asOf === asOf && doc.about === about) {
  console.log('stores.json asOf and about already match ' + asOf);
  process.exit(0);
}

const next = text
  .replace(/^ "asOf": "[^"]*"/m, ' "asOf": "' + asOf + '"')
  .replace(/^ "about": ".*"/m, ' "about": ' + JSON.stringify(about));
if (next === text) throw new Error('Could not update top-level asOf and about in stores.json');
const parsed = JSON.parse(next);
if (parsed.asOf !== asOf || parsed.about !== about) throw new Error('Updated stores.json did not keep the synced asOf and about');
fs.writeFileSync(storesPath, next);
console.log('stores.json asOf ' + asOf);
