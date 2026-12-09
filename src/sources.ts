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
      el("span", "", `dot ${d.state}`),
      el("strong", d.name),
      ...(admin ? [el("span", d.owner, "pill")] : []),
      ...(d.revoked ? [el("span", "revoked", "pill error")] : []),
      el(
        "span",
        `${stateText(d.state, d.rate_bps)} · Last seen: ${when(d.last_seen_ns)} · Last synced: ${when(d.last_synced_ns)} · ${n(items)} items · ${formatSize(size, false) || "0 B"}`,
        "muted",
      ),
    );
    details.append(summary);
    const totals = deviceTotals(d);
    if (totals !== null) details.append(capacityBar(totals.total, totals.free, " across all disks", "disk device-total"));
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
      if (v.disk) row.append(diskDetails(v.disk, v.last_synced_ns));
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

/** "USB 3.0 (5 Gbit/s)" for a link speed in Mbit/s. */
export function usbSpeed(mbps: number): string {
  const gen = mbps >= 20000 ? "USB 3.2 Gen 2x2" : mbps >= 10000 ? "USB 3.1" : mbps >= 5000 ? "USB 3.0" : mbps >= 480 ? "USB 2.0" : "USB 1.x";
  return `${gen} (${mbps >= 1000 ? `${String(mbps / 1000)} Gbit/s` : `${String(mbps)} Mbit/s`})`;
}

/** One line of facts about a disk, e.g. "Samsung SSD 870 · SATA (ata3) · SSD · S/N …". */
export function diskFacts(d: api.DiskInfo): string[] {
  const bus = d.bus === null ? null : d.bus === "usb" && d.usb_speed_mbps !== null ? usbSpeed(d.usb_speed_mbps) : d.bus.toUpperCase();
  return [
    d.label ? `“${d.label}”` : null,
    d.model,
    bus === null ? null : d.port ? `${bus} (${d.port})` : bus,
    d.rotational === null ? null : d.rotational ? "HDD" : "SSD",
    d.removable ? "removable" : null,
    d.temperature_c === null ? null : `${String(d.temperature_c)} °C`,
  ].filter((x): x is string => x !== null && x !== "");
}

const when = (ns: number | null): string => (ns === null ? "never" : formatDate(ns));

/** The SMART line: "Health: OK · Hours: 41,000 · Cycles: 6,364 · Wear: 7 % · Bad sectors: 0". */
export function smartLine(d: api.DiskInfo): string {
  return [
    d.health ? `Health: ${d.health === "ok" ? "OK" : d.health.toUpperCase()}` : null,
    d.power_on_hours === null ? null : `Hours: ${n(d.power_on_hours)}`,
    d.power_cycles === null ? null : `Cycles: ${n(d.power_cycles)}`,
    d.wear_percent === null ? null : `Wear: ${String(d.wear_percent)} %`,
    d.bad_sectors === null ? null : `Bad sectors: ${n(d.bad_sectors)}`,
    d.temperature_c === null ? null : `Temp: ${String(d.temperature_c)} °C`,
  ]
    .filter((x): x is string => x !== null)
    .join(" · ");
}

/** Every known field with its label, for the hover card (the serial number only appears here). */
export function diskFields(d: api.DiskInfo, lastSynced: number | null): [string, string][] {
  const bus = d.bus === null ? null : d.bus === "usb" && d.usb_speed_mbps !== null ? usbSpeed(d.usb_speed_mbps) : d.bus.toUpperCase();
  const rows: [string, string | null][] = [
    ["Label", d.label],
    ["Model", d.model],
    ["Serial number", d.serial],
    ["Firmware", d.firmware],
    ["Connection", bus],
    ["Port", d.port],
    ["Type", d.rotational === null ? null : d.rotational ? "Hard disk (HDD)" : "Solid state (SSD)"],
    ["Removable", d.removable ? "yes" : null],
    ["Capacity", d.total_bytes === null ? null : formatSize(d.total_bytes, false)],
    ["Free", d.free_bytes === null ? null : formatSize(d.free_bytes, false)],
    ["Health", d.health === null ? null : d.health === "ok" ? "OK" : d.health],
    ["Power-on hours", d.power_on_hours === null ? null : n(d.power_on_hours)],
    ["Power cycles", d.power_cycles === null ? null : n(d.power_cycles)],
    ["Wear", d.wear_percent === null ? null : `${String(d.wear_percent)} %`],
    ["Bad sectors", d.bad_sectors === null ? null : n(d.bad_sectors)],
    ["Temperature", d.temperature_c === null ? null : `${String(d.temperature_c)} °C`],
    ["Device", d.device],
    ["Last synced", lastSynced === null ? null : formatDate(lastSynced)],
  ];
  return rows.filter((r): r is [string, string] => r[1] !== null && r[1] !== "");
}

/** Capacity and free space over a Device's disks, each disk counted once even when several
 * Volumes sit on it; null when no Volume reported its disk. */
export function deviceTotals(d: api.SourceDevice): { total: number; free: number } | null {
  const seen = new Set<string>();
  let total = 0;
  let free = 0;
  for (const v of d.volumes) {
    const t = v.disk?.total_bytes ?? 0;
    const f = v.disk?.free_bytes ?? null;
    if (t <= 0 || f === null) continue;
    const key = v.disk?.device ?? `volume:${String(v.volume_id)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    total += t;
    free += Math.min(f, t);
  }
  return total > 0 ? { total, free } : null;
}

/** A used-space bar with "X used · Y free of Z". */
function capacityBar(total: number, free: number, suffix: string, cls: string): HTMLElement {
  const box = el("div", "", cls);
  const used = total - free;
  const pct = Math.round((used / total) * 100);
  const bar = el("div", "", pct >= 90 ? "bar full" : "bar");
  const fill = el("div", "", "fill");
  fill.style.width = `${String(pct)}%`;
  bar.append(fill);
  bar.title = `${String(pct)} % used`;
  box.append(bar, el("span", `${formatSize(used, false) || "0 B"} used · ${formatSize(free, false) || "0 B"} free of ${formatSize(total, false)}${suffix}`, "muted"));
  return box;
}

/** Capacity bar and the disk's facts under a Volume row. */
function diskDetails(d: api.DiskInfo, lastSynced: number | null): HTMLElement {
  const box = el("div", "", "disk");
  if (d.total_bytes !== null && d.free_bytes !== null && d.total_bytes > 0) {
    box.append(...capacityBar(d.total_bytes, d.free_bytes, "", "disk").childNodes);
  }
  const facts = diskFacts(d);
  if (facts.length > 0) box.append(el("span", facts.join(" · "), "muted"));
  const smart = smartLine(d);
  if (smart !== "") box.append(el("span", smart, d.health === "failing" ? "smart error" : "smart muted"));
  // Hover (or keyboard focus) shows every field with its label, serial number included.
  const card = el("dl", "", "disk-card");
  for (const [k, v] of diskFields(d, lastSynced)) card.append(el("dt", k), el("dd", v));
  box.tabIndex = 0;
  box.append(card);
  return box;
}

/** "Online", "Syncing", "Sending (53 Mbit/s)", "Offline". */
export function stateText(state: api.SourceDevice["state"], bps: number | null): string {
  switch (state) {
    case "sending":
      return bps === null ? "Sending files" : `Sending files (${bitrate(bps)})`;
    case "syncing":
      return "Syncing";
    case "online":
      return "Online";
    case "standby":
      return "Standby";
    default:
      return "Offline";
  }
}

/** "53 Mbit/s", "800 kbit/s". */
export function bitrate(bps: number): string {
  if (bps >= 1e9) return `${(bps / 1e9).toFixed(1)} Gbit/s`;
  if (bps >= 1e6) return `${String(Math.round(bps / 1e6))} Mbit/s`;
  return `${String(Math.max(1, Math.round(bps / 1e3)))} kbit/s`;
}
