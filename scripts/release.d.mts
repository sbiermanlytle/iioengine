// Types for scripts/release.mjs, for tests/release.test.ts.
export declare const TRUSTED_PUBLISHING_NPM: string
export declare function releasePlan(options: {
  version: string
  tag?: string
  tarball?: string
  dryRun?: boolean
  published?: boolean
}): { distTag: 'latest' | 'next'; args: string[] }
export declare function supportsTrustedPublishing(npmVersion: string): boolean
