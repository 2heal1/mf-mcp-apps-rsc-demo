import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/server';
import {
  registerAppTool,
  registerAppResource,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';
import { fetchBridgeService } from '@module-federation/bridge-react/service-edge';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const shellHtmlPath = path.resolve(__dirname, '../../dist-shell/shell.html');

export const PRODUCER_ORIGIN = (
  process.env.PRODUCER_ORIGIN || 'http://127.0.0.1:4341'
).replace(/\/+$/, '');

export const RESOURCE_URI = 'ui://mf-rsc/revenue-card.html';

export function readShellHtml() {
  return fs.readFileSync(shellHtmlPath, 'utf8');
}

const REGION_SUMMARIES = {
  APAC: { arr: 48.6, yoy: 34.2, deals: 142 },
  NA: { arr: 92.4, yoy: 27.8, deals: 268 },
  EMEA: { arr: 61.9, yoy: 29.5, deals: 184 },
};

export function buildToolResult({ region = 'APAC', quarter = 'Q4', refreshNonce }) {
  const stats = REGION_SUMMARIES[region] || REGION_SUMMARIES.APAC;
  const qFactor = quarter === 'Q4' ? 1 : quarter === 'Q3' ? 0.93 : 0.87;
  const arr = (stats.arr * qFactor).toFixed(1);
  return {
    content: [
      {
        type: 'text',
        text: `${region} (${quarter}): ARR $${arr}M (+${stats.yoy}% YoY, ${Math.round(stats.deals * qFactor)} enterprise deals). Interactive RSC Revenue Intelligence card rendered via Module Federation Service App.`,
      },
    ],
    structuredContent: {
      region,
      quarter,
      ...(refreshNonce ? { refreshNonce } : {}),
    },
  };
}

let proxySeq = 0;

/**
 * Fetches pure React 19 Flight frames from the standalone RSC Service Producer on behalf of
 * MCP sandboxes hosted on public HTTPS origins (such as ChatGPT / Codex Desktop's
 * `*.web-sandbox.oaiusercontent.com`), where Chromium's Private Network Access (PNA) blocks
 * direct browser fetches to `http://127.0.0.1`.
 */
async function proxyRscFlightFrames(props) {
  const controller = new AbortController();
  const result = await fetchBridgeService(
    {
      instanceId: `mcp-proxy-${++proxySeq}`,
      identifierPrefix: 'mcp-rsc',
      url: 'https://mcp-sandbox.local/card',
      moduleName: 'rsc_analytics/RevenueCard',
      acceptMode: 'flight',
      props,
      signal: controller.signal,
    },
    {
      url: `${PRODUCER_ORIGIN}/_mf/service/RevenueCard`,
      timeoutMs: 15_000,
    },
  );

  const frames = [];
  const reader = result.messages.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value.type === 'flight') {
      frames.push({ encoding: value.encoding || 'utf8', data: value.data });
    } else if (value.type === 'error') {
      throw new Error(value.message || 'RSC Service Producer error');
    } else if (value.type === 'end') {
      break;
    }
  }
  return frames;
}

export function createMcpRscServer() {
  const server = new McpServer({
    name: 'mf-rsc-service-mcp-apps',
    version: '1.0.0',
  });

  const uiMeta = {
    prefersBorder: true,
    csp: {
      resourceDomains: [PRODUCER_ORIGIN],
      connectDomains: [PRODUCER_ORIGIN],
      baseUriDomains: [PRODUCER_ORIGIN],
    },
  };

  registerAppTool(
    server,
    'inspect_revenue',
    {
      title: 'Inspect Regional Revenue (MF RSC Service App)',
      description:
        'Streams an interactive React Server Component revenue analytics card via Module Federation Service App.',
      inputSchema: z.object({
        region: z.enum(['APAC', 'NA', 'EMEA']).default('APAC'),
        quarter: z.enum(['Q1', 'Q2', 'Q3', 'Q4']).default('Q4'),
      }),
      _meta: {
        ui: {
          resourceUri: RESOURCE_URI,
        },
      },
    },
    async ({ region, quarter }) => buildToolResult({ region, quarter }),
  );

  // App-only helper tool (hidden from LLM) used automatically when a cloud-hosted MCP sandbox
  // blocks direct loopback fetches to http://127.0.0.1 via Chromium Private Network Access (PNA).
  registerAppTool(
    server,
    '_mf_rsc_flight',
    {
      title: 'Internal RSC Flight Tunnel',
      description: 'App-only bridge to fetch RSC Flight frames from a local loopback producer.',
      inputSchema: z.object({
        region: z.string().optional(),
        quarter: z.string().optional(),
        refreshNonce: z.number().optional(),
      }),
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    async (args) => {
      const frames = await proxyRscFlightFrames(args);
      return {
        content: [],
        structuredContent: { frames },
      };
    },
  );

  registerAppResource(
    server,
    'MF RSC Revenue Card Shell',
    RESOURCE_URI,
    {
      description:
        'Thin Module Federation MCP Apps shell that loads and streams a remote RSC Service App without MCP server rebuilds.',
      mimeType: RESOURCE_MIME_TYPE,
      _meta: { ui: uiMeta },
    },
    async () => ({
      contents: [
        {
          uri: RESOURCE_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: readShellHtml(),
          _meta: { ui: structuredClone(uiMeta) },
        },
      ],
    }),
  );

  return server;
}
