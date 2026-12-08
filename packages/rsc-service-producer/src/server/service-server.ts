import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
// @ts-expect-error react-server-dom-rspack server Flight renderer
import { renderToReadableStream as renderFlightStream } from 'react-server-dom-rspack/server.node';
import { createBridgeRscServerComponent } from '@module-federation/bridge-react/rsc-server';
import { createBridgeServiceHandler } from '@module-federation/bridge-react/service-edge';
import RevenueCardServer, { type RevenueCardProps } from './RevenueCardServer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(__dirname, '../dist-client');
const PORT = Number(process.env.PRODUCER_PORT || 4341);

// Mutable release state so users can hot-flip v1 <-> v2 at runtime without restarting MCP Server!
let activeRelease: 'v1' | 'v2' = 'v1';

(globalThis as Record<string, unknown>).__rspack_rsc_manifest__ = {
  clientManifest: {
    './src/client/AnalystScratchpad.tsx#AnalystScratchpad': {
      id: './src/client/AnalystScratchpad.tsx',
      chunks: [],
      name: 'AnalystScratchpad',
    },
    './src/client/AnalystScratchpad.tsx': {
      id: './src/client/AnalystScratchpad.tsx',
      chunks: [],
      name: '*',
    },
  },
  moduleLoading: { prefix: '/' },
};

const RevenueCardProvider = createBridgeRscServerComponent<RevenueCardProps>({
  isService: true,
  renderRscStream(info) {
    const raw = (info.props ?? {}) as RevenueCardProps;
    const element = React.createElement(RevenueCardServer, {
      ...raw,
      producerRelease: raw.producerRelease || activeRelease,
    });
    return renderFlightStream(element) as ReadableStream<Uint8Array>;
  },
  // Pure `acceptMode: 'flight'` requests from MCP sandboxes skip decodeRscStream & renderHtmlStream automatically!
  async decodeRscStream() {
    return React.createElement('div', null, 'RSC SSR Shell');
  },
  async renderHtmlStream() {
    const encoder = new TextEncoder();
    return {
      stream: new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(encoder.encode('<div>RSC Service Shell</div>'));
          c.close();
        },
      }),
    };
  },
});

const mfManifest = JSON.parse(
  fs.readFileSync(path.join(clientDistDir, 'mf-manifest.json'), 'utf8'),
);
const rscProviderInstance = RevenueCardProvider();
const handleBridgeService = createBridgeServiceHandler({
  buildVersion: () =>
    `${mfManifest?.metaData?.buildInfo?.buildVersion || '1.0.0'}-${activeRelease}`,
  render: (info) => rscProviderInstance.renderStream!(info),
});

const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, HEAD, OPTIONS',
  'access-control-allow-headers': '*',
  'access-control-allow-private-network': 'true',
  'access-control-expose-headers': 'x-producer-release',
};

const MIME_MAP: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS);
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

  // Hot-toggle remote UI version (v1 <-> v2) without rebuilding or restarting the MCP Server
  if (url.pathname === '/admin/release') {
    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(ch as Buffer);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      if (body.release === 'v1' || body.release === 'v2') {
        activeRelease = body.release;
      }
    }
    res.writeHead(200, { ...CORS_HEADERS, 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, activeRelease }));
    return;
  }

  // WinterTC Bridge RSC Service endpoint (`acceptMode: 'flight' | 'html+flight'`)
  if (req.method === 'POST' && url.pathname === '/_mf/service/RevenueCard') {
    const chunks: Buffer[] = [];
    for await (const ch of req) chunks.push(ch as Buffer);
    const webReq = new Request(url.href, {
      method: 'POST',
      headers: req.headers as Record<string, string>,
      body: Buffer.concat(chunks),
    });
    const webRes = await handleBridgeService(webReq);
    const outHeaders: Record<string, string> = {
      ...CORS_HEADERS,
      'x-producer-release': activeRelease,
    };
    webRes.headers.forEach((v, k) => {
      outHeaders[k] = v;
    });
    res.writeHead(webRes.status, outHeaders);
    if (webRes.body) {
      const reader = webRes.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(value);
      }
    }
    res.end();
    return;
  }

  // Serve public MF static artifacts (`mf-manifest.json`, `remoteEntry.js`, chunks) with read-only CORS
  const safeRel = path.normalize(url.pathname).replace(/^(\.\.(\/|\\|$))+/, '');
  const filePath = path.join(clientDistDir, safeRel);
  if (
    filePath.startsWith(clientDistDir) &&
    fs.existsSync(filePath) &&
    fs.statSync(filePath).isFile()
  ) {
    const ext = path.extname(filePath);
    res.writeHead(200, {
      ...CORS_HEADERS,
      'content-type': MIME_MAP[ext] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  res.writeHead(200, { ...CORS_HEADERS, 'content-type': 'application/json' });
  res.end(
    JSON.stringify({
      service: 'rsc_analytics',
      activeRelease,
      manifestUrl: `http://127.0.0.1:${PORT}/mf-manifest.json`,
      serviceEndpoint: `http://127.0.0.1:${PORT}/_mf/service/RevenueCard`,
    }),
  );
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[RSC Service Producer] Listening on http://127.0.0.1:${PORT} (release=${activeRelease})`);
});
