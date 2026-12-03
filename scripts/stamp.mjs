// Writes package.json's version into the host template's plugin header.

/** Replace the `__VERSION__` placeholder; throws if the template has none. */
export function stampVersion(template, version) {
  const out = template.replace('version = "__VERSION__"', () => `version = ${JSON.stringify(version)}`);
  if (out === template) throw new Error('host template is missing version = "__VERSION__"');
  return out;
}
