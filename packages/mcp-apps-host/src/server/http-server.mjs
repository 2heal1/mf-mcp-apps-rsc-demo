import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMcpHandler } from '@modelcontextprotocol/server';
import {
  PRODUCER_ORIGIN,
  RESOURCE_URI,
  buildToolResult,
  createMcpRscServer,
  readShellHtml,
} from './mcp-factory.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const playgroundJsPath = path.resolve(
  __dirname,
  '../../dist-playground/playground.js',
);
const PORT = Number(process.env.MCP_PORT || 4340);

const mcpHttpHandler = createMcpHandler(() => createMcpRscServer(), {
  legacy: 'stateless',
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

  // 1. Official Streamable HTTP MCP endpoint (ChatGPT / MCP Inspector / HTTP MCP clients)
  if (url.pathname === '/mcp') {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
        'access-control-allow-headers': '*',
      });
      res.end();
      return;
    }
    const chunks = [];
    for await (const ch of req) chunks.push(ch);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const webReq = new Request(url.href, {
      method: req.method,
      headers: req.headers,
      ...(body && req.method !== 'GET' && req.method !== 'HEAD' ? { body } : {}),
    });
    const webRes = await mcpHttpHandler.fetch(webReq);
    const headers = { 'access-control-allow-origin': '*' };
    webRes.headers.forEach((v, k) => {
      headers[k] = v;
    });
    res.writeHead(webRes.status, headers);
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

  // 2. Helper JSON endpoints for the built-in Interactive Browser MCP Host Playground
  if (url.pathname === '/api/playground/bootstrap') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        resourceUri: RESOURCE_URI,
        producerOrigin: PRODUCER_ORIGIN,
        mcpHttpUrl: `http://127.0.0.1:${PORT}/mcp`,
        shellHtml: readShellHtml(),
      }),
    );
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/playground/call-tool') {
    const chunks = [];
    for await (const ch of req) chunks.push(ch);
    const args = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(buildToolResult(args)));
    return;
  }

  if (url.pathname === '/playground.js') {
    res.writeHead(200, {
      'content-type': 'application/javascript; charset=utf-8',
      'cache-control': 'no-store',
    });
    fs.createReadStream(playgroundJsPath).pipe(res);
    return;
  }

  // 3. Built-in Interactive Browser MCP Apps Host Simulator
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>MCP Apps × MF RSC Service App Playground</title>
  <style>html,body{margin:0;padding:0;background:#09090b;color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Inter',system-ui,sans-serif;}</style>
</head>
<body>
  <div id="playground-root"></div>
  <script src="/playground.js"></script>
</body>
</html>`);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[MCP Apps Host & Server] Playground: http://127.0.0.1:${PORT} | HTTP MCP: http://127.0.0.1:${PORT}/mcp`);
});
