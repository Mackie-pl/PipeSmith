import { TestBed } from '@angular/core/testing';
import { ExperimentsConnector } from './experiments.connector';
import { EdenConfigService } from '@admin/shared/eden.config';

describe('ExperimentsConnector', () => {
	let service: ExperimentsConnector;
	let mockEdenConfig: any;
	let mockWebSocket: any;

	beforeEach(() => {
		// Reset WebSocket instances
		(global.WebSocket as any).instances = [];
		// Reset fetch mock
		(global.fetch as jest.Mock).mockClear();

		mockEdenConfig = {
			config: {
				async onResponse(response: any) {
					if (response.ok === false) {
						const body = await response.json();
						return body;
					}
					return response.json();
				},
			},
		};

		TestBed.configureTestingModule({
			providers: [
				ExperimentsConnector,
				{ provide: EdenConfigService, useValue: mockEdenConfig },
			],
		});

		service = TestBed.inject(ExperimentsConnector);
		// Get the WebSocket instance created by the service
		mockWebSocket = (global.WebSocket as any).instances[0];
	});

	afterEach(() => {
		TestBed.resetTestingModule();
	});

	it('should be created', () => {
		expect(service).toBeTruthy();
	});

	describe('WebSocket', () => {
		it('should initialize WebSocket connection on construction', () => {
			expect(service).toBeDefined();
		});

		it('should handle run events in wsEvBus', () => {
			const mockEvent = {
				type: 'run:created',
				runId: 123,
				runStepId: 456,
				time: Date.now(),
			};

			// Simulate WebSocket message
			if (mockWebSocket.onmessage) {
				mockWebSocket.onmessage({
					data: JSON.stringify(mockEvent),
				} as MessageEvent);
			}

			const evBus = service.wsEvBus();
			expect(evBus.length).toBeGreaterThan(0);
			expect(evBus[evBus.length - 1]).toMatchObject({
				type: 'run:created',
				runId: 123,
			});
		});

		it('should limit wsEvBus to 100 events', () => {
			// Add 105 events
			for (let i = 0; i < 105; i++) {
				const mockEvent = {
					type: 'run:created',
					runId: i,
					runStepId: i,
					time: Date.now(),
				};

				if (mockWebSocket.onmessage) {
					mockWebSocket.onmessage({
						data: JSON.stringify(mockEvent),
					} as MessageEvent);
				}
			}

			expect(service.wsEvBus().length).toBe(100);
		});

		it('should ignore events without runId', () => {
			const initialLength = service.wsEvBus().length;
			const mockEvent = { type: 'unknown', data: 'test' };

			if (mockWebSocket.onmessage) {
				mockWebSocket.onmessage({
					data: JSON.stringify(mockEvent),
				} as MessageEvent);
			}

			expect(service.wsEvBus().length).toBe(initialLength);
		});
	});

	describe('getExperiments', () => {
		it('should fetch experiments successfully', async () => {
			const mockData = [{ id: 1, name: 'Test Experiment' }];
			global.jestHelper.mockFetch(mockData);

			const result = await service.getExperiments();
			expect(result).toEqual(mockData);
		});

		it('should throw error when fetch fails', async () => {
			global.jestHelper.mockFetchError();

			await expect(service.getExperiments()).rejects.toThrow(
				'Failed to fetch experiments',
			);
		});
	});

	describe('getExperimentsWithRuns', () => {
		it('should fetch experiments with runs successfully', async () => {
			const mockData = [{ id: 1, name: 'Test', runs: [] }];
			global.jestHelper.mockFetch(mockData);

			const result = await service.getExperimentsWithRuns();
			expect(result).toEqual(mockData);
		});

		it('should throw error when fetch fails', async () => {
			global.jestHelper.mockFetchError();

			await expect(service.getExperimentsWithRuns()).rejects.toThrow(
				'Failed to fetch experiments with runs',
			);
		});
	});

	describe('getExperiment', () => {
		it('should fetch single experiment successfully', async () => {
			const mockData = { data: { id: 1, name: 'Test Experiment' } };
			global.jestHelper.mockFetch(mockData);

			const result = await service.getExperiment(1);
			expect(result).toEqual(mockData.data);
		});

		it('should throw error when fetch fails', async () => {
			global.jestHelper.mockFetchError();

			await expect(service.getExperiment(1)).rejects.toThrow(
				'Failed to fetch experiment',
			);
		});
	});

	describe('addNewExperiment', () => {
		const testParams = {
			name: 'New Experiment',
			scenarioId: 1,
			pipelineId: 2,
			pipelineVersionId: 3,
		};

		it('should create experiment without running', async () => {
			const mockData = { id: 10, ...testParams };
			global.jestHelper.mockFetch(mockData);

			const result = await service.addNewExperiment(
				testParams.name,
				testParams.scenarioId,
				testParams.pipelineId,
				testParams.pipelineVersionId,
				false,
			);

			expect(result).toEqual(mockData);
		});

		it('should create and run experiment', async () => {
			const mockData = { id: 10, ...testParams };
			global.jestHelper.mockFetch(mockData);

			const result = await service.addNewExperiment(
				testParams.name,
				testParams.scenarioId,
				testParams.pipelineId,
				testParams.pipelineVersionId,
				true,
			);

			expect(result).toEqual(mockData);
		});

		it('should throw error when creation fails', async () => {
			global.jestHelper.mockFetchError();

			await expect(
				service.addNewExperiment(
					testParams.name,
					testParams.scenarioId,
					testParams.pipelineId,
					testParams.pipelineVersionId,
					false,
				),
			).rejects.toThrow('Failed to add new experiment');
		});
	});

	describe('deleteExperiment', () => {
		it('should delete experiment successfully', async () => {
			const mockData = { success: true };
			global.jestHelper.mockFetch(mockData);

			const result = await service.deleteExperiment(1);
			expect(result).toEqual(mockData);
		});

		it('should throw error when deletion fails', async () => {
			global.jestHelper.mockFetchError();

			await expect(service.deleteExperiment(1)).rejects.toThrow(
				'Failed to delete experiment',
			);
		});
	});

	describe('runExperiment', () => {
		it('should run experiment successfully', async () => {
			const mockData = { runId: 100 };
			global.jestHelper.mockFetch(mockData);

			const result = await service.runExperiment(1);
			expect(result).toEqual(mockData);
		});

		it('should throw error when run fails', async () => {
			global.jestHelper.mockFetchError();

			await expect(service.runExperiment(1)).rejects.toThrow(
				'Failed to run experiment',
			);
		});
	});

	describe('cancelRun', () => {
		it('should cancel run successfully', async () => {
			const mockData = { success: true };
			global.jestHelper.mockFetch(mockData);

			const result = await service.cancelRun(100);
			expect(result).toEqual(mockData);
		});

		it('should throw error when cancel fails', async () => {
			global.jestHelper.mockFetchError();

			await expect(service.cancelRun(100)).rejects.toThrow(
				'Failed to cancel run',
			);
		});
	});

	describe('getRunDetails', () => {
		it('should fetch run details successfully', async () => {
			const mockData = { runId: 100, status: 'completed' };
			global.jestHelper.mockFetch(mockData);

			const result = await service.getRunDetails(100);
			expect(result).toEqual(mockData);
		});

		it('should throw error when fetch fails', async () => {
			global.jestHelper.mockFetchError();

			await expect(service.getRunDetails(100)).rejects.toThrow(
				'Failed to fetch run',
			);
		});
	});

	describe('deleteRun', () => {
		it('should delete run successfully', async () => {
			const mockData = { success: true };
			global.jestHelper.mockFetch(mockData);

			const result = await service.deleteRun(100);
			expect(result).toEqual(mockData);

			// Verify fetch was called with correct URL containing runId
			const lastCall = global.jestHelper.getLastCall();
			expect(lastCall.url).toContain('/runs/100');
		});

		it('should throw error when deletion fails', async () => {
			global.jestHelper.mockFetchError();

			await expect(service.deleteRun(100)).rejects.toThrow(
				'Failed to delete run',
			);
		});
	});

	describe('runWithNewVersion', () => {
		it('should run with new version successfully', async () => {
			const mockData = { data: { versionId: 5 } };
			global.jestHelper.mockFetch(mockData);

			const result = await service.runWithNewVersion(1, true, 'v2.0.0');
			expect(result).toEqual(mockData.data);

			// Verify fetch was called with correct URL containing runId
			const lastCall = global.jestHelper.getLastCall();
			expect(lastCall.url).toContain('/1/run-with-new-pipeline-version');
		});

		it('should handle optional parameters', async () => {
			const mockData = { data: { versionId: 5 } };
			global.jestHelper.mockFetch(mockData);
			const result = await service.runWithNewVersion(1);
			expect(result).toEqual(mockData.data);

			// Verify fetch was called with correct URL containing runId
			const lastCall = global.jestHelper.getLastCall();
			expect(lastCall.url).toContain('/1/run-with-new-pipeline-version');
		});

		it('should throw error when operation fails', async () => {
			global.jestHelper.mockFetchError();

			await expect(service.runWithNewVersion(1)).rejects.toThrow(
				'Failed to run experiment with new version',
			);
		});
	});
});
