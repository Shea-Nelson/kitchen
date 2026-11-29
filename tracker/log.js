/* Pure logic for the food and exercise tracker.
   Classic script in the browser (window.KitchenTracker) and CommonJS in tests.
   This file has no meals, photos, or measurements. The page reads those from a
   private folder the owner opens. Nothing here is uploaded. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.KitchenTracker = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SCHEMA = 'kitchen.tracker';
  const SCHEMA_VERSION = 1;
  const BASELINE_KCAL = 1800;
  const PEOPLE = ['shea', 'nicole'];
  const PERSON_LABEL = { shea: 'Shea', nicole: 'Nicole' };
  const COMPLETENESS = ['full', 'most', 'partial', 'none'];
  const KETOSIS = ['likely in', 'borderline', 'likely out', 'too incomplete', 'not logged'];
  const BASIS = ['label', 'typical'];
  const ITEM_STATUS = ['eaten', 'planned'];
  const MEALS = ['breakfast', 'lunch', 'dinner', 'snack', 'other'];
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DOWS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MAX_TEXT = 1500000;
  const MAX_DAYS = 800;
  const MAX_ITEMS = 40;
  const MAX_EXERCISE = 12;

  function isDate(iso) {
    if (typeof iso !== 'string' || !DATE_RE.test(iso)) return false;
    const p = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return dt.getUTCFullYear() === p[0] && dt.getUTCMonth() === p[1] - 1 && dt.getUTCDate() === p[2];
  }

  function parts(iso) {
    const p = iso.split('-').map(Number);
    return { y: p[0], m: p[1], d: p[2], dow: new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay() };
  }

  function addDays(iso, n) {
    const p = parts(iso);
    const dt = new Date(Date.UTC(p.y, p.m - 1, p.d + n));
    return dt.toISOString().slice(0, 10);
  }

  function sundayOf(iso) {
    return addDays(iso, -parts(iso).dow);
  }

  function weekDates(sundayIso) {
    const dates = [];
    for (let i = 0; i < 7; i++) dates.push(addDays(sundayIso, i));
    return dates;
  }

  function dayLabel(iso) {
    const p = parts(iso);
    return DOWS[p.dow] + ' ' + MONTHS[p.m - 1] + ' ' + p.d;
  }

  function shortLabel(iso) {
    const p = parts(iso);
    return MONTHS[p.m - 1] + ' ' + p.d;
  }

  function monthCells(ym) {
    const p = ym.split('-').map(Number);
    const firstDow = new Date(Date.UTC(p[0], p[1] - 1, 1)).getUTCDay();
    const count = new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
    const cells = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= count; d++) {
      cells.push(p[0] + '-' + String(p[1]).padStart(2, '0') + '-' + String(d).padStart(2, '0'));
    }
    while (cells.length % 7) cells.push(null);
    return cells;
  }

  function monthsIn(days) {
    if (!days.length) return [];
    const start = days[0].date.slice(0, 7);
    const end = days[days.length - 1].date.slice(0, 7);
    const out = [];
    let y = Number(start.slice(0, 4));
    let m = Number(start.slice(5, 7));
    const endY = Number(end.slice(0, 4));
    const endM = Number(end.slice(5, 7));
    while (y < endY || (y === endY && m <= endM)) {
      out.push(y + '-' + String(m).padStart(2, '0'));
      m += 1;
      if (m === 13) { m = 1; y += 1; }
    }
    return out;
  }

  function monthLabel(ym) {
    const p = ym.split('-').map(Number);
    return MONTHS[p[1] - 1] + ' ' + p[0];
  }

  function photoFileName(value) {
    if (value == null || value === '') return null;
    if (typeof value !== 'string') return null;
    const s = value.trim();
    if (!s || /^(https?:|blob:|data:)/i.test(s)) return null;
    if (s.indexOf('..') !== -1 || s.indexOf('\\') !== -1 || s.charAt(0) === '/') return null;
    const base = s.split('/').pop();
    if (!/^[A-Za-z0-9][A-Za-z0-9._ -]{0,120}\.(jpe?g|png|webp|gif|heic|heif)$/i.test(base)) return null;
    return base;
  }

  function fmtNum(n) {
    if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
    const r = Math.round(n * 10) / 10;
    return String(r);
  }

  function fmtInt(n) {
    if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
    return String(Math.round(n));
  }

  function fail(errors) {
    return { ok: false, errors: errors, log: null };
  }

  function str(value, max, errors, path, required) {
    if (value == null || value === '') {
      if (required) errors.push(path + ' is missing');
      return '';
    }
    if (typeof value !== 'string') {
      errors.push(path + ' must be text');
      return '';
    }
    const clean = value.replace(/\s+/g, ' ').trim();
    if (clean.length > max) errors.push(path + ' is too long');
    return clean.slice(0, max);
  }

  function num(value, max, errors, path) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) {
      errors.push(path + ' must be a number from 0 to ' + max);
      return 0;
    }
    return value;
  }

  function numOrNull(value, max, errors, path) {
    if (value == null || value === '') return null;
    return num(value, max, errors, path);
  }

  function oneOf(value, allowed, errors, path) {
    if (allowed.indexOf(value) === -1) {
      errors.push(path + ' is not a recognized value');
      return allowed[0];
    }
    return value;
  }

  function parseItem(raw, errors, path) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(path + ' must be an object');
      return null;
    }
    const item = {
      time: str(raw.time, 80, errors, path + '.time', false),
      meal: raw.meal == null || raw.meal === '' ? '' : oneOf(raw.meal, MEALS, errors, path + '.meal'),
      name: str(raw.name, 160, errors, path + '.name', true),
      portion: str(raw.portion, 200, errors, path + '.portion', false),
      kcal: num(raw.kcal, 20000, errors, path + '.kcal'),
      protein: num(raw.protein, 2000, errors, path + '.protein'),
      fat: num(raw.fat, 2000, errors, path + '.fat'),
      carbs: num(raw.carbs, 2000, errors, path + '.carbs'),
      netCarbs: num(raw.netCarbs, 2000, errors, path + '.netCarbs'),
      basis: oneOf(raw.basis, BASIS, errors, path + '.basis'),
      status: oneOf(raw.status, ITEM_STATUS, errors, path + '.status'),
      photo: null
    };
    if (raw.photo != null && raw.photo !== '') {
      const photo = photoFileName(raw.photo);
      if (!photo) errors.push(path + '.photo must be a file name in the private photos folder, not a web address');
      else item.photo = photo;
    }
    return item;
  }

  function parseExercise(raw, errors, path) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(path + ' must be an object');
      return null;
    }
    return {
      kind: str(raw.kind, 40, errors, path + '.kind', true),
      detail: str(raw.detail, 300, errors, path + '.detail', false),
      durationMin: numOrNull(raw.durationMin, 1440, errors, path + '.durationMin'),
      kcal: numOrNull(raw.kcal, 20000, errors, path + '.kcal'),
      basis: str(raw.basis, 200, errors, path + '.basis', false)
    };
  }

  function parseTotals(raw, errors, path) {
    if (raw == null) return null;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(path + ' must be an object');
      return null;
    }
    return {
      kcal: num(raw.kcal, 20000, errors, path + '.kcal'),
      protein: num(raw.protein, 2000, errors, path + '.protein'),
      fat: num(raw.fat, 2000, errors, path + '.fat'),
      carbs: num(raw.carbs, 2000, errors, path + '.carbs'),
      netCarbs: num(raw.netCarbs, 2000, errors, path + '.netCarbs')
    };
  }

  function parseDay(raw, errors, path) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(path + ' must be an object');
      return null;
    }
    if (!isDate(raw.date)) errors.push(path + '.date must be YYYY-MM-DD');
    const day = {
      date: isDate(raw.date) ? raw.date : '1970-01-01',
      completeness: oneOf(raw.completeness, COMPLETENESS, errors, path + '.completeness'),
      items: [],
      exercise: [],
      exerciseNote: str(raw.exerciseNote, 400, errors, path + '.exerciseNote', false),
      steps: numOrNull(raw.steps, 200000, errors, path + '.steps'),
      stepsNote: str(raw.stepsNote, 200, errors, path + '.stepsNote', false),
      totals: parseTotals(raw.totals, errors, path + '.totals'),
      ketosis: null
    };
    const items = raw.items == null ? [] : raw.items;
    if (!Array.isArray(items)) errors.push(path + '.items must be a list');
    else if (items.length > MAX_ITEMS) errors.push(path + ' has too many foods');
    else items.forEach(function (item, i) {
      const parsed = parseItem(item, errors, path + '.items[' + i + ']');
      if (parsed) day.items.push(parsed);
    });
    const exercise = raw.exercise == null ? [] : raw.exercise;
    if (!Array.isArray(exercise)) errors.push(path + '.exercise must be a list');
    else if (exercise.length > MAX_EXERCISE) errors.push(path + ' has too much exercise');
    else exercise.forEach(function (row, i) {
      const parsed = parseExercise(row, errors, path + '.exercise[' + i + ']');
      if (parsed) day.exercise.push(parsed);
    });
    if (raw.ketosis != null) {
      if (!raw.ketosis || typeof raw.ketosis !== 'object' || Array.isArray(raw.ketosis)) {
        errors.push(path + '.ketosis must be an object');
      } else {
        day.ketosis = {
          status: oneOf(raw.ketosis.status, KETOSIS, errors, path + '.ketosis.status'),
          note: str(raw.ketosis.note, 600, errors, path + '.ketosis.note', false)
        };
      }
    }
    return day;
  }

  function parsePerson(raw, errors, id) {
    const path = 'people.' + id;
    if (raw == null) return { days: [] };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(path + ' must be an object');
      return { days: [] };
    }
    const days = raw.days == null ? [] : raw.days;
    const parsed = [];
    if (!Array.isArray(days)) errors.push(path + '.days must be a list');
    else if (days.length > MAX_DAYS) errors.push(path + ' has too many days');
    else days.forEach(function (day, i) {
      const one = parseDay(day, errors, path + '.days[' + i + ']');
      if (one) parsed.push(one);
    });
    parsed.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    const seen = {};
    parsed.forEach(function (day) {
      if (seen[day.date]) errors.push(path + ' has two entries for ' + day.date);
      seen[day.date] = true;
    });
    return { days: parsed };
  }

  function parseLedger(input) {
    let text = '';
    let raw = input;
    if (typeof input === 'string') {
      text = input;
      if (text.length > MAX_TEXT) return fail(['This file is too large to be a tracker log.']);
      if (/data:image|;base64,/i.test(text)) {
        return fail(['The log contains an embedded image. Put pictures in the private photos folder, not in the file.']);
      }
      try { raw = JSON.parse(text); } catch (e) { return fail(['This file is not JSON.']); }
    } else if (raw && typeof raw === 'object') {
      try { text = JSON.stringify(raw); } catch (e) { return fail(['This log could not be read.']); }
      if (/data:image|;base64,/i.test(text)) {
        return fail(['The log contains an embedded image. Put pictures in the private photos folder, not in the file.']);
      }
    }
    const errors = [];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail(['The log must be a JSON object.']);
    if (raw.schema !== SCHEMA) errors.push('schema must be kitchen.tracker');
    if (raw.schemaVersion !== SCHEMA_VERSION) errors.push('schemaVersion must be 1');
    Object.keys(raw).forEach(function (key) {
      if (['schema', 'schemaVersion', 'updated', 'note', 'people'].indexOf(key) === -1) {
        errors.push('Unknown field "' + key.slice(0, 40) + '"');
      }
    });
    const people = raw.people;
    if (!people || typeof people !== 'object' || Array.isArray(people)) {
      errors.push('people must be an object');
    } else {
      Object.keys(people).forEach(function (id) {
        if (PEOPLE.indexOf(id) === -1) errors.push('Only shea and nicole belong in this log');
      });
    }
    const log = {
      schema: SCHEMA,
      schemaVersion: SCHEMA_VERSION,
      updated: str(raw.updated, 80, errors, 'updated', false),
      note: str(raw.note, 300, errors, 'note', false),
      people: {
        shea: parsePerson(people && people.shea, errors, 'shea'),
        nicole: parsePerson(people && people.nicole, errors, 'nicole')
      }
    };
    if (errors.length) return fail(errors.slice(0, 12));
    return { ok: true, errors: [], log: log };
  }

  function dayTotals(day) {
    const eaten = (day.items || []).filter(function (item) { return item.status === 'eaten'; });
    if (eaten.length) {
      return eaten.reduce(function (sum, item) {
        sum.kcal += item.kcal;
        sum.protein += item.protein;
        sum.fat += item.fat;
        sum.carbs += item.carbs;
        sum.netCarbs += item.netCarbs;
        return sum;
      }, { kcal: 0, protein: 0, fat: 0, carbs: 0, netCarbs: 0 });
    }
    if (day.totals) {
      return {
        kcal: day.totals.kcal,
        protein: day.totals.protein,
        fat: day.totals.fat,
        carbs: day.totals.carbs,
        netCarbs: day.totals.netCarbs
      };
    }
    return { kcal: 0, protein: 0, fat: 0, carbs: 0, netCarbs: 0 };
  }

  function foodLogged(day) {
    if (!day || day.completeness === 'none') return false;
    if ((day.items || []).some(function (item) { return item.status === 'eaten'; })) return true;
    return !!day.totals;
  }

  function ketosisEstimate(day) {
    const totals = dayTotals(day);
    const net = Math.round(totals.netCarbs);
    if (!foodLogged(day)) {
      return { status: 'not logged', note: 'No food logged. Nothing to estimate.', source: 'page' };
    }
    if (day.completeness === 'partial') {
      let note = 'Only part of the day was logged (about ' + net + ' g net carbs in what was written down). Too incomplete to judge.';
      if (net > 50) note += ' The logged part is already above the usual keto range.';
      return { status: 'too incomplete', note: note, source: 'page' };
    }
    let status;
    let note;
    if (totals.netCarbs > 50) {
      status = 'likely out';
      note = 'About ' + net + ' g net carbs from logged food, above the usual keto range of roughly 20–50 g. Likely not in ketosis that day.';
    } else if (totals.netCarbs >= 30) {
      status = 'borderline';
      note = 'About ' + net + ' g net carbs from logged food, toward the top of the usual 20–50 g keto range. Ketosis is possible but uncertain.';
    } else {
      status = 'likely in';
      note = 'About ' + net + ' g net carbs from logged food, inside the usual keto range. Likely stayed in ketosis.';
    }
    if (day.completeness === 'most') note += ' A main meal was not logged, so the real total may be higher.';
    return { status: status, note: note, source: 'page' };
  }

  function resolvedKetosis(day) {
    const estimate = ketosisEstimate(day);
    if (day.ketosis && KETOSIS.indexOf(day.ketosis.status) !== -1) {
      return {
        status: day.ketosis.status,
        note: day.ketosis.note || estimate.note,
        source: 'log'
      };
    }
    return estimate;
  }

  function exerciseDuration(day) {
    let total = 0;
    let any = false;
    const rows = day && day.exercise || [];
    rows.forEach(function (row) {
      if (typeof row.durationMin === 'number' && Number.isFinite(row.durationMin)) {
        any = true;
        total += row.durationMin;
      }
    });
    return any ? total : null;
  }

  function exerciseBurn(day) {
    let total = 0;
    let any = false;
    const rows = day && day.exercise || [];
    rows.forEach(function (row) {
      if (typeof row.durationMin !== 'number' || !Number.isFinite(row.durationMin)) return;
      if (typeof row.kcal !== 'number' || !Number.isFinite(row.kcal)) return;
      any = true;
      total += row.kcal;
    });
    return any ? total : null;
  }

  function medianValue(values) {
    const sorted = values.slice().sort(function (a, b) { return a - b; });
    const mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2) return sorted[mid];
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function extremePoint(points, direction) {
    let best = points[0].value;
    points.forEach(function (point) {
      if (direction === 'high' ? point.value > best : point.value < best) best = point.value;
    });
    const dates = [];
    points.forEach(function (point) {
      if (point.value === best) dates.push(point.date);
    });
    dates.sort();
    return { value: best, dates: dates };
  }

  function measureStats(points) {
    if (!points.length) {
      return { days: 0, sum: null, average: null, median: null, highest: null, lowest: null };
    }
    const values = points.map(function (point) { return point.value; });
    const sum = values.reduce(function (total, value) { return total + value; }, 0);
    return {
      days: points.length,
      sum: sum,
      average: sum / values.length,
      median: medianValue(values),
      highest: extremePoint(points, 'high'),
      lowest: extremePoint(points, 'low')
    };
  }

  function exerciseSummary(days) {
    const durationPoints = [];
    const burnPoints = [];
    let loggedDays = 0;
    (days || []).forEach(function (day) {
      if (!day) return;
      if (day.exercise && day.exercise.length) loggedDays += 1;
      const duration = exerciseDuration(day);
      const burn = exerciseBurn(day);
      if (duration != null) durationPoints.push({ date: day.date, value: duration });
      if (burn != null) burnPoints.push({ date: day.date, value: burn });
    });
    return {
      loggedDays: loggedDays,
      duration: measureStats(durationPoints),
      burn: measureStats(burnPoints)
    };
  }

  function chartDays(days, mode) {
    return (days || []).filter(function (day) {
      if (!foodLogged(day)) return false;
      if (mode === 'fuller') return day.completeness === 'full' || day.completeness === 'most';
      return true;
    });
  }

  function chartFrame(values, baseline) {
    const peak = (values || []).reduce(function (max, value) {
      return value > max ? value : max;
    }, 0);
    const top = Math.max(peak, baseline || 0, 0);
    const padded = top === 0 ? 1 : top * 1.05;
    const exp = Math.pow(10, Math.floor(Math.log10(padded)));
    const fraction = padded / exp;
    const buckets = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    let nice = 10;
    for (let i = 0; i < buckets.length; i++) {
      if (buckets[i] >= fraction - 1e-9) { nice = buckets[i]; break; }
    }
    return {
      ceiling: nice * exp,
      baseline: baseline == null ? null : baseline
    };
  }

  function photoNames(log) {
    const names = [];
    if (!log) return names;
    PEOPLE.forEach(function (id) {
      const days = log.people[id] && log.people[id].days || [];
      days.forEach(function (day) {
        day.items.forEach(function (item) {
          if (item.photo) names.push(item.photo);
        });
      });
    });
    return names;
  }

  function findDay(days, iso) {
    for (let i = 0; i < days.length; i++) if (days[i].date === iso) return days[i];
    return null;
  }

  function emptyPeriod() {
    return { loggedDays: 0, kcal: null, protein: null, fat: null, carbs: null, netCarbs: null };
  }

  function personPeriod(days, view, iso) {
    const list = days || [];
    if (!isDate(iso)) return emptyPeriod();
    let dates;
    if (view === 'week') dates = weekDates(sundayOf(iso));
    else if (view === 'month') dates = monthCells(iso.slice(0, 7)).filter(function (date) { return !!date; });
    else dates = [iso];
    const logged = [];
    dates.forEach(function (date) {
      const day = findDay(list, date);
      if (day && foodLogged(day)) logged.push(day);
    });
    if (!logged.length) return emptyPeriod();
    const totals = logged.reduce(function (sum, day) {
      const one = dayTotals(day);
      sum.kcal += one.kcal;
      sum.protein += one.protein;
      sum.fat += one.fat;
      sum.carbs += one.carbs;
      sum.netCarbs += one.netCarbs;
      return sum;
    }, { kcal: 0, protein: 0, fat: 0, carbs: 0, netCarbs: 0 });
    return {
      loggedDays: logged.length,
      kcal: totals.kcal,
      protein: totals.protein,
      fat: totals.fat,
      carbs: totals.carbs,
      netCarbs: totals.netCarbs
    };
  }

  const KETOSIS_LABEL = {
    'likely in': 'Likely in ketosis',
    borderline: 'Borderline',
    'likely out': 'Likely out of ketosis',
    'too incomplete': 'Too incomplete to judge',
    'not logged': 'Not logged'
  };

  const COMPLETENESS_LABEL = {
    full: 'Breakfast, lunch, and dinner logged',
    most: 'Two main meals logged',
    partial: 'Partial day',
    none: 'No food logged'
  };

  return {
    SCHEMA: SCHEMA,
    SCHEMA_VERSION: SCHEMA_VERSION,
    BASELINE_KCAL: BASELINE_KCAL,
    PEOPLE: PEOPLE,
    PERSON_LABEL: PERSON_LABEL,
    COMPLETENESS: COMPLETENESS,
    KETOSIS: KETOSIS,
    KETOSIS_LABEL: KETOSIS_LABEL,
    COMPLETENESS_LABEL: COMPLETENESS_LABEL,
    DOWS: DOWS,
    parseLedger: parseLedger,
    dayTotals: dayTotals,
    foodLogged: foodLogged,
    ketosisEstimate: ketosisEstimate,
    resolvedKetosis: resolvedKetosis,
    exerciseDuration: exerciseDuration,
    exerciseBurn: exerciseBurn,
    exerciseSummary: exerciseSummary,
    chartDays: chartDays,
    chartFrame: chartFrame,
    addDays: addDays,
    sundayOf: sundayOf,
    weekDates: weekDates,
    dayLabel: dayLabel,
    shortLabel: shortLabel,
    monthCells: monthCells,
    monthsIn: monthsIn,
    monthLabel: monthLabel,
    photoFileName: photoFileName,
    photoNames: photoNames,
    findDay: findDay,
    personPeriod: personPeriod,
    fmtNum: fmtNum,
    fmtInt: fmtInt
  };
});
