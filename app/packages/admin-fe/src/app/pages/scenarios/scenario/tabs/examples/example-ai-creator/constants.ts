//'none' | 'all' | 'last' | 'selected' | 'random'
export const Mode = {
	NONE: 'none',
	ALL: 'all',
	LAST: 'last',
	SELECTED: 'selected',
	RANDOM: 'random',
} as const;

export type Mode = (typeof Mode)[keyof typeof Mode];
