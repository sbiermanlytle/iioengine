<!--
  The iio block: "iio" in white on iio blue, the mark every iio site's header carries. A copy of
  Kamino's IioBlock (Leviathan, kamino/src/iio-sites/IioBlock.tsx), built to the same spec
  (kamino/CLAUDE.md, "The iio block"):

  - a square 1.2 times the font size of its letters, sized only by font-size, never width or height;
  - "iio" as text, never an image, in Agency FB between two 1px blue rules;
  - the letters centred by their ink: trimmed to cap height and baseline, then raised 0.05em, since
    the i's dots stop short of cap height;
  - it sits on the baseline of the text beside it, so beside text in its own font and size it is
    centred on that text's capitals;
  - in a link, it highlights (white, blue letters) only on its own hover, or on keyboard focus of
    the whole link.
-->
<template>
  <span class="iio-block"><span class="iio-block-letters">iio</span></span>
</template>

<style>
.iio-block {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.2em;
  height: 1.2em;
  border-block: 1px solid var(--iio-blue);
  background: var(--iio-blue);
  color: #fff;
  font-family: var(--iio-font-display);
  font-weight: 400;
  line-height: 1;
}

.iio-block-letters {
  text-box: trim-both cap alphabetic;
  transform: translateY(-0.05em);
}

a .iio-block:hover,
a:focus-visible .iio-block {
  background: #fff;
  color: var(--iio-blue);
}

@media (prefers-reduced-motion: no-preference) {
  .iio-block {
    transition:
      background-color 0.5s,
      color 0.5s;
  }
}
</style>
