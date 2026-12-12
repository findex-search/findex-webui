import { describe, expect, it } from "vitest";

import type { SourceDevice, SourceVolume } from "./api";
import { locationQuery, locationTree, plainRoot } from "./locations";

describe("locations", () => {
  it("strips the Windows prefix and trailing separators", () => {
    expect(plainRoot("\\\\?\\C:\\")).toBe("C:\\");
    expect(plainRoot("\\\\?\\D:\\Games\\")).toBe("D:\\Games");
    expect(plainRoot("/mnt/disk1/")).toBe("/mnt/disk1");
    expect(plainRoot("/")).toBe("/");
  });
  it("builds device and location terms, quoting spaces", () => {
    expect(locationQuery("nas")).toBe("device:nas");
    expect(locationQuery("my pc", "\\\\?\\C:\\")).toBe('device:"my pc" location:C:\\');
    expect(locationQuery("nas", "/mnt/My Disk")).toBe('device:nas location:"/mnt/My Disk"');
  });

  it("labels whole-Volume roots with their display name", () => {
    const vol = (index_roots: string[], name?: string): SourceVolume => ({
      volume_id: 1, mount_point: "G:\\", filesystem: "NTFS", last_seq: 0, items: 0, folders: 0, size: 0,
      hidden: false, volume_path: null, index_roots, last_synced_ns: null,
      properties: name === undefined ? {} : { "volume.display_name": { type: "text", value: name } },
    });
    const device: SourceDevice = {
      id: 1, name: "pc", owner: "alex", availability: "online", state: "online", rate_bps: null,
      revoked: false, created_ns: 0, last_seen_ns: null, last_synced_ns: null, volumes: [],
    };
    const tree = locationTree([{ ...device, volumes: [vol(["\\\\?\\G:\\"], "Data (G:)"), vol(["H:\\a", "H:\\b"], "Media (H:)"), vol(["I:\\"])] }]);
    expect(tree[0]?.roots).toEqual([
      { path: "G:\\", name: "Data (G:)" },
      { path: "H:\\a", name: null },
      { path: "H:\\b", name: null },
      { path: "I:\\", name: null },
    ]);
  });
});
