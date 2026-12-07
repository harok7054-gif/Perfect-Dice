// Score a hand only after the physics engine has read all five upper faces.
export const CATEGORIES = [
  ["aces", "에이스", "1의 합"],
  ["deuces", "듀스", "2의 합"],
  ["threes", "트레이", "3의 합"],
  ["fours", "포", "4의 합"],
  ["fives", "파이브", "5의 합"],
  ["sixes", "식스", "6의 합"],
  ["choice", "초이스", "다섯 눈의 합"],
  ["fourKind", "포 다이스", "같은 눈 4개 이상"],
  ["fullHouse", "풀 하우스", "같은 눈 3개와 2개"],
  ["smallStraight", "스몰 스트레이트", "연속된 눈 4개"],
  ["largeStraight", "라지 스트레이트", "연속된 눈 5개"],
  ["yacht", "요트", "같은 눈 5개"],
].map(([id, label, hint]) => ({ id, label, hint }));
const freshSheet = () => Array(CATEGORIES.length).fill(null);
const yachtSlot = CATEGORIES.findIndex((category) => category.id === "yacht");
export const isYacht = (values) => values.length === 5 &&
  Number.isInteger(values[0]) && values[0] >= 1 && values[0] <= 6 &&
  values.every((value) => value === values[0]);
export function scoreHand(dice) {
  if (
    dice.length !== 5 ||
    dice.some((v) => !Number.isInteger(v) || v < 1 || v > 6)
  )
    throw new RangeError("A Yacht hand needs five settled dice.");
  const counts = [0, 0, 0, 0, 0, 0];
  for (const v of dice) counts[v - 1]++;
  const sum = dice.reduce((a, b) => a + b, 0);
  const peak = Math.max(...counts);
  let run = 0,
    longest = 0;
  for (const n of counts) {
    run = n ? run + 1 : 0;
    longest = Math.max(run, longest);
  }
  return [
    ...counts.map((n, i) => n * (i + 1)),
    sum,
    peak >= 4 ? sum : 0,
    peak === 5 || (counts.includes(3) && counts.includes(2)) ? sum : 0,
    longest >= 4 ? 15 : 0,
    longest === 5 ? 30 : 0,
    peak === 5 ? 50 : 0,
  ];
}
export function totals(sheet) {
  const upper = sheet.slice(0, 6).reduce((a, b) => a + (b ?? 0), 0);
  const bonus = upper >= 63 ? 35 : 0;
  return {
    upper,
    bonus,
    total: sheet.reduce((a, b) => a + (b ?? 0), 0) + bonus,
  };
}
export class YachtMatch {
  constructor(opponent = "cpu") {
    this.opponent = opponent;
    this.names =
      opponent === "cpu" ? ["나", "컴퓨터"] : ["플레이어 1", "플레이어 2"];
    this.sheets = [freshSheet(), freshSheet()];
    this.chanceUsed = [false, false];
    this.turn = 0;
    this.resetHand();
  }
  get player() {
    return this.turn % 2;
  }
  get round() {
    return Math.min(12, Math.floor(this.turn / 2) + 1);
  }
  get done() {
    return this.turn === 24;
  }
  get computer() {
    return !this.done && this.opponent === "cpu" && this.player === 1;
  }
  resetHand() {
    this.rolls = 0;
    this.chanceInProgress = false;
    this.values = Array(5).fill(null);
    this.held = Array(5).fill(false);
    this.phase = this.done ? "finished" : "ready";
  }
  get rollsLeft() {
    if (this.done) return 0;
    const inFlight = this.phase === "rolling" && !this.chanceInProgress ? 1 : 0;
    return Math.max(0, 3 - this.rolls - inFlight);
  }
  get chanceDie() {
    if (this.phase !== "choose" || this.rolls !== 3 || this.chanceUsed[this.player] ||
        this.sheets[this.player][yachtSlot] !== null) return -1;
    // With four equal dice the repeated face must be one of the first two.
    for (const face of this.values.slice(0, 2)) {
      if (this.values.filter((value) => value === face).length === 4)
        return this.values.findIndex((value) => value !== face);
    }
    return -1;
  }
  canRoll() {
    return (
      !this.done &&
      ["ready", "choose", "retry"].includes(this.phase) &&
      (this.rolls < 3 || (this.chanceInProgress && this.phase === "retry")) &&
      this.held.some((v) => !v)
    );
  }
  startRoll(useChance = false) {
    if (useChance) {
      const oddDie = this.chanceDie;
      if (oddDie < 0) return null;
      this.held = this.values.map((_, i) => i !== oddDie);
      this.chanceInProgress = true;
    } else if (!this.canRoll()) return null;
    this.phase = "rolling";
    return this.held.flatMap((v, i) => (v ? [] : [i]));
  }
  finishRoll(faces) {
    if (this.phase !== "rolling") return false;
    if (!faces) {
      this.phase = "retry";
      return false;
    }
    const next = this.values.map((v, i) => (this.held[i] ? v : faces[i]));
    scoreHand(next);
    this.values = next;
    if (this.chanceInProgress) {
      this.chanceUsed[this.player] = true;
      this.chanceInProgress = false;
    } else this.rolls++;
    this.phase = "choose";
    return true;
  }
  toggle(i) {
    if (
      this.phase !== "choose" ||
      this.rolls === 3 ||
      !Number.isInteger(i) ||
      i < 0 ||
      i >= 5
    )
      return false;
    this.held[i] = !this.held[i];
    return true;
  }
  record(slot) {
    if (
      this.phase !== "choose" ||
      !Number.isInteger(slot) ||
      slot < 0 ||
      slot >= CATEGORIES.length ||
      this.sheets[this.player][slot] !== null
    )
      return false;
    this.sheets[this.player][slot] = scoreHand(this.values)[slot];
    this.turn++;
    if (this.done) {
      this.phase = "finished";
      this.held.fill(false);
    } else this.resetHand();
    return true;
  }
}

// Expected value of one more roll, evaluated from the public hand and score sheet.
// Compress equally valued permutations into a sorted multiset with multiplicity.
const outcomes = Array.from({ length: 6 }, (_, n) => {
  const list = [];
  function visit(values, min, weight) {
    if (values.length === n) {
      list.push([values, weight]);
      return;
    }
    for (let v = min; v <= 6; v++) {
      let repeat = 1;
      for (let i = values.length - 1; i >= 0 && values[i] === v; i--) repeat++;
      visit([...values, v], v, (weight * (values.length + 1)) / repeat);
    }
  }
  visit([], 1, 1);
  return list;
});
const target = [2.7, 5.4, 8.1, 10.8, 13.5, 16.2, 22, 16, 18, 12, 20, 19];
export function computerChoice(match) {
  if (match.chanceDie >= 0) return { chance: true };
  const sheet = match.sheets[match.player],
    upper = totals(sheet).upper,
    memo = new Map();
  function best(dice) {
    const key = dice.slice().sort().join("");
    if (memo.has(key)) return memo.get(key);
    const scores = scoreHand(dice);
    let slot = -1,
      utility = -Infinity;
    scores.forEach((points, i) => {
      if (sheet[i] !== null) return;
      const bonusWeight =
        i < 6 && upper < 63 ? 0.4 * Math.min(points, 63 - upper) : 0;
      const value = points - target[i] + bonusWeight;
      if (value > utility) {
        slot = i;
        utility = value;
      }
    });
    const result = { slot, utility };
    memo.set(key, result);
    return result;
  }
  const hand = match.values,
    current = best(hand);
  let winningValue = current.utility + 0.15,
    hold = null;
  if (match.rolls < 3) {
    const checked = new Set();
    for (let mask = 0; mask < 31; mask++) {
      const kept = hand.filter((v, i) => mask & (1 << i)),
        key = kept.slice().sort().join("");
      if (checked.has(key)) continue;
      checked.add(key);
      const n = 5 - kept.length;
      let expected = 0;
      for (const [rolls, weight] of outcomes[n])
        expected += weight * best([...kept, ...rolls]).utility;
      expected /= 6 ** n;
      if (expected > winningValue) {
        winningValue = expected;
        hold = hand.map((_, i) => Boolean(mask & (1 << i)));
      }
    }
  }
  return hold ? { hold } : { slot: current.slot };
}
