export type Difficulty = "easy" | "challenge";
export type Move = number | "wait";
export interface Edge {
  a: number;
  b: number;
  phase?: 0 | 1;
}
export interface Chapter {
  name: string;
  intro: string;
  nodes: { x: number; y: number }[];
  edges: Edge[];
  home: number;
  hatchlings: number[];
  lanterns: number[];
  budgets: Record<Difficulty, number>;
}
export interface GameState {
  position: number;
  turn: number;
  remaining: number;
  carrying: number | null;
  rescued: number[];
  lit: number[];
  status: "playing" | "won" | "lost";
}

const stone = (x: number, y: number) => ({ x, y });
const path = (a: number, b: number, phase?: 0 | 1): Edge => ({ a, b, phase });

export const CHAPTERS: Chapter[] = [
  {
    name: "Pebble Cove",
    intro: "A little shell peeks out by the shore. Bring the hatchling home.",
    nodes: [stone(.10, .50), stone(.48, .23), stone(.48, .77), stone(.87, .50)],
    edges: [path(0, 1), path(0, 2), path(1, 3), path(2, 3)],
    home: 0, hatchlings: [3], lanterns: [], budgets: { easy: 10, challenge: 4 },
  },
  {
    name: "Reed Narrows",
    intro: "Watch the tide in the reeds. Wait a turn to open the crossing.",
    nodes: [stone(.10, .50), stone(.38, .50), stone(.65, .20), stone(.65, .80), stone(.90, .50)],
    edges: [path(0, 1), path(1, 2, 0), path(2, 4), path(2, 3), path(3, 4)],
    home: 0, hatchlings: [4], lanterns: [], budgets: { easy: 14, challenge: 8 },
  },
  {
    name: "Firefly Fork",
    intro: "Two hatchlings call from opposite banks. A lantern gives two extra turns.",
    nodes: [stone(.10, .50), stone(.36, .50), stone(.62, .15), stone(.62, .85), stone(.89, .50)],
    edges: [path(0, 1), path(1, 2), path(1, 3, 1), path(2, 4), path(3, 4)],
    home: 0, hatchlings: [2, 4], lanterns: [3], budgets: { easy: 15, challenge: 9 },
  },
  {
    name: "Mangrove Bend",
    intro: "Follow the roots around the lagoon. Each striped crossing has its own rhythm.",
    nodes: [stone(.10, .50), stone(.36, .15), stone(.36, .85), stone(.63, .15), stone(.63, .85), stone(.89, .50)],
    edges: [path(0, 1), path(0, 2), path(1, 3, 0), path(2, 4), path(3, 4, 1), path(3, 5), path(4, 5, 0)],
    home: 0, hatchlings: [3, 5], lanterns: [4], budgets: { easy: 17, challenge: 10 },
  },
  {
    name: "Moonlit Delta",
    intro: "Three little shells shine under the moon. Carry each one back to the nest.",
    nodes: [stone(.10, .50), stone(.36, .12), stone(.36, .50), stone(.36, .88), stone(.63, .12), stone(.63, .50), stone(.63, .88), stone(.90, .50)],
    edges: [path(0, 1), path(0, 2, 0), path(0, 3), path(1, 4), path(2, 5), path(3, 6, 1), path(4, 5, 0), path(5, 6), path(4, 7), path(6, 7)],
    home: 0, hatchlings: [4, 6, 7], lanterns: [5], budgets: { easy: 23, challenge: 15 },
  },
  {
    name: "Starfish Sound",
    intro: "Two lanterns mark the long way home. Read the tide to reach the far bank.",
    nodes: [stone(.10, .12), stone(.10, .50), stone(.10, .88), stone(.36, .12), stone(.36, .50), stone(.36, .88), stone(.63, .12), stone(.63, .50), stone(.63, .88), stone(.90, .50)],
    edges: [path(1, 0), path(0, 3), path(1, 4, 1), path(1, 2), path(2, 5, 0), path(3, 6, 0), path(4, 5), path(4, 7), path(5, 8), path(6, 7, 1), path(7, 9, 0), path(8, 9)],
    home: 1, hatchlings: [6, 8, 9], lanterns: [3, 5], budgets: { easy: 27, challenge: 20 },
  },
];

export function startGame(chapter: Chapter, difficulty: Difficulty): GameState {
  return {
    position: chapter.home, turn: 0, remaining: chapter.budgets[difficulty],
    carrying: null, rescued: [], lit: [], status: "playing",
  };
}

export function isEdgeOpen(edge: Edge, turn: number): boolean {
  return edge.phase === undefined || edge.phase === turn % 2;
}

export function legalMoves(chapter: Chapter, state: GameState): Move[] {
  if (state.status !== "playing") return [];
  const moves: Move[] = [];
  for (const edge of chapter.edges) {
    if (!isEdgeOpen(edge, state.turn)) continue;
    if (edge.a === state.position) moves.push(edge.b);
    if (edge.b === state.position) moves.push(edge.a);
  }
  moves.push("wait");
  return moves;
}

export function applyMove(chapter: Chapter, state: GameState, move: Move): GameState {
  if (!legalMoves(chapter, state).includes(move)) return state;
  const next: GameState = { ...state, turn: state.turn + 1, remaining: state.remaining - 1 };
  if (move !== "wait") {
    next.position = move;
    if (move === chapter.home && next.carrying !== null) {
      next.rescued = [...next.rescued, next.carrying];
      next.carrying = null;
    } else if (next.carrying === null && chapter.hatchlings.includes(move) && !next.rescued.includes(move)) {
      next.carrying = move;
    }
    if (chapter.lanterns.includes(move) && !next.lit.includes(move)) {
      next.lit = [...next.lit, move];
      next.remaining += 2;
    }
  }
  if (next.rescued.length === chapter.hatchlings.length) next.status = "won";
  else if (next.remaining === 0) next.status = "lost";
  return next;
}

/** Breadth-first search gives a shortest rescue route from the player's actual position. */
export function solve(chapter: Chapter, start: GameState): Move[] | null {
  const queue: { state: GameState; route: Move[] }[] = [{ state: start, route: [] }];
  const visited = new Set<string>();
  for (let i = 0; i < queue.length; i++) {
    const { state, route } = queue[i];
    if (state.status === "won") return route;
    // With the same lanterns and tide, the earliest visit has the most turns left.
    const key = [state.position, state.turn % 2, state.carrying, [...state.rescued].sort().join(","), [...state.lit].sort().join(",")].join("/");
    if (visited.has(key)) continue;
    visited.add(key);
    for (const move of legalMoves(chapter, state)) {
      const next = applyMove(chapter, state, move);
      if (next.status !== "lost") queue.push({ state: next, route: [...route, move] });
    }
  }
  return null;
}
