import {
  parseScopedThreadKey,
  scopedThreadKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import { useNavigate } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { useEffect, useRef, useState } from "react";

import { getLocalStorageItem, setLocalStorageItem } from "../../hooks/useLocalStorage";
import { useClientSettings } from "../../hooks/useSettings";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { observeResize } from "../../lib/observeResize";
import { useQuietThreadShells } from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import {
  createChatPet,
  HAT_COUNT,
  PET_ROWS,
  PIXEL,
  SHELF,
  type ChatPetEngine,
  type Meal,
  type PetMood,
  type Worker,
} from "./chatPetEngine";

const MEALS_KEY = "t3code:sidebar-pet:v1";
const COMBO_MS = 15 * 60_000;
const NOTICE_MS = 12_000;
/** The engine hides the cat below this width too. */
const MIN_SHELF_PX = 100;
const Meals = Schema.Struct({
  day: Schema.String,
  count: Schema.Number,
  since: Schema.Number,
  points: Schema.optionalKey(Schema.Number),
  combo: Schema.optionalKey(Schema.Number),
});

function readMeals() {
  const today = new Date();
  const day = today.toDateString();
  let saved: typeof Meals.Type | null = null;
  try {
    saved = getLocalStorageItem(MEALS_KEY, Meals);
  } catch {
    // Unreadable progress starts over.
  }
  const midnight = today.setHours(0, 0, 0, 0);
  const since = Math.max(midnight, saved?.since ?? 0);
  return {
    day,
    count: saved?.day === day ? saved.count : 0,
    since: saved?.day === day ? saved.since : since,
    points: saved?.points ?? saved?.count ?? 0,
    combo: saved?.combo ?? 0,
    // The last finished thread, which `since` only is once something finished.
    comboUntil: (saved?.since ?? 0) + COMBO_MS,
  };
}

type Notice =
  | { readonly kind: "finished"; readonly thread: string }
  | { readonly kind: "level"; readonly level: number };

/**
 * Lives in the margin beside the composer. Every running thread is a kitten on the shelf, and each
 * thread that finishes feeds the cat one fish.
 */
export function ChatPet({ openThread }: { readonly openThread: string }) {
  return useClientSettings((s) => s.chatPetEnabled) ? <Pet openThread={openThread} /> : null;
}

function Pet({ openThread }: { readonly openThread: string }) {
  const gt = useGT();
  const navigate = useNavigate();
  const [slots, setSlots] = useState(0);
  const [hovered, setHovered] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const threads = useQuietThreadShells().filter(
    (thread) => thread.lineage.relationshipToParent !== "subagent",
  );
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<ChatPetEngine | null>(null);

  const crew: Worker[] = [];
  const titles = new Map<string, string>();
  const finished: string[] = [];
  for (const thread of threads) {
    const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
    titles.set(key, thread.title);
    if (
      thread.latestRun?.status === "completed" &&
      thread.latestRun.completedAt &&
      thread.source?.latestRunQuiet !== true
    ) {
      finished.push(`${Date.parse(thread.latestRun.completedAt)} ${key}`);
    }
    if (thread.archivedAt !== null || thread.settledOverride === "settled") continue;
    const status = resolveThreadListStatus(thread);
    const asking = ["approval", "input", "action", "request"].includes(status);
    if (asking || status === "working" || status === "preparing")
      crew.push({ thread: key, asking });
  }
  crew.sort(
    (left, right) =>
      Number(right.asking) - Number(left.asking) || left.thread.localeCompare(right.thread),
  );
  const workers = crew.filter((worker) => !worker.asking).length;
  const mood: PetMood = crew[0]?.asking ? "attention" : workers > 0 ? "working" : "idle";
  // The last slot makes room for the "+3".
  const seated = crew.slice(0, crew.length > slots ? Math.max(0, slots - 1) : slots);
  const finishedKey = finished.toSorted().join("\n");

  const open = (thread: string) => {
    const ref = parseScopedThreadKey(thread);
    if (!ref) return;
    setNotice(null);
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- owns the canvas engine and its timer
  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    const engine = createChatPet(canvas, {
      still,
      onFinish: (thread) => setNotice({ kind: "finished", thread }),
      onLevel: (level) => setNotice({ kind: "level", level }),
    });
    engineRef.current = engine;
    const fit = () => {
      engine.resize(host.clientWidth);
      const columns = Math.floor(host.clientWidth / PIXEL);
      setSlots(Math.max(0, Math.floor((columns - SHELF.left) / SHELF.pitch)));
    };
    fit();
    engine.setProgress(readMeals());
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

  // Runs before the crew update, so the kitten that finished is still there to hand over its fish.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- saves progress and feeds the canvas engine
  useEffect(() => {
    const saved = readMeals();
    let { count, since, points, combo, comboUntil } = saved;
    const meals: Meal[] = [];
    for (const entry of finishedKey.split("\n")) {
      const at = Number(entry.slice(0, entry.indexOf(" ")));
      if (!(at > saved.since)) continue;
      const golden = Math.random() < 0.1;
      combo = at < comboUntil ? combo + 1 : 1;
      comboUntil = at + COMBO_MS;
      count += 1;
      points += golden ? 5 : 1;
      since = at;
      meals.push({
        thread: entry.slice(entry.indexOf(" ") + 1),
        golden,
        progress: { count, points, combo, comboUntil },
      });
    }
    const last = meals.at(-1);
    if (!last) return;
    try {
      setLocalStorageItem(MEALS_KEY, { day: saved.day, count, since, points, combo }, Meals);
    } catch {
      // The cat still eats when storage is full.
    }
    engineRef.current?.feed(meals);
  }, [finishedKey]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- owns the timer that takes the notice down
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // `still` is in the key because changing it builds a new engine, which needs the crew again.
  const scene = { seated, hidden: crew.length - seated.length, mood, workers, still };
  const sceneKey = JSON.stringify(scene);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- passes thread state to the canvas engine
  useEffect(() => {
    const next = JSON.parse(sceneKey) as typeof scene;
    engineRef.current?.setCrew(next.seated, next.hidden);
    engineRef.current?.setMood(next.mood, next.workers);
  }, [sceneKey]);

  const statusText = (worker: Worker) => {
    const title = titles.get(worker.thread) ?? "";
    return worker.asking ? gt`Needs you: ${{ title }}` : gt`Working: ${{ title }}`;
  };
  const pointed = seated.find((worker) => worker.thread === hovered);
  const asking = crew.find((worker) => worker.asking && worker.thread !== openThread);
  let bubble: { readonly text: string; readonly thread?: string } | null = null;
  if (pointed) bubble = { text: statusText(pointed), thread: pointed.thread };
  else if (notice?.kind === "level") {
    const { level } = notice;
    bubble = {
      text: level <= HAT_COUNT ? gt`Level ${{ level }}! New hat unlocked` : gt`Level ${{ level }}!`,
    };
  } else if (notice?.kind === "finished" && notice.thread !== openThread) {
    const title = titles.get(notice.thread) ?? "";
    bubble = { text: gt`Finished: ${{ title }}`, thread: notice.thread };
  } else if (asking) bubble = { text: statusText(asking), thread: asking.thread };

  return (
    <div
      ref={hostRef}
      data-chat-pet
      // The chat column is centered between the lane insets, so this is its left margin, minus the
      // strip at the edge where the timeline minimap sits.
      className="pointer-events-none absolute start-[calc(var(--chat-lane-inset-start,0px)+3.25rem)] bottom-2 w-[max(0px,calc((100%-var(--chat-content-max-width)-var(--chat-lane-inset-start,0px)-var(--chat-lane-inset-end,0px))/2-4rem))]"
      style={{ height: PET_ROWS * PIXEL }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden
        className="absolute inset-0 size-full select-none [image-rendering:pixelated]"
      />
      {slots * SHELF.pitch * PIXEL < MIN_SHELF_PX ? null : (
        <>
          {seated.map((worker, index) => (
            <button
              key={worker.thread}
              type="button"
              aria-label={statusText(worker)}
              className="pointer-events-auto absolute cursor-pointer rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              style={{
                left: (SHELF.left + index * SHELF.pitch) * PIXEL,
                top: SHELF.top * PIXEL,
                width: SHELF.width * PIXEL,
                height: SHELF.height * PIXEL,
              }}
              onClick={() => open(worker.thread)}
              onPointerEnter={() => setHovered(worker.thread)}
              onPointerLeave={() => setHovered(null)}
              onFocus={() => setHovered(worker.thread)}
              onBlur={() => setHovered(null)}
            />
          ))}
          {bubble === null ? null : (
            <button
              key={bubble.text}
              type="button"
              disabled={bubble.thread === undefined}
              className="pointer-events-auto absolute bottom-full left-0 mb-2 line-clamp-2 max-w-full rounded-lg border border-border bg-popover px-2.5 py-1.5 text-start text-xs text-popover-foreground shadow-sm transition-[opacity,translate] duration-200 ease-out not-disabled:cursor-pointer not-disabled:hover:bg-accent starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none"
              onClick={() => bubble.thread && open(bubble.thread)}
            >
              {bubble.text}
            </button>
          )}
        </>
      )}
    </div>
  );
}
