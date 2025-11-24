import {
	ApplicationConfig,
	provideBrowserGlobalErrorListeners,
	provideZoneChangeDetection,
	importProvidersFrom,
} from '@angular/core';
import {
	provideRouter,
	withComponentInputBinding,
	withViewTransitions,
} from '@angular/router';

import { routes } from './app.routes';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { icons } from './icons-provider';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { en_US, provideNzI18n } from 'ng-zorro-antd/i18n';
import { registerLocaleData } from '@angular/common';
import en from '@angular/common/locales/en';
import { FormsModule } from '@angular/forms';
import { provideHttpClient } from '@angular/common/http';
import { NzModalModule } from 'ng-zorro-antd/modal';

registerLocaleData(en);

export const appConfig: ApplicationConfig = {
	providers: [
		provideBrowserGlobalErrorListeners(),
		provideZoneChangeDetection({ eventCoalescing: true }),
		provideRouter(
			routes,
			withViewTransitions(),
			withComponentInputBinding(),
		),
		provideAnimationsAsync(),
		provideNzIcons(icons),
		provideNzI18n(en_US),
		importProvidersFrom(FormsModule, NzModalModule),
		provideAnimationsAsync(),
		provideHttpClient(),
	],
};
