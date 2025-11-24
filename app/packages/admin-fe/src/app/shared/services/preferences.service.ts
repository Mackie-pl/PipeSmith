import { Injectable } from '@angular/core';

@Injectable({
	providedIn: 'root',
})
export class PreferencesService {
	private readonly STORAGE_PREFIX = 'pipesmith_prefs_';

	/**
	 * Get a preference value from localStorage
	 */
	get<T>(key: string, defaultValue?: T): T | null {
		try {
			const item = localStorage.getItem(this.STORAGE_PREFIX + key);
			if (item === null) {
				return defaultValue ?? null;
			}
			return JSON.parse(item);
		} catch (error) {
			console.warn(`Failed to get preference "${key}":`, error);
			return defaultValue ?? null;
		}
	}

	/**
	 * Set a preference value in localStorage
	 */
	set<T>(key: string, value: T): void {
		console.log('setting', key, value);
		try {
			localStorage.setItem(
				this.STORAGE_PREFIX + key,
				JSON.stringify(value),
			);
		} catch (error) {
			console.warn(`Failed to set preference "${key}":`, error);
		}
	}

	/**
	 * Remove a preference from localStorage
	 */
	remove(key: string): void {
		try {
			localStorage.removeItem(this.STORAGE_PREFIX + key);
		} catch (error) {
			console.warn(`Failed to remove preference "${key}":`, error);
		}
	}

	/**
	 * Check if a preference exists
	 */
	has(key: string): boolean {
		return localStorage.getItem(this.STORAGE_PREFIX + key) !== null;
	}

	/**
	 * Clear all preferences
	 */
	clear(): void {
		try {
			const keys = Object.keys(localStorage).filter((key) =>
				key.startsWith(this.STORAGE_PREFIX),
			);
			keys.forEach((key) => localStorage.removeItem(key));
		} catch (error) {
			console.warn('Failed to clear preferences:', error);
		}
	}
}
