# Yusaf Arcade

A collection of arcade, learning, puzzle and board games for kids, built with [Phaser 3](https://phaser.io/), [three.js](https://threejs.org/), TypeScript and Vite. Made to be played on an iPad.

**Play it live:** https://awaismirza.github.io/YusafArcade/

## Games

- **Arcade and Puzzles** include the runner, Flappy Bird, Snake, Mini Sudoku and Code the Robot.
- **[Learn](https://awaismirza.github.io/YusafArcade/?tab=learn)** has nine core games and six learning labs. In the labs, children build words in Sound Orchard, sequence stories in Story Loom, count Australian coins in Market Maths, weigh parcels in Balance Bureau, read notes in Melody Trail and connect lamps in Circuit Garden.
- **[3D Arena](https://awaismirza.github.io/YusafArcade/?tab=arena)** features Turbo Karts, Bomb Blast, Air Hockey, Tank Commander, Mini Golf World, Sky Relay, Tidal Drift, Prism Foundry and Moonbound Express.
- **Board Games** includes four 3D classics (Checkers, Chess, Ludo and Snakes & Ladders) and [Babytula](https://awaismirza.github.io/YusafArcade/?play=Babytula), an illustrated rescue adventure for one player or two sharing an iPad. Guide hatchlings back to the nest across six tidal boards.

## Commands

| Command | Description |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Start the local dev server (port 5173) |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the rules tests (chess, checkers, Ludo, Snakes & Ladders) |

## Project rules

Every game must work on an iPad browser and multiplayer is local only (pass-and-play). See [`AGENTS.md`](AGENTS.md) and [`docs/SPEC.md`](docs/SPEC.md).

## Deploying

A push to `main` runs the GitHub Pages workflow, which builds and publishes the Vite app. Link directly to the puzzle collection with `?tab=puzzles` or to a specific game with its scene key, for example `?play=Prism`.
