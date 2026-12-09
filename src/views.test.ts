import { describe, expect, it } from "vitest";

import { thumbnailUrl, type SearchHit } from "./api";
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
