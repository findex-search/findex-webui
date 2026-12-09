import { describe, expect, it } from "vitest";

import { thumbnailUrl, type SearchHit, type SourceVolume } from "./api";
import { volumeLabel } from "./sources";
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
    hidden: false, volume_path: null, index_roots,
  });

  it("names a Volume by its indexed folder, else its Mount Point", () => {
    expect(volumeLabel(vol("/storage", ["/storage/0F57-08D8"]))).toBe("/storage/0F57-08D8");
    expect(volumeLabel(vol("C:\\", []))).toBe("C:\\");
    expect(volumeLabel(vol("C:\\", ["\\\\?\\C:\\"]))).toBe("C:\\");
  });
});
