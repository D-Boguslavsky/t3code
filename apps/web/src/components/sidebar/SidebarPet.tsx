import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import * as Schema from "effect/Schema";
import { useEffect, useRef } from "react";

import { getLocalStorageItem, setLocalStorageItem } from "../../hooks/useLocalStorage";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { observeResize } from "../../lib/observeResize";
import {
  createSidebarPet,
  PET_ROWS,
  type PetMood,
  type SidebarPetEngine,
} from "./sidebarPetEngine";

const MEALS_KEY = "t3code:sidebar-pet:v1";
const Meals = Schema.Struct({ day: Schema.String, count: Schema.Number, since: Schema.Number });

function readMeals(): typeof Meals.Type {
  const today = new Date();
  const day = today.toDateString();
  let saved: typeof Meals.Type | null = null;
  try {
    saved = getLocalStorageItem(MEALS_KEY, Meals);
  } catch {
    // Unreadable progress starts the day over.
  }
  const midnight = today.setHours(0, 0, 0, 0);
  return saved?.day === day
    ? saved
    : { day, count: 0, since: Math.max(midnight, saved?.since ?? 0) };
}

/** Fills the gap below the active threads. Each thread that finishes feeds the cat one fish. */
export function SidebarPet({ threads }: { readonly threads: readonly EnvironmentThreadShell[] }) {
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const hostRef = useRef<HTMLLIElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<SidebarPetEngine | null>(null);

  let mood: PetMood = "idle";
  let workers = 0;
  for (const thread of threads) {
    const status = resolveThreadListStatus(thread);
    if (["approval", "input", "action", "request"].includes(status)) mood = "attention";
    if (status === "working" || status === "preparing") workers += 1;
  }
  if (mood === "idle" && workers > 0) mood = "working";

  const finishedKey = threads
    .flatMap((thread) =>
      thread.latestRun?.status === "completed" &&
      thread.latestRun.completedAt &&
      thread.source?.latestRunQuiet !== true
        ? [Date.parse(thread.latestRun.completedAt)]
        : [],
    )
    .join();

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- owns the canvas engine and its timer
  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    const engine = createSidebarPet(canvas, { still });
    engineRef.current = engine;
    const fit = () => engine.resize(host.clientWidth, host.clientHeight);
    fit();
    engine.setCount(readMeals().count);
    const unobserve = observeResize(host, fit);
    return () => {
      unobserve();
      engine.dispose();
      engineRef.current = null;
    };
  }, [still]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- passes thread state to the canvas engine
  useEffect(() => {
    engineRef.current?.setMood(mood, workers);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- saves the daily count and feeds the canvas engine
  useEffect(() => {
    const meals = readMeals();
    const fresh = finishedKey
      .split(",")
      .map(Number)
      .filter((finishedAt) => finishedAt > meals.since);
    if (fresh.length === 0) return;
    const count = meals.count + fresh.length;
    try {
      setLocalStorageItem(MEALS_KEY, { day: meals.day, count, since: Math.max(...fresh) }, Meals);
    } catch {
      // The cat still eats when storage is full.
    }
    engineRef.current?.setCount(count);
    engineRef.current?.feed(fresh.length);
  }, [finishedKey]);

  return (
    <li
      ref={hostRef}
      aria-hidden
      data-sidebar-pet
      // List motion slides every row; the cat stays on its ledge, so important styles win over it.
      className="relative min-h-0 flex-1 list-none transform-none! opacity-100!"
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-x-0 bottom-0 w-full select-none [image-rendering:pixelated]"
        style={{ height: PET_ROWS * 3 }}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const engine = engineRef.current;
          if (engine?.hits(event.clientX - box.left, event.clientY - box.top)) engine.pet();
        }}
      />
    </li>
  );
}
