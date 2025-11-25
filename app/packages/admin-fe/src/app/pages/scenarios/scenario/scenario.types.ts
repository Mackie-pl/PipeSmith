// import { OutputSchema, OutputSchemaType } from '../output-schema.type';

// interface Field {
// 	name: string;
// 	type: OutputSchemaType;
// 	min?: number;
// 	max?: number;
// 	properties?: Record<string, OutputSchema>;
// 	required?: boolean;
// 	items?: OutputSchema;
// }

export interface ImportConfig {
	firstRowAsHeader: boolean;
	separator: string;
	quoteChar?: string;
	encoding?: string;
}
