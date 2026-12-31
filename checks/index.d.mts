import type { Finding } from './types.d.mts'
export type { Config, Finding, FoundImport, Layer } from './types.d.mts'
export declare function listFiles(base: string, dir: string): string[]
export declare function check(dir: string): { ok: boolean; findings: Finding[]; files: number }
export declare function formatFinding(item: Finding): string
export declare function runCheckCommand(args: string[], cwd: string, out?: { log(text: string): void; error(text: string): void }): number
