import type { FoundImport } from './types.d.mts'
/** One token of a TypeScript source. */
export interface Token {
  kind: 'word' | 'number' | 'string' | 'template' | 'regex' | 'punct'
  text: string
  line: number
  plain?: boolean
}
export declare const EXPRESSION_AFTER_WORD: Set<string>
export declare function tokens(source: string, firstLine?: number): Token[]
export declare function importsOf(source: string): FoundImport[]
export declare function cssImportsOf(source: string): FoundImport[]
