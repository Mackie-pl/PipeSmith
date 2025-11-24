import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';

// Configure Monaco Editor to disable web workers
// This prevents AMD module loading issues and ensures compatibility
// TODO fix web-workers someday
(window as any).MonacoEnvironment = {
	getWorker: function () {
		// Return null to disable web workers
		return null;
	},
};

bootstrapApplication(AppComponent, appConfig).catch((err) =>
	console.error(err)
);
