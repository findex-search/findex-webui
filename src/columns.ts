// Result columns, like the Everything app's: pick them from the header's context menu
// (right-click), the choice is remembered in this browser.

import type { SearchHit, Sort } from "./api";
import { extension, formatDate, formatSize } from "./format";

export interface Column {
  key: string;
  label: string;
  /** Server-side sort for this column, if any. */
  sort?: Sort;
  /** CSS class of its cells (widths, alignment). */
  cls: string;
  text: (hit: SearchHit) => string;
}

export const COLUMNS: readonly Column[] = [
  { key: "name", label: "Name", sort: "name", cls: "name", text: (h) => h.name },
  { key: "path", label: "Path", cls: "path", text: (h) => h.parent_path },
  { key: "device", label: "Device", cls: "device", text: (h) => h.device },
  { key: "size", label: "Size", sort: "size", cls: "size", text: (h) => formatSize(h.size, h.folder) },
  { key: "ext", label: "Extension", cls: "ext", text: (h) => (h.folder ? "" : extension(h.name)) },
  { key: "type", label: "Type", cls: "type", text: (h) => (h.folder ? "Folder" : fileType(h.name)) },
  {
    key: "date_modified",
    label: "Date modified",
    sort: "date_modified",
    cls: "date",
    text: (h) => formatDate(h.date_modified_ns),
  },
];

/** "PDF file", "File" for no extension: the short form of Windows' type names. */
export function fileType(name: string): string {
  const ext = extension(name);
  return ext === "" ? "File" : `${ext.toUpperCase()} file`;
}

const STORAGE_KEY = "findex.columns";
const DEFAULT = ["name", "path", "device", "size", "date_modified"];

/** Visible column keys in display order; Name always stays. */
export function loadVisible(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const keys: unknown = raw === null ? DEFAULT : JSON.parse(raw);
    if (Array.isArray(keys)) {
      const known = keys.filter((k): k is string => typeof k === "string" && COLUMNS.some((c) => c.key === k));
      if (known.includes("name")) return known;
    }
  } catch {
    // storage blocked or corrupt: defaults
  }
  return [...DEFAULT];
}

export function saveVisible(keys: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // storage blocked: the choice lasts for this page only
  }
}

/** Shows or hides `key`, keeping the order of COLUMNS (Name can't be hidden). */
export function toggle(visible: readonly string[], key: string): string[] {
  if (key === "name") return [...visible];
  const on = new Set(visible);
  if (on.has(key)) on.delete(key);
  else on.add(key);
  return COLUMNS.map((c) => c.key).filter((k) => on.has(k));
}
