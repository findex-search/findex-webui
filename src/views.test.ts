import { describe, expect, it } from "vitest";

import { thumbnailUrl, type SearchHit, type SourceVolume } from "./api";
import { bitrate, deviceTotals, diskFacts, diskFields, smartLine, stateText, usbSpeed, volumeLabel } from "./sources";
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
    hidden: false, volume_path: null, index_roots, disk: null, last_synced_ns: null,
  });

  it("names a Volume by its indexed folder, else its Mount Point", () => {
    expect(volumeLabel(vol("/storage", ["/storage/0F57-08D8"]))).toBe("/storage/0F57-08D8");
    expect(volumeLabel(vol("C:\\", []))).toBe("C:\\");
    expect(volumeLabel(vol("C:\\", ["\\\\?\\C:\\"]))).toBe("C:\\");
  });
});

describe("disk facts", () => {
  it("describes bus, speed and kind", () => {
    expect(usbSpeed(5000)).toBe("USB 3.0 (5 Gbit/s)");
    expect(usbSpeed(480)).toBe("USB 2.0 (480 Mbit/s)");
    expect(
      diskFacts({
        label: "Data", total_bytes: 1, free_bytes: 0, model: "WD Red", serial: null, bus: "sata",
        usb_speed_mbps: null, port: "ata3", removable: false, rotational: true, health: null,
        temperature_c: null, device: "/dev/sda1", firmware: null, power_on_hours: null,
        power_cycles: null, wear_percent: null, bad_sectors: null,
      }),
    ).toEqual(["“Data”", "WD Red", "SATA (ata3)", "HDD"]);
  });
});

describe("SMART", () => {
  const disk = {
    label: null, total_bytes: null, free_bytes: null, model: "M", serial: "S123", bus: null,
    usb_speed_mbps: null, port: null, removable: false, rotational: false, health: "ok",
    temperature_c: 36, device: null, firmware: "1.0", power_on_hours: 41000, power_cycles: 6364,
    wear_percent: 7, bad_sectors: 0,
  };
  it("shows a SMART line without the serial", () => {
    expect(smartLine(disk)).toBe(
      `Health: OK · Hours: ${(41000).toLocaleString()} · Cycles: ${(6364).toLocaleString()} · Wear: 7 % · Bad sectors: 0 · Temp: 36 °C`,
    );
    expect(diskFacts(disk).join(" ")).not.toContain("S123");
  });
  it("lists the serial in the labelled details", () => {
    expect(diskFields(disk, null)).toContainEqual(["Serial number", "S123"]);
  });
});

describe("device totals", () => {
  const base = {
    label: null, model: null, serial: null, bus: null, usb_speed_mbps: null, port: null,
    removable: false, rotational: null, health: null, temperature_c: null, firmware: null,
    power_on_hours: null, power_cycles: null, wear_percent: null, bad_sectors: null,
  };
  const vol = (id: number, device: string | null, total: number | null, free: number | null) => ({
    volume_id: id, mount_point: "/", filesystem: null, last_seq: 0, items: 0, folders: 0, size: 0,
    hidden: false, volume_path: null, index_roots: [], last_synced_ns: null,
    disk: { ...base, device, total_bytes: total, free_bytes: free },
  });
  const dev = (volumes: ReturnType<typeof vol>[]) => ({
    id: 1, name: "nas", owner: "alex", availability: "online" as const, state: "online" as const,
    rate_bps: null, revoked: false, created_ns: 0, last_seen_ns: null, last_synced_ns: null, volumes,
  });
  it("sums each disk once", () => {
    expect(deviceTotals(dev([vol(1, "/dev/sda", 100, 40), vol(2, "/dev/sda", 100, 40), vol(3, "/dev/sdb", 50, 10), vol(4, null, null, null)]))).toEqual({ total: 150, free: 50 });
  });
  it("is null without disk details", () => {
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
