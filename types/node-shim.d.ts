// Minimal Node typings for config files and tests (no @types/node dependency).
declare module 'node:fs' {
  export function readFileSync(p: string, enc: 'utf8'): string;
  export function readFileSync(p: string): Uint8Array;
  export function writeFileSync(p: string, data: string | Uint8Array): void;
  export function existsSync(p: string): boolean;
  export function readdirSync(p: string, o?: { recursive?: boolean }): string[];
  export function mkdirSync(p: string, o?: { recursive?: boolean }): void;
  export function rmSync(p: string, o?: { recursive?: boolean; force?: boolean }): void;
  export function statSync(p: string): { isFile(): boolean; isDirectory(): boolean; size: number };
}
declare module 'node:path' {
  export function resolve(...p: string[]): string;
  export function join(...p: string[]): string;
  export function dirname(p: string): string;
  export function relative(a: string, b: string): string;
}
declare module 'node:url' {
  export function fileURLToPath(u: string | URL): string;
}
declare module 'node:crypto' {
  export function createHash(a: string): { update(d: string | Uint8Array): { digest(e: 'hex'): string } };
  export function randomBytes(n: number): Uint8Array;
}
declare module 'node:child_process' {
  export function execSync(cmd: string, o?: { encoding?: 'utf8'; cwd?: string }): string;
}
declare const process: { env: Record<string, string | undefined>; cwd(): string; argv: string[]; exit(c?: number): never };
