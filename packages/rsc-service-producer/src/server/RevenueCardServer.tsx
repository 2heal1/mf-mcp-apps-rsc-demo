import React, { Suspense } from 'react';
// @ts-expect-error react-server-dom-rspack server registration
import { registerClientReference } from 'react-server-dom-rspack/server.node';
import {
  queryRegionSummary,
  queryStreamedCohorts,
  type RegionKey,
} from './db';

export interface RevenueCardProps {
  region?: RegionKey;
  quarter?: string;
  triggeredByTool?: string;
  producerRelease?: 'v1' | 'v2';
}

// Proxy reference to the `'use client'` island resolved in the browser chunk
const AnalystScratchpadClient = registerClientReference(
  function AnalystScratchpadProxy() {
    throw new Error('Client reference should not execute on RSC server');
  },
  './src/client/AnalystScratchpad.tsx',
  'AnalystScratchpad',
) as React.ComponentType<{ defaultHint?: string }>;

async function CohortBreakdownSection({
  region,
  isV2,
}: {
  region: RegionKey;
  isV2: boolean;
}) {
  const cohorts = await queryStreamedCohorts(region, 160);
  return (
    <div
      data-testid="streamed-cohorts"
      style={{
        marginTop: '12px',
        borderRadius: '10px',
        border: '1px solid #e2e8f0',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: '7px 12px',
          background: isV2 ? '#eff6ff' : '#f8fafc',
          borderBottom: '1px solid #e2e8f0',
          fontSize: '11.5px',
          fontWeight: 600,
          color: '#334155',
          display: 'flex',
          justifyContent: 'space-between',
        }}
      >
        <span>Streamed Suspense Cohort Table (Server SQL · 0 KB Client SDK)</span>
        {isV2 ? (
          <span style={{ color: '#1d4ed8' }}>v2 AI Forecast Enabled</span>
        ) : null}
      </div>
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          fontSize: '12px',
          background: '#ffffff',
        }}
      >
        <thead>
          <tr style={{ borderBottom: '1px solid #f1f5f9', color: '#64748b', textAlign: 'left' }}>
            <th style={{ padding: '7px 12px' }}>Segment</th>
            <th style={{ padding: '7px 12px' }}>NDR</th>
            <th style={{ padding: '7px 12px' }}>Pipeline</th>
            {isV2 ? <th style={{ padding: '7px 12px' }}>Next-Q Forecast</th> : null}
          </tr>
        </thead>
        <tbody>
          {cohorts.map((c) => (
            <tr key={c.segment} style={{ borderBottom: '1px solid #f8fafc', color: '#0f172a' }}>
              <td style={{ padding: '7px 12px', fontWeight: 500 }}>{c.segment}</td>
              <td style={{ padding: '7px 12px', color: '#15803d', fontWeight: 600 }}>
                {c.netRetentionPct}%
              </td>
              <td style={{ padding: '7px 12px' }}>${c.pipelineUsdM}M</td>
              {isV2 ? (
                <td style={{ padding: '7px 12px', color: '#1d4ed8', fontWeight: 600 }}>
                  ${(c.pipelineUsdM * 1.18).toFixed(1)}M (+18%)
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function RevenueCardServer({
  region = 'APAC',
  quarter = 'Q4',
  producerRelease = 'v1',
}: RevenueCardProps) {
  const summary = await queryRegionSummary(region, quarter);
  const isV2 = producerRelease === 'v2';

  return (
    <div
      data-testid="rsc-revenue-card"
      data-release={producerRelease}
      data-region={summary.region}
      style={{
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'Inter', 'PingFang SC', system-ui, sans-serif",
        padding: '16px',
        borderRadius: '12px',
        border: isV2 ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
        background: '#ffffff',
        color: '#0f172a',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '12px',
        }}
      >
        <div>
          <div style={{ fontSize: '15px', fontWeight: 700 }}>
            {summary.region} Revenue Intelligence · {summary.quarter}
          </div>
          <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '2px' }}>
            Rendered on RSC Service Producer · Auth {summary.computedBySecretFingerprint}
          </div>
        </div>
        <span
          data-testid="release-badge"
          style={{
            padding: '4px 10px',
            borderRadius: '999px',
            fontSize: '11px',
            fontWeight: 700,
            background: isV2 ? '#dbeafe' : '#f1f5f9',
            color: isV2 ? '#1d4ed8' : '#334155',
            border: isV2 ? '1px solid #93c5fd' : '1px solid #cbd5e1',
          }}
        >
          Producer {producerRelease.toUpperCase()} (0 MCP Restart)
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isV2 ? 'repeat(4, 1fr)' : 'repeat(3, 1fr)',
          gap: '10px',
        }}
      >
        <div style={{ padding: '10px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '11px', color: '#64748b' }}>Regional ARR</div>
          <div data-testid="arr-value" style={{ fontSize: '18px', fontWeight: 700, marginTop: '3px' }}>
            ${summary.arrUsdM}M
          </div>
        </div>
        <div style={{ padding: '10px', borderRadius: '8px', background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
          <div style={{ fontSize: '11px', color: '#166534' }}>YoY Growth</div>
          <div style={{ fontSize: '18px', fontWeight: 700, color: '#15803d', marginTop: '3px' }}>
            +{summary.yoyGrowthPct}%
          </div>
        </div>
        <div style={{ padding: '10px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '11px', color: '#64748b' }}>Enterprise Deals</div>
          <div style={{ fontSize: '18px', fontWeight: 700, marginTop: '3px' }}>
            {summary.enterpriseDeals}
          </div>
        </div>
        {isV2 ? (
          <div style={{ padding: '10px', borderRadius: '8px', background: '#eff6ff', border: '1px solid #bfdbfe' }}>
            <div style={{ fontSize: '11px', color: '#1e40af' }}>Gross Margin (v2)</div>
            <div style={{ fontSize: '18px', fontWeight: 700, color: '#1d4ed8', marginTop: '3px' }}>
              {summary.grossMarginPct}%
            </div>
          </div>
        ) : null}
      </div>

      <Suspense
        fallback={
          <div
            style={{
              marginTop: '12px',
              padding: '12px',
              borderRadius: '8px',
              background: '#f8fafc',
              color: '#64748b',
              fontSize: '12px',
            }}
          >
            Streaming regional cohorts from RSC server…
          </div>
        }
      >
        <CohortBreakdownSection region={summary.region} isV2={isV2} />
      </Suspense>

      <AnalystScratchpadClient />
    </div>
  );
}
