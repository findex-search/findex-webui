// Settings → Sources: a tree of Devices (name, owner, Availability, last seen) and their Volumes
// (Mount Point, filesystem, items and size). Admins see every User's Devices.

import * as api from "./api";
import { formatDate, formatSize } from "./format";
import { displayName } from "./locations";
import { formatProp, groupProps, groupTitle, propFlag, propLabel, propNum, propText, smartAttribute } from "./volprops";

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
        el("p", `${intro} "In search" hides a Volume from everyone's search; its Entries stay. What gets indexed is chosen on the Device itself (the Android app's Sync tab, the Agent's command line). Open a Volume's Properties for everything its Agent reports about the partition, filesystem and disk. "Forget…" removes a stale Volume (a removed disk, an old phone id) from the Server; one its Device still syncs comes back.`, "muted"),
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
      const forget = el("button", "Forget…", "pill");
      forget.type = "button";
      forget.title = "Remove this Volume and its Entries from the Server";
      forget.addEventListener("click", () => {
        if (!window.confirm(forgetPrompt(d.name, v))) return;
        forget.disabled = true;
        api
          .forgetVolume(d.id, v.volume_id)
          .then(() => this.show())
          .catch((e: unknown) => {
            forget.disabled = false;
            if (e instanceof api.UnauthorizedError) this.onUnauthorized();
            else window.alert(e instanceof Error ? e.message : "failed");
          });
      });
      row.append(
        el("span", "💽", "icon"),
        el("span", volumeLabel(v), "mono"),
        ...(v.volume_path ? [el("span", v.volume_path, "mono muted")] : []),
        ...(v.filesystem ? [el("span", v.filesystem, "pill")] : []),
        el("span", `${n(v.items)} items (${n(v.folders)} folders) · ${formatSize(v.size, false) || "0 B"}`, "muted"),
        toggle,
        forget,
      );
      if (Object.keys(v.properties).length > 0) row.append(volumeDetails(v));
      vols.append(row);
    }
    if (d.volumes.length === 0) vols.append(el("li", "No Volumes synced yet.", "muted"));
    details.append(vols);
    li.append(details);
    return li;
  }
}

/** The confirm question before forgetting a Volume. */
export function forgetPrompt(device: string, v: api.SourceVolume): string {
  return `Forget "${volumeLabel(v)}" on ${device}?\n\n${n(v.items)} Entries and its Volume Properties are removed from the Server. If the Device still syncs this Volume, it comes back on its next sync.`;
}

/** What a Volume is called in Sources: its display name, the indexed folder(s), else the Mount Point. */
export function volumeLabel(v: api.SourceVolume): string {
  const name = displayName(v);
  if (name !== null) return name;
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

type Props = api.Properties;

/** "USB 3.0 (5 Gbit/s)" or "SATA (ata3)" from `disk.bus`, `disk.usb_speed_mbps` and `disk.port`. */
function busText(p: Props): string | null {
  const bus = propText(p, "disk.bus");
  if (bus === null) return null;
  const mbps = propNum(p, "disk.usb_speed_mbps");
  const name = bus === "usb" && mbps !== null ? usbSpeed(mbps) : bus.toUpperCase();
  const port = propText(p, "disk.port");
  return port === null ? name : `${name} (${port})`;
}

/** One line of facts about a disk, e.g. "“Data” · Samsung SSD 870 · SATA (ata3) · SSD". */
export function diskFacts(p: Props): string[] {
  const label = propText(p, "partition.label");
  const rot = propFlag(p, "disk.rotational");
  const temp = propNum(p, "disk.temperature_c");
  return [
    label === null ? null : `“${label}”`,
    propText(p, "disk.model"),
    busText(p),
    rot === null ? null : rot ? "HDD" : "SSD",
    propFlag(p, "disk.removable") === true ? "removable" : null,
    temp === null ? null : `${String(temp)} °C`,
  ].filter((x): x is string => x !== null && x !== "");
}

const when = (ns: number | null): string => (ns === null ? "never" : formatDate(ns));

/** Reallocated sectors (ATA attribute 5) or NVMe media errors. */
function badSectors(p: Props): number | null {
  const key = Object.keys(p).find((k) => k.startsWith("smart.005_") && k.endsWith(".raw"));
  return (key === undefined ? null : propNum(p, key)) ?? propNum(p, "nvme.media_errors_count");
}

/** The SMART line: "Health: OK · Hours: 41,000 · Cycles: 6,364 · Wear: 7 % · Bad sectors: 0". */
export function smartLine(p: Props): string {
  const passed = propFlag(p, "smart.passed");
  const hours = propNum(p, "smart.power_on_hours") ?? propNum(p, "nvme.power_on_hours");
  const cycles = propNum(p, "smart.power_cycle_count") ?? propNum(p, "nvme.power_cycles_count");
  const wear = propNum(p, "nvme.percentage_used_pct");
  const bad = badSectors(p);
  return [
    passed === null ? null : `Health: ${passed ? "OK" : "FAILING"}`,
    hours === null ? null : `Hours: ${n(hours)}`,
    cycles === null ? null : `Cycles: ${n(cycles)}`,
    wear === null ? null : `Wear: ${String(wear)} %`,
    bad === null ? null : `Bad sectors: ${n(bad)}`,
  ]
    .filter((x): x is string => x !== null)
    .join(" · ");
}

/** Capacity and free space over a Device's disks, each disk counted once even when several
 * Volumes sit on it; null when no Volume reported its capacity. */
export function deviceTotals(d: api.SourceDevice): { total: number; free: number } | null {
  const seen = new Set<string>();
  let total = 0;
  let free = 0;
  for (const v of d.volumes) {
    const t = propNum(v.properties, "partition.total_bytes") ?? 0;
    const f = propNum(v.properties, "partition.free_bytes");
    if (t <= 0 || f === null) continue;
    const key = propText(v.properties, "partition.device") ?? propText(v.properties, "disk.device") ?? `volume:${String(v.volume_id)}`;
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

const SVG = "http://www.w3.org/2000/svg";

/** A used/free ring, like a drive's Properties dialog. */
function ring(total: number, free: number): SVGSVGElement {
  const used = Math.max(0, Math.min(1, (total - free) / total));
  const r = 40;
  const c = 2 * Math.PI * r;
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("class", used >= 0.9 ? "ring full" : "ring");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `${String(Math.round(used * 100))} % used`);
  for (const [cls, dash] of [["track", c], ["used", used * c]] as const) {
    const circle = document.createElementNS(SVG, "circle");
    circle.setAttribute("cx", "50");
    circle.setAttribute("cy", "50");
    circle.setAttribute("r", String(r));
    circle.setAttribute("class", cls);
    circle.setAttribute("stroke-dasharray", `${String(dash)} ${String(c)}`);
    svg.append(circle);
  }
  const text = document.createElementNS(SVG, "text");
  text.setAttribute("x", "50");
  text.setAttribute("y", "50");
  text.textContent = `${String(Math.round(used * 100))} %`;
  svg.append(text);
  return svg;
}

/** Overview rows, each only when its keys exist. */
export function overviewRows(v: api.SourceVolume): [string, string][] {
  const p = v.properties;
  const total = propNum(p, "partition.total_bytes");
  const free = propNum(p, "partition.free_bytes");
  const rot = propFlag(p, "disk.rotational");
  const kind = [rot === null ? null : rot ? "Hard disk (HDD)" : "Solid state (SSD)", busText(p)].filter((x) => x !== null).join(", ");
  const fsVersion = propText(p, "fs.version");
  const passed = propFlag(p, "smart.passed");
  const temp = propNum(p, "disk.temperature_c");
  const rows: [string, string | null][] = [
    ["Used", total === null || free === null ? null : formatSize(total - free, false)],
    ["Free", free === null ? null : formatSize(free, false)],
    ["Capacity", total === null ? null : formatSize(total, false)],
    ["Type", kind === "" ? null : kind],
    ["Filesystem", v.filesystem === null ? null : fsVersion === null ? v.filesystem : `${v.filesystem} (${fsVersion})`],
    ["Status", passed === null ? null : passed ? "Healthy (SMART passed)" : "Failing (SMART)"],
    ["Temperature", temp === null ? null : `${String(temp)} °C`],
    ["Last synced", v.last_synced_ns === null ? null : formatDate(v.last_synced_ns)],
  ];
  return rows.filter((r): r is [string, string] => r[1] !== null && r[1] !== "");
}

/** Keys the overview shows, left out of the sections below it. */
const OVERVIEW_KEYS = new Set(["partition.total_bytes", "partition.free_bytes"]);

/** SMART attributes as one table: id and name, normalized, worst, threshold, raw. */
function smartTable(rows: [string, api.PropertyValue][]): HTMLElement {
  const table = el("table", "", "smart-table");
  const head = el("tr");
  for (const h of ["Attribute", "Value", "Worst", "Threshold", "Raw"]) head.append(el("th", h));
  table.append(head);
  const byId = new Map<number, { name: string; cells: Map<string, string> }>();
  for (const [key, p] of rows) {
    const a = smartAttribute(key);
    if (a === null) continue;
    const entry = byId.get(a.id) ?? { name: a.name, cells: new Map<string, string>() };
    entry.cells.set(a.field, formatProp(key, p));
    byId.set(a.id, entry);
  }
  for (const [id, { name, cells }] of byId) {
    const tr = el("tr", "", cells.has("failed") ? "error" : "");
    tr.append(el("td", `${String(id)} ${name}`));
    for (const f of ["normalized", "worst", "threshold", "raw"]) tr.append(el("td", cells.get(f) ?? ""));
    table.append(tr);
  }
  return table;
}

/** Capacity bar and the disk's facts under a Volume row, then its Properties (collapsed). */
function volumeDetails(v: api.SourceVolume): HTMLElement {
  const p = v.properties;
  const box = el("div", "", "disk");
  const total = propNum(p, "partition.total_bytes");
  const free = propNum(p, "partition.free_bytes");
  if (total !== null && free !== null && total > 0) box.append(...capacityBar(total, free, "", "disk").childNodes);
  const facts = diskFacts(p);
  if (facts.length > 0) box.append(el("span", facts.join(" · "), "muted"));
  const smart = smartLine(p);
  if (smart !== "") box.append(el("span", smart, propFlag(p, "smart.passed") === false ? "smart error" : "smart muted"));

  const props = el("details", "", "props");
  props.append(el("summary", `Properties (${n(Object.keys(p).length)})`));
  const overview = el("div", "", "props-overview");
  if (total !== null && free !== null && total > 0) overview.append(ring(total, free));
  const dl = el("dl");
  for (const [k, val] of overviewRows(v)) dl.append(el("dt", k), el("dd", val));
  overview.append(dl);
  props.append(overview);
  for (const [group, rows] of groupProps(p)) {
    const shown = rows.filter(([k]) => !OVERVIEW_KEYS.has(k));
    if (shown.length === 0) continue;
    const section = el("details", "", "props-group");
    section.append(el("summary", `${groupTitle(group)} (${n(shown.length)})`));
    const plain = group === "smart" ? shown.filter(([k]) => smartAttribute(k) === null) : shown;
    const list = el("dl");
    for (const [key, val] of plain) {
      const dt = el("dt", propLabel(key));
      dt.title = key;
      list.append(dt, el("dd", formatProp(key, val)));
    }
    section.append(list);
    if (group === "smart" && plain.length < shown.length) section.append(smartTable(shown));
    props.append(section);
  }
  box.append(props);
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
