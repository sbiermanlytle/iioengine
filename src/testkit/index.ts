/**
 * The test kit: how a change is shown to work without a person looking. Run a game with no
 * browser and hash where it ends, play a recording again, and time a frame.
 *
 *   import { runHeadless, Perf, perfRun } from 'iioengine/testkit'
 *
 * It is for tests and development builds; a shipped game does not need it.
 */
export {
  runHeadless,
  replay,
  checkDeterminism,
  type HeadlessOptions,
  type HeadlessResult,
  type ScriptedCommand,
  type Recording,
  type ReplayResult,
  type DeterminismResult,
} from './headless.js'
export { hashState } from '../kernel/hash.js'
export { Perf, type PerfOptions, type PerfSnapshot } from './perf.js'
export {
  perfRun,
  perfAblate,
  perfLive,
  perfGate,
  type PerfRunOptions,
  type PerfAblateOptions,
  type PerfLiveOptions,
  type PerfGateResult,
  type AblationRow,
} from './perfRun.js'
export { createPerfOverlay, type PerfOverlay, type PerfOverlayOptions, type PerfOverlayParent } from './perfOverlay.js'
export { frameFingerprint, pixelHash, type FingerprintCanvas } from './fingerprint.js'
