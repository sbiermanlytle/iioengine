// VitePress's default theme in iioengine.com's colours and type (style.css), with the iio block
// as the header's title (NavBarTitle.vue, swapped in by the alias in config.ts). Layout, search,
// sidebar and the dark/light switch stay the default theme's. Pages can run a game with
// <LiveDemo> (LiveDemo.vue).
import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme-without-fonts'
import LiveDemo from './LiveDemo.vue'
import './style.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('LiveDemo', LiveDemo)
  },
} satisfies Theme
