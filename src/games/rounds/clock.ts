import { int, pickOf, withCorrect } from "./rng";
import type { Rng } from "./types";

const HOUR = 60;
const CYCLE = 12 * HOUR;
export const clockTime = (time: number): string => {
  const minutes = ((time % CYCLE) + CYCLE) % CYCLE;
  return `${Math.floor(minutes / HOUR) || 12}:${String(minutes % HOUR).padStart(2, "0")}`;
};

export function clockRound(tier: 0 | 1, round: number, rng: Rng) {
  const minute = pickOf(rng, tier ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] : round <= 5 ? [0, 30] : [0, 15, 30, 45]);
  const start = int(rng, 0, 11) * HOUR + minute;
  const hour = Math.floor(start / HOUR) || 12;
  const duration = pickOf(rng, tier ? [20, 25, 35, 45, 55, 65, 75, 90] : [15, 30, 45]);
  let prompt: string;
  let model: string;
  let explain: string;
  let answer: string;
  let wrong: string[];

  if (round <= 5) {
    prompt = "What time do the hands show?";
    model = "Short hand → hours\nLong hand → minutes";
    answer = clockTime(start);
    wrong = [start + 60, start + 5, start + 30].map(clockTime);
    explain = `The hour hand has reached ${hour}. Count by fives from 12 to read ${minute} minutes.`;
  } else if (round > 10 && round % 2 === 1) {
    prompt = "How long until the finish time?";
    model = `Finish time\n${clockTime(start + duration)}`;
    answer = `${duration} min`;
    wrong = [duration + 5, duration + 15, duration + 30].map(n => `${n} min`);
    const beforeHour = HOUR - minute;
    explain = duration > beforeHour
      ? `Count ${beforeHour} min to ${clockTime(start + beforeHour)}, then ${duration - beforeHour} more. Total: ${duration} min.`
      : `Count forward from ${clockTime(start)} to ${clockTime(start + duration)} in fives. That is ${duration} minutes.`;
  } else {
    const back = round > 10 || (tier === 1 && round % 2 === 0);
    prompt = back ? "What time did the trip start?" : "What time will the trip finish?";
    model = `${back ? "Finish" : "Start"} on the clock\nTrip length: ${duration} min`;
    const end = start + (back ? -duration : duration);
    answer = clockTime(end);
    wrong = [start, end + 60, end - 5, end + 15].map(clockTime);
    explain = `From ${clockTime(start)}, count ${back ? "back" : "forward"} ${duration} minutes (${duration / 5} jumps of five) to ${answer}.`;
  }
  return { prompt, model, start, answer, explain, ...withCorrect(rng, answer, wrong) };
}
