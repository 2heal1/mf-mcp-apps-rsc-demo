import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AppBridge,
  PostMessageTransport,
} from '@modelcontextprotocol/ext-apps/app-bridge';

type RegionKey = 'APAC' | 'NA' | 'EMEA';

interface BootstrapData {
  resourceUri: string;
  producerOrigin: string;
  mcpHttpUrl: string;
  shellHtml: string;
}

function PlaygroundApp() {
  const [boot, setBoot] = useState<BootstrapData | null>(null);
  const [region, setRegion] = useState<RegionKey>('APAC');
  const [quarter, setQuarter] = useState<'Q3' | 'Q4'>('Q4');
  const [producerRelease, setProducerRelease] = useState<'v1' | 'v2'>('v1');
  const [bridgeReady, setBridgeReady] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const bridgeRef = useRef<AppBridge | null>(null);

  const pushLog = (msg: string) =>
    setLogs((prev) => [`${new Date().toLocaleTimeString()} · ${msg}`, ...prev].slice(0, 12));

  useEffect(() => {
    fetch('/api/playground/bootstrap')
      .then((r) => r.json())
      .then(async (data: BootstrapData) => {
        setBoot(data);
        try {
          const r = await fetch(`${data.producerOrigin}/admin/release`).then((x) => x.json());
          if (r.activeRelease) setProducerRelease(r.activeRelease);
        } catch {}
      });
  }, []);

  const dispatchToolCall = async (
    nextRegion: RegionKey,
    nextQuarter: string,
    refreshNonce?: number,
  ) => {
    const bridge = bridgeRef.current;
    if (!bridge) return;
    const args = { region: nextRegion, quarter: nextQuarter, ...(refreshNonce ? { refreshNonce } : {}) };
    await bridge.sendToolInput({ arguments: args });
    const result = await fetch('/api/playground/call-tool', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(args),
    }).then((r) => r.json());
    await bridge.sendToolResult(result);
    pushLog(`Host -> View postMessage toolResult (${nextRegion} ${nextQuarter})`);
  };

  useEffect(() => {
    if (!boot || !iframeRef.current) return;
    const iframe = iframeRef.current;
    let cancelled = false;
    let activeTransport: PostMessageTransport | null = null;

    const connectBridge = async () => {
      if (!iframe.contentWindow) return;
      const bridge = new AppBridge(
        null,
        { name: 'MCP-Apps-Browser-Host', version: '1.0.0' },
        { serverTools: {}, logging: {} },
      );
      bridge.oncalltool = async (params) => {
        const args = (params.arguments || {}) as { region?: RegionKey; quarter?: string };
        const reg = args.region || 'APAC';
        const q = (args.quarter || 'Q4') as 'Q3' | 'Q4';
        setRegion(reg);
        setQuarter(q);
        pushLog(`View -> Host callServerTool("inspect_revenue", ${JSON.stringify(args)})`);
        return fetch('/api/playground/call-tool', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(args),
        }).then((r) => r.json());
      };
      bridge.oninitialized = () => {
        if (cancelled) return;
        setBridgeReady(true);
        pushLog('Sandboxed iframe (origin=null) completed SEP-1865 MCP handshake');
        void dispatchToolCall('APAC', 'Q4');
      };

      const transport = new PostMessageTransport(
        iframe.contentWindow,
        iframe.contentWindow,
      );
      activeTransport = transport;
      bridgeRef.current = bridge;
      await bridge.connect(transport);
    };

    void connectBridge();
    return () => {
      cancelled = true;
      void activeTransport?.close();
    };
  }, [boot]);

  const flipRemoteProducerRelease = async (next: 'v1' | 'v2') => {
    if (!boot) return;
    await fetch(`${boot.producerOrigin}/admin/release`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ release: next }),
    });
    setProducerRelease(next);
    pushLog(`Hot-switched remote RSC Service Producer to ${next.toUpperCase()} (0 MCP Server restart!)`);
    await dispatchToolCall(region, quarter, Date.now());
  };

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: '28px 24px' }}>
      <header style={{ marginBottom: 22 }}>
        <div style={{ fontSize: 12, color: '#60a5fa', fontFamily: 'monospace', fontWeight: 600 }}>
          SEP-1865 MCP APPS × MODULE FEDERATION RSC SERVICE APP
        </div>
        <h1 style={{ margin: '6px 0 8px', fontSize: 24 }}>
          Sandboxed MCP Apps Host Loading a Remote RSC Service App
        </h1>
        <p style={{ margin: 0, fontSize: 13.5, color: '#a1a1aa', lineHeight: 1.55 }}>
          Left panel simulates an AI Host (Doubao / ChatGPT / Claude Desktop) invoking{' '}
          <code>inspect_revenue</code> over official <code>AppBridge</code> JSON-RPC{' '}
          <code>postMessage</code>. Right panel is a strict{' '}
          <code>&lt;iframe sandbox=&quot;allow-scripts&quot;&gt;</code> (<code>origin === &quot;null&quot;</code>)
          streaming React 19 Flight frames from a standalone RSC Service App—with{' '}
          <b>0 server code in client bundles</b>, <b>preserved local state</b>, and{' '}
          <b>0 MCP server rebuilds when the remote UI upgrades</b>.
        </p>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 20, alignItems: 'start' }}>
        {/* Left Control Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <section style={{ padding: 16, borderRadius: 12, background: '#18181b', border: '1px solid #27272a' }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>
              1. Simulate AI Host Tool Call (<code>inspect_revenue</code>)
            </div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
              {(['APAC', 'NA', 'EMEA'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  data-testid={`host-call-${r}`}
                  disabled={!bridgeReady}
                  onClick={() => {
                    setRegion(r);
                    void dispatchToolCall(r, quarter);
                  }}
                  style={{
                    flex: 1,
                    padding: '8px 0',
                    borderRadius: 8,
                    border: region === r ? '1.5px solid #3b82f6' : '1px solid #3f3f46',
                    background: region === r ? '#172554' : '#27272a',
                    color: '#f4f4f5',
                    fontWeight: 600,
                    fontSize: 12.5,
                    cursor: bridgeReady ? 'pointer' : 'not-allowed',
                  }}
                >
                  {r}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {(['Q3', 'Q4'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  data-testid={`host-quarter-${q}`}
                  disabled={!bridgeReady}
                  onClick={() => {
                    setQuarter(q);
                    void dispatchToolCall(region, q);
                  }}
                  style={{
                    flex: 1,
                    padding: '6px 0',
                    borderRadius: 8,
                    border: quarter === q ? '1.5px solid #3b82f6' : '1px solid #3f3f46',
                    background: quarter === q ? '#1e3a8a' : '#27272a',
                    color: '#f4f4f5',
                    fontSize: 12,
                    cursor: bridgeReady ? 'pointer' : 'not-allowed',
                  }}
                >
                  Quarter: {q}
                </button>
              ))}
            </div>
          </section>

          <section style={{ padding: 16, borderRadius: 12, background: '#18181b', border: '1px solid #27272a' }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
              2. Hot-Upgrade Remote RSC UI (0 MCP Restart)
            </div>
            <p style={{ margin: '0 0 10px', fontSize: 12, color: '#a1a1aa' }}>
              Switch the remote RSC Service Producer between <b>v1</b> and <b>v2</b> (adds Gross Margin KPI + AI Forecast column) without rebuilding or restarting the MCP Server:
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              {(['v1', 'v2'] as const).map((ver) => (
                <button
                  key={ver}
                  type="button"
                  data-testid={`switch-release-${ver}`}
                  disabled={!bridgeReady}
                  onClick={() => void flipRemoteProducerRelease(ver)}
                  style={{
                    flex: 1,
                    padding: '8px 0',
                    borderRadius: 8,
                    border: producerRelease === ver ? '1.5px solid #22c55e' : '1px solid #3f3f46',
                    background: producerRelease === ver ? '#14532d' : '#27272a',
                    color: '#f4f4f5',
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: bridgeReady ? 'pointer' : 'not-allowed',
                  }}
                >
                  Producer {ver.toUpperCase()}
                </button>
              ))}
            </div>
          </section>

          <section style={{ padding: 14, borderRadius: 12, background: '#18181b', border: '1px solid #27272a' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#a1a1aa', marginBottom: 8 }}>
              JSON-RPC &amp; Flight Event Log
            </div>
            <div style={{ fontFamily: 'monospace', fontSize: 11, color: '#d4d4d8', display: 'flex', flexDirection: 'column', gap: 5 }}>
              {logs.length === 0 ? <span>Initializing sandbox…</span> : logs.map((l, idx) => <div key={idx}>{l}</div>)}
            </div>
          </section>
        </div>

        {/* Right Sandboxed MCP App Iframe */}
        <div style={{ borderRadius: 14, background: '#ffffff', padding: 12, border: '1px solid #27272a' }}>
          {boot ? (
            <iframe
              ref={iframeRef}
              data-testid="mcp-sandbox-iframe"
              title="Sandboxed MCP App View"
              sandbox="allow-scripts"
              srcDoc={boot.shellHtml}
              style={{
                width: '100%',
                minHeight: 470,
                border: 'none',
                display: 'block',
                borderRadius: 8,
                background: '#ffffff',
              }}
            />
          ) : (
            <div style={{ padding: 32, color: '#64748b' }}>Loading MCP resource shell…</div>
          )}
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById('playground-root')!).render(<PlaygroundApp />);
