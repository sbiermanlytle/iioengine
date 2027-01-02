import type { FoundImport } from './types.d.mts'
/** One token of a TypeScript source. */
export interface Token {
  kind: 'word' | 'number' | 'string' | 'template' | 'regex' | 'punct'
  text: string
  line: number
  /** Whether it ends a value: after one, `/` divides and `!` asserts. On a `!`, whether it is an assertion. */
  value: boolean
  /** On a template, whether it has no `${}`. */
  plain?: boolean
  /** On a string or a template, the line it ends on. */
  endLine?: number
}
export declare const EXPRESSION_AFTER_WORD: Set<string>
export declare function tokens(source: string, onComment?: (text: string, line: number) => void): Token[]
export declare function importsOf(source: string): FoundImport[]
export declare function cssImportsOf(source: string): FoundImport[]
