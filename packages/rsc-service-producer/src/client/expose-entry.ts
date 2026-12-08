// IMPORTANT: Strictly `import type` — zero server implementation or DB secrets enter the client bundle!
import type { RevenueCardProps } from '../server/RevenueCardServer';
import { createRoot, hydrateRoot } from 'react-dom/client';
// @ts-expect-error react-server-dom-rspack ships runtime exports without standalone .d.ts
import { createFromReadableStream } from 'react-server-dom-rspack/client.browser';
import { createBridgeRscClientComponent } from '@module-federation/bridge-react/rsc-client';
import { fetchBridgeService } from '@module-federation/bridge-react/service-edge';
import * as ScratchpadModule from './AnalystScratchpad';

// Register client reference module in a local map + Rspack cache so Flight stream resolves `'use client'` islands cleanly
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

const PRODUCER_ORIGIN =
  process.env.PRODUCER_ORIGIN || 'http://127.0.0.1:4341';
const SERVICE_ENDPOINT = `${PRODUCER_ORIGIN}/_mf/service/RevenueCard`;

let seq = 0;

export default createBridgeRscClientComponent<RevenueCardProps>({
  decodeRscStream: (stream: ReadableStream<Uint8Array>) =>
    createFromReadableStream(stream),
  hydrateRoot: (container, children, options) =>
    hydrateRoot(container as Element, children, options),
  createRoot: (container, options) =>
    createRoot(container as Element, options),
  // Custom Flight transport enables opaque `null`-origin MCP Apps sandboxes (`sandbox="allow-scripts"`)
  // to stream Flight updates directly from the CSP-allowlisted Service App endpoint over CORS.
  async fetchFlight(info, signal) {
    const rawProps = ((info as Record<string, any>).props ?? info) as Record<
      string,
      unknown
    >;
    const cleanProps: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawProps)) {
      if (
        k !== 'dom' &&
        k !== 'basename' &&
        k !== 'memoryRoute' &&
        k !== 'moduleName' &&
        k !== 'service' &&
        typeof v !== 'function'
      ) {
        cleanProps[k] = v;
      }
    }

    const result = await fetchBridgeService(
      {
        instanceId: `mcp-rsc-${++seq}`,
        identifierPrefix: 'mcp-rsc',
        url: 'https://mcp-sandbox.local/card',
        moduleName: 'rsc_analytics/RevenueCard',
        acceptMode: 'flight',
        props: cleanProps,
        signal,
      },
      {
        url: SERVICE_ENDPOINT,
        timeoutMs: 15_000,
      },
    );

    const encoder = new TextEncoder();
    const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
    const reader = result.messages.getReader();

    const flight = new ReadableStream<Uint8Array>({
      async pull(controller) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            controller.close();
            return;
          }
          if (value.type === 'flight') {
            if (value.encoding === 'base64') {
              const bin = atob(value.data);
              const bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              controller.enqueue(bytes);
            } else {
              controller.enqueue(encoder.encode(value.data));
            }
            return;
          }
          if (value.type === 'error') {
            controller.error(new Error(value.message || 'RSC Service error'));
            return;
          }
          if (value.type === 'end') {
            controller.close();
            return;
          }
        }
      },
      cancel(reason) {
        result.abort(reason);
        return reader.cancel(reason);
      },
    });

    void decoder;
    return { flight, abort: result.abort };
  },
});
