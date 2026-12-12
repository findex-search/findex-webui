// Volume Properties: human labels (proplabels.ts) and units, grouping by key prefix. Key naming follows docs/volume-properties.md in the planning repo:
// lowercase dotted groups, unit suffixes (_bytes, _c, _hours, _pct, _at, _count …). Unknown keys
// are always shown, never dropped.

import type { Properties, PropertyValue } from "./api";
import { formatDate, formatSize } from "./format";
import { humanLabel, humanText, smartName } from "./proplabels";

/** Group headings by prefix. */
const GROUPS: Record<string, string> = {
  partition: "Partition",
  disk: "Disk",
  smart: "SMART",
  nvme: "NVMe health",
  fs: "Filesystem",
  "fs.btrfs": "btrfs",
  "fs.ntfs": "NTFS",
  "fs.ext4": "ext4",
  "disk.mmc": "SD / eMMC card",
  device: "Device",
  x: "Custom",
};

/** Second-level prefixes that get a section of their own. */
const SUBGROUPS = new Set(["fs.btrfs", "fs.ntfs", "fs.ext4", "disk.mmc"]);

/** The section a key belongs to: `fs.btrfs.csum_type` → `fs.btrfs`, `smart.passed` → `smart`. */
export function groupOf(key: string): string {
  const parts = key.split(".");
  const two = parts.slice(0, 2).join(".");
  if (parts.length > 2 && SUBGROUPS.has(two)) return two;
  return parts[0] ?? key;
}

export function groupTitle(group: string): string {
  return GROUPS[group] ?? group;
}

/** A SMART attribute key (`smart.005_reallocated_sector_ct.raw`) split into its parts. */
export function smartAttribute(key: string): { id: number; name: string; field: string } | null {
  const m = /^smart\.(\d{3})(?:_([a-z0-9_]+))?\.([a-z]+)$/.exec(key);
  if (m === null) return null;
  return { id: Number(m[1]), name: smartName(m[2] ?? ""), field: m[3] ?? "" };
}

/** Human label of a key: explicit, by pattern, or generic (see proplabels.ts). */
export function propLabel(key: string): string {
  const attr = smartAttribute(key);
  if (attr !== null) return `${String(attr.id)} ${attr.name} (${attr.field})`;
  return humanLabel(key);
}

const num = (v: number): string => v.toLocaleString();

/** The value with its unit, from the key's suffix and the value's type. */
export function formatProp(key: string, p: PropertyValue): string {
  if (p.type === "flag") return p.value ? "Yes" : "No";
  if (p.type === "text") return humanText(key, p.value);
  if (p.type === "time") return formatDate(p.value);
  const v = p.value;
  if (key.endsWith("_bytes")) return `${formatSize(v, false)} (${num(v)} bytes)`;
  if (key.endsWith("_c")) return `${num(v)} °C`;
  if (key.endsWith("_hours")) return `${num(v)} h`;
  if (key.endsWith("_minutes")) return `${num(v)} min`;
  if (key.endsWith("_pct")) return `${num(v)} %`;
  if (key.endsWith("_mbps")) return `${num(v)} Mbit/s`;
  if (key.endsWith("_rpm")) return `${num(v)} rpm`;
  if (key.endsWith("_w")) return `${num(v)} W`;
  if (key === "fs.serial") return v.toString(16).toUpperCase().padStart(8, "0").replace(/(.{4})$/, "-$1");
  return num(v);
}

/** Properties grouped by section, sections and keys in key order. */
export function groupProps(props: Properties): [string, [string, PropertyValue][]][] {
  const groups = new Map<string, [string, PropertyValue][]>();
  for (const key of Object.keys(props).sort()) {
    const p = props[key];
    if (p === undefined) continue;
    const g = groupOf(key);
    const list = groups.get(g) ?? [];
    list.push([key, p]);
    groups.set(g, list);
  }
  return [...groups.entries()];
}

/** Typed accessors for the overview. */
export function propNum(props: Properties | undefined, key: string): number | null {
  const p = props?.[key];
  return p !== undefined && typeof p.value === "number" && p.type !== "time" ? p.value : null;
}

export function propText(props: Properties | undefined, key: string): string | null {
  const p = props?.[key];
  return p?.type === "text" ? p.value : null;
}

export function propFlag(props: Properties | undefined, key: string): boolean | null {
  const p = props?.[key];
  return p?.type === "flag" ? p.value : null;
}
