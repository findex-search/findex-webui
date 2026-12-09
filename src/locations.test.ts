import { describe, expect, it } from "vitest";

import { locationQuery, plainRoot } from "./locations";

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
});
