/** The body under `## <version>` up to the next `## `; throws if absent. */
export function releaseNotes(changelog: string, version: string): string;
