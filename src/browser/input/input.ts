import { Vec3, type XY } from '../../kernel/math/vec.js'

/** Standard gamepad button names, in the browser's standard mapping order. */
const PAD_BUTTONS = [
  'pad:a',
  'pad:b',
  'pad:x',
  'pad:y',
  'pad:lb',
  'pad:rb',
  'pad:lt',
  'pad:rt',
  'pad:select',
  'pad:start',
  'pad:ls',
  'pad:rs',
  'pad:up',
  'pad:down',
  'pad:left',
  'pad:right',
] as const

const STICK_THRESHOLD = 0.5

/** Key name iio uses for a keyboard event: `KeyboardEvent.key` in lower case, with `space` for ' '. */
export function keyName(e: Pick<KeyboardEvent, 'key'>): string {
  return e.key === ' ' ? 'space' : e.key.toLowerCase()
}

/**
 * Whether the main button (left mouse button, or a touch or pen contact) of the first pointer is
 * held. Read from `buttons`, which every pointer event carries, because pressing or releasing one
 * mouse button while another is held arrives as `pointermove`, not `pointerdown` or `pointerup`.
 */
function primaryHeld(e: PointerEvent): boolean {
  return (e.buttons & 1) !== 0
}

/**
 * Whether this event is the main button going down: a `pointerdown`, or a `pointermove` whose
 * `button` is 0 (a chord). A move with the button merely still held reports `button` -1, so a
 * button held from before a blur does not count as a new press.
 */
function primaryPressed(e: PointerEvent): boolean {
  return e.button === 0 && primaryHeld(e) && (e.type === 'pointerdown' || e.type === 'pointermove')
}

/** Other mouse buttons by name, with their `button` number and their bit in `buttons`. */
const EXTRA_BUTTONS = [
  { name: 'pointer:right', button: 2, bit: 2 },
  { name: 'pointer:middle', button: 1, bit: 4 },
] as const

/** Where the pointer is, and whether its main button is down. Read it from `input.pointer`. */
export interface Pointer {
  /** CSS pixels from the canvas's top-left corner. */
  x: number
  /** See `x`. */
  y: number
  /** The point on the ground (z = 0) under the pointer, in world units. Updated at the start of each update. */
  readonly world: Vec3
  /**
   * The main button of a primary pointer is down. Other buttons and further touches do not count.
   * While it is down, only the pointer that pressed it moves or releases it.
   */
  down: boolean
}

/** Which change `Input.on` listens for: an input going down (`press`) or coming up (`release`). */
export type InputEvent = 'press' | 'release'

/**
 * Keyboard, pointer and gamepad input, read once per update. `Game` owns one and steps it. Used
 * without a `Game`, it is stepped by its owner: `update()` at the start of each tick, `endStep()`
 * at the end, `destroy()` when done. Names are keys (`a`, `arrowleft`,
 * `space`), `pointer` for the primary pointer button, `pointer:right` and `pointer:middle` for the
 * other mouse buttons, `pad:*` for gamepad buttons and stick directions, or action names set up
 * with `map()`. Once `pointer:right` is mapped or listened for, right clicks on the game no longer
 * open the browser's context menu.
 */
export class Input {
  /** The primary pointer: its position and whether its main button is down. */
  readonly pointer: Pointer = { x: 0, y: 0, world: new Vec3(), down: false }
  /** Called once, on the first key or pointer press. Browsers only allow audio after one. */
  onFirstGesture: (() => void) | null = null
  private readonly down = new Set<string>()
  /** The pointer holding `pointer.down`, or null. Mouse, pen and touch each have a primary pointer. */
  private pressedBy: number | null = null
  /** The pointer whose right or middle button is down, or null. */
  private extraBy: number | null = null
  private padDown = new Set<string>()
  private readonly pressed = new Set<string>()
  private readonly released = new Set<string>()
  /** Every press and release since the last update, in order, including repeats of one key. */
  private readonly changes: { readonly key: string; readonly down: boolean }[] = []
  /** Keys and buttons held when the last update's changes were replayed. */
  private held = new Set<string>()
  private readonly bindings = new Map<string, readonly string[]>()
  /** Name each held physical key was pressed as, since `key` can change with Shift before release. */
  private readonly keyCodes = new Map<string, string>()
  private readonly handlers: Record<InputEvent, Map<string, Set<() => void>>> = { press: new Map(), release: new Map() }
  private readonly cleanup: (() => void)[] = []
  private gestured = false

  /**
   * Listens for input on `element`, which receives the keys (it must be focusable) and pointer events.
   * `toWorld` turns a CSS pixel position into the ground point for `pointer.world`, by writing to
   * `out`. `Game` makes one from its projection and camera; a game with its own view passes its own.
   */
  constructor(
    private readonly element: HTMLElement,
    private readonly toWorld: (screen: XY, out: Vec3) => void,
  ) {
    // Keys go to the game's element (focusable, and focused by a click), so typing elsewhere on
    // the page and other games on it are left alone.
    this.listen(element, 'keydown', (e) => {
      const key = keyName(e)
      if (this.isBound(key)) e.preventDefault()
      if (!e.repeat) {
        this.keyCodes.set(e.code, key)
        this.press(key)
      }
      this.gesture()
    })
    this.listen(element, 'keyup', (e) => {
      const key = this.keyCodes.get(e.code) ?? keyName(e)
      this.keyCodes.delete(e.code)
      // Two physical keys can share a name (left and right Shift): it stays down until both are up.
      for (const held of this.keyCodes.values()) if (held === key) return
      this.release(key)
    })
    const releaseAll = () => {
      this.keyCodes.clear()
      this.pointer.down = false
      this.pressedBy = null
      this.extraBy = null
      for (const k of [...this.down]) this.release(k)
    }
    this.listen(element, 'blur', releaseAll)
    this.listen(window, 'blur', releaseAll)
    this.listen(element, 'pointerdown', (e) => {
      this.gesture()
      this.pointerEvent(e)
    })
    this.listen(element, 'pointermove', (e) => this.pointerEvent(e))
    this.listen(element, 'pointerup', (e) => this.pointerEvent(e))
    this.listen(element, 'contextmenu', (e) => {
      if (this.wantsRightClick()) e.preventDefault()
    })
    // A cancelled pointer reports no button, so cancelling the pointer that pressed ends the press.
    this.listen(element, 'pointercancel', (e) => {
      if (e.pointerId === this.pressedBy) this.pointerUp()
      if (e.pointerId === this.extraBy) this.releaseExtraButtons()
    })
    this.claimTouch(element)
  }

  /**
   * Keeps touches on `element` from scrolling or zooming the page, until `destroy()` puts back what
   * the page had. A value the page set in the meantime is left alone.
   */
  private claimTouch(element: HTMLElement): void {
    const hadStyle = element.hasAttribute('style')
    const before = element.style.touchAction
    element.style.touchAction = 'none'
    this.cleanup.push(() => {
      if (element.style.touchAction === 'none') element.style.touchAction = before
      if (!hadStyle && element.getAttribute('style') === '') element.removeAttribute('style')
    })
  }

  /** Names actions after one or more inputs: `map({ jump: ['space', 'w', 'pad:a'] })`. */
  map(bindings: Readonly<Record<string, readonly string[]>>): this {
    for (const [action, keys] of Object.entries(bindings)) this.bindings.set(action, keys)
    return this
  }

  /** Whether the key, button or action (any of its inputs) is held now. */
  isDown(name: string): boolean {
    return this.matches(name, (k) => this.down.has(k) || this.padDown.has(k))
  }

  /** True during the first update after the input went down. */
  wasPressed(name: string): boolean {
    return this.matches(name, (k) => this.pressed.has(k))
  }

  /** True during the first update after the input came up. */
  wasReleased(name: string): boolean {
    return this.matches(name, (k) => this.released.has(k))
  }

  /**
   * Calls `fn` at the start of the update after `name` is pressed or released, once for each time
   * it was. Inputs that change in the same update are handled in the order they changed. Returns a
   * function that stops it.
   */
  on(event: InputEvent, name: string, fn: () => void): () => void {
    const map = this.handlers[event]
    let set = map.get(name)
    if (!set) map.set(name, (set = new Set()))
    set.add(fn)
    return () => set.delete(fn)
  }

  /**
   * Starts an update: polls gamepads, places `pointer.world`, and runs the `on()` handlers for
   * every press and release since the last update, in the order they happened. `Game` calls this
   * at the start of each step. A game with a loop of its own calls it at the start of each tick,
   * and `endStep()` at the end of the same tick.
   */
  update(): void {
    this.pollGamepads()
    this.toWorld(this.pointer, this.pointer.world)
    this.replayChanges()
  }

  /**
   * Replays the inputs that changed since the last update, in order. A name's `press` handlers run
   * each time it goes down (none of its keys held, then one) and its `release` handlers each time it
   * comes up. So pressing left then up runs left's first, tapping up twice runs up's twice, and
   * pressing two keys bound to one name presses it once.
   */
  private replayChanges(): void {
    const changes = this.changes.splice(0)
    const held = new Set(this.held)
    const names = new Set([...this.handlers.press.keys(), ...this.handlers.release.keys()])
    for (const { key, down } of changes) {
      const bound = [...names].filter((name) => this.keysOf(name).includes(key))
      const before = bound.map((name) => this.keysOf(name).some((k) => held.has(k)))
      if (down) held.add(key)
      else held.delete(key)
      bound.forEach((name, i) => {
        const after = this.keysOf(name).some((k) => held.has(k))
        if (after === before[i]) return
        const fns = this.handlers[after ? 'press' : 'release'].get(name)
        if (fns) for (const fn of [...fns]) fn()
      })
    }
    this.held = held
  }

  private keysOf(name: string): readonly string[] {
    return this.bindings.get(name) ?? [name]
  }

  /**
   * Ends an update: `wasPressed()` and `wasReleased()` are true only between `update()` and this.
   * `Game` calls it at the end of each step; a game with a loop of its own calls it at the end of
   * each tick. Without it a press would read as new on every tick.
   */
  endStep(): void {
    this.pressed.clear()
    this.released.clear()
  }

  /**
   * Stops listening for input and gives the element back the `touch-action` it had. `Game.destroy()`
   * calls this.
   */
  destroy(): void {
    for (const fn of this.cleanup) fn()
    this.cleanup.length = 0
  }

  private matches(name: string, test: (key: string) => boolean): boolean {
    const keys = this.bindings.get(name)
    return keys ? keys.some(test) : test(name)
  }

  private isBound(key: string): boolean {
    for (const keys of this.bindings.values()) if (keys.includes(key)) return true
    return false
  }

  private press(key: string): void {
    if (this.down.has(key)) return
    this.down.add(key)
    this.changed(key, true)
  }

  private release(key: string): void {
    if (this.down.delete(key)) this.changed(key, false)
  }

  private changed(key: string, down: boolean): void {
    ;(down ? this.pressed : this.released).add(key)
    this.changes.push({ key, down })
  }

  /**
   * Moves the pointer and presses or releases it to match a primary pointer's main button. While
   * one pointer holds the press, events from any other (an idle mouse beside a touch) are ignored.
   */
  private pointerEvent(e: PointerEvent): void {
    if (this.pressedBy !== null && e.pointerId !== this.pressedBy) return
    this.movePointer(e)
    if (!e.isPrimary) return
    this.extraButtons(e)
    if (!this.pointer.down && primaryPressed(e)) {
      this.pointer.down = true
      this.pressedBy = e.pointerId
      this.press('pointer')
      this.element.setPointerCapture?.(e.pointerId)
    } else if (this.pointer.down && !primaryHeld(e)) {
      this.pointerUp()
    }
  }

  /**
   * Presses and releases the other mouse buttons. As with the main button, a press needs that
   * button to change in this event, so one held through a blur does not press again on a move.
   */
  private extraButtons(e: PointerEvent): void {
    for (const { name, button, bit } of EXTRA_BUTTONS) {
      const held = (e.buttons & bit) !== 0
      const pressedNow = held && e.button === button && (e.type === 'pointerdown' || e.type === 'pointermove')
      if (pressedNow && !this.down.has(name)) {
        this.press(name)
        this.extraBy = e.pointerId
        // So the release still arrives if the mouse leaves the game before the button comes up.
        this.element.setPointerCapture?.(e.pointerId)
      } else if (!held && this.down.has(name)) this.release(name)
    }
    if (!EXTRA_BUTTONS.some(({ name }) => this.down.has(name))) this.extraBy = null
  }

  /** A cancelled pointer reports no buttons, so cancelling it releases whatever it held. */
  private releaseExtraButtons(): void {
    for (const { name } of EXTRA_BUTTONS) this.release(name)
    this.extraBy = null
  }

  private wantsRightClick(): boolean {
    if (this.handlers.press.has('pointer:right') || this.handlers.release.has('pointer:right')) return true
    return this.isBound('pointer:right')
  }

  private pointerUp(): void {
    this.pointer.down = false
    this.pressedBy = null
    this.release('pointer')
  }

  private gesture(): void {
    if (this.gestured) return
    this.gestured = true
    this.onFirstGesture?.()
  }

  private movePointer(e: PointerEvent): void {
    const r = this.element.getBoundingClientRect()
    this.pointer.x = e.clientX - r.left
    this.pointer.y = e.clientY - r.top
  }

  private pollGamepads(): void {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return
    const now = new Set<string>()
    for (const pad of navigator.getGamepads()) {
      if (!pad) continue
      pad.buttons.forEach((b, i) => {
        const name = PAD_BUTTONS[i]
        if (name && b.pressed) now.add(name)
      })
      const [x = 0, y = 0] = pad.axes
      if (x < -STICK_THRESHOLD) now.add('pad:left')
      if (x > STICK_THRESHOLD) now.add('pad:right')
      if (y < -STICK_THRESHOLD) now.add('pad:up')
      if (y > STICK_THRESHOLD) now.add('pad:down')
    }
    for (const k of now) if (!this.padDown.has(k)) this.changed(k, true)
    for (const k of this.padDown) if (!now.has(k)) this.changed(k, false)
    this.padDown = now
  }

  private listen<K extends keyof WindowEventMap & keyof HTMLElementEventMap>(
    target: Window | HTMLElement,
    type: K,
    fn: (e: WindowEventMap[K] & HTMLElementEventMap[K]) => void,
  ): void {
    const handler = fn as EventListener
    target.addEventListener(type, handler)
    this.cleanup.push(() => target.removeEventListener(type, handler))
  }
}
