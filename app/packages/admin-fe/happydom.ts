import { GlobalRegistrator } from '@happy-dom/global-registrator';
import 'zone.js';

import { TestBed } from '@angular/core/testing';
import {
	BrowserDynamicTestingModule,
	platformBrowserDynamicTesting,
} from '@angular/platform-browser-dynamic/testing';

TestBed.initTestEnvironment(
	BrowserDynamicTestingModule,
	platformBrowserDynamicTesting(),
);
GlobalRegistrator.register();

class MockWebSocket {
	static instances: MockWebSocket[] = [];
	static resetInstances() {
		MockWebSocket.instances = [];
	}

	onopen: ((ev: Event) => any) | null = null;
	onmessage: ((ev: MessageEvent) => any) | null = null;
	onerror: ((ev: Event) => any) | null = null;
	onclose: ((ev: CloseEvent) => any) | null = null;

	constructor(public url: string) {
		MockWebSocket.instances.push(this);
	}

	send(data: string) {}
	close() {}
}

global.WebSocket = MockWebSocket as any;

// Mock fetch with complete Response object
global.fetch = jest.fn(() => {
	const mockResponse = {
		ok: true,
		json: () => Promise.resolve({}),
		text: () => Promise.resolve(''),
		status: 200,
		statusText: 'OK',
		headers: new Headers(),
		clone: function () {
			return { ...this };
		},
	};
	return Promise.resolve(mockResponse as Response);
});

global.jestHelper = {
	mockFetch: (mockData: any) =>
		(global.fetch as jest.Mock).mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () => Promise.resolve(mockData),
			headers: new Headers(),
			text: () => Promise.resolve(JSON.stringify(mockData)),
		} as Response),
	mockFetchError: (err: any = { error: 'Internal Server Error' }) =>
		(global.fetch as jest.Mock).mockResolvedValueOnce({
			ok: false,
			status: 500,
			json: () => Promise.resolve(err),
			headers: new Headers(),
			text: () => Promise.resolve(JSON.stringify(err)),
		} as Response),
	getLastCall: () => {
		const calls = (global.fetch as jest.Mock).mock.calls;
		if (calls.length === 0) {
			throw new Error('No fetch calls have been made yet');
		}
		const [url, req] = calls.at(-1) as [string, RequestInit];
		return { url, req };
	},
};
