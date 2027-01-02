# Islands

A small game with a custom game state model, built on [iio Engine](https://docs.iioengine.com/): islands
on a hex grid. Click a tile to raise it, shift-click to lower it; the tide takes low land beside
the sea.

```bash
npm install
npm run dev     # the game, in a browser
npm run check   # type check, layer checks, tests and build
```

It is a starting point: replace the islands with your game and keep the layout. `AGENTS.md` and
`docs/architecture/` say how the code is laid out and what holds it together.
