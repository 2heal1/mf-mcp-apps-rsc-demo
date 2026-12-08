import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsPath = path.resolve(__dirname, '../dist-shell/shell.js');
const htmlPath = path.resolve(__dirname, '../dist-shell/shell.html');

const producerOrigin = (
  process.env.PRODUCER_ORIGIN || 'http://127.0.0.1:4341'
).replace(/\/+$/, '');

const jsCode = fs.readFileSync(jsPath, 'utf8');
// Escape `</script` inside inline bundle so HTML parser never terminates early
const safeJs = jsCode.replace(/<\/script/gi, '<\\/script');

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>MF × RSC Service App MCP Shell</title>
  <style>html,body{margin:0;padding:0;background:transparent;}</style>
</head>
<body>
  <div id="root"></div>
  <script id="mf-mcp-shell-config" type="application/json">${JSON.stringify({
    producerOrigin,
    remoteName: 'rsc_analytics',
    expose: 'RevenueCard',
  })}</script>
  <script>${safeJs}</script>
</body>
</html>`;

fs.writeFileSync(htmlPath, html, 'utf8');
console.log(`[build:shell] Generated self-contained MCP MF Shell HTML (${(html.length / 1024).toFixed(1)} KB) -> ${htmlPath}`);
