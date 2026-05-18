/* ============================================================
   IGJ Jeugdzorg Monitor — application logic
   ============================================================ */
(function () {
  'use strict';

  const DATA = window.__IGJ_DATA__;
  const RECORDS = DATA.records.slice();
  const META = {
    generated_at: DATA.generated_at,
    scope_note: DATA.scope_note,
    score_method: DATA.score_method,
  };

  // ----------------------------------------------------------
  // Helpers
  // ----------------------------------------------------------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const fmtDate = (iso) => {
    if (!iso) return '–';
    try {
      const d = new Date(iso + 'T00:00:00');
      return d.toLocaleDateString('nl-NL', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return iso;
    }
  };

  const careTypeLabel = {
    jeugdhulp: 'Jeugdhulp',
    jeugdbescherming: 'Jeugdbescherming',
    jeugdreclassering: 'Jeugdreclassering',
  };

  const scoreTier = (s) => {
    if (s == null) return { cls: 't-mid', label: 'onbekend' };
    if (s <= 30) return { cls: 't-low', label: 'ernstig' };
    if (s <= 55) return { cls: 't-mid', label: 'onvoldoende' };
    if (s <= 75) return { cls: 't-ok', label: 'restpunten' };
    return { cls: 't-good', label: 'op orde' };
  };

  const cssVar = (name) =>
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() || null;

  // ----------------------------------------------------------
  // Theme toggle (sandbox-safe: no localStorage)
  // ----------------------------------------------------------
  (function initTheme() {
    const toggle = $('[data-theme-toggle]');
    const root = document.documentElement;
    let theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    root.setAttribute('data-theme', theme);
    const paintIcon = () => {
      toggle.innerHTML =
        theme === 'dark'
          ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>'
          : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
      toggle.setAttribute(
        'aria-label',
        theme === 'dark' ? 'Wissel naar licht thema' : 'Wissel naar donker thema'
      );
    };
    paintIcon();
    toggle.addEventListener('click', () => {
      theme = theme === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', theme);
      paintIcon();
      refreshCharts();
    });
  })();

  // ----------------------------------------------------------
  // State
  // ----------------------------------------------------------
  const state = {
    filters: {
      careType: '',
      region: '',
      measureStatus: '',
      search: '',
      onlyEnhanced: false,
    },
    sort: { key: 'publication_date', dir: 'desc' },
  };

  const charts = {};

  // ----------------------------------------------------------
  // Populate filter dropdowns
  // ----------------------------------------------------------
  function populateSelect(filterKey, values) {
    const sel = $(`select[data-filter="${filterKey}"]`);
    if (!sel) return;
    for (const v of values) {
      const opt = document.createElement('option');
      opt.value = v;
      opt.textContent = v;
      sel.appendChild(opt);
    }
  }

  const REGION_ORDER = [
    'Noord-Nederland',
    'Oost-Nederland',
    'Midden-Nederland',
    'West-Nederland',
    'Zuid-Nederland',
  ];

  function initFilters() {
    const regions = REGION_ORDER.filter((r) =>
      RECORDS.some((rec) => rec.region === r)
    );
    populateSelect('region', regions);

    const statuses = Array.from(new Set(RECORDS.map((r) => r.measure_status))).sort();
    populateSelect('measureStatus', statuses);

    // Listeners
    $$('[data-filter]').forEach((el) => {
      const handler = () => {
        const k = el.dataset.filter;
        state.filters[k] =
          el.type === 'checkbox' ? el.checked : el.value;
        render();
      };
      el.addEventListener('input', handler);
      el.addEventListener('change', handler);
    });

    $('[data-action="reset"]').addEventListener('click', () => {
      state.filters = {
        careType: '',
        region: '',
        measureStatus: '',
        search: '',
        onlyEnhanced: false,
      };
      $$('[data-filter]').forEach((el) => {
        if (el.type === 'checkbox') el.checked = false;
        else el.value = '';
      });
      render();
    });

    $('[data-action="export-csv"]').addEventListener('click', () => {
      exportCsv(getFiltered());
    });

    // Table sort
    $$('.data-table th[data-sort]').forEach((th) => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (state.sort.key === key) {
          state.sort.dir = state.sort.dir === 'asc' ? 'desc' : 'asc';
        } else {
          state.sort.key = key;
          state.sort.dir = key === 'compliance_score' ? 'desc' : 'asc';
        }
        renderTable(getFiltered());
      });
    });
  }

  // ----------------------------------------------------------
  // Filtering
  // ----------------------------------------------------------
  function getFiltered() {
    const f = state.filters;
    const term = f.search.trim().toLowerCase();
    return RECORDS.filter((r) => {
      if (f.careType && !r.care_types.includes(f.careType)) return false;
      if (f.region && r.region !== f.region) return false;
      if (f.measureStatus && r.measure_status !== f.measureStatus) return false;
      if (f.onlyEnhanced && !r.under_enhanced_supervision) return false;
      if (term) {
        const hay = (r.provider + ' ' + r.location + ' ' + r.province).toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }

  // ----------------------------------------------------------
  // KPIs
  // ----------------------------------------------------------
  function renderKpis(filtered) {
    $('[data-kpi="total"]').textContent = filtered.length;
    $('[data-kpi="enhanced"]').textContent = filtered.filter(
      (r) => r.under_enhanced_supervision
    ).length;
    $('[data-kpi="measures"]').textContent = filtered.filter(
      (r) => r.improvement_measures
    ).length;

    const scores = filtered.map((r) => r.compliance_score).filter((v) => v != null);
    const avg = scores.length
      ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
      : 0;
    $('[data-kpi="score"]').textContent = scores.length ? avg : '–';
    $('[data-kpi="updated"]').textContent = fmtDate(META.generated_at);
  }

  // ----------------------------------------------------------
  // Last publication date (top-right)
  // ----------------------------------------------------------
  function renderLastPublication() {
    const latest = RECORDS.map((r) => r.publication_date)
      .filter(Boolean)
      .sort()
      .pop();
    $('[data-testid="value-last-publication"]').textContent = fmtDate(latest);
  }

  // ----------------------------------------------------------
  // Region tiles
  // ----------------------------------------------------------
  function renderRegions(filtered) {
    const container = $('[data-testid="grid-region-tiles"]');
    container.innerHTML = '';
    const byRegion = {};
    for (const r of REGION_ORDER) {
      byRegion[r] = { count: 0, scoreSum: 0, scoreN: 0, enhanced: 0 };
    }
    for (const rec of filtered) {
      const b = byRegion[rec.region];
      if (!b) continue;
      b.count++;
      if (rec.compliance_score != null) {
        b.scoreSum += rec.compliance_score;
        b.scoreN++;
      }
      if (rec.under_enhanced_supervision) b.enhanced++;
    }

    for (const region of REGION_ORDER) {
      const b = byRegion[region];
      const avg = b.scoreN ? Math.round(b.scoreSum / b.scoreN) : null;
      const tile = document.createElement('article');
      tile.className = 'region-tile';
      tile.dataset.testid = `tile-region-${region}`;
      tile.dataset.hasEnhanced = b.enhanced > 0 ? 'true' : 'false';
      tile.innerHTML = `
        <span class="region-tile-name">${region}</span>
        <span class="region-tile-count">${b.count}</span>
        <div class="region-tile-meta">
          <span>Gem. score</span>
          <span>${avg != null ? avg : '–'}</span>
        </div>
        <div class="region-tile-score-bar">
          <div class="region-tile-score-fill" style="width:${avg != null ? avg : 0}%"></div>
        </div>
        <div class="region-tile-meta">
          <span>Verscherpt toezicht</span>
          <span>${b.enhanced}</span>
        </div>
      `;
      container.appendChild(tile);
    }
  }

  // ----------------------------------------------------------
  // Charts
  // ----------------------------------------------------------
  function chartColors() {
    return {
      c1: cssVar('--chart-1'),
      c2: cssVar('--chart-2'),
      c3: cssVar('--chart-3'),
      c4: cssVar('--chart-4'),
      c5: cssVar('--chart-5'),
      grid: cssVar('--chart-grid'),
      tick: cssVar('--chart-tick'),
      text: cssVar('--color-text'),
      surface: cssVar('--color-surface'),
      danger: cssVar('--color-danger'),
    };
  }

  function commonScaleOpts() {
    const c = chartColors();
    return {
      x: {
        grid: { color: c.grid, drawBorder: false },
        ticks: { color: c.tick, font: { size: 11 } },
      },
      y: {
        grid: { color: c.grid, drawBorder: false },
        ticks: { color: c.tick, font: { size: 11 }, precision: 0 },
        beginAtZero: true,
      },
    };
  }

  function commonChartOpts() {
    const c = chartColors();
    return {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: c.surface,
          borderColor: cssVar('--color-border'),
          borderWidth: 1,
          titleColor: c.text,
          bodyColor: c.text,
          padding: 10,
          cornerRadius: 4,
          displayColors: false,
        },
      },
    };
  }

  function buildCharts(filtered) {
    const c = chartColors();

    // 1. Records per region
    const regions = REGION_ORDER.filter((r) =>
      RECORDS.some((rec) => rec.region === r)
    );
    const countByRegion = regions.map(
      (r) => filtered.filter((rec) => rec.region === r).length
    );

    destroy('regionCount');
    charts.regionCount = new Chart($('#chart-region-count'), {
      type: 'bar',
      data: {
        labels: regions,
        datasets: [
          {
            label: 'Records',
            data: countByRegion,
            backgroundColor: c.c1,
            borderRadius: 2,
            borderSkipped: false,
            maxBarThickness: 38,
          },
        ],
      },
      options: { ...commonChartOpts(), scales: commonScaleOpts() },
    });

    // 2. Mean score per region
    const scoreByRegion = regions.map((r) => {
      const rs = filtered.filter((rec) => rec.region === r && rec.compliance_score != null);
      if (!rs.length) return 0;
      return Math.round(
        rs.reduce((a, b) => a + b.compliance_score, 0) / rs.length
      );
    });
    destroy('regionScore');
    charts.regionScore = new Chart($('#chart-region-score'), {
      type: 'bar',
      data: {
        labels: regions,
        datasets: [
          {
            label: 'Gem. score',
            data: scoreByRegion,
            backgroundColor: c.c2,
            borderRadius: 2,
            borderSkipped: false,
            maxBarThickness: 38,
          },
        ],
      },
      options: {
        ...commonChartOpts(),
        scales: {
          ...commonScaleOpts(),
          y: { ...commonScaleOpts().y, max: 100 },
        },
      },
    });

    // 3. Timeline by quarter
    const quarters = {};
    for (const rec of filtered) {
      if (!rec.publication_date) continue;
      const d = new Date(rec.publication_date + 'T00:00:00');
      const q = `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
      quarters[q] = (quarters[q] || 0) + 1;
    }
    const qLabels = Object.keys(quarters).sort();
    const qValues = qLabels.map((k) => quarters[k]);
    destroy('timeline');
    charts.timeline = new Chart($('#chart-timeline'), {
      type: 'line',
      data: {
        labels: qLabels,
        datasets: [
          {
            label: 'Publicaties',
            data: qValues,
            borderColor: c.c1,
            backgroundColor: 'rgba(29, 59, 74, 0.12)',
            tension: 0.25,
            fill: true,
            pointBackgroundColor: c.c1,
            pointRadius: 4,
            pointHoverRadius: 6,
            borderWidth: 2,
          },
        ],
      },
      options: { ...commonChartOpts(), scales: commonScaleOpts() },
    });

    // 4. Status distribution
    const statusMap = {};
    for (const rec of filtered) {
      const k = rec.measure_status || 'Onbekend';
      statusMap[k] = (statusMap[k] || 0) + 1;
    }
    const sLabels = Object.keys(statusMap);
    const sValues = sLabels.map((k) => statusMap[k]);
    const colorForStatus = (label) => {
      const l = label.toLowerCase();
      if (l.includes('actief verscherpt')) return c.c4;
      if (l.includes('verscherpt') && l.includes('beëindigd')) return c.c3;
      if (l.includes('verscherpt')) return c.c2;
      if (l.includes('aanwijzing beëindigd')) return c.c3;
      if (l.includes('themarapport')) return c.c5;
      return c.c1;
    };
    destroy('status');
    charts.status = new Chart($('#chart-status'), {
      type: 'bar',
      data: {
        labels: sLabels.map((l) => (l.length > 40 ? l.slice(0, 38) + '…' : l)),
        datasets: [
          {
            label: 'Records',
            data: sValues,
            backgroundColor: sLabels.map(colorForStatus),
            borderRadius: 2,
            borderSkipped: false,
            maxBarThickness: 28,
          },
        ],
      },
      options: {
        ...commonChartOpts(),
        indexAxis: 'y',
        scales: {
          x: {
            grid: { color: c.grid, drawBorder: false },
            ticks: { color: c.tick, font: { size: 11 }, precision: 0 },
            beginAtZero: true,
          },
          y: {
            grid: { display: false },
            ticks: { color: c.tick, font: { size: 11 } },
          },
        },
        plugins: {
          ...commonChartOpts().plugins,
          tooltip: {
            ...commonChartOpts().plugins.tooltip,
            callbacks: {
              title: (items) => sLabels[items[0].dataIndex],
            },
          },
        },
      },
    });
  }

  function destroy(key) {
    if (charts[key]) {
      charts[key].destroy();
      delete charts[key];
    }
  }

  function refreshCharts() {
    buildCharts(getFiltered());
  }

  // ----------------------------------------------------------
  // Table
  // ----------------------------------------------------------
  function sortRecords(rows) {
    const { key, dir } = state.sort;
    const sign = dir === 'asc' ? 1 : -1;
    return rows.slice().sort((a, b) => {
      let va = a[key];
      let vb = b[key];
      if (key === 'care_types') {
        va = (va || []).join(', ');
        vb = (vb || []).join(', ');
      }
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === 'number' && typeof vb === 'number') {
        return (va - vb) * sign;
      }
      if (typeof va === 'boolean' && typeof vb === 'boolean') {
        return (Number(va) - Number(vb)) * sign;
      }
      return String(va).localeCompare(String(vb), 'nl') * sign;
    });
  }

  function renderTable(filtered) {
    const tbody = $('[data-testid="tbody-records"]');
    tbody.innerHTML = '';

    // sort headers
    $$('.data-table th[data-sort]').forEach((th) => {
      th.classList.remove('sort-asc', 'sort-desc');
      th.querySelector('.sort-ind')?.remove();
      if (th.dataset.sort === state.sort.key) {
        th.classList.add(state.sort.dir === 'asc' ? 'sort-asc' : 'sort-desc');
      }
      const ind = document.createElement('span');
      ind.className = 'sort-ind';
      th.appendChild(ind);
    });

    if (!filtered.length) {
      const tr = document.createElement('tr');
      tr.className = 'empty-row';
      tr.innerHTML = `<td colspan="9">Geen records gevonden voor deze filters.</td>`;
      tbody.appendChild(tr);
      return;
    }

    const sorted = sortRecords(filtered);

    for (const r of sorted) {
      const tr = document.createElement('tr');
      tr.dataset.testid = `row-${r.id}`;
      if (r.under_enhanced_supervision) tr.classList.add('is-enhanced');
      tr.tabIndex = 0;
      tr.setAttribute('role', 'button');
      tr.setAttribute('aria-label', `Open detail voor ${r.provider}`);

      const tier = scoreTier(r.compliance_score);
      const careLabels = (r.care_types || [])
        .map((c) => careTypeLabel[c] || c)
        .join(', ');

      tr.innerHTML = `
        <td>
          <div class="cell-provider">
            <span class="cell-provider-name">${escapeHtml(r.provider)}</span>
            <span class="cell-provider-meta">${escapeHtml(r.institution_type || '')}</span>
          </div>
        </td>
        <td>
          <div class="cell-region">
            ${escapeHtml(r.region)}
            <small>${escapeHtml(r.province)} · ${escapeHtml(r.location)}</small>
          </div>
        </td>
        <td><span class="badge badge-neutral">${escapeHtml(careLabels)}</span></td>
        <td>${fmtDate(r.publication_date)}</td>
        <td class="num">
          <span class="score-pill ${tier.cls}" style="--fill:${r.compliance_score ?? 0}%">
            ${r.compliance_score ?? '–'}
            <span class="score-pill-bar"></span>
          </span>
        </td>
        <td>${
          r.improvement_measures
            ? '<span class="badge badge-warn"><span class="badge-dot"></span>Ja</span>'
            : '<span class="badge badge-neutral">Nee</span>'
        }</td>
        <td>${
          r.under_enhanced_supervision
            ? '<span class="badge badge-danger"><span class="badge-dot"></span>Actief</span>'
            : '<span class="badge badge-neutral">Nee</span>'
        }</td>
        <td>${fmtDate(r.deadline)}</td>
        <td>
          <a href="${r.source_url}" target="_blank" rel="noopener" data-testid="link-source-${r.id}" onclick="event.stopPropagation()">Bron</a>
        </td>
      `;
      tr.addEventListener('click', () => openModal(r));
      tr.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openModal(r);
        }
      });
      tbody.appendChild(tr);
    }
  }

  function escapeHtml(s) {
    if (s == null) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ----------------------------------------------------------
  // Modal
  // ----------------------------------------------------------
  function openModal(r) {
    const backdrop = $('[data-modal-backdrop]');
    const title = $('[data-modal-title]');
    const body = $('[data-modal-body]');

    title.textContent = r.provider;
    const tier = scoreTier(r.compliance_score);
    const careLabels = (r.care_types || [])
      .map((c) => careTypeLabel[c] || c)
      .join(', ');

    body.innerHTML = `
      <section class="modal-section">
        <dl class="modal-meta-grid">
          <div class="modal-meta-item"><dt>Locatie</dt><dd>${escapeHtml(r.location)} · ${escapeHtml(r.province)}</dd></div>
          <div class="modal-meta-item"><dt>Type</dt><dd>${escapeHtml(careLabels)}</dd></div>
          <div class="modal-meta-item"><dt>Instellingstype</dt><dd>${escapeHtml(r.institution_type || '–')}</dd></div>
          <div class="modal-meta-item"><dt>Laatste inspectie</dt><dd>${fmtDate(r.last_inspection_date)}</dd></div>
          <div class="modal-meta-item"><dt>Publicatie</dt><dd>${fmtDate(r.publication_date)}</dd></div>
          <div class="modal-meta-item"><dt>Deadline</dt><dd>${fmtDate(r.deadline)}</dd></div>
          <div class="modal-meta-item"><dt>Afgeleide score</dt><dd><span class="score-pill ${tier.cls}">${r.compliance_score ?? '–'}</span> · ${tier.label}</dd></div>
          <div class="modal-meta-item"><dt>Verscherpt toezicht</dt><dd>${r.under_enhanced_supervision ? '<span class="badge badge-danger"><span class="badge-dot"></span>Actief</span>' : '<span class="badge badge-neutral">Nee</span>'}</dd></div>
        </dl>
      </section>

      <section class="modal-section">
        <h4>Compliance-label (dataset)</h4>
        <p>${escapeHtml(r.compliance_label)}</p>
      </section>

      <section class="modal-section">
        <h4>Maatregelstatus</h4>
        <p>${escapeHtml(r.measure_status)}</p>
      </section>

      <section class="modal-section">
        <h4>Tekortkomingen</h4>
        <ul>
          ${(r.deficiencies || []).map((d) => `<li>${escapeHtml(d)}</li>`).join('')}
        </ul>
      </section>

      <section class="modal-section">
        <h4>Bron</h4>
        <p><a href="${r.source_url}" target="_blank" rel="noopener" data-testid="modal-link-source">${escapeHtml(r.source_title)}</a></p>
      </section>

      <section class="modal-section">
        <h4>Toelichting</h4>
        <p style="color:var(--color-text-muted)">
          De getoonde <em>afgeleide score</em> is een dashboardclassificatie op basis van het
          publiek bekende oordeel en de maatregelstatus van IGJ. IGJ publiceert doorgaans geen
          uniforme numerieke score. Raadpleeg de bron voor de volledige bevindingen.
        </p>
      </section>
    `;

    backdrop.hidden = false;
    document.body.style.overflow = 'hidden';
    $('[data-modal-close]').focus();
  }

  function closeModal() {
    $('[data-modal-backdrop]').hidden = true;
    document.body.style.overflow = '';
  }

  $('[data-modal-close]').addEventListener('click', closeModal);
  $('[data-modal-backdrop]').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('[data-modal-backdrop]').hidden) closeModal();
  });

  // ----------------------------------------------------------
  // CSV export
  // ----------------------------------------------------------
  function exportCsv(rows) {
    const headers = [
      'id',
      'provider',
      'location',
      'province',
      'region',
      'care_types',
      'institution_type',
      'last_inspection_date',
      'publication_date',
      'compliance_label',
      'compliance_score',
      'improvement_measures',
      'measure_status',
      'under_enhanced_supervision',
      'deadline',
      'deficiencies',
      'source_title',
      'source_url',
    ];
    const escape = (v) => {
      if (v == null) return '';
      const s = Array.isArray(v) ? v.join(' | ') : String(v);
      if (/[",\n;]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
      return s;
    };
    const lines = [headers.join(';')];
    for (const r of rows) {
      lines.push(headers.map((h) => escape(r[h])).join(';'));
    }
    const blob = new Blob(['\uFEFF' + lines.join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `igj-monitor-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 0);
  }

  // ----------------------------------------------------------
  // Render orchestration
  // ----------------------------------------------------------
  function render() {
    const filtered = getFiltered();
    $('[data-filter-count]').textContent = filtered.length;
    $('[data-filter-total]').textContent = RECORDS.length;
    renderKpis(filtered);
    renderRegions(filtered);
    buildCharts(filtered);
    renderTable(filtered);
  }

  // ----------------------------------------------------------
  // Init
  // ----------------------------------------------------------
  initFilters();
  renderLastPublication();
  render();
})();
