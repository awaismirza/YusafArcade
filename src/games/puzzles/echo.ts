export const ECHO_ROUNDS = 12;

/** Pads are numbered across each row, so paired neighbors are horizontal reflections. */
export function echoMission(stage: number, sequence: number[]) {
  if (stage <= 4) return { name: "Echo", rule: "Tap the lights in the same order", answer: [...sequence] };
  if (stage <= 8) return { name: "Rewind", rule: "Tap the lights in reverse order", answer: [...sequence].reverse() };
  return { name: "Mirror", rule: "Tap the opposite side in the same row", answer: sequence.map(p => p ^ 1) };
}
