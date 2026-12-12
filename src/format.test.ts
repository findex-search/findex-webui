import { describe, expect, it } from "vitest";

import { contentUrl, searchParams, type SearchHit } from "./api";
import { formatDate, formatSize, fullPath, nextSort, statusText, volumePath } from "./format";

const hit = (parent_path: string, name: string): SearchHit => ({
  device: "pc",
  parent_path,
  name,
  folder: false,
  size: 1,
  date_modified_ns: null,
  availability: "online",
  id: [1, 1, 1],
  volume_parent_path: null,
});

describe("formatSize", () => {
  it("scales by 1024 and hides folders and unknown sizes", () => {
    expect(formatSize(512, false)).toBe("512 B");
    expect(formatSize(1536, false)).toBe("1.5 KB");
    expect(formatSize(5 * 1024 ** 3, false)).toBe("5.0 GB");
    expect(formatSize(300 * 1024 ** 2, false)).toBe("300 MB");
    expect(formatSize(10, true)).toBe("");
    expect(formatSize(null, false)).toBe("");
  });
});

describe("formatDate", () => {
  it("converts nanoseconds and hides unknown dates", () => {
    const utc = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", dateStyle: "short", timeStyle: "short" });
    expect(formatDate(1_765_000_000_000_000_000, utc)).toBe("06/12/2025, 05:46");
    expect(formatDate(null, utc)).toBe("");
  });
});

describe("fullPath", () => {
  it("uses the Device's separator", () => {
    expect(fullPath(hit("C:\\Users\\alex", "a.txt"))).toBe("C:\\Users\\alex\\a.txt");
    expect(fullPath(hit("/home/alex", "b"))).toBe("/home/alex/b");
    expect(fullPath(hit("", "root.txt"))).toBe("root.txt");
  });
  it("adds no separator when the parent ends with one", () => {
    expect(fullPath(hit("/", "usr"))).toBe("/usr");
    expect(fullPath(hit("C:\\", "a.txt"))).toBe("C:\\a.txt");
  });
});

describe("nextSort", () => {
  it("flips the same column and starts size/date descending", () => {
    expect(nextSort({ sort: "name", descending: false }, "name")).toEqual({ sort: "name", descending: true });
    expect(nextSort({ sort: "name", descending: false }, "size")).toEqual({ sort: "size", descending: true });
    expect(nextSort({ sort: "size", descending: true }, "name")).toEqual({ sort: "name", descending: false });
  });
});

describe("searchParams", () => {
  it("encodes the request for the API", () => {
    const p = searchParams({ query: "a & b", sort: "size", descending: true, offset: 100, count: 50 });
    expect(p.toString()).toBe("q=a+%26+b&sort=size&desc=1&offset=100&count=50");
  });
});

describe("statusText", () => {
  const all = { items: 3_000, folders: 500, size: 1024 ** 4 };
  it("shows matches against the whole index for a query", () => {
    expect(statusText("jpg", { items: 12, folders: 1, size: 1536 }, all)).toEqual({
      count: `12 items (1 folder, 11 files) of ${(3000).toLocaleString()}`,
      size: "Size: 1.5 KB of 1.0 TB",
    });
  });
  it("shows only the totals without a query", () => {
    expect(statusText("", { items: 1, folders: 0, size: 0 }, all)).toEqual({
      count: "1 item (0 folders, 1 file)",
      size: "Size: 0 B",
    });
  });
});

describe("volume GUID paths and content URLs", () => {
  const base = {
    device: "pc",
    parent_path: "C:\\Users",
    name: "a.txt",
    folder: false,
    size: 1,
    date_modified_ns: null,
    availability: "online" as const,
    id: [3, 1, 42] as [number, number, number],
    volume_parent_path: "\\\\?\\Volume{0b0e9a0c-1111-2222-3333-444455556666}\\Users",
  };

  it("joins the name to the volume form of the parent path", () => {
    expect(volumePath(base)).toBe("\\\\?\\Volume{0b0e9a0c-1111-2222-3333-444455556666}\\Users\\a.txt");
    expect(volumePath({ ...base, volume_parent_path: "\\\\?\\Volume{x}\\" })).toBe("\\\\?\\Volume{x}\\a.txt");
    expect(volumePath({ ...base, volume_parent_path: null })).toBeNull();
  });

  it("builds content URLs from the Entry id", () => {
    expect(contentUrl(base)).toBe("/api/v1/entries/3/1/42/content");
    expect(contentUrl(base, true)).toBe("/api/v1/entries/3/1/42/content?download=1");
  });
});
