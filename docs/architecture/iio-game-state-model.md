# iio game state model

Part of [Architecture](index.md).

A game state model defines how a game represents its world, updates its state each tick, and renders it. iio Engine supports two architectural approaches:

- **The iio Engine game state model.** An iio `Scene` contains `Entity` objects that represent the game world. iio Engine updates and renders these entities.
- **A custom game state model.** The game maintains its own state, simulation rules, and rendering pipeline without using a `Scene`. It uses shared functionality from the iio Engine kernel.

Choose a game state model before implementing the game. Switching models later typically requires substantial changes to the game's architecture.

## Available approaches

| Approach | Architecture | Best suited for |
|---|---|---|
| **iio Engine game state model** (`iioengine`) | A `Scene` holds `Entity` objects. Behaviors and collision handlers update those entities. `Game` projects, sorts, and draws every entity each frame. | Games, demos, tutorials, and previews whose rules fit the entity model and whose rendering workload stays within a measured frame budget. |
| **Game template** (`iioengine/templates/*`, to come) | A complete game built on the iio game state model, configured through a manifest of images and settings. | Displaying art in a playable scene without writing game-specific code. |
| **Custom game state model** | The game implements its own state representation, simulation tick, and render loop using the shared kernel. | Deterministic simulations, games with thousands of map tiles, or games that require specialized rendering or state management. |

## Choosing the right model

Use the iio game state model by default. It requires less game-specific code, and `GUIDE.md` provides recipes for common gameplay features, including opponents, waves, scores, levels, and persisted high scores.

A custom game state model requires the game to implement its own simulation loop, rendering pipeline, input integration, and tests. Choose a custom model when at least one of the following requirements applies:

- **Independent simulation state.** The game requires a single authoritative state object represented as plain data and modified only through commands. Rendering displays that state without owning it. In the iio game state model, entities themselves represent game state.
- **Deterministic replay or comprehensive saves.** The game must reproduce a recorded session exactly, restore a saved session without changing subsequent gameplay, or support automated simulation tests that execute thousands of ticks. These requirements follow from [the determinism contract](custom-game-state-model.md#determinism) and require a single authoritative state representation.
- **Measured performance limitations.** Representing each game object as an entity and sorting all entities each frame exceeds the game's performance budget in a representative scene. Make this decision based on measurements, not anticipated entity counts or performance assumptions.
- **Specialized rendering requirements.** The game needs a rendering strategy that the entity renderer cannot provide, such as traversing a map in grid order, caching layers as images, or organizing render passes to share work across thousands of tiles.

Project size, development duration, and the presence of computer-controlled opponents do not independently justify a custom model. If none of the four requirements applies, use the iio game state model. If the game eventually outgrows it, identify the specific limitation before changing architectures.

## Combining state models

A game with a custom game state model should generally use kernel modules directly rather than maintain a second, synchronized representation of every game object in an iio Engine `Scene`. Maintaining both representations introduces storage overhead and requires synchronization on each tick.

A hybrid approach is appropriate for a small game that requires independent state and deterministic replay but does not have specialized rendering or performance requirements. In this approach, **the game owns its simulation state and uses the iio Engine scene exclusively for presentation**.

- Keep all simulation state and rules in the game's pure state model. Apply changes through commands.
- Create entities from the authoritative game state for rendering. Simulation rules must never read those entities.
- Use `Game` for input handling, camera management, and rendering.
- Advance the game's simulation once per fixed step within the scene's update and synchronize entity positions during that update. The engine can then interpolate entity positions between ticks as it normally would.

The main cost of this approach is synchronizing the game state with its visual representation. Limit its use to small games where that overhead remains acceptable.

## Trade-offs

- **The iio game state model** provides built-in state management, behaviors, collision handling, and rendering. In exchange, the game has less control over how state is represented and how each frame is rendered. Rendering cost increases with the number of entities.
- **Game templates** provide a complete, ready-made game. Customization is limited to the art and settings supported by the template.
- **A custom game state model** provides direct control over state, simulation rules, and rendering. The game must implement its own behaviors, collision rules, and draw order to meet its specific requirements.

## Status

Available today:

- The iio Engine game state model.

To come:

- Game templates through `iioengine/templates/*`.
- Dedicated kernel exports for custom game state models. See [The kernel](kernel.md) for the existing exports available in the meantime.
