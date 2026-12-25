// Clean, grounded editorial pages for ChainLegender AI.
// Zero fabricated metrics, zero fake testimonials, zero dead controls.

export function renderPublicPages(route, ctx) {
  const { esc, state, navigate, footerHtml } = ctx;

  if (route === 'home') {
    return `
      <section class="landing-hero">
        <div class="landing-hero-copy">
          <div class="kicker">Multi-Plant Carbon Intelligence</div>
          <h1>Measure facility emissions with source-backed clarity.</h1>
          <p class="lead">ChainLegender AI helps manufacturing plants, SMEs, and sustainability teams calculate Scope 1, 2, and 3 emissions, review utility bills via OCR, screen Indian and international frameworks separately, and generate traceable Green Passport records.</p>
          <div class="btn-row">
            <button type="button" class="btn btn-primary" data-route="dashboard">Open Plant Dashboard</button>
            <button type="button" class="btn" data-route="plants">Register a Plant</button>
          </div>
          <div class="meta-line">
            <span>Scope 1, 2 &amp; 3 Engine</span>
            <span aria-hidden="true">·</span>
            <span>India &amp; Global Frameworks Separated</span>
            <span aria-hidden="true">·</span>
            <span>Human-Reviewed OCR</span>
          </div>
        </div>
        <div class="media-frame">
          <img src="/assets/images/hero_industrial_plant.jpg" alt="Modern low-carbon industrial manufacturing facility with rooftop solar panels at dusk" referrerpolicy="no-referrer">
          <div class="media-caption">Facility-level energy, fuel, waste, and compliance tracking built for industrial operators.</div>
        </div>
      </section>

      <div class="stat-strip">
        <div class="stat-cell">
          <div class="stat-cell-num tabular">${esc(state.emissionFactors.length || 10)}</div>
          <div class="stat-cell-label">Documented emission factor categories</div>
        </div>
        <div class="stat-cell">
          <div class="stat-cell-num tabular">${esc(state.indiaRules.length || 8)}</div>
          <div class="stat-cell-label">Indian regulatory references</div>
        </div>
        <div class="stat-cell">
          <div class="stat-cell-num tabular">${esc(state.intlFrameworks.length || 9)}</div>
          <div class="stat-cell-label">International standards &amp; frameworks</div>
        </div>
        <div class="stat-cell">
          <div class="stat-cell-num tabular">3 Scopes</div>
          <div class="stat-cell-label">Direct, electricity &amp; value-chain logs</div>
        </div>
      </div>

      <section class="section-block">
        <div class="section-head">
          <div>
            <h2>Built around real operational workflows</h2>
            <p>Every calculation exposes its factor source, every OCR extraction demands human confirmation, and every compliance reference links directly to its issuing authority.</p>
          </div>
          <button type="button" class="btn" data-route="features">View all capabilities</button>
        </div>
        <div class="editorial-grid">
          <article class="editorial-cell">
            <div class="editorial-index">01</div>
            <h3>Multi-Plant Accounting</h3>
            <p>Track electricity, diesel, petrol, natural gas, LPG, coal, process emissions, freight, waste, and water separately for every registered plant.</p>
          </article>
          <article class="editorial-cell">
            <div class="editorial-index">02</div>
            <h3>Utility Bill OCR</h3>
            <p>Upload text-layer PDFs, PNG, JPG, WEBP, CSV, or TXT records. Extracted values remain flagged as unverified until confirmed by an operator.</p>
          </article>
          <article class="editorial-cell">
            <div class="editorial-index">03</div>
            <h3>Separate Compliance Tracks</h3>
            <p>Evaluate Indian statutes (CCTS, BEE/PAT, CPCB/SPCB, EPA Form V, BRSR) independently from international voluntary standards (GHG Protocol, ISO 14064, IFRS S2, EU CBAM).</p>
          </article>
        </div>
      </section>

      <section class="section-block">
        <div class="grid-2" style="align-items:stretch">
          <div class="media-frame" style="min-height:280px">
            <img src="/assets/images/solutions_energy_monitoring.jpg" alt="Industrial electrical switchgear and clean energy metering cabinets" referrerpolicy="no-referrer">
          </div>
          <div class="surface" style="display:flex;flex-direction:column;justify-content:center;gap:16px">
            <div class="kicker">Green Passport Records</div>
            <h2 style="font-size:26px">Traceable sustainability summaries with transparent disclaimers</h2>
            <p style="color:var(--text-secondary)">Generate plant-specific printable PDF passports carrying unique record IDs, Scope 1/2/3 breakdowns, data completeness indicators, and QR verification links. Platform records are clearly distinguished from government certificates or third-party audits.</p>
            <div class="btn-row">
              <button type="button" class="btn btn-primary" data-route="passport">Preview Green Passport</button>
              <button type="button" class="btn" data-route="calculator">Run a Calculation</button>
            </div>
          </div>
        </div>
      </section>

      <section class="section-block">
        <div class="surface" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:20px">
          <div>
            <h2 style="font-size:22px">Ready to onboard your first facility?</h2>
            <p style="color:var(--text-secondary);margin-top:6px">Use local browser storage immediately or connect Supabase for multi-user cloud persistence and role-based access.</p>
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn-primary" data-route="plants">Register Plant</button>
            <button type="button" class="btn" data-route="signup">Create Account</button>
          </div>
        </div>
      </section>
      ${footerHtml()}
    `;
  }

  if (route === 'about') {
    return `
      <div class="page-header">
        <div>
          <div class="breadcrumb">ChainLegender AI / About</div>
          <h1>About ChainLegender AI</h1>
          <p>Practical carbon accounting, document review, and regulatory clarity designed for industrial facilities, SMEs, MSMEs, and sustainability teams.</p>
        </div>
      </div>
      <div class="grid-2" style="margin-bottom:20px">
        <div class="surface stack">
          <h2 class="surface-title">Our mission</h2>
          <p style="color:var(--text-secondary)">Organizations across India and global supply chains face growing requests for facility-level greenhouse gas inventories and energy documentation. Most smaller operators still manage utility bills across scattered spreadsheets with unclear emission factors and ambiguous legal requirements.</p>
          <p style="color:var(--text-secondary)">ChainLegender AI brings structured data capture, traceable calculation assumptions, separate statutory versus voluntary compliance screening, and exportable reporting into one disciplined workspace.</p>
        </div>
        <div class="surface stack">
          <h2 class="surface-title">Honest engineering principles</h2>
          <ul style="margin:0;padding-left:18px;color:var(--text-secondary);display:flex;flex-direction:column;gap:8px">
            <li>Never fabricate government regulatory thresholds or deadlines.</li>
            <li>Never issue misleading "official certificates" without third-party verification.</li>
            <li>Flag OCR outputs and estimates for mandatory human review.</li>
            <li>Keep API keys, database admin tokens, and payment verification strictly server-side.</li>
          </ul>
        </div>
      </div>
      <div class="media-frame" style="height:280px">
        <img src="/assets/images/industries_clean_ops.jpg" alt="Clean modern automated manufacturing floor" referrerpolicy="no-referrer">
        <div class="media-caption">Supporting manufacturers, factories, commercial facilities, and advisory teams.</div>
      </div>
      ${footerHtml()}
    `;
  }

  if (route === 'features') {
    const items = [
      ['01', 'Multi-Plant Registry', 'Store separate operational profiles, production capacity, employee counts, utility logs, and reporting years per plant under one company.', 'plants'],
      ['02', 'Scope 1, 2 & 3 Carbon Engine', 'Calculate emissions using traceable, versioned reference factors with unit conversions, intensity metrics, and missing-data alerts.', 'calculator'],
      ['03', 'Document OCR & Human Review', 'Extract text from PDFs, JPG, PNG, WEBP, CSV, and TXT files. Confirm every extracted quantity before writing to carbon records.', 'scanner'],
      ['04', 'India Compliance Screening', 'Dedicated registry covering CCTS, BEE/PAT, Environment Protection Act, CPCB/SPCB, Hazardous Waste, EPR, and SEBI BRSR references.', 'india-compliance'],
      ['05', 'International Frameworks', 'Separate tracker for GHG Protocol, ISO 14064, ISO 14067, ISO 14001, IFRS S1/S2, EU CSRD/ESRS, EU CBAM, CDP, and SBTi.', 'international-compliance'],
      ['06', 'Green AI Assistant', 'Server-side Google Gemini Developer API assistant grounded in authorized plant, Scope 1/2/3, missing-data, and compliance screening context, with clear notice when unconfigured.', 'assistant'],
      ['07', 'Green Passport & QR Lookup', 'Printable facility sustainability summary with unique ID, Scope breakdown, completeness meter, and server-backed QR verification route.', 'passport'],
      ['08', 'Reports & Analytics', 'Export audit logs as CSV, Excel-compatible spreadsheet, plain-text summary, or print-ready PDF with documented assumptions.', 'reports'],
      ['09', 'Admin & Role Controls', 'Backend-enforced RBAC roles, versioned emission factor updates, platform integration health checks, and audit logs.', 'admin']
    ];
    return `
      <div class="page-header">
        <div>
          <div class="breadcrumb">ChainLegender AI / Features</div>
          <h1>Platform capabilities</h1>
          <p>Every module connects to real backend endpoints or validated local calculation engines.</p>
        </div>
      </div>
      <div class="editorial-grid">
        ${items.map(([idx, title, desc, target]) => `
          <article class="editorial-cell">
            <div class="editorial-index">${idx}</div>
            <h3>${esc(title)}</h3>
            <p style="flex:1">${esc(desc)}</p>
            <button type="button" class="btn btn-sm" style="align-self:flex-start;margin-top:6px" data-route="${target}">Open module</button>
          </article>
        `).join('')}
      </div>
      ${footerHtml()}
    `;
  }

  if (route === 'solutions') {
    return `
      <div class="page-header">
        <div>
          <div class="breadcrumb">ChainLegender AI / Solutions</div>
          <h1>Solutions by operational need</h1>
          <p>Focused workflows for plant teams, export suppliers, and environmental compliance consultants.</p>
        </div>
      </div>
      <div class="grid-2">
        <div class="surface stack">
          <h2 class="surface-title">MSME &amp; SME Baseline Readiness</h2>
          <p style="color:var(--text-secondary)">Replace manual bill folders with a single log for grid electricity, DG-set diesel, LPG, and PNG. Produce buyer-ready CSV inventories and draft Green Passports without spreadsheet errors.</p>
          <button type="button" class="btn btn-sm" style="align-self:flex-start" data-route="calculator">Open Carbon Calculator</button>
        </div>
        <div class="surface stack">
          <h2 class="surface-title">Multi-Plant Enterprise Oversight</h2>
          <p style="color:var(--text-secondary)">Isolate emissions records, intensity per unit produced, and compliance screenings per plant while comparing totals across sites inside one company dashboard.</p>
          <button type="button" class="btn btn-sm" style="align-self:flex-start" data-route="intelligence">Open Carbon Intelligence</button>
        </div>
        <div class="surface stack">
          <h2 class="surface-title">EU Export &amp; CBAM Preparation</h2>
          <p style="color:var(--text-secondary)">Flag plants exporting steel, cement, aluminium, fertilizers, or hydrogen to the European Union and track missing embedded-emission documentation early.</p>
          <button type="button" class="btn btn-sm" style="align-self:flex-start" data-route="international-compliance">Explore International Frameworks</button>
        </div>
        <div class="surface stack">
          <h2 class="surface-title">Sustainability Consultants &amp; Auditors</h2>
          <p style="color:var(--text-secondary)">Audit activity logs with explicit source citations, factor versions, and user-confirmed vs. estimated flags before formal assurance review.</p>
          <button type="button" class="btn btn-sm" style="align-self:flex-start" data-route="reports">Go to Reports &amp; Exports</button>
        </div>
      </div>
      ${footerHtml()}
    `;
  }

  if (route === 'industries') {
    const sectors = [
      ['Iron & Steel', 'Direct process emissions, coal/coke combustion, high captive/grid electricity, CCTS & EU CBAM exposure.'],
      ['Cement & Construction Materials', 'Calcination process CO₂, kiln fuel tracking, specific energy consumption, CBAM Annex I screening.'],
      ['Aluminium & Metals', 'Smelting/furnace fuel and high Scope 2 grid electricity intensity with export compliance prep.'],
      ['Chemicals & Petrochemicals', 'Stationary fuel combustion, process streams, hazardous waste Form 3/4/10 recordkeeping.'],
      ['Textiles & Apparel', 'Thermal boilers, steam, effluent water usage, electricity bills, global buyer CDP requests.'],
      ['Automotive & Engineering', 'Machining power demand, fleet diesel/petrol logs, product-level ISO 14067 readiness.'],
      ['Pharmaceuticals & Food Processing', 'Cold-chain electricity, steam generation, packaging EPR, water and waste logs.'],
      ['Commercial Buildings & Warehousing', 'Grid electricity intensity, backup DG-set diesel, refrigerant screening, ESG summaries.'],
      ['Electronics & Packaging', 'E-Waste & Plastic Waste EPR portal records, purchased power, supplier Scope 3 requests.']
    ];
    return `
      <div class="page-header">
        <div>
          <div class="breadcrumb">ChainLegender AI / Industries</div>
          <h1>Industries served</h1>
          <p>Pre-configured compliance and emission category structures covering major industrial and commercial sectors.</p>
        </div>
      </div>
      <div class="editorial-grid">
        ${sectors.map(([name, desc], i) => `
          <article class="editorial-cell">
            <div class="editorial-index">${String(i + 1).padStart(2, '0')}</div>
            <h3>${esc(name)}</h3>
            <p>${esc(desc)}</p>
          </article>
        `).join('')}
      </div>
      ${footerHtml()}
    `;
  }

  if (route === 'help') {
    return `
      <div class="page-header">
        <div>
          <div class="breadcrumb">ChainLegender AI / Help &amp; Support</div>
          <h1>Help &amp; documentation</h1>
          <p>Setup steps, OCR guidelines, and answers about data verification and cloud configuration.</p>
        </div>
      </div>
      <div class="grid-2">
        <div class="surface stack">
          <h2 class="surface-title">Quick start workflow</h2>
          <ol style="margin:0;padding-left:18px;color:var(--text-secondary);display:flex;flex-direction:column;gap:8px">
            <li>Register one or more plants under <strong>Plant Registration</strong> with country, state, industry, and reporting year.</li>
            <li>Upload utility bills in <strong>Document OCR Scanner</strong> or enter verified consumption directly in <strong>Carbon Calculator</strong>.</li>
            <li>Review <strong>India Compliance</strong> and <strong>International Compliance</strong> screenings separately.</li>
            <li>Generate a printable <strong>Green Passport</strong> or download CSV/Excel-compatible reports.</li>
          </ol>
        </div>
        <div class="surface stack">
          <h2 class="surface-title">Server integration status</h2>
          <p class="hint">Live status fetched from <code>/api/health</code>:</p>
          <div class="table-wrap">
            <table>
              <tbody>
                <tr><td>Cloud Database (Supabase)</td><td class="num ${state.features.cloudDatabase ? 'status-ok' : 'status-warn'}">${state.features.cloudDatabase ? 'Configured' : 'Not configured'}</td></tr>
                <tr><td>Green AI Provider</td><td class="num ${state.features.aiAdvisor ? 'status-ok' : 'status-warn'}">${state.features.aiAdvisor ? 'Configured' : 'Not configured'}</td></tr>
                <tr><td>Razorpay Payments</td><td class="num ${state.features.payment ? 'status-ok' : 'status-warn'}">${state.features.payment ? 'Configured' : 'Not configured'}</td></tr>
                <tr><td>Document OCR (Tesseract / PDF)</td><td class="num status-ok">Enabled</td></tr>
                <tr><td>Email / SMS Provider</td><td class="num ${(state.features.emailProvider || state.features.smsProvider) ? 'status-ok' : 'status-warn'}">${(state.features.emailProvider || state.features.smsProvider) ? 'Partially configured' : 'Not configured'}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
      ${footerHtml()}
    `;
  }

  if (route === 'privacy') {
    return `
      <div class="page-header">
        <div>
          <div class="breadcrumb">ChainLegender AI / Legal / Privacy Policy</div>
          <h1>Privacy Policy</h1>
          <p>How plant records, uploaded utility documents, and account details are handled.</p>
        </div>
      </div>
      <div class="surface stack" style="max-width:860px">
        <p style="color:var(--text-secondary)"><strong>1. Local browser storage:</strong> When Supabase cloud sync is not configured or you are not signed in, plant profiles and emission records remain in your browser's <code>localStorage</code> on this device only.</p>
        <p style="color:var(--text-secondary)"><strong>2. Uploaded documents:</strong> Files submitted to <code>/api/scan</code> are processed in server memory (10 MB maximum) for text extraction and are not permanently written to disk by the default backend.</p>
        <p style="color:var(--text-secondary)"><strong>3. Cloud storage &amp; auth:</strong> When Supabase is configured and you create an account, records are stored in your configured Supabase project with user-level ownership checks enforced server-side. Service-role keys remain strictly on the server.</p>
        <p style="color:var(--text-secondary)"><strong>4. AI provider processing:</strong> When <code>AI_API_KEY</code> is configured and you submit a question to the Green AI Assistant, supplied audit summaries, missing-data checks, plant attributes, and compliance screening snapshots are sent server-side to the official Google Gemini Developer API. Do not include unnecessary confidential identifiers.</p>
        <p style="color:var(--text-secondary)"><strong>5. Payment processing:</strong> Razorpay handles payment card/UPI credentials directly; ChainLegender AI stores only order IDs, payment IDs, and server-verified status records.</p>
        <p class="hint">Draft platform policy — have qualified legal counsel adapt this text for your entity name, jurisdiction, DPDP Act 2023 / GDPR notices, and retention schedule before public launch.</p>
      </div>
      ${footerHtml()}
    `;
  }

  if (route === 'terms') {
    return `
      <div class="page-header">
        <div>
          <div class="breadcrumb">ChainLegender AI / Legal / Terms and Conditions</div>
          <h1>Terms and Conditions</h1>
          <p>Conditions governing use of ChainLegender AI software and generated sustainability records.</p>
        </div>
      </div>
      <div class="surface stack" style="max-width:860px">
        <p style="color:var(--text-secondary)"><strong>1. Informational platform:</strong> ChainLegender AI provides calculation utilities, document extraction aids, and regulatory screening references. It does not provide legal, statutory, engineering, or financial advice.</p>
        <p style="color:var(--text-secondary)"><strong>2. User responsibility for input data:</strong> You are responsible for verifying every consumption value, unit, reporting period, plant attribute, and emission factor—including any values suggested by OCR or automated bill extraction.</p>
        <p style="color:var(--text-secondary)"><strong>3. No unauthorized certificates:</strong> Green Passport outputs generated by the platform represent stored platform records only and must never be misrepresented as government-issued carbon certificates, tradable carbon credits, or accredited third-party assurance reports.</p>
        <p style="color:var(--text-secondary)"><strong>4. Subscriptions &amp; billing:</strong> Paid subscriptions activate only after server-side Razorpay signature verification and webhook reconciliation. Unconfigured payment gateways do not process charges.</p>
        <p class="hint">Template terms — review with qualified legal counsel prior to commercial launch.</p>
      </div>
      ${footerHtml()}
    `;
  }

  if (route === 'disclaimer') {
    return `
      <div class="page-header">
        <div>
          <div class="breadcrumb">ChainLegender AI / Legal / Disclaimer</div>
          <h1>Regulatory &amp; Emissions Disclaimer</h1>
          <p>Important limits on estimates, emission factors, OCR output, and compliance screening.</p>
        </div>
      </div>
      <div class="stack" style="max-width:860px">
        <div class="notice">
          <strong>Not legal or regulatory verification:</strong> Completing a plant profile, carbon calculation, or compliance screening in ChainLegender AI does NOT guarantee statutory compliance, exemption, or regulatory approval under Indian or international law.
        </div>
        <div class="notice notice-neutral">
          <strong>Emission factors:</strong> Default values preserved in this application are traceable reference baselines. Actual emissions depend on grid region, reporting year, fuel density, calorific value, and methodology. Replace defaults with current official factors before external reporting.
        </div>
        <div class="notice notice-neutral">
          <strong>Green Passport status:</strong> A ChainLegender AI Green Passport is a platform-generated sustainability record. It is NOT a government-issued carbon certificate, carbon credit, statutory clearance, or independent ISO/ACVA verification.
        </div>
        <div class="notice notice-neutral">
          <strong>OCR accuracy:</strong> Automated PDF/image text extraction can misread digits, decimal points, and units. All extracted values are flagged as unverified until confirmed manually against original invoices.
        </div>
      </div>
      ${footerHtml()}
    `;
  }

  return null;
}
