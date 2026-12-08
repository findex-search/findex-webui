// Pure display helpers (unit-tested in format.test.ts).

import type { SearchHit, Sort } from "./api";

const UNITS = ["B", "KB", "MB", "GB", "TB", "PB"] as const;

/** Human-readable size with 1024 steps; folders and unknown sizes show nothing. */
export function formatSize(bytes: number | null, folder: boolean): string {
  if (folder || bytes === null) return "";
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  return `${value.toFixed(digits)} ${UNITS[unit] ?? "B"}`;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" });

/** Local date and time from Unix nanoseconds; unknown dates show nothing. */
export function formatDate(ns: number | null, format: Intl.DateTimeFormat = dateFormat): string {
  return ns === null ? "" : format.format(new Date(ns / 1_000_000));
}

/** Full path of a Result, joined with the Device's own separator. */
export function fullPath(hit: SearchHit): string {
  if (hit.parent_path === "") return hit.name;
  const sep = hit.parent_path.includes("\\") ? "\\" : "/";
  return `${hit.parent_path}${sep}${hit.name}`;
}

export interface SortState {
  sort: Sort;
  descending: boolean;
}

/** Clicking a column: same column flips the direction, another column starts ascending
 *  (size and date start descending: largest and newest first are what people look for). */
export function nextSort(current: SortState, clicked: Sort): SortState {
  if (current.sort === clicked) return { sort: clicked, descending: !current.descending };
  return { sort: clicked, descending: clicked !== "name" };
}
