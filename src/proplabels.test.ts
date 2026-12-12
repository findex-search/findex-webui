import { describe, expect, it } from "vitest";

import keys from "./fixtures/property-keys.json";
import { hasExplicitLabel, humanLabel, humanText, smartName } from "./proplabels";
import { propLabel, smartAttribute } from "./volprops";

describe("Volume Property labels", () => {
  it("labels by table, pattern and generic rule", () => {
    expect(humanLabel("partition.bitlocker.conversion")).toBe("Conversion status");
    expect(humanLabel("nvme.temperature_sensor_2_c")).toBe("Temperature sensor 2");
    expect(humanLabel("x.example.health_note")).toBe("Example health note");
    expect(humanLabel("zfs.pool.read_errors_count")).toBe("Pool read errors");
    expect(humanLabel("disk.new_thing_id")).toBe("New thing ID");
    expect(humanLabel("fs.btrfs.device.3.size_bytes")).toBe("Device 3: size");
    expect(smartName("reallocated_sector_ct")).toBe("Reallocated Sectors Count");
    expect(smartName("some_new_attr")).toBe("Some New Attr");
  });

  it("sentence-cases enum-like values", () => {
    expect(humanText("partition.bitlocker.conversion", "fully_decrypted")).toBe("Fully decrypted");
    expect(humanText("partition.bitlocker.method", "xts_aes_128")).toBe("XTS AES 128");
    expect(humanText("partition.bitlocker.volume_type", "os")).toBe("OS");
    expect(humanText("disk.bus", "nvme")).toBe("NVMe");
    expect(humanText("partition.name", "basic_data")).toBe("basic_data");
    expect(humanText("fs.btrfs.data_profile", "raid1")).toBe("raid1");
  });

  it("gives every known key a label (live Catalog and docs)", () => {
    expect(keys.length).toBeGreaterThan(380);
    const missing: string[] = [];
    for (const key of keys) {
      const l = propLabel(key);
      expect(l, key).not.toBe(key);
      expect(l, key).not.toContain("_");
      const patterned = key.startsWith("fs.btrfs.device.") || key.startsWith("nvme.temperature_sensor_");
      if (smartAttribute(key) === null && !patterned && !hasExplicitLabel(key)) missing.push(key);
    }
    expect(missing).toEqual([]);
  });
});
