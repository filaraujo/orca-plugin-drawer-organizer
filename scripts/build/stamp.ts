export function stampVersion(template: string, version: string): string {
  const out = template.replace('version = "__VERSION__"', () => `version = ${JSON.stringify(version)}`);
  if (out === template) throw new Error('host template is missing version = "__VERSION__"');
  return out;
}
