import { ClientSettingsSchema, type ClientSettings } from "@t3tools/contracts/settings";

import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { getLocalStorageItem, setLocalStorageItem } from "./hooks/useLocalStorage";

const CLIENT_SETTINGS_STORAGE_KEY = "t3code:client-settings:v1";

function hasWindow(): boolean {
  return typeof window !== "undefined";
}

export function readBrowserClientSettings(): ClientSettings | null {
  if (!hasWindow()) {
    return null;
  }

  return getLocalStorageItem(CLIENT_SETTINGS_STORAGE_KEY, ClientSettingsSchema);
}

export function writeBrowserClientSettings(settings: ClientSettings): void {
  if (!hasWindow()) {
    return;
  }

  setLocalStorageItem(CLIENT_SETTINGS_STORAGE_KEY, settings, ClientSettingsSchema);
}

const FORK_SETTINGS_STORAGE_KEY = "t3code:fork-client-settings:v1";
const ForkSettings = Schema.Struct(
  Struct.pick(ClientSettingsSchema.fields, [
    "sidebarOrderMode",
    "sidebarStatusOrder",
    "sidebarPetEnabled",
  ]),
);

/** The stock desktop app drops settings its own schema lacks, so this frontend keeps its own. */
export function withForkSettings(settings: ClientSettings | null): ClientSettings | null {
  if (settings === null) return null;
  try {
    const saved = getLocalStorageItem(FORK_SETTINGS_STORAGE_KEY, ForkSettings);
    return { ...settings, ...(saved ?? { sidebarOrderMode: "dynamic" as const }) };
  } catch {
    return settings;
  }
}

export function writeForkSettings(settings: ClientSettings): void {
  setLocalStorageItem(FORK_SETTINGS_STORAGE_KEY, settings, ForkSettings);
}

/** Storage events fire only for other tabs' writes; a null key means storage was cleared. */
export function subscribeBrowserClientSettingsWrites(onChange: () => void): () => void {
  if (!hasWindow()) {
    return () => undefined;
  }
  const handleStorage = (event: StorageEvent) => {
    if (event.key === CLIENT_SETTINGS_STORAGE_KEY || event.key === null) {
      onChange();
    }
  };
  const target = window;
  target.addEventListener("storage", handleStorage);
  return () => target.removeEventListener("storage", handleStorage);
}
