---
name: iio-dev
description: Use when writing, changing or reviewing code in the iio Engine repository (src/, tests/, demos/, docs/), or when asked to check a change before opening a pull request, or when the user types /iio-dev. Points to AGENTS.md and the docs/dev-guides/ rule files and checks the change against them.
---

# Developing iio Engine

This skill holds no rules of its own. The rules are in `AGENTS.md` (loaded every session) and
`docs/dev-guides/`.

1. Follow `AGENTS.md`: its rules, commands and PR steps.
2. Read `docs/dev-guides.md`, then each `docs/dev-guides/` file its table names for what you
   are changing (always `testing.md` and `code-style.md` for code).
3. Before opening a PR, check the diff against each numbered rule in `AGENTS.md` and each rule in
   the files you read, and run `npm run typecheck`, `npm run check`, `npm run coverage` and `npm run build` (plus
   `npm run test:package` and `npm run lint:package` when packaging or an entry point changed, and
   `npm run docs:build` when `docs/` or the doc comments of exports changed).
   Report each rule the change breaks, or that is unclear, with the file and line.
4. When a rule and the code disagree, say so instead of picking one.
