/* Store locations, deals, and per-item product options for the Shopping list.
   Data lives in shopping/data/stores.json. Classic script in the browser (window.KitchenStores) and CommonJS in tests.
   Everything here is a pure function of (data, today, picks) so the page and the tests share one answer. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KitchenStores = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const PICKS_KEY = 'kitchen.shopping.picks.v1';
  const PICKS_SCHEMA = 'kitchen.shopping-picks';
  const NOT_LOOKED_UP = 'Not looked up yet';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const FLAG_LABEL = { clean: 'Clean pick', brand: 'Family brand', 'grass-fed': 'Grass-fed', wild: 'Wild-caught', allulose: 'Allulose' };
  const DEPT_FALLBACK = { produce: 'Produce', meat: 'Meat' };
  const STALE_UNDATED_DAYS = 14;
  // Sunday=0 … Saturday=6, same as Date#getUTCDay. Hours are Eastern.
  const DEFAULT_REFRESH = {
    publix: { weekday: 4, hour: 8 },
    target: { weekday: 0, hour: 7 },
    walmart: { weekday: 0, hour: 8 }
  };

  function dayNumber(iso) { return Math.floor(Date.parse(iso + 'T12:00:00Z') / 86400000); }
  function shortDate(iso) { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? MONTHS[+m[1] - 1] + ' ' + (+m[2]) : ''; }
  function money(n) { return typeof n === 'number' ? '$' + n.toFixed(2) : ''; }
  function isoFromDayNumber(n) { return new Date(n * 86400000 + Date.parse('1970-01-01T12:00:00Z')).toISOString().slice(0, 10); }

  function storeAsOf(doc, storeId) {
    const store = doc && doc.stores && doc.stores[storeId];
    return (store && store.asOf) || (doc && doc.asOf) || null;
  }
  function refreshSpec(doc, storeId) {
    if (doc && doc.refresh && doc.refresh[storeId]) return doc.refresh[storeId];
    return DEFAULT_REFRESH[storeId] || null;
  }
  // The next scheduled refresh strictly after asOf, so a Monday lookup lives until that store's next Sunday or Thursday.
  function nextRefreshDate(doc, storeId, asOf) {
    const spec = refreshSpec(doc, storeId);
    if (!spec || !asOf) return null;
    const start = dayNumber(asOf) + 1;
    for (let n = start; n < start + 8; n++) {
      if (new Date(n * 86400000 + Date.parse('1970-01-01T12:00:00Z')).getUTCDay() === spec.weekday) return isoFromDayNumber(n);
    }
    return null;
  }

  // ---- remembered picks (this device only) -------------------------------------------------
  function emptyPicks() { return { schema: PICKS_SCHEMA, schemaVersion: 1, picks: {} }; }
  function readPicks(raw) {
    if (!raw) return emptyPicks();
    try {
      const data = JSON.parse(raw);
      if (!data || data.schema !== PICKS_SCHEMA || typeof data.picks !== 'object' || !data.picks) return emptyPicks();
      const picks = {};
      Object.keys(data.picks).forEach(function (k) {
        const v = data.picks[k];
        if (typeof v === 'string' && k.length < 80 && v.length < 120) picks[k] = v;
      });
      return { schema: PICKS_SCHEMA, schemaVersion: 1, picks: picks };
    } catch (e) { return emptyPicks(); }
  }

  // ---- options -----------------------------------------------------------------------------
  function entryOf(doc, key) { return doc && doc.items ? doc.items[key] || null : null; }
  function defaultOption(entry) {
    if (!entry || !entry.options || !entry.options.length) return null;
    if (Object.prototype.hasOwnProperty.call(entry, 'default')) {
      return entry.default ? entry.options.find(function (o) { return o.id === entry.default; }) || null : null;
    }
    return entry.options[0];
  }
  function chosenOption(entry, picks, key) {
    if (!entry || !entry.options || !entry.options.length) return null;
    const id = picks && picks.picks ? picks.picks[key] : null;
    const picked = id ? entry.options.find(function (o) { return o.id === id; }) : null;
    return picked || defaultOption(entry);
  }

  // ---- deals -------------------------------------------------------------------------------
  // live: running today. ended: window is over (never highlighted).
  // undated: no end date. With a store refresh schedule, shown only until that store's next refresh;
  // otherwise shown while the data is less than STALE_UNDATED_DAYS old.
  function dealState(deal, today, asOf, storeId, doc) {
    if (!deal) return null;
    if (deal.to && today > deal.to) return 'ended';
    if (deal.from && today < deal.from) return 'upcoming';
    if (!deal.to) {
      const checked = (doc && storeId) ? storeAsOf(doc, storeId) : asOf;
      const next = (doc && storeId) ? nextRefreshDate(doc, storeId, checked) : null;
      if (next) {
        if (today >= next) return 'ended';
      } else if (checked && dayNumber(today) - dayNumber(checked) > STALE_UNDATED_DAYS) return 'ended';
      return 'undated';
    }
    return 'live';
  }
  function dealLabel(deal) {
    if (!deal) return '';
    const named = { rollback: 'Rollback', pricecut: 'Price cut', deal: 'Deal' };
    let text;
    if (named[deal.kind]) {
      const label = named[deal.kind];
      const re = new RegExp(label.replace(/ /g, '\\s+'), 'i');
      text = deal.text && re.test(deal.text) ? deal.text : label;
      if (!/was\s*\$/.test(text) && typeof deal.was === 'number') text += ', was ' + money(deal.was);
    } else {
      const kind = deal.kind === 'bogo' ? 'BOGO' : deal.kind === 'multi' ? 'Deal' : 'Sale';
      text = deal.text || kind;
      if (deal.kind === 'bogo' && /^bogo$/i.test(text)) text = 'BOGO';
    }
    if (deal.to) text += ' · thru ' + shortDate(deal.to);
    return text;
  }
  function liveDeal(deal, today, asOf, storeId, doc) {
    const s = dealState(deal, today, asOf, storeId, doc);
    return s === 'live' || s === 'undated' ? deal : null;
  }
  function offersOf(entry) {
    if (!entry) return [];
    if (entry.offers && entry.offers.length) return entry.offers;
    if (entry.store || entry.kind) {
      return [{
        store: entry.store, kind: entry.kind, text: entry.text, from: entry.from, to: entry.to,
        price: entry.price, was: entry.was, save: entry.save, size: entry.size, url: entry.url
      }];
    }
    return [];
  }
  function liveOffers(entry, today, doc) {
    return offersOf(entry).filter(function (o) {
      return !!liveDeal(o, today, storeAsOf(doc, o.store), o.store, doc);
    });
  }
  function dealsFor(doc, key, today) {
    const out = [];
    (doc.interesting || []).forEach(function (d) {
      if (!(d.keys || []).includes(key)) return;
      liveOffers(d, today, doc).forEach(function (o) {
        const extra = o.kind === 'bogo' ? ' BOGO' : o.kind === 'rollback' ? ' Rollback' : '';
        out.push({ kind: o.kind, text: d.name + extra, to: o.to, from: o.from, alertOnly: !!d.alertOnly, store: o.store, price: o.price, was: o.was });
      });
    });
    return out;
  }

  // ---- location ----------------------------------------------------------------------------
  function walkRank(doc, group) {
    const order = (doc.walkOrder && doc.walkOrder.publix) || [];
    const at = order.indexOf(group);
    return at === -1 ? 900 : at;
  }
  // Where on the trip an item lives: a Publix aisle or department, or another store's group.
  function locate(doc, option, sectionId) {
    const stores = doc.stores || {};
    if (option && option.store === 'publix' && option.aisle) {
      const parts = option.aisle.split(' - ');
      return { group: parts[0], cat: parts.slice(1).join(' - '), rank: walkRank(doc, parts[0]), store: 'publix', sure: true };
    }
    if (option && option.store && option.store !== 'publix') {
      const names = Object.keys(stores);
      const name = (stores[option.store] && stores[option.store].name) || option.store;
      return { group: name, cat: '', rank: 1000 + Math.max(0, names.indexOf(option.store)), store: option.store, sure: true };
    }
    if (DEPT_FALLBACK[sectionId]) {
      const dept = DEPT_FALLBACK[sectionId];
      return { group: dept, cat: '', rank: walkRank(doc, dept), store: option && option.store || null, sure: false };
    }
    return { group: NOT_LOOKED_UP, cat: '', rank: 5000, store: option && option.store || null, sure: false };
  }
  function whereText(loc) {
    if (loc.group === NOT_LOOKED_UP) return NOT_LOOKED_UP;
    const base = loc.cat ? loc.group + ' · ' + loc.cat : loc.group;
    return loc.sure ? base : base + ' · not looked up yet';
  }

  // ---- row description ---------------------------------------------------------------------
  function storesCarrying(doc, entry) {
    const have = [];
    ((entry && entry.options) || []).forEach(function (o) { if (o.store && !have.includes(o.store)) have.push(o.store); });
    return Object.keys(doc.stores || {}).filter(function (s) { return have.includes(s); });
  }
  function describe(doc, picks, today, key, sectionId) {
    const entry = entryOf(doc, key);
    const option = chosenOption(entry, picks, key);
    const def = defaultOption(entry);
    const loc = locate(doc, option, sectionId);
    const optionDeal = option ? liveDeal(option.deal, today, storeAsOf(doc, option.store), option.store, doc) : null;
    const alerts = dealsFor(doc, key, today);
    return {
      key: key, entry: entry, option: option, isDefault: !!option && !!def && option.id === def.id,
      overridden: !!(picks && picks.picks && picks.picks[key] && option && picks.picks[key] === option.id && (!def || def.id !== option.id)),
      loc: loc, where: whereText(loc), deal: optionDeal, alerts: alerts,
      onSale: !!optionDeal || alerts.some(function (a) { return !a.alertOnly; }),
      carrying: storesCarrying(doc, entry), optionCount: entry && entry.options ? entry.options.length : 0
    };
  }

  // Groups rows by where they are in the trip. Rows keep their incoming order inside a group, sorted by category then name.
  function groupByLocation(doc, rows) {
    const groups = new Map();
    rows.forEach(function (row) {
      const info = row.info;
      const manual = row.kind === 'manual';
      const id = manual ? 'added' : info.loc.group;
      if (!groups.has(id)) {
        groups.set(id, { id: id, title: manual ? 'Added by hand' : info.loc.group, rank: manual ? 9000 : info.loc.rank, place: '', items: [] });
      }
      groups.get(id).items.push(row);
    });
    const stores = doc.stores || {};
    groups.forEach(function (g) {
      Object.keys(stores).forEach(function (s) { if (stores[s].name === g.title && s !== 'publix') g.place = stores[s].place; });
      g.items.sort(function (a, b) {
        const ac = a.info ? a.info.loc.cat : '', bc = b.info ? b.info.loc.cat : '';
        return ac.localeCompare(bc) || String(a.name).localeCompare(String(b.name));
      });
    });
    return Array.from(groups.values()).sort(function (a, b) { return a.rank - b.rank || a.title.localeCompare(b.title); });
  }

  // ---- Occasionally and "You might be interested in" ----------------------------------------
  function occasionallyEntries(doc) { return (doc.occasionally || []).filter(function (o) { return entryOf(doc, o.key); }); }
  function interestingFor(doc, onList, today) {
    const cards = [];
    (doc.interesting || []).forEach(function (d, index) {
      if (d.alertOnly) return;
      const offers = liveOffers(d, today, doc);
      if (!offers.length) return;
      if ((d.keys || []).some(function (k) { return onList.has(k); })) return;
      const stores = [];
      offers.forEach(function (o) { if (o.store && stores.indexOf(o.store) === -1) stores.push(o.store); });
      cards.push({
        name: d.name, why: d.why, keys: d.keys || [], dept: d.dept, alertOnly: false,
        offers: offers, stores: stores, index: index, id: d.id || null
      });
    });
    return cards;
  }

  // ---- plain text ---------------------------------------------------------------------------
  // storeNames maps a store id to its display name so another store's pick says where to buy it.
  function plainText(title, groups, checks, storeNames) {
    const lines = ['Shopping list · ' + title, ''];
    groups.forEach(function (g) {
      lines.push(g.title.toUpperCase());
      g.items.forEach(function (item) {
        const info = item.info;
        const o = info && info.option;
        const away = o && o.store && o.store !== 'publix' ? ' @ ' + ((storeNames && storeNames[o.store]) || o.store) : '';
        const buy = o ? ' [' + o.name + (o.size ? ', ' + o.size : '') + away + ']' : '';
        const cat = info && info.loc.cat ? '{' + info.loc.cat + '} ' : '';
        lines.push((checks && checks[item.checkKey] ? '[x] ' : '[ ] ') + cat + item.name + (item.qty ? ' — ' + item.qty : '') + buy + (item.for && item.for.length ? ' (' + item.for.join(', ') + ')' : ''));
      });
      lines.push('');
    });
    return lines.join('\n').trim() + '\n';
  }

  return {
    PICKS_KEY: PICKS_KEY, PICKS_SCHEMA: PICKS_SCHEMA, NOT_LOOKED_UP: NOT_LOOKED_UP, FLAG_LABEL: FLAG_LABEL,
    emptyPicks: emptyPicks, readPicks: readPicks, entryOf: entryOf, defaultOption: defaultOption, chosenOption: chosenOption,
    dealState: dealState, dealLabel: dealLabel, liveDeal: liveDeal, dealsFor: dealsFor, shortDate: shortDate, money: money,
    storeAsOf: storeAsOf, nextRefreshDate: nextRefreshDate, offersOf: offersOf, liveOffers: liveOffers,
    locate: locate, whereText: whereText, describe: describe, groupByLocation: groupByLocation, storesCarrying: storesCarrying,
    occasionallyEntries: occasionallyEntries, interestingFor: interestingFor, plainText: plainText
  };
});
