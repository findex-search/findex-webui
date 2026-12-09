// The Folders pane: Devices and their Index Roots as a tree in the sidebar, like the Everything
// app's folder list. Clicking one narrows the search to it (`device:` and `location:`).

import * as api from "./api";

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

/** Devices with their Index Roots (Volumes hidden from search left out), sorted by name. */
export function locationTree(devices: api.SourceDevice[]): { device: string; roots: string[] }[] {
  return devices
    .map((d) => ({
      device: d.name,
      roots: d.volumes
        .filter((v) => !v.hidden)
        .flatMap((v) => (v.index_roots.length > 0 ? v.index_roots : [v.mount_point]))
        .filter((r) => r !== "")
        .map(plainRoot)
        .sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => a.device.localeCompare(b.device));
}

/** Renders the tree into `list`; `pick` gets the chosen Query fragment ("" for all). */
export function renderLocations(
  list: HTMLUListElement,
  tree: { device: string; roots: string[] }[],
  active: string,
  pick: (fragment: string) => void,
): void {
  const item = (label: string, fragment: string, cls: string): HTMLLIElement => {
    const li = document.createElement("li");
    li.textContent = label;
    li.title = fragment === "" ? "All Devices" : fragment;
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
    if (roots.length > 1) for (const r of roots) items.push(item(`💽 ${r}`, locationQuery(device, r), "root"));
  }
  list.replaceChildren(...items);
}
