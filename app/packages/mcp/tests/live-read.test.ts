import { expect, test } from 'bun:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { resolve } from 'node:path';

// Opt-in, read-only verification against existing runs; never invokes a provider.
test.skipIf(!process.env.PIPESMITH_TEST_SCENARIO_ID)('live MCP comparison/status/results agree', async () => {
  const client = new Client({ name: 'pipesmith-live-read-test', version: '1' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ['run', resolve(import.meta.dir, '../src/index.ts')], env: process.env as Record<string, string>, stderr: 'pipe' }));
  try {
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args });
      expect(result.isError, JSON.stringify(result)).not.toBe(true);
      return result.structuredContent as any;
    };
    const comparison = await call('compare_runs', { scenarioId: Number(process.env.PIPESMITH_TEST_SCENARIO_ID) });
    expect(comparison.runs.length).toBeGreaterThan(0);
    for (const run of comparison.runs) {
      const status = await call('get_run_status', { runId: run.id });
      expect(status.stats.totalCostNano).toBe(run.totalCostNano);
      const results = await call('get_run_results', { runId: run.id, pageSize: 100 });
      expect(JSON.stringify(results)).not.toContain('llmRequest');
      expect(JSON.stringify(results)).not.toContain('inputData');
      if (results.nextPage === null) expect(results.examples.reduce((sum: bigint, e: any) => sum + BigInt(e.totalCostNano), 0n).toString()).toBe(run.totalCostNano);
      console.log(JSON.stringify({ runId: run.id, costNano: run.totalCostNano, executionFailures: run.executionFailedExamples, groundTruthMismatches: run.groundTruthMismatchExamples, responseBytes: Buffer.byteLength(JSON.stringify(results)) }));
    }
  } finally { await client.close(); }
});
