# Phase 1: Scalable Pipeline Execution System

This document outlines the implementation of Phase 1 of the scalable pipeline execution system for the PipeSmith application.

## Architecture Overview

The execution system follows a clean, type-safe architecture designed for MVP deployment with future scalability in mind:

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   Experiments   │───▶│   Orchestrator   │───▶│    Handlers     │
│   Controller    │    │                  │    │                 │
└─────────────────┘    └──────────────────┘    └─────────────────┘
         │                       │                       │
         │                       ▼                       │
         │              ┌──────────────────┐             │
         │              │   ExecutionPlan  │             │
         │              │   (Topological   │             │
         │              │    Sorting)      │             │
         │              └──────────────────┘             │
         │                       │                       │
         ▼                       ▼                       ▼
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   RunStep       │    │   Dependencies   │    │   Rate Limits   │
│   Queue         │    │   Resolution     │    │   & Retries     │
└─────────────────┘    └──────────────────┘    └─────────────────┘
```

## Core Components

### 1. Type System (`types.ts`)

- **ExecutionContext**: Runtime context for handlers
- **HandlerInput/Output**: Standardized I/O interfaces
- **ExecutionPlan**: Topologically sorted execution layers
- **ExecutionStats**: Monitoring and metrics

### 2. Handler System (`handlers/`)

- **BaseHandler**: Abstract base class with common functionality
- **InputHandler**: Pipeline entry point, processes Example data
- **OutputHandler**: Pipeline exit point, validates final results
- **LLMHandler**: Large Language Model processing with OpenAI-compatible APIs, including multimodal input (images and PDFs attached to the Example)
- **VisionHandler**: reserved for traditional ML vision models (classifiers, detectors, dedicated OCR) - not implemented yet
- **APIHandler**: External API integration with retry logic
- **ScriptHandler**: Disabled for MVP security (placeholder for future sandboxing)

### 3. Execution Orchestrator (`orchestrator.ts`)

- **Dependency Resolution**: Topological sorting for DAG execution
- **Queue Management**: Postgres-based queue using RunStep status
- **Concurrency Control**: Per-provider rate limiting
- **Error Handling**: Comprehensive retry and failure management
- **Monitoring**: Real-time execution statistics

### 4. Service Layer (`service.ts`)

- **Experiment Management**: CRUD operations with execution integration
- **Run Lifecycle**: Start, monitor, cancel experiment runs
- **Statistics**: Real-time execution metrics and status

## Key Features Implemented

### ✅ Type Safety

- Comprehensive TypeScript interfaces
- Strict type checking for all handler inputs/outputs
- Schema validation for pipeline steps

### ✅ Dependency Resolution

- Topological sorting for DAG execution
- Automatic dependency waiting
- Parallel execution within layers

### ✅ Queue-Based Execution

- Postgres-backed queue using RunStep table
- Distributed worker support with locking
- Automatic retry with exponential backoff

### ✅ Handler Plugin System

- Clean interface for all step types
- Extensible architecture for new handlers
- Configuration validation per handler type

### ✅ Rate Limiting & Concurrency

- Per-provider token bucket rate limiting
- Configurable concurrency limits
- Request queuing and throttling

### ✅ Error Handling & Monitoring

- Comprehensive error capture and logging
- Real-time execution statistics
- Cancellation support with cleanup

## API Endpoints

### Experiment Management

- `GET /experiments` - List all experiments
- `GET /experiments/:id` - Get experiment details
- `POST /experiments` - Create new experiment
- `DELETE /experiments/:id` - Delete experiment

### Execution Control

- `POST /experiments/:id/run` - Start experiment execution
- `POST /experiments/create-and-run` - Create and immediately run
- `POST /experiments/runs/:runId/cancel` - Cancel running experiment

### Monitoring

- `GET /experiments/:id/runs` - Get experiment run history
- `GET /experiments/:id/stats` - Get latest execution statistics
- `GET /experiments/runs/:runId/status` - Get detailed run status

## Database Schema Integration

The system leverages the existing Prisma schema with these key models:

- **Experiment**: Links Scenario (dataset) + PipelineVersion + configuration
- **Run**: Execution instance with status tracking
- **RunStep**: Individual step execution with metrics and outputs
- **Asset**: File artifacts from step execution

## Handler Configuration Examples

### LLM Handler

```json
{
	"systemPrompt": "You are a helpful AI assistant.",
	"promptTemplate": "Process this data: {{text}}",
	"temperature": 0.7,
	"maxTokens": 1000,
	"structuredOutput": false
}
```

#### LLM Handler with images / PDFs

Images and PDFs uploaded to an Example are sent on the same chat request as
multimodal content parts (`image_url` for images, `file` for PDFs). This is the
standard path for "LLM vision" - the VISION handler type is something else.

```json
{
	"systemPrompt": "Analyze the provided images.",
	"promptTemplate": "What do you see in this image? {{text}}",
	"temperature": 0.5,
	"maxTokens": 1500,
	"attachFiles": "auto",
	"imageDetail": "high"
}
```

- `attachFiles`: `auto` (default, send every supported file the model accepts),
  `none`, `images`, or `documents`.
- `imageDetail`: `auto` (default), `low` or `high`.
- Files the model cannot take (per its declared input modalities) are skipped
  and reported in the step logs instead of failing the request.

### Vision Handler

Reserved for traditional ML vision models (image classifiers, object detectors,
dedicated OCR engines). Not implemented yet, and not registered in the handler
registry - use the LLM handler for multimodal LLM input.

### API Handler

```json
{
	"url": "https://api.example.com/process",
	"method": "POST",
	"headers": {
		"Authorization": "Bearer {{token}}"
	},
	"requestMapping": "{{input}}",
	"responseMapping": "{{response.data}}",
	"timeout": 30000,
	"retries": 2
}
```

## Execution Flow

1. **Experiment Creation**: User creates experiment linking scenario + pipeline version
2. **Execution Start**: Orchestrator creates execution plan with topological sorting
3. **RunStep Creation**: All step/example combinations become RunStep records
4. **Layer Execution**: Steps execute in dependency order, parallel within layers
5. **Handler Invocation**: Each RunStep invokes appropriate handler with context
6. **Result Storage**: Outputs, metrics, and assets stored in database
7. **Completion**: Run marked complete when all steps finish

## Security Considerations

- **Script Handler Disabled**: No arbitrary code execution in MVP
- **API Validation**: Strict input/output schema validation
- **Rate Limiting**: Prevents provider API abuse
- **Cancellation**: Graceful termination with cleanup
- **Error Isolation**: Step failures don't crash entire run

## Performance Characteristics

- **Horizontal Scaling**: Multiple worker processes supported
- **Efficient Queuing**: Postgres-based with SELECT FOR UPDATE SKIP LOCKED
- **Memory Efficient**: Streaming execution, no large in-memory graphs
- **Concurrent Execution**: Parallel step execution within dependency layers

## Future Enhancements (Post-MVP)

- **Redis Queue**: Replace Postgres queue for higher throughput
- **Sandboxed Scripts**: Secure script execution environment
- **Caching Layer**: Step output caching for faster re-runs
- **Advanced Monitoring**: Distributed tracing and metrics
- **Auto-scaling**: Dynamic worker scaling based on queue depth

## Usage Example

```typescript
// Create experiment
const experiment = await ExperimentsService.addItem({
	name: "Document Analysis Pipeline",
	scenarioId: 1,
	pipelineId: 2,
	pipelineVersionId: 3,
	exampleSelector: { limit: 100 },
	paramOverrides: { temperature: 0.5 },
});

// Start execution
const execution = await ExperimentsService.startExecution(experiment.item.id);

// Monitor progress
const stats = await ExperimentsService.getExecutionStats(experiment.item.id);
console.log(
	`Progress: ${stats.stats.completedSteps}/${stats.stats.totalSteps}`,
);

// Cancel if needed
await ExperimentsService.cancelExecution(execution.runId);
```

This Phase 1 implementation provides a solid foundation for scalable pipeline execution while maintaining type safety and following ElysiaJS best practices.
