import * as React from 'react';
import { useMemo, useState } from 'react';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as JsxRuntime from 'react/jsx-runtime';
import type { App } from '@modelcontextprotocol/ext-apps';
import { useApp } from '@modelcontextprotocol/ext-apps/react';
import { createInstance } from '@module-federation/enhanced/runtime';
import { ReactRemote } from '@module-federation/bridge-react';
import { createBridgeRscClientComponent } from '@module-federation/bridge-react/rsc-client';
// @ts-expect-error react-server-dom-rspack ships runtime exports without standalone .d.ts
import { createFromReadableStream } from 'react-server-dom-rspack/client.browser';
import * as ScratchpadModule from '../../../rsc-service-producer/src/client/AnalystScratchpad';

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

// Ensure client references resolve cleanly even when using the local PNA JSON-RPC Flight fallback
const CLIENT_MODULE_ID = './src/client/AnalystScratchpad.tsx';
const g = globalThis as Record<string, any>;
const prevRequire = g.__webpack_require__;
g.__webpack_require__ = function patchedRequire(id: string) {
  if (id === CLIENT_MODULE_ID) return ScratchpadModule;
  return prevRequire ? prevRequire(id) : {};
};
if (!g.__webpack_chunk_load__) {
  g.__webpack_chunk_load__ = () => Promise.resolve();
}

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

/**
 * Fallback RSC provider used ONLY when a cloud-hosted MCP sandbox (such as ChatGPT / Codex Desktop
 * on `https://*.web-sandbox.oaiusercontent.com`) blocks direct `http://127.0.0.1` loopback fetches
 * under Chromium Private Network Access (PNA). Tunnels the real React 19 Flight frames from the
 * local RSC Service Producer over the official MCP app-only tool `_mf_rsc_flight`.
 */
function createMcpTunnelRscProvider(app: App) {
  return createBridgeRscClientComponent<Record<string, unknown>>({
    decodeRscStream: (stream: ReadableStream<Uint8Array>) =>
      createFromReadableStream(stream),
    hydrateRoot: (container, children, options) =>
      ReactDOMClient.hydrateRoot(container as Element, children, options),
    createRoot: (container, options) =>
      ReactDOMClient.createRoot(container as Element, options),
    async fetchFlight(info, signal) {
      const raw = ((info as Record<string, any>).props ?? info) as Record<
        string,
        unknown
      >;
      const args: Record<string, unknown> = {};
      if (typeof raw.region === 'string') args.region = raw.region;
      if (typeof raw.quarter === 'string') args.quarter = raw.quarter;
      if (typeof raw.refreshNonce === 'number')
        args.refreshNonce = raw.refreshNonce;

      const res = await app.callServerTool({
        name: '_mf_rsc_flight',
        arguments: args,
      });
      if (signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const frames =
        ((res.structuredContent as Record<string, any>)?.frames as Array<{
          encoding: 'utf8' | 'base64';
          data: string;
        }>) || [];
      const encoder = new TextEncoder();
      const flight = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const frame of frames) {
            if (frame.encoding === 'base64') {
              const bin = atob(frame.data);
              const bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              controller.enqueue(bytes);
            } else {
              controller.enqueue(encoder.encode(frame.data));
            }
          }
          controller.close();
        },
      });
      return { flight };
    },
  });
}

class ShellErrorBoundary extends React.Component<
  React.PropsWithChildren,
  { error?: Error }
> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          style={{
            padding: 14,
            borderRadius: 10,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            fontSize: 12.5,
          }}
        >
          <strong>Failed to load remote RSC Service App:</strong>{' '}
          {this.state.error.message}
        </div>
      );
    }
    return this.props.children;
  }
}

function McpRscCardShell() {
  const [toolPayload, setToolPayload] = useState<Record<string, unknown> | null>(
    null,
  );
  const [callCounter, setCallCounter] = useState(0);
  const [transportMode, setTransportMode] = useState<'direct' | 'mcp-tunnel'>(
    'direct',
  );

  const { app, isConnected, error } = useApp({
    appInfo: { name: 'mf-rsc-revenue-shell', version: '1.0.0' },
    capabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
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

  const loadRemoteProvider = useMemo(() => {
    return async () => {
      try {
        const mod = await mfRuntime.loadRemote(
          `${shellConfig.remoteName}/${shellConfig.expose}`,
        );
        setTransportMode('direct');
        return mod;
      } catch (err) {
        // When hosted on public HTTPS (`*.web-sandbox.oaiusercontent.com`), Chromium PNA blocks
        // direct loopback `http://127.0.0.1` fetches. Transparently tunnel Flight via MCP JSON-RPC.
        if (app && /^http:\/\/(127\.0\.0\.1|localhost)/.test(shellConfig.producerOrigin)) {
          setTransportMode('mcp-tunnel');
          return { default: createMcpTunnelRscProvider(app) };
        }
        throw err;
      }
    };
  }, [app]);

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
          MCP Sandbox Shell (<code>origin: {String(window.origin)}</code> ·{' '}
          {transportMode === 'direct' ? 'Direct MF + Flight' : 'Local PNA Flight Tunnel'})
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
        <ShellErrorBoundary>
          <ReactRemote
            remote={loadRemoteProvider}
            props={toolPayload}
            loading={
              <div style={{ padding: 16, fontSize: 13, color: '#475569' }}>
                Streaming remote RSC Service App over Flight…
              </div>
            }
          />
        </ShellErrorBoundary>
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
