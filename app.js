(() => {
  'use strict';

  /* ========================================================================
     1. Utilities & Formatting (Indonesian Rupiah + Tabular Numbers)
     ======================================================================== */

  const fmtDots = (n) => Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  const fmtRp = (n) => {
    const sign = n < 0 ? '-' : '';
    return `${sign}Rp ${fmtDots(n)}`;
  };

  const fmtShortRp = (n) => {
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    if (abs >= 1_000_000) {
      const val = (abs / 1_000_000).toFixed(abs % 1_000_000 === 0 ? 0 : 2).replace(/\.?0+$/, '').replace('.', ',');
      return `${sign}${val}jt`;
    }
    if (abs >= 1_000) {
      const val = Math.round(abs / 1_000);
      return `${sign}${val}k`;
    }
    return `${sign}${abs}`;
  };

  const hexToRgba = (hex, alpha) => {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };

  const escapeHtml = (str) =>
    String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  /* ========================================================================
     2. Pixel-Exact Bayer Dither Bar Renderer (port of app_dither_bar.dart)
     ======================================================================== */

  const DITHER_ROWS = [0, 3, 6];
  const DITHER_TRANSITION = [
    [2, [0.95, 0.95, 0.95]],
    [6, [0.72, null, 0.72]],
    [10, [null, 0.72, 0.45]],
    [14, [0.45, null, null]],
    [18, [null, 0.24, null]],
  ];
  const DOT_TRACK = '#34343A';
  const INK_PRIMARY = '#F0ECE4';

  function drawBayerBar(canvas) {
    if (!canvas) return;
    const width = Math.floor(canvas.getBoundingClientRect().width);
    if (width <= 0) return;

    const fraction = Math.max(0, Math.min(1, parseFloat(canvas.dataset.fraction || '0')));
    const color = canvas.dataset.color || '#FFD65A';
    const hasMarker = canvas.dataset.marker !== undefined && canvas.dataset.marker !== '';
    const marker = hasMarker ? Math.max(0, Math.min(1, parseFloat(canvas.dataset.marker))) : null;

    const cssHeight = hasMarker ? 12 : 8;
    const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));

    canvas.width = width * dpr;
    canvas.height = cssHeight * dpr;
    canvas.style.height = `${cssHeight}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, cssHeight);

    const yOffset = hasMarker ? 2 : 0;
    const rawPx = fraction * width;
    const solid = Math.min(Math.round(rawPx / 4) * 4, width);

    if (solid > 0) {
      ctx.fillStyle = color;
      ctx.fillRect(0, yOffset, solid, 8);
    }

    for (const [offset, opacities] of DITHER_TRANSITION) {
      const x = solid + offset;
      if (x >= width) continue;
      const w = Math.min(2, width - x);
      for (let i = 0; i < DITHER_ROWS.length; i++) {
        const op = opacities[i];
        ctx.fillStyle = op === null ? DOT_TRACK : hexToRgba(color, op);
        ctx.fillRect(x, yOffset + DITHER_ROWS[i], w, 2);
      }
    }

    ctx.fillStyle = DOT_TRACK;
    for (let x = solid + 22; x < width; x += 4) {
      const w = Math.min(2, width - x);
      for (const y of DITHER_ROWS) {
        ctx.fillRect(x, yOffset + y, w, 2);
      }
    }

    if (marker !== null) {
      const markerX = Math.max(0, Math.min(width - 2, Math.round(marker * width - 1)));
      ctx.fillStyle = INK_PRIMARY;
      ctx.fillRect(markerX, 0, 2, 12);
    }
  }

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function animateBayerBar(canvas, duration = 560) {
    if (!canvas) return;
    const target = Math.max(0, Math.min(1, parseFloat(canvas.dataset.fraction || '0')));
    if (prefersReducedMotion() || target <= 0) {
      drawBayerBar(canvas);
      return;
    }
    if (canvas._animId) cancelAnimationFrame(canvas._animId);
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      // Exponential ease-out matching cubic-bezier(0.16, 1, 0.3, 1)
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      canvas.dataset.fraction = (target * eased).toFixed(4);
      drawBayerBar(canvas);
      if (t < 1) {
        canvas._animId = requestAnimationFrame(step);
      } else {
        canvas.dataset.fraction = target.toFixed(4);
        drawBayerBar(canvas);
        canvas._animId = null;
      }
    };
    canvas._animId = requestAnimationFrame(step);
  }

  function animateNumberTick(el, targetVal, formatter, duration = 560) {
    if (!el) return;
    if (prefersReducedMotion()) {
      el.textContent = formatter(targetVal);
      return;
    }
    if (el._tickId) cancelAnimationFrame(el._tickId);
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      el.textContent = formatter(Math.round(targetVal * eased));
      if (t < 1) {
        el._tickId = requestAnimationFrame(step);
      } else {
        el.textContent = formatter(targetVal);
        el._tickId = null;
      }
    };
    el._tickId = requestAnimationFrame(step);
  }

  function redrawAllBayerBars() {
    document.querySelectorAll('canvas.bayer-bar').forEach(drawBayerBar);
  }

  const barObserver = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver((entries) => {
        for (const entry of entries) drawBayerBar(entry.target);
      })
    : null;

  function observeBayerBars() {
    document.querySelectorAll('canvas.bayer-bar').forEach((canvas) => {
      drawBayerBar(canvas);
      if (barObserver) barObserver.observe(canvas);
    });
  }

  /* ========================================================================
     3. Shared Live Demo Ledger State (connects Capture <-> Home Specimen)
     ======================================================================== */

  const ACCOUNTS = [
    { key: 'bca', label: 'BCA', chip: 'chip-bca', color: '#7FB0E8' },
    { key: 'jago', label: 'Bank Jago', chip: 'chip-jago', color: '#E8C068' },
    { key: 'gopay', label: 'GoPay', chip: 'chip-gopay', color: '#74C9D6' },
    { key: 'dana', label: 'DANA', chip: 'chip-dana', color: '#7BB8F5' },
    { key: 'cash', label: 'Cash', chip: 'chip-cash', color: '#8FD08A' },
  ];

  const EXPENSE_CATEGORIES = [
    { name: 'Meal', chip: 'chip-meal', color: '#E8957B' },
    { name: 'Coffee', chip: 'chip-coffee', color: '#C99E8E' },
    { name: 'Groceries', chip: 'chip-groceries', color: '#A8C98F' },
    { name: 'Transport', chip: 'chip-transport', color: '#9BB8D4' },
    { name: 'Housing', chip: 'chip-housing', color: '#D4A39A' },
  ];

  const INCOME_CATEGORIES = [
    { name: 'Salary', chip: 'chip-salary', color: '#9BC287' },
    { name: 'Freelance', chip: 'chip-jago', color: '#E8C068' },
    { name: 'Bonus', chip: 'chip-cash', color: '#8FD08A' },
  ];

  const ALL_CATEGORIES = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];

  const categoryMemory = new Map([
    ['expense:kopi', 'Coffee'],
    ['expense:coffee', 'Coffee'],
    ['expense:americano', 'Coffee'],
    ['expense:latte', 'Coffee'],
    ['expense:ramen', 'Meal'],
    ['expense:bakso', 'Meal'],
    ['expense:mie ayam', 'Meal'],
    ['expense:soto', 'Meal'],
    ['expense:grab', 'Transport'],
    ['expense:gojek', 'Transport'],
    ['expense:mrt', 'Transport'],
    ['expense:parkir', 'Transport'],
    ['expense:supermarket', 'Groceries'],
    ['expense:indomaret', 'Groceries'],
    ['expense:kos', 'Housing'],
    ['expense:listrik', 'Housing'],
    ['income:gaji', 'Salary'],
    ['income:salary', 'Salary'],
    ['income:bonus', 'Bonus'],
    ['income:freelance', 'Freelance'],
  ]);

  const homeState = {
    salaryAmount: 12_500_000,
    incomeTotal: 12_500_000,
    expenseTotal: 4_982_000,
    savingsTarget: 1_000_000,
    daysLeft: 18,
    privacyHidden: false,
    recent: [
      { title: 'Ramen', date: '12/06', category: 'Meal', account: 'DANA', color: '#E8957B', amount: -67_000, kind: 'expense' },
      { title: 'Kopi', date: '11/06', category: 'Coffee', account: 'GoPay', color: '#C99E8E', amount: -18_000, kind: 'expense' },
      { title: 'Nasi uduk', date: '11/06', category: 'Meal', account: 'Cash', color: '#E8957B', amount: -25_000, kind: 'expense' },
    ],
  };

  function getCategoryMeta(name) {
    return ALL_CATEGORIES.find((c) => c.name.toLowerCase() === String(name || '').toLowerCase()) || {
      name: name || 'Other',
      chip: 'chip-default',
      color: '#B0A898',
    };
  }

  function getAccountMeta(token) {
    const clean = String(token || '').toLowerCase().trim();
    return ACCOUNTS.find((a) => a.key === clean || a.label.toLowerCase() === clean);
  }

  function renderHomeSpecimen() {
    const poolBase = Math.max(homeState.salaryAmount, homeState.incomeTotal);
    const remaining = Math.max(0, poolBase - homeState.savingsTarget - homeState.expenseTotal);
    const daily = Math.round(remaining / homeState.daysLeft);
    // In allowance_hero_card.dart, the Home Bayer bar tracks period elapsed (Day 13 / 30).
    const elapsedFraction = 13 / 30;

    const mask = (text) => (homeState.privacyHidden ? 'Rp ******' : text);

    const allowEl = document.getElementById('home-allowance-val');
    const subEl = document.getElementById('home-allowance-sub');
    const inEl = document.getElementById('home-in-val');
    const outEl = document.getElementById('home-out-val');
    const barEl = document.getElementById('home-allowance-bar');
    const bentoHomeStat = document.getElementById('bento-home-stat');
    const bentoHistStat = document.getElementById('bento-history-stat');

    if (allowEl) allowEl.textContent = mask(fmtRp(daily));
    if (subEl) {
      subEl.textContent = homeState.privacyHidden
        ? `${homeState.daysLeft} days left · Rp ****** left`
        : `${homeState.daysLeft} days left · ${fmtRp(remaining)} left`;
    }
    if (inEl) inEl.textContent = homeState.privacyHidden ? '******' : `+${fmtShortRp(homeState.incomeTotal)}`;
    if (outEl) outEl.textContent = homeState.privacyHidden ? '******' : `-${fmtShortRp(homeState.expenseTotal)}`;
    if (barEl) {
      barEl.dataset.fraction = elapsedFraction.toFixed(3);
      drawBayerBar(barEl);
    }
    if (bentoHomeStat) bentoHomeStat.textContent = `${fmtShortRp(daily)}/day`;
    if (bentoHistStat) bentoHistStat.textContent = `${11 + homeState.recent.length} entries`;

    // Privacy mask on other sensitive nodes
    document.querySelectorAll('#app-specimen [data-sensitive="true"]').forEach((el) => {
      if (['home-allowance-val', 'home-allowance-sub', 'home-in-val', 'home-out-val'].includes(el.id)) return;
      if (!el.dataset.originalText) el.dataset.originalText = el.textContent;
      el.textContent = homeState.privacyHidden ? '******' : el.dataset.originalText;
    });

    // Recent Receipt list (max 3 entries)
    const recentList = document.getElementById('home-recent-list');
    if (recentList) {
      recentList.innerHTML = homeState.recent
        .slice(0, 3)
        .map((tx) => {
          const signed =
            tx.kind === 'transfer'
              ? `→ ${fmtDots(tx.amount)}`
              : tx.amount >= 0
                ? `+${fmtDots(tx.amount)}`
                : `-${fmtDots(tx.amount)}`;
          const displayAmt = homeState.privacyHidden ? '******' : signed;
          return `
            <li class="receipt-row">
              <div class="receipt-main">
                <span class="receipt-title"><i class="sq" style="background:${tx.color}"></i>${escapeHtml(tx.title)} · ${escapeHtml(tx.date)}</span>
                <span class="receipt-sub">${escapeHtml(tx.category)} · ${escapeHtml(tx.account)}</span>
              </div>
              <span class="receipt-amt">${displayAmt}</span>
            </li>
          `;
        })
        .join('');
    }
  }

  /* ========================================================================
     4. Coinsole Line-Entry Parser (faithful to terminal-capture.spec.md)
     ======================================================================== */

  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function parseDateHeader(raw) {
    const trimmed = raw.trim();
    const match = trimmed.match(/^(\d{1,2})(?:\/(\d{1,2})(?:\/(\d{2,4}))?)?$/);
    if (!match) return null;

    const day = parseInt(match[1], 10);
    const month = match[2] ? parseInt(match[2], 10) : 6;
    const yearRaw = match[3] ? parseInt(match[3], 10) : 2026;
    const year = yearRaw < 100 ? 2000 + yearRaw : yearRaw;

    const test = new Date(year, month - 1, day);
    const valid =
      month >= 1 &&
      month <= 12 &&
      test.getFullYear() === year &&
      test.getMonth() === month - 1 &&
      test.getDate() === day;

    const shortDate = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
    const nice = valid ? `${day} ${MONTH_NAMES[month - 1]} '${String(year).slice(-2)}` : 'invalid date';

    return { isDate: true, raw: trimmed, valid, shortDate, nice };
  }

  function parseAmountToken(tok) {
    const clean = tok.toLowerCase().trim();
    // 5jt or 1,5jt or 2.5jt
    const jtMatch = clean.match(/^(\d+(?:[.,]\d+)?)jt$/);
    if (jtMatch) {
      return Math.round(parseFloat(jtMatch[1].replace(',', '.')) * 1_000_000);
    }
    // 18k or 2,5k
    const kMatch = clean.match(/^(\d+(?:[.,]\d+)?)k$/);
    if (kMatch) {
      return Math.round(parseFloat(kMatch[1].replace(',', '.')) * 1_000);
    }
    // 18.500 (thousands separator)
    if (/^\d{1,3}(?:\.\d{3})+$/.test(clean)) {
      return parseInt(clean.replace(/\./g, ''), 10);
    }
    // 2,5 (decimal shorthand -> 2.500)
    if (/^\d+,\d+$/.test(clean)) {
      const val = parseFloat(clean.replace(',', '.'));
      return val < 1000 ? Math.round(val * 1000) : Math.round(val);
    }
    // plain integer: < 1000 multiplies by 1000
    if (/^\d+$/.test(clean)) {
      const val = parseInt(clean, 10);
      return val > 0 && val < 1000 ? val * 1000 : val;
    }
    return null;
  }

  function capitalize(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  let nextLineId = 1;

  function makeLine(raw, overrides = {}) {
    return {
      id: nextLineId++,
      raw,
      categoryOverride: overrides.categoryOverride || null,
      accountOverride: overrides.accountOverride || null,
      toAccountOverride: overrides.toAccountOverride || null,
    };
  }

  function findWordSpans(raw) {
    const spans = [];
    const re = /\S+/g;
    let m;
    while ((m = re.exec(raw)) !== null) {
      spans.push({ text: m[0], start: m.index, end: m.index + m[0].length });
    }
    return spans;
  }

  function parseEntryLine(lineObj, currentDate, lastAccountKey) {
    const raw = lineObj.raw;
    const trimmed = raw.trim();
    if (!trimmed) return { id: lineObj.id, kind: 'empty', raw, highlights: [] };

    const dateHeader = parseDateHeader(trimmed);
    if (dateHeader) {
      return {
        id: lineObj.id,
        kind: 'date',
        ...dateHeader,
        raw,
        issue: dateHeader.valid ? null : 'invalid date',
        highlights: [],
      };
    }

    const wordSpans = findWordSpans(raw);
    const highlights = [];
    let prefix = '';
    let startIdx = 0;

    if (wordSpans[0].text === '+' || wordSpans[0].text === '-') {
      prefix = wordSpans[0].text;
      startIdx = 1;
    } else if (wordSpans[0].text.startsWith('+') && wordSpans[0].text.length > 1) {
      prefix = '+';
    } else if (wordSpans[0].text.startsWith('-') && wordSpans[0].text.length > 1) {
      prefix = '-';
    }

    const firstWordRaw = wordSpans[startIdx];
    const firstAcc = !prefix && firstWordRaw ? getAccountMeta(firstWordRaw.text) : null;

    if (firstAcc) {
      highlights.push({
        start: firstWordRaw.start,
        end: firstWordRaw.end,
        color: firstAcc.color,
        kind: 'account',
        key: firstAcc.key,
        label: firstWordRaw.text,
      });

      const rest = wordSpans.slice(startIdx + 1);
      const arrowIdx = rest.findIndex((w) => w.text === '>' || w.text === '->' || w.text === '→');
      let toAcc = null;
      let toLabel = null;
      let amount = null;
      let adminFee = 0;

      if (arrowIdx !== -1) {
        const afterArrow = rest.slice(arrowIdx + 1);
        for (let i = 0; i < afterArrow.length; i++) {
          const w = afterArrow[i];
          if (w.text.toLowerCase() === 'adm' && afterArrow[i + 1]) {
            const feeVal = parseAmountToken(afterArrow[i + 1].text);
            if (feeVal !== null) adminFee = feeVal;
            i++;
            continue;
          }
          const maybeAcc = getAccountMeta(w.text);
          if (maybeAcc && !toAcc) {
            toAcc = maybeAcc;
            toLabel = w.text;
            highlights.push({
              start: w.start,
              end: w.end,
              color: maybeAcc.color,
              kind: 'toAccount',
              key: maybeAcc.key,
              label: w.text,
            });
            continue;
          }
          const maybeAmt = parseAmountToken(w.text);
          if (maybeAmt !== null && amount === null) {
            amount = maybeAmt;
          }
        }
      } else {
        for (const w of rest) {
          const maybeAmt = parseAmountToken(w.text);
          if (maybeAmt !== null && amount === null) amount = maybeAmt;
        }
      }

      let issue = null;
      if (!toAcc) issue = 'needs target';
      else if (toAcc.key === firstAcc.key) issue = 'same account';
      else if (amount === null) issue = 'no amount';

      return {
        id: lineObj.id,
        kind: 'transfer',
        date: currentDate,
        fromAcc: firstAcc,
        fromLabel: firstWordRaw.text,
        toAcc,
        toLabel,
        amount,
        adminFee,
        ready: !issue,
        issue,
        status: issue || 'transfer',
        raw,
        highlights,
      };
    }

    // Standard Income or Expense
    const type = prefix === '+' ? 'income' : 'expense';
    const allowedCats = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    let explicitAcc = null;
    let explicitAccLabel = null;
    let explicitCat = null;
    let explicitCatLabel = null;
    let amount = null;
    const nameTokens = [];

    for (let i = startIdx; i < wordSpans.length; i++) {
      const w = wordSpans[i];
      let text = w.text;
      let wordStart = w.start;
      if (i === 0 && (text.startsWith('+') || text.startsWith('-')) && text.length > 1) {
        text = text.slice(1);
        wordStart += 1;
      }

      const maybeAcc = getAccountMeta(text);
      if (maybeAcc && !explicitAcc) {
        explicitAcc = maybeAcc;
        explicitAccLabel = text;
        highlights.push({
          start: wordStart,
          end: w.end,
          color: maybeAcc.color,
          kind: 'account',
          key: maybeAcc.key,
          label: text,
        });
        continue;
      }

      const maybeCat = allowedCats.find((c) => c.name.toLowerCase() === text.toLowerCase());
      if (maybeCat && !explicitCat) {
        explicitCat = maybeCat;
        explicitCatLabel = text;
        highlights.push({
          start: wordStart,
          end: w.end,
          color: maybeCat.color,
          kind: 'category',
          key: maybeCat.name,
          label: text,
        });
        continue;
      }

      const maybeAmt = parseAmountToken(text);
      if (maybeAmt !== null && amount === null) {
        amount = maybeAmt;
        continue;
      }

      nameTokens.push(text);
    }

    const suggestedAccount = !explicitAcc ? getAccountMeta(lastAccountKey) || ACCOUNTS[2] : null;
    const account = explicitAcc || suggestedAccount;
    const itemName = nameTokens.join(' ').trim();
    const memKey = `${type}:${itemName.toLowerCase()}`;
    const rememberedCatName = itemName ? categoryMemory.get(memKey) : null;
    const resolvedCat =
      explicitCat ||
      (lineObj.categoryOverride ? getCategoryMeta(lineObj.categoryOverride) : null) ||
      (rememberedCatName ? getCategoryMeta(rememberedCatName) : null);

    let issue = null;
    if (amount === null) {
      issue = 'no amount';
    } else if (!resolvedCat) {
      issue = 'pick cat';
    }

    return {
      id: lineObj.id,
      kind: type,
      prefix,
      date: currentDate,
      itemName,
      title: capitalize(itemName || (resolvedCat ? resolvedCat.name : 'Entry')),
      amount,
      account,
      explicitAcc,
      explicitAccLabel,
      suggestedAccount,
      category: resolvedCat,
      explicitCat,
      explicitCatLabel,
      rememberedCatName,
      ready: !issue,
      issue,
      status: issue || 'ok',
      raw,
      highlights,
    };
  }

  function buildHighlightedHtml(raw, parsed) {
    if (!raw) return '';
    if (parsed.kind === 'date') return escapeHtml(raw);
    const spans = [...(parsed.highlights || [])].sort((a, b) => a.start - b.start);
    let out = '';
    let cursor = 0;
    for (const h of spans) {
      if (h.start < cursor || h.end > raw.length || h.start >= h.end) continue;
      if (h.start > cursor) out += escapeHtml(raw.slice(cursor, h.start));
      out += `<span style="color:${h.color}">${escapeHtml(raw.slice(h.start, h.end))}</span>`;
      cursor = h.end;
    }
    if (cursor < raw.length) out += escapeHtml(raw.slice(cursor));
    return out;
  }

  function captureHintFor(parsed) {
    if (!parsed) return null;
    if (parsed.kind === 'transfer' && !parsed.toAcc && parsed.amount === null && !parsed.raw.includes('>')) {
      return 'Tap > to transfer · prefix - for normal expense';
    }
    if (parsed.issue === 'pick cat') {
      return 'Tap category to pick · or type its name';
    }
    return null;
  }

  /* ========================================================================
     5. Shared Buffer State & Renderer (Exact CaptureScreen 1:1)
     ======================================================================== */

  const DEFAULT_LINES = () => [
    makeLine('11/06'),
    makeLine('kopi 18 gopay'),
    makeLine('+ gaji 5jt bca'),
    makeLine('bca > jago 500'),
    makeLine('nasi uduk 25 cash'),
    makeLine('12/06'),
    makeLine('ramen dana'),
  ];

  let bufferLines = DEFAULT_LINES();
  let focusedLineId = bufferLines[4].id; // default focus on `nasi uduk 25 cash` so pick cat + hint show immediately
  let savedBannerMessage = '';
  let hadPartialSave = false;
  let activePopover = null; // { lineId, kind: 'account'|'category'|'from'|'to' }

  function parseAllLines() {
    let currentDate = '11/06';
    let lastAcc = 'gopay';
    const parsed = [];
    for (const line of bufferLines) {
      const p = parseEntryLine(line, currentDate, lastAcc);
      if (p.kind === 'date' && p.valid) {
        currentDate = p.shortDate;
      } else if (p.explicitAcc) {
        lastAcc = p.explicitAcc.key;
      } else if (p.fromAcc) {
        lastAcc = p.fromAcc.key;
      }
      parsed.push(p);
    }
    return parsed;
  }

  function ensureFocusedId() {
    if (!bufferLines.length) {
      const blank = makeLine('');
      bufferLines.push(blank);
      focusedLineId = blank.id;
      return blank.id;
    }
    if (!bufferLines.some((l) => l.id === focusedLineId)) {
      focusedLineId = bufferLines[0].id;
    }
    return focusedLineId;
  }

  function buildPreviewItems(parsed) {
    const rows = [];
    for (const e of parsed) {
      if (e.kind === 'transfer' && e.amount !== null) {
        const toName = e.toAcc ? e.toAcc.label : '—';
        const warnText = e.issue ? e.issue.toUpperCase() : '';
        rows.push({
          title: `${e.fromAcc.label} → ${toName} · ${e.date}`,
          subtitle: e.ready ? 'Account transfer' : `! ${warnText}`,
          amount: `→ ${fmtDots(e.amount)}`,
          ready: e.ready,
        });
        if (e.ready && e.adminFee > 0) {
          rows.push({
            title: `Admin fee · ${e.date}`,
            subtitle: `Admin Fee · ${e.fromAcc.label}`,
            amount: `-${fmtDots(e.adminFee)}`,
            ready: true,
          });
        }
      } else if ((e.kind === 'expense' || e.kind === 'income') && e.amount !== null) {
        const sign = e.kind === 'income' ? '+' : '-';
        const warnWord = e.issue === 'pick cat' ? 'NEEDS CATEGORY' : String(e.issue || '').toUpperCase();
        rows.push({
          title: `${e.title} · ${e.date}`,
          subtitle: e.ready
            ? `${e.category ? e.category.name : '—'} · ${e.account.label}`
            : `! ${warnWord} · ${e.account.label}`,
          amount: `${sign}${fmtDots(e.amount)}`,
          ready: e.ready,
        });
      }
    }
    return rows;
  }

  function buildPickerModels(parsedActive) {
    if (!parsedActive || parsedActive.kind === 'date' || parsedActive.kind === 'empty') {
      return [
        { kind: 'account', hint: 'account', enabled: false },
        { kind: 'category', hint: 'category', enabled: false },
      ];
    }
    if (parsedActive.kind === 'transfer') {
      return [
        {
          kind: 'from',
          hint: 'from',
          label: parsedActive.fromLabel,
          color: parsedActive.fromAcc.color,
          enabled: true,
        },
        {
          kind: 'to',
          hint: 'to',
          label: parsedActive.toLabel,
          color: parsedActive.toAcc ? parsedActive.toAcc.color : null,
          enabled: true,
        },
      ];
    }
    return [
      {
        kind: 'account',
        hint: 'account',
        label: parsedActive.explicitAccLabel,
        color: parsedActive.explicitAcc ? parsedActive.explicitAcc.color : null,
        suggestedVal: !parsedActive.explicitAcc && parsedActive.suggestedAccount ? parsedActive.suggestedAccount.key : null,
        suggestedLabel: !parsedActive.explicitAcc && parsedActive.suggestedAccount ? parsedActive.suggestedAccount.key : null,
        suggestedColor: !parsedActive.explicitAcc && parsedActive.suggestedAccount ? parsedActive.suggestedAccount.color : null,
        enabled: true,
      },
      {
        kind: 'category',
        hint: 'category',
        label: parsedActive.explicitCatLabel || (parsedActive.category ? parsedActive.category.name : null),
        color: parsedActive.category ? parsedActive.category.color : null,
        suggestedVal: !parsedActive.category && parsedActive.rememberedCatName ? parsedActive.rememberedCatName : null,
        suggestedLabel: !parsedActive.category && parsedActive.rememberedCatName ? parsedActive.rememberedCatName : null,
        suggestedColor: !parsedActive.category && parsedActive.rememberedCatName ? getCategoryMeta(parsedActive.rememberedCatName).color : null,
        enabled: true,
      },
    ];
  }

  function renderPickerPairHtml(models) {
    return models
      .map((m) => {
        const hasVal = Boolean(m.label);
        const hasSug = !hasVal && Boolean(m.suggestedLabel);
        const text = !m.enabled ? m.hint : hasVal ? m.label : hasSug ? m.suggestedLabel : m.hint;
        const color = !m.enabled
          ? '#968C82'
          : hasVal
            ? m.color || '#B0A898'
            : hasSug
              ? m.suggestedColor || '#B0A898'
              : '#968C82';
        const dashedCls = m.enabled && hasSug ? 'is-dashed' : '';
        const disabledCls = !m.enabled ? 'is-disabled' : '';
        const disAttr = m.enabled ? '' : 'disabled';

        return `
          <div class="picker-split-btn ${dashedCls} ${disabledCls}" style="color:${color}">
            <button type="button" class="picker-label-part" style="color:${color}" data-pick-label="${m.kind}" data-sug-val="${escapeHtml(m.suggestedVal || '')}" ${disAttr}>${escapeHtml(text)}</button>
            <button type="button" class="picker-arrow-part" style="color:${color}" data-pick-open="${m.kind}" aria-label="Choose ${m.hint}" ${disAttr}>
              <svg class="px-icon" width="12" height="12" aria-hidden="true"><use href="#px-chevron-down"/></svg>
            </button>
          </div>
        `;
      })
      .join('');
  }

  function renderCaptureChrome(parsed) {
    const activeId = ensureFocusedId();
    const entries = parsed.filter((p) => p.kind === 'expense' || p.kind === 'income' || p.kind === 'transfer');
    const readyEntries = entries.filter((p) => p.ready);
    const fixCount = parsed.filter(
      (p) => (p.kind === 'date' && !p.valid) || ((p.kind === 'expense' || p.kind === 'income' || p.kind === 'transfer') && !p.ready)
    ).length;

    const validDates = parsed.filter((p) => p.kind === 'date' && p.valid).map((p) => p.shortDate);
    const rangeStr =
      validDates.length >= 2
        ? `${validDates[0]} – ${validDates[validDates.length - 1]}`
        : validDates[0] || 'TODAY';
    const tail = hadPartialSave
      ? `${fixCount} LEFT`
      : `${entries.length} ${entries.length === 1 ? 'LINE' : 'LINES'}`;
    const subText = `${rangeStr} · ${tail}`;

    let net = 0;
    for (const e of entries) {
      if (e.amount === null) continue;
      if (e.kind === 'income') net += e.amount;
      if (e.kind === 'expense') net -= e.amount;
      if (e.kind === 'transfer' && e.ready && e.adminFee) net -= e.adminFee;
    }
    const netText = net === 0 ? '0 net' : `${net > 0 ? '+' : '-'}${fmtDots(net)} net`;

    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    setText('sb-header-sub', subText);
    setText('mini-capture-sub', subText);
    setText('sb-receipt-net', netText);
    setText('mini-receipt-net', netText);
    setText('sb-ok-count', `OK:${readyEntries.length}`);
    setText('mini-ok-count', `OK:${readyEntries.length}`);
    setText('sb-fix-count', `!FIX:${fixCount}`);
    setText('mini-fix-count', `!FIX:${fixCount}`);

    ['sb-fix-count', 'mini-fix-count'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.style.color = fixCount > 0 ? '#F06464' : '#968C82';
    });

    ['sb-save-btn', 'mini-save-btn'].forEach((id) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.textContent = `SAVE (${readyEntries.length})`;
      btn.disabled = readyEntries.length === 0;
    });

    const bannerEl = document.getElementById('sb-saved-banner');
    if (bannerEl) {
      if (savedBannerMessage) {
        bannerEl.textContent = savedBannerMessage;
        bannerEl.hidden = false;
      } else {
        bannerEl.hidden = true;
      }
    }

    // Zone A: LIVE RECEIPT PREVIEW
    const previewRows = buildPreviewItems(parsed);
    ['sb-earlier-bar', 'mini-earlier-bar'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (previewRows.length > 3) {
        el.textContent = `↑ ${previewRows.length - 3} earlier entries · scroll to view`;
        el.hidden = false;
      } else {
        el.hidden = true;
      }
    });

    const receiptHtml = previewRows.length
      ? previewRows
          .map(
            (r) => `
            <div class="sb-receipt-item ${r.ready ? '' : 'is-issue'}">
              <div class="sb-rec-left">
                <span class="sb-rec-title">${escapeHtml(r.title)}</span>
                <span class="sb-rec-sub ${r.ready ? '' : 'is-err'}">${escapeHtml(r.subtitle)}</span>
              </div>
              <span class="sb-rec-amt">${escapeHtml(r.amount)}</span>
              <span class="sb-rec-status ${r.ready ? '' : 'is-err'}" aria-label="${r.ready ? 'Ready' : 'Needs fix'}">
                <svg class="px-icon" width="14" height="14"><use href="#${r.ready ? 'px-check' : 'px-alert'}"/></svg>
              </span>
            </div>
          `
          )
          .join('')
      : `<div class="meta-micro" style="padding:14px 12px;">No ready entries yet · type below</div>`;

    ['sb-receipt-list', 'mini-receipt-rows'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.innerHTML = receiptHtml;
        el.scrollTop = el.scrollHeight;
      }
    });

    // Extra-Keys Row 1 Pickers + Row 2 adm state
    const activeParsed = parsed.find((p) => p.id === activeId);
    const pickerHtml = renderPickerPairHtml(buildPickerModels(activeParsed));
    ['sb-picker-pair', 'mini-picker-pair'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = pickerHtml;
    });

    const isTransferActive = activeParsed && activeParsed.kind === 'transfer';
    ['sb-adm-key', 'mini-adm-key'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.disabled = !isTransferActive;
    });
  }

  function buildBufferHtml(parsed, prefix) {
    const activeId = ensureFocusedId();
    const onlyBlank = bufferLines.length === 1 && !bufferLines[0].raw.trim();

    const rowsHtml = parsed
      .map((p) => {
        const isDate = p.kind === 'date';
        const isProblem = isDate ? !p.valid : p.kind !== 'empty' && Boolean(p.issue);
        const isFocused = p.id === activeId;
        const hint = isFocused ? captureHintFor(p) : null;
        const hlHtml = buildHighlightedHtml(p.raw, p);
        const placeholder = onlyBlank && !p.raw ? '<span class="buf-placeholder">kopi 18k gopay</span>' : '';

        if (isDate) {
          const dateWidthCh = Math.max(4, p.raw.length + 1);
          const dateCls = p.valid ? 'is-date-valid' : 'is-date-invalid';
          return `
            <div class="buf-tile ${isProblem ? 'is-problem' : ''}" data-tile-id="${p.id}">
              <div class="buf-tile-main">
                <div class="buf-field-wrap is-date-field" style="width:${dateWidthCh}ch">
                  <div class="buf-hl-layer ${dateCls}" data-hl-for="${prefix}-${p.id}">${hlHtml}</div>
                  <input type="text" class="buf-edit-input" data-buf-input="${p.id}" data-buf-prefix="${prefix}" value="${escapeHtml(p.raw)}" autocomplete="off" spellcheck="false" aria-label="Date line">
                </div>
                <span class="buf-date-rule ${p.valid ? 'is-gold' : 'is-invalid'}" aria-hidden="true"></span>
                <span class="buf-date-parsed ${p.valid ? '' : 'text-expense'}">${escapeHtml(p.nice)}</span>
              </div>
            </div>
          `;
        }

        let statusHtml = '';
        if (p.kind !== 'empty') {
          if (p.issue === 'pick cat') {
            statusHtml = `
              <button type="button" class="capture-status-btn" data-status-pick="${p.id}">
                <span>pick cat</span>
                <svg class="px-icon" width="10" height="10" aria-hidden="true"><use href="#px-chevron-down"/></svg>
              </button>
            `;
          } else {
            statusHtml = `<span class="buf-status ${p.issue ? 'is-err' : ''}">${escapeHtml(p.status)}</span>`;
          }
        }

        return `
          <div class="buf-tile ${isProblem ? 'is-problem' : ''}" data-tile-id="${p.id}">
            <div class="buf-tile-main">
              <div class="buf-field-wrap">
                <div class="buf-hl-layer" data-hl-for="${prefix}-${p.id}">${hlHtml || placeholder}</div>
                <input type="text" class="buf-edit-input" data-buf-input="${p.id}" data-buf-prefix="${prefix}" value="${escapeHtml(p.raw)}" autocomplete="off" spellcheck="false" aria-label="Transaction line">
              </div>
              ${statusHtml}
            </div>
            ${hint ? `<div class="buf-hint">${escapeHtml(hint)}</div>` : ''}
          </div>
        `;
      })
      .join('');

    const emptyHint =
      onlyBlank && !hadPartialSave
        ? `
          <div class="buf-empty-hints">
            <span>+ gaji 5jt bca</span>
            <span>bca &gt; jago 500k</span>
            <span>11  ·  11/02   (date lines)</span>
            <span style="margin-top:6px;">Paste many lines at once to add them all.</span>
          </div>
        `
        : '';

    return rowsHtml + emptyHint;
  }

  function renderCaptureSurfaces(restoreFocus = null) {
    const parsed = parseAllLines();
    renderCaptureChrome(parsed);

    const sbBuf = document.getElementById('sb-buffer-list');
    const miniBuf = document.getElementById('mini-buffer-rows');
    if (sbBuf) sbBuf.innerHTML = buildBufferHtml(parsed, 'sb');
    if (miniBuf) miniBuf.innerHTML = buildBufferHtml(parsed, 'mini');

    if (restoreFocus) {
      const target = document.querySelector(
        `input[data-buf-prefix="${restoreFocus.prefix}"][data-buf-input="${restoreFocus.id}"]`
      );
      if (target) {
        target.focus();
        const pos = Math.min(target.value.length, restoreFocus.cursor ?? target.value.length);
        target.setSelectionRange(pos, pos);
      }
    }
  }

  function showDeviceToast(msg) {
    const toast = document.getElementById('device-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => {
      toast.hidden = true;
    }, 3200);
  }

  function saveReadyLines() {
    const parsed = parseAllLines();
    const ready = parsed.filter(
      (p) => (p.kind === 'expense' || p.kind === 'income' || p.kind === 'transfer') && p.ready
    );
    if (ready.length === 0) return;

    for (const e of ready) {
      if (e.kind === 'income') {
        homeState.incomeTotal += e.amount;
        homeState.recent.unshift({
          title: e.title,
          date: e.date,
          category: e.category.name,
          account: e.account.label,
          color: e.category.color,
          amount: e.amount,
          kind: 'income',
        });
      } else if (e.kind === 'expense') {
        homeState.expenseTotal += e.amount;
        homeState.recent.unshift({
          title: e.title,
          date: e.date,
          category: e.category.name,
          account: e.account.label,
          color: e.category.color,
          amount: -e.amount,
          kind: 'expense',
        });
      } else if (e.kind === 'transfer') {
        if (e.adminFee) homeState.expenseTotal += e.adminFee;
        homeState.recent.unshift({
          title: `${e.fromAcc.label} → ${e.toAcc.label}`,
          date: e.date,
          category: 'Transfer',
          account: e.adminFee ? `+adm ${fmtDots(e.adminFee)}` : 'Internal',
          color: '#FFD65A',
          amount: e.amount,
          kind: 'transfer',
        });
      }
    }

    const readyIds = new Set(ready.map((r) => r.id));
    const remaining = [];
    for (let i = 0; i < bufferLines.length; i++) {
      const line = bufferLines[i];
      const p = parsed[i];
      if (readyIds.has(line.id)) continue;
      if (p.kind === 'date' && p.valid) {
        let hasChild = false;
        for (let j = i + 1; j < bufferLines.length; j++) {
          if (parsed[j].kind === 'date') break;
          if (!readyIds.has(bufferLines[j].id) && bufferLines[j].raw.trim()) {
            hasChild = true;
            break;
          }
        }
        if (hasChild) remaining.push(line);
      } else if (line.raw.trim()) {
        remaining.push(line);
      }
    }

    const leftCount = remaining.filter((l) => !parseDateHeader(l.raw)).length;
    if (remaining.length === 0) {
      bufferLines = [makeLine('')];
      hadPartialSave = false;
      savedBannerMessage = `✓ ${ready.length} saved to Home preview`;
    } else {
      bufferLines = remaining;
      hadPartialSave = true;
      savedBannerMessage = `✓ ${ready.length} saved · ${leftCount} left to fix`;
    }
    focusedLineId = bufferLines[0].id;

    closePopover();
    renderHomeSpecimen();
    renderCaptureSurfaces();
    showDeviceToast(`${ready.length} ${ready.length === 1 ? 'transaction' : 'transactions'} saved`);

    if (leftCount === 0 && currentSpecimenScreen === 'capture') {
      switchSpecimenScreen('home');
    }
  }

  function closePopover() {
    ['chip-popover', 'mini-chip-popover'].forEach((id) => {
      const pop = document.getElementById(id);
      if (pop) pop.hidden = true;
    });
    activePopover = null;
  }

  function applyPickToLine(lineId, kind, value) {
    const lineObj = bufferLines.find((l) => l.id === lineId);
    if (!lineObj) return;
    const parsed = parseAllLines().find((p) => p.id === lineId);
    if (!parsed) return;

    if (kind === 'category') {
      lineObj.categoryOverride = value;
      if (parsed.itemName) {
        categoryMemory.set(`${parsed.kind}:${parsed.itemName.toLowerCase()}`, value);
      }
    } else if (kind === 'account') {
      if (parsed.explicitAcc) {
        const h = parsed.highlights.find((x) => x.kind === 'account');
        if (h) {
          lineObj.raw = lineObj.raw.slice(0, h.start) + value + lineObj.raw.slice(h.end);
        }
      } else {
        lineObj.raw = `${lineObj.raw.trimEnd()} ${value}`.trim();
      }
    } else if (kind === 'from') {
      const h = parsed.highlights.find((x) => x.kind === 'account');
      if (h) {
        lineObj.raw = lineObj.raw.slice(0, h.start) + value + lineObj.raw.slice(h.end);
      }
    } else if (kind === 'to') {
      const h = parsed.highlights.find((x) => x.kind === 'toAccount');
      if (h) {
        lineObj.raw = lineObj.raw.slice(0, h.start) + value + lineObj.raw.slice(h.end);
      } else if (lineObj.raw.includes('>')) {
        lineObj.raw = lineObj.raw.replace(/>\s*/, `> ${value} `).trim();
      } else {
        lineObj.raw = `${lineObj.raw.trimEnd()} > ${value}`.trim();
      }
    }

    closePopover();
    renderCaptureSurfaces();
  }

  function openPickerPopover(lineId, kind, popoverId = 'chip-popover') {
    closePopover();
    const pop = document.getElementById(popoverId);
    if (!pop) return;
    const parsed = parseAllLines().find((p) => p.id === lineId);
    if (!parsed) return;

    activePopover = { lineId, kind };
    let items = [];
    let selectedVal = null;
    let suggestedVal = null;
    let footnote = null;

    if (kind === 'category') {
      const isIncome = parsed.kind === 'income';
      items = (isIncome ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => ({
        val: c.name,
        label: c.name,
        color: c.color,
      }));
      selectedVal = parsed.category ? parsed.category.name : null;
      suggestedVal = parsed.rememberedCatName || null;
      if (suggestedVal && parsed.itemName) {
        footnote = `Remembered for '${parsed.itemName}' (${isIncome ? '+' : '-'})`;
      }
    } else {
      items = ACCOUNTS.map((a) => ({
        val: a.key,
        label: a.label,
        color: a.color,
      }));
      if (kind === 'from') selectedVal = parsed.fromAcc ? parsed.fromAcc.key : null;
      else if (kind === 'to') selectedVal = parsed.toAcc ? parsed.toAcc.key : null;
      else selectedVal = parsed.account ? parsed.account.key : null;
    }

    pop.innerHTML = `
      ${items
        .map(
          (item) => `
          <button type="button" class="picker-list-row ${item.val === selectedVal ? 'is-selected' : ''}" data-pop-val="${escapeHtml(item.val)}">
            <i class="sq" style="background:${item.color}; width:8px; height:8px; margin-right:0;"></i>
            <span class="picker-list-name" style="color:${item.color}">${escapeHtml(item.label)}</span>
            ${item.val === suggestedVal ? '<span class="picker-suggested-tag">suggested</span>' : ''}
          </button>
        `
        )
        .join('')}
      ${footnote ? `<div class="picker-footnote">${escapeHtml(footnote)}</div>` : ''}
    `;
    pop.hidden = false;
  }

  /* ========================================================================
     6. Specimen Navigation & Interactions
     ======================================================================== */

  let currentSpecimenScreen = 'home';
  const SCREEN_TO_BENTO_INDEX = { home: 0, history: 1, chart: 2, capture: 3 };

  function setBentoOpen(open) {
    const overlay = document.getElementById('bento-grid-overlay');
    const btn = document.getElementById('cmd-bento-btn');
    const mapIcon = document.getElementById('bento-minimap-icon');
    const closeIcon = document.getElementById('bento-close-icon');
    if (!overlay || !btn) return;

    overlay.hidden = !open;
    btn.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
    if (mapIcon) mapIcon.hidden = open;
    if (closeIcon) closeIcon.hidden = !open;
  }

  function switchSpecimenScreen(screen) {
    currentSpecimenScreen = screen;
    setBentoOpen(false);

    document.querySelectorAll('[data-screen-panel]').forEach((panel) => {
      const match = panel.dataset.screenPanel === screen;
      panel.hidden = !match;
      panel.classList.toggle('is-active', match);
    });

    document.querySelectorAll('.specimen-tabs .tab-chip').forEach((tab) => {
      const match = tab.dataset.screen === screen;
      tab.classList.toggle('is-active', match);
      tab.setAttribute('aria-selected', String(match));
    });

    const idx = SCREEN_TO_BENTO_INDEX[screen] ?? 0;
    document.querySelectorAll('#bento-minimap-icon .bm-sq').forEach((sq) => {
      sq.classList.toggle('is-active', Number(sq.dataset.bm) === idx);
    });

    document.querySelectorAll('[data-bento-nav]').forEach((cell) => {
      cell.classList.toggle('is-active', cell.dataset.bentoNav === screen);
    });

    const cmdBar = document.getElementById('app-command-bar');
    if (cmdBar) cmdBar.hidden = screen === 'capture';

    requestAnimationFrame(redrawAllBayerBars);
  }

  function initSpecimen() {
    document.querySelectorAll('.specimen-tabs .tab-chip').forEach((tab) => {
      tab.addEventListener('click', () => switchSpecimenScreen(tab.dataset.screen));
    });

    document.querySelectorAll('[data-jump-screen]').forEach((btn) => {
      btn.addEventListener('click', () => switchSpecimenScreen(btn.dataset.jumpScreen));
    });

    document.querySelectorAll('[data-bento-nav]').forEach((cell) => {
      cell.addEventListener('click', () => switchSpecimenScreen(cell.dataset.bentoNav));
    });

    const cmdForm = document.getElementById('cmd-prompt-form');
    const cmdLiveInput = document.getElementById('cmd-live-input');
    if (cmdForm && cmdLiveInput) {
      cmdForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const raw = cmdLiveInput.value.trim();
        if (!raw) {
          switchSpecimenScreen('capture');
          const firstInput = document.querySelector('#mini-buffer-rows input[data-buf-input]');
          if (firstInput) firstInput.focus();
          return;
        }
        const res = quickCommitTransaction(raw);
        if (res.ok) {
          cmdLiveInput.value = '';
        } else {
          showDeviceToast(res.message);
        }
      });
    }

    const bentoBtn = document.getElementById('cmd-bento-btn');
    if (bentoBtn) {
      bentoBtn.addEventListener('click', () => {
        const overlay = document.getElementById('bento-grid-overlay');
        setBentoOpen(overlay ? overlay.hidden : false);
      });
    }

    const lockShortcut = document.getElementById('bento-lock-shortcut');
    if (lockShortcut) {
      lockShortcut.addEventListener('click', () => setBentoOpen(false));
    }

    const privBtn = document.getElementById('privacy-toggle-btn');
    const privEyeUse = document.getElementById('privacy-eye-use');
    if (privBtn) {
      privBtn.addEventListener('click', () => {
        homeState.privacyHidden = !homeState.privacyHidden;
        privBtn.setAttribute('aria-pressed', String(homeState.privacyHidden));
        privBtn.setAttribute('aria-label', homeState.privacyHidden ? 'Show balances' : 'Hide balances');
        if (privEyeUse) privEyeUse.setAttribute('href', homeState.privacyHidden ? '#px-eye-closed' : '#px-eye');
        renderHomeSpecimen();
      });
    }

    const accBtn = document.getElementById('accounts-toggle-btn');
    const accCollapsed = document.getElementById('accounts-collapsed');
    const accExpanded = document.getElementById('accounts-expanded');
    const accChev = document.getElementById('accounts-chevron-use');
    if (accBtn && accCollapsed && accExpanded) {
      accBtn.addEventListener('click', () => {
        const willExpand = accExpanded.hidden;
        accCollapsed.hidden = willExpand;
        accExpanded.hidden = !willExpand;
        accBtn.setAttribute('aria-expanded', String(willExpand));
        if (accChev) accChev.setAttribute('href', willExpand ? '#px-chevron-up' : '#px-chevron-down');
      });
    }

    const periodBtn = document.getElementById('specimen-period-btn');
    if (periodBtn) {
      periodBtn.addEventListener('click', () => {
        showDeviceToast('Active period: December 2026 (25 Nov – 24 Dec)');
      });
    }
  }

  /* ========================================================================
     7. Terminal Sandbox Interactions (Per-line editable CaptureEditor)
     ======================================================================== */

  function addLineToBuffer(rawText, focusPrefix = 'sb') {
    const clean = rawText.trim();
    if (!clean) return;
    const parts = clean.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    let lastCreated = null;
    if (bufferLines.length === 1 && !bufferLines[0].raw.trim()) {
      bufferLines = [];
    }
    for (const p of parts) {
      lastCreated = makeLine(p);
      bufferLines.push(lastCreated);
    }
    if (lastCreated) focusedLineId = lastCreated.id;
    savedBannerMessage = '';
    hadPartialSave = false;
    renderCaptureSurfaces(lastCreated ? { prefix: focusPrefix, id: lastCreated.id } : null);
  }

  function applyExtraToken(token, prefix = 'sb') {
    const id = ensureFocusedId();
    const idx = bufferLines.findIndex((l) => l.id === id);
    if (idx < 0) return;
    const lineObj = bufferLines[idx];

    if (token === 'DATE') {
      const dateLine = makeLine('13/06');
      bufferLines.splice(idx + 1, 0, dateLine);
      focusedLineId = dateLine.id;
      renderCaptureSurfaces({ prefix, id: dateLine.id });
      return;
    }

    if (token === 'TAB') {
      const nextIdx = (idx + 1) % bufferLines.length;
      focusedLineId = bufferLines[nextIdx].id;
      renderCaptureSurfaces({ prefix, id: focusedLineId });
      return;
    }

    if (token === 'BACKSPACE') {
      if (!lineObj.raw && bufferLines.length > 1) {
        bufferLines.splice(idx, 1);
        focusedLineId = bufferLines[Math.max(0, idx - 1)].id;
      } else {
        lineObj.raw = lineObj.raw.slice(0, -1);
      }
      renderCaptureSurfaces({ prefix, id: focusedLineId });
      return;
    }

    if (token === '+' || token === '-') {
      const stripped = lineObj.raw.replace(/^\s*[+-]\s*/, '');
      lineObj.raw = `${token} ${stripped}`;
    } else if (token === '>') {
      lineObj.raw = `${lineObj.raw.trimEnd()} > `;
    } else if (token === 'adm') {
      lineObj.raw = `${lineObj.raw.trimEnd()} adm `;
    } else if (token === 'k' || token === 'jt') {
      lineObj.raw = `${lineObj.raw.trimEnd()}${token}`;
    }

    renderCaptureSurfaces({ prefix, id: lineObj.id });
  }

  function initCaptureSandbox() {
    const sbReset = document.getElementById('sb-reset-btn');
    const sbSave = document.getElementById('sb-save-btn');
    const miniSave = document.getElementById('mini-save-btn');

    if (sbReset) {
      sbReset.addEventListener('click', () => {
        bufferLines = DEFAULT_LINES();
        focusedLineId = bufferLines[4].id;
        savedBannerMessage = '';
        hadPartialSave = false;
        closePopover();
        renderCaptureSurfaces();
      });
    }

    if (sbSave) sbSave.addEventListener('click', saveReadyLines);
    if (miniSave) miniSave.addEventListener('click', saveReadyLines);

    document.querySelectorAll('[data-try-line]').forEach((btn) => {
      btn.addEventListener('click', () => addLineToBuffer(btn.dataset.tryLine, 'sb'));
    });

    document.querySelectorAll('[data-sb-token]').forEach((btn) => {
      btn.addEventListener('click', () => applyExtraToken(btn.dataset.sbToken, 'sb'));
    });

    document.querySelectorAll('[data-mini-token]').forEach((btn) => {
      btn.addEventListener('click', () => applyExtraToken(btn.dataset.miniToken, 'mini'));
    });

    const handlePickerBarClick = (popoverId) => (e) => {
      const openBtn = e.target.closest('[data-pick-open]');
      if (openBtn) {
        e.stopPropagation();
        const id = ensureFocusedId();
        openPickerPopover(id, openBtn.dataset.pickOpen, popoverId);
        return;
      }
      const labelBtn = e.target.closest('[data-pick-label]');
      if (labelBtn) {
        e.stopPropagation();
        const id = ensureFocusedId();
        const sug = labelBtn.dataset.sugVal;
        if (sug) {
          applyPickToLine(id, labelBtn.dataset.pickLabel, sug);
        } else {
          openPickerPopover(id, labelBtn.dataset.pickLabel, popoverId);
        }
      }
    };

    const sbPair = document.getElementById('sb-picker-pair');
    const miniPair = document.getElementById('mini-picker-pair');
    if (sbPair) sbPair.addEventListener('click', handlePickerBarClick('chip-popover'));
    if (miniPair) miniPair.addEventListener('click', handlePickerBarClick('mini-chip-popover'));

    // Delegate live per-line input, Enter, Backspace-on-empty, Paste, Focus, and `pick cat` button
    const wireBufferContainer = (container, prefix) => {
      if (!container) return;

      container.addEventListener('focusin', (e) => {
        const inp = e.target.closest('input[data-buf-input]');
        if (!inp) return;
        const id = Number(inp.dataset.bufInput);
        if (focusedLineId !== id) {
          focusedLineId = id;
          closePopover();
          renderCaptureSurfaces({ prefix, id, cursor: inp.selectionStart });
        }
      });

      container.addEventListener('input', (e) => {
        const inp = e.target.closest('input[data-buf-input]');
        if (!inp) return;
        const id = Number(inp.dataset.bufInput);
        const lineObj = bufferLines.find((l) => l.id === id);
        if (!lineObj) return;
        lineObj.raw = inp.value;
        lineObj.categoryOverride = null;
        focusedLineId = id;
        closePopover();

        const cursor = inp.selectionStart;
        renderCaptureSurfaces({ prefix, id, cursor });
      });

      container.addEventListener('keydown', (e) => {
        const inp = e.target.closest('input[data-buf-input]');
        if (!inp) return;
        const id = Number(inp.dataset.bufInput);
        const idx = bufferLines.findIndex((l) => l.id === id);
        if (idx < 0) return;

        if (e.key === 'Enter') {
          e.preventDefault();
          const newLine = makeLine('');
          bufferLines.splice(idx + 1, 0, newLine);
          focusedLineId = newLine.id;
          renderCaptureSurfaces({ prefix, id: newLine.id, cursor: 0 });
        } else if (e.key === 'Backspace' && inp.value === '' && bufferLines.length > 1) {
          e.preventDefault();
          bufferLines.splice(idx, 1);
          const prev = bufferLines[Math.max(0, idx - 1)];
          focusedLineId = prev.id;
          renderCaptureSurfaces({ prefix, id: prev.id, cursor: prev.raw.length });
        } else if (e.key === 'ArrowDown' && idx < bufferLines.length - 1) {
          e.preventDefault();
          focusedLineId = bufferLines[idx + 1].id;
          renderCaptureSurfaces({ prefix, id: focusedLineId });
        } else if (e.key === 'ArrowUp' && idx > 0) {
          e.preventDefault();
          focusedLineId = bufferLines[idx - 1].id;
          renderCaptureSurfaces({ prefix, id: focusedLineId });
        }
      });

      container.addEventListener('paste', (e) => {
        const inp = e.target.closest('input[data-buf-input]');
        if (!inp) return;
        const text = (e.clipboardData || window.clipboardData)?.getData('text') || '';
        if (!text.includes('\n')) return;
        e.preventDefault();
        const id = Number(inp.dataset.bufInput);
        const idx = bufferLines.findIndex((l) => l.id === id);
        const parts = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        if (!parts.length || idx < 0) return;
        bufferLines[idx].raw = parts[0];
        const added = parts.slice(1).map((p) => makeLine(p));
        bufferLines.splice(idx + 1, 0, ...added);
        focusedLineId = (added[added.length - 1] || bufferLines[idx]).id;
        renderCaptureSurfaces({ prefix, id: focusedLineId });
      });

      container.addEventListener('click', (e) => {
        const statusBtn = e.target.closest('[data-status-pick]');
        if (statusBtn) {
          e.stopPropagation();
          const id = Number(statusBtn.dataset.statusPick);
          focusedLineId = id;
          renderCaptureSurfaces();
          openPickerPopover(id, 'category', prefix === 'mini' ? 'mini-chip-popover' : 'chip-popover');
        }
      });
    };

    wireBufferContainer(document.getElementById('sb-buffer-list'), 'sb');
    wireBufferContainer(document.getElementById('mini-buffer-rows'), 'mini');

    ['chip-popover', 'mini-chip-popover'].forEach((id) => {
      const pop = document.getElementById(id);
      if (pop) {
        pop.addEventListener('click', (e) => {
          const opt = e.target.closest('[data-pop-val]');
          if (!opt || !activePopover) return;
          applyPickToLine(activePopover.lineId, activePopover.kind, opt.dataset.popVal);
        });
      }
    });

    document.addEventListener('click', (e) => {
      if (
        activePopover &&
        !e.target.closest('#chip-popover') &&
        !e.target.closest('#mini-chip-popover') &&
        !e.target.closest('[data-pick-open]') &&
        !e.target.closest('[data-pick-label]') &&
        !e.target.closest('[data-status-pick]')
      ) {
        closePopover();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closePopover();
        setBentoOpen(false);
      }
    });
  }

  /* ========================================================================
     8. Passage 2: Interactive Daily Allowance Simulator
     ======================================================================== */

  function initAllowanceSimulator() {
    const rngSalary = document.getElementById('rng-salary');
    const rngSavings = document.getElementById('rng-savings');
    const rngSpent = document.getElementById('rng-spent');
    const rngDay = document.getElementById('rng-day');
    if (!rngSalary || !rngSavings || !rngSpent || !rngDay) return;

    const update = () => {
      const salary = Number(rngSalary.value);
      const savings = Number(rngSavings.value);
      const spent = Number(rngSpent.value);
      const day = Number(rngDay.value);
      const daysLeft = Math.max(1, 30 - day + 1);

      const spendablePool = Math.max(0, salary - savings);
      const remaining = salary - savings - spent;
      const daily = Math.round(remaining / daysLeft);
      const frac = spendablePool > 0 ? Math.max(0, Math.min(1, remaining / spendablePool)) : 0;

      document.getElementById('out-salary').textContent = fmtRp(salary);
      document.getElementById('out-savings').textContent = fmtRp(savings);
      document.getElementById('out-spent').textContent = fmtRp(spent);
      document.getElementById('out-day').textContent = `Day ${day} (${daysLeft} left)`;

      document.getElementById('sim-day-badge').textContent = `Day ${day} / 30`;
      const dailyEl = document.getElementById('sim-daily-val');
      dailyEl.textContent = fmtRp(daily);
      dailyEl.classList.toggle('text-expense', daily < 0);

      document.getElementById('sim-subline').textContent =
        remaining >= 0
          ? `${daysLeft} days left · ${fmtRp(remaining)} remaining spendable`
          : `${daysLeft} days left · ${fmtRp(Math.abs(remaining))} over spendable pool`;

      document.getElementById('sim-in-label').textContent = `+${fmtShortRp(salary)}`;
      document.getElementById('sim-out-label').textContent = `-${fmtShortRp(spent)}`;
      document.getElementById('sim-saved-label').textContent = `${fmtShortRp(savings)} target`;

      document.getElementById('sim-formula-eval').textContent =
        `(${fmtDots(salary)} − ${fmtDots(savings)} − ${fmtDots(spent)}) ÷ ${daysLeft} = ${daily < 0 ? '-' : ''}${fmtDots(daily)} / day`;

      const bar = document.getElementById('sim-dither-bar');
      if (bar) {
        bar.dataset.fraction = frac.toFixed(3);
        bar.dataset.color = daily < 0 ? '#F06464' : '#FFD65A';
        drawBayerBar(bar);
      }
    };

    [rngSalary, rngSavings, rngSpent, rngDay].forEach((input) => input.addEventListener('input', update));
    update();
  }

  /* ========================================================================
     9. Passage 3: 16-Week RG-2 Spend Intensity Heatmap & Bayer Breakdown
     ======================================================================== */

  // Deterministic realistic 112-day spend pattern (16 weeks x 7 days)
  const HEATMAP_LEVELS = [
    1,2,1,2,3,4,2, 0,1,2,1,2,3,1, 1,2,2,1,3,2,0, 1,1,2,2,3,4,1,
    0,2,1,2,2,3,2, 1,1,2,3,2,2,1, 1,2,1,2,4,3,1, 0,1,2,1,2,3,2,
    2,1,2,2,3,2,1, 1,0,2,1,2,4,2, 1,2,2,1,3,3,1, 1,1,2,2,2,3,0,
    2,1,1,2,3,4,2, 1,2,1,2,2,3,1, 0,2,2,1,3,2,1, 1,2,1,3,2,3,2
  ];

  const DAY_NAMES = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

  const SAMPLE_TX_BY_LEVEL = {
    0: { total: 0, ratio: '0.0× daily avg', items: [] },
    1: {
      total: 64_000,
      ratio: '0.3× daily avg',
      items: [
        { title: 'Kopi susu', sub: 'Coffee · GoPay', color: '#C99E8E', amt: '-22.000' },
        { title: 'Nasi warteg', sub: 'Meal · Cash', color: '#E8957B', amt: '-24.000' },
        { title: 'MRT commute', sub: 'Transport · GoPay', color: '#9BB8D4', amt: '-18.000' },
      ],
    },
    2: {
      total: 168_000,
      ratio: '0.9× daily avg',
      items: [
        { title: 'Ramen lunch', sub: 'Meal · DANA', color: '#E8957B', amt: '-78.000' },
        { title: 'Iced Americano', sub: 'Coffee · GoPay', color: '#C99E8E', amt: '-32.000' },
        { title: 'Dinner & snacks', sub: 'Meal · Cash', color: '#E8957B', amt: '-58.000' },
      ],
    },
    3: {
      total: 477_000,
      ratio: '1.3× daily avg',
      items: [
        { title: 'Supermarket run', sub: 'Groceries · Cash', color: '#A8C98F', amt: '-180.000' },
        { title: 'Ramen & gyoza', sub: 'Meal · DANA', color: '#E8957B', amt: '-118.000' },
        { title: 'Iced Americano', sub: 'Coffee · GoPay', color: '#C99E8E', amt: '-36.000' },
        { title: 'Weekly fruit & eggs', sub: 'Groceries · BCA', color: '#A8C98F', amt: '-143.000' },
      ],
    },
    4: {
      total: 1_240_000,
      ratio: '2.6× daily avg',
      items: [
        { title: 'Monthly electricity & wifi', sub: 'Housing · BCA', color: '#D4A39A', amt: '-890.000' },
        { title: 'Monthly pantry restock', sub: 'Groceries · BCA', color: '#A8C98F', amt: '-315.000' },
        { title: 'Kopi', sub: 'Coffee · GoPay', color: '#C99E8E', amt: '-35.000' },
      ],
    },
  };

  function initHeatmaps() {
    // 1. Mini heatmaps inside History specimen + Hero left wing
    ['specimen-heatmap', 'wing-heatmap'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.innerHTML = HEATMAP_LEVELS.map((lv) => `<i class="hm-cell hm-${lv}" aria-hidden="true"></i>`).join('');
      }
    });

    // 2. Full interactive 16-week heatmap in Passage 3
    const mainHm = document.getElementById('main-heatmap');
    if (!mainHm) return;

    const startDate = new Date(2026, 7, 31); // Aug 31, 2026 -> 112 days into Dec
    const defaultIndex = 97; // Sun, 6 Dec 2026 (level 3)
    HEATMAP_LEVELS[defaultIndex] = 3;

    const renderInspector = (idx) => {
      const lv = HEATMAP_LEVELS[idx];
      const dt = new Date(startDate.getTime() + idx * 86_400_000);
      const dayLabel = DAY_NAMES[(dt.getDay() + 6) % 7];
      const dateStr = `${dayLabel}, ${dt.getDate()} ${MONTH_NAMES[dt.getMonth()].toUpperCase()} ${dt.getFullYear()}`;
      const data = SAMPLE_TX_BY_LEVEL[lv];

      document.getElementById('insp-date').textContent = dateStr;
      document.getElementById('insp-summary').textContent =
        data.items.length === 0
          ? '0 · No-spend day'
          : `${data.items.length} tx · -${fmtShortRp(data.total)} · ${data.ratio.replace('daily avg', 'avg')}`;

      const listEl = document.getElementById('insp-tx-list');
      if (data.items.length === 0) {
        listEl.innerHTML = `<li class="meta-muted">Zero expenses logged on this date.</li>`;
      } else {
        listEl.innerHTML = data.items
          .map(
            (tx) => `
            <li class="receipt-row">
              <div class="receipt-main">
                <span class="receipt-title"><i class="sq" style="background:${tx.color}"></i>${escapeHtml(tx.title)}</span>
                <span class="receipt-sub">${escapeHtml(tx.sub)}</span>
              </div>
              <span class="receipt-amt">${tx.amt}</span>
            </li>
          `
          )
          .join('');
      }

      mainHm.querySelectorAll('.hm-btn').forEach((btn) => {
        const sel = Number(btn.dataset.idx) === idx;
        btn.classList.toggle('is-selected', sel);
        btn.setAttribute('aria-pressed', String(sel));
      });
    };

    mainHm.innerHTML = HEATMAP_LEVELS.map((lv, idx) => {
      const dt = new Date(startDate.getTime() + idx * 86_400_000);
      const col = Math.floor(idx / 7);
      const row = idx % 7;
      const wave = col + row;
      const label = `${dt.getDate()} ${MONTH_NAMES[dt.getMonth()]} 2026, intensity level ${lv}`;
      return `<button type="button" class="hm-btn hm-${lv}" style="--col:${col};--wave:${wave}" data-idx="${idx}" aria-label="${label}" aria-pressed="false"></button>`;
    }).join('');

    mainHm.addEventListener('click', (e) => {
      const btn = e.target.closest('.hm-btn');
      if (!btn) return;
      renderInspector(Number(btn.dataset.idx));
    });

    renderInspector(defaultIndex);
  }

  const BREAKDOWN_DATA = {
    account: [
      { name: 'BCA', amount: 'Rp 57.092.000', pct: '50.3%', fraction: 0.503, color: '#7FB0E8' },
      { name: 'GoPay', amount: 'Rp 21.680.000', pct: '19.1%', fraction: 0.191, color: '#74C9D6' },
      { name: 'Cash', amount: 'Rp 20.430.000', pct: '18.0%', fraction: 0.180, color: '#8FD08A' },
      { name: 'DANA', amount: 'Rp 14.302.000', pct: '12.6%', fraction: 0.126, color: '#7BB8F5' },
    ],
    category: [
      { name: 'Housing', amount: 'Rp 54.028.000', pct: '47.6%', fraction: 0.476, color: '#D4A39A' },
      { name: 'Meal', amount: 'Rp 25.538.000', pct: '22.5%', fraction: 0.225, color: '#E8957B' },
      { name: 'Groceries', amount: 'Rp 14.528.000', pct: '12.8%', fraction: 0.128, color: '#A8C98F' },
      { name: 'Coffee', amount: 'Rp 7.604.000', pct: '6.7%', fraction: 0.067, color: '#C99E8E' },
    ],
  };

  function initBreakdownToggle() {
    const container = document.getElementById('breakdown-bars');
    if (!container) return;

    const renderMode = (mode) => {
      const rows = BREAKDOWN_DATA[mode] || BREAKDOWN_DATA.account;
      container.innerHTML = rows
        .map(
          (r) => `
          <div class="breakdown-row">
            <div class="breakdown-row-head">
              <span class="breakdown-name"><i class="sq" style="background:${r.color}"></i>${escapeHtml(r.name)}</span>
              <span class="breakdown-val">${r.amount} · <span class="text-muted">${r.pct}</span></span>
            </div>
            <canvas class="bayer-bar" data-fraction="${r.fraction}" data-color="${r.color}" height="8" aria-label="${escapeHtml(r.name)} ${r.pct}"></canvas>
          </div>
        `
        )
        .join('');

      document.querySelectorAll('[data-breakdown]').forEach((btn) => {
        const active = btn.dataset.breakdown === mode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });

      observeBayerBars();
      if (container.closest('[data-reveal-section="patterns"]')?.classList.contains('is-visible')) {
        container.querySelectorAll('canvas.bayer-bar').forEach((c, i) => {
          setTimeout(() => animateBayerBar(c, 460), i * 55);
        });
      }
    };

    document.querySelectorAll('[data-breakdown]').forEach((btn) => {
      btn.addEventListener('click', () => renderMode(btn.dataset.breakdown));
    });

    renderMode('account');
  }

  /* ========================================================================
     10. Passage 4: Interactive Calm-Pixel PIN Specimen
     ======================================================================== */

  function initPinSpecimen() {
    const DEMO_PIN = '2026';
    const MAX_ATTEMPTS = 3;
    let entered = '';
    let attemptsLeft = MAX_ATTEMPTS;
    let locked = false;
    let cooldownTimer = null;

    const slotsWrap = document.getElementById('pin-slots');
    const promptEl = document.getElementById('pin-prompt-text');
    const cooldownWrap = document.getElementById('pin-cooldown-wrap');
    const cooldownBar = document.getElementById('pin-cooldown-bar');
    const keypad = document.getElementById('pin-keypad');
    const resetBtn = document.getElementById('pin-reset-demo-btn');

    if (!slotsWrap || !promptEl || !keypad) return;

    const renderSlots = (state = 'default') => {
      const slots = slotsWrap.querySelectorAll('.pin-slot');
      slots.forEach((slot, i) => {
        slot.className = 'pin-slot';
        if (state === 'error') {
          slot.classList.add('is-error');
          slot.innerHTML = '<i class="pin-dot"></i>';
        } else if (state === 'success') {
          slot.classList.add('is-success');
          slot.innerHTML = '<i class="pin-dot"></i>';
        } else if (i < entered.length) {
          slot.classList.add('is-filled');
          slot.innerHTML = '<i class="pin-dot"></i>';
        } else if (i === entered.length) {
          slot.classList.add('is-active');
          slot.innerHTML = '<i class="pin-cursor"></i>';
        } else {
          slot.innerHTML = '<i class="pin-dash"></i>';
        }
      });
    };

    const resetDemo = () => {
      clearInterval(cooldownTimer);
      entered = '';
      attemptsLeft = MAX_ATTEMPTS;
      locked = false;
      slotsWrap.hidden = false;
      cooldownWrap.hidden = true;
      keypad.classList.remove('is-locked');
      resetBtn.hidden = true;
      promptEl.className = 'pin-prompt';
      promptEl.innerHTML = 'Enter 4-digit PIN <span class="text-muted">(demo: 2026)</span>';
      renderSlots();
    };

    const triggerLockout = () => {
      locked = true;
      slotsWrap.hidden = true;
      cooldownWrap.hidden = false;
      keypad.classList.add('is-locked');
      resetBtn.hidden = false;
      let sec = 10;
      const tick = () => {
        promptEl.className = 'pin-prompt is-error';
        promptEl.textContent = `Too many attempts · Wait ${sec}s`;
        if (cooldownBar) {
          cooldownBar.dataset.fraction = (sec / 10).toFixed(2);
          drawBayerBar(cooldownBar);
        }
        if (sec <= 0) {
          resetDemo();
        }
        sec--;
      };
      tick();
      cooldownTimer = setInterval(tick, 1000);
    };

    const checkPin = () => {
      if (entered === DEMO_PIN) {
        promptEl.className = 'pin-prompt is-success';
        promptEl.textContent = 'Unlocked · Local vault verified';
        renderSlots('success');
        resetBtn.hidden = false;
        setTimeout(() => {
          if (entered === DEMO_PIN) resetDemo();
        }, 2200);
        return;
      }

      attemptsLeft--;
      renderSlots('error');
      slotsWrap.classList.remove('is-shake');
      void slotsWrap.offsetWidth;
      slotsWrap.classList.add('is-shake');

      if (attemptsLeft <= 0) {
        setTimeout(triggerLockout, 360);
      } else {
        promptEl.className = 'pin-prompt is-error';
        promptEl.textContent = `Wrong PIN · ${attemptsLeft} attempt${attemptsLeft > 1 ? 's' : ''} left`;
        resetBtn.hidden = false;
        setTimeout(() => {
          entered = '';
          renderSlots();
        }, 420);
      }
    };

    keypad.addEventListener('click', (e) => {
      if (locked) return;
      const key = e.target.closest('[data-digit]');
      if (key && entered.length < 4) {
        entered += key.dataset.digit;
        renderSlots();
        if (entered.length === 4) checkPin();
      }
    });

    const backBtn = document.getElementById('pin-backspace');
    if (backBtn) {
      backBtn.addEventListener('click', () => {
        if (locked || entered.length === 0) return;
        entered = entered.slice(0, -1);
        renderSlots();
      });
    }

    if (resetBtn) resetBtn.addEventListener('click', resetDemo);

    renderSlots();
  }

  /* ========================================================================
     10b. Tap-Based Entry Form Mode (EntryMode.form / EntryFormSheet)
     ======================================================================== */

  function initEntryModeAndForm() {
    const termPanel = document.getElementById('mode-panel-terminal');
    const formPanel = document.getElementById('mode-panel-form');

    document.querySelectorAll('[data-entry-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.entryMode;
        if (termPanel) termPanel.hidden = mode !== 'terminal';
        if (formPanel) formPanel.hidden = mode !== 'form';
        document.querySelectorAll('[data-entry-mode]').forEach((b) => {
          const active = b.dataset.entryMode === mode;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
      });
    });

    const amountEl = document.getElementById('ef-amount-display');
    const descEl = document.getElementById('ef-desc-input');
    const accWrap = document.getElementById('ef-account-chips');
    const toWrap = document.getElementById('ef-to-chips');
    const toSection = document.getElementById('ef-to-section');
    const catWrap = document.getElementById('ef-category-chips');
    const catSection = document.getElementById('ef-cat-section');
    const accLabel = document.getElementById('ef-acc-label');
    const savedStatus = document.getElementById('ef-saved-status');
    const numpad = document.getElementById('ef-numpad');
    if (!amountEl || !accWrap || !catWrap || !numpad) return;

    const state = {
      type: 'expense',
      amount: 25_000,
      account: 'cash',
      toAccount: 'gopay',
      category: 'Meal',
      savedCount: 0,
    };

    const renderForm = () => {
      const sign = state.type === 'transfer' ? '→' : state.type === 'income' ? '+' : '−';
      amountEl.textContent = `${sign} Rp ${fmtDots(state.amount)}`;

      document.querySelectorAll('[data-ef-type]').forEach((b) => {
        const active = b.dataset.efType === state.type;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });

      const isTransfer = state.type === 'transfer';
      if (accLabel) accLabel.textContent = isTransfer ? 'FROM' : 'ACCOUNT';
      if (toSection) toSection.hidden = !isTransfer;
      if (catSection) catSection.hidden = isTransfer;

      accWrap.innerHTML = ACCOUNTS.map(
        (a) => `
        <button type="button" class="ef-choice-chip ${state.account === a.key ? 'is-selected' : ''}" data-ef-acc="${a.key}">
          <i class="sq" style="background:${a.color}"></i>${escapeHtml(a.label)}
        </button>
      `
      ).join('');

      if (isTransfer && toWrap) {
        toWrap.innerHTML = ACCOUNTS.filter((a) => a.key !== state.account)
          .map(
            (a) => `
            <button type="button" class="ef-choice-chip ${state.toAccount === a.key ? 'is-selected' : ''}" data-ef-to="${a.key}">
              <i class="sq" style="background:${a.color}"></i>${escapeHtml(a.label)}
            </button>
          `
          )
          .join('');
      }

      if (!isTransfer) {
        const cats = state.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
        if (!cats.some((c) => c.name === state.category)) state.category = cats[0].name;
        catWrap.innerHTML = cats
          .map(
            (c) => `
            <button type="button" class="ef-choice-chip ${state.category === c.name ? 'is-selected' : ''}" data-ef-cat="${escapeHtml(c.name)}">
              <i class="sq" style="background:${c.color}"></i>${escapeHtml(c.name)}
            </button>
          `
          )
          .join('');
      }
    };

    document.querySelectorAll('[data-ef-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.type = btn.dataset.efType;
        if (state.type === 'transfer' && state.toAccount === state.account) {
          state.toAccount = ACCOUNTS.find((a) => a.key !== state.account).key;
        }
        renderForm();
      });
    });

    accWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ef-acc]');
      if (!btn) return;
      state.account = btn.dataset.efAcc;
      if (state.toAccount === state.account) {
        state.toAccount = ACCOUNTS.find((a) => a.key !== state.account).key;
      }
      renderForm();
    });

    if (toWrap) {
      toWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-ef-to]');
        if (!btn) return;
        state.toAccount = btn.dataset.efTo;
        renderForm();
      });
    }

    catWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ef-cat]');
      if (!btn) return;
      state.category = btn.dataset.efCat;
      renderForm();
    });

    numpad.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-np]');
      if (!btn) return;
      const key = btn.dataset.np;
      if (key === 'clear') {
        state.amount = 0;
      } else if (key === 'back') {
        state.amount = Math.floor(state.amount / 10);
      } else if (key === '000' || key === 'k') {
        state.amount = Math.min(999_999_999, state.amount * 1000);
      } else if (key === 'jt') {
        state.amount = Math.min(999_999_999, state.amount * 1_000_000);
      } else {
        const next = Number(`${state.amount === 0 ? '' : state.amount}${key}`);
        if (next <= 999_999_999) state.amount = next;
      }
      renderForm();
    });

    const submitForm = (addMore) => {
      if (state.amount <= 0) {
        if (savedStatus) {
          savedStatus.textContent = 'Enter a valid amount';
          savedStatus.className = 'meta-micro text-expense';
        }
        return;
      }
      const fromAcc = getAccountMeta(state.account) || ACCOUNTS[0];
      const toAcc = getAccountMeta(state.toAccount) || ACCOUNTS[2];
      const desc = (descEl ? descEl.value.trim() : '') || (state.type === 'transfer' ? `${fromAcc.label} → ${toAcc.label}` : state.category);

      if (state.type === 'income') {
        const cat = getCategoryMeta(state.category);
        homeState.incomeTotal += state.amount;
        homeState.recent.unshift({
          title: capitalize(desc),
          date: '12/06',
          category: cat.name,
          account: fromAcc.label,
          color: cat.color,
          amount: state.amount,
          kind: 'income',
        });
      } else if (state.type === 'expense') {
        const cat = getCategoryMeta(state.category);
        homeState.expenseTotal += state.amount;
        homeState.recent.unshift({
          title: capitalize(desc),
          date: '12/06',
          category: cat.name,
          account: fromAcc.label,
          color: cat.color,
          amount: -state.amount,
          kind: 'expense',
        });
      } else {
        homeState.recent.unshift({
          title: `${fromAcc.label} → ${toAcc.label}`,
          date: '12/06',
          category: 'Transfer',
          account: 'Internal',
          color: '#FFD65A',
          amount: state.amount,
          kind: 'transfer',
        });
      }

      state.savedCount++;
      renderHomeSpecimen();
      showDeviceToast('Transaction saved');
      if (savedStatus) {
        savedStatus.textContent = addMore ? `${state.savedCount} saved · ready for next` : 'Transaction saved to Home preview';
        savedStatus.className = 'meta-micro text-income';
      }
      if (addMore) {
        state.amount = 0;
        if (descEl) descEl.value = '';
        renderForm();
      }
    };

    const saveMoreBtn = document.getElementById('ef-save-more-btn');
    const saveBtn = document.getElementById('ef-save-btn');
    if (saveMoreBtn) saveMoreBtn.addEventListener('click', () => submitForm(true));
    if (saveBtn) saveBtn.addEventListener('click', () => submitForm(false));

    renderForm();
  }

  /* ========================================================================
     11. Bilingual Copy Switcher (EN / ID)
     ======================================================================== */

  const TRANSLATIONS = {
    en: {
      skip: 'Skip to main content',
      'nav.workflow': 'Flow',
      'nav.capture': 'Capture',
      'nav.allowance': 'Allowance',
      'nav.patterns': 'Patterns',
      'nav.offline': 'Offline',
      'nav.privacy': 'Privacy',
      'hero.title': 'Type your spend. See today’s limit.',
      'hero.lead':
        'Offline-first personal finance for Android and iOS. Record daily transactions across banks, e-wallets, and cash in one terminal buffer—and know exactly how much you can still spend per day after savings.',
      'hero.ctaPrimary': 'Try live terminal',
      'hero.ctaSecondary': 'Walk the 3-step flow',
      'hero.t1': 'LOCAL SQLITE',
      'hero.t2': 'ZERO SIGN-UP',
      'hero.t3': 'DRIVE.FILE',
      'hero.t4': 'TERM // FORM',
      'specimen.label': 'LIVE SPECIMEN · SAMPLE DATA',
      'workflow.title': 'Check every line before it touches your balance.',
      'workflow.desc':
        'Scroll to walk through a real capture session. Coinsole parses each line as you write, flags only what needs attention, and recalculates your daily allowance the instant you save.',
      'workflow.s1Title': 'Write natural lines across dates',
      'workflow.s1Desc': 'Accounts highlight inline—no @ or # syntax to memorize.',
      'workflow.s2Title': 'Assign new categories once',
      'workflow.s2Desc': 'Tap pick cat ▾ to fix flagged lines; Coinsole remembers the item next time.',
      'workflow.s3Title': 'Save ready lines, keep the rest',
      'workflow.s3Desc': "Partial save commits clean lines immediately and updates Today's allowance.",
      'rail.title': 'Every detail built for real daily ledgers.',
      'rail.desc':
        'Accounts, transfers with admin fees, pace-tracked budgets, safe archiving, and optional Drive backup—quietly engineered in Flutter and Drift SQLite.',
      'rail.c1Title': 'Budgets with pace ticks',
      'rail.c1Desc': 'Set optional limits per category with daily or weekly pace markers. New periods carry over your previous budgets automatically.',
      'rail.c2Title': 'Transfers + linked admin fee',
      'rail.c2Desc': 'Move money between accounts without inflating income or expenses. Transfer fees are recorded as a linked expense row automatically.',
      'rail.c3Title': 'Adjust balance anytime',
      'rail.c3Desc': 'Enter the real balance shown in your bank app—Coinsole records only the difference as an adjustment outside income and expense charts.',
      'rail.c4Title': 'Archive, never break history',
      'rail.c4Desc': 'Accounts and categories still referenced by past transactions are archived instead of deleted, and can be restored whenever needed.',
      'rail.c5Title': 'Protected Google Sheets backup',
      'rail.c5Desc': 'Optional debounced backup to one spreadsheet in your own Drive. New installs ask before overwriting an existing cloud copy.',
      'faq.title': 'Things people ask.',
      'faq.desc': 'Straight answers about offline storage, entry modes, and backup scope.',
      'faq.q1': 'Do I have to type transactions in terminal mode?',
      'faq.a1': 'No. You can switch between Terminal (multi-line quick capture) and Form (tap-based sheet with a built-in dark numpad) anytime in Settings.',
      'faq.q2': 'Does Coinsole work completely offline without an account?',
      'faq.a2': 'Yes. Every screen, budget pace, heatmap, and chart is computed locally from an on-device Drift SQLite database. There is no sign-up and no Coinsole server.',
      'faq.q3': 'How is Today’s allowance calculated?',
      'faq.a3': 'Coinsole takes the larger of your period Salary Amount and recorded income, subtracts your savings target (plus extra savings moved in) and expenses, and divides by the days remaining in your salary period.',
      'faq.q4': 'What can Google Sheets backup see in my Google Drive?',
      'faq.a4': 'Coinsole only requests the non-sensitive drive.file scope—it can access only the single “Coinsole Backup” spreadsheet it creates in your own Drive, never any other file.',
      'faq.q5': 'What happens if I forget my 4-digit PIN?',
      'faq.a5': 'Because there is no remote server holding your identity, Forgot PIN appears after six wrong attempts and performs a confirmed local wipe (requiring you to type DELETE). Any prior Google Sheets backup in your Drive remains intact for restore.',
      'capture.title': 'Type lines like a terminal—or tap through a fast form.',
      'capture.desc':
        'Choose your entry mode in Settings. Log a whole day across dates in a Termux-inspired buffer with no @ or #, or switch to the tap-based New entry sheet with a built-in dark numpad and Save & add more.',
      'capture.modeLabel': 'Entry mode',
      'form.title': 'Tap-based New entry sheet',
      'form.note':
        'Prefer tapping over typing? Switch Entry mode to Form in Settings—same accounts, categories, and instant Home updates.',
      'form.h1Title': 'Built-in dark numpad',
      'form.h1Desc': 'Quick 000, k, and jt multipliers keep one-handed entry fast without leaving the sheet.',
      'form.h2Title': 'Last-used account memory',
      'form.h2Desc': 'Remembers your last account automatically and filters categories by Expense or Income.',
      'form.h3Title': 'Save & add more',
      'form.h3Desc': 'Log several receipts back-to-back while keeping the sheet open and counting saved entries.',
      'capture.syntaxTitle': 'Line grammar',
      'capture.syntaxNote': 'Click any example to load it into the live buffer on the right.',
      'capture.ex1': 'Expense default · numbers < 1.000 multiply by 1.000',
      'capture.ex2': 'Leading + marks income · 5jt parses as 5.000.000',
      'capture.ex3': 'Account-first transfer · optional linked Admin Fee expense',
      'capture.ex4': 'New item prompts once, then remembers its category next time',
      'capture.ex5': 'Date-only line starts a new date block automatically',
      'capture.reset': 'Reset demo',
      'allowance.title': 'Built around your salary period, not the calendar.',
      'allowance.desc':
        'Your savings target is set aside on day one. Every expense shrinks the pool for the remaining days; moving extra into a savings account protects that surplus automatically.',
      'allowance.todayLabel': "Today's allowance",
      'allowance.ctrlSalary': 'Period salary / income',
      'allowance.ctrlSavings': 'Savings target (set aside day 1)',
      'allowance.ctrlSpent': 'Spent so far this period',
      'allowance.ctrlDay': 'Current day in 30-day period',
      'patterns.title': 'See spending intensity without guilt.',
      'patterns.desc':
        'A 16-week daily heatmap surfaces weekly spikes alongside calm Bayer-dithered breakdowns by account and category—so grocery runs look like patterns, not failures.',
      'patterns.tapHint': 'Click any day square to inspect',
      'arch.title': 'Your ledger stays on your phone.',
      'arch.desc':
        'No account creation, no analytics SDK, no developer server holding your finances. Backup to your own Google Sheets only if you choose to.',
      'arch.r1Title': 'On-device SQLite',
      'arch.r1Desc':
        'Every summary, daily allowance, budget pace, and chart runs locally via Drift SQLite. Airplane mode is a first-class state.',
      'arch.r2Title': 'Optional Google Sheets backup',
      'arch.r2Desc':
        'Uses only the narrow drive.file scope to write one spreadsheet (“Coinsole Backup”) in your own Drive. Includes a restore-decision guard so an empty install never overwrites an existing backup.',
      'arch.r3Title': 'Salted SHA-256 PIN lock',
      'arch.r3Desc':
        'Your 4-digit PIN is salted with a cryptographic random salt, hashed with SHA-256, and kept in secure device storage. Six wrong tries trigger a 30-second cooldown; Forgot PIN requires typing DELETE to wipe local data safely.',
      'arch.r4Title': 'Ready on first launch',
      'arch.r4Desc':
        'Starts with seeded accounts, default categories, and your current period out of the box—with non-destructive archiving for categories or accounts still in use. Zero ads or analytics.',
      'close.title': 'Calm personal finance for Android and iOS.',
      'close.desc':
        'Built with Flutter and Drift SQLite. Offline from the first launch, with your daily number always one glance away.',
      'close.cta1': 'Try the terminal above',
      'close.cta2': 'Read Privacy Policy',
      'footer.privacy': 'Privacy Policy',
      'footer.contact': 'Contact',
    },
    id: {
      skip: 'Langsung ke konten utama',
      'nav.workflow': 'Alur',
      'nav.capture': 'Catat',
      'nav.allowance': 'Jatah Harian',
      'nav.patterns': 'Pola',
      'nav.offline': 'Offline',
      'nav.privacy': 'Privasi',
      'hero.title': 'Ketik belanjamu. Lihat batas hari ini.',
      'hero.lead':
        'Keuangan pribadi offline-first untuk Android dan iOS. Catat transaksi harian lintas bank, e-wallet, dan tunai di satu buffer terminal—dan tahu persis sisa jatah belanja aman per hari setelah tabungan.',
      'hero.ctaPrimary': 'Coba terminal langsung',
      'hero.ctaSecondary': 'Lihat alur 3 langkah',
      'hero.t1': 'SQLITE LOKAL',
      'hero.t2': 'TANPA DAFTAR',
      'hero.t3': 'DRIVE.FILE',
      'hero.t4': 'TERM // FORM',
      'specimen.label': 'SPESIMEN LIVE · DATA CONTOH',
      'workflow.title': 'Periksa tiap baris sebelum masuk ke saldo.',
      'workflow.desc':
        'Scroll untuk mengikuti sesi pencatatan sungguhan. Coinsole membaca tiap baris saat kamu menulis, menandai hanya yang perlu dilengkapi, dan menghitung ulang jatah harian begitu disimpan.',
      'workflow.s1Title': 'Tulis baris alami lintas tanggal',
      'workflow.s1Desc': 'Nama rekening langsung tersorot inline—tanpa simbol @ atau #.',
      'workflow.s2Title': 'Pilih kategori baru sekali saja',
      'workflow.s2Desc': 'Ketuk pick cat ▾ untuk baris yang ditandai; selanjutnya otomatis diingat.',
      'workflow.s3Title': 'Simpan yang siap, sisanya tetap aman',
      'workflow.s3Desc': 'Simpan parsial langsung memperbarui jatah harian tanpa menghapus baris yang belum selesai.',
      'rail.title': 'Setiap detail dirancang untuk catatan harian nyata.',
      'rail.desc':
        'Multi-rekening, transfer dengan biaya admin, budget dengan penanda pace, arsip aman, dan backup Drive opsional—dibangun rapi dengan Flutter & Drift SQLite.',
      'rail.c1Title': 'Budget dengan penanda pace',
      'rail.c1Desc': 'Atur batas opsional tiap kategori lengkap dengan garis pace harian/mingguan. Periode baru otomatis menyalin budget sebelumnya.',
      'rail.c2Title': 'Transfer + biaya admin tertaut',
      'rail.c2Desc': 'Pindah dana antar rekening tanpa mengacaukan grafik pemasukan/pengeluaran. Biaya admin tercatat terpisah sebagai pengeluaran tertaut.',
      'rail.c3Title': 'Sesuaikan saldo kapan saja',
      'rail.c3Desc': 'Masukkan saldo riil di aplikasi bank—Coinsole mencatat selisihnya saja sebagai penyesuaian di luar grafik belanja.',
      'rail.c4Title': 'Arsip aman, histori tetap utuh',
      'rail.c4Desc': 'Rekening dan kategori yang masih dipakai transaksi lama diarsipkan, bukan dihapus paksa, dan bisa dipulihkan kapan pun.',
      'rail.c5Title': 'Backup Google Sheets terjaga',
      'rail.c5Desc': 'Backup opsional ke satu spreadsheet di Drive milikmu. Instalasi baru selalu bertanya sebelum menimpa backup lama.',
      'faq.title': 'Yang sering ditanyakan.',
      'faq.desc': 'Jawaban ringkas seputar penyimpanan offline, mode input, dan izin backup.',
      'faq.q1': 'Apakah wajib mengetik lewat mode terminal?',
      'faq.a1': 'Tidak. Kamu bebas berpindah antara mode Terminal (catat banyak baris cepat) dan Form (sheet ketuk dengan numpad gelap bawaan) kapan saja di Settings.',
      'faq.q2': 'Apakah Coinsole berjalan penuh offline tanpa daftar akun?',
      'faq.a2': 'Ya. Semua layar, pace budget, heatmap, dan grafik dihitung lokal dari database Drift SQLite di HP-mu. Tanpa login dan tanpa server Coinsole.',
      'faq.q3': 'Bagaimana jatah harian dihitung?',
      'faq.a3': 'Coinsole mengambil nilai terbesar antara Gaji Periode dan total pemasukan, dikurangi target tabungan (dan tabungan ekstra) serta pengeluaran, lalu dibagi sisa hari periode berjalan.',
      'faq.q4': 'Apa saja yang bisa diakses Backup Google Sheets?',
      'faq.a4': 'Coinsole hanya meminta scope non-sensitif drive.file—aplikasi hanya bisa mengakses satu file “Coinsole Backup” yang dibuatnya sendiri di Drive-mu.',
      'faq.q5': 'Bagaimana jika saya lupa PIN 4-digit?',
      'faq.a5': 'Karena tidak ada server yang menyimpan identitasmu, opsi Lupa PIN muncul setelah enam kali salah dan melakukan reset lokal (dengan mengetik DELETE). Backup Google Sheets di Drive tetap aman untuk di-restore.',
      'capture.title': 'Ketik gaya terminal—atau catat lewat form ketuk cepat.',
      'capture.desc':
        'Pilih mode input di Settings. Tulis transaksi seharian lintas tanggal di buffer gaya Termux tanpa @ atau #, atau pindah ke sheet New entry berbasis ketuk dengan numpad gelap dan Save & add more.',
      'capture.modeLabel': 'Mode input',
      'form.title': 'Sheet New entry berbasis ketuk',
      'form.note':
        'Lebih suka mengetuk daripada mengetik? Ganti Entry mode ke Form di Settings—rekening, kategori, dan update Home tetap sama.',
      'form.h1Title': 'Numpad gelap bawaan',
      'form.h1Desc': 'Tombol cepat 000, k, dan jt membuat input satu tangan tetap kilat tanpa keluar dari sheet.',
      'form.h2Title': 'Ingat rekening terakhir',
      'form.h2Desc': 'Otomatis memilih rekening terakhir dipakai dan menyaring kategori sesuai Pengeluaran atau Pemasukan.',
      'form.h3Title': 'Save & add more',
      'form.h3Desc': 'Catat beberapa struk beruntun tanpa menutup sheet sambil menghitung jumlah transaksi tersimpan.',
      'capture.syntaxTitle': 'Sintaks baris',
      'capture.syntaxNote': 'Klik contoh mana saja untuk langsung memuatnya ke buffer di kanan.',
      'capture.ex1': 'Default pengeluaran · angka < 1.000 otomatis dikali 1.000',
      'capture.ex2': 'Awali + untuk pemasukan · 5jt terbaca 5.000.000',
      'capture.ex3': 'Awali nama rekening untuk transfer · dukung biaya admin',
      'capture.ex4': 'Barang baru cukup pilih sekali, selanjutnya otomatis diingat',
      'capture.ex5': 'Baris tanggal otomatis memisahkan blok tanggal transaksi',
      'capture.reset': 'Reset demo',
      'allowance.title': 'Mengikuti periode gajimu, bukan kalender.',
      'allowance.desc':
        'Target tabungan langsung disisihkan sejak hari pertama. Setiap pengeluaran menghitung ulang sisa dana untuk hari-hari tersisa; memindahkan dana ekstra ke rekening tabungan langsung melindunginya.',
      'allowance.todayLabel': 'Jatah hari ini',
      'allowance.ctrlSalary': 'Gaji / pemasukan periode',
      'allowance.ctrlSavings': 'Target tabungan (disisihkan hari 1)',
      'allowance.ctrlSpent': 'Pengeluaran sejauh ini',
      'allowance.ctrlDay': 'Hari berjalan (periode 30 hari)',
      'patterns.title': 'Lihat intensitas belanja tanpa merasa bersalah.',
      'patterns.desc':
        'Heatmap 16 minggu menampilkan ritme pengeluaran harian bersama rincian per rekening dan kategori memakai bar Bayer dither—sehingga belanja mingguan terbaca sebagai pola, bukan kegagalan.',
      'patterns.tapHint': 'Klik kotak tanggal mana saja untuk melihat rincian',
      'arch.title': 'Catatan keuanganmu tetap di HP-mu.',
      'arch.desc':
        'Tanpa buat akun, tanpa SDK analytics, tanpa server pengembang yang menyimpan datamu. Backup ke Google Sheets milikmu sendiri hanya bila kamu mengaktifkannya.',
      'arch.r1Title': 'SQLite langsung di perangkat',
      'arch.r1Desc':
        'Setiap ringkasan, jatah harian, laju budget, dan grafik dihitung lokal lewat Drift SQLite. Mode pesawat berjalan penuh tanpa hambatan.',
      'arch.r2Title': 'Backup Google Sheets opsional',
      'arch.r2Desc':
        'Hanya meminta izin drive.file untuk membuat satu spreadsheet (“Coinsole Backup”) di Drive-mu sendiri. Dilengkapi penjaga restore agar instalasi baru tidak menimpa backup lama.',
      'arch.r3Title': 'Kunci PIN salted SHA-256',
      'arch.r3Desc':
        'PIN 4-digit di-hash dengan random salt + SHA-256 di penyimpanan aman perangkat. Enam kali salah memicu jeda 30 detik; Lupa PIN mensyaratkan mengetik DELETE untuk reset lokal.',
      'arch.r4Title': 'Langsung siap sejak pertama dibuka',
      'arch.r4Desc':
        'Sudah dilengkapi rekening awal, kategori bawaan, dan periode berjalan sejak pertama kali jalan—ditambah arsip aman (tanpa hapus paksa) untuk kategori & rekening yang masih dipakai. Bebas iklan dan pelacakan.',
      'close.title': 'Keuangan pribadi yang tenang untuk Android dan iOS.',
      'close.desc':
        'Dibangun dengan Flutter dan Drift SQLite. Berjalan offline sejak pertama dibuka, dengan angka jatah harian selalu mudah dibaca.',
      'close.cta1': 'Coba terminal di atas',
      'close.cta2': 'Baca Kebijakan Privasi',
      'footer.privacy': 'Kebijakan Privasi',
      'footer.contact': 'Kontak',
    },
  };

  function applyLanguage(lang) {
    const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n;
      if (!dict[key]) return;
      delete el.dataset.splitDone;
      if (el.id === 'hero-decode-title') {
        const parts = dict[key].split('. ');
        el.innerHTML = parts.length === 2 ? `${escapeHtml(parts[0])}.<br>${escapeHtml(parts[1])}` : escapeHtml(dict[key]);
        runGlyphDecode(el, 440);
      } else {
        el.textContent = dict[key];
      }
    });
    document.querySelectorAll('.lang-btn').forEach((btn) => {
      const active = btn.dataset.lang === lang;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const heroTitle = document.getElementById('hero-decode-title');
    if (heroTitle) runGlyphDecode(heroTitle, 520);
    document.querySelectorAll('.kinetic-title.is-decoded').forEach((t) => {
      const r = t.getBoundingClientRect();
      if (r.bottom > 0 && r.top < window.innerHeight) {
        runGlyphDecode(t, 520);
      }
    });
    try {
      localStorage.setItem('coinsole-lang', lang);
    } catch (_) {}
  }

  function initLanguageSwitcher() {
    document.querySelectorAll('.lang-btn').forEach((btn) => {
      btn.addEventListener('click', () => applyLanguage(btn.dataset.lang));
    });
    let saved = 'en';
    try {
      saved = localStorage.getItem('coinsole-lang') || 'en';
    } catch (_) {}
    if (saved !== 'en') applyLanguage(saved);
  }

  /* ========================================================================
     12. Hardware Terminal Motion Engine:
         - Sharp ASCII Register Glyph Decode (zero typewriter, zero jitter)
         - Mechanical Hero Rear/Front Hardware Plate Separation on Scroll
         - Sticky Pinned 3-Step Shutter Track (#workflow)
         - Diagonal Gold-Flash Heatmap + Horizontal Feature Rail
     ======================================================================== */

  // Hybrid Pixel-Shard -> Gold Crest -> ASCII Register -> Final Char decode
  // Exact 1ch IBM Plex Mono geometry: zero layout jump, zero font-fallback wrap bugs
  const DECODE_GLYPHS = '_=+#$:0179<>';

  function runGlyphDecode(el, duration = 640) {
    if (!el) return;
    if (el._decodeRaf) {
      cancelAnimationFrame(el._decodeRaf);
      el._decodeRaf = null;
      if (el._decodeTargetHtml) el.innerHTML = el._decodeTargetHtml;
    }
    const rawHtml = el.innerHTML;
    el._decodeTargetHtml = rawHtml;
    if (prefersReducedMotion()) return;

    // Preserve <br> tags and wrap words in .dg-word so characters never break mid-word
    const frag = document.createDocumentFragment();
    const cells = [];
    let charIndex = 0;

    const appendText = (text) => {
      const normalized = text.replace(/\s+/g, ' ');
      const tokens = normalized.split(/( )/);
      for (const tok of tokens) {
        if (!tok) continue;
        if (tok === ' ') {
          frag.appendChild(document.createTextNode(' '));
          continue;
        }
        const wordSpan = document.createElement('span');
        wordSpan.className = 'dg-word';
        for (const ch of tok) {
          const cell = document.createElement('span');
          cell.className = 'dg-ch dg-sparse';
          cell.textContent = '\u00A0';
          wordSpan.appendChild(cell);
          cells.push({
            el: cell,
            target: ch,
            idx: charIndex,
            jitter: (charIndex * 5) % 3,
            stage: -1,
          });
          charIndex++;
        }
        frag.appendChild(wordSpan);
      }
    };

    const childList = Array.from(el.childNodes);
    for (const node of childList) {
      if (node.nodeType === Node.TEXT_NODE) {
        const trimmed = node.data.replace(/^\s*\n\s*|\s*\n\s*$/g, '');
        if (trimmed) appendText(trimmed);
      } else if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'BR') {
        frag.appendChild(document.createElement('br'));
      } else if (node.textContent) {
        appendText(node.textContent);
      }
    }

    const total = cells.length;
    if (!total) return;

    el.innerHTML = '';
    el.appendChild(frag);

    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      // Slight ease-out wave front sweeping across all characters
      const eased = 1 - Math.pow(1 - t, 1.35);
      const lockedCursor = eased * (total + 9) - 2;
      const tick = Math.floor(now / 34);

      for (const c of cells) {
        const dist = c.idx - lockedCursor + c.jitter * 0.55;
        if (dist <= 0) {
          if (c.stage !== 4) {
            c.stage = 4;
            c.el.className = 'dg-ch';
            c.el.textContent = c.target;
          }
        } else if (dist <= 3.6) {
          // Active ASCII register lock-in right before final letter
          if (c.stage !== 3) {
            c.stage = 3;
            c.el.className = 'dg-ch dg-ascii';
          }
          c.el.textContent = DECODE_GLYPHS[(c.idx * 7 + tick) % DECODE_GLYPHS.length];
        } else if (dist <= 6.2) {
          // Gold pixel shard crest
          if (c.stage !== 2) {
            c.stage = 2;
            c.el.className = 'dg-ch dg-gold';
            c.el.textContent = '\u00A0';
          }
        } else if (dist <= 11.5) {
          // Dense bright Bayer pixel shards
          if (c.stage !== 1) {
            c.stage = 1;
            c.el.className = 'dg-ch dg-dense';
            c.el.textContent = '\u00A0';
          }
        } else {
          // Far-ahead sparse pixel dust
          if (c.stage !== 0) {
            c.stage = 0;
            c.el.className = 'dg-ch dg-sparse';
            c.el.textContent = '\u00A0';
          }
        }
      }

      if (t < 1) {
        el._decodeRaf = requestAnimationFrame(step);
      } else {
        el.innerHTML = rawHtml;
        el._decodeRaf = null;
      }
    };

    el._decodeRaf = requestAnimationFrame(step);
  }

  function initStickyWorkflowTrack() {
    const track = document.getElementById('workflow');
    const stepBtns = Array.from(document.querySelectorAll('[data-wf-step]'));
    const frames = Array.from(document.querySelectorAll('[data-wf-frame]'));
    const stepsList = document.getElementById('wf-steps');
    if (!track || !stepBtns.length || !frames.length) return;

    let currentStep = 0;
    const isNarrow = () => window.innerWidth <= 900;

    const showStep = (idx) => {
      if (idx === currentStep && frames[idx].classList.contains('is-on')) return;
      currentStep = idx;
      stepBtns.forEach((b, i) => {
        if (i === idx) b.setAttribute('aria-current', 'step');
        else b.removeAttribute('aria-current');
      });
      frames.forEach((f, i) => {
        f.classList.toggle('is-on', i === idx);
        f.classList.toggle('is-past', i < idx);
      });
      if (stepsList) stepsList.style.setProperty('--step', String(idx));

      if (idx === 2) {
        const wfBar = document.getElementById('wf-dither-bar');
        if (wfBar) animateBayerBar(wfBar, 580);
      }
    };

    const getRoom = () => Math.max(1, track.offsetHeight - track.firstElementChild.offsetHeight);

    const followScroll = () => {
      if (isNarrow()) return;
      const rect = track.getBoundingClientRect();
      const raw = (-rect.top + 66) / getRoom();
      const p = Math.max(0, Math.min(0.999, raw));
      showStep(Math.floor(p * 3));
    };

    stepBtns.forEach((btn, i) => {
      btn.addEventListener('click', () => {
        if (isNarrow()) {
          showStep(i);
          return;
        }
        const targetTop = track.offsetTop - 66 + (getRoom() * (i + 0.5)) / 3;
        window.scrollTo({
          top: targetTop,
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        });
        showStep(i);
      });
    });

    window.addEventListener('scroll', followScroll, { passive: true });
    window.addEventListener('resize', followScroll, { passive: true });
    showStep(0);
    followScroll();
  }

  function initFeatureRail() {
    const rail = document.getElementById('feature-rail');
    const prevBtn = document.getElementById('rail-prev');
    const nextBtn = document.getElementById('rail-next');
    if (!rail || !prevBtn || !nextBtn) return;

    const syncButtons = () => {
      prevBtn.disabled = rail.scrollLeft <= 4;
      nextBtn.disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 8;
    };

    prevBtn.addEventListener('click', () => {
      rail.scrollBy({ left: -340, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    });
    nextBtn.addEventListener('click', () => {
      rail.scrollBy({ left: 340, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    });

    rail.addEventListener('scroll', syncButtons, { passive: true });
    window.addEventListener('resize', syncButtons, { passive: true });
    syncButtons();
  }

  function runCaptureTerminalStream() {
    if (prefersReducedMotion()) return;
    const sbBuf = document.getElementById('sb-buffer-list');
    const sbRec = document.getElementById('sb-receipt-list');
    if (!sbBuf || !sbRec) return;

    const snapshot = bufferLines.map((l) => ({ ...l }));
    let cancelled = false;
    let timer = null;

    const cancelStream = () => {
      if (cancelled) return;
      cancelled = true;
      clearTimeout(timer);
      bufferLines = snapshot;
      focusedLineId = bufferLines[Math.min(4, bufferLines.length - 1)]?.id || bufferLines[0]?.id;
      renderCaptureSurfaces();
    };

    const sandboxEl = document.getElementById('main-sandbox');
    if (sandboxEl) {
      sandboxEl.addEventListener('pointerdown', cancelStream, { once: true });
      sandboxEl.addEventListener('keydown', cancelStream, { once: true });
    }

    let step = 1;
    const next = () => {
      if (cancelled) return;
      bufferLines = snapshot.slice(0, step);
      focusedLineId = bufferLines[bufferLines.length - 1].id;
      renderCaptureSurfaces();

      const tiles = document.querySelectorAll('#sb-buffer-list .buf-tile');
      const lastTile = tiles[tiles.length - 1];
      if (lastTile) lastTile.classList.add('is-stream-in');

      const recRows = document.querySelectorAll('#sb-receipt-list .sb-receipt-item');
      const lastRec = recRows[recRows.length - 1];
      if (lastRec) lastRec.classList.add('is-stream-in');

      if (step < snapshot.length) {
        step++;
        timer = setTimeout(next, 145);
      } else {
        timer = setTimeout(() => {
          if (cancelled) return;
          focusedLineId = bufferLines[Math.min(4, bufferLines.length - 1)]?.id || bufferLines[0]?.id;
          renderCaptureSurfaces();
        }, 180);
      }
    };

    timer = setTimeout(next, 180);
  }

  function initScrollMotion() {
    const progressBar = document.getElementById('scroll-progress-bar');
    const pctReadout = document.getElementById('scroll-pct-readout');
    const cwdEl = document.getElementById('header-cwd');
    const navLinks = Array.from(document.querySelectorAll('.site-nav a[data-nav-section]'));
    const sections = Array.from(document.querySelectorAll('[data-reveal-section]'));
    const rearPlate = document.getElementById('bay-rear-plate');
    const frontDevice = document.getElementById('app-specimen');
    const manifestCopy = document.getElementById('manifest-copy');
    const heroTitle = document.getElementById('hero-decode-title');
    const supportsCssScrollTimeline =
      typeof CSS !== 'undefined' && CSS.supports && CSS.supports('animation-timeline: scroll()');
    const reduced = prefersReducedMotion();

    if (!reduced) {
      document.documentElement.classList.add('has-motion');
    }

    let scrollTicking = false;
    const syncScroll = () => {
      scrollTicking = false;
      const vh = window.innerHeight || 900;
      const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      const docHeight = document.documentElement.scrollHeight - vh;
      const ratio = docHeight > 0 ? Math.max(0, Math.min(1, scrollTop / docHeight)) : 0;

      if (progressBar && !supportsCssScrollTimeline) {
        progressBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }
      if (pctReadout) {
        const pct = Math.round(ratio * 100);
        pctReadout.textContent = `${String(pct).padStart(2, '0')}%`;
        pctReadout.style.color = pct > 2 ? '#FFD65A' : '';
      }

      // Active nav link spy + live terminal cwd
      let activeId = '';
      const probeY = scrollTop + vh * 0.34;
      for (const sec of sections) {
        if (!sec.id) continue;
        if (sec.offsetTop <= probeY) activeId = sec.id;
      }
      navLinks.forEach((link) => {
        link.classList.toggle('is-current', link.dataset.navSection === activeId);
      });
      if (cwdEl) {
        const cwdMap = {
          '': '~/home',
          workflow: '~/flow',
          capture: '~/capture',
          allowance: '~/allowance',
          patterns: '~/patterns',
          features: '~/ledger',
          architecture: '~/offline',
          faq: '~/faq',
        };
        const nextCwd = cwdMap[activeId] || '~/home';
        if (cwdEl.textContent !== nextCwd) {
          cwdEl.textContent = nextCwd;
          cwdEl.style.color = activeId ? '#FFD65A' : '';
        }
      }

      // Mechanical Hero Rear/Front plate separation on scroll
      const heroProgress = Math.max(0, Math.min(1, scrollTop / (vh * 0.85)));

      if (!reduced && window.innerWidth > 1120) {
        if (rearPlate) {
          const rx = heroProgress * 44;
          const ry = -heroProgress * 32;
          rearPlate.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0)`;
          rearPlate.style.opacity = String(Math.max(0.2, 0.72 - heroProgress * 0.45).toFixed(2));
        }
        if (frontDevice) {
          const fy = -heroProgress * 18;
          frontDevice.style.transform = `translate3d(0, ${fy.toFixed(1)}px, 0)`;
        }
        if (manifestCopy) {
          const cy = heroProgress * 24;
          manifestCopy.style.transform = `translate3d(0, ${cy.toFixed(1)}px, 0)`;
          manifestCopy.style.opacity = String(Math.max(0.25, 1 - heroProgress * 0.75).toFixed(2));
        }
      }
    };

    window.addEventListener(
      'scroll',
      () => {
        if (!scrollTicking) {
          scrollTicking = true;
          requestAnimationFrame(syncScroll);
        }
      },
      { passive: true }
    );
    window.addEventListener('resize', syncScroll, { passive: true });
    initStickyWorkflowTrack();
    initFeatureRail();

    // Sharp Hero Glyph Decode + Bayer bar sweep on boot
    if (heroTitle) setTimeout(() => runGlyphDecode(heroTitle, 600), 60);
    if (!reduced) {
      requestAnimationFrame(() => {
        document.querySelectorAll('#app-specimen [data-screen-panel="home"] canvas.bayer-bar').forEach((bar, i) => {
          setTimeout(() => animateBayerBar(bar, 560), 140 + i * 75);
        });
      });
    }

    syncScroll();

    const kineticTitles = Array.from(document.querySelectorAll('[data-reveal-section] .kinetic-title'));

    if (reduced || typeof IntersectionObserver === 'undefined') {
      sections.forEach((s) => s.classList.add('is-visible'));
      kineticTitles.forEach((t) => t.classList.add('is-decoded'));
      return;
    }

    // Dedicated focal-zone observer for section titles:
    // Waits until the heading itself is fully visible AND at least ~26% up from the bottom edge
    const decodeTitleNow = (title, animate = true) => {
      if (title.classList.contains('is-decoded')) return;
      title.classList.add('is-decoded');
      if (animate) runGlyphDecode(title, 660);
    };

    const titleObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          decodeTitleNow(entry.target, true);
          titleObserver.unobserve(entry.target);
        }
      },
      { threshold: 0.9, rootMargin: '-4% 0px -26% 0px' }
    );

    kineticTitles.forEach((t) => titleObserver.observe(t));

    // Safety net for fast scrolls / hash jumps: never leave a passed title invisible
    const sweepPassedTitles = () => {
      const vh = window.innerHeight || 900;
      const focalLine = vh * 0.74;
      for (const t of kineticTitles) {
        if (t.classList.contains('is-decoded')) continue;
        const r = t.getBoundingClientRect();
        if (r.bottom <= 0) {
          decodeTitleNow(t, false);
          titleObserver.unobserve(t);
        } else if (r.bottom <= focalLine && r.top >= 0) {
          decodeTitleNow(t, true);
          titleObserver.unobserve(t);
        }
      }
    };
    window.addEventListener('scroll', sweepPassedTitles, { passive: true });
    sweepPassedTitles();

    const triggerSectionMaterial = (sec) => {
      const kind = sec.dataset.revealSection;
      if (kind === 'capture') {
        runCaptureTerminalStream();
      } else if (kind === 'allowance') {
        const simBar = document.getElementById('sim-dither-bar');
        const simNum = document.getElementById('sim-daily-val');
        const salary = Number(document.getElementById('rng-salary')?.value || 12_500_000);
        const savings = Number(document.getElementById('rng-savings')?.value || 1_000_000);
        const spent = Number(document.getElementById('rng-spent')?.value || 4_982_000);
        const day = Number(document.getElementById('rng-day')?.value || 13);
        const daysLeft = Math.max(1, 30 - day + 1);
        const daily = Math.round((salary - savings - spent) / daysLeft);
        if (simBar) setTimeout(() => animateBayerBar(simBar, 720), 160);
        if (simNum) animateNumberTick(simNum, daily, fmtRp, 680);
      } else if (kind === 'patterns') {
        const cells = sec.querySelectorAll('#main-heatmap .hm-btn');
        cells.forEach((cell) => {
          const wave = Number(cell.style.getPropertyValue('--wave') || 0);
          setTimeout(() => {
            cell.classList.add('is-gold-flash');
            setTimeout(() => cell.classList.remove('is-gold-flash'), 170);
          }, 80 + wave * 18);
        });
        sec.querySelectorAll('#breakdown-bars canvas.bayer-bar').forEach((bar, i) => {
          setTimeout(() => animateBayerBar(bar, 620), 240 + i * 95);
        });
      } else if (kind === 'features') {
        sec.querySelectorAll('canvas.bayer-bar').forEach((bar) => {
          setTimeout(() => animateBayerBar(bar, 580), 220);
        });
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const sec = entry.target;
          if (!sec.classList.contains('is-visible')) {
            sec.classList.add('is-visible');
            triggerSectionMaterial(sec);
            setTimeout(() => sec.classList.add('is-settled'), 900);
          }
          observer.unobserve(sec);
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -18% 0px' }
    );

    sections.forEach((sec) => observer.observe(sec));
  }

  /* ========================================================================
     Boot
     ======================================================================== */

  function quickCommitTransaction(raw) {
    const parsed = parseEntryLine({ id: Date.now(), raw, categoryOverride: null }, '12/06', 'cash');
    if (!parsed || (parsed.kind !== 'expense' && parsed.kind !== 'income' && parsed.kind !== 'transfer') || !parsed.amount) {
      return { ok: false, message: 'Format: kopi 18 gopay  or  + bonus 500k bca' };
    }

    const cat =
      parsed.category ||
      getCategoryMeta(parsed.kind === 'income' ? 'Other' : 'Meal');
    const accLabel = parsed.account ? parsed.account.label : 'Cash';

    if (parsed.kind === 'income') {
      homeState.incomeTotal += parsed.amount;
      homeState.recent.unshift({
        title: parsed.title,
        date: '12/06',
        category: cat.name,
        account: accLabel,
        color: cat.color,
        amount: parsed.amount,
        kind: 'income',
      });
    } else if (parsed.kind === 'expense') {
      homeState.expenseTotal += parsed.amount;
      homeState.recent.unshift({
        title: parsed.title,
        date: '12/06',
        category: cat.name,
        account: accLabel,
        color: cat.color,
        amount: -parsed.amount,
        kind: 'expense',
      });
    } else if (parsed.kind === 'transfer') {
      if (parsed.adminFee) homeState.expenseTotal += parsed.adminFee;
      homeState.recent.unshift({
        title: `${parsed.fromAcc?.label || 'From'} → ${parsed.toAcc?.label || 'To'}`,
        date: '12/06',
        category: 'Transfer',
        account: parsed.adminFee ? `+adm ${fmtDots(parsed.adminFee)}` : 'Internal',
        color: '#FFD65A',
        amount: parsed.amount,
        kind: 'transfer',
      });
    }

    if (currentSpecimenScreen !== 'home') switchSpecimenScreen('home');
    renderHomeSpecimen();

    const poolBase = Math.max(homeState.salaryAmount, homeState.incomeTotal);
    const remaining = Math.max(0, poolBase - homeState.savingsTarget - homeState.expenseTotal);
    const daily = Math.round(remaining / homeState.daysLeft);

    const allowEl = document.getElementById('home-allowance-val');
    if (allowEl && !homeState.privacyHidden) {
      runGlyphDecode(allowEl, 460);
    }
    const barEl = document.getElementById('home-allowance-bar');
    if (barEl) animateBayerBar(barEl, 420);

    const sign = parsed.kind === 'income' ? '+' : parsed.kind === 'transfer' ? '→ ' : '-';
    const msg = `✓ ${parsed.title} ${sign}${fmtDots(parsed.amount)} · limit ${fmtRp(daily)}/day`;
    showDeviceToast(msg);
    return { ok: true, message: msg, daily, parsed };
  }

  function initQuickCommandPalette() {
    const overlay = document.getElementById('quick-cmd-overlay');
    const trigger = document.getElementById('cmd-palette-trigger');
    const closeBtn = document.getElementById('quick-cmd-close');
    const form = document.getElementById('quick-cmd-form');
    const input = document.getElementById('quick-cmd-input');
    const statusEl = document.getElementById('quick-cmd-status');
    if (!overlay || !form || !input) return;

    const NAV_MAP = {
      home: '#top',
      top: '#top',
      flow: '#workflow',
      workflow: '#workflow',
      capture: '#capture',
      allowance: '#allowance',
      patterns: '#patterns',
      heatmap: '#patterns',
      offline: '#architecture',
      lock: '#architecture',
      pin: '#architecture',
      faq: '#faq',
    };

    const open = () => {
      overlay.hidden = false;
      input.value = '';
      if (statusEl) statusEl.textContent = 'Type any spend/income to update Today’s allowance live, or jump to a section.';
      requestAnimationFrame(() => input.focus());
    };

    const close = () => {
      overlay.hidden = true;
    };

    const runCommand = (raw) => {
      const val = raw.trim();
      if (!val) return;
      const low = val.toLowerCase();

      if (low === 'en' || low === 'id') {
        applyLanguage(low);
        close();
        return;
      }

      if (NAV_MAP[low]) {
        close();
        const target = document.querySelector(NAV_MAP[low]);
        if (target) target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        return;
      }

      const res = quickCommitTransaction(val);
      if (statusEl) {
        statusEl.textContent = res.message;
        statusEl.style.color = res.ok ? '#2EA043' : '#F06464';
      }
      if (res.ok) {
        input.value = '';
        setTimeout(() => {
          if (statusEl) statusEl.style.color = '';
          close();
        }, 900);
      }
    };

    if (trigger) trigger.addEventListener('click', open);
    if (closeBtn) closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });

    input.addEventListener('input', () => {
      if (!statusEl) return;
      statusEl.style.color = '';
      const raw = input.value.trim();
      const low = raw.toLowerCase();
      if (!raw) {
        statusEl.textContent = 'Type any spend/income to update Today’s allowance live, or jump to a section.';
        return;
      }
      if (NAV_MAP[low]) {
        statusEl.textContent = `↵ Jump to ${NAV_MAP[low]}`;
        return;
      }
      if (low === 'en' || low === 'id') {
        statusEl.textContent = `↵ Switch language to ${low.toUpperCase()}`;
        return;
      }
      const p = parseEntryLine({ id: 0, raw, categoryOverride: null }, '12/06', 'cash');
      if (p && p.amount) {
        const sign = p.kind === 'income' ? '+' : '-';
        const impact = Math.round(p.amount / homeState.daysLeft);
        statusEl.textContent = `↵ ${p.kind.toUpperCase()} ${sign}${fmtRp(p.amount)} · ${p.account?.label || 'Cash'} · shifts limit ${sign}${fmtRp(impact)}/day`;
      } else {
        statusEl.textContent = 'Keep typing… e.g. kopi 18 gopay, + bonus 500k bca, or capture / lock';
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      runCommand(input.value);
    });

    overlay.querySelectorAll('[data-qcmd]').forEach((btn) => {
      btn.addEventListener('click', () => runCommand(btn.dataset.qcmd));
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !overlay.hidden) {
        e.preventDefault();
        close();
        return;
      }
      if (e.key === '/' && overlay.hidden) {
        const tag = (document.activeElement && document.activeElement.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable) return;
        e.preventDefault();
        open();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    renderHomeSpecimen();
    renderCaptureSurfaces();
    initSpecimen();
    initCaptureSandbox();
    initEntryModeAndForm();
    initAllowanceSimulator();
    initHeatmaps();
    initBreakdownToggle();
    initPinSpecimen();
    initLanguageSwitcher();
    initQuickCommandPalette();
    observeBayerBars();
    initScrollMotion();
  });
})();
