import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import * as Schema from "effect/Schema";
import { useEffect, useRef } from "react";

import { getLocalStorageItem, setLocalStorageItem } from "../../hooks/useLocalStorage";
import { useClientSettings } from "../../hooks/useSettings";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { observeResize } from "../../lib/observeResize";
import { useQuietThreadShells } from "../../state/entities";
import { createChatPet, PET_ROWS, PIXEL, type PetMood, type ChatPetEngine } from "./chatPetEngine";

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

/** Lives in the margin beside the composer. Each thread that finishes feeds the cat one fish. */
export function ChatPet() {
  return useClientSettings((s) => s.chatPetEnabled) ? <Pet /> : null;
}

function Pet() {
  const threads = useQuietThreadShells().filter(
    (thread) => thread.lineage.relationshipToParent !== "subagent",
  );
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<ChatPetEngine | null>(null);

  let mood: PetMood = "idle";
  let workers = 0;
  for (const thread of threads) {
    if (thread.archivedAt !== null || thread.settledOverride === "settled") continue;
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
    const engine = createChatPet(canvas, { still });
    engineRef.current = engine;
    const fit = () => engine.resize(host.clientWidth);
    fit();
    engine.setCount(readMeals().count);
    const unobserve = observeResize(host, fit);
    // The margin stays click-through, so scrolling and selecting text beside the chat still work.
    const click = (event: MouseEvent) => {
      const box = canvas.getBoundingClientRect();
      if (engine.hits(event.clientX - box.left, event.clientY - box.top)) engine.pet();
    };
    const owner = canvas.ownerDocument;
    let looked = 0;
    const move = (event: PointerEvent) => {
      if (event.timeStamp - looked < 120) return;
      looked = event.timeStamp;
      const box = canvas.getBoundingClientRect();
      engine.look(event.clientX - box.left, event.clientY - box.top);
    };
    owner.addEventListener("click", click);
    owner.addEventListener("pointermove", move, { passive: true });
    return () => {
      unobserve();
      owner.removeEventListener("click", click);
      owner.removeEventListener("pointermove", move);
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
    <div
      ref={hostRef}
      aria-hidden
      data-chat-pet
      // The chat column is centered between the lane insets, so this is exactly its left margin.
      className="pointer-events-none absolute start-[calc(var(--chat-lane-inset-start,0px)+0.75rem)] bottom-2 w-[max(0px,calc((100%-var(--chat-content-max-width)-var(--chat-lane-inset-start,0px)-var(--chat-lane-inset-end,0px))/2-1.5rem))]"
      style={{ height: PET_ROWS * PIXEL }}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 size-full select-none [image-rendering:pixelated]"
      />
    </div>
  );
}
