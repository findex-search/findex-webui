// Settings → Sources: a tree of Devices (name, owner, Availability, last seen) and their Volumes
// (Mount Point, filesystem, items and size). Admins see every User's Devices.

import * as api from "./api";
import { formatDate, formatSize } from "./format";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== "") node.textContent = text;
  if (cls !== "") node.className = cls;
  return node;
}

const n = (v: number): string => v.toLocaleString();

export class SourcesView {
  constructor(
    private readonly root: HTMLElement,
    private readonly onUnauthorized: () => void,
  ) {}

  async show(): Promise<void> {
    this.root.replaceChildren(el("p", "Loading…", "muted"));
    try {
      const { admin, devices } = await api.sources();
      const intro = admin ? "All Devices of all Users." : "Your Devices.";
      this.root.replaceChildren(
        el("p", `${intro} "In search" hides a Volume from everyone's search; its Entries stay. What gets indexed is chosen on the Device itself (the Android app's Sync tab, the Agent's command line). Disk details (model, serial, free space, health) come once the Agents report them.`, "muted"),
      );
      if (devices.length === 0) this.root.append(el("p", "No Devices enrolled yet.", "muted"));
      const tree = el("ul", "", "tree");
      for (const d of devices) tree.append(this.device(d, admin));
      this.root.append(tree);
    } catch (e) {
      if (e instanceof api.UnauthorizedError) this.onUnauthorized();
      else this.root.replaceChildren(el("p", e instanceof Error ? e.message : "failed", "error"));
    }
  }

  private device(d: api.SourceDevice, admin: boolean): HTMLElement {
    const li = el("li");
    const details = el("details");
    details.open = true;
    const summary = el("summary");
    const items = d.volumes.reduce((a, v) => a + v.items, 0);
    const size = d.volumes.reduce((a, v) => a + v.size, 0);
    summary.append(
      el("span", "", `dot ${d.availability}`),
      el("strong", d.name),
      ...(admin ? [el("span", d.owner, "pill")] : []),
      ...(d.revoked ? [el("span", "revoked", "pill error")] : []),
      el(
        "span",
        `${d.availability} · last seen ${d.last_seen_ns === null ? "never" : formatDate(d.last_seen_ns)} · ${n(items)} items · ${formatSize(size, false) || "0 B"}`,
        "muted",
      ),
    );
    details.append(summary);
    const vols = el("ul");
    for (const v of d.volumes) {
      const row = el("li", "", v.hidden ? "volume hidden-volume" : "volume");
      const toggle = el("label", "", "pill");
      const box = el("input");
      box.type = "checkbox";
      box.checked = !v.hidden;
      box.addEventListener("change", () => {
        box.disabled = true;
        api
          .setVolumeHidden(d.id, v.volume_id, !box.checked)
          .then(() => {
            row.classList.toggle("hidden-volume", !box.checked);
          })
          .catch((e: unknown) => {
            box.checked = !box.checked;
            if (e instanceof api.UnauthorizedError) this.onUnauthorized();
            else window.alert(e instanceof Error ? e.message : "failed");
          })
          .finally(() => {
            box.disabled = false;
          });
      });
      toggle.append(box, el("span", " In search"));
      row.append(
        el("span", "💽", "icon"),
        el("span", volumeLabel(v), "mono"),
        ...(v.volume_path ? [el("span", v.volume_path, "mono muted")] : []),
        ...(v.filesystem ? [el("span", v.filesystem, "pill")] : []),
        el("span", `${n(v.items)} items (${n(v.folders)} folders) · ${formatSize(v.size, false) || "0 B"}`, "muted"),
        toggle,
      );
      vols.append(row);
    }
    if (d.volumes.length === 0) vols.append(el("li", "No Volumes synced yet.", "muted"));
    details.append(vols);
    li.append(details);
    return li;
  }
}

/** What a Volume is called in Sources: the indexed folder(s), else the Mount Point. */
export function volumeLabel(v: api.SourceVolume): string {
  // Windows Agents announce canonical paths; their `\\?\` prefix means nothing to people.
  const roots = v.index_roots.filter((r) => r !== "").map((r) => r.replace(/^\\\\\?\\/, ""));
  if (roots.length > 0) return roots.join(", ");
  return v.mount_point || `Volume ${String(v.volume_id)}`;
}
