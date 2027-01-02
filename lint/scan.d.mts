import type { FoundImport } from './types.d.mts'
/** One token of a TypeScript source. */
export interface Token {
  kind: 'word' | 'number' | 'string' | 'template' | 'regex' | 'tag' | 'punct'
  text: string
  line: number
  /** Whether it ends a value: after one, `/` divides and `!` asserts. On a `!`, whether it is an assertion. */
  value: boolean
  /** On a template, whether it has no `${}`. */
  plain?: boolean
  /** On a string, a template or a tag, the line it ends on. */
  endLine?: number
}
export declare const LINE_END: RegExp
export declare const EXPRESSION_AFTER_WORD: Set<string>
export declare function tokens(source: string, onComment?: (text: string, line: number) => void, jsx?: boolean): Token[]
export declare function openedBy(list: Token[], i: number): number
export declare function startsMember(list: Token[], i: number): boolean
export declare function isMethod(list: Token[], i: number): boolean
export declare function importsOf(source: string, jsx?: boolean): FoundImport[]
export declare function cssImportsOf(source: string): FoundImport[]
