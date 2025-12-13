import { MainInputOutputTypes } from '@admin/types/types';
import type { OutputSchema, OutputSchemaObject } from '@be/types/output-schema';

type Props = OutputSchemaObject['properties'];

export class SchemaAnalyzer {
	static BeIOSchemaToFeIOSchema(beIOSchema: OutputSchema | null): {
		schemaType: MainInputOutputTypes;
		JSONSchema?: OutputSchema;
	} {
		if (!beIOSchema || typeof beIOSchema !== 'object') {
			return { schemaType: 'none' };
		}

		const schema = beIOSchema;

		// Handle array types first
		if (schema['type'] === 'array' && schema['items']) {
			const itemType = this.BeIOSchemaToFeIOSchema(schema['items']);
			return itemType;
		}

		console.log('SchemaAnalyzer', schema, JSON.stringify(schema));

		if (
			'enum' in schema ||
			('properties' in schema &&
				schema.properties &&
				'enum' in schema.properties)
		) {
			return { schemaType: 'enum', JSONSchema: schema };
		}
		console.log('SchemaAnalyzer2', schema, JSON.stringify(schema));

		// Handle object types
		if (schema['type'] === 'object' && schema['properties']) {
			const props = schema['properties'];

			// Check for image-specific patterns
			if (this.hasImageProperties(props)) {
				return { schemaType: 'image', JSONSchema: schema };
			}

			if (this.hasEnumProperties(props)) {
				return { schemaType: 'enum', JSONSchema: schema };
			}

			// Check for video-specific patterns
			if (this.hasVideoProperties(props)) {
				return { schemaType: 'video', JSONSchema: schema };
			}

			// Check for audio-specific patterns
			if (this.hasAudioProperties(props)) {
				return { schemaType: 'audio', JSONSchema: schema };
			}

			// Check for mixed image-text patterns
			if (this.hasImageTextProperties(props)) {
				return { schemaType: 'image-text', JSONSchema: schema };
			}

			// Check if it's primarily text-based
			if (this.hasTextProperties(props)) {
				return { schemaType: 'text', JSONSchema: schema };
			}

			// Default to JSON for complex objects
			return { schemaType: 'json', JSONSchema: schema };
		}

		// Handle primitive types
		if (schema['type'] === 'string') {
			// Check for format hints
			// if (
			// 	schema['format'] === 'uri' &&
			// 	this.isMediaUrl(schema['pattern'] || '')
			// ) {
			// 	if (this.isImageUrl(schema['pattern'] || ''))
			// 		return { schemaType: 'image' };
			// 	if (this.isVideoUrl(schema['pattern'] || ''))
			// 		return { schemaType: 'video' };
			// 	if (this.isAudioUrl(schema['pattern'] || ''))
			// 		return { schemaType: 'audio' };
			// }
			return { schemaType: 'text', JSONSchema: schema };
		}

		if (
			schema['type'] === 'number' ||
			// schema['type'] === 'integer' ||
			schema['type'] === 'boolean'
		) {
			return { schemaType: 'json', JSONSchema: schema };
		}

		// Fallback
		return { schemaType: 'none' };
	}

	static FeIOSchemaToBeIOSchema(
		schemaType: MainInputOutputTypes,
		customSchema?: OutputSchema,
	): OutputSchema | null {
		if (schemaType === 'none') return null;
		// If custom schema is provided, use it
		if (customSchema) {
			return customSchema;
		}

		// Generate default schemas based on type
		switch (schemaType) {
			case 'image':
				return {
					type: 'object',
					properties: {
						assetId: {
							type: 'integer',
							description: 'Reference to Asset record',
						},
						mimeType: {
							type: 'string',
							pattern: '^image/',
							description: 'Image MIME type',
						},
					},
					required: ['assetId'],
				};

			case 'video':
				return {
					type: 'object',
					properties: {
						video_url: {
							type: 'string',
							format: 'uri',
							description: 'URL or path to the video file',
						},
						thumbnail_url: {
							type: 'string',
							format: 'uri',
							description: 'URL to video thumbnail image',
						},
						duration_seconds: {
							type: 'number',
							description: 'Video duration in seconds',
						},
						metadata: {
							type: 'object',
							properties: {
								width: { type: 'integer' },
								height: { type: 'integer' },
								format: {
									type: 'string',
									enum: ['mp4', 'avi', 'mov', 'webm', 'mkv'],
								},
								size_bytes: { type: 'integer' },
								fps: { type: 'number' },
							},
						},
					},
					required: ['video_url'],
				};

			case 'audio':
				return {
					type: 'object',
					properties: {
						audio_url: {
							type: 'string',
							format: 'uri',
							description: 'URL or path to the audio file',
						},
						duration_seconds: {
							type: 'number',
							description: 'Audio duration in seconds',
						},
						transcript: {
							type: 'string',
							description: 'Text transcript of the audio content',
						},
						metadata: {
							type: 'object',
							properties: {
								format: {
									type: 'string',
									enum: ['mp3', 'wav', 'ogg', 'flac', 'm4a'],
								},
								size_bytes: { type: 'integer' },
								bitrate: { type: 'integer' },
								sample_rate: { type: 'integer' },
							},
						},
					},
					required: ['audio_url'],
				};

			case 'image-text':
				return {
					type: 'object',
					properties: {
						text: { type: 'string' },
						images: {
							type: 'array',
							items: {
								type: 'object',
								properties: {
									assetId: { type: 'integer' },
									caption: { type: 'string' },
									mimeType: {
										type: 'string',
										pattern: '^image/',
									},
								},
								required: ['assetId'],
							},
						},
					},
				};

			case 'text':
				return {
					type: 'string',
					description: 'Plain text input/output',
				};

			case 'json':
				if (customSchema) {
					return customSchema;
				}
				return {
					type: 'object',
					additionalProperties: true,
				};

			default:
				return null;
		}
	}

	private static hasImageProperties(
		props: OutputSchemaObject['properties'],
	): boolean {
		if (!props) return false;
		const imageKeys = [
			'image',
			'img',
			'picture',
			'photo',
			'thumbnail',
			'avatar',
			'icon',
		];
		const keys = Object.keys(props).map((k) => k.toLowerCase());
		return (
			imageKeys.some((imageKey) =>
				keys.some((key) => key.includes(imageKey)),
			) ||
			this.hasMediaFormat(props, [
				'jpeg',
				'jpg',
				'png',
				'gif',
				'webp',
				'svg',
			])
		);
	}

	private static hasEnumProperties(props: Props): boolean {
		if (!props) return false;

		return 'enum' in props && props.enum && Array.isArray(props.enum);
	}

	private static hasVideoProperties(props: Props): boolean {
		if (!props) return false;

		const videoKeys = ['video', 'movie', 'clip', 'stream'];
		const keys = Object.keys(props).map((k) => k.toLowerCase());
		return (
			videoKeys.some((videoKey) =>
				keys.some((key) => key.includes(videoKey)),
			) ||
			this.hasMediaFormat(props, ['mp4', 'avi', 'mov', 'webm', 'mkv'])
		);
	}

	private static hasAudioProperties(props: Props): boolean {
		if (!props) return false;

		const audioKeys = ['audio', 'sound', 'music', 'voice', 'speech'];
		const keys = Object.keys(props).map((k) => k.toLowerCase());
		return (
			audioKeys.some((audioKey) =>
				keys.some((key) => key.includes(audioKey)),
			) ||
			this.hasMediaFormat(props, ['mp3', 'wav', 'ogg', 'flac', 'm4a'])
		);
	}

	private static hasImageTextProperties(props: Props): boolean {
		return this.hasImageProperties(props) && this.hasTextProperties(props);
	}

	private static hasTextProperties(props: Props): boolean {
		if (!props) return false;

		const textKeys = [
			'text',
			'content',
			'message',
			'description',
			'title',
			'body',
			'answer',
			'response',
		];
		const keys = Object.keys(props).map((k) => k.toLowerCase());
		return textKeys.some((textKey) =>
			keys.some((key) => key.includes(textKey)),
		);
	}

	private static hasMediaFormat(props: Props, formats: string[]): boolean {
		return true;
		// return Object.values(props).some((prop) => {
		// 	if (
		// 		prop?.['format'] &&
		// 		formats.includes(prop['format'].toLowerCase())
		// 	)
		// 		return true;
		// 	if (
		// 		prop?.['pattern'] &&
		// 		formats.some((fmt) => prop['pattern'].includes(fmt))
		// 	)
		// 		return true;
		// 	return false;
		// });
	}

	private static isMediaUrl(pattern: string): boolean {
		const mediaExtensions = [
			'jpg',
			'jpeg',
			'png',
			'gif',
			'webp',
			'svg',
			'mp4',
			'avi',
			'mov',
			'webm',
			'mp3',
			'wav',
			'ogg',
		];
		return mediaExtensions.some((ext) => pattern.includes(ext));
	}

	private static isImageUrl(pattern: string): boolean {
		const imageExtensions = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'];
		return imageExtensions.some((ext) => pattern.includes(ext));
	}

	private static isVideoUrl(pattern: string): boolean {
		const videoExtensions = ['mp4', 'avi', 'mov', 'webm', 'mkv'];
		return videoExtensions.some((ext) => pattern.includes(ext));
	}

	private static isAudioUrl(pattern: string): boolean {
		const audioExtensions = ['mp3', 'wav', 'ogg', 'flac', 'm4a'];
		return audioExtensions.some((ext) => pattern.includes(ext));
	}
}
