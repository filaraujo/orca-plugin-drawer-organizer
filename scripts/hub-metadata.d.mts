export const DESCRIPTION_PATH: string;
/** Cuts text to at most `max` UTF-8 bytes, on a character boundary. */
export function utf8Prefix(text: string, max: number): string;
/** The metadata Orca Cloud takes with a release; throws on a description it would refuse. */
export function hubMetadata(
  changelog: string,
  description: string,
  version: string,
): { version: string; changelog: string; description: string; description_path: string };
