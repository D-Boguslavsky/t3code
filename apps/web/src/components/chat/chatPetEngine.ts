/**
 * Pixel cat with a small life of its own, drawn on a low-resolution canvas. It steps at most ten
 * times a second, about three while it sits, and stops while hidden.
 */

export type PetMood = "idle" | "working" | "attention";

export const PET_ROWS = 76;
export const PIXEL = 4;
/** Kittens sit on a shelf above the cat, one slot per running thread. */
export const SHELF = { top: 26, left: 2, pitch: 14, width: 10, height: 9 };
const PLANK = SHELF.top + SHELF.height;
const MIN_WIDTH = 110;
const NAP_AFTER_MS = 240_000;

const COLORS: Record<string, string> = {
  K: "#4a2c1b",
  O: "#f59a42",
  D: "#cf6d20",
  C: "#ffe6c7",
  P: "#f78fa2",
  B: "#4c8dff",
  W: "#ffffff",
  G: "#7d8597",
  L: "#aeb6c6",
  Y: "#ffc93c",
  T: "#5fe0a8",
  M: "#b48cff",
  R: "#ff6b81",
  S: "#d94a63",
};

const HEAD = [
  ".K..........K.",
  "KOK........KOK",
  "KPOK......KOPK",
  "KOOOKKKKKKOOOK",
  "KOOOOODDOOOOOK",
  "KOOOOOOOOOOOOK",
  "KOOOOOOOOOOOOK",
  "KOOOOOPPOOOOOK",
  "KPOOOCCCCOOOPK",
  ".KOOOOCCOOOOK.",
  "..KKKKKKKKKK..",
];
const SIT = [
  "..KBBBYYBBBK..",
  "..KOOOCCOOOK..",
  ".KOOOCCCCOOOK.",
  ".KOOOCCCCOOOK.",
  ".KCCOKCCKOCCK.",
  ".KKKKKKKKKKKK.",
];
const SIDE = [
  "..KKKKKKKKKKKK.",
  ".KOODOODOODOOOK",
  "KOOODOODOODOOOK",
  "KOOOOOOOOOOOOOK",
  "KOOCCCCCCCCCOOK",
  ".KKKKKKKKKKKKK.",
];
const LEG = ["KOOK", "KCCK", "KKKK"];
const TAIL_UP = ["KK..", "KOK.", "KOK.", ".KOK", "..KO"];
const TAIL_MID = ["....", "KKK.", "KOOK", ".KOO", "..KK"];
const LAPTOP = [
  "KKKKKKKKKKKK",
  "KGGGGGGGGGGK",
  "KGGGGBBGGGGK",
  "KGGGGBBGGGGK",
  "KGGGGGGGGGGK",
  "KLLLLLLLLLLK",
];
const FISH = ["..BBB..B", ".BWBBBBB", "BBBBBBB.", ".BBBBBBB", "..BBB..B"];
const HEART = [".P.P.", "PPPPP", ".PPP.", "..P.."];
const BANG = ["YY", "YY", "YY", "..", "YY"];
const ZED = ["LLLL", "..L.", ".L..", "LLLL"];
const DIGITS = [
  ["LLL", "L.L", "L.L", "L.L", "LLL"],
  [".L.", "LL.", ".L.", ".L.", "LLL"],
  ["LLL", "..L", "LLL", "L..", "LLL"],
  ["LLL", "..L", "LLL", "..L", "LLL"],
  ["L.L", "L.L", "LLL", "..L", "..L"],
  ["LLL", "L..", "LLL", "..L", "LLL"],
  ["LLL", "L..", "LLL", "L.L", "LLL"],
  ["LLL", "..L", ".L.", ".L.", ".L."],
  ["LLL", "L.L", "LLL", "L.L", "LLL"],
  ["LLL", "L.L", "LLL", "..L", "LLL"],
];

const BUTTERFLY = [
  ["MM.MM", "MMKMM", ".MKM."],
  [".M.M.", ".MKM.", "..K.."],
];
const YARN = [
  [".RRRR.", "RSRRSR", "RRSSRR", "RSRRSR", "RRSSRR", ".RRRR."],
  [".RRRR.", "RRSRRR", "RSRSRR", "RRSRSR", "RRRSRR", ".RRRR."],
];

const KITTEN = [
  ".K......K.",
  "KFK....KFK",
  "KFFKKKKFFK",
  "KFFFFFFFFK",
  "KFKFFFFKFK",
  "KFFFPPFFFK",
  ".KFFFFFFK.",
  "KFFFFFFFFK",
  "KKKKKKKKKK",
];
const KITTEN_LAPTOP = ["KGGGGGGK", "KGGBBGGK", "KKKKKKKK"];
const FUR = ["#a7afbf", "#f3d9b1", "#8a6650", "#f6a75c", "#6f7690", "#f4f1ec"];
const FLAME = ["..R..", ".RR..", ".RYR.", "RYYYR", ".RYR."];
const TIMES = ["L.L", ".L.", "L.L"];
const PLUS = ["...", ".L.", "LLL", ".L."];

/** One per level, drawn between the ears with its last row on the forehead. */
const HATS = [
  ["M.MM.M", "MMWWMM", "M.MM.M"],
  [".P.P..", "PPYPP.", ".P.P.."],
  ["...WW...", "..BBBB..", ".BBBBBB.", "WWWWWWWW"],
  ["...YY...", "...RR...", "..TTTT..", "..RRRR..", ".TTTTTT."],
  ["..WWWW..", ".WWWWWW.", ".WWWWWW.", "..WWWW..", "..LLLL.."],
  ["....M...", "...MM...", "..MMYM..", "..MMMM..", ".MYMMMM.", "MMMMMMMM"],
  [".GGGGGG.", ".GGGGGG.", ".GGGGGG.", ".RRRRRR.", "GGGGGGGG"],
  ["Y..YY..Y", "YY.YY.YY", "YYYYYYYY", "YRYBBYRY", "YYYYYYYY"],
];
export const HAT_COUNT = HATS.length;

/** Level 1 takes 5 points, and every further level 5 more than the one before. */
export function petLevel(points: number): { level: number; progress: number } {
  let level = 0;
  let left = points;
  while (left >= (level + 1) * 5) {
    level += 1;
    left -= level * 5;
  }
  return { level, progress: left / ((level + 1) * 5) };
}

export interface PetProgress {
  readonly count: number;
  readonly points: number;
  readonly combo: number;
  readonly comboUntil: number;
}
export interface Meal {
  readonly thread: string;
  readonly golden: boolean;
  /** Shown once the cat has caught the fish. */
  readonly progress: PetProgress;
}
export interface Worker {
  readonly thread: string;
  readonly asking: boolean;
}
interface Kitten {
  readonly thread: string;
  readonly fur: string;
  asking: boolean;
  x: number;
  home: number;
  /** Rows showing above the shelf. */
  shown: number;
  leavesAt: number;
}

const furOf = (thread: string) => {
  let hash = 0;
  for (const letter of thread) hash = (hash * 31 + letter.charCodeAt(0)) % 9973;
  return FUR[hash % FUR.length]!;
};

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  readonly gravity: number;
  readonly art: readonly string[];
}

type Toy =
  | { readonly kind: "butterfly"; x: number; y: number; vx: number; age: number }
  | { readonly kind: "yarn"; x: number; y: number; vx: number; vy: number; kicks: number };

/** Opening another thread remounts the chat; the cat stays where it was. */
let restingColumn = 30;

type Act = "sit" | "walk" | "leap" | "groom" | "stretch" | "sleep";

export interface ChatPetEngine {
  setMood(mood: PetMood, workers: number): void;
  setCrew(crew: readonly Worker[], hidden: number): void;
  setProgress(progress: PetProgress): void;
  feed(meals: readonly Meal[]): void;
  pet(): void;
  /** Hides and stops the cat when the margin is too narrow for it. */
  resize(cssWidth: number): void;
  /** Pointer position over the stage; the cat watches it, and comes over when it is close. */
  look(cssX: number, cssY: number): void;
  hits(cssX: number, cssY: number): boolean;
  dispose(): void;
}

export function createChatPet(
  canvas: HTMLCanvasElement,
  options: {
    readonly still: boolean;
    readonly random?: () => number;
    readonly onFinish?: (thread: string) => void;
    readonly onLevel?: (level: number) => void;
  },
): ChatPetEngine {
  const random = options.random ?? Math.random;
  const between = (low: number, high: number) => low + random() * (high - low);
  const context = canvas.getContext("2d")!;
  let columns = 80;
  let x = restingColumn;
  let target = x;
  let speed = 1.5;
  let facing = 1;
  let act: Act = "sit";
  let actUntil = 0;
  let mood: PetMood = "idle";
  let workers = 0;
  let atDesk = false;
  let progress: PetProgress = { count: 0, points: 0, combo: 0, comboUntil: 0 };
  let kittens: Kitten[] = [];
  let hidden = 0;
  let partyUntil = 0;
  let step = 0;
  let leap = 0;
  let leapHeight = 9;
  let leapDrift = 0;
  let happyUntil = 0;
  let blinkUntil = 0;
  let nextBlink = 0;
  let nextIdea = performance.now() + 1500;
  let laps = 0;
  let lastEvent = performance.now();
  let pointer = { column: 0, row: 0, at: -Infinity };
  let gaze = 0;
  let fish: { x: number; y: number; vy: number; readonly meal: Meal } | null = null;
  let pending: Meal | null = null;
  let meals: Meal[] = [];
  let toy: Toy | null = null;
  let particles: Particle[] = [];
  let timer: number | undefined;
  let shown = true;

  const clamp = (column: number) => Math.max(2, Math.min(columns - 24, column));

  const paint = (
    art: readonly string[],
    left: number,
    top: number,
    flip = false,
    tint?: string,
  ) => {
    for (let row = 0; row < art.length; row += 1) {
      const line = art[row]!;
      for (let column = 0; column < line.length; column += 1) {
        const key = line[flip ? line.length - 1 - column : column]!;
        if (key === ".") continue;
        const color = tint !== undefined && key !== "K" && key !== "P" ? tint : COLORS[key];
        if (color === undefined) continue;
        context.fillStyle = color;
        context.fillRect(Math.round(left) + column, Math.round(top) + row, 1, 1);
      }
    }
  };

  const number = (value: number, left: number, top: number, tint?: string) =>
    Array.from(String(value), (digit, index) =>
      paint(DIGITS[Number(digit)]!, left + index * 4, top, false, tint),
    );

  const head = (left: number, top: number, flip = false) => {
    paint(HEAD, left, top, flip);
    const { level } = petLevel(progress.points);
    if (level === 0) return;
    const hat = HATS[Math.min(level, HATS.length) - 1]!;
    paint(hat, left + Math.floor((14 - hat[0]!.length) / 2), top + 4 - hat.length, flip);
  };

  const scoreboard = () => {
    paint(FISH, 1, 1);
    number(progress.count, 11, 1);
    if (progress.combo > 1 && Date.now() < progress.comboUntil) {
      const left = 14 + String(progress.count).length * 4;
      paint(FLAME, left, 1);
      paint(TIMES, left + 7, 3, false, COLORS.Y);
      number(progress.combo, left + 11, 1, COLORS.Y);
    }
    const width = 32;
    context.fillStyle = "#7d859766";
    context.fillRect(1, 9, width, 2);
    context.fillStyle = COLORS.Y!;
    context.fillRect(1, 9, Math.round(petLevel(progress.points).progress * width), 2);
  };

  const mealFrom = (thread: string) =>
    pending?.thread === thread ? pending : meals.find((meal) => meal.thread === thread);

  const shelf = () => {
    if (kittens.length === 0) return;
    kittens.forEach((kitten, index) => {
      const nod = !kitten.asking && (step + index * 2) % 5 === 0 ? 1 : 0;
      const rows = Math.max(0, kitten.shown - nod);
      const top = PLANK - rows;
      paint(KITTEN.slice(0, rows), kitten.x, top, false, kitten.fur);
      if (rows < SHELF.height - 1) return;
      const meal = mealFrom(kitten.thread);
      if (meal) paint(FISH, kitten.x + 1, PLANK - 5, false, meal.golden ? COLORS.Y : undefined);
      else if (kitten.asking) paint(BANG, kitten.x + 4, top - 6 + (step % 2));
      else if (kitten.leavesAt === Infinity) paint(KITTEN_LAPTOP, kitten.x + 1, PLANK - 3);
    });
    const end = Math.max(...kittens.map((kitten) => kitten.x)) + SHELF.width + 2;
    context.fillStyle = "#a8703f";
    context.fillRect(0, PLANK, end, 1);
    context.fillStyle = "#7a4c28";
    context.fillRect(0, PLANK + 1, end, 1);
    for (const bracket of [3, end - 5]) context.fillRect(bracket, PLANK + 2, 2, 2);
    if (hidden > 0) {
      paint(PLUS, end + 2, PLANK - 6);
      number(hidden, end + 6, PLANK - 6);
    }
  };

  const eyes = (left: number, top: number, closed: boolean, happy: boolean) => {
    for (const eye of [left + 3, left + 9]) {
      context.fillStyle = "#2b1710";
      if (happy) {
        context.fillRect(eye, top + 6, 2, 1);
        context.fillRect(eye - 1, top + 7, 1, 1);
        context.fillRect(eye + 2, top + 7, 1, 1);
      } else if (closed) {
        context.fillRect(eye, top + 7, 2, 1);
      } else {
        context.fillRect(eye + gaze, top + 5, 2, 3);
        context.fillStyle = "#ffffff";
        context.fillRect(eye + gaze + 1, top + 5, 1, 1);
      }
    }
  };

  const burst = (
    left: number,
    top: number,
    arts: readonly (readonly string[])[],
    amount: number,
    lift = 1.2,
  ) => {
    if (options.still) return;
    for (let index = 0; index < amount; index += 1) {
      particles.push({
        x: left,
        y: top,
        vx: between(-2.5, 2.5),
        vy: -lift - random() * 2.2,
        life: 9 + Math.floor(random() * 6),
        gravity: 0.35,
        art: arts[index % arts.length]!,
      });
    }
  };

  const draw = (now: number) => {
    const happy = now < happyUntil;
    const blink = now < blinkUntil;
    context.clearRect(0, 0, columns, PET_ROWS);
    scoreboard();
    shelf();
    if (toy?.kind === "yarn") paint(YARN[Math.abs(Math.round(toy.x / 3)) % 2]!, toy.x, toy.y);

    const left = Math.round(x);
    if (act === "walk" || act === "sleep" || act === "stretch") {
      const low = act !== "walk";
      const flip = facing < 0;
      const at = (offset: number, width: number) =>
        flip ? left + 22 - offset - width : left + offset;
      const stride = act === "walk" ? step % 2 : 0;
      const bodyTop = PET_ROWS - (act === "sleep" ? 6 : 8);
      if (act !== "sleep") {
        paint(LEG, at(2, 4), PET_ROWS - 3 - stride, flip);
        paint(LEG, at(7, 4), PET_ROWS - 4 + stride, flip);
        paint(LEG, at(11, 4), PET_ROWS - 3 - stride, flip);
        paint(step % 4 < 2 ? TAIL_UP : TAIL_MID, at(-2, 4), bodyTop - 3, flip);
      }
      paint(SIDE, at(0, 15), bodyTop - (act === "stretch" ? 1 : 0), flip);
      const headTop = PET_ROWS - (low ? 11 : 16) + stride;
      head(at(act === "stretch" ? 10 : 8, 14), headTop, flip);
      eyes(at(act === "stretch" ? 10 : 8, 14), headTop, low || blink, happy);
      if (act === "sleep") {
        const drift = step % 4;
        if (drift > 0) paint(ZED, at(21, 4) + drift * facing, headTop - 1 - drift * 2);
      }
    } else {
      const rise =
        act === "leap" ? Math.round(Math.sin((Math.min(leap, 9) / 9) * Math.PI) * leapHeight) : 0;
      const typing = act === "sit" && atDesk;
      const top = PET_ROWS - 17 - rise;
      paint(step % 4 < 2 ? TAIL_UP : TAIL_MID, left + 11, top + 11, true);
      paint(SIT, left, top + 11);
      const nod = typing ? Number(step % 6 === 1) : act === "groom" ? step % 2 : 0;
      head(left, top + nod);
      eyes(left, top + nod, blink || act === "groom", happy);
      if (act === "groom") paint(["KCCK", "KCCK", ".KK."], left + 8, top + 8 + (step % 2));
      if (typing) {
        paint(LAPTOP, left + 1, top + 11);
        paint(["KK", "CC"], left + 2, top + 9 + (step % 2));
        paint(["KK", "CC"], left + 10, top + 10 - (step % 2));
      }
      if (mood === "attention") paint(BANG, left + 16, top - 2 + (step % 2));
    }
    if (toy?.kind === "butterfly") paint(BUTTERFLY[step % 2]!, toy.x, toy.y);
    if (fish) paint(FISH, fish.x, fish.y, false, fish.meal.golden ? COLORS.Y : undefined);
    for (const particle of particles) paint(particle.art, particle.x, particle.y);
  };

  const goTo = (column: number, pace: number) => {
    target = clamp(column);
    if (Math.abs(target - x) < 2) return false;
    facing = target > x ? 1 : -1;
    speed = pace;
    act = "walk";
    return true;
  };
  const jump = (height: number, drift = 0) => {
    act = "leap";
    leap = 0;
    leapHeight = height;
    leapDrift = drift;
  };
  const rest = (now: number, low: number, high: number) => {
    act = "sit";
    nextIdea = now + between(low, high);
  };
  const kittenOf = (meal: Meal) => kittens.find((kitten) => kitten.thread === meal.thread);
  const drop = () => {
    if (!pending) return;
    const kitten = kittenOf(pending);
    act = "sit";
    fish = { x: kitten ? kitten.x + 1 : x + 3, y: kitten ? PLANK - 5 : -6, vy: 0.6, meal: pending };
    if (kitten && kitten.leavesAt !== Infinity) kitten.leavesAt = performance.now() + 400;
    pending = null;
  };
  /** Runs the cat under the next fish, then lets the kitten push it off the shelf. */
  const serve = () => {
    if (options.still || fish) return;
    pending ??= meals.shift() ?? null;
    if (!pending) return;
    lastEvent = performance.now();
    toy = null;
    laps = 0;
    atDesk = false;
    if (act === "leap") return;
    const kitten = kittenOf(pending);
    if (!kitten || !goTo(kitten.x - 2, 4)) drop();
  };
  const eat = (meal: Meal, now: number) => {
    const before = petLevel(progress.points).level;
    progress = meal.progress;
    const { level } = petLevel(progress.points);
    const combo = Math.min(progress.combo, 8);
    const confetti = [["Y"], ["B"], ["T"], ["P"], HEART];
    burst(x + 7, PET_ROWS - 32, confetti, (meal.golden ? 60 : 18) + combo * 5, 1 + combo * 0.15);
    happyUntil = now + 2400;
    if (meal.golden) partyUntil = now + 1600;
    if (level > before) {
      partyUntil = now + 4000;
      options.onLevel?.(level);
    }
  };

  const think = (now: number) => {
    if (pending || meals.length > 0) return serve();
    if (now - pointer.at < 4000 && pointer.row > PLANK) {
      atDesk = false;
      if (goTo(pointer.column - 10, 2.6)) return;
      if (random() < 0.5) return jump(8);
      return rest(now, 700, 1800);
    }
    if (mood === "working" && !atDesk && random() < 0.45) {
      atDesk = true;
      return rest(now, 4000, 8000);
    }
    atDesk = false;
    if (mood === "attention" && random() < 0.5) return jump(7);
    if (mood === "idle" && now - lastEvent > NAP_AFTER_MS) {
      act = "sleep";
      actUntil = now + between(40_000, 90_000);
      return;
    }
    const roll = random();
    if (roll < 0.24) {
      const fromLeft = random() < 0.5;
      toy = {
        kind: "butterfly",
        x: fromLeft ? -4 : columns,
        y: between(42, 48),
        vx: fromLeft ? 1.3 : -1.3,
        age: 0,
      };
    } else if (roll < 0.46) {
      toy = {
        kind: "yarn",
        x: between(6, columns - 12),
        y: kittens.length > 0 ? PLANK + 4 : -6,
        vx: between(-1, 1),
        vy: 0,
        kicks: 0,
      };
    } else if (roll < 0.58) {
      laps = 2 + Math.floor(random() * 3);
      goTo(x > columns / 2 ? 2 : columns, 4);
    } else if (roll < 0.72) {
      act = "groom";
      actUntil = now + between(1800, 3200);
    } else if (roll < 0.8) {
      act = "stretch";
      actUntil = now + 1300;
    } else goTo(between(2, columns - 24), 1.5);
  };

  const play = (now: number) => {
    if (!toy) return;
    if (toy.kind === "butterfly") {
      toy.age += 1;
      const leaving = toy.age > 110;
      if (!leaving && (toy.x < 4 || toy.x > columns - 9)) toy.vx = toy.x < 4 ? 1.3 : -1.3;
      if (random() < 0.04) toy.vx = -toy.vx;
      toy.x += toy.vx * (leaving ? 2 : 1);
      toy.y += Math.sin(toy.age / 3) * 1.2 - (leaving ? 1.6 : 0);
      if (toy.y < -5) {
        toy = null;
        return rest(now, 1200, 3500);
      }
      if (act === "leap") {
        if (Math.abs(toy.x - x - 5) < 9) toy.y = Math.max(8, toy.y - 1.5);
      } else if (!leaving) {
        const gap = toy.x - x - 5;
        if (Math.abs(gap) > 7) goTo(x + gap, 2.4);
        else if (random() < 0.22) jump(17, Math.sign(gap) * 0.8);
        else act = "sit";
      }
      return;
    }
    const floor = PET_ROWS - 6;
    toy.vy += 0.6;
    toy.x += toy.vx;
    toy.y += toy.vy;
    if (toy.y >= floor) {
      toy.y = floor;
      toy.vy = toy.vy > 1.4 ? -toy.vy * 0.55 : 0;
      toy.vx *= 0.93;
    }
    if (toy.x < 1 || toy.x > columns - 7) {
      toy.x = Math.max(1, Math.min(columns - 7, toy.x));
      toy.vx = -toy.vx * 0.8;
    }
    if (act === "leap" || toy.y < floor - 10) return;
    const gap = toy.x + 3 - (x + 11);
    if (Math.abs(gap) > 12) {
      goTo(x + gap, 2.8);
      return;
    }
    if (toy.kicks >= 6) {
      burst(toy.x + 2, toy.y, [["R"], ["S"], ["R"]], 9, 0.8);
      toy = null;
      happyUntil = now + 1500;
      return rest(now, 1500, 4000);
    }
    toy.kicks += 1;
    // Bat it toward the roomier side, so it never sticks in a corner.
    facing = toy.x > columns / 2 ? -1 : 1;
    toy.vx = facing * between(2.4, 4.6);
    toy.vy = -between(2, 5);
    jump(4);
  };

  const advance = (now: number): number => {
    step = (step + 1) % 1200;
    if (now > nextBlink) {
      blinkUntil = now + 160;
      nextBlink = now + between(1800, 5000);
    }
    const watched = toy ? toy.x + 2 : fish ? null : now - pointer.at < 5000 ? pointer.column : null;
    gaze = watched === null || Math.abs(watched - x - 7) < 7 ? 0 : watched > x ? 1 : -1;
    particles = particles.filter((particle) => (particle.life -= 1) > 0);
    for (const particle of particles) {
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.vy += particle.gravity;
    }
    if (fish) {
      fish.y += fish.vy;
      fish.x += (x + 3 - fish.x) * 0.25;
      fish.vy = Math.min(3, fish.vy + 0.25);
      if (fish.y > PET_ROWS - 46 && act !== "leap") jump(17);
      if (act === "leap" && fish.y > PET_ROWS - 34) {
        const { meal } = fish;
        fish = null;
        eat(meal, now);
      }
    }
    play(now);
    if (now < partyUntil) {
      for (let index = 0; index < 2; index += 1) {
        particles.push({
          x: between(0, columns),
          y: -1,
          vx: between(-0.4, 0.4),
          vy: between(1, 2),
          life: 40,
          gravity: 0.05,
          art: [["Y"], ["B"], ["T"], ["P"], ["M"]][Math.floor(random() * 5)]!,
        });
      }
      if (act === "sit" && !fish && !pending) jump(10);
    }
    if (act === "leap") {
      leap += 1;
      x = clamp(x + leapDrift);
      if (leap >= 9) {
        rest(now, 800, 2500);
        serve();
      }
      return 85;
    }
    if (act === "walk") {
      x += facing * speed;
      if ((target - x) * facing <= 0) {
        x = target;
        if (laps > 0) {
          laps -= 1;
          goTo(facing > 0 ? 2 : columns, 4);
        } else if (pending) drop();
        else if (!toy) rest(now, 1500, 5000);
      }
      return speed > 2 ? 90 : 120;
    }
    if (fish || toy || particles.length > 6) return 95;
    if ((act === "groom" || act === "stretch" || act === "sleep") && now > actUntil) {
      if (act === "sleep") {
        lastEvent = now;
        act = "stretch";
        actUntil = now + 1300;
      } else rest(now, 1200, 4000);
    } else if (act === "sit" && now > nextIdea) think(now);
    if (act === "sleep") return 1100;
    if (act === "groom") return 220;
    if (atDesk) {
      if (random() < 0.16) {
        particles.push({
          x: x + 6,
          y: PET_ROWS - 7,
          vx: between(-0.8, 0.8),
          vy: -1.6,
          life: 11,
          gravity: 0,
          art: random() < 0.5 ? ["T"] : ["B"],
        });
      }
      return workers > 2 ? 140 : 200;
    }
    return particles.length > 0 ? 95 : 300;
  };

  /** Returns whether any kitten is still moving. */
  const shuffle = (now: number) => {
    let moving = false;
    for (const kitten of kittens) {
      if (kitten.x !== kitten.home) {
        kitten.x += Math.sign(kitten.home - kitten.x);
        moving = true;
      }
      const leaving = now > kitten.leavesAt && !mealFrom(kitten.thread);
      const height = leaving ? 0 : SHELF.height;
      if (kitten.shown !== height) {
        kitten.shown = Math.max(0, Math.min(SHELF.height, kitten.shown + (leaving ? -2 : 2)));
        moving = true;
      }
    }
    kittens = kittens.filter((kitten) => kitten.shown > 0 || now <= kitten.leavesAt);
    return moving;
  };

  const tick = () => {
    window.clearTimeout(timer);
    timer = undefined;
    if (!shown) return;
    const now = performance.now();
    const pace = advance(now);
    const delay = shuffle(now) ? Math.min(pace, 95) : pace;
    draw(now);
    if (!options.still && !document.hidden) timer = window.setTimeout(tick, delay);
  };
  const wake = () => {
    window.clearTimeout(timer);
    if (options.still) draw(performance.now());
    else if (!document.hidden) tick();
  };
  document.addEventListener("visibilitychange", wake);
  wake();

  return {
    setMood(next, nextWorkers) {
      workers = nextWorkers;
      if (next === mood) return;
      mood = next;
      lastEvent = performance.now();
      atDesk = next === "working" && !toy;
      if (act === "sleep") act = "sit";
      if (atDesk) nextIdea = lastEvent + between(3000, 6000);
      wake();
    },
    setCrew(crew, more) {
      const now = performance.now();
      hidden = more;
      for (const kitten of kittens) {
        if (crew.some((worker) => worker.thread === kitten.thread)) continue;
        kitten.asking = false;
        // Lingers, since the finished run can arrive just after the status change.
        if (kitten.leavesAt === Infinity) kitten.leavesAt = now + 1500;
      }
      crew.forEach((worker, index) => {
        const home = SHELF.left + index * SHELF.pitch;
        const known = kittens.find((kitten) => kitten.thread === worker.thread);
        if (known) {
          Object.assign(known, { asking: worker.asking, home, leavesAt: Infinity });
          return;
        }
        kittens.push({
          thread: worker.thread,
          fur: furOf(worker.thread),
          asking: worker.asking,
          x: home,
          home,
          shown: options.still ? SHELF.height : 1,
          leavesAt: Infinity,
        });
      });
      if (options.still) {
        kittens = kittens.filter((kitten) => kitten.leavesAt === Infinity);
        for (const kitten of kittens) kitten.x = kitten.home;
      }
      wake();
    },
    setProgress(next) {
      progress = next;
      wake();
    },
    feed(next) {
      const last = next.at(-1);
      if (last) options.onFinish?.(last.thread);
      if (options.still && last) {
        const before = petLevel(progress.points).level;
        progress = last.progress;
        const { level } = petLevel(progress.points);
        if (level > before) options.onLevel?.(level);
      } else {
        meals = [...meals, ...next].slice(-5);
        serve();
      }
      wake();
    },
    pet() {
      const now = performance.now();
      lastEvent = now;
      happyUntil = now + 1800;
      if (!options.still && !fish && !pending) {
        atDesk = false;
        toy = null;
        laps = 0;
        jump(9);
        burst(x + 5, PET_ROWS - 24, [HEART], 6);
      }
      wake();
    },
    resize(cssWidth) {
      const fits = cssWidth >= MIN_WIDTH;
      if (fits !== shown) {
        shown = fits;
        canvas.style.display = fits ? "block" : "none";
        wake();
      }
      if (!fits) return;
      const next = Math.floor(cssWidth / PIXEL);
      if (next === columns && canvas.width === next) return;
      columns = next;
      canvas.width = next;
      canvas.height = PET_ROWS;
      x = clamp(x);
      target = clamp(target);
      draw(performance.now());
    },
    look(cssX, cssY) {
      const now = performance.now();
      const column = cssX / PIXEL;
      const row = cssY / PIXEL;
      const close = column > -4 && column < columns + 4 && row > PLANK && row < PET_ROWS + 4;
      pointer = { column, row: close ? row : 0, at: now };
      if (!close) return;
      lastEvent = now;
      if (act === "sleep") actUntil = now;
      if (!toy && act === "sit") nextIdea = Math.min(nextIdea, now + 350);
    },
    hits(cssX, cssY) {
      const column = cssX / PIXEL;
      const row = cssY / PIXEL;
      const top = PET_ROWS - 19 - (act === "leap" ? leapHeight : 0);
      return shown && column >= x - 2 && column <= x + 24 && row >= top && row <= PET_ROWS;
    },
    dispose() {
      restingColumn = x;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    },
  };
}
