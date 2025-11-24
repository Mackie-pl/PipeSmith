// Global type declarations for the entire application
declare global {
	// Backend runtime compatibility - Bun global
	const Bun: {
		file: (path: string) => {
			json: () => Promise<any>;
			text: () => Promise<string>;
			arrayBuffer: () => Promise<ArrayBuffer>;
		};
		[key: string]: any;
	};

	// Declare custom global properties for testing
	var jestHelper: {
		mockFetch: (mockData: any) => jest.Mock;
		mockFetchError: (err?: any) => jest.Mock;
		getLastCall: () => { url: string; req: RequestInit };
	};

	// const Buffer: {
	// 	from: (
	// 		arg: string | number[] | Uint8Array | ArrayLike<number>,
	// 	) => Buffer;
	// 	[key: string]: any;
	// };

	// const process: {
	// 	env: {
	// 		[key: string]: string;
	// 	};
	// 	[key: string]: any;
	// };
}

// This export makes this file a module
export {};
