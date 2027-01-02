import type { Config, Finding } from './types.d.mts'
export declare const RULES: Record<string, { why: string; fix: string }>
export declare function isPureSource(path: string): boolean
export declare function nameFindings(path: string, source: string): Finding[]
export declare function referenceFindings(path: string, source: string): Finding[]
export declare function uncheckedFindings(path: string, source: string): Finding[]
export declare function stylesheetFindings(path: string, source: string): Finding[]
export declare function engineFindings(path: string, source: string): Finding[]
export declare function declareFindings(path: string, source: string): Finding[]
export declare function findCompiler(dir: string): string | null
export declare function browserFindings(dir: string, files: string[], config: Config): Finding[]
