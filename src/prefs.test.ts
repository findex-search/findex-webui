import { describe, expect, it } from "vitest";
import { parseBookmarks, parseFilters } from "./prefs";

describe("prefs", () => {
  it("keeps only well-formed Bookmarks", () => {
    expect(parseBookmarks([{ name: "Photos", query: "pic:", location: "device:nas" }, { query: "x" }, 3, null])).toEqual([
      { name: "Photos", query: "pic:", filter: "", location: "device:nas" },
    ]);
    expect(parseBookmarks({})).toEqual([]);
  });
  it("needs a name and a search for Filters", () => {
    expect(parseFilters([{ name: "Design", search: "ext:psd;ai" }, { name: "Empty", search: "" }])).toEqual([
      { name: "Design", search: "ext:psd;ai" },
    ]);
  });
});
