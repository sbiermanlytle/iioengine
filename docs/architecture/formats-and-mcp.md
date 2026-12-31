# Formats and MCP

Part of [Architecture](index.md).

A game's art and scenes are often made somewhere else: by a person, in an app that holds their
projects. iio owns the formats that work is handed over in. An MCP server in front of that app
gives an agent the user's work in those formats.

## Who does what

| Part | Job |
|---|---|
| **iio** | The base games are built on. It owns the formats: the asset manifest and the scene description. It is files and commands in the game's repository, and runs no server |
| **The app** (iio Varia) | Holds a user's data: projects, scenes, groups of renders, images, and the manifests made from them |
| **The app's MCP server** | Gives an agent that data, with the user's sign-in, through the same access rules as the app's own pages |

Building a game then goes like this: read the guide from the installed package, ask the server for
the user's project and a scene's manifest, write the game against that manifest, run the checks
and the harness locally, and ask the server for new art when the game needs it.

## The formats

From `iioengine/formats` (to come), each published as JSON Schema with a parser.

- **Asset manifest.** The images, sprite sheets and sounds of one game: where each is loaded from
  and what it is for. A part every game shares, and a part a template defines for its own
  settings.
- **Scene description.** A scene's view, its grid and the things placed in it, as plain data. A
  template loads it; a game with its own top reads it into its own state.
- **A version in every file.** iio ships the migration from each old version, with a fixture per
  version in its tests.
- **Parsed, never cast.** A parser returns a typed value or a list of errors.

## The MCP server

A remote server the user signs in to. Its tools are in three groups. The server's own list is the
one to trust; this table says what to expect.

| Group | Tool | What it does |
|---|---|---|
| Read | `list_projects`, `get_project` | The user's projects |
| Read | `list_scenes` | A project's scenes |
| Read | `list_render_groups`, `list_renders` | A scene's groups of renders, and the renders in one |
| Read | `list_images` | A project's images |
| Read | `get_scene_manifest` | A scene's manifest, valid against iio's schema |
| Read | `get_credits`, `quote_render` | The user's balance, and what a render would cost |
| Write | `create_scene`, `create_render_group` | Make a scene in a project, or a group in a scene |
| Write | `start_render` | Start a render, charged to the user |
| Engine | `get_engine_guide`, `list_engine_templates` | iio's guide for a version, and each template with the schema of its settings |

What to rely on:

- **A tool does what the app does**, with the same permissions and limits. It is not a way round
  them.
- **Anything that costs the user is charged**, as it is in the app. Ask for a quote first, and do
  not start a render the user has not asked for.
- **The engine tools are for agents with no shell.** With a repository and `node_modules`, read
  the guide and the types from the installed package: they match the installed version.

## What iio does not do

- It runs no MCP server of its own. The checks and the harness are commands in the game's
  repository, where an agent already has a shell.
- It holds no user data and makes no art.

## Status

To come: `iioengine/formats`, both schemas, the templates that read them, and the MCP server with
every tool above.

True today: assets are loaded by name with `game.assets.load(...)`, as
[Assets and sound](../guide/assets.md) describes. A game that wants a manifest now defines its own
type and parser.
