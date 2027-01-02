import type { Config, Finding } from './types.d.mts'
export declare const RULES: Record<string, { why: string; fix: string }>
export declare function layerOf(path: string, config: Config): string | null
export declare function readsImports(path: string): boolean
export declare function mayHoldJsx(path: string): boolean
export declare function layerFinding(path: string, config: Config): Finding | null
export declare function importFindings(path: string, source: string, config: Config, files?: readonly string[]): Finding[]
export declare function kindFinding(path: string, config: Config): Finding | null
export declare function lineCount(source: string): number
export declare function sizeFinding(path: string, source: string, config: Config): Finding | null
