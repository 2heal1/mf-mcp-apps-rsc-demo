import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/server';
import {
  registerAppTool,
  registerAppResource,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';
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

export function buildToolResult({ region = 'APAC', quarter = 'Q4', refreshNonce }) {
  return {
    content: [
      {
        type: 'text',
        text: `Opened live RSC Revenue Intelligence card for ${region} (${quarter}).`,
      },
    ],
    structuredContent: {
      region,
      quarter,
      ...(refreshNonce ? { refreshNonce } : {}),
    },
  };
}

export function createMcpRscServer() {
  const server = new McpServer({
    name: 'mf-rsc-service-mcp-apps',
    version: '1.0.0',
  });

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

  registerAppResource(
    server,
    'MF RSC Revenue Card Shell',
    RESOURCE_URI,
    {
      description:
        'Thin Module Federation MCP Apps shell that loads and streams a remote RSC Service App without MCP server rebuilds.',
      mimeType: RESOURCE_MIME_TYPE,
    },
    async () => ({
      contents: [
        {
          uri: RESOURCE_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: readShellHtml(),
          _meta: {
            ui: {
              prefersBorder: true,
              csp: {
                // Allow loading MF chunks & streaming RSC Flight frames from the standalone RSC Service Producer
                resourceDomains: [PRODUCER_ORIGIN],
                connectDomains: [PRODUCER_ORIGIN],
              },
            },
          },
        },
      ],
    }),
  );

  return server;
}
