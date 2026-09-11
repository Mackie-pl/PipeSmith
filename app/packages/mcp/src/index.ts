#!/usr/bin/env bun
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createApiClient } from "./client";
import { createServer } from "./server";

try {
  const server = createServer(await createApiClient());
  await server.connect(new StdioServerTransport());
} catch (error) {
  // stdout belongs exclusively to MCP JSON-RPC messages.
  console.error(error instanceof Error ? error.message : "Failed to start PipeSmith MCP server.");
  process.exitCode = 1;
}
