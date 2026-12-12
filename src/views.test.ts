import { describe, expect, it } from "vitest";

import { thumbnailUrl, type Properties, type SearchHit, type SourceVolume } from "./api";
import { bitrate, deviceTotals, diskFacts, forgetPrompt, overviewRows, smartLine, stateText, usbSpeed, volumeLabel } from "./sources";
import { hasThumbnail } from "./views";

const hit = (name: string, extra: Partial<SearchHit> = {}): SearchHit => ({
  device: "nas",
  parent_path: "/photos",
  name,
  folder: false,
  size: 1,
  date_modified_ns: null,
  availability: "online",
  id: [1, 2, 3],
  volume_parent_path: null,
  ...extra,
});

describe("thumbnails", () => {
  it("are asked for only for images on connected Devices", () => {
    expect(hasThumbnail(hit("a.JPG"))).toBe(true);
    expect(hasThumbnail(hit("a.png", { availability: "offline" }))).toBe(false);
    expect(hasThumbnail(hit("a.txt"))).toBe(false);
    expect(hasThumbnail(hit("pics.jpg", { folder: true }))).toBe(false);
  });

  it("have URLs by Entry id and size", () => {
    expect(thumbnailUrl(hit("a.jpg"), 256)).toBe("/api/v1/entries/1/2/3/thumbnail?size=256");
  });
});

describe("Sources labels", () => {
  const vol = (mount_point: string, index_roots: string[]): SourceVolume => ({
    volume_id: 1, mount_point, filesystem: null, last_seq: 0, items: 0, folders: 0, size: 0,
    hidden: false, volume_path: null, index_roots, properties: {}, last_synced_ns: null,
  });

  it("names a Volume by its indexed folder, else its Mount Point", () => {
    expect(volumeLabel(vol("/storage", ["/storage/0F57-08D8"]))).toBe("/storage/0F57-08D8");
    expect(volumeLabel(vol("C:\\", []))).toBe("C:\\");
    expect(volumeLabel(vol("C:\\", ["\\\\?\\C:\\"]))).toBe("C:\\");
    const named = { ...vol("G:\\", ["G:\\"]), properties: { "volume.display_name": { type: "text" as const, value: "Data (G:)" } } };
    expect(volumeLabel(named)).toBe("Data (G:)");
  });

  it("asks before forgetting a Volume, naming it and its Device", () => {
    const q = forgetPrompt("phone", { ...vol("/storage", ["/storage/0F57-08D8"]), items: 1200 });
    expect(q).toContain('Forget "/storage/0F57-08D8" on phone?');
    expect(q).toContain(`${(1200).toLocaleString()} Entries`);
    expect(q).toContain("comes back");
  });
});

const int = (value: number) => ({ type: "int" as const, value });
const text = (value: string) => ({ type: "text" as const, value });
const flag = (value: boolean) => ({ type: "flag" as const, value });

describe("disk facts", () => {
  it("describes bus, speed and kind", () => {
    expect(usbSpeed(5000)).toBe("USB 3.0 (5 Gbit/s)");
    expect(usbSpeed(480)).toBe("USB 2.0 (480 Mbit/s)");
    const p: Properties = {
      "partition.label": text("Data"), "disk.model": text("WD Red"), "disk.bus": text("sata"),
      "disk.port": text("ata3"), "disk.rotational": flag(true), "disk.removable": flag(false),
    };
    expect(diskFacts(p)).toEqual(["“Data”", "WD Red", "SATA (ata3)", "HDD"]);
  });
});

describe("SMART", () => {
  const p: Properties = {
    "disk.serial": text("S123"), "smart.passed": flag(true), "smart.power_on_hours": int(41000),
    "smart.power_cycle_count": int(6364), "nvme.percentage_used_pct": int(7),
    "smart.005_reallocated_sector_ct.raw": int(0), "disk.temperature_c": { type: "float", value: 36.5 },
  };
  it("shows a SMART line without the serial", () => {
    expect(smartLine(p)).toBe(
      `Health: OK · Hours: ${(41000).toLocaleString()} · Cycles: ${(6364).toLocaleString()} · Wear: 7 % · Bad sectors: 0`,
    );
    expect(diskFacts(p).join(" ")).not.toContain("S123");
    expect(diskFacts(p)).toContain("36.5 °C");
  });
  it("shows only the overview parts whose keys exist", () => {
    const v: SourceVolume = {
      volume_id: 1, mount_point: "/", filesystem: "ext4", last_seq: 0, items: 0, folders: 0, size: 0,
      hidden: false, volume_path: null, index_roots: [], last_synced_ns: null, properties: p,
    };
    expect(overviewRows(v).map(([k]) => k)).toEqual(["Filesystem", "Status", "Temperature"]);
    expect(overviewRows({ ...v, filesystem: null, properties: {} })).toEqual([]);
  });
});

describe("device totals", () => {
  const vol = (id: number, device: string | null, total: number | null, free: number | null): SourceVolume => {
    const properties: Properties = {};
    if (device !== null) properties["partition.device"] = text(device);
    if (total !== null) properties["partition.total_bytes"] = int(total);
    if (free !== null) properties["partition.free_bytes"] = int(free);
    return {
      volume_id: id, mount_point: "/", filesystem: null, last_seq: 0, items: 0, folders: 0, size: 0,
      hidden: false, volume_path: null, index_roots: [], last_synced_ns: null, properties,
    };
  };
  const dev = (volumes: SourceVolume[]) => ({
    id: 1, name: "nas", owner: "alex", availability: "online" as const, state: "online" as const,
    rate_bps: null, revoked: false, created_ns: 0, last_seen_ns: null, last_synced_ns: null, volumes,
  });
  it("sums each disk once", () => {
    expect(deviceTotals(dev([vol(1, "/dev/sda", 100, 40), vol(2, "/dev/sda", 100, 40), vol(3, "/dev/sdb", 50, 10), vol(4, null, null, null)]))).toEqual({ total: 150, free: 50 });
  });
  it("is null without capacity", () => {
    expect(deviceTotals(dev([vol(1, null, null, null)]))).toBeNull();
  });
});

describe("device state", () => {
  it("names states and rates", () => {
    expect(stateText("sending", 53_000_000)).toBe("Sending files (53 Mbit/s)");
    expect(stateText("syncing", null)).toBe("Syncing");
    expect(stateText("offline", null)).toBe("Offline");
    expect(stateText("standby", null)).toBe("Standby");
    expect(bitrate(800_000)).toBe("800 kbit/s");
  });
});
