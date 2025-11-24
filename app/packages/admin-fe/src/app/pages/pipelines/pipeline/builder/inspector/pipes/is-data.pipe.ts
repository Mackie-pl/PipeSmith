import { Pipe, type PipeTransform } from '@angular/core';
import { DataNode } from '../../rete/custom-models/nodes/data-node';

@Pipe({
	name: 'appIsData',
})
export class IsDataPipe implements PipeTransform {
	transform(value: any): value is DataNode {
		return value instanceof DataNode;
	}
}
