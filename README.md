# MCP Apps × Module Federation RSC Service App Demo

End-to-end reference project demonstrating how to load a **Module Federation React Server Components (RSC) Service App** inside **MCP Apps** ([SEP-1865](https://github.com/modelcontextprotocol/ext-apps) `ui://` sandboxed iframes)—compatible with **Doubao Desktop (豆包桌面端)**, **ChatGPT**, **Claude Desktop**, **MCP Inspector**, and any browser via the built-in interactive `AppBridge` host playground.

## Why Load an RSC Service App Inside MCP Apps?

Traditional MCP Apps bundle the entire React UI and its libraries into a monolithic inline HTML blob returned by `resources/read`. Once cards grow beyond simple widgets, teams hit three walls—all solved by pairing a thin **Module Federation MCP Shell** with a standalone **RSC Service App**:

1. **Decoupled UI Iteration (0 MCP Server Restarts)**: The MCP Server registers a tiny, unchanging MF Shell (`ui://mf-rsc/revenue-card.html`). Whenever your UI squad or AI Agent ships a new remote version (`v1` → `v2`), the MCP Server needs **zero rebuilds and zero restarts**—active STDIO/HTTP sessions stay connected and immediately render the updated UI.
2. **Minimal Sandbox Bundle & Stateful Streaming**: Heavy data formatting, SQL aggregation, and server dependencies stay 100% on the **RSC Service App** server (`0 KB` in the iframe bundle). Inside the `sandbox="allow-scripts"` (`origin === "null"`) iframe, `/rsc-client` streams lightweight `acceptMode: 'flight'` frames and reconciles updates via `React.startTransition`—**preserving local `'use client'` input state** across consecutive MCP tool calls.
3. **Compile-Time Zero Server Leakage + Strict CSP**: The MF browser expose references the Server Component strictly via `import type` (verified at build time by `pnpm verify:zero-leak`). All database credentials stay behind a single CSP-allowlisted Service App origin (`_meta.ui.csp.connectDomains`).

---

## Architecture

```text
┌──────────────────────────────────────────────────────────┐
│ AI Host (Doubao / ChatGPT / Claude / Built-in Playground)│
│  ├─ Calls MCP tool `inspect_revenue({ region, quarter })`│
│  ├─ Renders `ui://mf-rsc/revenue-card.html` in           │
│  │   <iframe sandbox="allow-scripts"> (origin: "null")   │
│  └─ Pushes `structuredContent` over JSON-RPC postMessage │
└───────────────────────────┬──────────────────────────────┘
                            │  1. Load mf-manifest.json & thin client shell
                            │  2. POST /_mf/service/RevenueCard (acceptMode: "flight")
                            ▼
┌──────────────────────────────────────────────────────────┐
│ Standalone RSC Service App Producer (:4341)              │
│  ├─ `@module-federation/bridge-react/rsc-server`         │
│  ├─ `@module-federation/bridge-react/service-edge`       │
│  ├─ Executes async Server Component + DB secret + SQL    │
│  ├─ Streams `<Suspense>` cohort breakdown over Flight    │
│  └─ Hydrates `'use client'` <AnalystScratchpad /> island │
└──────────────────────────────────────────────────────────┘
```

| Package | Port | Responsibility |
| :--- | :--- | :--- |
| `packages/rsc-service-producer` | `4341` | Exposes `./RevenueCard` via Module Federation (`import type` zero-leak browser wrapper) and serves `POST /_mf/service/RevenueCard` (`createBridgeRscServerComponent` + `createBridgeServiceHandler`) |
| `packages/mcp-apps-host` | `4340` | Official `@modelcontextprotocol/server` + `@modelcontextprotocol/ext-apps` server exposing STDIO, Streamable HTTP (`/mcp`), and an interactive browser `AppBridge` Host Playground (`/`) |

---

## Quick Start

```bash
pnpm install
pnpm dev
```

This builds both packages, runs the automated **zero server-code leakage check** (`pnpm verify:zero-leak`), and starts both servers:

### 1. Try Immediately in Your Browser (`http://127.0.0.1:4340`)

Open **http://127.0.0.1:4340** to use the built-in **MCP Apps Host Simulator** (powered by official `@modelcontextprotocol/ext-apps/app-bridge` and a real `<iframe sandbox="allow-scripts">`):

1. **Verify `<Suspense>` Flight Streaming**: Watch the APAC KPI header arrive first while the regional cohort SQL table streams in 160 ms later over the same Flight connection.
2. **Verify Preserved Client State**: Type an approval note (e.g., `VIP20`) or click **Pin Insight** inside the `'use client'` scratchpad inside the iframe, then click **EMEA** or **NA** on the left host panel (or click **Switch to EMEA** inside the card via `app.callServerTool`). Notice the Server Component metrics update in place while your `VIP20` input stays intact.
3. **Verify Zero-Restart UI Upgrades**: Click **Producer V2** in the left panel to hot-switch the remote RSC Service App from `v1` to `v2` (adding a Gross Margin KPI card and AI Forecast column) **without rebuilding or restarting the MCP Server**.

### 2. Connect to Doubao Desktop (豆包) / Claude Desktop / Cursor (STDIO)

Keep `pnpm dev` (or `pnpm --filter @demo/rsc-service-producer start`) running so the remote RSC Service App is reachable on `http://127.0.0.1:4341`, and add the STDIO server printed in your terminal:

```json
{
  "mcpServers": {
    "mf-rsc-revenue": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/mf-mcp-apps-rsc-demo/packages/mcp-apps-host/bin/mcp-stdio.mjs"]
    }
  }
}
```

Then ask the assistant: *"Inspect Q4 revenue for APAC"* (calls `inspect_revenue`).

### 3. Connect via Streamable HTTP MCP (ChatGPT / MCP Inspector)

Point your Streamable HTTP MCP client or `@modelcontextprotocol/inspector` to:

```text
http://127.0.0.1:4340/mcp
```

---

## Related Demos & Documentation

- [Module Federation Framework Adapter: RSC Service App](https://module-federation.io/guide/bridge/react/framework-adapter/rsc-service-app.html)
- [Edge RSC Service App Demo on Cloudflare Workers (`2heal1/mf-rsc-service-demo`)](https://github.com/2heal1/mf-rsc-service-demo)
- [Dynamic Application Discovery Demo (`2heal1/app-federation-demo`)](https://github.com/2heal1/app-federation-demo)
