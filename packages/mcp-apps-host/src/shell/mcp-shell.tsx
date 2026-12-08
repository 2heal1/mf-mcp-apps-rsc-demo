import * as React from 'react';
import { useMemo, useState } from 'react';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as JsxRuntime from 'react/jsx-runtime';
import { useApp } from '@modelcontextprotocol/ext-apps/react';
import { createInstance } from '@module-federation/enhanced/runtime';
import { ReactRemote } from '@module-federation/bridge-react';

interface McpShellConfig {
  producerOrigin: string;
  remoteName: string;
  expose: string;
}

function readConfig(): McpShellConfig {
  const el = document.getElementById('mf-mcp-shell-config');
  if (el?.textContent) {
    return JSON.parse(el.textContent) as McpShellConfig;
  }
  return {
    producerOrigin: 'http://127.0.0.1:4341',
    remoteName: 'rsc_analytics',
    expose: 'RevenueCard',
  };
}

const shellConfig = readConfig();

// Share the shell's single React 19 instance so the remote RSC client shell stays tiny (~4 KB)
const mfRuntime = createInstance({
  name: 'mcp_apps_mf_shell',
  remotes: [
    {
      name: shellConfig.remoteName,
      entry: `${shellConfig.producerOrigin}/mf-manifest.json`,
    },
  ],
  shared: {
    react: {
      version: React.version,
      lib: () => React,
      shareConfig: { singleton: true, requiredVersion: React.version },
    },
    'react-dom': {
      version: React.version,
      lib: () => ReactDOM,
      shareConfig: { singleton: true, requiredVersion: React.version },
    },
    'react-dom/client': {
      version: React.version,
      lib: () => ReactDOMClient,
      shareConfig: { singleton: true, requiredVersion: React.version },
    },
    'react/jsx-runtime': {
      version: React.version,
      lib: () => JsxRuntime,
      shareConfig: { singleton: true, requiredVersion: React.version },
    },
  },
  shareStrategy: 'loaded-first',
});

function McpRscCardShell() {
  const [toolPayload, setToolPayload] = useState<Record<string, unknown> | null>(
    null,
  );
  const [callCounter, setCallCounter] = useState(0);

  const { app, isConnected, error } = useApp({
    appInfo: { name: 'mf-rsc-revenue-shell', version: '1.0.0' },
    capabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
    autoResize: false,
    onAppCreated(createdApp) {
      createdApp.ontoolresult = (result) => {
        const structured = (result.structuredContent ?? {}) as Record<
          string,
          unknown
        >;
        setToolPayload(structured);
        setCallCounter((c) => c + 1);
      };
    },
  });

  const loadRemoteProvider = useMemo(
    () => () =>
      mfRuntime.loadRemote(`${shellConfig.remoteName}/${shellConfig.expose}`),
    [],
  );

  if (error) {
    return (
      <div role="alert" style={{ color: '#dc2626', padding: 12, fontSize: 13 }}>
        MCP Handshake Error: {error.message}
      </div>
    );
  }

  return (
    <div style={{ padding: '4px', fontFamily: 'system-ui, sans-serif' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '11px',
          color: '#475569',
          marginBottom: '8px',
          padding: '4px 8px',
          background: '#f1f5f9',
          borderRadius: '6px',
        }}
      >
        <span>
          MCP Sandbox Shell (<code>origin: {String(window.origin)}</code>) ·{' '}
          {isConnected ? 'JSON-RPC Connected' : 'Connecting…'}
        </span>
        <span data-testid="tool-push-count">Tool Pushes: {callCounter}</span>
      </div>

      {!toolPayload ? (
        <div
          data-testid="waiting-tool"
          style={{
            padding: '20px',
            textAlign: 'center',
            color: '#64748b',
            fontSize: '13px',
            border: '1px dashed #cbd5e1',
            borderRadius: '10px',
          }}
        >
          Waiting for MCP Host tool result (<code>inspect_revenue</code>)…
        </div>
      ) : (
        <ReactRemote
          remote={loadRemoteProvider}
          props={toolPayload}
          loading={
            <div style={{ padding: 16, fontSize: 13, color: '#475569' }}>
              Streaming remote RSC Service App over Flight…
            </div>
          }
        />
      )}

      {app && isConnected && toolPayload ? (
        <div
          style={{
            marginTop: '10px',
            display: 'flex',
            gap: '8px',
            alignItems: 'center',
            fontSize: '11.5px',
            color: '#64748b',
          }}
        >
          <span>In-card MCP Tool Call (via Host JSON-RPC):</span>
          {(['APAC', 'NA', 'EMEA'] as const).map((reg) => (
            <button
              key={reg}
              type="button"
              data-testid={`in-card-region-${reg}`}
              onClick={async () => {
                const res = await app.callServerTool({
                  name: 'inspect_revenue',
                  arguments: { region: reg, quarter: 'Q4' },
                });
                if (res.structuredContent) {
                  setToolPayload(res.structuredContent as Record<string, unknown>);
                  setCallCounter((c) => c + 1);
                }
              }}
              style={{
                padding: '3px 9px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                cursor: 'pointer',
                fontSize: '11px',
                fontWeight: 600,
              }}
            >
              Switch to {reg}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const rootEl = document.getElementById('root')!;
ReactDOMClient.createRoot(rootEl).render(<McpRscCardShell />);
