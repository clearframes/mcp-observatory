export function actionDefaultMajor(actionYaml: string): number | null;
export function analyzerConfig(releaserc: Record<string, unknown>): Record<string, unknown>;
export function nextMajor(currentVersion: string, releaseType: string | null): number;
