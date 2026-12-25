// Dedicated India Compliance & Regulatory Reference Registry
// Strictly separate from international voluntary frameworks.
// Rule: Whenever a numeric threshold is not confirmed verbatim for a specific
// sub-sector/state notification, we explicitly display:
// "Official threshold not verified — manual regulatory review required."

export const UNVERIFIED_THRESHOLD_MSG = 'Official threshold not verified — manual regulatory review required.';

export const INDIA_COMPLIANCE_RULES = [
  {
    id: 'in-ccts',
    jurisdiction: 'India',
    classification: 'Mandatory Regulation (for notified obligated entities)',
    name: 'Carbon Credit Trading Scheme (CCTS), 2023 (as amended)',
    authority: 'Ministry of Power (MoP), Bureau of Energy Efficiency (BEE), & MoEFCC',
    applicableIndustries: [
      'aluminium',
      'cement',
      'iron_steel',
      'chlor_alkali',
      'fertilizer',
      'pulp_paper',
      'petrochemical',
      'refinery',
      'textile',
      'power',
      'industrial_manufacturing'
    ],
    eligibilityConditions: 'Applies to notified obligated entities under the compliance mechanism once GHG emission intensity targets are notified by the Central Government; non-obligated entities may participate in the offset mechanism subject to approved methodologies.',
    thresholds: UNVERIFIED_THRESHOLD_MSG,
    reportingRequirements: 'Annual GHG emissions monitoring, reporting, and verification (MRV) by accredited carbon verification agencies per BEE detailed procedure, when notified as an obligated entity.',
    requiredDocuments: [
      'Monitoring plan approved as per BEE procedure',
      'Verified annual GHG emissions inventory & activity data logs',
      'Accredited Carbon Verification Agency (ACVA) verification report',
      'Energy & fuel consumption invoices and calibration certificates'
    ],
    deadlines: 'Sector-specific compliance cycle deadlines per MoP/BEE notification — verify current cycle notice.',
    sourceTitle: 'Bureau of Energy Efficiency — Carbon Credit Trading Scheme (CCTS)',
    officialUrl: 'https://beeindia.gov.in/',
    publicationDate: '2023-06-28 (S.O. 2825(E), amended 2023/2024)',
    lastVerifiedDate: '2026-01-15',
    version: '1.0',
    verificationStatus: 'reference_verify_notification'
  },
  {
    id: 'in-pat-bee',
    jurisdiction: 'India',
    classification: 'Mandatory Regulation (for Designated Consumers)',
    name: 'Energy Conservation Act, 2001 & PAT Scheme (Perform, Achieve and Trade)',
    authority: 'Bureau of Energy Efficiency (BEE), Ministry of Power',
    applicableIndustries: [
      'aluminium',
      'cement',
      'iron_steel',
      'chlor_alkali',
      'fertilizer',
      'pulp_paper',
      'thermal_power',
      'textile',
      'refinery',
      'petrochemical',
      'railways',
      'commercial_building'
    ],
    eligibilityConditions: 'Applies to Designated Consumers (DCs) notified by the Central Government whose annual energy consumption meets sector-specific minimum thresholds (in toe/year) notified under the Energy Conservation Act. Note: Energy-intensive PAT DCs are transitioning into the CCTS compliance mechanism as notified.',
    thresholds: UNVERIFIED_THRESHOLD_MSG,
    reportingRequirements: 'Annual energy consumption return (Form-1), mandatory energy audit by accredited energy auditor, and compliance with Specific Energy Consumption (SEC) targets or transition rules under CCTS.',
    requiredDocuments: [
      'Annual energy consumption return (Form-1 / proforma)',
      'Mandatory Energy Audit report by Accredited Energy Auditor',
      'Baseline & assessment-year production and energy logs',
      'Energy Manager appointment record'
    ],
    deadlines: 'Check applicable BEE PAT cycle / CCTS transition notification for exact filing window.',
    sourceTitle: 'Bureau of Energy Efficiency — Official Portal & Energy Conservation Act',
    officialUrl: 'https://beeindia.gov.in/en/programmes/perform-achieve-and-trade-pat',
    publicationDate: 'Energy Conservation Act 2001 (amended 2022)',
    lastVerifiedDate: '2026-01-15',
    version: '1.0',
    verificationStatus: 'reference_verify_notification'
  },
  {
    id: 'in-epa-1986',
    jurisdiction: 'India',
    classification: 'Mandatory Regulation',
    name: 'Environment (Protection) Act, 1986 & Environmental Statement (Form V)',
    authority: 'Ministry of Environment, Forest and Climate Change (MoEFCC) / CPCB / SPCB',
    applicableIndustries: ['all_industrial', 'manufacturing', 'chemical', 'iron_steel', 'cement', 'textile', 'food_processing', 'pharma', 'automotive'],
    eligibilityConditions: 'Applies to persons carrying on an industry, operation, or process requiring consent under the Water Act or Air Act, or authorization under Hazardous Waste Rules.',
    thresholds: UNVERIFIED_THRESHOLD_MSG,
    reportingRequirements: 'Submission of annual Environmental Statement (Form V) covering water/raw material consumption, pollution generated, hazardous/solid waste, and environmental protection measures.',
    requiredDocuments: [
      'Annual Environmental Statement (Form V)',
      'Water and raw material consumption logs',
      'Stack / effluent monitoring reports from NABL/approved lab',
      'Solid and hazardous waste generation & disposal records'
    ],
    deadlines: 'Verify current state portal deadline (historically on or before 30 September for the preceding financial year ending 31 March under Rule 14, Environment (Protection) Rules, 1986 — confirm latest amendment).',
    sourceTitle: 'India Code — Environment (Protection) Act, 1986 & MoEFCC Rules',
    officialUrl: 'https://moef.gov.in/',
    publicationDate: '1986 (rules updated periodically)',
    lastVerifiedDate: '2026-01-15',
    version: '1.0',
    verificationStatus: 'reference_verify_notification'
  },
  {
    id: 'in-cpcb-spcb',
    jurisdiction: 'India',
    classification: 'Mandatory Regulation',
    name: 'Water Act, 1974 & Air Act, 1981 — Consent to Establish (CTE) & Consent to Operate (CTO)',
    authority: 'Central Pollution Control Board (CPCB) & State Pollution Control Boards (SPCBs / PCCs)',
    applicableIndustries: ['all_industrial', 'manufacturing', 'factory', 'chemical', 'iron_steel', 'cement', 'textile', 'food_processing', 'pharma', 'automotive', 'commercial_building'],
    eligibilityConditions: 'Applies based on CPCB Red / Orange / Green / White industrial categorization and respective State Pollution Control Board / Pollution Control Committee rules.',
    thresholds: UNVERIFIED_THRESHOLD_MSG,
    reportingRequirements: 'Obtain CTE prior to establishing and CTO prior to operating (except exempted White category intimations, subject to state rules); submit periodic monitoring and renewal applications.',
    requiredDocuments: [
      'CTE / CTO certificates and compliance conditions matrix',
      'Site layout, process flow diagram, and pollution control equipment details',
      'Stack emission, ambient air, and effluent quality test reports',
      'Hazardous / non-hazardous waste manifests (where applicable)'
    ],
    deadlines: 'Renewal deadlines vary by plant category (Red/Orange/Green) and state-specific consent validity period.',
    sourceTitle: 'Central Pollution Control Board (CPCB) Official Portal',
    officialUrl: 'https://cpcb.nic.in/',
    publicationDate: 'Water Act 1974 / Air Act 1981 (amended)',
    lastVerifiedDate: '2026-01-15',
    version: '1.0',
    verificationStatus: 'reference_verify_notification'
  },
  {
    id: 'in-waste-rules',
    jurisdiction: 'India',
    classification: 'Mandatory Regulation (if generating covered waste)',
    name: 'Hazardous and Other Wastes (Management and Transboundary Movement) Rules, 2016',
    authority: 'MoEFCC / CPCB / respective SPCB',
    applicableIndustries: ['manufacturing', 'chemical', 'pharma', 'automotive', 'iron_steel', 'electronics', 'textile', 'refinery', 'petrochemical'],
    eligibilityConditions: 'Applies to facilities involved in handling, generation, collection, storage, packaging, transportation, use, recycling, or disposal of hazardous or other covered wastes listed in the Rules.',
    thresholds: UNVERIFIED_THRESHOLD_MSG,
    reportingRequirements: 'SPCB authorization (Form 2), manifest tracking (Form 10), daily records (Form 3), and annual return (Form 4) where authorized.',
    requiredDocuments: [
      'SPCB Hazardous Waste Authorization',
      'Form 3 generation & storage register',
      'Form 10 waste manifests to authorized recycler/TSDF',
      'Form 4 annual return submission copy'
    ],
    deadlines: 'Check current Rules & SPCB instructions for annual return filing dates.',
    sourceTitle: 'CPCB — Hazardous Waste Management Rules',
    officialUrl: 'https://cpcb.nic.in/hazardous-waste-management-rules/',
    publicationDate: '2016 (amended)',
    lastVerifiedDate: '2026-01-15',
    version: '1.0',
    verificationStatus: 'reference_verify_notification'
  },
  {
    id: 'in-epr-plastic-ewaste',
    jurisdiction: 'India',
    classification: 'Mandatory Regulation (for covered producers, importers, brand owners)',
    name: 'Plastic Waste Management Rules (EPR) & E-Waste (Management) Rules, 2022',
    authority: 'MoEFCC & Central Pollution Control Board (CPCB)',
    applicableIndustries: ['packaging', 'fmcg', 'food_processing', 'electronics', 'manufacturing', 'pharma', 'automotive', 'consumer_goods'],
    eligibilityConditions: 'Applies to Producers, Importers, Brand Owners (PIBOs), plastic waste processors, and manufacturers/importers/refurbishers of covered electrical and electronic equipment.',
    thresholds: UNVERIFIED_THRESHOLD_MSG,
    reportingRequirements: 'Registration on the centralized CPCB EPR portal, annual EPR target fulfillment via registered recyclers, and annual returns.',
    requiredDocuments: [
      'CPCB EPR Portal Registration Certificate',
      'Annual packaging/equipment material placed-on-market records',
      'EPR credit transfer certificates from registered recyclers',
      'Annual compliance return filed on CPCB portal'
    ],
    deadlines: 'Verify current CPCB EPR portal filing windows for the relevant financial year.',
    sourceTitle: 'CPCB Centralized EPR Portals',
    officialUrl: 'https://cpcb.nic.in/',
    publicationDate: '2016 / 2022 (amended)',
    lastVerifiedDate: '2026-01-15',
    version: '1.0',
    verificationStatus: 'reference_verify_notification'
  },
  {
    id: 'in-brsr-sebi',
    jurisdiction: 'India',
    classification: 'Mandatory Regulation (for specified listed entities only)',
    name: 'SEBI Business Responsibility and Sustainability Reporting (BRSR) & BRSR Core',
    authority: 'Securities and Exchange Board of India (SEBI)',
    applicableIndustries: ['listed_enterprise', 'large_enterprise', 'all_industrial', 'manufacturing', 'commercial_building'],
    eligibilityConditions: 'Mandatory only for specified top listed entities on Indian stock exchanges (by market capitalization) as notified by SEBI under LODR Regulations; value-chain partners may face indirect data requests.',
    thresholds: UNVERIFIED_THRESHOLD_MSG,
    reportingRequirements: 'Annual ESG disclosures covering Principles 1–9 including Scope 1, Scope 2, energy, water, waste, and reasonable/limited assurance phasing where mandated for BRSR Core.',
    requiredDocuments: [
      'Audited financial & operational boundary definitions',
      'Scope 1 & Scope 2 GHG emissions inventory with factor references',
      'Energy, water withdrawal/discharge, and waste intensity metrics',
      'Independent assurance statement (when applicable under SEBI circulars)'
    ],
    deadlines: 'Filed along with the listed entity Annual Report per SEBI LODR timelines.',
    sourceTitle: 'SEBI — Business Responsibility and Sustainability Reporting (BRSR)',
    officialUrl: 'https://www.sebi.gov.in/',
    publicationDate: '2021 (updated 2023/2024 circulars)',
    lastVerifiedDate: '2026-01-15',
    version: '1.0',
    verificationStatus: 'reference_verify_notification'
  },
  {
    id: 'in-ghg-inventory',
    jurisdiction: 'India',
    classification: 'Reporting Framework / Voluntary (unless mandated under CCTS/BRSR)',
    name: 'India GHG Program / Facility-level GHG Inventory Preparation',
    authority: 'WRI India, CII, TERI (voluntary industry initiative — not a statute)',
    applicableIndustries: ['all_industrial', 'manufacturing', 'sme', 'msme', 'commercial_building', 'logistics'],
    eligibilityConditions: 'Voluntary program for Indian businesses establishing consistent Scope 1, 2, and 3 GHG inventories aligned with the GHG Protocol.',
    thresholds: UNVERIFIED_THRESHOLD_MSG,
    reportingRequirements: 'No statutory requirement under this voluntary initiative; supports internal tracking and customer/investor disclosures.',
    requiredDocuments: [
      'Organizational & operational boundary memo',
      'Activity data register (electricity, fuels, refrigerants, travel, waste)',
      'Documented emission factors and source citations'
    ],
    deadlines: 'No statutory deadline (voluntary reporting cycle).',
    sourceTitle: 'India GHG Program',
    officialUrl: 'https://indiaghgp.org/',
    publicationDate: 'Ongoing voluntary initiative',
    lastVerifiedDate: '2026-01-15',
    version: '1.0',
    verificationStatus: 'voluntary_reference'
  }
];
