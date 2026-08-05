import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';

/**
 * Tracing is opt-in.
 *
 * Set OTEL_EXPORTER_OTLP_TRACES_ENDPOINT to enable it, e.g.
 *   http://signoz:4318/v1/traces    (inside docker-compose)
 *   http://localhost:4318/v1/traces (collector running on the host)
 *
 * This used to be hardcoded to `http://signoz:4317/v1/traces`, which only
 * resolves inside the compose network - running the backend natively meant the
 * exporter retried against an unresolvable host forever. Note that 4318 is the
 * OTLP *HTTP* port; 4317 is gRPC and does not match this exporter.
 */
const endpoint = process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT?.trim();

if (endpoint) {
  const sdk = new NodeSDK({
    traceExporter: new OTLPTraceExporter({ url: endpoint }),
    instrumentations: [getNodeAutoInstrumentations()]
  });

  sdk.start();
  console.log(`OpenTelemetry tracing enabled -> ${endpoint}`);

  const shutdown = () => {
    sdk
      .shutdown()
      .catch((err) => console.error('Error shutting down OTel SDK', err))
      .finally(() => process.exit(0));
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
} else {
  console.log(
    'OpenTelemetry tracing disabled (set OTEL_EXPORTER_OTLP_TRACES_ENDPOINT to enable)'
  );
}
