import { renderPublicPages } from './pages-info.js';

// --- SAFE UTILITIES ---
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));
const fmtNum = (v, max = 2) => Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: max });

const safeHref = raw => {
  const s = String(raw || '').trim();
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return esc(u.href);
  } catch { /* invalid URL */ }
  return '#';
};
const csvSafeVal = v => {
  const s = String(v ?? '');
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
};
const csvCell = v => `"${csvSafeVal(v).replace(/"/g, '""')}"`;

const LEGACY_AUDITS_KEY = 'chainledger_ai_audits_v1';
const PLANTS_KEY = 'chainlegender_plants_v1';
const REPORTS_LOG_KEY = 'chainlegender_reports_log_v1';
const SELECTED_PLANT_KEY = 'chainlegender_selected_plant_v1';

// --- APPLICATION STATE ---
// Note: Auth accessToken is kept strictly in memory (never written to localStorage).
const state = {
  route: 'home',
  accessToken: null,
  user: null,
  subscription: { plan_id: 'free', status: 'free' },
  features: {
    cloudDatabase: false,
    authentication: false,
    aiAdvisor: false,
    aiProvider: 'google_gemini',
    aiProviderLabel: 'Google Gemini Developer API',
    aiModel: null,
    aiDefaultModel: 'gemini-3.5-flash-lite',
    aiConfigIssue: null,
    payment: false,
    paymentWebhook: false,
    documentOCR: true,
    emailProvider: false,
    smsProvider: false
  },
  plans: [],
  emissionFactors: [],
  unitConversions: [],
  indiaRules: [],
  intlFrameworks: [],
  plants: [],
  selectedPlantId: '',
  audits: [],
  reportsLog: [],
  lastCompliance: null,
  lastOcr: null,
  passportQr: null,
  passportRecord: null,
  chatHistory: [],
  adminOverview: null,
  adminUsers: [],
  adminPlants: [],
  adminLogs: [],
  filterScope: 'all',
  intlFilter: 'all',
  indiaSearch: ''
};

let toastTimer = null;
function notify(msg, isError = false) {
  const t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.className = `toast visible${isError ? ' error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, 3600);
}

// --- LOCAL PERSISTENCE (WITH LEGACY MIGRATION) ---
function loadLocalState() {
  try {
    const rawAudits = localStorage.getItem(LEGACY_AUDITS_KEY);
    if (rawAudits) {
      const parsed = JSON.parse(rawAudits);
      if (Array.isArray(parsed)) {
        state.audits = parsed
          .filter(a => a && typeof a === 'object' && Number.isFinite(Number(a.kg ?? a.kg_co2e ?? a.kgCO2e)))
          .map(a => ({
            id: a.id ?? `${Date.now()}_${Math.random()}`,
            plantId: a.plantId || a.plant_id || '',
            name: String(a.name || 'Untitled audit'),
            source: String(a.source || 'electricity'),
            label: String(a.label || a.source || 'Electricity'),
            scope: a.scope || inferScope(a.source),
            category: String(a.category || a.label || a.source || ''),
            unit: String(a.unit || ''),
            quantity: Number(a.quantity || 0),
            factor: Number(a.factor || 0),
            kg: Number(a.kg ?? a.kg_co2e ?? a.kgCO2e ?? 0),
            period: String(a.period || 'Not specified'),
            status: String(a.status || 'estimated_not_verified'),
            date: a.date || a.created_at || new Date().toISOString()
          }));
      }
    }
  } catch (e) {
    console.warn('Could not load local audits', e);
  }

  try {
    const rawPlants = localStorage.getItem(PLANTS_KEY);
    if (rawPlants) {
      const parsed = JSON.parse(rawPlants);
      if (Array.isArray(parsed)) state.plants = parsed;
    }
  } catch { /* ignore */ }

  try {
    const rawLogs = localStorage.getItem(REPORTS_LOG_KEY);
    if (rawLogs) {
      const parsed = JSON.parse(rawLogs);
      if (Array.isArray(parsed)) state.reportsLog = parsed;
    }
  } catch { /* ignore */ }

  try {
    const savedPlant = localStorage.getItem(SELECTED_PLANT_KEY);
    if (savedPlant !== null) {
      if (savedPlant === '' || savedPlant === '__unassigned__' || state.plants.some(p => p.id === savedPlant)) {
        state.selectedPlantId = savedPlant;
      } else if (state.plants.length) {
        state.selectedPlantId = state.plants[0].id;
      }
    } else if (state.plants.length) {
      state.selectedPlantId = state.plants[0].id;
    }
  } catch {
    if (state.plants.length && !state.selectedPlantId) state.selectedPlantId = state.plants[0].id;
  }
}

function saveLocalAudits() {
  try { localStorage.setItem(LEGACY_AUDITS_KEY, JSON.stringify(state.audits)); } catch { /* ignore */ }
}
function saveLocalPlants() {
  try { localStorage.setItem(PLANTS_KEY, JSON.stringify(state.plants)); } catch { /* ignore */ }
}
function saveSelectedPlant() {
  try { localStorage.setItem(SELECTED_PLANT_KEY, state.selectedPlantId || ''); } catch { /* ignore */ }
}
function saveReportsLog() {
  try { localStorage.setItem(REPORTS_LOG_KEY, JSON.stringify(state.reportsLog.slice(0, 50))); } catch { /* ignore */ }
}

function inferScope(source) {
  if (['electricity', 'steam'].includes(source)) return 'scope_2';
  if (['transport_freight', 'waste', 'water'].includes(source)) return 'scope_3';
  return 'scope_1';
}

function scopeLabel(scope) {
  if (scope === 'scope_1') return 'Scope 1';
  if (scope === 'scope_2') return 'Scope 2';
  return 'Scope 3';
}

function activePlant() {
  if (!state.selectedPlantId || state.selectedPlantId === '__unassigned__') return null;
  return state.plants.find(p => p.id === state.selectedPlantId) || null;
}

function unassignedAudits() {
  return state.audits.filter(a => !a.plantId);
}

function activePlantAudits() {
  if (!state.selectedPlantId) return state.audits;
  if (state.selectedPlantId === '__unassigned__') return unassignedAudits();
  return state.audits.filter(a => a.plantId === state.selectedPlantId);
}

function computeTotals(records, plant = null) {
  let scope1 = 0, scope2 = 0, scope3 = 0, kwh = 0;
  for (const r of records) {
    const kg = Number(r.kg || 0);
    const sc = r.scope || inferScope(r.source);
    if (sc === 'scope_1') scope1 += kg;
    else if (sc === 'scope_2') scope2 += kg;
    else scope3 += kg;
    if (r.source === 'electricity') kwh += Number(r.quantity || 0);
  }
  const total = scope1 + scope2 + scope3;
  const prod = Number(plant?.annualProduction || plant?.annual_production || 0);
  const intensity = prod > 0 ? total / prod : null;
  const checks = [
    records.length > 0,
    scope1 > 0 || scope2 > 0,
    scope2 > 0,
    scope3 > 0,
    records.length > 0 && records.every(r => r.period && r.period !== 'Not specified'),
    prod > 0
  ];
  const completeness = Math.round((checks.filter(Boolean).length / checks.length) * 100);
  return { total, scope1, scope2, scope3, kwh, intensity, completeness };
}

// --- API CLIENT ---
async function api(url, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (state.accessToken) headers.Authorization = `Bearer ${state.accessToken}`;
  if (opts.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(opts.json);
  }
  const res = await fetch(url, { ...opts, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : { error: await res.text() };
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

// --- SIDEBAR & ROUTER ---
const PUBLIC_ROUTES = new Set(['home', 'about', 'features', 'solutions', 'industries', 'pricing', 'help', 'privacy', 'terms', 'disclaimer']);

const NAV_GROUPS = [
  {
    title: 'Workspace',
    items: [
      ['dashboard', 'Plant Dashboard'],
      ['intelligence', 'Carbon Intelligence'],
      ['plants', 'Plant Registration'],
      ['calculator', 'Carbon Calculator'],
      ['scanner', 'Document OCR Scanner'],
      ['assistant', 'Green AI Assistant']
    ]
  },
  {
    title: 'Compliance',
    items: [
      ['india-compliance', 'India Compliance'],
      ['international-compliance', 'International Compliance']
    ]
  },
  {
    title: 'Outputs',
    items: [
      ['passport', 'Green Passport'],
      ['reports', 'Reports & Analytics']
    ]
  },
  {
    title: 'Platform',
    items: [
      ['pricing', 'Pricing'],
      ['profile', 'User Profile'],
      ['admin', 'Admin Dashboard'],
      ['login', 'Login'],
      ['signup', 'Signup']
    ]
  },
  {
    title: 'Information',
    items: [
      ['home', 'Home'],
      ['about', 'About'],
      ['features', 'Features'],
      ['solutions', 'Solutions'],
      ['industries', 'Industries'],
      ['help', 'Help & Support'],
      ['privacy', 'Privacy Policy'],
      ['terms', 'Terms & Conditions'],
      ['disclaimer', 'Disclaimer']
    ]
  }
];

function renderSidebar() {
  const sidebar = $('sidebar');
  if (!sidebar) return;
  sidebar.innerHTML = NAV_GROUPS.map(g => `
    <div class="nav-group">
      <div class="nav-group-title">${esc(g.title)}</div>
      ${g.items.map(([id, label]) => `
        <button type="button" class="nav-item${state.route === id ? ' active' : ''}" data-route="${id}">${esc(label)}</button>
      `).join('')}
    </div>
  `).join('');
}

function footerHtml() {
  return `
    <footer class="site-footer no-print">
      <div>© ${new Date().getFullYear()} ChainLegender AI · Carbon Intelligence Platform</div>
      <div class="footer-links">
        <button type="button" class="footer-link" data-route="about">About</button>
        <button type="button" class="footer-link" data-route="help">Help</button>
        <button type="button" class="footer-link" data-route="privacy">Privacy Policy</button>
        <button type="button" class="footer-link" data-route="terms">Terms</button>
        <button type="button" class="footer-link" data-route="disclaimer">Disclaimer</button>
      </div>
    </footer>
  `;
}

function navigate(route, pushHash = true) {
  const clean = String(route || 'home').replace(/^#/, '');
  state.route = clean || 'home';
  document.body.classList.toggle('is-public-page', PUBLIC_ROUTES.has(state.route) && state.route === 'home');
  document.body.classList.remove('menu-open');
  const menuBtn = $('mobileMenuBtn');
  if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');

  if (pushHash) {
    history.replaceState(null, '', `#${state.route}`);
  }

  document.querySelectorAll('.topbar-link').forEach(el => {
    el.classList.toggle('active', el.dataset.route === state.route);
  });

  const topBtn = $('topPrimaryBtn');
  if (topBtn) {
    topBtn.textContent = state.user ? 'Plant Dashboard' : 'Open Workspace';
    topBtn.dataset.route = 'dashboard';
  }

  renderSidebar();
  renderCurrentRoute();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function plantSelectorHtml() {
  if (!state.plants.length) {
    return `<button type="button" class="btn btn-sm" data-route="plants">+ Register Plant</button>`;
  }
  const unassignedCount = unassignedAudits().length;
  return `
    <select id="globalPlantSelect" aria-label="Select active plant" style="min-height:36px;padding:6px 10px;background:var(--surface-input);border:1px solid var(--border-strong);border-radius:var(--radius-sm);font-size:13px">
      <option value=""${state.selectedPlantId === '' ? ' selected' : ''}>All Plants (${state.plants.length})</option>
      ${state.plants.map(p => `<option value="${esc(p.id)}"${state.selectedPlantId === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}
      ${unassignedCount ? `<option value="__unassigned__"${state.selectedPlantId === '__unassigned__' ? ' selected' : ''}>Unassigned (${unassignedCount})</option>` : ''}
    </select>
  `;
}

function unassignedBannerHtml() {
  const count = unassignedAudits().length;
  const plant = activePlant();
  if (!count || !state.plants.length) return '';
  if (state.selectedPlantId === '__unassigned__') {
    return `
      <div class="notice" style="margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <span>Showing <strong>${count}</strong> legacy/unassigned emission record(s) not linked to any plant. Assign them to a plant to keep plant reports isolated.</span>
        <div class="btn-row" style="gap:8px">
          <select id="assignTargetPlant" style="min-height:34px;padding:4px 8px;background:var(--surface-input);border:1px solid var(--border-strong);border-radius:var(--radius-sm);font-size:13px">
            ${state.plants.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-sm btn-primary" id="assignAllUnassignedBtn">Assign All</button>
        </div>
      </div>
    `;
  }
  if (!plant) return '';
  return `
    <div class="notice" style="margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <span><strong>${count}</strong> unassigned record(s) are excluded from <strong>${esc(plant.name)}</strong> to preserve plant isolation.</span>
      <button type="button" class="btn btn-sm" id="viewUnassignedBtn">Review Unassigned</button>
    </div>
  `;
}

// --- WORKSPACE PAGE RENDERERS ---
function renderDashboard() {
  const plant = activePlant();
  const records = activePlantAudits();
  const t = computeTotals(records, plant);
  const recent = records.slice().reverse().slice(0, 8);
  const maxBar = Math.max(...recent.map(r => r.kg), 1);

  return `
    <div class="page-header">
      <div>
        <div class="breadcrumb">Workspace / Plant Dashboard</div>
        <h1>${plant ? esc(plant.name) : 'Overview Dashboard'}</h1>
        <p>${plant ? `${esc(plant.industry)} · ${esc(plant.city || plant.state || plant.country)} · Reporting ${esc(plant.reportingYear || plant.reporting_year || 'unspecified')}` : 'Aggregate Scope 1, 2, and 3 emissions across all logged records.'}</p>
      </div>
      <div class="btn-row">
        ${plantSelectorHtml()}
        <button type="button" class="btn btn-primary" data-route="calculator">New Calculation</button>
      </div>
    </div>
    ${unassignedBannerHtml()}
    <div class="grid-4" style="margin-bottom:20px">
      <div class="kpi-card">
        <div class="kpi-label">Total estimated emissions</div>
        <div class="kpi-value">${fmtNum(t.total)}<span class="kpi-unit">kg CO₂e</span></div>
        <div class="kpi-foot">${fmtNum(t.total / 1000, 3)} tCO₂e · ${records.length} entries</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Scope 1 / 2 / 3 split</div>
        <div class="kpi-value" style="font-size:18px;padding-top:6px">${fmtNum(t.scope1, 0)} / ${fmtNum(t.scope2, 0)} / ${fmtNum(t.scope3, 0)}</div>
        <div class="kpi-foot">Direct · Electricity · Value chain (kg)</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Electricity logged</div>
        <div class="kpi-value">${fmtNum(t.kwh, 0)}<span class="kpi-unit">kWh</span></div>
        <div class="kpi-foot">From recorded Scope 2 entries</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Data completeness</div>
        <div class="kpi-value">${t.completeness}<span class="kpi-unit">%</span></div>
        <div class="kpi-foot">${t.intensity !== null ? `${fmtNum(t.intensity, 3)} kg / unit output` : 'Add annual output for intensity'}</div>
      </div>
    </div>

    <div class="split-asymmetric">
      <div class="surface">
        <div class="surface-header">
          <h2 class="surface-title">Emissions by recent entry (kg CO₂e)</h2>
          <button type="button" class="btn btn-sm" data-route="intelligence">Analytics</button>
        </div>
        ${recent.length ? `
          <div class="bar-chart">
            ${recent.map(r => {
              const pct = Math.max(4, Math.round((r.kg / maxBar) * 100));
              return `
                <div class="bar-col" title="${esc(r.name)}: ${fmtNum(r.kg)} kg CO₂e">
                  <div class="bar-val">${fmtNum(r.kg, 0)}</div>
                  <div class="bar-fill" style="height:${pct}%"></div>
                  <div class="bar-label">${esc(r.label.split(' ')[0])}</div>
                </div>
              `;
            }).join('')}
          </div>
        ` : `
          <div class="empty-state">
            <p>No emission entries recorded yet.</p>
            <div class="btn-row">
              <button type="button" class="btn btn-primary btn-sm" data-route="calculator">Add First Entry</button>
              <button type="button" class="btn btn-sm" id="loadSampleBtn">Load Illustrative Sample</button>
            </div>
          </div>
        `}
      </div>

      <div class="surface stack">
        <h2 class="surface-title">Scope breakdown</h2>
        ${[
          ['Scope 1 — Direct fuel & process', t.scope1, ''],
          ['Scope 2 — Purchased electricity', t.scope2, 'amber'],
          ['Scope 3 — Transport, waste & water', t.scope3, 'muted']
        ].map(([label, val, cls]) => {
          const pct = t.total > 0 ? Math.round((val / t.total) * 100) : 0;
          return `
            <div class="progress-row">
              <div class="progress-label"><span>${esc(label)}</span><span class="mono">${fmtNum(val)} kg (${pct}%)</span></div>
              <div class="progress-track"><div class="progress-bar ${cls}" style="width:${pct}%"></div></div>
            </div>
          `;
        }).join('')}
        <div style="border-top:1px solid var(--border);padding-top:14px;display:flex;flex-direction:column;gap:8px">
          <button type="button" class="btn btn-sm" style="justify-content:space-between" data-route="scanner">Scan utility bill (OCR) <span>→</span></button>
          <button type="button" class="btn btn-sm" style="justify-content:space-between" data-route="india-compliance">Check India compliance <span>→</span></button>
          <button type="button" class="btn btn-sm" style="justify-content:space-between" data-route="passport">Preview Green Passport <span>→</span></button>
          ${records.length ? '' : `<button type="button" class="btn btn-sm" id="loadSampleBtnSide" style="justify-content:space-between">Load illustrative demo entries <span>→</span></button>`}
        </div>
      </div>
    </div>

    ${footerHtml()}
  `;
}

function renderIntelligence() {
  const plant = activePlant();
  const records = activePlantAudits();
  const t = computeTotals(records, plant);

  const byPeriod = {};
  const byCat = {};
  for (const r of records) {
    const p = (r.period && r.period !== 'Not specified') ? r.period.slice(0, 7) : 'Unspecified';
    byPeriod[p] = (byPeriod[p] || 0) + r.kg;
    const c = r.category || r.label || r.source;
    byCat[c] = (byCat[c] || 0) + r.kg;
  }

  const periodRows = Object.entries(byPeriod).sort((a, b) => a[0].localeCompare(b[0]));
  const catRows = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const warnings = [];
  if (!records.length) warnings.push('No emission records logged.');
  if (records.length && t.scope1 === 0) warnings.push('No Scope 1 entries recorded — confirm whether backup generators, boilers, or owned vehicles exist.');
  if (records.length && t.scope3 === 0) warnings.push('No Scope 3 entries (freight, waste, water) recorded.');
  if (records.some(r => r.period === 'Not specified')) warnings.push('Some entries lack a reporting period (YYYY-MM).');
  if (!plant) warnings.push('Register a plant profile to unlock emission intensity per production unit and compliance gap analysis.');

  return `
    <div class="page-header">
      <div>
        <div class="breadcrumb">Workspace / Carbon Intelligence</div>
        <h1>Carbon Intelligence &amp; Data Quality</h1>
        <p>Period comparisons, category concentration, unit conversions, and inventory completeness flags.</p>
      </div>
      ${plantSelectorHtml()}
    </div>

    <div class="grid-2" style="margin-bottom:20px">
      <div class="surface">
        <h2 class="surface-title" style="margin-bottom:14px">Emissions by reporting period</h2>
        ${periodRows.length ? `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Period</th><th class="num">kg CO₂e</th><th class="num">tCO₂e</th></tr></thead>
              <tbody>
                ${periodRows.map(([p, v]) => `<tr><td class="mono">${esc(p)}</td><td class="num">${fmtNum(v)}</td><td class="num">${fmtNum(v / 1000, 4)}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="empty-state"><p>Add entries with reporting periods to compare trends.</p></div>`}
      </div>

      <div class="surface">
        <h2 class="surface-title" style="margin-bottom:14px">Emissions by category</h2>
        ${catRows.length ? `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Category</th><th class="num">kg CO₂e</th><th class="num">Share</th></tr></thead>
              <tbody>
                ${catRows.map(([c, v]) => `<tr><td>${esc(c)}</td><td class="num">${fmtNum(v)}</td><td class="num">${t.total > 0 ? fmtNum((v / t.total) * 100, 1) : 0}%</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="empty-state"><p>Category concentration appears once records exist.</p></div>`}
      </div>
    </div>

    <div class="grid-2">
      <div class="surface stack">
        <h2 class="surface-title">Missing-data &amp; quality warnings</h2>
        ${warnings.map(w => `<div class="notice">${esc(w)}</div>`).join('')}
        ${!warnings.length ? `<div class="notice notice-success">All basic inventory checks are populated. Confirm emission factors and retain original utility bills for audit readiness.</div>` : ''}
      </div>

      <div class="surface stack">
        <h2 class="surface-title">Reference unit converter</h2>
        <div class="form-grid-3">
          <div class="field">
            <label for="convVal">Value</label>
            <input id="convVal" type="number" step="any" value="1">
          </div>
          <div class="field">
            <label for="convFrom">From</label>
            <select id="convFrom">
              <option value="MWh">MWh</option>
              <option value="GJ">GJ</option>
              <option value="kL">kL</option>
              <option value="tonne">tonne</option>
              <option value="kg">kg</option>
              <option value="tCO₂e">tCO₂e</option>
              <option value="kg CO₂e">kg CO₂e</option>
            </select>
          </div>
          <div class="field">
            <label for="convTo">To</label>
            <select id="convTo">
              <option value="kWh">kWh</option>
              <option value="litres">litres</option>
              <option value="kg">kg</option>
              <option value="tonne">tonne</option>
              <option value="kg CO₂e">kg CO₂e</option>
              <option value="tCO₂e">tCO₂e</option>
            </select>
          </div>
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-sm" id="convertUnitBtn">Convert</button>
          <span id="convertResult" class="mono" style="font-size:13.5px;color:var(--accent)"></span>
        </div>
      </div>
    </div>
    ${footerHtml()}
  `;
}

function renderPlants() {
  return `
    <div class="page-header">
      <div>
        <div class="breadcrumb">Workspace / Plant Registration</div>
        <h1>Plant Registration &amp; Management</h1>
        <p>Maintain separate profiles, production metrics, utility baselines, and compliance screenings for multiple facilities under one account.</p>
      </div>
    </div>

    <div class="split-asymmetric">
      <form class="surface stack" id="plantForm">
        <h2 class="surface-title">Register a new plant</h2>
        <div class="form-grid">
          <div class="field"><label for="plName">Plant name *</label><input id="plName" required maxlength="120" placeholder="e.g. Pune Unit II"></div>
          <div class="field"><label for="plCompany">Company name</label><input id="plCompany" maxlength="120" placeholder="e.g. Acme Metals Pvt Ltd"></div>
          <div class="field">
            <label for="plIndustry">Industry *</label>
            <select id="plIndustry">
              <option value="manufacturing">General Manufacturing</option>
              <option value="iron_steel">Iron &amp; Steel</option>
              <option value="cement">Cement</option>
              <option value="aluminium">Aluminium &amp; Metals</option>
              <option value="chemical">Chemicals &amp; Petrochemicals</option>
              <option value="textile">Textiles &amp; Apparel</option>
              <option value="automotive">Automotive &amp; Engineering</option>
              <option value="pharma">Pharmaceuticals</option>
              <option value="food_processing">Food Processing</option>
              <option value="electronics">Electronics</option>
              <option value="packaging">Packaging &amp; Plastics</option>
              <option value="commercial_building">Commercial Building / Facility</option>
              <option value="fertilizer">Fertilizer</option>
              <option value="power">Power / Energy</option>
            </select>
          </div>
          <div class="field"><label for="plCountry">Country *</label><input id="plCountry" value="India" maxlength="80"></div>
          <div class="field"><label for="plState">State / Region</label><input id="plState" maxlength="80" placeholder="e.g. Maharashtra"></div>
          <div class="field"><label for="plCity">City</label><input id="plCity" maxlength="80" placeholder="e.g. Pune"></div>
          <div class="field"><label for="plReg">Business registration / CIN / GST</label><input id="plReg" maxlength="100" placeholder="Optional reference"></div>
          <div class="field"><label for="plCapacity">Production capacity</label><input id="plCapacity" maxlength="80" placeholder="e.g. 50,000 tonnes/year"></div>
          <div class="field"><label for="plProd">Annual production volume</label><input id="plProd" type="number" min="0" step="any" placeholder="e.g. 42000"></div>
          <div class="field"><label for="plEmployees">Number of employees</label><input id="plEmployees" type="number" min="0" step="1" placeholder="e.g. 180"></div>
          <div class="field"><label for="plElec">Annual electricity (kWh)</label><input id="plElec" type="number" min="0" step="any" placeholder="e.g. 240000"></div>
          <div class="field"><label for="plFuel">Fuel consumption notes</label><input id="plFuel" maxlength="160" placeholder="e.g. Diesel 12,000 L/yr"></div>
          <div class="field"><label for="plWater">Water consumption (m³)</label><input id="plWater" type="number" min="0" step="any" placeholder="Optional"></div>
          <div class="field"><label for="plWaste">Waste generation (tonnes)</label><input id="plWaste" type="number" min="0" step="any" placeholder="Optional"></div>
          <div class="field"><label for="plTransport">Transportation data notes</label><input id="plTransport" maxlength="160" placeholder="e.g. Road freight 80,000 t-km"></div>
          <div class="field"><label for="plYear">Reporting year</label><input id="plYear" maxlength="20" placeholder="e.g. FY 2025-26"></div>
        </div>
        <div class="btn-row" style="flex-direction:column;align-items:flex-start;gap:10px">
          <label class="check-row"><input type="checkbox" id="plEuExport"> Exports goods to the European Union (triggers EU CBAM / CSRD screening)</label>
          <label class="check-row"><input type="checkbox" id="plListed"> Part of an Indian stock-exchange listed entity (for SEBI BRSR screening)</label>
        </div>
        <div class="btn-row">
          <button type="submit" class="btn btn-primary">Save Plant Profile</button>
          <span class="hint">${state.user ? 'Saves to cloud database.' : 'Saved locally in browser until you sign in with Supabase.'}</span>
        </div>
      </form>

      <div class="surface surface-flush">
        <div style="padding:18px 20px;border-bottom:1px solid var(--border)">
          <h2 class="surface-title">Registered plants (${state.plants.length})</h2>
        </div>
        ${state.plants.length ? `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Plant</th><th>Location</th><th>Industry</th><th>Actions</th></tr></thead>
              <tbody>
                ${state.plants.map(p => `
                  <tr>
                    <td>
                      <strong>${esc(p.name)}</strong>
                      <div class="hint">${esc(p.reportingYear || p.reporting_year || 'Year unset')}</div>
                    </td>
                    <td>${esc(p.city || p.state || p.country)}</td>
                    <td>${esc(p.industry)}</td>
                    <td>
                      <div class="btn-row" style="gap:6px">
                        <button type="button" class="btn btn-sm" data-select-plant="${esc(p.id)}">Open</button>
                        <button type="button" class="btn btn-sm" data-assess-plant="${esc(p.id)}">Screen</button>
                        <button type="button" class="btn btn-danger btn-sm" data-delete-plant="${esc(p.id)}">Delete</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="empty-state"><p>No plants registered yet. Create your first facility profile on the left.</p></div>`}
      </div>
    </div>
    ${footerHtml()}
  `;
}

function renderCalculator() {
  const factors = state.emissionFactors;
  const filteredAudits = state.filterScope === 'all'
    ? activePlantAudits()
    : activePlantAudits().filter(a => a.scope === state.filterScope);

  return `
    <div class="page-header">
      <div>
        <div class="breadcrumb">Workspace / Carbon Calculator</div>
        <h1>Carbon Emission Calculator</h1>
        <p>Calculate Scope 1, 2, and 3 emissions using documented baseline factors. Replace reference defaults with region- and year-specific factors before statutory reporting.</p>
      </div>
      ${plantSelectorHtml()}
    </div>
    ${unassignedBannerHtml()}
    <div class="split-asymmetric" style="margin-bottom:20px">
      <form class="surface stack" id="calcForm">
        <h2 class="surface-title">Log emission activity</h2>
        <div class="field">
          <label for="calcName">Entry / facility label</label>
          <input id="calcName" maxlength="100" value="${esc(activePlant()?.name || '')}" placeholder="e.g. Main plant grid electricity">
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="calcSource">Emission source</label>
            <select id="calcSource">
              ${factors.map(f => `<option value="${esc(f.key)}">${esc(f.label)} (${esc(f.unit)}) · ${scopeLabel(f.scope)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="calcPeriod">Reporting period (YYYY-MM)</label>
            <input id="calcPeriod" type="month">
          </div>
          <div class="field">
            <label for="calcQty">Consumption quantity *</label>
            <input id="calcQty" type="number" min="0.0001" step="any" required placeholder="e.g. 500">
          </div>
          <div class="field">
            <label for="calcFactor">Emission factor (kg CO₂e / unit)</label>
            <input id="calcFactor" type="number" min="0" step="any" required>
          </div>
        </div>
        <div class="field">
          <label for="calcStatus">Data verification status</label>
          <select id="calcStatus">
            <option value="estimated_not_verified">Estimated (unverified baseline)</option>
            <option value="verified_by_user">User-confirmed against utility bill (not third-party audited)</option>
          </select>
        </div>
        <div id="calcFactorMeta" class="notice notice-neutral"></div>
        <div class="btn-row">
          <button type="submit" class="btn btn-primary">Calculate &amp; Save Entry</button>
          <button type="button" class="btn" id="calcResetBtn">Clear</button>
        </div>
        <div id="calcOutput" style="display:none"></div>
      </form>

      <div class="surface stack">
        <h2 class="surface-title">Active emission factors</h2>
        <div class="table-wrap" style="max-height:420px;overflow:auto">
          <table>
            <thead><tr><th>Source</th><th>Scope</th><th class="num">Factor</th><th>Status</th></tr></thead>
            <tbody>
              ${factors.map(f => `
                <tr>
                  <td>
                    <strong>${esc(f.label)}</strong>
                    <div class="hint">${esc(f.authority)} · ${esc(f.geography)} (${esc(f.validityYear)}) · <a href="${safeHref(f.sourceUrl)}" target="_blank" rel="noopener noreferrer">Source</a></div>
                    ${f.methodology ? `<div class="hint" style="margin-top:2px">${esc(f.methodology)}</div>` : ''}
                  </td>
                  <td>${scopeLabel(f.scope)}</td>
                  <td class="num">${fmtNum(f.factor, 3)} / ${esc(f.unit)}</td>
                  <td class="hint">${f.verificationStatus === 'custom_factor_required' ? 'Enter custom' : 'Reference'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="surface surface-flush">
      <div style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px">
        <h2 class="surface-title">Saved emission records (${filteredAudits.length})</h2>
        <div class="segmented" role="tablist" aria-label="Filter by scope">
          ${[['all', 'All'], ['scope_1', 'Scope 1'], ['scope_2', 'Scope 2'], ['scope_3', 'Scope 3']].map(([id, lbl]) => `
            <button type="button" class="seg-btn${state.filterScope === id ? ' active' : ''}" data-scope-filter="${id}">${lbl}</button>
          `).join('')}
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Scope</th><th>Source</th><th>Period</th><th class="num">Quantity</th><th class="num">Factor</th><th class="num">kg CO₂e</th><th>Status</th><th></th></tr></thead>
          <tbody>
            ${filteredAudits.length ? filteredAudits.slice().reverse().map(a => `
              <tr>
                <td>${esc(a.name)}</td>
                <td>${scopeLabel(a.scope)}</td>
                <td>${esc(a.label)}</td>
                <td class="mono">${esc(a.period)}</td>
                <td class="num">${fmtNum(a.quantity)} ${esc(a.unit)}</td>
                <td class="num">${fmtNum(a.factor, 3)}</td>
                <td class="num"><strong>${fmtNum(a.kg)}</strong></td>
                <td class="hint">${a.status.includes('confirmed') ? 'User confirmed' : 'Estimate'}</td>
                <td><button type="button" class="btn btn-danger btn-sm" data-remove-audit="${esc(a.id)}">Remove</button></td>
              </tr>
            `).join('') : `<tr><td colspan="9" class="hint" style="padding:28px;text-align:center">No records match the current filter.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
    ${footerHtml()}
  `;
}

function renderScanner() {
  const ocr = state.lastOcr;
  const cand = ocr?.billAnalysis?.candidates?.[0] || null;
  return `
    <div class="page-header">
      <div>
        <div class="breadcrumb">Workspace / Document OCR Scanner</div>
        <h1>Document OCR &amp; Intelligence</h1>
        <p>Upload electricity bills, fuel invoices, energy logs, or waste records (PDF text layer, JPG, PNG, WEBP, TXT, CSV up to 10 MB). Every extracted value requires manual verification before saving.</p>
      </div>
    </div>

    <div class="split-asymmetric">
      <div class="surface stack">
        <div class="dropzone" id="ocrDropzone">
          <div style="font-weight:600">Select or drag a bill or report</div>
          <p class="hint">Supported: PDF (with selectable text), PNG, JPG, JPEG, WEBP, TXT, CSV · Max 10 MB</p>
          <input type="file" id="ocrFileInput" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv">
        </div>
        <div id="ocrStatus" class="hint">${ocr ? `Last processed: ${esc(ocr.fileName)} (${esc(ocr.extractionMethod)})` : 'No document processed yet.'}</div>
        <div class="field">
          <label for="ocrTextArea">Extracted text (editable for manual verification)</label>
          <textarea id="ocrTextArea" rows="10" placeholder="Extracted text appears here after upload.">${esc(ocr?.extractedText || '')}</textarea>
        </div>
      </div>

      <div class="surface stack">
        <h2 class="surface-title">Human review &amp; confirmation</h2>
        <div class="notice">OCR extraction is never automatically treated as verified data. Compare every digit and unit with the original document before confirming.</div>
        ${ocr ? `
          <div class="meta-line">
            <span>Category: <strong>${esc(ocr.billAnalysis?.documentCategory?.label || 'General')}</strong></span>
            <span>·</span>
            <span>Bill date: ${esc(ocr.billDate || 'Not detected')}</span>
            <span>·</span>
            <span>Amount: ${ocr.amount !== null && ocr.amount !== undefined ? fmtNum(ocr.amount) : 'Not detected'}</span>
          </div>
          <form id="ocrConfirmForm" class="stack" style="gap:12px">
            <div class="form-grid">
              <div class="field">
                <label for="ocrSource">Detected source</label>
                <select id="ocrSource">
                  ${state.emissionFactors.map(f => `<option value="${esc(f.key)}"${cand?.source === f.key ? ' selected' : ''}>${esc(f.label)} (${esc(f.unit)})</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label for="ocrQty">Confirmed quantity *</label>
                <input id="ocrQty" type="number" step="any" min="0.0001" required value="${cand ? esc(cand.quantity) : ''}">
              </div>
              <div class="field">
                <label for="ocrFactor">Emission factor (kg CO₂e / unit)</label>
                <input id="ocrFactor" type="number" step="any" min="0" required value="${cand ? esc(cand.emissionFactorKgCO2ePerUnit) : '0.716'}">
              </div>
              <div class="field">
                <label for="ocrPeriod">Reporting period (YYYY-MM)</label>
                <input id="ocrPeriod" type="month" value="${esc(ocr.billAnalysis?.detectedPeriod || '')}">
              </div>
            </div>
            ${cand ? `<div class="hint">Matched text: <code>${esc(cand.evidence)}</code> · Confidence: <strong>${esc(cand.confidence)}</strong></div>` : `<div class="hint">No single consumption figure was auto-detected. Enter the verified number from the extracted text on the left.</div>`}
            <label class="check-row"><input type="checkbox" id="ocrAck" required> I verified this quantity, unit, period, and factor against the original document.</label>
            <button type="submit" class="btn btn-primary">Confirm &amp; Save to Carbon Records</button>
          </form>
        ` : `<div class="empty-state"><p>Upload a document on the left to inspect extracted fields and confirm them for carbon accounting.</p></div>`}
      </div>
    </div>
    ${footerHtml()}
  `;
}

function renderAssistant() {
  const aiReady = Boolean(state.features.aiAdvisor);
  const aiProviderLabel = state.features.aiProviderLabel || 'Google Gemini Developer API';
  const aiConfigIssue = state.features.aiConfigIssue || null;
  const statusBanner = aiReady
    ? `
      <div class="notice notice-neutral" style="margin-bottom:18px">
        ${esc(aiProviderLabel)} credentials are configured on the server. Each response indicates whether live Gemini output succeeded; the confirmed model name is shown only after a successful response. API keys remain strictly server-side.
      </div>
    `
    : aiConfigIssue === 'AI_INVALID_BASE_URL'
      ? `
      <div class="notice notice-error" style="margin-bottom:18px">
        <strong>${esc(aiProviderLabel)} configuration error (<code>AI_INVALID_BASE_URL</code>):</strong> <code>AI_BASE_URL</code> must use HTTPS with exact hostname <code>generativelanguage.googleapis.com</code> (default: <code>https://generativelanguage.googleapis.com/v1beta</code>). Remove any legacy non-Gemini URL (such as <code>https://api.openai.com/v1</code>) in server environment variables and redeploy.
      </div>
    `
      : aiConfigIssue === 'AI_INVALID_MODEL'
        ? `
      <div class="notice notice-error" style="margin-bottom:18px">
        <strong>${esc(aiProviderLabel)} configuration error (<code>AI_INVALID_MODEL</code>):</strong> Configured <code>AI_MODEL</code> contains unsupported characters. Clear <code>AI_MODEL</code> to use the default or specify a supported Gemini model ID.
      </div>
    `
        : `
      <div class="notice" style="margin-bottom:18px">
        <strong>AI provider unavailable — deterministic analysis only:</strong> Set <code>AI_API_KEY</code> in server environment variables to enable Google Gemini responses. Submitting a prompt below runs deterministic analysis from your recorded entries — never fake AI output.
      </div>
    `;
  return `
    <div class="page-header">
      <div>
        <div class="breadcrumb">Workspace / Green AI Assistant</div>
        <h1>Green AI Assistant</h1>
        <p>Ask questions about your active plant emissions profile, reduction priorities, missing inventory data, and documentation requirements.</p>
      </div>
      ${plantSelectorHtml()}
    </div>

    ${statusBanner}

    <div class="surface stack">
      <div class="chat-log" id="chatLog">
        ${state.chatHistory.length ? state.chatHistory.map(m => {
          if (m.role === 'user') {
            return `<div class="chat-msg user"><div style="white-space:pre-wrap">${esc(m.text)}</div></div>`;
          }
          const isLive = m.source === 'gemini_api' && Boolean(m.aiText);
          return `
            <div class="chat-msg">
              <div class="hint" style="margin-bottom:8px;font-weight:700;color:${isLive ? 'var(--accent)' : 'var(--warn)'}">
                ${esc(m.meta || (isLive ? 'Live AI Response — Google Gemini' : 'AI provider unavailable — deterministic analysis only'))}${isLive && m.model ? ` · Model: <code>${esc(m.model)}</code>` : ''}
              </div>
              ${m.deterministic ? `<div class="notice notice-neutral" style="margin-bottom:10px;white-space:pre-wrap"><strong>Deterministic calculations (computed from your records — not AI-generated):</strong>\n${esc(m.deterministic)}</div>` : ''}
              ${isLive ? `
                <div style="margin-bottom:10px;white-space:pre-wrap"><strong>AI-generated recommendation:</strong>\n${esc(m.aiText)}</div>
              ` : `
                <div style="margin-bottom:10px;white-space:pre-wrap">${esc(m.text)}</div>
              `}
              ${m.disclaimer ? `<div class="hint" style="border-top:1px solid var(--border);padding-top:8px">${esc(m.disclaimer)}</div>` : ''}
            </div>
          `;
        }).join('') : `
          <div class="empty-state">
            <p>Ask about your Scope 1/2/3 breakdown, missing data, or Indian/global reporting readiness.</p>
          </div>
        `}
      </div>
      <form id="aiForm" class="stack" style="gap:10px;border-top:1px solid var(--border);padding-top:16px">
        <div class="field">
          <label for="aiQuestion">Your question</label>
          <textarea id="aiQuestion" rows="2" maxlength="1000" placeholder="e.g. Which emission source should my plant inspect first, and what data is missing?"></textarea>
        </div>
        <div class="btn-row">
          <button type="submit" class="btn btn-primary">${aiReady ? 'Ask Gemini Green Assistant' : 'Run Deterministic Data Check'}</button>
          <button type="button" class="btn" id="clearChatBtn">Clear history</button>
        </div>
      </form>
    </div>
    ${footerHtml()}
  `;
}

function renderIndiaCompliance() {
  const assessment = state.lastCompliance;
  const search = state.indiaSearch.toLowerCase();
  const rows = state.indiaRules.filter(r =>
    !search || r.name.toLowerCase().includes(search) || r.authority.toLowerCase().includes(search)
  );
  const statusMap = new Map((assessment?.india || []).map(a => [a.id, a]));

  return `
    <div class="page-header">
      <div>
        <div class="breadcrumb">Compliance / India Compliance</div>
        <h1>India Environmental &amp; Carbon Compliance</h1>
        <p>Dedicated statutory and official Indian regulatory reference — strictly separate from international voluntary standards. Do not assume every requirement applies to every plant.</p>
      </div>
      <div class="btn-row">
        ${plantSelectorHtml()}
        <button type="button" class="btn btn-primary" id="runIndiaAssessBtn">Run Plant Screening</button>
      </div>
    </div>

    <div class="notice" style="margin-bottom:18px">
      Official numeric thresholds vary by sector, capacity, state, and latest government gazette notification. Where not confirmed verbatim here, this page displays <strong>“Official threshold not verified — manual regulatory review required.”</strong>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:16px">
      <input id="indiaSearchInput" placeholder="Search regulation or authority..." value="${esc(state.indiaSearch)}" style="min-height:38px;padding:8px 12px;background:var(--surface-input);border:1px solid var(--border-strong);border-radius:var(--radius-sm);min-width:260px">
      <div class="meta-line">
        <span>${rows.length} official references</span>
        ${assessment ? `<span>· Screened for <strong>${esc(assessment.plantName)}</strong></span>` : ''}
      </div>
    </div>

    <div class="rule-list">
      ${rows.map(r => {
        const a = statusMap.get(r.id);
        const stText = a ? formatAssessStatus(a.status) : { label: 'Not screened', cls: 'status-muted' };
        return `
          <article class="rule-item">
            <div class="rule-head">
              <div>
                <h2 class="rule-title">${esc(r.name)}</h2>
                <div class="rule-meta">${esc(r.classification)} · ${esc(r.authority)} · Last checked ${esc(r.lastVerifiedDate)}</div>
              </div>
              <span class="rule-status-text ${stText.cls}">${esc(stText.label)}</span>
            </div>
            ${a ? `<p style="font-size:13.5px;color:var(--text);margin-bottom:8px">${esc(a.rationale)}</p>` : ''}
            <dl class="rule-grid">
              <div><dt>Eligibility conditions</dt><dd>${esc(r.eligibilityConditions)}</dd></div>
              <div><dt>Thresholds</dt><dd>${esc(r.thresholds)}</dd></div>
              <div><dt>Reporting requirements</dt><dd>${esc(r.reportingRequirements)}</dd></div>
              <div><dt>Required documents</dt><dd>${esc((r.requiredDocuments || []).join('; '))}</dd></div>
              <div><dt>Deadlines</dt><dd>${esc(r.deadlines)}</dd></div>
              <div><dt>Official source</dt><dd><a href="${safeHref(r.officialUrl)}" target="_blank" rel="noopener noreferrer">${esc(r.sourceTitle)}</a></dd></div>
            </dl>
          </article>
        `;
      }).join('')}
    </div>
    ${footerHtml()}
  `;
}

function renderInternationalCompliance() {
  const assessment = state.lastCompliance;
  const statusMap = new Map((assessment?.international || []).map(a => [a.id, a]));
  const cats = ['all', 'Mandatory Regulation', 'Reporting Framework', 'Voluntary Standard', 'Certification Scheme', 'Targets and Commitments'];
  const rows = state.intlFrameworks.filter(f =>
    state.intlFilter === 'all' || f.classification.toLowerCase().includes(state.intlFilter.toLowerCase())
  );

  return `
    <div class="page-header">
      <div>
        <div class="breadcrumb">Compliance / International Compliance</div>
        <h1>International Frameworks &amp; Standards</h1>
        <p>Voluntary standards, reporting frameworks, certification schemes, climate targets, and EU border regulations — clearly separated from Indian statutory law.</p>
      </div>
      <div class="btn-row">
        ${plantSelectorHtml()}
        <button type="button" class="btn btn-primary" id="runIntlAssessBtn">Run Plant Screening</button>
      </div>
    </div>

    <div class="segmented" style="margin-bottom:18px" role="tablist" aria-label="Filter framework classification">
      ${cats.map(c => `
        <button type="button" class="seg-btn${state.intlFilter === c ? ' active' : ''}" data-intl-filter="${esc(c)}">${c === 'all' ? 'All frameworks' : esc(c)}</button>
      `).join('')}
    </div>

    <div class="rule-list">
      ${rows.map(f => {
        const a = statusMap.get(f.id);
        const stText = a ? formatAssessStatus(a.status) : { label: 'Not screened', cls: 'status-muted' };
        return `
          <article class="rule-item">
            <div class="rule-head">
              <div>
                <h2 class="rule-title">${esc(f.name)}</h2>
                <div class="rule-meta">${esc(f.classification)} · ${esc(f.jurisdiction)} · ${esc(f.authority)} · Checked ${esc(f.lastVerifiedDate)}</div>
              </div>
              <span class="rule-status-text ${stText.cls}">${esc(stText.label)}</span>
            </div>
            <p style="font-size:13.5px;color:var(--text-secondary);margin-bottom:6px">${esc(f.purpose)}</p>
            ${a ? `<p style="font-size:13.5px;color:var(--text);margin-bottom:8px"><strong>Plant screening:</strong> ${esc(a.rationale)}</p>` : ''}
            <dl class="rule-grid">
              <div><dt>Applicable entities</dt><dd>${esc(f.applicableEntities)}</dd></div>
              <div><dt>Thresholds / legal status</dt><dd>${esc(f.thresholds)}</dd></div>
              <div><dt>Reporting requirements</dt><dd>${esc(f.reportingRequirements)}</dd></div>
              <div><dt>Required documentation</dt><dd>${esc((f.requiredDocumentation || []).join('; '))}</dd></div>
              <div><dt>Official reference</dt><dd><a href="${safeHref(f.officialUrl)}" target="_blank" rel="noopener noreferrer">${esc(f.officialUrl)}</a></dd></div>
            </dl>
          </article>
        `;
      }).join('')}
    </div>
    ${footerHtml()}
  `;
}

function formatAssessStatus(st) {
  if (st === 'potentially_applicable') return { label: 'Potentially applicable', cls: 'status-warn' };
  if (st === 'manual_review_required') return { label: 'Manual review required', cls: 'status-warn' };
  if (st === 'voluntary_recommended') return { label: 'Voluntary framework', cls: 'status-ok' };
  if (st === 'not_applicable') return { label: 'Not indicated', cls: 'status-muted' };
  return { label: st, cls: 'status-muted' };
}

function renderPassport() {
  const plant = activePlant();
  const records = activePlantAudits();
  const t = computeTotals(records, plant);
  const passportId = state.passportRecord?.id || `DRAFT-${(plant?.id || 'LOCAL').slice(0, 8).toUpperCase()}`;
  const periodLabel = [...new Set(records.map(r => r.period).filter(p => p && p !== 'Not specified'))].join(', ') || (plant?.reportingYear || 'Not specified');

  return `
    <div class="page-header no-print">
      <div>
        <div class="breadcrumb">Outputs / Green Passport</div>
        <h1>Green Passport</h1>
        <p>Platform-generated sustainability record summarizing recorded facility emissions, data completeness, and methodology.</p>
      </div>
      <div class="btn-row">
        ${plantSelectorHtml()}
        <button type="button" class="btn" id="generateQrBtn">Generate QR Code</button>
        ${state.user ? `<button type="button" class="btn" id="saveCloudPassportBtn">Save Cloud Passport</button>` : ''}
        <button type="button" class="btn btn-primary" id="printPassportBtn">Print / Save PDF</button>
      </div>
    </div>

    <div class="passport-doc">
      <div class="passport-top">
        <div>
          <div class="kicker">ChainLegender AI · Platform Sustainability Record</div>
          <h2 style="font-size:28px;margin-top:8px">${esc(plant?.name || 'Organization Audit Summary')}</h2>
          <div class="meta-line" style="margin-top:8px">
            <span>Passport ID: <strong class="mono">${esc(passportId)}</strong></span>
            <span>·</span>
            <span>Generated: ${new Date().toLocaleDateString('en-IN')}</span>
          </div>
        </div>
        ${state.passportQr ? `<img class="passport-qr" src="${esc(state.passportQr)}" alt="QR code linking to passport record lookup">` : `<div class="passport-qr" style="display:grid;place-items:center;background:#0b1612;color:var(--text-muted);font-size:11px;text-align:center;padding:8px">Click Generate QR Code</div>`}
      </div>

      <div class="passport-grid">
        <div class="passport-field"><label>Total estimated emissions</label><div class="val mono" style="font-size:22px;color:var(--accent)">${fmtNum(t.total)} kg CO₂e (${fmtNum(t.total / 1000, 3)} t)</div></div>
        <div class="passport-field"><label>Reporting period</label><div class="val">${esc(periodLabel)}</div></div>
        <div class="passport-field"><label>Scope 1 (Direct)</label><div class="val mono">${fmtNum(t.scope1)} kg CO₂e</div></div>
        <div class="passport-field"><label>Scope 2 (Electricity)</label><div class="val mono">${fmtNum(t.scope2)} kg CO₂e</div></div>
        <div class="passport-field"><label>Scope 3 (Value chain)</label><div class="val mono">${fmtNum(t.scope3)} kg CO₂e</div></div>
        <div class="passport-field"><label>Electricity consumption</label><div class="val mono">${fmtNum(t.kwh)} kWh</div></div>
        <div class="passport-field"><label>Emission intensity</label><div class="val mono">${t.intensity !== null ? `${fmtNum(t.intensity, 4)} kg CO₂e / unit` : 'Annual output not provided'}</div></div>
        <div class="passport-field"><label>Data completeness</label><div class="val mono">${t.completeness}% (${records.length} records)</div></div>
        <div class="passport-field"><label>Verification status</label><div class="val" style="color:var(--amber)">Estimated — Not third-party verified</div></div>
        <div class="passport-field"><label>Methodology</label><div class="val" style="font-size:13px;font-weight:400;color:var(--text-secondary)">Activity data multiplied by documented reference emission factors.</div></div>
      </div>

      <div class="notice" style="margin-top:20px">
        <strong>Important disclosure:</strong> A Green Passport generated by ChainLegender AI is a platform-generated sustainability record based on user-entered data. It is <strong>NOT</strong> a government-issued carbon certificate, official carbon credit, statutory approval, or third-party verified certification.
      </div>
    </div>
    ${footerHtml()}
  `;
}

function renderReports() {
  const plant = activePlant();
  const records = activePlantAudits();
  const t = computeTotals(records, plant);
  return `
    <div class="page-header">
      <div>
        <div class="breadcrumb">Outputs / Reports &amp; Analytics</div>
        <h1>Reports &amp; Exports</h1>
        <p>Export emission inventories, scope summaries, and plant profiles with full methodology and assumptions notes.</p>
      </div>
      ${plantSelectorHtml()}
    </div>

    <div class="grid-3" style="margin-bottom:20px">
      <div class="surface stack">
        <h2 class="surface-title">CSV Report</h2>
        <p class="hint">UTF-8 CSV with scope, source, factor, source notes, period, and verification status.</p>
        <button type="button" class="btn btn-primary btn-sm" id="exportCsvBtn" style="align-self:flex-start">Download CSV</button>
      </div>
      <div class="surface stack">
        <h2 class="surface-title">Excel-Compatible (.xls)</h2>
        <p class="hint">Structured spreadsheet table ready for Microsoft Excel or LibreOffice review.</p>
        <button type="button" class="btn btn-sm" id="exportExcelBtn" style="align-self:flex-start">Download Excel Sheet</button>
      </div>
      <div class="surface stack">
        <h2 class="surface-title">PDF / Print Summary</h2>
        <p class="hint">Open print-ready Green Passport layout and save as PDF from the browser.</p>
        <div class="btn-row">
          <button type="button" class="btn btn-sm" id="exportTxtBtn">Download TXT</button>
          <button type="button" class="btn btn-sm" id="exportPrintBtn">Print PDF</button>
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="surface">
        <h2 class="surface-title" style="margin-bottom:12px">Active summary</h2>
        <p style="color:var(--text-secondary)"><strong>${records.length}</strong> entries · <strong class="mono">${fmtNum(t.total)} kg CO₂e</strong> total · <strong class="mono">${fmtNum(t.kwh)} kWh</strong> electricity · Completeness <strong class="mono">${t.completeness}%</strong>.</p>
        <p class="hint" style="margin-top:10px">All exported reports embed assumptions, units, and a notice distinguishing estimates from independently verified disclosures.</p>
      </div>
      <div class="surface surface-flush">
        <div style="padding:14px 18px;border-bottom:1px solid var(--border)"><h2 class="surface-title">Download history</h2></div>
        ${state.reportsLog.length ? `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Format</th><th>Records</th><th>Timestamp</th></tr></thead>
              <tbody>
                ${state.reportsLog.slice(0, 8).map(l => `<tr><td>${esc(l.format)}</td><td class="num">${l.count}</td><td class="mono">${esc(l.at)}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="empty-state"><p>No exports generated yet in this browser.</p></div>`}
      </div>
    </div>
    ${footerHtml()}
  `;
}

function renderPricing() {
  const plans = state.plans.length ? state.plans : [];
  return `
    <div class="page-header">
      <div>
        <div class="breadcrumb">ChainLegender AI / Pricing</div>
        <h1>Subscription plans</h1>
        <p>Configurable SaaS tiers. No charge occurs until server-side Razorpay keys are configured and payment signature verification succeeds.</p>
      </div>
    </div>
    ${!state.features.payment ? `
      <div class="notice" style="margin-bottom:20px">
        <strong>Payment gateway not configured:</strong> Set <code>RAZORPAY_KEY_ID</code>, <code>RAZORPAY_KEY_SECRET</code>, and <code>RAZORPAY_WEBHOOK_SECRET</code> on the server to enable online checkout and automatic subscription activation.
      </div>
    ` : ''}
    <div class="pricing-grid">
      ${plans.map(p => `
        <div class="pricing-card${p.id === 'professional' ? ' featured' : ''}">
          <div>
            <h2 class="surface-title">${esc(p.name)}</h2>
            <p class="hint" style="margin-top:4px">${esc(p.audience)}</p>
          </div>
          <div>
            <div class="pricing-price">${esc(p.priceDisplay)}</div>
            <div class="hint">${esc(p.billingCycle)}</div>
          </div>
          <ul class="pricing-list">
            ${(p.features || []).map(f => `<li>${esc(f)}</li>`).join('')}
          </ul>
          <button type="button" class="btn ${p.id === 'professional' ? 'btn-primary' : ''} btn-sm" data-select-plan="${esc(p.id)}" ${p.amountPaise > 0 && !state.features.payment ? 'disabled' : ''}>
            ${p.id === 'free' ? 'Use Free Workspace' : p.id === 'enterprise' ? 'Contact / Configure' : (state.features.payment ? 'Start Checkout' : 'Payment Not Configured')}
          </button>
        </div>
      `).join('')}
    </div>
    ${footerHtml()}
  `;
}

function renderLogin() {
  return `
    <div class="page-header">
      <div>
        <div class="breadcrumb">Account / Login</div>
        <h1>Sign in</h1>
        <p>Authenticate via server-proxied Supabase Auth. Tokens are kept strictly in session memory.</p>
      </div>
    </div>
    ${!state.features.authentication ? `
      <div class="notice" style="max-width:520px;margin-bottom:18px">
        Supabase authentication is not yet configured on this server. Set <code>SUPABASE_URL</code>, <code>SUPABASE_ANON_KEY</code>, and <code>SUPABASE_SERVICE_ROLE_KEY</code> to enable account sign-in.
      </div>
    ` : ''}
    <form class="surface stack" id="loginForm" style="max-width:520px">
      <div class="field"><label for="loginEmail">Email address</label><input id="loginEmail" type="email" required autocomplete="email"></div>
      <div class="field"><label for="loginPassword">Password</label><input id="loginPassword" type="password" required autocomplete="current-password"></div>
      <div class="btn-row">
        <button type="submit" class="btn btn-primary" ${!state.features.authentication ? 'disabled' : ''}>Sign in</button>
        <button type="button" class="btn" id="forgotPwdBtn" ${!state.features.authentication ? 'disabled' : ''}>Reset password</button>
        <button type="button" class="btn btn-ghost" data-route="signup">Create account</button>
      </div>
    </form>
    ${footerHtml()}
  `;
}

function renderSignup() {
  return `
    <div class="page-header">
      <div>
        <div class="breadcrumb">Account / Signup</div>
        <h1>Create an account</h1>
        <p>Multi-plant cloud persistence, role-based access, and saved Green Passports.</p>
      </div>
    </div>
    ${!state.features.authentication ? `
      <div class="notice" style="max-width:520px;margin-bottom:18px">
        Supabase authentication is not configured yet. You can continue using the calculator, OCR scanner, and compliance tools locally right away.
      </div>
    ` : ''}
    <form class="surface stack" id="signupForm" style="max-width:520px">
      <div class="field"><label for="suName">Full name</label><input id="suName" required maxlength="100"></div>
      <div class="field"><label for="suCompany">Company / organization</label><input id="suCompany" maxlength="120"></div>
      <div class="field"><label for="suEmail">Work email</label><input id="suEmail" type="email" required autocomplete="email"></div>
      <div class="field"><label for="suPassword">Password (minimum 8 characters)</label><input id="suPassword" type="password" minlength="8" required autocomplete="new-password"></div>
      <div class="btn-row">
        <button type="submit" class="btn btn-primary" ${!state.features.authentication ? 'disabled' : ''}>Create Account</button>
        <button type="button" class="btn btn-ghost" data-route="login">Already have an account?</button>
      </div>
    </form>
    ${footerHtml()}
  `;
}

function renderProfile() {
  return `
    <div class="page-header">
      <div>
        <div class="breadcrumb">Account / User Profile</div>
        <h1>User Profile</h1>
        <p>Manage account identity, organization metadata, and subscription status.</p>
      </div>
      ${state.user ? `<button type="button" class="btn btn-danger" id="logoutBtn">Sign out</button>` : `<button type="button" class="btn btn-primary" data-route="login">Sign in</button>`}
    </div>
    ${state.user ? `
      <div class="grid-2">
        <form class="surface stack" id="profileForm">
          <h2 class="surface-title">Account details</h2>
          <div class="field"><label>Email</label><input value="${esc(state.user.email)}" disabled></div>
          <div class="field"><label>Assigned role</label><input value="${esc(state.user.role || 'user')}" disabled></div>
          <div class="field"><label for="profName">Full name</label><input id="profName" value="${esc(state.user.fullName || '')}"></div>
          <div class="field"><label for="profCompany">Company name</label><input id="profCompany" value="${esc(state.user.companyName || '')}"></div>
          <div class="field"><label for="profPhone">Phone</label><input id="profPhone" value="${esc(state.user.phone || '')}"></div>
          <button type="submit" class="btn btn-primary" style="align-self:flex-start">Save Profile</button>
        </form>
        <div class="surface stack">
          <h2 class="surface-title">Subscription &amp; workspace</h2>
          <div class="meta-line"><span>Plan: <strong>${esc(state.subscription?.plan_id || 'free')}</strong></span><span>·</span><span>Status: <strong>${esc(state.subscription?.status || 'free')}</strong></span></div>
          <button type="button" class="btn btn-sm" style="align-self:flex-start" data-route="pricing">View Plans</button>
          <div style="border-top:1px solid var(--border);padding-top:14px">
            <h3 style="font-size:14px;margin-bottom:8px">Sync local browser records</h3>
            <p class="hint" style="margin-bottom:10px">Push any locally stored audits (${state.audits.length}) to your cloud Supabase account.</p>
            <button type="button" class="btn btn-sm" id="syncLocalBtn">Sync to Cloud</button>
          </div>
        </div>
      </div>
    ` : `
      <div class="surface empty-state">
        <p>You are currently using local browser mode with ${state.plants.length} plant(s) and ${state.audits.length} audit entry/entries.</p>
        <button type="button" class="btn btn-primary" data-route="login">Sign in to Cloud Account</button>
      </div>
    `}
    ${footerHtml()}
  `;
}

function renderAdmin() {
  const isAdmin = state.user?.role === 'platform_admin';
  const ov = state.adminOverview;
  return `
    <div class="page-header">
      <div>
        <div class="breadcrumb">Platform / Admin Dashboard</div>
        <h1>Admin Dashboard</h1>
        <p>Protected backend operations for platform administrators. Requires an authenticated account with the <code>platform_admin</code> role.</p>
      </div>
      ${isAdmin ? `<button type="button" class="btn" id="refreshAdminBtn">Refresh Overview</button>` : ''}
    </div>
    ${!isAdmin ? `
      <div class="notice">
        Access restricted: sign in with a platform administrator account (configured via <code>ADMIN_EMAILS</code> or the Supabase <code>profiles.role</code> column) to view platform metrics and update emission factors.
      </div>
    ` : `
      <div class="grid-4" style="margin-bottom:20px">
        <div class="kpi-card"><div class="kpi-label">Registered users</div><div class="kpi-value">${ov?.counts?.users ?? '—'}</div></div>
        <div class="kpi-card"><div class="kpi-label">Companies</div><div class="kpi-value">${ov?.counts?.companies ?? '—'}</div></div>
        <div class="kpi-card"><div class="kpi-label">Plants</div><div class="kpi-value">${ov?.counts?.plants ?? '—'}</div></div>
        <div class="kpi-card"><div class="kpi-label">Green Passports</div><div class="kpi-value">${ov?.counts?.passports ?? '—'}</div></div>
      </div>
      <div class="grid-2">
        <form class="surface stack" id="adminFactorForm">
          <h2 class="surface-title">Add / update versioned emission factor</h2>
          <div class="form-grid">
            <div class="field"><label for="afKey">Key (snake_case)</label><input id="afKey" required placeholder="e.g. electricity"></div>
            <div class="field"><label for="afLabel">Display label</label><input id="afLabel" required placeholder="e.g. Grid electricity (India FY25)"></div>
            <div class="field"><label for="afScope">Scope</label><select id="afScope"><option value="scope_1">Scope 1</option><option value="scope_2" selected>Scope 2</option><option value="scope_3">Scope 3</option></select></div>
            <div class="field"><label for="afUnit">Unit</label><input id="afUnit" required value="kWh"></div>
            <div class="field"><label for="afFactor">Factor (kg CO₂e/unit)</label><input id="afFactor" type="number" step="any" min="0" required></div>
            <div class="field"><label for="afVersion">Version</label><input id="afVersion" value="1.1.0"></div>
            <div class="field"><label for="afGeo">Geography</label><input id="afGeo" placeholder="e.g. India"></div>
            <div class="field"><label for="afYear">Validity year</label><input id="afYear" placeholder="e.g. FY 2024-25"></div>
          </div>
          <div class="field"><label for="afSourceTitle">Official source title</label><input id="afSourceTitle" required></div>
          <div class="field"><label for="afSourceUrl">Official source URL</label><input id="afSourceUrl" type="url" required placeholder="https://..."></div>
          <div class="field"><label for="afMethodology">Calculation methodology</label><input id="afMethodology" maxlength="300" placeholder="e.g. Activity data multiplied by published grid EF"></div>
          <button type="submit" class="btn btn-primary" style="align-self:flex-start">Publish Factor Version</button>
        </form>
        <div class="surface surface-flush">
          <div style="padding:16px 20px;border-bottom:1px solid var(--border)"><h2 class="surface-title">Recent audit logs (${state.adminLogs.length || (ov?.recentLogs || []).length})</h2></div>
          <div class="table-wrap" style="max-height:360px;overflow:auto">
            <table>
              <thead><tr><th>Action</th><th>Entity</th><th>Timestamp</th></tr></thead>
              <tbody>
                ${(state.adminLogs.length ? state.adminLogs : (ov?.recentLogs || [])).length ? (state.adminLogs.length ? state.adminLogs : ov.recentLogs).map(l => `<tr><td class="mono">${esc(l.action)}</td><td>${esc(l.entity_type)}</td><td class="mono">${esc(l.created_at)}</td></tr>`).join('') : `<tr><td colspan="3" class="hint" style="padding:24px;text-align:center">No logs loaded yet. Click Refresh Overview.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div class="grid-2" style="margin-top:20px">
        <div class="surface surface-flush">
          <div style="padding:16px 20px;border-bottom:1px solid var(--border)"><h2 class="surface-title">Registered users (${state.adminUsers.length})</h2></div>
          <div class="table-wrap" style="max-height:300px;overflow:auto">
            <table>
              <thead><tr><th>Email</th><th>Company</th><th>Role</th></tr></thead>
              <tbody>
                ${state.adminUsers.length ? state.adminUsers.map(u => `<tr><td>${esc(u.email)}</td><td>${esc(u.company_name || '—')}</td><td class="mono">${esc(u.role)}</td></tr>`).join('') : `<tr><td colspan="3" class="hint" style="padding:20px;text-align:center">Click Refresh Overview to load users.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
        <div class="surface surface-flush">
          <div style="padding:16px 20px;border-bottom:1px solid var(--border)"><h2 class="surface-title">All registered plants (${state.adminPlants.length})</h2></div>
          <div class="table-wrap" style="max-height:300px;overflow:auto">
            <table>
              <thead><tr><th>Plant</th><th>Industry</th><th>Location</th></tr></thead>
              <tbody>
                ${state.adminPlants.length ? state.adminPlants.map(p => `<tr><td><strong>${esc(p.name)}</strong><div class="hint">${esc(p.company_name || '')}</div></td><td>${esc(p.industry)}</td><td>${esc(p.state || p.country)}</td></tr>`).join('') : `<tr><td colspan="3" class="hint" style="padding:20px;text-align:center">Click Refresh Overview to load plants.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `}
    ${footerHtml()}
  `;
}

// --- MAIN RENDER DISPATCH ---
function renderCurrentRoute() {
  const root = $('appRoot');
  if (!root) return;

  const publicHtml = renderPublicPages(state.route, { esc, state, navigate, footerHtml });
  if (publicHtml !== null) {
    root.innerHTML = publicHtml;
    return;
  }

  switch (state.route) {
    case 'dashboard': root.innerHTML = renderDashboard(); break;
    case 'intelligence': root.innerHTML = renderIntelligence(); break;
    case 'plants': root.innerHTML = renderPlants(); break;
    case 'calculator': root.innerHTML = renderCalculator(); syncCalcFactorUI(); break;
    case 'scanner': root.innerHTML = renderScanner(); bindOcrDropzone(); break;
    case 'assistant': root.innerHTML = renderAssistant(); break;
    case 'india-compliance': root.innerHTML = renderIndiaCompliance(); break;
    case 'international-compliance': root.innerHTML = renderInternationalCompliance(); break;
    case 'passport': root.innerHTML = renderPassport(); break;
    case 'reports': root.innerHTML = renderReports(); break;
    case 'pricing': root.innerHTML = renderPricing(); break;
    case 'login': root.innerHTML = renderLogin(); break;
    case 'signup': root.innerHTML = renderSignup(); break;
    case 'profile': root.innerHTML = renderProfile(); break;
    case 'admin': root.innerHTML = renderAdmin(); break;
    default: root.innerHTML = renderPublicPages('home', { esc, state, navigate, footerHtml });
  }
}

function syncCalcFactorUI() {
  const sel = $('calcSource');
  const facInput = $('calcFactor');
  const qtyInput = $('calcQty');
  const meta = $('calcFactorMeta');
  if (!sel || !facInput) return;
  const spec = state.emissionFactors.find(f => f.key === sel.value);
  if (!spec) return;
  facInput.value = spec.factor;
  if (qtyInput) qtyInput.placeholder = `Quantity in ${spec.unit}`;
  if (meta) {
    meta.textContent = `${spec.authority} · ${spec.geography} (${spec.validityYear}) — ${spec.methodology ? `${spec.methodology} · ` : ''}${spec.note}`;
  }
}

function bindOcrDropzone() {
  const dz = $('ocrDropzone');
  const input = $('ocrFileInput');
  if (!dz || !input) return;
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', e => {
    e.preventDefault();
    dz.classList.remove('dragover');
    if (e.dataTransfer?.files?.[0]) handleOcrUpload(e.dataTransfer.files[0]);
  });
}

async function handleOcrUpload(file) {
  const statusEl = $('ocrStatus');
  if (statusEl) statusEl.textContent = `Processing ${file.name}...`;
  try {
    const fd = new FormData();
    fd.append('file', file);
    const data = await api('/api/scan', { method: 'POST', body: fd });
    state.lastOcr = data;
    renderCurrentRoute();
    notify('Document text extracted. Review and confirm values before saving.');
  } catch (err) {
    if (statusEl) statusEl.textContent = `Scan failed: ${err.message}`;
    notify(err.message, true);
  }
}

async function runPlantScreening(plantId = null) {
  const plant = plantId ? state.plants.find(p => p.id === plantId) : (activePlant() || state.plants[0]);
  if (!plant) {
    notify('Register a plant profile first to run compliance screening.', true);
    return navigate('plants');
  }
  state.selectedPlantId = plant.id;
  saveSelectedPlant();
  try {
    const t = computeTotals(activePlantAudits(), plant);
    const result = await api('/api/compliance/assess', {
      method: 'POST',
      json: {
        plant,
        emissionsSummary: { electricityKwh: t.kwh, totalKgCO2e: t.total }
      }
    });
    state.lastCompliance = result;
    renderCurrentRoute();
    notify(`Screening complete for ${plant.name}.`);
  } catch (err) {
    notify(err.message, true);
  }
}

function downloadBlob(name, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function recordExport(format) {
  state.reportsLog.unshift({ format, count: activePlantAudits().length, at: new Date().toLocaleString('en-IN') });
  saveReportsLog();
}

// --- EVENT DELEGATION ---
document.addEventListener('click', async e => {
  const routeBtn = e.target.closest('[data-route]');
  if (routeBtn) {
    navigate(routeBtn.dataset.route);
    return;
  }

  if (e.target.closest('#mobileMenuBtn')) {
    const open = document.body.classList.toggle('menu-open');
    $('mobileMenuBtn')?.setAttribute('aria-expanded', String(open));
    return;
  }
  if (e.target.id === 'sidebarBackdrop') {
    document.body.classList.remove('menu-open');
    return;
  }

  if (e.target.id === 'loadSampleBtn' || e.target.id === 'loadSampleBtnSide') {
    const now = Date.now();
    state.audits.push(
      { id: `${now}_1`, plantId: state.selectedPlantId || '', name: 'Illustrative electricity entry', source: 'electricity', label: 'Grid electricity', scope: 'scope_2', category: 'Purchased Electricity', unit: 'kWh', quantity: 500, factor: 0.716, kg: 358, period: new Date().toISOString().slice(0, 7), status: 'estimated_not_verified', date: new Date().toISOString() },
      { id: `${now}_2`, plantId: state.selectedPlantId || '', name: 'Illustrative diesel entry', source: 'diesel', label: 'Diesel fuel (stationary / fleet)', scope: 'scope_1', category: 'Fuel Combustion', unit: 'litres', quantity: 20, factor: 2.68, kg: 53.6, period: new Date().toISOString().slice(0, 7), status: 'estimated_not_verified', date: new Date().toISOString() }
    );
    saveLocalAudits();
    renderCurrentRoute();
    notify('Illustrative sample data loaded.');
    return;
  }

  const scopeBtn = e.target.closest('[data-scope-filter]');
  if (scopeBtn) {
    state.filterScope = scopeBtn.dataset.scopeFilter;
    renderCurrentRoute();
    return;
  }

  const intlBtn = e.target.closest('[data-intl-filter]');
  if (intlBtn) {
    state.intlFilter = intlBtn.dataset.intlFilter;
    renderCurrentRoute();
    return;
  }

  const removeAuditBtn = e.target.closest('[data-remove-audit]');
  if (removeAuditBtn) {
    const id = removeAuditBtn.dataset.removeAudit;
    state.audits = state.audits.filter(a => String(a.id) !== String(id));
    saveLocalAudits();
    if (state.user && /^[0-9a-f-]{36}$/i.test(id)) {
      api(`/api/audits/${id}`, { method: 'DELETE' }).catch(() => {});
    }
    renderCurrentRoute();
    notify('Emission record removed.');
    return;
  }

  const selPlant = e.target.closest('[data-select-plant]');
  if (selPlant) {
    state.selectedPlantId = selPlant.dataset.selectPlant;
    saveSelectedPlant();
    navigate('dashboard');
    return;
  }
  if (e.target.id === 'viewUnassignedBtn') {
    state.selectedPlantId = '__unassigned__';
    saveSelectedPlant();
    renderCurrentRoute();
    return;
  }
  if (e.target.id === 'assignAllUnassignedBtn') {
    const targetId = $('assignTargetPlant')?.value;
    if (!targetId) return;
    let updated = 0;
    for (const a of unassignedAudits()) {
      if (state.user && /^[0-9a-f-]{36}$/i.test(String(a.id)) && /^[0-9a-f-]{36}$/i.test(targetId)) {
        try {
          await api(`/api/audits/${a.id}`, { method: 'PATCH', json: { plant_id: targetId } });
        } catch { continue; }
      }
      a.plantId = targetId;
      updated += 1;
    }
    saveLocalAudits();
    state.selectedPlantId = targetId;
    saveSelectedPlant();
    renderCurrentRoute();
    notify(`Assigned ${updated} record(s) to selected plant.`);
    return;
  }
  const assessPlant = e.target.closest('[data-assess-plant]');
  if (assessPlant) {
    await runPlantScreening(assessPlant.dataset.assessPlant);
    navigate('india-compliance');
    return;
  }
  const delPlant = e.target.closest('[data-delete-plant]');
  if (delPlant) {
    const id = delPlant.dataset.deletePlant;
    state.plants = state.plants.filter(p => p.id !== id);
    if (state.selectedPlantId === id) {
      state.selectedPlantId = state.plants[0]?.id || '';
      saveSelectedPlant();
    }
    saveLocalPlants();
    if (state.user && /^[0-9a-f-]{36}$/i.test(id)) {
      api(`/api/plants/${id}`, { method: 'DELETE' }).catch(() => {});
    }
    renderCurrentRoute();
    notify('Plant deleted.');
    return;
  }

  if (e.target.id === 'runIndiaAssessBtn' || e.target.id === 'runIntlAssessBtn') {
    await runPlantScreening();
    return;
  }

  if (e.target.id === 'convertUnitBtn') {
    try {
      const res = await api('/api/carbon/convert', {
        method: 'POST',
        json: { value: $('convVal')?.value, fromUnit: $('convFrom')?.value, toUnit: $('convTo')?.value }
      });
      if ($('convertResult')) $('convertResult').textContent = `${fmtNum(res.value, 6)} ${$('convTo').value}`;
    } catch (err) {
      if ($('convertResult')) $('convertResult').textContent = err.message;
    }
    return;
  }

  if (e.target.id === 'calcResetBtn') {
    $('calcForm')?.reset();
    syncCalcFactorUI();
    return;
  }

  if (e.target.id === 'generateQrBtn') {
    const pid = state.passportRecord?.id || activePlant()?.id || `draft-${Date.now()}`;
    try {
      const res = await api('/api/passports/qr', { method: 'POST', json: { passportId: pid } });
      state.passportQr = res.qrDataUrl;
      renderCurrentRoute();
      notify('QR code generated.');
    } catch (err) { notify(err.message, true); }
    return;
  }

  if (e.target.id === 'saveCloudPassportBtn') {
    try {
      const cloudIds = activePlantAudits().map(a => String(a.id)).filter(id => /^[0-9a-f-]{36}$/i.test(id));
      if (!cloudIds.length) {
        notify('Sync audits to cloud first before saving a cloud Green Passport.', true);
        return;
      }
      const res = await api('/api/passports', {
        method: 'POST',
        json: {
          audit_ids: cloudIds,
          organization: activePlant()?.name || state.user?.companyName || 'Organization',
          period: activePlant()?.reportingYear || '',
          plant_id: activePlant()?.id && /^[0-9a-f-]{36}$/i.test(activePlant().id) ? activePlant().id : null
        }
      });
      state.passportRecord = res.passport;
      state.passportQr = res.qrDataUrl;
      renderCurrentRoute();
      notify('Cloud Green Passport record saved.');
    } catch (err) { notify(err.message, true); }
    return;
  }

  if (e.target.id === 'printPassportBtn' || e.target.id === 'exportPrintBtn') {
    if (e.target.id === 'exportPrintBtn') navigate('passport');
    setTimeout(() => window.print(), 120);
    return;
  }

  if (e.target.id === 'exportCsvBtn') {
    const records = activePlantAudits();
    if (!records.length) return notify('No records to export.', true);
    const rows = [
      ['Name', 'Scope', 'Source', 'Quantity', 'Unit', 'Factor kg CO2e/unit', 'Estimated kg CO2e', 'Period', 'Verification Status', 'Recorded Date'],
      ...records.map(r => [r.name, scopeLabel(r.scope), r.label, r.quantity, r.unit, r.factor, r.kg, r.period, r.status, r.date])
    ];
    downloadBlob('chainlegender-emissions.csv', '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
    recordExport('CSV');
    renderCurrentRoute();
    notify('CSV report downloaded.');
    return;
  }

  if (e.target.id === 'exportExcelBtn') {
    const records = activePlantAudits();
    if (!records.length) return notify('No records to export.', true);
    const html = `<html><head><meta charset="utf-8"></head><body><table><thead><tr><th>Name</th><th>Scope</th><th>Source</th><th>Quantity</th><th>Unit</th><th>Factor</th><th>kg CO2e</th><th>Period</th><th>Status</th></tr></thead><tbody>${records.map(r => `<tr><td>${esc(csvSafeVal(r.name))}</td><td>${esc(scopeLabel(r.scope))}</td><td>${esc(csvSafeVal(r.label))}</td><td>${Number(r.quantity) || 0}</td><td>${esc(csvSafeVal(r.unit))}</td><td>${Number(r.factor) || 0}</td><td>${Number(r.kg) || 0}</td><td>${esc(csvSafeVal(r.period))}</td><td>${esc(csvSafeVal(r.status))}</td></tr>`).join('')}</tbody></table><p>Platform estimates only — not third-party verified unless independent assurance exists.</p></body></html>`;
    downloadBlob('chainlegender-emissions.xls', html, 'application/vnd.ms-excel;charset=utf-8');
    recordExport('Excel (.xls)');
    renderCurrentRoute();
    notify('Excel-compatible report downloaded.');
    return;
  }

  if (e.target.id === 'exportTxtBtn') {
    const records = activePlantAudits();
    const t = computeTotals(records, activePlant());
    const text = [
      'CHAINLEGENDER AI — CARBON EMISSIONS SUMMARY',
      `Generated: ${new Date().toLocaleString('en-IN')}`,
      `Plant: ${activePlant()?.name || 'All local records'}`,
      `Total: ${fmtNum(t.total)} kg CO2e (${fmtNum(t.total / 1000, 4)} tCO2e)`,
      `Scope 1: ${fmtNum(t.scope1)} | Scope 2: ${fmtNum(t.scope2)} | Scope 3: ${fmtNum(t.scope3)} kg CO2e`,
      `Completeness: ${t.completeness}%`,
      '',
      ...records.map((r, i) => `${i + 1}. ${r.name} | ${scopeLabel(r.scope)} | ${r.label} | ${r.quantity} ${r.unit} x ${r.factor} = ${fmtNum(r.kg)} kg CO2e | Period: ${r.period} | Status: ${r.status}`),
      '',
      'DISCLAIMER: Estimates depend on supplied activity data and reference emission factors. Not third-party verified or a statutory certificate.'
    ].join('\n');
    downloadBlob('chainlegender-summary.txt', text, 'text/plain;charset=utf-8');
    recordExport('Text');
    renderCurrentRoute();
    notify('Text summary downloaded.');
    return;
  }

  if (e.target.id === 'clearChatBtn') {
    state.chatHistory = [];
    renderCurrentRoute();
    return;
  }

  if (e.target.id === 'logoutBtn') {
    if (state.accessToken) {
      await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    }
    state.accessToken = null;
    state.user = null;
    state.subscription = { plan_id: 'free', status: 'free' };
    state.adminOverview = null;
    state.adminUsers = [];
    state.adminPlants = [];
    state.adminLogs = [];
    notify('Signed out.');
    navigate('home');
    return;
  }

  if (e.target.id === 'syncLocalBtn') {
    if (!state.user) return notify('Sign in first.', true);
    let synced = 0;
    for (const a of state.audits) {
      if (/^[0-9a-f-]{36}$/i.test(String(a.id))) continue;
      try {
        const res = await api('/api/audits', {
          method: 'POST',
          json: {
            name: a.name,
            source: a.source,
            quantity: a.quantity,
            unit: a.unit,
            factor: a.factor,
            period: a.period,
            scope: a.scope,
            category: a.category,
            status: a.status,
            plant_id: (a.plantId && /^[0-9a-f-]{36}$/i.test(a.plantId)) ? a.plantId : null
          }
        });
        a.id = res.audit.id;
        a.kg = Number(res.audit.kg_co2e);
        synced += 1;
      } catch { /* continue */ }
    }
    saveLocalAudits();
    notify(`Synced ${synced} record(s) to cloud database.`);
    return;
  }

  if (e.target.id === 'refreshAdminBtn') {
    try {
      const [ovRes, usersRes, plantsRes, logsRes] = await Promise.allSettled([
        api('/api/admin/overview'),
        api('/api/admin/users'),
        api('/api/admin/plants'),
        api('/api/admin/audit-logs')
      ]);
      if (ovRes.status === 'fulfilled') state.adminOverview = ovRes.value;
      if (usersRes.status === 'fulfilled') state.adminUsers = usersRes.value.users || [];
      if (plantsRes.status === 'fulfilled') state.adminPlants = plantsRes.value.plants || [];
      if (logsRes.status === 'fulfilled') state.adminLogs = logsRes.value.logs || [];
      if (ovRes.status === 'rejected') throw ovRes.reason;
      renderCurrentRoute();
      notify('Admin dashboard refreshed.');
    } catch (err) { notify(err.message, true); }
    return;
  }

  if (e.target.id === 'forgotPwdBtn') {
    const email = $('loginEmail')?.value?.trim();
    if (!email) return notify('Enter your email address first.', true);
    try {
      const res = await api('/api/auth/reset-password', { method: 'POST', json: { email } });
      notify(res.message);
    } catch (err) { notify(err.message, true); }
    return;
  }

  const planBtn = e.target.closest('[data-select-plan]');
  if (planBtn) {
    const planId = planBtn.dataset.selectPlan;
    if (planId === 'free') return navigate('dashboard');
    if (planId === 'enterprise') return navigate('help');
    if (!state.features.payment) {
      return notify('Razorpay payment gateway is not configured on this server.', true);
    }
    if (!state.user) {
      notify('Sign in first to start plan checkout.', true);
      return navigate('login');
    }
    try {
      const order = await api('/api/payments/order', { method: 'POST', json: { plan: planId } });
      await loadRazorpaySdk();
      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: 'ChainLegender AI',
        description: `${planId.toUpperCase()} Plan Subscription`,
        order_id: order.orderId,
        prefill: { name: state.user.fullName || '', email: state.user.email || '' },
        handler: async response => {
          try {
            const verify = await api('/api/payments/verify', { method: 'POST', json: response });
            notify(verify.message || 'Payment signature verified.');
            const subRes = await api('/api/subscriptions/me').catch(() => null);
            if (subRes?.subscription) state.subscription = subRes.subscription;
            renderCurrentRoute();
          } catch (vErr) {
            notify(vErr.message, true);
          }
        }
      });
      rzp.on('payment.failed', () => notify('Payment was not completed.', true));
      rzp.open();
    } catch (err) { notify(err.message, true); }
  }
});

let razorpaySdkPromise = null;
function loadRazorpaySdk() {
  if (window.Razorpay) return Promise.resolve();
  if (razorpaySdkPromise) return razorpaySdkPromise;
  razorpaySdkPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      razorpaySdkPromise = null;
      reject(new Error('Could not load Razorpay Checkout script.'));
    };
    document.head.appendChild(s);
  });
  return razorpaySdkPromise;
}

document.addEventListener('change', e => {
  if (e.target.id === 'globalPlantSelect') {
    state.selectedPlantId = e.target.value;
    saveSelectedPlant();
    renderCurrentRoute();
  } else if (e.target.id === 'calcSource') {
    syncCalcFactorUI();
  } else if (e.target.id === 'ocrFileInput' && e.target.files?.[0]) {
    handleOcrUpload(e.target.files[0]);
  }
});

document.addEventListener('input', e => {
  if (e.target.id === 'indiaSearchInput') {
    state.indiaSearch = e.target.value;
    renderCurrentRoute();
    const el = $('indiaSearchInput');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  }
});

document.addEventListener('submit', async e => {
  e.preventDefault();

  if (e.target.id === 'plantForm') {
    const payload = {
      name: $('plName').value.trim(),
      companyName: $('plCompany').value.trim(),
      industry: $('plIndustry').value,
      country: $('plCountry').value.trim() || 'India',
      state: $('plState').value.trim(),
      city: $('plCity').value.trim(),
      businessRegistration: $('plReg').value.trim(),
      productionCapacity: $('plCapacity').value.trim(),
      annualProduction: Number($('plProd').value) || 0,
      employees: Math.floor(Number($('plEmployees').value) || 0),
      electricityKwh: Number($('plElec').value) || 0,
      fuelConsumption: $('plFuel').value.trim(),
      waterConsumptionM3: Number($('plWater').value) || 0,
      wasteGenerationTonnes: Number($('plWaste').value) || 0,
      transportationData: $('plTransport').value.trim(),
      reportingYear: $('plYear').value.trim(),
      exportsToEu: $('plEuExport').checked,
      isListed: $('plListed').checked
    };
    if (!payload.name) return notify('Plant name is required.', true);

    if (state.user) {
      try {
        const res = await api('/api/plants', { method: 'POST', json: payload });
        state.plants.unshift(res.plant);
        state.selectedPlantId = res.plant.id;
      } catch (err) { return notify(err.message, true); }
    } else {
      const localPlant = { id: `plant_${Date.now()}`, ...payload };
      state.plants.unshift(localPlant);
      state.selectedPlantId = localPlant.id;
    }
    saveLocalPlants();
    saveSelectedPlant();
    renderCurrentRoute();
    notify('Plant registered.');
    return;
  }

  if (e.target.id === 'calcForm') {
    try {
      const res = await api('/api/carbon/calculate', {
        method: 'POST',
        json: {
          source: $('calcSource').value,
          quantity: Number($('calcQty').value),
          factor: $('calcFactor').value,
          period: $('calcPeriod').value,
          dataStatus: $('calcStatus').value
        }
      });
      const assignedPlantId = (state.selectedPlantId && state.selectedPlantId !== '__unassigned__') ? state.selectedPlantId : '';
      const record = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        plantId: assignedPlantId,
        name: $('calcName').value.trim() || activePlant()?.name || res.label,
        source: res.source,
        label: res.label,
        scope: res.scope,
        category: res.category,
        unit: res.unit,
        quantity: res.quantity,
        factor: res.factor,
        kg: res.kgCO2e,
        period: res.period,
        status: res.status,
        date: new Date().toISOString()
      };
      if (state.user) {
        try {
          const saved = await api('/api/audits', {
            method: 'POST',
            json: {
              name: record.name,
              source: record.source,
              quantity: record.quantity,
              unit: record.unit,
              factor: record.factor,
              period: record.period,
              scope: record.scope,
              category: record.category,
              status: record.status,
              factor_version: res.factorVersion,
              factor_source: res.factorSourceTitle,
              plant_id: (assignedPlantId && /^[0-9a-f-]{36}$/i.test(assignedPlantId)) ? assignedPlantId : null
            }
          });
          record.id = saved.audit.id;
          record.kg = Number(saved.audit.kg_co2e);
        } catch { /* retain locally if cloud write fails */ }
      }
      state.audits.push(record);
      saveLocalAudits();
      renderCurrentRoute();
      notify(`Saved ${fmtNum(record.kg)} kg CO₂e (${scopeLabel(record.scope)}).`);
    } catch (err) {
      notify(err.message, true);
    }
    return;
  }

  if (e.target.id === 'ocrConfirmForm') {
    if (!$('ocrAck').checked) return notify('Confirm manual review before saving.', true);
    try {
      const res = await api('/api/carbon/calculate', {
        method: 'POST',
        json: {
          source: $('ocrSource').value,
          quantity: Number($('ocrQty').value),
          factor: Number($('ocrFactor').value),
          period: $('ocrPeriod').value,
          dataStatus: 'verified_by_user'
        }
      });
      const assignedPlantId = (state.selectedPlantId && state.selectedPlantId !== '__unassigned__') ? state.selectedPlantId : '';
      const record = {
        id: `${Date.now()}_ocr`,
        plantId: assignedPlantId,
        name: `OCR Confirmed: ${state.lastOcr?.fileName || res.label}`.slice(0, 100),
        source: res.source,
        label: res.label,
        scope: res.scope,
        category: res.category,
        unit: res.unit,
        quantity: res.quantity,
        factor: res.factor,
        kg: res.kgCO2e,
        period: res.period,
        status: 'user_confirmed_not_third_party_verified',
        date: new Date().toISOString()
      };
      if (state.user) {
        try {
          const saved = await api('/api/audits', {
            method: 'POST',
            json: {
              name: record.name,
              source: record.source,
              quantity: record.quantity,
              unit: record.unit,
              factor: record.factor,
              period: record.period,
              scope: record.scope,
              category: record.category,
              status: record.status,
              factor_version: res.factorVersion,
              factor_source: res.factorSourceTitle,
              plant_id: (assignedPlantId && /^[0-9a-f-]{36}$/i.test(assignedPlantId)) ? assignedPlantId : null
            }
          });
          record.id = saved.audit.id;
          record.kg = Number(saved.audit.kg_co2e);
        } catch { /* retain locally if cloud write fails */ }
      }
      state.audits.push(record);
      saveLocalAudits();
      state.lastOcr = null;
      notify(`Confirmed & saved ${fmtNum(record.kg)} kg CO₂e.`);
      navigate('calculator');
    } catch (err) { notify(err.message, true); }
    return;
  }

  if (e.target.id === 'aiForm') {
    const q = $('aiQuestion')?.value?.trim() || 'Analyze my emissions data and missing fields.';
    state.chatHistory.push({ role: 'user', text: q });
    renderCurrentRoute();
    const formatDet = det => {
      if (!det) return '';
      const lines = [
        `Total: ${fmtNum(det.totalKgCO2e)} kg CO₂e (${fmtNum(det.totalTCO2e, 3)} tCO₂e) · Completeness: ${det.dataCompletenessPercent}%`,
        `Scope 1: ${fmtNum(det.scope1KgCO2e)} kg · Scope 2: ${fmtNum(det.scope2KgCO2e)} kg · Scope 3: ${fmtNum(det.scope3KgCO2e)} kg`
      ];
      if (det.missingDataWarnings?.length) lines.push(`Missing data: ${det.missingDataWarnings.join(' ')}`);
      return lines.join('\n');
    };
    const buildAssistantEntry = payload => {
      const detText = formatDet(payload?.deterministicSummary);
      const isLiveGemini = payload?.source === 'gemini_api'
        && typeof payload?.aiRecommendation === 'string'
        && payload.aiRecommendation.trim().length > 0;
      if (isLiveGemini) {
        const confirmedModel = typeof payload.model === 'string' && payload.model.trim() ? payload.model.trim() : null;
        return {
          role: 'assistant',
          source: 'gemini_api',
          model: confirmedModel,
          meta: 'Live AI Response — Google Gemini',
          deterministic: detText,
          aiText: payload.aiRecommendation.trim(),
          disclaimer: 'AI-generated guidance from Google Gemini based strictly on the supplied data. Independently verify calculations, emission factors, and statutory obligations before acting. This is NOT legal advice or a compliance certificate.'
        };
      }
      const obs = Array.isArray(payload?.ruleBasedObservations) && payload.ruleBasedObservations.length
        ? payload.ruleBasedObservations.join('\n\n')
        : '';
      const detail = payload?.error || payload?.providerMessage || '';
      const bodyParts = [detail, obs].filter(Boolean);
      return {
        role: 'assistant',
        source: 'deterministic_only',
        model: null,
        meta: 'AI provider unavailable — deterministic analysis only',
        deterministic: detText,
        aiText: null,
        text: bodyParts.join('\n\n') || 'Unable to reach the Google Gemini API. No AI-generated output was produced.',
        disclaimer: 'Deterministic analysis only — no AI-generated output was produced. The summary and observations above are calculated strictly from your entered data and are NOT legal or regulatory advice.'
      };
    };
    try {
      const res = await api('/api/advisor', {
        method: 'POST',
        json: {
          question: q,
          audits: activePlantAudits(),
          plant: activePlant(),
          complianceScreening: state.lastCompliance
        }
      });
      state.chatHistory.push(buildAssistantEntry(res));
    } catch (err) {
      const payload = err?.data && typeof err.data === 'object'
        ? { ...err.data, error: err.data.error || err.message, source: 'deterministic_only', model: null, aiRecommendation: null }
        : { source: 'deterministic_only', model: null, aiRecommendation: null, error: err.message };
      state.chatHistory.push(buildAssistantEntry(payload));
    }
    renderCurrentRoute();
    return;
  }

  if (e.target.id === 'loginForm') {
    try {
      const res = await api('/api/auth/login', {
        method: 'POST',
        json: { email: $('loginEmail').value.trim(), password: $('loginPassword').value }
      });
      state.accessToken = res.accessToken;
      state.user = res.user;
      notify('Signed in successfully.');
      const [plantsRes, auditsRes, subRes] = await Promise.allSettled([
        api('/api/plants'),
        api('/api/audits'),
        api('/api/subscriptions/me')
      ]);
      if (plantsRes.status === 'fulfilled' && plantsRes.value.plants?.length) {
        state.plants = plantsRes.value.plants;
        state.selectedPlantId = state.plants[0].id;
        saveSelectedPlant();
      }
      if (auditsRes.status === 'fulfilled' && Array.isArray(auditsRes.value.audits)) {
        state.audits = auditsRes.value.audits.map(a => ({
          id: a.id, plantId: a.plant_id || '', name: a.name, source: a.source, label: a.source,
          scope: a.scope || inferScope(a.source), category: a.category || a.source,
          unit: a.unit, quantity: Number(a.quantity), factor: Number(a.factor),
          kg: Number(a.kg_co2e), period: a.period || 'Not specified', status: a.status || 'estimated_not_verified',
          date: a.created_at
        }));
      }
      if (subRes.status === 'fulfilled') state.subscription = subRes.value.subscription;
      navigate('dashboard');
    } catch (err) { notify(err.message, true); }
    return;
  }

  if (e.target.id === 'signupForm') {
    try {
      const res = await api('/api/auth/signup', {
        method: 'POST',
        json: {
          fullName: $('suName').value.trim(),
          companyName: $('suCompany').value.trim(),
          email: $('suEmail').value.trim(),
          password: $('suPassword').value
        }
      });
      notify(res.message);
      if (res.session?.accessToken) {
        state.accessToken = res.session.accessToken;
        state.user = { ...res.user, role: 'user' };
        navigate('dashboard');
      } else {
        navigate('login');
      }
    } catch (err) { notify(err.message, true); }
    return;
  }

  if (e.target.id === 'profileForm') {
    try {
      const res = await api('/api/auth/profile', {
        method: 'PATCH',
        json: {
          fullName: $('profName').value.trim(),
          companyName: $('profCompany').value.trim(),
          phone: $('profPhone').value.trim()
        }
      });
      state.user = { ...state.user, fullName: res.profile.full_name, companyName: res.profile.company_name, phone: res.profile.phone };
      notify('Profile updated.');
    } catch (err) { notify(err.message, true); }
    return;
  }

  if (e.target.id === 'adminFactorForm') {
    try {
      await api('/api/admin/emission-factors', {
        method: 'POST',
        json: {
          key: $('afKey').value.trim(),
          label: $('afLabel').value.trim(),
          scope: $('afScope').value,
          unit: $('afUnit').value.trim(),
          factor: Number($('afFactor').value),
          version: $('afVersion').value.trim(),
          geography: $('afGeo').value.trim(),
          validityYear: $('afYear').value.trim(),
          sourceTitle: $('afSourceTitle').value.trim(),
          sourceUrl: $('afSourceUrl').value.trim(),
          methodology: $('afMethodology')?.value?.trim() || ''
        }
      });
      const efRes = await api('/api/emission-factors');
      state.emissionFactors = efRes.factors || state.emissionFactors;
      notify('Emission factor version published.');
    } catch (err) { notify(err.message, true); }
  }
});

// --- BOOTSTRAP ---
async function init() {
  loadLocalState();
  const initialHash = location.hash.replace(/^#/, '');
  state.route = initialHash || 'home';

  try {
    const [cfg, ef, inComp, intlComp] = await Promise.all([
      api('/api/config/public'),
      api('/api/emission-factors'),
      api('/api/compliance/india'),
      api('/api/compliance/international')
    ]);
    state.features = cfg.features || state.features;
    state.plans = cfg.plans || [];
    state.emissionFactors = ef.factors || [];
    state.unitConversions = ef.unitConversions || [];
    state.indiaRules = inComp.rules || [];
    state.intlFrameworks = intlComp.frameworks || [];
  } catch (err) {
    console.warn('Could not load initial server metadata', err);
    notify('Could not reach backend API. Verify server is running.', true);
  }

  navigate(state.route, false);
}

init();
