#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { createMcpRscServer } from '../src/server/mcp-factory.mjs';

const server = createMcpRscServer();
const transport = new StdioServerTransport();
await server.connect(transport);
