import type { Finding } from './types.d.mts'
export declare const RULES: Record<string, { why: string; fix: string }>
export declare function hasAssertions(path: string): boolean
export declare function assertionFindings(path: string, source: string): Finding[]
