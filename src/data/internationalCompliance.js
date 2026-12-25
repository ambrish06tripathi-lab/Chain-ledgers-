// Dedicated International Compliance, Standards, Reporting & Target Frameworks
// Strictly separate from Indian statutory requirements.
// Every entry explicitly classifies its legal nature:
//   - Mandatory Regulation
//   - Voluntary Standard
//   - Certification Scheme
//   - Reporting Framework
//   - Targets and Commitments

import { UNVERIFIED_THRESHOLD_MSG } from './indiaCompliance.js';

export const INTERNATIONAL_COMPLIANCE_FRAMEWORKS = [
  {
    id: 'intl-ghg-protocol',
    name: 'GHG Protocol — Corporate Accounting & Reporting Standard (incl. Scope 2 & Scope 3)',
    classification: 'Reporting Framework',
    jurisdiction: 'Global',
    authority: 'World Resources Institute (WRI) & World Business Council for Sustainable Development (WBCSD)',
    purpose: 'Establishes global standardized frameworks to measure and manage greenhouse gas emissions from private and public sector operations, value chains, and mitigation actions.',
    applicableEntities: 'Corporations, SMEs, manufacturing plants, commercial organizations, and governments.',
    industryApplicability: ['all'],
    reportingRequirements: 'Define organizational/operational boundaries, inventory Scope 1 & Scope 2 (location-based & market-based where applicable), optional/relevant Scope 3 categories, base year recalculation policy, and uncertainty/methodology notes.',
    requiredDocumentation: [
      'Boundary & consolidation approach (equity share / operational / financial control)',
      'Source-level activity data and fuel/utility invoices',
      'Emission factor register with source, geography, and GWP basis',
      'Data quality & exclusion notes'
    ],
    thresholds: 'No statutory threshold (voluntary accounting standard).',
    officialUrl: 'https://ghgprotocol.org/corporate-standard',
    lastVerifiedDate: '2026-01-15',
    verificationStatus: 'voluntary_reference'
  },
  {
    id: 'intl-iso-14064',
    name: 'ISO 14064-1:2018 (Organizational GHG Inventories)',
    classification: 'Voluntary Standard',
    jurisdiction: 'Global',
    authority: 'International Organization for Standardization (ISO)',
    purpose: 'Specifies principles and requirements at the organization level for quantifying and reporting GHG emissions and removals, including design, development, management, reporting, and verification readiness.',
    applicableEntities: 'Organizations seeking structured, auditable corporate GHG inventories or third-party verification against ISO 14064-3.',
    industryApplicability: ['all'],
    reportingRequirements: 'Categorize direct and indirect emissions, document quantification methodologies, uncertainty assessment, base year, and internal audit/QA procedures.',
    requiredDocumentation: [
      'GHG inventory management plan',
      'Emissions & removals calculation sheets',
      'Uncertainty assessment and QA/QC logs',
      'Independent verification statement (if claiming third-party verification)'
    ],
    thresholds: 'No statutory threshold (voluntary international standard).',
    officialUrl: 'https://www.iso.org/standard/66453.html',
    lastVerifiedDate: '2026-01-15',
    verificationStatus: 'voluntary_reference'
  },
  {
    id: 'intl-iso-14067',
    name: 'ISO 14067:2018 (Carbon Footprint of Products)',
    classification: 'Voluntary Standard',
    jurisdiction: 'Global',
    authority: 'International Organization for Standardization (ISO)',
    purpose: 'Specifies principles, requirements, and guidelines for quantifying and reporting the carbon footprint of a product (CFP), consistent with life cycle assessment (ISO 14040/14044).',
    applicableEntities: 'Exporters, OEMs, and manufacturers disclosing cradle-to-gate or cradle-to-grave product emissions.',
    industryApplicability: ['manufacturing', 'iron_steel', 'aluminium', 'cement', 'chemical', 'textile', 'electronics', 'automotive'],
    reportingRequirements: 'Define functional/declared unit, system boundary, allocation rules, life-cycle inventory data, and CFP study report.',
    requiredDocumentation: [
      'Goal and scope definition document',
      'Bill of materials & process energy allocation logs',
      'Background LCA dataset citations',
      'Critical review statement (for public comparative claims)'
    ],
    thresholds: 'No statutory threshold (voluntary product-level standard).',
    officialUrl: 'https://www.iso.org/standard/71206.html',
    lastVerifiedDate: '2026-01-15',
    verificationStatus: 'voluntary_reference'
  },
  {
    id: 'intl-iso-14001',
    name: 'ISO 14001:2015 (Environmental Management Systems)',
    classification: 'Certification Scheme',
    jurisdiction: 'Global',
    authority: 'International Organization for Standardization (ISO)',
    purpose: 'Provides a framework for organizations to design, implement, monitor, and continually improve an Environmental Management System (EMS). Certification requires an accredited third-party audit.',
    applicableEntities: 'Any organization regardless of size or sector seeking systematic environmental management.',
    industryApplicability: ['all'],
    reportingRequirements: 'Environmental policy, legal & compliance register, objectives/targets, operational controls, internal audits, and management review records.',
    requiredDocumentation: [
      'Environmental policy & context scope',
      'Aspects & impacts register',
      'Compliance obligations evaluation log',
      'Internal audit & corrective action reports'
    ],
    thresholds: 'No statutory threshold (voluntary certification standard; accredited third-party audit required for certification).',
    officialUrl: 'https://www.iso.org/standard/60857.html',
    lastVerifiedDate: '2026-01-15',
    verificationStatus: 'voluntary_reference'
  },
  {
    id: 'intl-ifrs-s1-s2',
    name: 'IFRS S1 & IFRS S2 (ISSB Sustainability & Climate-related Disclosures)',
    classification: 'Reporting Framework',
    jurisdiction: 'Global (adopted into law in select jurisdictions)',
    authority: 'International Sustainability Standards Board (ISSB), IFRS Foundation',
    purpose: 'Global baseline for investor-focused sustainability (S1) and climate-related (S2) financial disclosures, including Scope 1, 2, and material Scope 3 GHG emissions, governance, strategy, and risk management.',
    applicableEntities: 'Entities in jurisdictions adopting ISSB standards or reporting voluntarily to global capital markets.',
    industryApplicability: ['all'],
    reportingRequirements: 'Governance, strategy, risk management, metrics and targets; climate resilience/scenario analysis; GHG Protocol-aligned Scope 1/2/3 reporting (unless jurisdictional authority permits alternative).',
    requiredDocumentation: [
      'Climate risk & opportunity governance memo',
      'Scope 1, 2, and material Scope 3 inventories',
      'Transition plan and climate target disclosures',
      'Financial linkage notes'
    ],
    thresholds: UNVERIFIED_THRESHOLD_MSG,
    officialUrl: 'https://www.ifrs.org/issued-standards/ifrs-sustainability-standards-issued/',
    lastVerifiedDate: '2026-01-15',
    verificationStatus: 'reference_verify_jurisdiction'
  },
  {
    id: 'intl-eu-csrd-esrs',
    name: 'EU CSRD & ESRS (Corporate Sustainability Reporting Directive / European Sustainability Reporting Standards)',
    classification: 'Mandatory Regulation (for in-scope EU and non-EU entities)',
    jurisdiction: 'European Union (with extra-territorial scope)',
    authority: 'European Commission & EFRAG',
    purpose: 'Requires in-scope companies to publish audited sustainability reports under ESRS covering double materiality, climate change (ESRS E1), energy, water, waste, and value-chain disclosures.',
    applicableEntities: 'Large EU entities, listed EU SMEs (phased), and non-EU groups meeting EU turnover/subsidiary/branch thresholds under CSRD.',
    industryApplicability: ['all'],
    reportingRequirements: 'Double materiality assessment, ESRS E1 climate & GHG reporting (Scope 1, 2, 3), limited assurance (transitioning subject to EU adoption timelines). Verify latest EU Omnibus amendments before determining scope.',
    requiredDocumentation: [
      'Double materiality assessment record',
      'ESRS E1 GHG inventory and energy mix breakdown',
      'Value-chain supplier data & estimation documentation',
      'Assurance readiness trail'
    ],
    thresholds: UNVERIFIED_THRESHOLD_MSG,
    officialUrl: 'https://finance.ec.europa.eu/capital-markets-union-and-financial-markets/company-reporting-and-auditing/company-reporting/corporate-sustainability-reporting_en',
    lastVerifiedDate: '2026-01-15',
    verificationStatus: 'reference_verify_notification'
  },
  {
    id: 'intl-eu-cbam',
    name: 'EU CBAM (Carbon Border Adjustment Mechanism)',
    classification: 'Mandatory Regulation (for importers of covered goods into EU)',
    jurisdiction: 'European Union (affects Indian & global exporters to EU)',
    authority: 'European Commission — Directorate-General for Taxation and Customs Union',
    purpose: 'Places a carbon price adjustment on imports of carbon-intensive goods entering the EU to address carbon leakage. Non-EU exporters must supply verified embedded emissions data to EU importers.',
    applicableEntities: 'EU importers and upstream non-EU installations exporting covered goods: cement, iron & steel, aluminium, fertilisers, electricity, and hydrogen (check current Annex I CN codes for updates).',
    industryApplicability: ['cement', 'iron_steel', 'aluminium', 'fertilizer', 'power', 'hydrogen'],
    reportingRequirements: 'Embedded direct and (where applicable) indirect emissions per tonne of covered product, installation monitoring methodology, carbon price effectively paid in country of origin, and accredited verification in the definitive regime.',
    requiredDocumentation: [
      'Product CN code classification & production route mapping',
      'Installation-level energy, precursor, and process emission logs',
      'CBAM communication template supplied to EU importer',
      'Documentation of any carbon price paid in origin country'
    ],
    thresholds: UNVERIFIED_THRESHOLD_MSG,
    officialUrl: 'https://taxation-customs.ec.europa.eu/carbon-border-adjustment-mechanism_en',
    lastVerifiedDate: '2026-01-15',
    verificationStatus: 'reference_verify_notification'
  },
  {
    id: 'intl-cdp',
    name: 'CDP (Climate Disclosure)',
    classification: 'Reporting Framework',
    jurisdiction: 'Global',
    authority: 'CDP Worldwide (non-profit disclosure system)',
    purpose: 'Global environmental disclosure system enabling companies, suppliers, and cities to report climate, water, and forest risks and performance to investors and buyers.',
    applicableEntities: 'Companies responding to investor or supply-chain customer requests, or disclosing voluntarily.',
    industryApplicability: ['all'],
    reportingRequirements: 'Annual standardized questionnaire covering governance, climate risks, Scope 1/2/3 emissions, verification status, energy mix, and targets.',
    requiredDocumentation: [
      'Verified or estimated Scope 1, 2, and 3 data',
      'Energy consumption and renewable sourcing records',
      'Climate risk assessment and target tracking'
    ],
    thresholds: 'No statutory threshold (voluntary/customer-requested disclosure platform).',
    officialUrl: 'https://www.cdp.net/',
    lastVerifiedDate: '2026-01-15',
    verificationStatus: 'voluntary_reference'
  },
  {
    id: 'intl-sbti',
    name: 'SBTi (Science Based Targets initiative)',
    classification: 'Targets and Commitments',
    jurisdiction: 'Global',
    authority: 'Science Based Targets initiative (SBTi)',
    purpose: 'Defines and promotes best practice in science-based emissions reduction targets aligned with limiting global warming, and independently validates submitted corporate targets.',
    applicableEntities: 'Companies voluntarily committing to near-term or net-zero emissions reduction targets (distinct SME and standard corporate pathways exist).',
    industryApplicability: ['all'],
    reportingRequirements: 'Complete GHG Protocol baseline inventory, submit target commitment & validation dossier, and publish annual progress against validated targets.',
    requiredDocumentation: [
      'Complete Scope 1, 2 (and Scope 3 screening/inventory)',
      'Base-year emissions & reduction pathway model',
      'SBTi target submission & validation confirmation'
    ],
    thresholds: 'No statutory threshold (voluntary target-setting framework; SME route eligibility criteria must be checked directly on SBTi website).',
    officialUrl: 'https://sciencebasedtargets.org/',
    lastVerifiedDate: '2026-01-15',
    verificationStatus: 'voluntary_reference'
  }
];
