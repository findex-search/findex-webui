import { describe, expect, it } from "vitest";

import { fileType, toggle } from "./columns";
import { extension } from "./format";

describe("columns", () => {
  it("toggles in canonical order and keeps Name", () => {
    expect(toggle(["name", "size"], "path")).toEqual(["name", "path", "size"]);
    expect(toggle(["name", "path", "size"], "path")).toEqual(["name", "size"]);
    expect(toggle(["name"], "name")).toEqual(["name"]);
  });
  it("derives extension and type", () => {
    expect(extension("Report.PDF")).toBe("pdf");
    expect(extension(".bashrc")).toBe("");
    expect(fileType("a.tar.gz")).toBe("GZ file");
    expect(fileType("Makefile")).toBe("File");
  });
});
