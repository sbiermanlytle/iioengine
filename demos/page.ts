// The page bootstrap every demo's `main.ts` calls: it mounts the demo on `#game`, describes the
// canvas with the hidden `#controls` paragraph and writes the demo's events to the live `#status`
// paragraph. Add `?preview` to a demo's URL to see it as a small preview would run.

/** The part of a demo's `start()` options and handle the page uses. */
type Start = (
  el: HTMLElement,
  options: { preview?: boolean; onStatus?: (message: string) => void; describedBy?: string },
) => { readonly ready: Promise<void> }

/** Starts the demo on this page. */
export function mount(start: Start): void {
  const el = document.getElementById('game')
  if (!el) throw new Error('This demo page has no #game element')
  const status = document.getElementById('status')
  const say = (message: string) => {
    if (status) status.textContent = message
  }
  const { ready } = start(el, {
    preview: new URLSearchParams(location.search).has('preview'),
    onStatus: say,
    describedBy: 'controls',
  })
  ready.catch((error: unknown) => {
    say('This demo did not load.')
    console.error(error)
  })
}
