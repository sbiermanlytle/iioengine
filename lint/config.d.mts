import type { Config } from './types.d.mts'
export declare const CONFIG_FILE: string
export declare const DEFAULT_SIZES: { warn: number; max: number; allow: string[] }
export declare const DEFAULT_KINDS: string[]
export declare const DEFAULT_PURE_LIB: string
export declare function parseConfig(raw: unknown): { config: Config; errors?: undefined } | { errors: string[]; config?: undefined }
export declare function loadConfig(dir: string): { config: Config; errors?: undefined } | { errors: string[]; config?: undefined }
