import { DEFAULT_EMISSION_FACTORS, UNIT_CONVERSIONS } from '../data/emissionFactors.js';

export function buildFactorMap(factors = DEFAULT_EMISSION_FACTORS) {
  const map = new Map();
  for (const f of factors) {
    map.set(f.key, f);
  }
  return map;
}

export function convertUnit(value, fromUnit, toUnit) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return { ok: false, error: 'Value must be a finite number.' };
  }
  if (fromUnit === toUnit) return { ok: true, value: numeric, multiplier: 1 };
  const rule = UNIT_CONVERSIONS.find(c => c.from === fromUnit && c.to === toUnit);
  if (!rule) {
    return { ok: false, error: `Unsupported conversion from ${fromUnit} to ${toUnit}.` };
  }
  return {
    ok: true,
    value: Number((numeric * rule.multiplier).toFixed(6)),
    multiplier: rule.multiplier
  };
}

export function calculateEmission(input, factorRegistry = DEFAULT_EMISSION_FACTORS) {
  const {
    source,
    quantity,
    factor: customFactor,
    scope: overrideScope,
    period,
    dataStatus = 'estimated_not_verified',
    sourceDocumentId = null
  } = input || {};

  const factorMap = buildFactorMap(factorRegistry);
  const spec = factorMap.get(source);
  if (!spec) {
    return {
      ok: false,
      status: 400,
      error: `Unsupported source "${String(source || '').slice(0, 40)}". Choose from: ${[...factorMap.keys()].join(', ')}.`
    };
  }

  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty <= 0 || qty > 1e10) {
    return {
      ok: false,
      status: 400,
      error: 'Quantity must be a positive number within the supported range (0 < qty <= 10,000,000,000).'
    };
  }

  const hasCustomFactor = customFactor !== undefined && customFactor !== null && customFactor !== '';
  const resolvedFactor = hasCustomFactor ? Number(customFactor) : Number(spec.factor);
  if (!Number.isFinite(resolvedFactor) || resolvedFactor < 0 || resolvedFactor > 1e6) {
    return {
      ok: false,
      status: 400,
      error: 'Emission factor must be a valid non-negative number (<= 1,000,000).'
    };
  }

  const warnings = [];
  if (spec.verificationStatus === 'custom_factor_required' && !hasCustomFactor) {
    warnings.push(`No universal default factor is supplied for "${spec.label}". Enter a verified site- or authority-specific emission factor before relying on the CO2e result.`);
  }
  if (spec.verificationStatus === 'reference_verify_current_year' && !hasCustomFactor) {
    warnings.push(spec.note);
  }
  if (!period || !String(period).trim()) {
    warnings.push('Reporting period is missing. Specify YYYY-MM or YYYY for period-over-period comparisons.');
  }

  const kgCO2e = Number((qty * resolvedFactor).toFixed(4));
  const tCO2e = Number((kgCO2e / 1000).toFixed(6));
  const scope = ['scope_1', 'scope_2', 'scope_3'].includes(overrideScope) ? overrideScope : spec.scope;
  const safeStatus = dataStatus === 'verified_by_user' ? 'user_confirmed_not_third_party_verified' : 'estimated_not_verified';

  return {
    ok: true,
    result: {
      source: spec.key,
      label: spec.label,
      scope,
      category: spec.category,
      quantity: qty,
      unit: spec.unit,
      factor: resolvedFactor,
      factorUsedIsCustom: hasCustomFactor,
      factorVersion: spec.version,
      factorSourceTitle: spec.sourceTitle,
      factorSourceUrl: spec.sourceUrl,
      factorAuthority: spec.authority,
      factorGeography: spec.geography,
      factorNote: spec.note,
      kgCO2e,
      tCO2e,
      period: period ? String(period).trim().slice(0, 20) : 'Not specified',
      status: safeStatus,
      sourceDocumentId,
      warnings
    }
  };
}

export function summarizeEmissions(records = [], plant = null) {
  let scope1Kg = 0;
  let scope2Kg = 0;
  let scope3Kg = 0;
  let electricityKwh = 0;
  let verifiedUserCount = 0;
  const byCategory = {};
  const byPeriod = {};
  const missingWarnings = [];

  for (const r of records) {
    const kg = Number(r.kg_co2e ?? r.kgCO2e ?? r.kg ?? 0);
    if (!Number.isFinite(kg) || kg < 0) continue;

    const scope = r.scope || inferScope(r.source);
    if (scope === 'scope_1') scope1Kg += kg;
    else if (scope === 'scope_2') scope2Kg += kg;
    else scope3Kg += kg;

    if (r.source === 'electricity') {
      electricityKwh += Number(r.quantity || 0);
    }

    const cat = r.category || r.label || r.source || 'Other';
    byCategory[cat] = Number(((byCategory[cat] || 0) + kg).toFixed(3));

    const per = (r.period && r.period !== 'Not specified') ? String(r.period).slice(0, 7) : 'Unspecified';
    byPeriod[per] = Number(((byPeriod[per] || 0) + kg).toFixed(3));

    if (r.status === 'verified' || r.status === 'user_confirmed_not_third_party_verified') {
      verifiedUserCount += 1;
    }
  }

  const totalKg = Number((scope1Kg + scope2Kg + scope3Kg).toFixed(3));
  const totalT = Number((totalKg / 1000).toFixed(4));

  const annualProduction = Number(plant?.annual_production || plant?.annualProduction || 0);
  const intensityPerUnit = annualProduction > 0 ? Number((totalKg / annualProduction).toFixed(4)) : null;

  const employees = Number(plant?.employees || 0);
  const intensityPerEmployee = employees > 0 ? Number((totalKg / employees).toFixed(2)) : null;

  if (!records.length) missingWarnings.push('No emission records logged yet.');
  if (scope1Kg === 0 && records.length > 0) missingWarnings.push('No Scope 1 (direct fuel/process) emissions recorded — confirm whether backup generators, boilers, or company vehicles exist.');
  if (scope2Kg === 0 && records.length > 0) missingWarnings.push('No Scope 2 (purchased electricity) emissions recorded.');
  if (scope3Kg === 0 && records.length > 0) missingWarnings.push('No Scope 3 (transport, waste, water, or value-chain) emissions recorded.');
  if (records.some(r => !r.period || r.period === 'Not specified')) missingWarnings.push('One or more records lack a reporting period.');
  if (plant && !annualProduction) missingWarnings.push('Annual production output is missing — emission intensity per unit cannot be calculated.');

  // Data completeness score based strictly on concrete presence of key inventory fields
  const completenessChecks = [
    records.length > 0,
    scope1Kg > 0 || scope2Kg > 0,
    scope2Kg > 0,
    scope3Kg > 0,
    records.length > 0 && records.every(r => r.period && r.period !== 'Not specified'),
    annualProduction > 0
  ];
  const completenessPercent = Math.round((completenessChecks.filter(Boolean).length / completenessChecks.length) * 100);

  return {
    recordCount: records.length,
    totalKgCO2e: totalKg,
    totalTCO2e: totalT,
    scope1KgCO2e: Number(scope1Kg.toFixed(3)),
    scope2KgCO2e: Number(scope2Kg.toFixed(3)),
    scope3KgCO2e: Number(scope3Kg.toFixed(3)),
    electricityKwh: Number(electricityKwh.toFixed(2)),
    byCategory,
    byPeriod,
    intensityPerUnit,
    intensityPerEmployee,
    dataCompletenessPercent: completenessPercent,
    userConfirmedCount: verifiedUserCount,
    estimatedOnlyCount: records.length - verifiedUserCount,
    missingDataWarnings: missingWarnings,
    verificationStatement: 'Calculated estimates depend on user-supplied activity data and selected emission factors. Not third-party verified unless an independent assurance report is attached.'
  };
}

export function inferScope(source) {
  if (['electricity', 'steam', 'purchased_heating'].includes(source)) return 'scope_2';
  if (['transport_freight', 'waste', 'water', 'business_travel', 'employee_commute'].includes(source)) return 'scope_3';
  return 'scope_1';
}
