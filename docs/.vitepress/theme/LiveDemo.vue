<!--
  A live game on a docs page: <LiveDemo src="tutorials/snake/step-2" controls="..." />.

  `src` names a module that exports `start(el, options)` as the demos do: a tutorial step in
  docs/tutorials/<name>/step-<n>.ts, or a demo's demos/<folder>/demo.ts ("demos/snake/demo"). The
  module is loaded only when the reader presses Run, so a page of steps costs nothing until then,
  and the canvas takes keyboard focus only when asked to. One game runs at a time: running another
  stops this one. The starting and stopping are in liveDemo.ts.

  It loads the module from a file of the site's own (a chunk of the build), so it works under the
  docs' Content-Security-Policy, which allows no inline scripts.
-->
<script setup lang="ts">
import { onBeforeUnmount, ref, useId } from 'vue'
import { LiveDemoRunner, type Load } from './liveDemo'

const props = withDefaults(
  defineProps<{
    /** The module, from the repository root without `.ts`: `tutorials/<name>/step-<n>` or `demos/<folder>/demo`. */
    src: string
    /** What the keys and the pointer do, read out with the canvas and shown under it. */
    controls?: string
    /** The canvas's height in CSS pixels. */
    height?: number
  }>(),
  { controls: '', height: 360 },
)

// Lazy: each module is its own chunk, fetched on Run. Only the demos a tutorial ends with.
const modules: Record<string, Load> = {}
const found = {
  ...import.meta.glob<Awaited<ReturnType<Load>>>('../../tutorials/*/step-*.ts'),
  ...import.meta.glob<Awaited<ReturnType<Load>>>('../../../demos/{tictactoe,snake,platformer,explore}/demo.ts'),
}
for (const [path, load] of Object.entries(found)) {
  const key = path.replace(/^(\.\.\/)+/, '').replace(/\.ts$/, '')
  modules[key] = load
}

const id = useId()
const mount = ref<HTMLElement | null>(null)
const running = ref(false)
const status = ref('')
const failed = ref(false)
const runner = new LiveDemoRunner({
  running: (value) => (running.value = value),
  status: (message, error) => {
    status.value = message
    failed.value = error
  },
})

function run(): void {
  const load = modules[props.src.replace(/^docs\//, '')]
  const el = mount.value
  if (!load || !el) {
    failed.value = true
    status.value = `No module ${props.src}.`
    return
  }
  void runner.run(load, el, props.controls ? `${id}-controls` : undefined)
}

const stop = () => runner.stop()
onBeforeUnmount(stop)
</script>

<template>
  <figure class="live-demo">
    <div ref="mount" class="live-demo-game" :style="{ height: `${height}px` }">
      <button v-if="!running" type="button" class="live-demo-run" @click="run">Run</button>
    </div>
    <figcaption class="live-demo-bar">
      <span :id="`${id}-controls`" class="live-demo-controls">{{ controls }}</span>
      <button v-if="running" type="button" class="live-demo-button" @click="run">Restart</button>
      <button v-if="running" type="button" class="live-demo-button" @click="stop">Stop</button>
    </figcaption>
    <p class="live-demo-status" :class="{ failed }" aria-live="polite">{{ status }}</p>
  </figure>
</template>

<style>
.live-demo {
  margin: 16px 0 24px;
}

.live-demo-game {
  position: relative;
  overflow: hidden;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: #14161c;
}

.live-demo-run {
  position: absolute;
  inset: 0;
  margin: auto;
  width: 96px;
  height: 40px;
  border-radius: 20px;
  background: var(--vp-c-brand-1);
  color: #fff;
  font-weight: 600;
}

.live-demo-run:hover,
.live-demo-run:focus-visible {
  background: var(--vp-c-brand-2);
}

.live-demo-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 8px;
  font-size: 14px;
  color: var(--vp-c-text-2);
}

.live-demo-controls {
  flex: 1;
}

.live-demo-button {
  padding: 2px 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  color: var(--vp-c-text-1);
}

.live-demo-button:hover,
.live-demo-button:focus-visible {
  border-color: var(--vp-c-brand-1);
}

.live-demo-status {
  min-height: 1.5em;
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--vp-c-text-2);
}

.live-demo-status.failed {
  color: var(--vp-c-danger-1);
}
</style>
