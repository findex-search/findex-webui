import { describe, expect, it } from "vitest";

import { thumbnailUrl, type SearchHit, type SourceVolume } from "./api";
import { diskFacts, usbSpeed, volumeLabel } from "./sources";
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
    hidden: false, volume_path: null, index_roots, disk: null,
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
        temperature_c: null, device: "/dev/sda1",
      }),
    ).toEqual(["“Data”", "WD Red", "SATA (ata3)", "HDD", "/dev/sda1"]);
  });
});
