import { SidebarOrderMode, SidebarStatusOrder } from "@t3tools/contracts/settings";
import { msg, type M } from "gt-i18n";
import { scopedThreadKey, scopeThreadRef } from "../environment/scoped.ts";
import { adjacentGroupMembers } from "./threadGroups.ts";
import { resolveThreadActivityTimestamp } from "./threadSort.ts";
import { resolveThreadConnectionStatus, type EnvironmentThreadShell } from "./models.ts";
import { hasUnseenPermissionDenial, hasUnseenRunFailure } from "./threadSettled.ts";

export type ThreadListStatus =
  | "connecting"
  | "reconnecting"
  | "offline"
  | "approval"
  | "input"
  | "action"
  | "request"
  | "preparing"
  | "working"
  | "waiting"
  | "failed"
  | "limited"
  | "ready";

export type ThreadListStatusInput = Pick<
  EnvironmentThreadShell,
  | "hasPendingApprovals"
  | "hasPendingUserInput"
  | "pendingSubagentRequest"
  | "pendingGuestMessageCount"
  | "runtime"
  | "blockedOnThreadWait"
  | "connectionPhase"
  | "remoteWorking"
> & {
  readonly pendingBackgroundTasks?: EnvironmentThreadShell["pendingBackgroundTasks"] | undefined;
  readonly source?: Pick<EnvironmentThreadShell["source"], "pendingRuntimeRequest"> | undefined;
};

export type ThreadUnseenCompletionInput = Pick<EnvironmentThreadShell, "latestRun"> & {
  readonly lastVisitedAt?: string | null | undefined;
  readonly source?:
    | Pick<EnvironmentThreadShell["source"], "latestRunQuiet" | "lastResultAt">
    | undefined;
};

export type ThreadListRowStatusInput = ThreadListStatusInput &
  ThreadUnseenCompletionInput &
  Parameters<typeof hasUnseenPermissionDenial>[0];

export function hasUnseenCompletion(thread: ThreadUnseenCompletionInput): boolean {
  // A scheduled check that said nothing has no result to mark Done, but the one before it may.
  const completedAtMs =
    thread.source?.latestRunQuiet === true
      ? (thread.source.lastResultAt?.epochMilliseconds ?? NaN)
      : Date.parse(thread.latestRun?.completedAt ?? "");
  if (Number.isNaN(completedAtMs)) return false;
  if (thread.latestRun?.status === "interrupted" || thread.latestRun?.status === "cancelled") {
    return false;
  }
  if (!thread.lastVisitedAt) return false;
  const lastVisitedAtMs = Date.parse(thread.lastVisitedAt);
  if (Number.isNaN(lastVisitedAtMs)) return true;
  return completedAtMs > lastVisitedAtMs;
}

/** Input with no question to answer: the agent waits on work only the user can finish. */
export function waitsOnlyOnUserAction(
  thread: Pick<
    ThreadListStatusInput,
    "pendingSubagentRequest" | "source" | "pendingBackgroundTasks"
  >,
): boolean {
  return (
    thread.pendingSubagentRequest !== "user_input" &&
    thread.source?.pendingRuntimeRequest?.kind !== "user_input" &&
    (thread.pendingBackgroundTasks ?? []).some((task) => task.needsUserAction === true)
  );
}

export function resolveThreadRequest(thread: ThreadListStatusInput) {
  if (thread.hasPendingApprovals || thread.pendingSubagentRequest === "approval") {
    return "approval";
  }
  if (thread.hasPendingUserInput || thread.pendingSubagentRequest === "user_input") {
    return waitsOnlyOnUserAction(thread) ? "action" : "input";
  }
  // A guest is waiting on the owner; the agent's own requests come first.
  if ((thread.pendingGuestMessageCount ?? 0) > 0) {
    return "request";
  }
  return null;
}

export function resolveThreadListStatus(thread: ThreadListStatusInput): ThreadListStatus {
  const request = resolveThreadRequest(thread);
  if (request) return request;
  const connectionStatus = resolveThreadConnectionStatus(thread);
  if (connectionStatus !== null) return connectionStatus;
  if (thread.runtime?.status === "running" && thread.blockedOnThreadWait === true) {
    return "waiting";
  }
  if (thread.runtime?.status === "preparing") {
    return "preparing";
  }
  if (
    thread.runtime !== null &&
    ["queued", "starting", "running", "waiting"].includes(thread.runtime.status)
  ) {
    return "working";
  }
  if (thread.runtime?.status === "idle") {
    return "waiting";
  }
  if (thread.remoteWorking) return "working";
  if (thread.runtime?.status === "failed") {
    return thread.runtime.lastErrorClass === "usage_limit" ? "limited" : "failed";
  }
  return "ready";
}

/** Row status: a failure the user has already opened settles to ready, like Done. */
export function resolveThreadListRowStatus(thread: ThreadListRowStatusInput): ThreadListStatus {
  const status = resolveThreadListStatus(thread);
  // To everything but the row, a run that ended on blocked tool calls is a finished one.
  if (status === "ready" && hasUnseenPermissionDenial(thread)) return "action";
  // A runtime failure without a failed run has nothing to date it, so it stays.
  if (status !== "failed" || thread.latestRun?.status !== "failed") return status;
  return hasUnseenRunFailure(thread) ? status : "ready";
}

/** Whether a row steps back visually: it is busy, or it is read and has nothing new. */
export function shouldRecedeThreadListRow(input: {
  readonly status: ThreadListStatus;
  readonly isUnread: boolean;
  readonly isWoke: boolean;
  readonly isActive: boolean;
  readonly isSelected: boolean;
}): boolean {
  if (
    input.isActive ||
    input.isSelected ||
    input.status === "input" ||
    input.status === "action" ||
    input.status === "request"
  ) {
    return false;
  }
  if (input.status === "preparing" || input.status === "working" || input.status === "waiting") {
    return true;
  }
  if (input.status === "ready" || input.status === "approval") {
    return !input.isUnread && !input.isWoke;
  }
  return false;
}

export const orderHint = msg(
  "Dynamic shows completed threads first, then working, then idle. Requests and errors stay on top. Choose Legacy to use the Working section.",
);
const modeLabels = { legacy: msg("Legacy"), dynamic: msg("Dynamic"), custom: msg("Custom") };
export const sidebarOrderOptions = SidebarOrderMode.literals.map((id) => ({
  id,
  title: modeLabels[id],
}));

const statusLabels = { c: msg("Completed"), w: msg("Working"), i: msg("Idle") };
export function sidebarStatusOptions(resolve: M) {
  return SidebarStatusOrder.literals.map((id) => ({
    id,
    title: Array.from(id, (key) => resolve(statusLabels[key as keyof typeof statusLabels])).join(
      " → ",
    ),
  }));
}

// Latest activity leads each status, so a row stays where its last run left it. Streaming moves nothing.
export function sortBySidebarStatus(
  threads: readonly EnvironmentThreadShell[],
  order: SidebarStatusOrder,
  folders = false,
  localVisits?: Readonly<Record<string, string | undefined>>,
) {
  const ranked = threads.map((thread) => {
    const row =
      thread.lastVisitedAt === undefined && localVisits
        ? {
            ...thread,
            lastVisitedAt:
              localVisits[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))] ?? null,
          }
        : thread;
    const status = resolveThreadListRowStatus(row);
    const completed = status === "ready" && hasUnseenCompletion(row);
    const plan =
      row.interactionMode === "plan" && row.hasActionableProposedPlan && status === "ready";
    const rank =
      completed || plan
        ? order.indexOf("c")
        : status === "working" || status === "preparing"
          ? order.indexOf("w")
          : status === "ready" ||
              status === "waiting" ||
              status === "offline" ||
              status === "connecting" ||
              status === "reconnecting"
            ? order.indexOf("i")
            : -1;
    // A silent scheduled check is not activity; its last real result is.
    const activity = row.source?.latestRunQuiet
      ? row.latestUserMessageAt
      : resolveThreadActivityTimestamp(row);
    const time = Math.max(
      Date.parse(activity ?? "") || 0,
      row.source?.latestRunQuiet ? (row.source.lastResultAt?.epochMilliseconds ?? 0) : 0,
    );
    return { thread, rank, time: time || 0 };
  });
  ranked.sort((a, b) => a.rank - b.rank || b.time - a.time);
  const sorted = ranked.map((row) => row.thread);
  return folders ? sorted : adjacentGroupMembers(sorted);
}

export function activeStatusOrder(prefs: {
  readonly sidebarOrderMode?: SidebarOrderMode;
  readonly sidebarStatusOrder?: SidebarStatusOrder;
}): SidebarStatusOrder | null {
  return prefs.sidebarOrderMode === "dynamic"
    ? "cwi"
    : prefs.sidebarOrderMode === "custom"
      ? (prefs.sidebarStatusOrder ?? "cwi")
      : null;
}
