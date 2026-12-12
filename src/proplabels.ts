// Human labels for Volume Property keys and values. The tables live in property-labels.json,
// shared with findex-desktop (keep both copies identical). Keys without an explicit label get a
// generic one: group prefix dropped, unit suffix stripped, `_`/`.` as spaces, sentence case.

import table from "./property-labels.json";
import { groupOf } from "./volprops";

const labels: Record<string, string> = table.labels;
const btrfsDevice: Record<string, string> = table.btrfs_device;
const smartNames: Record<string, string> = table.smart_names;
const acronyms: Record<string, string> = table.acronyms;
const enumKeys = new Set(table.enum_keys);
const freeText = new Set(table.free_text);

/** Unit suffixes, stripped from generic labels (the value carries the unit). */
const UNIT_SUFFIXES = ["_bytes", "_c", "_pct", "_hours", "_minutes", "_count", "_at", "_mbps", "_rpm", "_w"];

const word = (w: string): string => acronyms[w.toLowerCase()] ?? w;
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** `fully_decrypted` → "Fully decrypted", `xts_aes_128` → "XTS AES 128". */
export function sentence(s: string): string {
  return capital(
    s
      .split(/[_. ]/)
      .filter((w) => w !== "")
      .map(word)
      .join(" "),
  );
}

/** A SMART attribute's name as smartctl reports it (`reallocated_sector_ct`), properly cased. */
export function smartName(name: string): string {
  return (
    smartNames[name] ??
    name
      .split("_")
      .filter((w) => w !== "")
      .map((w) => capital(word(w)))
      .join(" ")
  );
}

function generic(key: string): string {
  const group = groupOf(key);
  let rest = key.startsWith(`${group}.`) ? key.slice(group.length + 1) : key;
  const unit = UNIT_SUFFIXES.find((s) => rest.endsWith(s) && rest.length > s.length);
  if (unit !== undefined) rest = rest.slice(0, -unit.length);
  return sentence(rest);
}

/** The label of a key: explicit, by pattern, or generic; the key itself only if all fail. */
export function humanLabel(key: string): string {
  const known = labels[key];
  if (known !== undefined) return known;
  const dev = /^fs\.btrfs\.device\.(\d+)\.([a-z0-9_]+)$/.exec(key);
  if (dev !== null) {
    const field = dev[2] ?? "";
    const what = btrfsDevice[field] ?? sentence(field.replace(/_count$/, "")).toLowerCase();
    return `Device ${dev[1] ?? ""}: ${what}`;
  }
  const sensor = /^nvme\.temperature_sensor_(\d+)_c$/.exec(key);
  if (sensor !== null) return `Temperature sensor ${sensor[1] ?? ""}`;
  const g = generic(key);
  return g === "" ? key : g;
}

/** A text value as shown: enum-like snake_case values sentence-cased, anything else as is. */
export function humanText(key: string, t: string): string {
  const last = key.split(".").pop() ?? key;
  const snake = /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(t);
  const enumLike = enumKeys.has(key) && /^[a-z0-9_]+$/.test(t);
  return enumLike || (snake && !freeText.has(last)) ? sentence(t) : t;
}

/** Every key with an explicit label (for tests). */
export function hasExplicitLabel(key: string): boolean {
  return labels[key] !== undefined;
}
