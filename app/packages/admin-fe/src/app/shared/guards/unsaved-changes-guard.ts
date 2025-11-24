import { PreventLeave } from '@admin/types/component-interfaces';
import { inject } from '@angular/core';
import type { CanDeactivateFn } from '@angular/router';
import { NzModalService } from 'ng-zorro-antd/modal';

export const unsavedChangesGuard: CanDeactivateFn<PreventLeave> = (
	component,
) => {
	const modal = inject(NzModalService);
	if (component.dirty())
		return new Promise((resolve) => {
			modal.confirm({
				nzTitle: 'Unsaved changes',
				nzContent: 'Are you sure you want to leave?',
				nzOkText: 'Yes',
				nzOkType: 'primary',
				nzOkDanger: true,
				nzOnOk: () => resolve(true),
				nzCancelText: 'No',
				nzOnCancel: () => resolve(false),
			});
		});
	return true;
};
