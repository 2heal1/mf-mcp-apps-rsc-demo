import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const stdioScript = path.join(rootDir, 'packages/mcp-apps-host/bin/mcp-stdio.mjs');

const children = [];

function launch(label, cmd, args, cwd) {
  const child = spawn(cmd, args, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'production' },
  });
  children.push(child);
  child.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`[${label}] exited with code ${code}`);
    }
  });
  return child;
}

launch(
  'rsc-producer',
  process.execPath,
  ['--conditions=react-server', 'dist-server/server.mjs'],
  path.join(rootDir, 'packages/rsc-service-producer'),
);

launch(
  'mcp-host',
  process.execPath,
  ['src/server/http-server.mjs'],
  path.join(rootDir, 'packages/mcp-apps-host'),
);

setTimeout(() => {
  console.log('\n====================================================================');
  console.log('  MCP Apps × Module Federation RSC Service App Demo is ready!');
  console.log('====================================================================');
  console.log('  1) Browser Interactive Sandbox Playground:');
  console.log('     http://127.0.0.1:4340');
  console.log('\n  2) Streamable HTTP MCP Endpoint (ChatGPT / MCP Inspector):');
  console.log('     http://127.0.0.1:4340/mcp');
  console.log('\n  3) STDIO Connector JSON (Doubao Desktop / Claude Desktop / Cursor):');
  console.log(
    JSON.stringify(
      {
        mcpServers: {
          'mf-rsc-revenue': {
            command: 'node',
            args: [stdioScript],
          },
        },
      },
      null,
      2,
    ),
  );
  console.log('====================================================================\n');
}, 700);

function shutdown() {
  for (const ch of children) {
    try {
      ch.kill('SIGTERM');
    } catch {}
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
