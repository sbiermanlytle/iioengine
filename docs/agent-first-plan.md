# iio Engine: agent-first redesign plan (2026-12-31)

**Summary (2026-12-31):** iio stops trying to be the whole engine of every game and becomes the
base an AI agent builds a game's own engine on. A game's top (its data model, its tick and its
render loop) is written for that game. Underneath it sits a kernel of small, verified modules that
iio ships. Around it sit rules a machine checks and tools an agent uses to verify its own work. The
iio 2 entity API stays, as one ready-made top for small games. Neptune becomes the MCP server
through which an agent reaches a user's Varia data, and iio owns the formats that data is handed
over in. Code from a private game, Hex Colony included, comes into iio only when its owner says so
for that code. Nothing here is built yet; this file is the plan, and it is removed once the work
lands.

## Why

Three findings, from comparing iio 2 with Hex Colony (`sbiermanlytle/ai-city-builder`), a game
written by agents with no engine:

- **The two disagree about who owns the game, and the game is right for its size.** iio's `Scene`
  owns `Entity` objects that behaviours change; `Game.render` lists, projects and sorts every
  entity each frame. Hex Colony keeps state in typed arrays behind commands and a fixed tick, and
  draws by walking tile rows back to front with no allocation. Putting one on the other means
  mirroring every unit into an entity each tick. Hex Colony already draws in 34 to 39 ms against a
  12 ms budget.
- **What an engine gives an agent is not shorter code.** Typing is free for an agent, and it does
  not need complexity hidden to follow it. What it cannot get for free is knowledge that has been
  checked: chorded mouse buttons, audio unlock, frame timing, pixel ratios. Checking is the scarce
  thing, not writing.
- **Hex Colony's most valuable parts are not game code.** Its `AGENTS.md` index and topic files,
  its three checkers (`tools/check-architecture.mjs`, `check-pure.mjs`, `check-assertions.mjs`) and
  its perf harness are what keep agents' work sound. None of it is specific to hexes, and iio has
  no equivalent to offer a game.

So the shape iio recommends is a hybrid: a bespoke top per game, on a shared verified bottom, with
shared constraints. A universal engine earns its place where the hard part is not code (editors,
console ports, an ecosystem). For a 2D browser game it is not.

## What agent-first means here

These replace "short, declarative, chainable, sensible defaults" as the goals new work is judged
by. The entity top keeps that feel; the kernel does not aim for it.

1. **Verified over convenient.** A module is in iio because it is tested and measured, not because
   it saves lines.
2. **Explicit over implicit.** No argument guessing, no default that changes behaviour without
   being named, no work done as a side effect of a call that does not say so.
3. **Rules a machine checks.** A rule that matters has a check, the check says which rule broke,
   why it exists and what to do, and its known limits are written down.
4. **Read whole.** Small files, one concept each, no module-level state. Docs are an index and
   topic files, each with a Status section saying what is not yet true.
5. **Deterministic by default.** Game rules take a seed and a tick number, run in Node, and can be
   replayed.
6. **Measured.** A budget, a harness that times a fixed scene, and a log. No speed claim from
   reading code.
7. **The agent can check its own work.** Run headless, hash the state, replay inputs, render a
   frame to an image, time it. A person reads the report, not the code.
8. **Promoted on second use, and on the owner's word.** Code moves into iio when a second top
   needs it, never before, and never from a private game without its owner's approval.

## The layers

```
the game's top        state, commands, tick rules, render loop and passes, panels
                      written per game, lives in the game's repository
  ↑ may use
private layers        features built on iio that are not public: their own packages or
(optional)            folders, outside this repository
  ↑
iio tops              iioengine             the iio 2 entity engine, as it is today
(optional)            iioengine/templates/* whole games driven by a manifest (PR #89)
  ↑
iio kernel            iioengine/kernel      runs anywhere: clock, random numbers, grids,
                                            projections, camera maths, collision tests,
                                            commands and events, state hash, saves
                      iioengine/browser     needs a page: input, assets and audio, the
                                            Renderer and its backends, caches, perf spans
  beside all of it
iio checks            npx iioengine check   layer imports, purity, sizes, assertions
iio harness           iioengine/harness     headless runs, replay, perf run and ablate,
                                            render to image
iio formats           iioengine/formats     manifest and scene schemas, with parsers
```

Rules for the kernel:

- **A kernel module imports nothing from a top.** `Game`, `Scene` and `Entity` are built on the
  kernel, not the other way round. iio checks this on itself with its own checker.
- **`iioengine/kernel` type-checks with no browser types.** A game's pure layers can then import it
  and still pass the purity check. Today rule 9 of `AGENTS.md` (no DOM in `Scene`, `Entity`,
  behaviours or collisions) is held by review only.
- **The strict form goes in the kernel; convenience goes in a top.** Where the entity top wants a
  default and Hex Colony wants no allocation, the kernel takes `out` arguments and explicit
  options, and the entity top wraps it.
- **Each module can be used alone** and states its cost: what it allocates, and when.
- **No runtime dependencies**, as now.

### What goes in the kernel, and from where

| Module | Starts from | Entry |
|---|---|---|
| Fixed-step clock (ticks owed, catch-up cap, how far into the next tick) | iio `Loop`, Hex Colony `TickClock` | kernel |
| Seeded random numbers, noise | Hex Colony `core/rng.ts`, `core/noise.ts` | kernel |
| Grids: square, isometric and hex coordinates, neighbours, distance, lines | iio `tilemap` and projections, Hex Colony `core/hex.ts` | kernel |
| Projections and camera maths | iio `projection/`, `core/camera.ts` | kernel |
| Collision shape tests, spatial hash | iio `collision/` | kernel |
| Commands, events, state hash, versioned saves | Hex Colony `sim/` patterns | kernel |
| Input: actions, bindings, keyboard, pointer, gamepad, touch | iio `Input`, Hex Colony `input/` | browser |
| Assets: manifest, loader, sprite sheets, audio unlock | iio `Assets`, the manifest of PR #89 | browser |
| Drawing: the `Renderer` interface, `CanvasRenderer`, a batched backend to come | iio `render/` | browser |
| Caches: keyed, bounded, lazy, built within a time budget per frame | Hex Colony `render/caches/` rules | browser |
| Perf: spans, overlay, `scene`, `run`, `ablate`, `live` | Hex Colony `render/perf*.ts` | browser, harness |
| Platform: storage, device facts, page visibility, error reports | new | browser |

A row that names Hex Colony says where the idea was proven, not that its code will be copied. Hex
Colony is a private game; see [Private code](#private-code) for what may come from it and who
decides.

What stays in a game: its state layout, its rules, its passes, its pathfinding, its panels. If a
second game writes the same thing, that is when it can be promoted.

### The tops

- **The entity top** is `iioengine` as released in 2.0.0. It is the right choice for a small game,
  a demo, a tutorial or a preview: tens to hundreds of things on screen, rules that fit behaviours
  and collision handlers.
- **Templates** are whole games started from a manifest. Varia's previews use them.
- **A bespoke top** is the choice for anything large or long-lived: a simulation, a strategy game,
  thousands of tiles, saves, opponents. iio offers no library for it. It offers a recipe (the Hex
  Colony shape: layers, typed-array state, commands, a fixed tick, read-only passes), a scaffold
  that lays it out, and the checks that hold it in place.

`GUIDE.md` gains a first section, "Which top", that sends an agent to one of these before it
writes anything.

## Checks

The checks Hex Colony's `tools/` proved, shipped in the package and run by `npx iioengine check`.
The owner has approved porting them from that code ([Private code](#private-code)):

| Check | What it holds | Configured by |
|---|---|---|
| Layers | Which folder may import which; refuses the import forms it cannot read | a layer table in `iio.config.json` |
| Purity | The pure layers type-check with only the language's library | the same table: a layer marked `pure` |
| Sizes | A file's warning and hard line limits | `iio.config.json` |
| Assertions | `!` only on a read by number from a list | on or off |
| Lint rules | No clock, unseeded chance or locale formatting in pure layers | an ESLint config the package exports |
| Determinism | A fixed seed and command script reach the same state hash every run | a test helper in `iioengine/harness` |

- **Output for agents.** `--json` gives each failure a rule id, file, line, the reason for the rule
  and the plain way to fix it. Exit code 1 on a failure.
- **One source for the layer table.** The spec's table is written from `iio.config.json`, and the
  check fails when they differ. In Hex Colony today the two are kept in step by hand.
- **Limits stated.** The checks catch an honest mistake and are not a sandbox. Each ships with the
  list of what it does not see and what it refuses although harmless, as Hex Colony's `testing.md`
  has, so a review does not report those.
- **iio runs them on itself**, with the kernel, the tops and `box2d` as its layers.

## Specs

`npx iioengine init` lays out a new game for a bespoke top:

- `AGENTS.md` as an index only, a `CLAUDE.md` that imports it, and `docs/architecture/` with topic
  files (overview, conventions, simulation, rendering, input, assets, persistence, testing), each
  ending in a Status section.
- `iio.config.json` with the layer table, the folders, and the check, test and build scripts wired
  into one `npm run check`.
- A minimal game that runs: one command, one tick rule, one pass, one test, one perf scene.

The existing `npx iioengine agents` keeps its job for the entity top. Neither command changes text
it did not write.

## Harness

What lets an agent say "this works" without a person looking:

| Tool | What it answers |
|---|---|
| Headless run | Step the game in Node for N ticks from a seed and a command script |
| State hash and replay | Did this change alter the game's rules? Does a recorded session still end the same? |
| Input script | Feed device events to the adapters and read the actions that come out |
| Perf `run`, `ablate`, `live` | What does a frame of the reference scene cost, and which part of it? |
| Perf gate | Fail when a scene is over its budget by more than the measured noise |
| Render to image | Draw one frame of a scene to a PNG, for the agent to look at or compare with a kept one |

Render to image needs a canvas outside a browser. That is a development-only optional peer, never a
runtime dependency; which one is an open question below.

## MCP

Three parts, each with one job:

| Part | Job |
|---|---|
| **iio** | The base games are built on. It owns the formats: the asset manifest and the scene description. It is files and commands in the game's repository, and runs no server. |
| **Varia** | The app that holds a user's data: projects, scenes, render groups, images, and the manifests made from them. |
| **Neptune** | The MCP server. A remote server over HTTP, in front of the same API functions Varia's pages call. |

An agent building a game then works like this: it reads the guide from the installed package, asks
Neptune for the user's project and its manifest, writes the game against that manifest, runs
`npx iioengine check` and the harness locally, and asks Neptune for new art when the game needs it.

### What iio provides

- **Manifest schema, version 1.** PR #89's `PlatformerManifest` (`version`, `images` with a `role`
  and optional `animation` and `frame`, `settings`) is the start. It is split into a part every
  game shares (images, sheets, sounds, where each is loaded from, what each is for) and a part a
  template defines (its settings). Published as JSON Schema in the package, with a parser that
  returns a typed value or a list of errors and never casts.
- **Scene description.** A scene's perspective, grid and placed things as plain data, matching
  Varia's scenes. This settles the open question in `iio2-design.md` (a JSON format the engine
  loads, or code written against the API): data, loaded by a template or read by a bespoke top.
- **Versions and migrations.** A manifest names its version; iio ships the migration from each old
  version, with a fixture per version in the tests.
- **`--json` on every command**, so any agent with a shell reads results without scraping text.

### What Neptune provides

The tools are those of Neptune's own plan in the leviathan repository, which holds the design;
this table follows it. A tool marked "to come" waits for a Neptune route that does not exist yet.

| Group | Tool | What it does |
|---|---|---|
| Read | `list_projects` | The user's projects |
| Read | `get_project` | One project |
| Read | `list_scenes` | A project's scenes |
| Read | `list_render_groups` | A scene's render groups |
| Read | `list_renders` | The renders in a render group |
| Read | `list_images` | A project's images |
| Read | `get_scene_manifest` | A scene's manifest, valid against the schema iio publishes. To come |
| Read | `get_credits` | The user's credit balance |
| Read | `quote_render` | What a render would cost, before it is started. To come |
| Write | `create_scene` | Makes a scene in a project |
| Write | `create_render_group` | Makes a render group in a scene |
| Write | `start_render` | Starts a render, charged to the user's credits under the same rules as on the site. To come |
| Engine | `get_engine_guide` | iio's guide for a version, for agents with no shell and no `node_modules`. To come |
| Engine | `list_engine_templates` | Each template for a version, with the JSON Schema of its settings and manifest. To come |

Rules that carry over from Neptune's own architecture:

- **A tool is another way into an existing API function**, not new logic. It passes the same access
  gate, permissions, ownership checks, rate limits and audit log as the route does.
- **Closed unless opened.** A tool nobody decided to open is not offered.
- **Everything that costs is charged.** No tool is a free way to do what the site charges for.
- **Sign-in is the MCP specification's authorization for remote servers** (OAuth), tied to the
  user's Varia account. Read the current revision of the specification when this is built.

### Not planned

- An MCP server inside iio. Checks and the harness run in the game's repository, where an agent
  already has a shell; a second server would repeat them.
- Neptune running a user's game code.

## Order of work

Each step is one or a few pull requests, leaves `iioengine` 2.x working, and is additive: new
entries are minor versions. Nothing exported today changes or moves.

1. **Checks.** The three checkers and the lint rules with their tests, the config file and
   `--json`, ported from Hex Colony (approved). Run them on iio. Hex Colony then swaps its `tools/` for the package. This comes first
   because it cannot slow a frame and it tests the packaging.
2. **Kernel split, no behaviour change.** Move the code `Game`, `Scene` and `Entity` stand on
   behind `iioengine/kernel` and `iioengine/browser`; the root entry re-exports as before. The
   layer and purity checks hold the split.
3. **Harness, part one.** Perf spans, `run`, `ablate`, `live`, the state hash and replay. Hex
   Colony adopts them; iio's demos get a reference scene each.
4. **First shared runtime modules.** The clock, seeded random numbers, hex grid maths and input
   actions, each only where both the entity top and Hex Colony use it, and each from Hex Colony's
   code only with approval.
5. **Formats.** The manifest and scene schemas, parsers and migrations. PR #89's template reads
   the shared manifest.
6. **`init` and "Which top".** The scaffold, the recipe, the guide's new first section, and the
   README and design doc's goals rewritten to match.
7. **Neptune's MCP server**, to its own plan in leviathan, once step 5 has fixed the formats.
8. **Harness, part two.** Render to image and the perf gate.
9. **A batched drawing backend** behind `Renderer`, only if a measured scene cannot meet its budget
   on Canvas with its caches warm.

### The test for moving anything into iio

A module is promoted only when all of these hold, and the pull request shows each:

- If any of it comes from a private game, the owner approved moving that code, and the pull
  request says so ([Private code](#private-code)).
- Two tops use it (the entity top and a game, or two games).
- The game that gives it up ends with fewer lines, and its own checks pass.
- Its perf log shows no slowdown beyond the noise measured on the same machine.
- It arrives with its tests, its doc comments with units, and its cost stated.

## Private code

iio is public and MIT-licensed. Hex Colony is a private game that will be sold, and other games
built on iio may be private too. What is merged here is published for good, so the default runs
one way.

- **Nothing from a private game comes into iio unless its owner approves that code.** An agent
  asks before it copies, ports or closely rewrites any of it here, names the files, and waits for
  a yes. A yes covers the code it was given for, not the next module.
- **The pull request says where the code came from and that it was approved.** A review that finds
  private code with no such line reports it.
- **Advanced features are built in private layers first.** They sit on iio's public entries, in
  their own packages or folders outside this repository, and iio never imports them. After a game
  ships, its owner may release them into iio one at a time; each release is a decision of its own.
- **The second-use test still applies.** Approval lets code in; it does not make it belong. Code
  only one game needs stays in that game.
- **What is always fine without asking:** fixing iio so a private game can use it, adding an option
  or an entry a private layer needs, and writing something new here from iio's own code and public
  knowledge. Ideas, rules and measurements may be described; the code that embodies them may not
  be copied.
- **Approved to move from Hex Colony (2026-12-31):** the three checkers in `tools/` with their
  tests and lint rules; the `AGENTS.md` index and the topic files, as templates with what is
  particular to that game taken out; and the perf harness (spans, overlay, `run`, `ablate`,
  `live`), without its scenes. Nothing else is approved.
- **This plan's other steps are not approvals.** Each one that draws on Hex Colony is asked
  about when it starts.

For the kernel to carry private layers well, its entries must be enough to build on without
reaching inside: a private layer imports only what `package.json` exports, and a need it cannot
meet that way is a change to iio's public API, made in the open.

## What does not change

- The 2.x API, its five projections, `iioengine/box2d`, and the rules in `AGENTS.md`.
- No runtime dependencies. No media in git.
- `archived-v1/`.

## Risks

| Risk | What holds it |
|---|---|
| Private game code is published by mistake | The ask-first rule, the line in the pull request, and private layers as the default home |
| The kernel grows back into a universal engine | The promotion test; "stays in a game" is the default |
| Two tops pull a module two ways | The strict form goes in the kernel, the convenient one in a top |
| The checks give false confidence | Their limits are written beside them; they are not called a sandbox |
| No model has seen this engine in training | The guide, the specs and the types ship in the package, for the installed version |
| Two code styles meet (iio: no semicolons, `.js` imports, one `index.ts`; Hex Colony: semicolons, no barrels) | Ported code takes iio's style; a game keeps its own |
| Keeping the entity top and the kernel both sound costs time | The entity top is built on the kernel, so most fixes are made once |

## Open questions

1. **Additive in 2.x, or a 3.0?** This plan assumes additive. A 3.0 would let the root entry be
   reorganised and the package described as a kit first; nothing needs it yet.
2. **Entry names.** `iioengine/kernel` and `iioengine/browser`, or one entry per module so an
   import names exactly what it uses.
3. **The canvas for render to image.** A native canvas package for Node, or a headless browser.
   The first is lighter; the second draws exactly what a player sees.
4. **Where a generated game lives.** Varia holds its manifest and scenes. Whether Varia also holds
   the game's source, a link to its repository, or a hosted build is not decided.
5. **Shipping a private game.** How its build is protected (minified, obfuscated, or wrapped for
   a store such as Steam) is the game's question, not iio's; iio only has to work under whatever
   it chooses. Not yet looked into.
6. **Ejecting a module.** Whether `npx iioengine eject <module>` should copy a kernel module into a
   game to be changed there, with a note of the version it came from. It makes the top fully
   bespoke and gives up fixes from iio.
7. **What a manifest holds.** Neptune's plan requires only that `get_scene_manifest` answers
   something valid against iio's schema. Which part every game shares, which part a template
   defines, and whether a manifest carries anything beyond images and settings is not agreed
   between the two plans.
8. **Where a release publishes for Neptune.** `get_engine_guide` and `list_engine_templates` need
   each version's guide, template list and schemas somewhere Neptune can read them: the npm
   package, the docs site, or a file the release workflow writes.
9. **Plans in this repository.** `docs/architecture/docs-and-demos.md` says plans don't live here;
   this one is an exception. Whether later plans follow it or go back to leviathan is not decided.
