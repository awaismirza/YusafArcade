/** Bomb Blast stage ladder: eight arenas, each adding a hazard or a tougher crowd. Pure: no three.js, no DOM. */
import { Arena, F_BELT_D, F_BELT_L, F_BELT_R, F_BELT_U } from "./rules";

export type Theme = "meadow" | "hedge" | "frost" | "factory" | "lab" | "ruins" | "forge" | "storm";
export type Stage = Arena & {
  id: string;
  name: string;
  blurb: string;
  theme: Theme;
  /** 1 (gentle) to 5 (expert). */
  difficulty: number;
  /** Computer players on the ladder, and how well they play: 0 sleepy, 1 normal, 2 hunter. */
  bots: number;
  skill: number;
  shrinkAt: number;
  shrinkStep: number;
};

/** A clockwise ring of belts on the even rows and columns `inset` cells in from the edge. */
const beltRing = (inset: number): [number, number, number, number, number][] => [
  [inset, inset, 12 - inset * 2, 1, F_BELT_R],
  [12 - inset, inset, 1, 10 - inset * 2, F_BELT_D],
  [inset + 1, 10 - inset, 12 - inset * 2, 1, F_BELT_L],
  [inset, inset + 1, 1, 10 - inset * 2, F_BELT_U],
];

export const STAGES: Stage[] = [
  { id: "meadow", name: "Sunny Meadow", theme: "meadow", difficulty: 1, bots: 1, skill: 0, crates: 0.6, shrinkAt: 100, shrinkStep: 0.7, blurb: "Plain crates and one sleepy computer." },
  { id: "hedge", name: "Hedge Rooms", theme: "hedge", difficulty: 2, bots: 2, skill: 0, pillars: "rooms", powers: ["kick"], shrinkAt: 90, shrinkStep: 0.65, blurb: "Tight rooms. Find the boot to kick bombs!" },
  { id: "frost", name: "Frost Pond", theme: "frost", difficulty: 2, bots: 2, skill: 1, pillars: "open", ice: [[3, 2, 7, 7]], powers: ["shield"], shrinkAt: 80, shrinkStep: 0.6, blurb: "Ice in the middle: you slide until you bump." },
  { id: "factory", name: "Belt Factory", theme: "factory", difficulty: 3, bots: 2, skill: 1, belts: beltRing(2), powers: ["kick", "pierce"], shrinkAt: 75, shrinkStep: 0.6, blurb: "Belts carry you and your bombs around." },
  { id: "lab", name: "Portal Lab", theme: "lab", difficulty: 3, bots: 3, skill: 1, teles: [[2, 4, 10, 6], [6, 0, 6, 10]], powers: ["shield", "kick"], shrinkAt: 70, shrinkStep: 0.55, blurb: "Step on a portal to pop out of its twin." },
  { id: "ruins", name: "Crumbling Ruins", theme: "ruins", difficulty: 4, bots: 3, skill: 1, pillars: "open", crates: 0.82, powers: ["pierce", "shield"], shrinkAt: 30, shrinkStep: 0.75, blurb: "The walls fall in early. Race to the middle!" },
  { id: "forge", name: "Lava Forge", theme: "forge", difficulty: 4, bots: 3, skill: 2, belts: beltRing(2), teles: [[0, 5, 12, 5], [6, 4, 6, 6]], powers: ["kick", "pierce", "shield"], shrinkAt: 55, shrinkStep: 0.55, blurb: "Belts, portals and three hunters." },
  { id: "storm", name: "Blizzard Finale", theme: "storm", difficulty: 5, bots: 3, skill: 2, pillars: "open", ice: [[0, 2, 13, 7], [2, 0, 9, 11]], teles: [[4, 4, 8, 6]], crates: 0.78, powers: ["kick", "pierce", "shield"], shrinkAt: 40, shrinkStep: 0.5, blurb: "Ice everywhere, hunters, and a fast sudden death." },
];
