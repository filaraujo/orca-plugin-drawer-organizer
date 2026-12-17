export interface CommentBlock {
  line: number;
  endLine: number;
  lines: number;
  text: string;
}
export function trackedFiles(cwd?: string): string[];
export function isDirective(text: string): boolean;
export function commentsIn(file: string, src?: string): CommentBlock[];
export function countLines(cwd?: string): Record<string, number>;
export const BASELINE: string;
export function ratchet(cwd?: string): { over: string[]; under: string[] };
