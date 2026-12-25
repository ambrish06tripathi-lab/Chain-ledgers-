import { INDIA_COMPLIANCE_RULES } from '../data/indiaCompliance.js';
import { INTERNATIONAL_COMPLIANCE_FRAMEWORKS } from '../data/internationalCompliance.js';

function norm(v) {
  return String(v || '').trim().toLowerCase();
}

export function assessPlantCompliance(plant, emissionsSummary = null) {
  const country = norm(plant?.country || 'india');
  const isIndia = country === 'india' || country === 'in';
  const industry = norm(plant?.industry || 'manufacturing');
  const exportsToEu = Boolean(plant?.exports_to_eu ?? plant?.exportsToEu);
  const isListed = Boolean(plant?.is_listed ?? plant?.isListed);
  const generatesWaste = Boolean(plant?.waste_generation || plant?.wasteGeneration || Number(plant?.waste_tonnes || 0) > 0);
  const electricityKwh = Number(plant?.electricity_kwh || emissionsSummary?.electricityKwh || 0);
  const capacity = String(plant?.production_capacity || plant?.productionCapacity || '').trim();
  const state = String(plant?.state || '').trim();
  const reportingYear = String(plant?.reporting_year || plant?.reportingYear || '').trim();

  const missingInformation = [];
  if (!plant?.industry) missingInformation.push('Industry / industrial sector classification');
  if (!plant?.country) missingInformation.push('Country of operation');
  if (isIndia && !state) missingInformation.push('State / UT (required for SPCB / PCC determination)');
  if (!capacity) missingInformation.push('Production capacity (with units)');
  if (!electricityKwh) missingInformation.push('Annual electricity consumption (kWh)');
  if (!plant?.fuel_consumption && !plant?.annual_production) missingInformation.push('Annual fuel consumption or production volume');
  if (!reportingYear) missingInformation.push('Reporting year / financial year');

  const evaluateRule = (rule, type) => {
    let status = 'potentially_applicable';
    let rationale = '';

    if (type === 'india') {
      if (!isIndia) {
        status = 'not_applicable';
        rationale = `Facility country is listed as "${plant?.country || 'unspecified'}", outside Indian jurisdiction.`;
      } else {
        const matchesIndustry = rule.applicableIndustries.includes('all_industrial') ||
          rule.applicableIndustries.some(ind => industry.includes(ind) || ind.includes(industry));

        if (rule.id === 'in-brsr-sebi') {
          status = isListed ? 'potentially_applicable' : 'not_applicable';
          rationale = isListed
            ? 'Plant is flagged as part of a listed entity; verify whether market-cap ranking falls within SEBI BRSR mandatory cohort for the reporting year.'
            : 'Plant is not flagged as a listed entity. BRSR is directly mandatory only for specified listed companies (though listed buyers may request value-chain data).';
        } else if (rule.id === 'in-cpcb-spcb' || rule.id === 'in-epa-1986') {
          status = 'potentially_applicable';
          rationale = `Facility operates in India${state ? ` (${state})` : ''}. Actual CTE/CTO category (Red/Orange/Green/White) and Form V applicability depend on official CPCB/SPCB classification and capacity.`;
        } else if (rule.id === 'in-waste-rules') {
          status = generatesWaste ? 'potentially_applicable' : 'manual_review_required';
          rationale = generatesWaste
            ? 'Facility reports waste generation; verify whether any generated waste falls under Schedules I–III of the Hazardous and Other Wastes Rules, 2016.'
            : 'Waste stream details were not provided. Confirm whether hazardous or covered wastes are generated on site.';
        } else if (rule.id === 'in-ghg-inventory') {
          status = 'voluntary_recommended';
          rationale = 'Voluntary framework supporting structured facility-level Scope 1/2/3 tracking aligned with GHG Protocol.';
        } else {
          status = matchesIndustry ? 'potentially_applicable' : 'manual_review_required';
          rationale = matchesIndustry
            ? `Industry "${plant?.industry || 'unspecified'}" overlaps with covered sectors under this notification. Because exact capacity/energy thresholds vary by official notification cycle, manual regulatory verification is required.`
            : `Industry "${plant?.industry || 'unspecified'}" is not explicitly listed in the primary sector summary; verify against the latest government gazette notification.`;
        }
      }
    } else {
      // International frameworks
      if (rule.id === 'intl-eu-cbam') {
        const cbamIndustries = ['cement', 'iron_steel', 'steel', 'aluminium', 'aluminum', 'fertilizer', 'fertiliser', 'power', 'electricity', 'hydrogen'];
        const matchesCbam = cbamIndustries.some(i => industry.includes(i));
        if (exportsToEu && matchesCbam) {
          status = 'potentially_applicable';
          rationale = 'Plant indicates exports to the EU in a CBAM-listed sector. Verify exact product CN codes in Annex I and coordinate embedded emissions reporting with the EU importer.';
        } else if (exportsToEu) {
          status = 'manual_review_required';
          rationale = 'Exports to EU are indicated, though industry classification may fall outside Annex I. Confirm exact product CN codes.';
        } else {
          status = 'not_applicable';
          rationale = 'Exports to the European Union are not indicated. Re-assess immediately if exporting covered goods directly or via intermediaries.';
        }
      } else if (rule.id === 'intl-eu-csrd-esrs') {
        if (country.includes('eu') || ['germany', 'france', 'netherlands', 'spain', 'italy', 'belgium', 'poland', 'ireland', 'sweden', 'denmark', 'austria'].includes(country) || exportsToEu) {
          status = 'potentially_applicable';
          rationale = 'EU presence or exports indicated. Mandatory applicability depends on legal EU entity/turnover thresholds and the latest adopted EU directives.';
        } else {
          status = 'not_applicable';
          rationale = 'No EU jurisdiction or EU subsidiary/branch flag indicated. Non-EU parent groups may still trigger scope if meeting EU turnover thresholds.';
        }
      } else if (rule.classification === 'Mandatory Regulation (for in-scope EU and non-EU entities)') {
        status = 'manual_review_required';
        rationale = 'Mandatory only for entities meeting statutory jurisdictional criteria.';
      } else {
        status = 'voluntary_recommended';
        rationale = `${rule.classification} — not a statutory law by default; adopt based on customer, lender, investor, or export requirements.`;
      }
    }

    return {
      id: rule.id,
      name: rule.name,
      jurisdiction: rule.jurisdiction,
      classification: rule.classification,
      authority: rule.authority,
      thresholds: rule.thresholds,
      officialUrl: rule.officialUrl,
      lastVerifiedDate: rule.lastVerifiedDate,
      requiredDocuments: rule.requiredDocuments || rule.requiredDocumentation || [],
      reportingRequirements: rule.reportingRequirements,
      status,
      rationale
    };
  };

  const indiaAssessments = INDIA_COMPLIANCE_RULES.map(r => evaluateRule(r, 'india'));
  const internationalAssessments = INTERNATIONAL_COMPLIANCE_FRAMEWORKS.map(r => evaluateRule(r, 'international'));

  const all = [...indiaAssessments, ...internationalAssessments];
  const recommendedActions = [];
  if (missingInformation.length) {
    recommendedActions.push(`Complete missing plant profile fields: ${missingInformation.join(', ')}.`);
  }
  if (isIndia) {
    recommendedActions.push('Verify your facility Red/Orange/Green/White category and active CTE/CTO conditions with your State Pollution Control Board (SPCB).');
    recommendedActions.push('Cross-check annual energy consumption (in tonnes of oil equivalent) against current BEE PAT / CCTS gazette notifications.');
  }
  if (exportsToEu) {
    recommendedActions.push('Map exported SKUs against EU CBAM Annex I CN codes and prepare installation-level embedded emission logs.');
  }
  recommendedActions.push('Maintain original utility bills, fuel invoices, and emission factor source citations for independent review.');

  return {
    plantId: plant?.id || null,
    plantName: plant?.name || 'Unnamed plant',
    country: plant?.country || 'Unspecified',
    industry: plant?.industry || 'Unspecified',
    reportingYear: reportingYear || 'Unspecified',
    assessedAt: new Date().toISOString(),
    summary: {
      potentiallyApplicableCount: all.filter(i => i.status === 'potentially_applicable').length,
      voluntaryRecommendedCount: all.filter(i => i.status === 'voluntary_recommended').length,
      manualReviewCount: all.filter(i => i.status === 'manual_review_required').length,
      notApplicableCount: all.filter(i => i.status === 'not_applicable').length
    },
    india: indiaAssessments,
    international: internationalAssessments,
    missingInformation,
    recommendedActions,
    disclaimer: 'This screening is an informational aid based strictly on user-supplied plant attributes. It does NOT confirm legal compliance, statutory exemption, or regulatory approval. Verify every applicable requirement against official government notifications and qualified legal/environmental counsel.'
  };
}
