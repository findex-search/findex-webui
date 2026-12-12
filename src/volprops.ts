// Volume Properties: friendly labels and units for the known keys, raw display for the rest,
// grouping by key prefix. Key naming follows docs/volume-properties.md in the planning repo:
// lowercase dotted groups, unit suffixes (_bytes, _c, _hours, _pct, _at, _count …). Unknown keys
// are always shown, never dropped.

import type { Properties, PropertyValue } from "./api";
import { formatDate, formatSize } from "./format";

/** Labels for known keys (the group heading already says "Partition", "Disk" …). */
const LABELS: Record<string, string> = {
  "partition.label": "Label",
  "partition.letter": "Drive letter",
  "partition.total_bytes": "Capacity",
  "partition.free_bytes": "Free",
  "partition.device": "Device",
  "partition.number": "Number",
  "partition.offset_bytes": "Offset",
  "partition.size_bytes": "Partition size",
  "partition.style": "Partition table",
  "partition.type_guid": "Type GUID",
  "partition.guid": "Partition GUID",
  "partition.name": "Name",
  "partition.mbr_type": "MBR type",
  "partition.bootable": "Bootable",
  "partition.service": "Service partition",
  "partition.gpt_attributes": "GPT attributes",
  "partition.extents_count": "Extents",
  "disk.vendor": "Vendor",
  "disk.model": "Model",
  "disk.family": "Family",
  "disk.serial": "Serial number",
  "disk.wwn": "WWN",
  "disk.firmware": "Firmware",
  "disk.bus": "Connection",
  "disk.port": "Port",
  "disk.device": "Device",
  "disk.number": "Disk number",
  "disk.removable": "Removable",
  "disk.rotational": "Rotational (HDD)",
  "disk.rotation_rpm": "Rotation rate",
  "disk.size_bytes": "Disk size",
  "disk.logical_sector_bytes": "Logical sector",
  "disk.physical_sector_bytes": "Physical sector",
  "disk.trim": "TRIM",
  "disk.temperature_c": "Temperature",
  "disk.usb_speed_mbps": "USB speed",
  "disk.form_factor": "Form factor",
  "smart.passed": "SMART passed",
  "smart.power_on_hours": "Power-on time",
  "smart.power_cycle_count": "Power cycles",
  "smart.error_log_count": "Error log entries",
  "nvme.critical_warning": "Critical warning",
  "nvme.temperature_c": "Temperature",
  "nvme.available_spare_pct": "Available spare",
  "nvme.available_spare_threshold_pct": "Spare threshold",
  "nvme.percentage_used_pct": "Endurance used",
  "nvme.data_read_bytes": "Data read",
  "nvme.data_written_bytes": "Data written",
  "nvme.host_read_commands_count": "Read commands",
  "nvme.host_write_commands_count": "Write commands",
  "nvme.controller_busy_minutes": "Controller busy",
  "nvme.power_cycles_count": "Power cycles",
  "nvme.power_on_hours": "Power-on time",
  "nvme.unsafe_shutdowns_count": "Unsafe shutdowns",
  "nvme.media_errors_count": "Media errors",
  "nvme.error_log_entries_count": "Error log entries",
  "nvme.warning_temperature_minutes": "Time above warning temperature",
  "nvme.critical_temperature_minutes": "Time above critical temperature",
  "fs.uuid": "UUID",
  "fs.version": "Version",
  "fs.serial": "Serial number",
  "fs.flags": "Flags",
  "fs.block_bytes": "Block size",
  "fs.cluster_bytes": "Cluster size",
  "fs.inodes_count": "Inodes",
  "fs.inodes_free_count": "Free inodes",
  "fs.max_name_length": "Longest name",
  "fs.read_only": "Read-only",
  "fs.case_sensitive": "Case-sensitive",
  "fs.compression": "Compression support",
  "fs.encryption": "Encryption support",
  "fs.mount_options": "Mount options",
  "fs.options": "Filesystem options",
  "fs.btrfs.subvolume": "Subvolume",
  "fs.btrfs.subvolume_id": "Subvolume id",
  "fs.btrfs.compression": "Compression",
  "fs.btrfs.csum_type": "Checksum",
  "fs.btrfs.node_bytes": "Node size",
  "fs.btrfs.sector_bytes": "Sector size",
  "fs.btrfs.generation": "Generation",
  "fs.btrfs.devices_count": "Devices",
  "fs.btrfs.data_profile": "Data profile",
  "fs.btrfs.metadata_profile": "Metadata profile",
  "fs.btrfs.system_profile": "System profile",
  "fs.ntfs.version_major": "NTFS major version",
  "fs.ntfs.version_minor": "NTFS minor version",
  "fs.ntfs.mft_bytes": "MFT size",
  "fs.ntfs.file_record_bytes": "File record size",
  "fs.ntfs.sector_bytes": "Sector size",
  "fs.ext4.lifetime_written_bytes": "Written (lifetime)",
  "fs.ext4.errors_count": "Errors",
  "fs.ext4.first_error_at": "First error",
  "fs.ext4.last_error_at": "Last error",
};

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
  return { id: Number(m[1]), name: (m[2] ?? "").replaceAll("_", " "), field: m[3] ?? "" };
}

/** Friendly label of a known key; the key itself (minus its group) for any other. */
export function propLabel(key: string): string {
  const known = LABELS[key];
  if (known !== undefined) return known;
  const attr = smartAttribute(key);
  if (attr !== null) return `${String(attr.id)} ${attr.name} (${attr.field})`;
  const dev = /^fs\.btrfs\.device\.(\d+)\.([a-z_]+)_count$/.exec(key);
  if (dev !== null) return `Device ${dev[1] ?? ""}: ${(dev[2] ?? "").replaceAll("_", " ")}`;
  return key;
}

const num = (v: number): string => v.toLocaleString();

/** The value with its unit, from the key's suffix and the value's type. */
export function formatProp(key: string, p: PropertyValue): string {
  if (p.type === "flag") return p.value ? "yes" : "no";
  if (p.type === "text") return p.value;
  if (p.type === "time") return formatDate(p.value);
  const v = p.value;
  if (key.endsWith("_bytes")) return `${formatSize(v, false)} (${num(v)} bytes)`;
  if (key.endsWith("_c")) return `${num(v)} °C`;
  if (key.endsWith("_hours")) return `${num(v)} h`;
  if (key.endsWith("_minutes")) return `${num(v)} min`;
  if (key.endsWith("_pct")) return `${num(v)} %`;
  if (key.endsWith("_mbps")) return `${num(v)} Mbit/s`;
  if (key.endsWith("_rpm")) return `${num(v)} rpm`;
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
