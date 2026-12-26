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
  function longCheckDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? MONTHS[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : '';
  }
  // Top-level asOf is the latest per-store check, so a Thursday Publix refresh updates the Shopping page date.
  function latestStoreAsOf(doc) {
    let latest = '';
    Object.keys((doc && doc.stores) || {}).forEach(function (id) {
      const asOf = doc.stores[id] && doc.stores[id].asOf;
      if (asOf && /^\d{4}-\d{2}-\d{2}$/.test(asOf) && asOf > latest) latest = asOf;
    });
    return latest || null;
  }
  function storesAbout(doc) {
    const latest = latestStoreAsOf(doc);
    const aboutName = { publix: 'Publix', walmart: 'Walmart', target: 'Target' };
    const parts = Object.keys((doc && doc.stores) || {}).map(function (id) {
      const store = doc.stores[id] || {};
      const name = aboutName[id] || store.name || id;
      const when = longCheckDate(store.asOf);
      return when ? name + ' ' + when : name;
    });
    const checked = latest ? longCheckDate(latest) : '';
    return 'Per-item store options for the Shopping list: the Publix aisle (or department), deals, and Walmart and Target alternatives. File last checked ' + checked + (parts.length ? ' (' + parts.join('; ') + ')' : '') + '. Nothing here is a live price. A null price or aisle means it has not been looked up yet.';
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
  function chosenOption(entry, picks, key, asOf, doc) {
    if (!entry || !entry.options || !entry.options.length) return null;
    const id = picks && picks.picks ? picks.picks[key] : null;
    const picked = id ? entry.options.find(function (o) { return o.id === id; }) : null;
    if (picked) return picked;
    if (asOf && doc) return priceChoice(entry, asOf, doc).option;
    return defaultOption(entry);
  }

  // A manual store pick is kept on the meal-plan week that was open when it was made.
  // Older builds saved one pick list for every week. Fold that list into the open week
  // once, and only when that week does not already have picks of its own.
  function adoptLegacyPicks(weekPicks, legacy) {
    const next = {};
    const current = weekPicks || {};
    Object.keys(current).forEach(function (k) {
      if (typeof current[k] === 'string' && k.length < 80 && current[k].length < 120) next[k] = current[k];
    });
    if (Object.keys(next).length) return next;
    const old = legacy && legacy.picks ? legacy.picks : {};
    Object.keys(old).forEach(function (k) {
      if (typeof old[k] === 'string' && k.length < 80 && old[k].length < 120) next[k] = old[k];
    });
    return next;
  }

  // Which calendar day decides "this week's" price. The page's week is a meal-plan week
  // (startsOn through endsOn). Today, when it falls in that week; otherwise the near edge,
  // so a deal that ends before next week does not make a store look cheapest next week.
  function shoppingDate(week, today) {
    if (!today) return today || '';
    if (!week || typeof week.startsOn !== 'string') return today;
    const end = typeof week.endsOn === 'string' ? week.endsOn : week.startsOn;
    if (today < week.startsOn) return week.startsOn;
    if (today > end) return end;
    return today;
  }

  // ---- comparable price --------------------------------------------------------------------
  // Shelf price is the current price. A live rollback, sale, or price cut is already in that
  // number. A live BOGO or "N for $X" changes what one item costs. Missing numbers stay missing.
  function bogoFactor(text) {
    const t = String(text || '').trim();
    const pct = /^bogo\s+(\d+(?:\.\d+)?)\s*%\s*off\b/i.exec(t);
    if (pct) {
      const off = Number(pct[1]) / 100;
      if (!(off > 0 && off <= 1)) return null;
      return (2 - off) / 2;
    }
    if (/^bogo$/i.test(t) || /^bogo free$/i.test(t) || /^buy one get one(?: free)?$/i.test(t)) return 0.5;
    return null;
  }
  function multiEach(text) {
    const m = /(\d+)\s+for\s+\$(\d+(?:\.\d+)?)/i.exec(String(text || ''));
    if (!m) return null;
    const count = Number(m[1]);
    const total = Number(m[2]);
    if (!(count > 0) || !(total > 0)) return null;
    return total / count;
  }
  function currentPay(option, asOf, doc) {
    if (!option) return null;
    const shelf = typeof option.price === 'number' && option.price > 0 ? option.price : null;
    const deal = liveDeal(option.deal, asOf, storeAsOf(doc, option.store), option.store, doc);
    if (!deal) return shelf;
    if (deal.kind === 'bogo') {
      const factor = bogoFactor(deal.text);
      if (factor != null && shelf != null) return shelf * factor;
      return shelf;
    }
    if (deal.kind === 'multi') {
      const each = multiEach(deal.text);
      if (each == null) return shelf;
      return shelf == null ? each : Math.min(shelf, each);
    }
    if (shelf != null) return shelf;
    if (typeof deal.price === 'number' && deal.price > 0) return deal.price;
    return null;
  }

  // Weight compares per ounce, volume per fluid ounce, and packs per piece.
  // A range such as "0.7-2.3lb" is a variable-weight package, not a unit price.
  function measureOf(size) {
    if (!size) return null;
    const s = String(size).trim().toLowerCase().replace(/\s+/g, ' ');
    if (/\d\s*-\s*\d/.test(s)) return null;
    let m = /^per\s+(lb|oz|fl oz|floz)$/.exec(s);
    if (m) return toBasis(m[1] === 'fl oz' || m[1] === 'floz' ? 'floz' : m[1], 1, true);
    m = /^(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*(fl oz|floz|oz|lb|lbs|g|ml|ct|pk|mega rolls?|rolls?)$/.exec(s);
    if (m) return toBasis(unitName(m[3]), Number(m[1]) * Number(m[2]), false);
    m = /^(\d+(?:\.\d+)?)\s*(fl oz|floz|oz|lb|lbs|pt|pint|pints|ml|g|ct|count|pk|mega rolls?|rolls?)$/.exec(s);
    if (m) return toBasis(unitName(m[2]), Number(m[1]), false);
    return null;
  }
  function unitName(unit) {
    if (unit === 'lbs') return 'lb';
    if (unit === 'fl oz' || unit === 'floz') return 'floz';
    if (unit === 'pint' || unit === 'pints') return 'pt';
    if (unit === 'count') return 'ct';
    if (unit === 'roll' || unit === 'rolls') return 'roll';
    if (unit === 'mega roll' || unit === 'mega rolls') return 'mega';
    return unit;
  }
  function toBasis(unit, qty, perEach) {
    if (!(qty > 0)) return null;
    if (unit === 'lb') return { basis: 'oz', qty: (perEach ? 1 : qty) * 16 };
    if (unit === 'oz') return { basis: 'oz', qty: qty };
    if (unit === 'g') return { basis: 'oz', qty: qty / 28.349523125 };
    if (unit === 'pt') return { basis: 'floz', qty: qty * 16 };
    if (unit === 'ml') return { basis: 'floz', qty: qty / 29.5735295625 };
    if (unit === 'floz') return { basis: 'floz', qty: qty };
    if (unit === 'ct' || unit === 'pk' || unit === 'roll') return { basis: 'count', qty: qty };
    if (unit === 'mega') return { basis: 'mega', qty: qty };
    return null;
  }
  // The brand is the first word of the product name. Case and punctuation are ignored,
  // so "Rao's" matches "Raos" and "Philadelphia" matches "Philadelphia Original".
  // A generic first word has to match the next word too, so Good & Gather does not
  // match another Good brand, and Vital Farms does not match Vital Pursuit.
  const AMBIGUOUS_BRAND = {
    good: 1, great: 1, vital: 1, coconut: 1, magic: 1, halo: 1, angel: 1, pacific: 1,
    free: 1, farmer: 1, up: 1, eight: 1, hidden: 1, bobs: 1, bob: 1, in: 1, old: 1,
    big: 1, best: 1, simply: 1
  };
  function nameTokens(name) {
    return String(name || '').toLowerCase()
      .replace(/['’]/g, '')
      .replace(/&/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  }
  function sameBrand(a, b) {
    const left = nameTokens(a && a.name != null ? a.name : a);
    const right = nameTokens(b && b.name != null ? b.name : b);
    if (!left.length || !right.length || left[0] !== right[0]) return false;
    if (!AMBIGUOUS_BRAND[left[0]]) return true;
    return !!(left[1] && right[1] && left[1] === right[1]);
  }
  function storeCount(list) {
    const seen = [];
    list.forEach(function (c) { if (seen.indexOf(c.option.store) === -1) seen.push(c.option.store); });
    return seen.length;
  }
  function sizeBasis(option) {
    if (!option) return null;
    const measured = measureOf(option.size);
    if (measured) return measured.basis;
    return option.size ? null : 'each';
  }
  function chooseBasis(groups, authored) {
    const usable = Object.keys(groups).filter(function (b) { return storeCount(groups[b]) >= 2; });
    if (!usable.length) return null;
    // A priced family default sets the basis. If it has no price, still compare the package
    // size the family already buys (an 8-count with an 8-count, not with a 1 oz stick).
    if (authored) {
      for (let i = 0; i < usable.length; i++) {
        const hit = groups[usable[i]].some(function (c) { return c.option.id === authored.id; });
        if (hit) return usable[i];
      }
      const prefer = sizeBasis(authored);
      if (prefer && usable.indexOf(prefer) !== -1) return prefer;
    }
    const order = { oz: 0, floz: 1, count: 2, mega: 3, each: 4 };
    usable.sort(function (a, b) {
      const as = storeCount(groups[a]);
      const bs = storeCount(groups[b]);
      if (as !== bs) return bs - as;
      if (groups[a].length !== groups[b].length) return groups[b].length - groups[a].length;
      return (order[a] == null ? 9 : order[a]) - (order[b] == null ? 9 : order[b]);
    });
    return usable[0];
  }
  function storeRank(doc, id) {
    if (doc && id && id === doc.defaultStore) return -1;
    const keys = Object.keys((doc && doc.stores) || {});
    const at = keys.indexOf(id);
    return at === -1 ? 999 : at;
  }
  // Equal unit prices keep the family's current option, then that option's store, then the
  // household's default store, then the order stores are listed in the file.
  function cheaper(a, b, preferredId, preferredStore, doc) {
    const au = Math.round(a.unit * 10000);
    const bu = Math.round(b.unit * 10000);
    if (au !== bu) return au < bu ? a : b;
    if (preferredId && a.option.id === preferredId) return a;
    if (preferredId && b.option.id === preferredId) return b;
    if (preferredStore && a.option.store === preferredStore && b.option.store !== preferredStore) return a;
    if (preferredStore && b.option.store === preferredStore && a.option.store !== preferredStore) return b;
    const ar = storeRank(doc, a.option.store);
    const br = storeRank(doc, b.option.store);
    if (ar !== br) return ar < br ? a : b;
    return a.index <= b.index ? a : b;
  }
  function priceChoice(entry, asOf, doc) {
    const authored = defaultOption(entry);
    const keep = { option: authored, byPrice: false, basis: null };
    if (!entry || !entry.options || !asOf || !doc || !authored) return keep;
    const groups = {};
    entry.options.forEach(function (option, index) {
      // Only the family's brand can move the row. A store brand or a different brand stays off.
      if (option.id !== authored.id && !sameBrand(option, authored)) return;
      const pay = currentPay(option, asOf, doc);
      if (pay == null) return;
      const measured = measureOf(option.size);
      const basis = measured ? measured.basis : 'each';
      const qty = measured ? measured.qty : 1;
      if (!(qty > 0)) return;
      if (!groups[basis]) groups[basis] = [];
      groups[basis].push({ option: option, unit: pay / qty, index: index });
    });
    const basis = chooseBasis(groups, authored);
    if (!basis) return keep;
    const list = groups[basis];
    const preferredId = authored && authored.id;
    const preferredStore = authored && authored.store;
    const byStore = {};
    list.forEach(function (c) {
      const id = c.option.store;
      if (!byStore[id] || cheaper(c, byStore[id], preferredId, preferredStore, doc) === c) byStore[id] = c;
    });
    const storeIds = Object.keys(byStore);
    if (storeIds.length < 2) return keep;
    let best = byStore[storeIds[0]];
    for (let i = 1; i < storeIds.length; i++) best = cheaper(best, byStore[storeIds[i]], preferredId, preferredStore, doc);
    // Keep the family's own option when it is already at the winning store and it
    // beats the other stores on its own. A larger pack then does not replace it.
    let shown = best;
    if (preferredId && preferredStore === best.option.store) {
      const authoredRow = list.filter(function (c) { return c.option.id === preferredId; })[0];
      if (authoredRow) {
        const authoredUnit = Math.round(authoredRow.unit * 10000);
        const beatsOthers = storeIds.every(function (id) {
          return id === preferredStore || Math.round(byStore[id].unit * 10000) >= authoredUnit;
        });
        if (beatsOthers) shown = authoredRow;
      }
    }
    return { option: shown.option, byPrice: true, basis: basis };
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
  function sizesMatch(a, b) {
    if (!a || !b) return false;
    function compact(size) { return String(size || '').toLowerCase().replace(/\s+/g, ''); }
    if (a.size && b.size && compact(a.size) === compact(b.size)) return true;
    const left = measureOf(a.size);
    const right = measureOf(b.size);
    if (!left || !right || left.basis !== right.basis) return false;
    const scale = Math.max(left.qty, right.qty, 1);
    return Math.abs(left.qty - right.qty) / scale < 0.02;
  }
  function hasFlag(option, flag) {
    return !!option && (option.flags || []).indexOf(flag) !== -1;
  }
  // Higher is a closer stand-in: same brand, then same size, then clean / grass-fed / family brand.
  function matchScore(option, original) {
    const want = (original && original.flags) || [];
    let score = 0;
    if (original && sameBrand(option, original)) score += 1000;
    if (original && sizesMatch(option, original)) score += 400;
    if (hasFlag(option, 'grass-fed')) score += want.indexOf('grass-fed') !== -1 ? 80 : 15;
    if (hasFlag(option, 'clean')) score += want.indexOf('clean') !== -1 ? 50 : 10;
    if (hasFlag(option, 'wild') && want.indexOf('wild') !== -1) score += 50;
    if (hasFlag(option, 'brand')) score += 30;
    if (option.warn) score -= 40;
    if (original) {
      const mine = measureOf(option.size);
      const theirs = measureOf(original.size);
      if (mine && theirs && mine.basis === theirs.basis && mine.qty > 0 && theirs.qty > 0) {
        const ratio = Math.max(mine.qty, theirs.qty) / Math.min(mine.qty, theirs.qty);
        score += Math.max(0, 40 - (ratio - 1) * 20);
      }
    }
    return score;
  }
  function betterMatch(a, b, original) {
    const as = matchScore(a.option, original);
    const bs = matchScore(b.option, original);
    if (as !== bs) return as > bs ? a : b;
    return a.index <= b.index ? a : b;
  }
  // Put the week's choice at one store. Same brand and size stays that product. Anything else is the closest match there.
  function placeAtStore(entry, storeId, original) {
    const there = [];
    ((entry && entry.options) || []).forEach(function (option, index) {
      if (option.store === storeId) there.push({ option: option, index: index });
    });
    if (!there.length) return { option: null, swapped: !!original, missing: true };
    if (original && original.store === storeId) return { option: original, swapped: false, missing: false };
    const exact = there.filter(function (row) {
      return original && sameBrand(row.option, original) && sizesMatch(row.option, original);
    });
    let best = exact.length ? exact[0] : there[0];
    const pool = exact.length ? exact : there;
    for (let i = 1; i < pool.length; i++) best = betterMatch(best, pool[i], original);
    const swapped = !exact.length && !(original && original.id === best.option.id);
    return { option: best.option, swapped: swapped, missing: false };
  }
  // The cheapest priced option for an item at a store other than storeId. The same brand as the unpriced pick
  // wins first, then the same kind of package size. Missing prices never count.
  function cheapestElsewhere(entry, storeId, ref, when, doc) {
    const all = [];
    ((entry && entry.options) || []).forEach(function (option, index) {
      if (option.store === storeId) return;
      const pay = packagePay(option, when, doc);
      if (pay == null) return;
      all.push({ option: option, pay: pay, index: index });
    });
    if (!all.length) return null;
    let pool = ref ? all.filter(function (c) { return sameBrand(c.option, ref); }) : [];
    if (!pool.length) pool = all;
    const want = ref ? measureOf(ref.size) : null;
    if (want) {
      const same = pool.filter(function (c) { const m = measureOf(c.option.size); return m && m.basis === want.basis; });
      if (same.length) pool = same;
    }
    function unit(c) {
      const m = measureOf(c.option.size);
      return want && m && m.basis === want.basis && m.qty > 0 ? c.pay / m.qty : c.pay;
    }
    let best = pool[0];
    for (let i = 1; i < pool.length; i++) {
      const a = unit(pool[i]);
      const b = unit(best);
      if (a < b - 1e-9 || (Math.abs(a - b) <= 1e-9 && pool[i].index < best.index)) best = pool[i];
    }
    return best;
  }
  function describe(doc, picks, today, key, sectionId, priceAsOf, allAt) {
    const entry = entryOf(doc, key);
    const when = priceAsOf || today;
    const choice = priceChoice(entry, when, doc);
    const natural = chosenOption(entry, picks, key, when, doc);
    let option = natural;
    let swapFrom = null;
    let forcedStore = null;
    let priceFrom = null;
    if (allAt === 'publix' || allAt === 'walmart' || allAt === 'target') {
      const placed = placeAtStore(entry, allAt, option);
      forcedStore = allAt;
      if (placed.swapped) swapFrom = option;
      option = placed.option;
    }
    // A store with no price of its own borrows one. First the week's cheapest pick when it is at another store,
    // then the cheapest priced option at any other store. A real price here always wins.
    const buyStore = forcedStore || (option && option.store) || null;
    if (buyStore && !(option && packagePay(option, when, doc) != null)) {
      const therePay = natural && natural.store !== buyStore ? packagePay(natural, when, doc) : null;
      if (therePay != null) priceFrom = { store: natural.store, pay: therePay, option: natural };
      else {
        const found = cheapestElsewhere(entry, buyStore, option || natural, when, doc);
        if (found) priceFrom = { store: found.option.store, pay: found.pay, option: found.option };
      }
    }
    const loc = locate(doc, option || (forcedStore ? { store: forcedStore } : null), sectionId);
    const optionDeal = option ? liveDeal(option.deal, today, storeAsOf(doc, option.store), option.store, doc) : null;
    const alerts = dealsFor(doc, key, today);
    const pickedId = picks && picks.picks ? picks.picks[key] : null;
    return {
      key: key, entry: entry, option: option, swapFrom: swapFrom, forcedStore: forcedStore, priceFrom: priceFrom,
      isDefault: !!option && !!choice.option && option.id === choice.option.id && pickedId !== option.id && !forcedStore,
      overridden: !!(pickedId && option && pickedId === option.id) && !forcedStore,
      byPrice: !!choice.byPrice && !forcedStore, basis: choice.basis,
      loc: loc, where: whereText(loc), deal: optionDeal, alerts: alerts,
      onSale: !!optionDeal || alerts.some(function (a) { return !a.alertOnly; }),
      carrying: storesCarrying(doc, entry), optionCount: entry && entry.options ? entry.options.length : 0
    };
  }

  // The store on the row is the week's choice: a manual pick when there is one, otherwise the cheapest same-brand default.
  function assignedStore(row) {
    if (row && row.info && row.info.forcedStore) return row.info.forcedStore;
    const option = row && row.info && row.info.option;
    return option && option.store || null;
  }
  function mixedValue(token) {
    const s = String(token || '').trim();
    let m = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(s);
    if (m && Number(m[3])) return Number(m[1]) + Number(m[2]) / Number(m[3]);
    m = /^(\d+)\s*\/\s*(\d+)$/.exec(s);
    if (m && Number(m[2])) return Number(m[1]) / Number(m[2]);
    const n = Number(s);
    return n > 0 ? n : null;
  }
  function unitCode(word) {
    const u = String(word || '').toLowerCase().replace(/\./g, '');
    if (u === 'fl oz' || u === 'floz') return 'floz';
    if (u === 'oz' || u === 'ounce' || u === 'ounces') return 'oz';
    if (u === 'lb' || u === 'lbs' || u === 'pound' || u === 'pounds') return 'lb';
    if (u === 'pt' || u === 'pint' || u === 'pints') return 'pt';
    if (u === 'g' || u === 'gram' || u === 'grams') return 'g';
    if (u === 'ml') return 'ml';
    if (u === 'ct' || u === 'count' || u === 'counts') return 'ct';
    if (u === 'roll' || u === 'rolls') return 'roll';
    if (u === 'dozen' || u === 'dozens') return 'dozen';
    if (/^(bags?|boxes?|packs?|packets?|jars?|tubs?|bottles?|cartons?|bunches?|three-packs?)$/.test(u)) return 'pack';
    return '';
  }
  // Pull amounts out of a list quantity such as "1 1/2 lb" or "2 bags (about 14 oz each)".
  // A range keeps the low number. Cups, cloves, and "qty: confirm" do not invent a package count.
  function parsePurchase(text) {
    const pieces = [];
    let packs = 0;
    let raw = String(text || '').toLowerCase().replace(/about/g, ' ').replace(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/g, '$1');
    raw = raw.replace(/\s+/g, ' ').trim();
    if (!raw || raw === 'qty: confirm') return { pieces: pieces, packs: 0 };
    const re = /(\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:\.\d+)?)\s*(fl\.?\s*oz|ounces?|oz|lbs?|pounds?|pints?|pt|ct|counts?|dozens?|grams?|g|ml|rolls?|bags?|boxes?|packs?|packets?|jars?|tubs?|bottles?|cartons?|bunches?|three-packs?)/g;
    let match;
    const hits = [];
    while ((match = re.exec(raw))) hits.push({ value: mixedValue(match[1]), unit: unitCode(match[2].replace(/\s+/g, ' ')), index: match.index, length: match[0].length });
    let eachPiece = null;
    hits.forEach(function (hit) {
      if (!(hit.value > 0)) return;
      const after = raw.slice(hit.index + hit.length, hit.index + hit.length + 8);
      const each = /^\s*each\b/.test(after);
      if (hit.unit === 'pack') { packs += hit.value; return; }
      if (hit.unit === 'dozen') { pieces.push({ basis: 'count', qty: hit.value * 12, each: each }); return; }
      if (!hit.unit) return;
      const measured = toBasis(hit.unit, hit.value, false);
      if (measured) pieces.push({ basis: measured.basis, qty: measured.qty, each: each });
    });
    if (packs > 0) {
      pieces.forEach(function (piece) {
        if (piece.each) piece.qty *= packs;
      });
      if (pieces.some(function (piece) { return piece.each; })) packs = 0;
    }
    if (!pieces.length && !packs) {
      const lead = /^(\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:\.\d+)?)\s*$/.exec(raw);
      if (lead) packs = mixedValue(lead[1]) || 0;
    }
    return { pieces: pieces, packs: packs };
  }
  function packagePay(option, asOf, doc) {
    if (!option) return null;
    if (asOf && doc) return currentPay(option, asOf, doc);
    return typeof option.price === 'number' && option.price > 0 ? option.price : null;
  }
  // One line's guesstimate: the deal price of the chosen package, times the list quantity when the units match.
  function estimateOption(row, asOf, doc) {
    const option = row && row.info && row.info.option;
    if (packagePay(option, asOf, doc) != null) return option;
    const from = row && row.info && row.info.priceFrom;
    if (from && packagePay(from.option, asOf, doc) != null) return from.option;
    return option;
  }
  function lineEstimate(row, asOf, doc) {
    const option = estimateOption(row, asOf, doc);
    const pay = packagePay(option, asOf, doc);
    if (pay == null) return null;
    const pack = measureOf(option && option.size);
    const parsed = parsePurchase(row && row.qty);
    if (pack && pack.qty > 0 && parsed.pieces.length) {
      let qty = 0;
      parsed.pieces.forEach(function (piece) { if (piece.basis === pack.basis) qty += piece.qty; });
      if (qty > 0) return pay / pack.qty * qty;
    }
    if (parsed.packs > 0) return pay * parsed.packs;
    return pay;
  }
  function emptyTally(id) {
    return { id: id, count: 0, open: 0, amount: 0, left: 0, priced: 0, missing: 0, missingOpen: 0, borrowed: 0 };
  }
  function roundMoney(n) { return Math.round(n * 100) / 100; }
  function addLine(tally, row, asOf, doc, checked) {
    const done = !!(checked && row && row.checkKey && checked[row.checkKey]);
    tally.count += 1;
    if (!done) tally.open += 1;
    const cost = lineEstimate(row, asOf, doc);
    const borrowed = !!(row && row.info && row.info.priceFrom) && packagePay(row.info.option, asOf, doc) == null && cost != null;
    if (cost == null) {
      tally.missing += 1;
      if (!done) tally.missingOpen += 1;
    } else {
      tally.amount += cost;
      tally.priced += 1;
      if (borrowed) tally.borrowed += 1;
      if (!done) tally.left += cost;
    }
  }
  function finishTally(tally) {
    tally.amount = roundMoney(tally.amount);
    tally.left = roundMoney(tally.left);
    return tally;
  }
  function rowsCost(rows, asOf, doc, checked) {
    if (asOf && typeof asOf === 'object') {
      const opt = asOf;
      asOf = opt.asOf;
      doc = opt.doc;
      checked = opt.checked;
    }
    const tally = emptyTally('all');
    (rows || []).forEach(function (row) { addLine(tally, row, asOf, doc, checked); });
    return finishTally(tally);
  }
  function storeTallies(rows, storeOrder, asOf, doc, checked) {
    if (asOf && typeof asOf === 'object') {
      const opt = asOf;
      asOf = opt.asOf;
      doc = opt.doc;
      checked = opt.checked;
    }
    const by = {};
    (rows || []).forEach(function (row) {
      const id = assignedStore(row);
      if (!id) return;
      if (!by[id]) by[id] = emptyTally(id);
      addLine(by[id], row, asOf, doc, checked);
    });
    const order = Array.isArray(storeOrder) ? storeOrder.slice() : [];
    Object.keys(by).forEach(function (id) { if (order.indexOf(id) === -1) order.push(id); });
    return order.filter(function (id) { return by[id] && by[id].count; }).map(function (id) {
      const tally = by[id];
      return finishTally(tally);
    });
  }
  function chosenStoreFilter(saved, tallies) {
    if (saved && saved !== 'all' && (tallies || []).some(function (t) { return t.id === saved; })) return saved;
    return 'all';
  }
  function rowsForStore(rows, storeId) {
    if (!storeId || storeId === 'all') return rows || [];
    return (rows || []).filter(function (row) { return assignedStore(row) === storeId; });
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
    emptyPicks: emptyPicks, readPicks: readPicks, adoptLegacyPicks: adoptLegacyPicks, shoppingDate: shoppingDate,
    entryOf: entryOf, defaultOption: defaultOption, chosenOption: chosenOption, sameBrand: sameBrand, priceChoice: priceChoice,
    dealState: dealState, dealLabel: dealLabel, liveDeal: liveDeal, dealsFor: dealsFor, shortDate: shortDate, money: money,
    storeAsOf: storeAsOf, latestStoreAsOf: latestStoreAsOf, storesAbout: storesAbout, nextRefreshDate: nextRefreshDate, offersOf: offersOf, liveOffers: liveOffers,
    locate: locate, whereText: whereText, describe: describe, groupByLocation: groupByLocation, storesCarrying: storesCarrying,
    assignedStore: assignedStore, storeTallies: storeTallies, chosenStoreFilter: chosenStoreFilter, rowsForStore: rowsForStore, lineEstimate: lineEstimate, rowsCost: rowsCost,
    placeAtStore: placeAtStore,
    occasionallyEntries: occasionallyEntries, interestingFor: interestingFor, plainText: plainText
  };
});
