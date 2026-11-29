export type Card = { suit: number; rank: number };
export type Play = { player: number; card: Card };
export type State = { hands: Card[][]; pile: Play[]; turn: number; opening: boolean; message: string; loser: number | null };
export function deal(random = Math.random): State {
  const deck: Card[] = [];
  for (let suit = 0; suit < 4; suit++) for (let rank = 2; rank <= 14; rank++) deck.push({ suit, rank });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hands: Card[][] = Array.from({ length: 6 }, () => []);
  deck.forEach((card, i) => hands[i % 6].push(card));
  hands.forEach(hand => hand.sort((a, b) => a.suit - b.suit || a.rank - b.rank));
  return { hands, pile: [], turn: hands.findIndex(h => h.some(c => c.suit === 0 && c.rank === 14)), opening: true, message: "The ace of spades opens the game.", loser: null };
}
export function legal(state: State): Card[] {
  const hand = state.hands[state.turn];
  if (state.opening) return hand.filter(c => c.suit === 0 && c.rank === 14);
  const lead = state.pile[0]?.card.suit;
  const following = hand.filter(c => c.suit === lead);
  return following.length ? following : hand;
}
export function play(state: State, card: Card): State {
  if (state.loser !== null || !legal(state).includes(card)) return state;
  const hands = state.hands.map(h => [...h]);
  hands[state.turn].splice(hands[state.turn].indexOf(card), 1);
  let pile = [...state.pile, { player: state.turn, card }];
  const lead = pile[0].card.suit;
  const thulla = card.suit !== lead;
  const highest = () => pile.filter(p => p.card.suit === lead).reduce((a, b) => a.card.rank > b.card.rank ? a : b).player;
  let message = "";
  let turn = state.turn;
  if (thulla) {
    turn = highest(); hands[turn].push(...pile.map(p => p.card));
    hands[turn].sort((a, b) => a.suit - b.suit || a.rank - b.rank);
    message = `Thulla! Player ${turn + 1} picks up ${pile.length} cards and leads.`;
    pile = [];
  } else {
    const stillToPlay = Array.from({length: 6}, (_, i) => (state.turn + i + 1) % 6).filter(p => hands[p].length && !pile.some(x => x.player === p));
    if (stillToPlay.length) turn = stillToPlay[0];
    else {
      const winner = highest(); pile = [];
      turn = hands[winner].length ? winner : Array.from({length: 6}, (_, i) => (winner + i + 1) % 6).find(p => hands[p].length) ?? winner;
      message = "Everyone followed suit. The trick is cleared.";
    }
  }
  const active = hands.map((h, i) => h.length ? i : -1).filter(i => i >= 0);
  let loser = active.length === 1 && pile.length === 0 ? active[0] : null;
  if (active.length === 2 && pile.length === 0 && !hands[active[0]].some(a => hands[active[1]].some(b => a.suit === b.suit))) {
    loser = turn;
    message = "The final hands have no suit in common. The next leader is Bhabhi.";
  }
  return { hands, pile, turn, opening: false, message, loser };
}
