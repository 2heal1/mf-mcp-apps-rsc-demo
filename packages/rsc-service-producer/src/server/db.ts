// Server-only warehouse module — verified 0 bytes in client bundle by `scripts/verify-zero-leak.mjs`
export const SERVER_ONLY_DB_SECRET =
  'sk_live_warehouse_99281_never_in_client_bundle';

export type RegionKey = 'APAC' | 'NA' | 'EMEA';

export interface RegionSummary {
  region: RegionKey;
  quarter: string;
  arrUsdM: number;
  yoyGrowthPct: number;
  grossMarginPct: number;
  enterpriseDeals: number;
  computedBySecretFingerprint: string;
}

export interface CohortRow {
  segment: string;
  netRetentionPct: number;
  pipelineUsdM: number;
  status: 'Expanding' | 'Steady' | 'At Risk';
}

const WAREHOUSE_DATA: Record<
  RegionKey,
  { arr: number; yoy: number; margin: number; deals: number; cohorts: CohortRow[] }
> = {
  APAC: {
    arr: 48.6,
    yoy: 34.2,
    margin: 81.5,
    deals: 142,
    cohorts: [
      { segment: 'AI Native Startups', netRetentionPct: 138, pipelineUsdM: 19.4, status: 'Expanding' },
      { segment: 'E-Commerce Platforms', netRetentionPct: 121, pipelineUsdM: 16.8, status: 'Expanding' },
      { segment: 'FinTech Enterprise', netRetentionPct: 112, pipelineUsdM: 12.4, status: 'Steady' },
    ],
  },
  NA: {
    arr: 92.4,
    yoy: 27.8,
    margin: 83.1,
    deals: 268,
    cohorts: [
      { segment: 'Cloud Infrastructure', netRetentionPct: 132, pipelineUsdM: 41.2, status: 'Expanding' },
      { segment: 'Developer Tooling', netRetentionPct: 126, pipelineUsdM: 29.5, status: 'Expanding' },
      { segment: 'Retail Omnichannel', netRetentionPct: 105, pipelineUsdM: 21.7, status: 'Steady' },
    ],
  },
  EMEA: {
    arr: 61.9,
    yoy: 29.5,
    margin: 79.8,
    deals: 184,
    cohorts: [
      { segment: 'Industrial Automation', netRetentionPct: 124, pipelineUsdM: 24.6, status: 'Expanding' },
      { segment: 'Digital Banking', netRetentionPct: 118, pipelineUsdM: 22.1, status: 'Steady' },
      { segment: 'Media & Streaming', netRetentionPct: 98, pipelineUsdM: 15.2, status: 'At Risk' },
    ],
  },
};

export async function queryRegionSummary(
  region: RegionKey = 'APAC',
  quarter = 'Q4',
): Promise<RegionSummary> {
  const row = WAREHOUSE_DATA[region] || WAREHOUSE_DATA.APAC;
  const qFactor = quarter === 'Q4' ? 1 : quarter === 'Q3' ? 0.93 : 0.87;
  return {
    region,
    quarter,
    arrUsdM: Number((row.arr * qFactor).toFixed(1)),
    yoyGrowthPct: row.yoy,
    grossMarginPct: row.margin,
    enterpriseDeals: Math.round(row.deals * qFactor),
    computedBySecretFingerprint: `hmac(${SERVER_ONLY_DB_SECRET.slice(0, 12)}…)`,
  };
}

export async function queryStreamedCohorts(
  region: RegionKey = 'APAC',
  delayMs = 160,
): Promise<CohortRow[]> {
  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return (WAREHOUSE_DATA[region] || WAREHOUSE_DATA.APAC).cohorts;
}
