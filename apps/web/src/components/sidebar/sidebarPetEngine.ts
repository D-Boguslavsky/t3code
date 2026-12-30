/** Pixel cat drawn on a low-resolution canvas. It redraws a few times a second at most, and only when a frame changed. */

export type PetMood = "idle" | "working" | "attention";

export const PET_ROWS = 34;
const PIXEL = 3;
const SLEEP_AFTER_MS = 180_000;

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

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  readonly gravity: number;
  readonly art: readonly string[];
}

type Act = "sit" | "walk" | "sleep" | "leap";

export interface SidebarPetEngine {
  setMood(mood: PetMood, workers: number): void;
  setCount(count: number): void;
  feed(count: number): void;
  pet(): void;
  /** Hides and stops the cat when the gap is too short for it. */
  resize(cssWidth: number, cssHeight: number): void;
  hits(cssX: number, cssY: number): boolean;
  dispose(): void;
}

export function createSidebarPet(
  canvas: HTMLCanvasElement,
  options: { readonly still: boolean; readonly random?: () => number },
): SidebarPetEngine {
  const random = options.random ?? Math.random;
  const context = canvas.getContext("2d")!;
  let columns = 80;
  let x = 30;
  let target = 30;
  let facing = 1;
  let act: Act = "sit";
  let mood: PetMood = "idle";
  let workers = 0;
  let count = 0;
  let step = 0;
  let leap = 0;
  let happyUntil = 0;
  let blinkUntil = 0;
  let nextBlink = 0;
  let nextIdea = 0;
  let lastEvent = performance.now();
  let fish: { x: number; y: number } | null = null;
  let meals = 0;
  let particles: Particle[] = [];
  let timer: number | undefined;
  let lastFrame = "";
  let shown = true;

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
    context.fillStyle = "#2b1710";
    for (const eye of [left + 3, left + 9]) {
      if (happy) {
        context.fillRect(eye, top + 6, 2, 1);
        context.fillRect(eye - 1, top + 7, 1, 1);
        context.fillRect(eye + 2, top + 7, 1, 1);
      } else if (closed) {
        context.fillRect(eye, top + 7, 2, 1);
      } else {
        context.fillRect(eye, top + 5, 2, 3);
        context.fillStyle = "#ffffff";
        context.fillRect(eye + 1, top + 5, 1, 1);
        context.fillStyle = "#2b1710";
      }
    }
  };

  const burst = (
    left: number,
    top: number,
    arts: readonly (readonly string[])[],
    amount: number,
  ) => {
    if (options.still) return;
    for (let index = 0; index < amount; index += 1) {
      particles.push({
        x: left,
        y: top,
        vx: (random() - 0.5) * 5,
        vy: -1.2 - random() * 2.2,
        life: 9 + Math.floor(random() * 6),
        gravity: 0.35,
        art: arts[index % arts.length]!,
      });
    }
  };

  const draw = (now: number) => {
    const happy = now < happyUntil;
    const blink = now < blinkUntil;
    const rise = act === "leap" ? Math.round(Math.sin((leap / 8) * Math.PI) * 9) : 0;
    const frame = [
      columns,
      Math.round(x),
      facing,
      act,
      mood,
      count,
      step,
      rise,
      happy,
      blink,
      fish && Math.round(fish.y),
      particles.length > 0 ? now : 0,
    ].join();
    if (frame === lastFrame) return;
    lastFrame = frame;
    context.clearRect(0, 0, columns, PET_ROWS);

    if (count > 0) {
      const digits = String(count);
      const left = columns - 11 - digits.length * 4;
      paint(FISH, left, 1);
      Array.from(digits, (digit, index) => paint(DIGITS[Number(digit)]!, left + 10 + index * 4, 1));
    }

    const left = Math.round(x);
    if (act === "walk" || act === "sleep") {
      const asleep = act === "sleep";
      const flip = facing < 0;
      const at = (offset: number, width: number) =>
        flip ? left + 22 - offset - width : left + offset;
      const bodyTop = PET_ROWS - (asleep ? 6 : 8);
      const lift = step % 2;
      if (!asleep) {
        paint(LEG, at(2, 4), PET_ROWS - 3 - lift, flip);
        paint(LEG, at(7, 4), PET_ROWS - 4 + lift, flip);
        paint(LEG, at(11, 4), PET_ROWS - 3 - lift, flip);
        paint(lift ? TAIL_UP : TAIL_MID, at(-2, 4), bodyTop - 3, flip);
      }
      paint(SIDE, at(0, 15), bodyTop, flip);
      const headTop = asleep ? PET_ROWS - 11 : PET_ROWS - 16 + lift;
      paint(HEAD, at(8, 14), headTop, flip);
      eyes(at(8, 14), headTop, asleep || blink, happy);
      if (asleep && !options.still) {
        const drift = step % 4;
        if (drift > 0) paint(ZED, at(21, 4) + drift * facing, headTop - 1 - drift * 2);
      }
    } else {
      const top = PET_ROWS - 17 - rise;
      paint(step % 2 ? TAIL_UP : TAIL_MID, left + 11, top + 11, true);
      paint(SIT, left, top + 11);
      const nod = mood === "working" && act === "sit" && step % 4 === 1 ? 1 : 0;
      paint(HEAD, left, top + nod);
      eyes(left, top + nod, blink, happy || act === "leap");
      if (mood === "working" && act === "sit") {
        paint(LAPTOP, left + 1, top + 11);
        paint(["KK", "CC"], left + 2, top + 9 + (step % 2));
        paint(["KK", "CC"], left + 10, top + 10 - (step % 2));
      }
      if (mood === "attention" && act === "sit") paint(BANG, left + 16, top + (step % 2));
    }
    if (fish) paint(FISH, fish.x, fish.y);
    for (const particle of particles) paint(particle.art, particle.x, particle.y);
  };

  const walkTo = (column: number) => {
    target = Math.max(2, Math.min(columns - 24, column));
    if (Math.abs(target - x) < 3) return;
    facing = target > x ? 1 : -1;
    act = "walk";
  };

  const serve = () => {
    if (options.still || meals === 0 || fish) return;
    meals -= 1;
    lastEvent = performance.now();
    act = "sit";
    fish = { x: x + 3, y: -5 };
  };

  const advance = (now: number): number => {
    step = (step + 1) % 1000;
    if (now > nextBlink) {
      blinkUntil = now + 160;
      nextBlink = now + 2500 + random() * 4000;
    }
    particles = particles.filter((particle) => (particle.life -= 1) > 0);
    for (const particle of particles) {
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.vy += particle.gravity;
    }
    if (fish) {
      fish.y += 2;
      if (fish.y > PET_ROWS - 27 && act !== "leap") {
        act = "leap";
        leap = 0;
      }
      if (act === "leap" && leap >= 3) {
        burst(fish.x + 4, fish.y, [["Y"], ["B"], ["T"], ["P"], HEART], 16);
        fish = null;
        happyUntil = now + 2200;
      }
    }
    if (act === "leap") {
      leap += 1;
      if (leap >= 8) {
        act = "sit";
        nextIdea = now + 2500;
        serve();
      }
      return 90;
    }
    if (act === "walk") {
      x += facing * 1.5;
      if ((target - x) * facing <= 0) {
        x = target;
        act = "sit";
        nextIdea = now + 5000 + random() * 9000;
      }
      return 120;
    }
    if (fish || particles.length > 0) return 90;
    if (mood === "working") {
      if (random() < 0.12) {
        particles.push({
          x: x + 6,
          y: PET_ROWS - 7,
          vx: (random() - 0.5) * 1.6,
          vy: -1.4,
          life: 8,
          gravity: 0,
          art: random() < 0.5 ? ["T"] : ["B"],
        });
      }
      return workers > 2 ? 200 : 300;
    }
    if (mood === "attention") return 500;
    if (act === "sleep") return 1400;
    if (now - lastEvent > SLEEP_AFTER_MS) {
      act = "sleep";
      return 1400;
    }
    if (now > nextIdea) {
      nextIdea = now + 5000 + random() * 9000;
      if (random() < 0.6) walkTo(2 + random() * Math.max(0, columns - 26));
    }
    return now < blinkUntil ? 170 : 900;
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
      if (act !== "leap") act = "sit";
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
      happyUntil = now + 1500;
      if (!options.still && !fish) {
        act = "leap";
        leap = 0;
        burst(x + 5, PET_ROWS - 26, [HEART], 4);
      }
      wake();
    },
    resize(cssWidth, cssHeight) {
      const fits = cssHeight >= (PET_ROWS + 3) * PIXEL;
      if (fits !== shown) {
        shown = fits;
        canvas.style.display = fits ? "block" : "none";
        wake();
      }
      const next = Math.max(30, Math.floor(cssWidth / PIXEL));
      if (next === columns && canvas.width === next) return;
      columns = next;
      canvas.width = next;
      canvas.height = PET_ROWS;
      x = Math.max(2, Math.min(columns - 24, x));
      target = x;
      lastFrame = "";
      draw(performance.now());
    },
    hits(cssX, cssY) {
      const column = cssX / PIXEL;
      return column >= x - 2 && column <= x + 23 && cssY / PIXEL >= PET_ROWS - 19;
    },
    dispose() {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    },
  };
}
