import { Treaty } from '@elysiajs/eden';

import { Injectable } from '@angular/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { inject } from '@angular/core';
import { randomId } from './utils/helpers';
import type { MyError } from '@be/error-handling';

interface RequestInfo {
	id: string;
	sentAt: Date;
	path: string;
	responseHandled: boolean;
	skipErrors?: number[];
}

@Injectable({ providedIn: 'root' })
export class EdenConfigService {
	private requests = new Map<string, RequestInfo>();
	messageService = inject(NzMessageService);

	// API Base URL - modify this for different environments
	readonly baseUrl = 'https://pipesmith.localhost:3000';

	readonly wsUrl = this.baseUrl
		.replace('https://', 'wss://')
		.replace('http://', 'ws://');

	get config(): Treaty.Config {
		// eslint-disable-next-line @typescript-eslint/no-this-alias
		const self = this;
		return {
			onRequest(path, options) {
				const id = randomId();
				let skipErrors: number[] | undefined = undefined;
				const headers = options.headers;
				if (
					headers &&
					typeof headers === 'object' &&
					'skip-errors' in headers
				) {
					const skipErrorsHeader = headers['skip-errors'];
					if (typeof skipErrorsHeader === 'string') {
						skipErrors = skipErrorsHeader
							.split(',')
							.map(Number)
							.filter((n) => !isNaN(n));
					}
				}
				self.requests.set(id, {
					id,
					path,
					skipErrors,
					sentAt: new Date(),
					responseHandled: false,
				});
				return {
					headers: {
						id,
					},
				};
			},

			async onResponse(response) {
				const id = response.headers.get('id');
				const requestInfo = id ? self.requests.get(id) : undefined;
				if (response.ok === false) {
					const body = await response.json();
					const code = response.status;
					if (!requestInfo?.skipErrors?.includes(code)) {
						self.showErrorMessage(body);
					}
					body.code = code;
					throw body;
				}
				if (requestInfo) requestInfo.responseHandled = true;

				return response.json();
			},
		};
	}

	private showErrorMessage(error: { message: string } | MyError) {
		if ('suggestions' in error && error.suggestions?.length) {
			const suggestion = error.suggestions[0];
			const url =
				window.location.origin +
				(suggestion.url.startsWith('/')
					? suggestion.url
					: `/${suggestion.url}`);
			const message = `${error.message} <a href="${url}">${suggestion.label}</a>`;
			this.messageService.error(message, {
				nzDuration: 5000,
				nzPauseOnHover: true,
			});
		} else {
			this.messageService.error(error.message);
		}
	}

	onPostResponse() {
		// clear handled requests if they are older than 5 seconds
		this.requests.forEach((requestInfo) => {
			if (
				requestInfo.responseHandled &&
				new Date().getTime() - requestInfo.sentAt.getTime() > 5000
			) {
				this.requests.delete(requestInfo.id);
			}
		});
	}
}
