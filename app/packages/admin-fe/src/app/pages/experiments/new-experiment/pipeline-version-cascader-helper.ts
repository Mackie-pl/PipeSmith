import { PipelineWithVersions } from '@admin/pages/pipelines/pipelines.service';

type VersionTree = {
	verNumber: number;
	children: {
		verNumber: number;
		children: {
			verNumber: number;
			disabled: boolean;
			object: {
				id: number;
				version: string;
				createdAt: Date;
			};
		}[];
	}[];
}[];

function byDate(a: { date: Date | string }, b: { date: Date | string }) {
	return new Date(b.date).getTime() - new Date(a.date).getTime();
}

export function pipelineVersionCascaderHelper(
	pipelines?: PipelineWithVersions[],
) {
	if (!pipelines) return [];
	return (
		pipelines.map((pipeline) => {
			if (pipeline.versions.length === 1) {
				return {
					label: pipeline.name,
					addVer: pipeline.versions[0].version,
					value: pipeline.versions[0].id,
					pipelineId: pipeline.id,
					isLeaf: true,
					disabled: !!pipeline.versions[0].errors.length,
				};
			}

			// make version tree from major.minor.patch, but only when 2 or more versions would be to select at given level
			// but first, just make tree from all versions
			const versionsTree = pipeline.versions.reduce((acc, version) => {
				const [major, minor, patch] = version.version
					.replace('v', '')
					.split('.')
					.map(Number);
				const majorLeaf = acc.find((v) => v.verNumber === major);
				// find if need to create new branch for new major, or join this version to existing branch
				if (!majorLeaf) {
					acc.push({
						verNumber: major,
						children: [
							{
								verNumber: minor,
								children: [
									{
										verNumber: patch,
										disabled: !!version.errors.length,
										object: version,
									},
								],
							},
						],
					});
				} else {
					const minorLeaf = majorLeaf.children.find(
						(v) => v.verNumber === minor,
					);
					if (!minorLeaf) {
						majorLeaf.children.push({
							verNumber: minor,
							children: [
								{
									verNumber: patch,
									object: version,
									disabled: !!version.errors.length,
								},
							],
						});
					} else {
						const patchLeaf = minorLeaf.children.find(
							(v) => v.verNumber === patch,
						);
						if (!patchLeaf) {
							minorLeaf.children.push({
								verNumber: patch,
								object: version,
								disabled: !!version.errors.length,
							});
						}
					}
				}
				return acc;
			}, [] as VersionTree);

			function makeLeaf(
				version: VersionTree[number]['children'][number]['children'][number],
				label?: string,
			) {
				return {
					label: label || version.object.version,
					value: version.object.id,
					date: version.object.createdAt,
					isLeaf: true,
					disabled: version.disabled,
				};
			}

			// now simplify tree
			const simplifiedTree = versionsTree.map((version) => {
				if (version.children.length === 1) {
					if (version.children[0].children.length === 1) {
						// only one patch ver for this major
						return makeLeaf(version.children[0].children[0]);
					} else {
						// skip minor versions
						return {
							label: `v${version.verNumber}.${version.children[0].verNumber}.x`,
							value: `v${version.verNumber}.${version.children[0].verNumber}.x`,
							disabled: version.children[0].children.every(
								(child) => child.disabled,
							),
							children: version.children[0].children
								.map((parchVer) => makeLeaf(parchVer))
								.sort(byDate),
						};
					}
				}
				return {
					label: `v${version.verNumber}.x.x`,
					value: `v${version.verNumber}.x.x`,
					disabled: version.children.every((child1) =>
						child1.children.every((child2) => child2.disabled),
					),

					children: version.children.map((minorVersion) => {
						return {
							label: `v${version.verNumber}.${minorVersion.verNumber}.x`,
							value: `v${version.verNumber}.${minorVersion.verNumber}.x`,
							children: minorVersion.children
								.map((patchVersion) => {
									return makeLeaf(
										patchVersion,
										`v${version.verNumber}.${minorVersion.verNumber}.${patchVersion.verNumber}`,
									);
								})
								.sort(byDate),
						};
					}),
				};
			});

			if (simplifiedTree.length === 1) {
				const branch = simplifiedTree[0];
				return {
					label: pipeline.name,
					addVer: branch.label,
					value: pipeline.id,
					children: 'children' in branch ? branch.children : [],
				};
			}
			return {
				label: pipeline.name,
				value: pipeline.id,
				children: simplifiedTree,
			};
		}) || []
	);
}
