// Types shared by the linter's declaration files.

/** One import found in a file. */
export interface FoundImport {
  kind: 'exact' | 'unreadable' | 'glob'
  specifier: string
  line: number
}

/** One row of the layer table. */
export interface Layer {
  /** Layers this one may import from. */
  imports: string[]
  /** Single files (no extension) it may import from layers it otherwise may not. */
  files: string[]
  /** Whether it must type-check with no browser. */
  pure: boolean
}

/** A checked `iio.config.json`. */
export interface Config {
  root: string
  layers: Record<string, Layer>
  /** Line counts at which a file warns and fails, and the files let over the limit. */
  sizes: { warn: number; max: number; allow: string[] }
  kinds: string[]
  /** The language library the pure layers are type-checked against. */
  pureLib: string
  /** For a rule id, the files whose findings of that rule are let through. */
  allow: Record<string, string[]>
}

/** One thing a check found. */
export interface Finding {
  /** The rule's id, such as `layers/import`. */
  rule: string
  severity: 'error' | 'warning'
  /** The file, as a path from the project's root. */
  file: string
  /** The line, counted from 1, when one is known. */
  line?: number
  message: string
  /** What the rule is for. */
  why: string
  /** The plain way to satisfy it. */
  fix: string
}
