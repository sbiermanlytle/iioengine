<!--
  The header's title, in place of the default theme's VPNavBarTitle (aliased in config.ts):
  "[iio] Engine Docs", as iioengine.com's header draws its mark. "[iio] Engine" links to
  iioengine.com and "Docs" to these docs' first page; each part highlights only on its own hover.
  The box and its border follow VPNavBarTitle's, so the title lines up with the sidebar.
-->
<script setup lang="ts">
import { useSidebar } from 'vitepress/theme-without-fonts'
import { withBase } from 'vitepress'
import IioBlock from './IioBlock.vue'

const { hasSidebar } = useSidebar()
</script>

<template>
  <div class="VPNavBarTitle iio-title" :class="{ 'has-sidebar': hasSidebar }">
    <span class="iio-mark">
      <span class="iio-line">
        <a class="iio-engine" href="https://iioengine.com"><IioBlock /> <span class="iio-word">Engine</span></a>
        <a class="iio-word iio-docs" :href="withBase('/')">Docs</a>
      </span>
    </span>
  </div>
</template>

<style scoped>
.iio-mark {
  display: flex;
  align-items: center;
  border-bottom: 1px solid transparent;
  width: 100%;
  height: var(--vp-nav-height);
}

/* The block, "Engine" and "Docs" on one baseline, in the block's own font and size, so the block is
   centred on the capitals beside it. */
.iio-line {
  display: flex;
  align-items: baseline;
  gap: 0.25em;
  font-family: var(--iio-font-display);
  font-size: 30px;
  font-weight: 400;
  line-height: 1.2;
  white-space: nowrap;
}

.iio-engine {
  display: flex;
  align-items: baseline;
  gap: 0.2em;
}

.iio-word {
  color: var(--vp-c-text-1);
  transition: color 0.25s;
}

.iio-word:hover,
.iio-docs:focus-visible,
.iio-engine:focus-visible .iio-word {
  color: var(--vp-c-brand-1);
}

a:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 4px;
}

@media (min-width: 960px) {
  .iio-mark {
    flex-shrink: 0;
  }

  .VPNavBarTitle.has-sidebar .iio-mark {
    border-bottom-color: var(--vp-c-divider);
  }
}
</style>
