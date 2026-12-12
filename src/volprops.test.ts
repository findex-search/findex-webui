import { describe, expect, it } from "vitest";

import { formatProp, groupOf, groupProps, propLabel, smartAttribute } from "./volprops";

describe("Volume Properties", () => {
  it("groups by prefix, with sections for filesystem kinds", () => {
    expect(groupOf("partition.free_bytes")).toBe("partition");
    expect(groupOf("fs.btrfs.csum_type")).toBe("fs.btrfs");
    expect(groupOf("fs.uuid")).toBe("fs");
    expect(groupOf("x.example.thing")).toBe("x");
    const g = groupProps({
      "smart.passed": { type: "flag", value: true },
      "disk.model": { type: "text", value: "M" },
      "disk.bus": { type: "text", value: "nvme" },
    });
    expect(g.map(([name, rows]) => [name, rows.map(([k]) => k)])).toEqual([
      ["disk", ["disk.bus", "disk.model"]],
      ["smart", ["smart.passed"]],
    ]);
  });

  it("labels known keys and gives unknown ones a generic label", () => {
    expect(propLabel("disk.temperature_c")).toBe("Temperature");
    expect(propLabel("x.example.thing")).toBe("Example thing");
    expect(propLabel("smart.005_reallocated_sector_ct.raw")).toBe("5 Reallocated Sectors Count (raw)");
    expect(propLabel("fs.btrfs.device.1.write_errors_count")).toBe("Device 1: write errors");
    expect(smartAttribute("smart.passed")).toBeNull();
  });

  it("formats units from the key suffix", () => {
    expect(formatProp("smart.temperature_c", { type: "float", value: 40.9 })).toBe(`${(40.9).toLocaleString()} °C`);
    expect(formatProp("nvme.max_power_w", { type: "float", value: 8.5 })).toBe(`${(8.5).toLocaleString()} W`);
    expect(formatProp("nvme.percentage_used_pct", { type: "int", value: 4 })).toBe("4 %");
    expect(formatProp("partition.free_bytes", { type: "int", value: 2048 })).toBe(`2.0 KB (${(2048).toLocaleString()} bytes)`);
    expect(formatProp("disk.trim", { type: "flag", value: true })).toBe("Yes");
    expect(formatProp("fs.serial", { type: "int", value: 0x1234abcd })).toBe("1234-ABCD");
    expect(formatProp("x.example.code", { type: "text", value: "0042" })).toBe("0042");
  });
});
