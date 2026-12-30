/**
 * Pixel cat with a small life of its own, drawn on a low-resolution canvas. It steps at most ten
 * times a second, about three while it sits, and stops while hidden.
 */

export type PetMood = "idle" | "working" | "attention";

export const PET_ROWS = 60;
export const PIXEL = 4;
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
  setCount(count: number): void;
  feed(count: number): void;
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
  options: { readonly still: boolean; readonly random?: () => number },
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
  let count = 0;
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
  let fish: { x: number; y: number; vy: number } | null = null;
  let meals = 0;
  let toy: Toy | null = null;
  let particles: Particle[] = [];
  let timer: number | undefined;
  let shown = true;

  const clamp = (column: number) => Math.max(2, Math.min(columns - 24, column));

  const paint = (art: readonly string[], left: number, top: number, flip = false) => {
    for (let row = 0; row < art.length; row += 1) {
      const line = art[row]!;
      for (let column = 0; column < line.length; column += 1) {
        const color = COLORS[line[flip ? line.length - 1 - column : column]!];
        if (color === undefined) continue;
        context.fillStyle = color;
        context.fillRect(Math.round(left) + column, Math.round(top) + row, 1, 1);
      }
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
    if (count > 0) {
      const digits = String(count);
      paint(FISH, 1, 1);
      Array.from(digits, (digit, index) => paint(DIGITS[Number(digit)]!, 11 + index * 4, 1));
    }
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
      paint(HEAD, at(act === "stretch" ? 10 : 8, 14), headTop, flip);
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
      paint(HEAD, left, top + nod);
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
    if (fish) paint(FISH, fish.x, fish.y);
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
  const serve = () => {
    if (options.still || meals === 0 || fish) return;
    meals -= 1;
    lastEvent = performance.now();
    toy = null;
    atDesk = false;
    if (act !== "leap") act = "sit";
    fish = { x: x + 3, y: -6, vy: 0.6 };
  };

  const think = (now: number) => {
    if (now - pointer.at < 4000 && pointer.row > PET_ROWS - 34) {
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
        y: between(18, 30),
        vx: fromLeft ? 1.3 : -1.3,
        age: 0,
      };
    } else if (roll < 0.46) {
      toy = {
        kind: "yarn",
        x: between(6, columns - 12),
        y: -6,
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
      fish.vy = Math.min(3, fish.vy + 0.25);
      if (fish.y > PET_ROWS - 46 && act !== "leap") jump(17);
      if (act === "leap" && fish.y > PET_ROWS - 34) {
        burst(fish.x + 4, fish.y, [["Y"], ["B"], ["T"], ["P"], HEART], 22);
        fish = null;
        happyUntil = now + 2400;
      }
    }
    play(now);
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
        } else if (!toy) rest(now, 1500, 5000);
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

  const tick = () => {
    window.clearTimeout(timer);
    timer = undefined;
    if (!shown) return;
    const now = performance.now();
    const delay = advance(now);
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
    setCount(next) {
      count = next;
      wake();
    },
    feed(amount) {
      meals = Math.min(5, meals + amount);
      serve();
      wake();
    },
    pet() {
      const now = performance.now();
      lastEvent = now;
      happyUntil = now + 1800;
      if (!options.still && !fish) {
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
      const close =
        column > -4 && column < columns + 4 && row > PET_ROWS - 34 && row < PET_ROWS + 4;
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
