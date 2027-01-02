/* Shared BOGO and multi-buy parsers for Shopping and Price Watcher.
   Classic script in the browser (window.KitchenDeals) and CommonJS in tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KitchenDeals = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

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

  return { bogoFactor: bogoFactor, multiEach: multiEach };
});
