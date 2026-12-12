// The Folders pane: Devices and their Index Roots as a tree in the sidebar, like the Everything
// app's folder list. Clicking one narrows the search to it (`device:` and `location:`).

import * as api from "./api";
import { propText } from "./volprops";

/** A Query fragment, quoted when it holds spaces or quotes ("" escapes a quote). */
function quoted(s: string): string {
  return /[\s"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** An Index Root without the Windows `\\?\` prefix and trailing separators (but `C:\` stays). */
export function plainRoot(root: string): string {
  const p = root.replace(/^\\\\\?\\/, "");
  return /^[A-Za-z]:\\$/.test(p) || p === "/" ? p : p.replace(/[\\/]+$/, "");
}

/** The Query that limits results to `device`, and to `root` on it when given. */
export function locationQuery(device: string, root?: string): string {
  const d = `device:${quoted(device)}`;
  return root === undefined ? d : `${d} location:${quoted(plainRoot(root))}`;
}

/** An Index Root: its plain path (what `location:` uses) and the Agent's `volume.display_name`. */
export interface Root {
  path: string;
  name: string | null;
}

export type LocationTree = { device: string; roots: Root[] }[];

/** The Volume's display name, trimmed; null when unset or blank. */
export function displayName(v: api.SourceVolume): string | null {
  const n = propText(v.properties, "volume.display_name")?.trim() ?? "";
  return n === "" ? null : n;
}

/** Devices with their Index Roots (Volumes hidden from search left out), sorted by name. */
export function locationTree(devices: api.SourceDevice[]): LocationTree {
  return devices
    .map((d) => ({
      device: d.name,
      roots: d.volumes
        .filter((v) => !v.hidden)
        .flatMap((v) => {
          const paths = (v.index_roots.length > 0 ? v.index_roots : [v.mount_point]).filter((r) => r !== "");
          // A display name labels the whole Volume, so only a lone root takes it.
          const name = paths.length === 1 ? displayName(v) : null;
          return paths.map((r) => ({ path: plainRoot(r), name }));
        })
        .sort((a, b) => a.path.localeCompare(b.path)),
    }))
    .sort((a, b) => a.device.localeCompare(b.device));
}

/** Renders the tree into `list`; `pick` gets the chosen Query fragment ("" for all). */
export function renderLocations(
  list: HTMLUListElement,
  tree: LocationTree,
  active: string,
  pick: (fragment: string) => void,
): void {
  const item = (label: string, fragment: string, cls: string, tip = fragment): HTMLLIElement => {
    const li = document.createElement("li");
    li.textContent = label;
    li.title = fragment === "" ? "All Devices" : tip;
    li.className = [cls, fragment === active ? "active" : ""].filter((c) => c !== "").join(" ");
    li.tabIndex = 0;
    li.addEventListener("click", () => { pick(fragment); });
    li.addEventListener("keydown", (e) => { if (e.key === "Enter") pick(fragment); });
    return li;
  };
  const items = [item("All locations", "", "")];
  for (const { device, roots } of tree) {
    items.push(item(`🖥 ${device}`, locationQuery(device), "device"));
    // A Device with one root: the Device line already says it all.
    if (roots.length > 1) {
      for (const r of roots) {
        const q = locationQuery(device, r.path);
        items.push(item(`💽 ${r.name ?? r.path}`, q, "root", r.name === null ? q : `${r.path}\n${q}`));
      }
    }
  }
  list.replaceChildren(...items);
}
