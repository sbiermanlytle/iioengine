import type { FoundImport } from './types.d.mts'
export declare function tokens(source: string, firstLine?: number): { kind: string; text: string; line: number; plain?: boolean }[]
export declare function importsOf(source: string): FoundImport[]
export declare function cssImportsOf(source: string): FoundImport[]
