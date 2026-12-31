// Types for bin/init.mjs, for tests/initCommand.test.ts.
export declare function packageName(folder: string): string
export declare function init(target: string, dryRun: boolean, out?: { log(text: string): void; error(text: string): void }): number
