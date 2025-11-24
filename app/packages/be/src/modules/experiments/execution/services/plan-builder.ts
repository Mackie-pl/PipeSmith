import { ExecutionLayer, ExecutionPlan } from "../types/types";
import type { RunWithExperiment } from "./run-service";
import { stepsSnapshotParser } from "../helpers/parsers/steps-snapshot.parser";

/**
 * Create execution plan with topological sorting
 */
export async function createExecutionPlan(
	run: RunWithExperiment,
	noParallel = false,
): Promise<ExecutionPlan> {
	const stepsObj = stepsSnapshotParser(run.experiment.pipelineVersion.steps);

	if (!stepsObj) {
		throw new Error("Steps not found");
	}
	const pipelineSteps = stepsObj.steps;
	const examples = run.experiment.scenario.examples;

	// Build dependency graph
	// const stepMap = new Map(
	// 	pipelineSteps.map((step: any) => [step.id, step]),
	// );
	const dependencyGraph = new Map<number, number[]>();

	for (const step of pipelineSteps) {
		const dependencies = step.dependsOn.map((dep) => dep.id);
		dependencyGraph.set(step.id, dependencies);
	}

	// Perform topological sort to create execution layers
	const layers = topologicalSort(dependencyGraph);

	// Create execution plan
	const executionLayers: ExecutionLayer[] = [];
	let layerIndex = 0;

	const simultaneousExamples = noParallel ? 1 : examples.length;
	for (let i = 0; i < examples.length / simultaneousExamples; i++) {
		for (const layerSteps of layers) {
			const layerTasks: ExecutionLayer["steps"] = [];

			for (const stepId of layerSteps) {
				for (const example of examples.slice(
					i * simultaneousExamples,
					(i + 1) * simultaneousExamples,
				)) {
					layerTasks.push({
						stepId,
						exampleId: example.id,
						runStepId: 0, // Will be filled when RunStep records are created
						dependencies: dependencyGraph.get(stepId) ?? [],
					});
				}
			}

			executionLayers.push({
				layer: layerIndex++,
				steps: layerTasks,
			});
		}
	}

	return {
		runId: run.id,
		experimentId: run.experimentId,
		layers: executionLayers,
		totalSteps: pipelineSteps.length * examples.length,
		examples: examples.map((ex) => ({
			id: ex.id,
			inputData: ex.inputData,
			expectedOutput: ex.expectedOutput,
			metadata: ex.metadata,
		})),
	};
}

/**
 * Topological sort for dependency resolution
 */
function topologicalSort(dependencyGraph: Map<number, number[]>): number[][] {
	const layers: number[][] = [];
	const visited = new Set<number>();

	// Build reverse adjacency: dep -> [nodes that depend on dep]
	const reverseGraph = new Map<number, number[]>();
	const inDegree = new Map<number, number>();

	// Initialize in-degree as the number of dependencies for each node
	for (const [node, deps] of dependencyGraph) {
		inDegree.set(node, deps?.length ?? 0);
		// Ensure reverseGraph has entries for all nodes
		if (!reverseGraph.has(node)) reverseGraph.set(node, []);
		for (const dep of deps || []) {
			if (!reverseGraph.has(dep)) reverseGraph.set(dep, []);
			reverseGraph.get(dep)!.push(node); // dep -> node
		}
	}

	// Initialize queue with all nodes with in-degree 0
	let queue: number[] = [];
	for (const [node, degree] of inDegree) {
		if (degree === 0) queue.push(node);
	}

	// Process nodes layer-by-layer (Kahn's algorithm)
	while (queue.length > 0) {
		const currentLayer: number[] = [];
		const nextQueue: number[] = [];

		for (const node of queue) {
			if (visited.has(node)) continue;
			visited.add(node);
			currentLayer.push(node);

			for (const dependent of reverseGraph.get(node) || []) {
				const newDegree = (inDegree.get(dependent) || 0) - 1;
				inDegree.set(dependent, newDegree);
				if (newDegree === 0) nextQueue.push(dependent);
			}
		}

		if (currentLayer.length === 0) break;
		layers.push(currentLayer);
		queue = nextQueue;
	}

	// If not all nodes were visited, there's a cycle
	if (visited.size !== dependencyGraph.size) {
		throw new Error("Circular dependency detected in pipeline");
	}

	return layers;
}
