// ─── Executive summary ─────────────────────────────────────────────────────
// Mirrors the six core KPIs at the top of the overview tab with a plain
// status (ok / check / problem) so it is immediately clear what is good,
// what is wrong, and what needs attention. Values are read from the KPI
// elements the existing loaders already populate; thresholds are the ones
// already documented on the page (True Success: >70% ok, <50% critical).
(function () {
  const CORE = [
    { id: 'kpi-dau', label: '👤 פעילים היום' },
    { id: 'kpi-mau', label: '👤 פעילים', period: true },
    { id: 'kpi-triggered', label: '🔔 צלצלו', period: true },
    { id: 'kpi-session-success', label: '✅ True Success Rate', kind: 'trueSuccess' },
    { id: 'kpi-last30-rev', label: '💰 הכנסות (30 יום)' },
    { id: 'kpi-stickiness', label: '📌 נאמנות יומית %' },
  ];

  function parseNumber(text) {
    if (!text) return null;
    const cleaned = String(text).replace(/[^0-9.\-]/g, '');
    if (!cleaned || cleaned === '-' || cleaned === '.') return null;
    const value = Number(cleaned);
    return Number.isFinite(value) ? value : null;
  }

  function statusFor(item, rawText) {
    const value = parseNumber(rawText);
    if (value === null) return { icon: '⚪', note: 'עדיין לא נטען' };
    if (item.kind === 'trueSuccess') {
      if (value >= 70) return { icon: '🟢', note: 'תקין (היעד: מעל 70%)' };
      if (value >= 50) return { icon: '🟡', note: 'בינוני, שווה בדיקה (היעד: מעל 70%)' };
      return { icon: '🔴', note: 'בעיה קריטית (מתחת ל-50%)' };
    }
    return { icon: '⚪', note: 'למידע, אין סף מוגדר' };
  }

  function render() {
    const wrap = document.getElementById('exec-summary-kpis');
    const attention = document.getElementById('exec-summary-attention');
    if (!wrap || !attention) return;

    const problems = [];
    const tiles = CORE.map((item) => {
      const el = document.getElementById(item.id);
      const raw = el ? el.textContent.trim() : '—';
      const status = statusFor(item, raw);
      if (status.icon === '🔴' || status.icon === '🟡') {
        problems.push(`${status.icon} <strong>${item.label}</strong>: ${raw} — ${status.note}`);
      }
      const label = item.period && typeof dashboardPeriodLabel === 'function' ? `${item.label} (${dashboardPeriodLabel()})` : item.label;
      return `<div class="kpi"><div class="label">${status.icon} ${label}</div>` +
        `<div class="value">${raw || '—'}</div><div class="sub">${status.note}</div></div>`;
    });
    wrap.innerHTML = tiles.join('');

    const loaded = CORE.some((item) => {
      const el = document.getElementById(item.id);
      return el && parseNumber(el.textContent) !== null;
    });
    if (!loaded) {
      attention.innerHTML = '<div class="sub">⏳ הנתונים עדיין נטענים...</div>';
    } else if (problems.length) {
      attention.innerHTML =
        '<div style="background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.45);' +
        'border-radius:10px;padding:12px 14px"><strong>⚠️ מה דורש תשומת לב:</strong><br>' +
        problems.join('<br>') +
        '<br><span class="sub">לפירוט: טאב "התראות" לפירוק כשלים לפי סיבה, יצרן וגרסה.</span></div>';
    } else {
      attention.innerHTML =
        '<div style="background:rgba(34,197,94,0.12);border:1px solid rgba(34,197,94,0.45);' +
        'border-radius:10px;padding:12px 14px">🟢 <strong>אין חריגות במדדי הליבה.</strong> ' +
        '<span class="sub">True Success Rate בתחום התקין. שווה עדיין להציץ במגמה היומית ובמשפך למטה.</span></div>';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    render();
    const observer = new MutationObserver(render);
    CORE.forEach((item) => {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el, { childList: true, characterData: true, subtree: true });
    });
  });
})();
