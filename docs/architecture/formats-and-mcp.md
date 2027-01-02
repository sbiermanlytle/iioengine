# Formats and MCP

Part of [Architecture](index.md).

iio Engine owns two things an agent needs from outside a game's repository: the formats a game's art and
scenes are handed over in, and the knowledge of how to build on iio. The formats are files. The
knowledge is also served by an MCP server, Varia MCP, for agents that cannot read the installed
package.

## Who does what

| Part | Job |
|---|---|
| **iio Engine** | The base games are built on. It owns the formats: the asset manifest and the scene description. It is files and commands in the game's repository, and runs no server |
| **Varia MCP** | A remote MCP server, run by iio Engine's maker. It gives an agent iio's guide, docs, templates and formats as tools |

## The formats

From `iioengine/formats` (to come), each published as JSON Schema with a parser.

- **Asset manifest.** The images, sprite sheets and sounds of one game: where each is loaded from
  and what it is for. A part every game shares, and a part a template defines for its own
  settings.
- **Scene description.** A scene's view, its grid and the things placed in it, as plain data. A
  template loads it; a game with a custom game state model reads it into its own state.
- **A version in every file.** iio Engine ships the migration from each old version, with a fixture per
  version in its tests.
- **Parsed, never cast.** A parser returns a typed value or a list of errors.

## Varia MCP

A remote MCP server. Its tools are about building on iio Engine:

- **The guide and the docs** for a version of iio Engine: the agents' guide, these architecture pages,
  the guide pages and the API reference, to read whole or to search.
- **The templates**, each with the schema of its settings.
- **The formats**: the schemas, and a check of a manifest or a scene description against them
  that answers with a typed value or a list of errors, as the parser does.
- **A new game's layout**: what `npx iioengine init` writes, as files.

**The server's own list of tools is the one to trust.** It lists a tool only once that tool is
released, and this page names none, so that no agent plans around a tool that is not there. Read
the list when you connect; do not call a tool it does not list.

What to rely on:

- **With a shell, prefer the package.** In a repository with `node_modules`, read the guide and
  the types from the installed package, and run there whichever of iio Engine's commands that version
  has ([The linter](linter.md#status) says which exist): they match the installed version
  exactly. Varia MCP is for an agent that has no shell, or no project yet.
- **A tool says which version of iio Engine it answers for.** Ask for the version the game has
  installed.
- **It reads and writes nothing in the game's repository.** What it returns is text and files for
  you to place.

## What iio Engine does not do

- The engine itself runs no server and needs none. The checks and the test kit are commands in the
  game's repository, where an agent already has a shell.
- It holds no user data and makes no art. Art made elsewhere reaches a game as files and a
  manifest valid against iio Engine's schema, whoever made them.

## Status

To come: `iioengine/formats`, both schemas, the templates that read them, and Varia MCP.

True today: assets are loaded by name with `game.assets.load(...)`, as
[Assets and sound](../guide/assets.md) describes. A game that wants a manifest now defines its own
type and parser.
