import { describe, expect, it } from "vitest";
import { pickAddress } from "./lanHost";

describe("pickAddress", () => {
  it("keeps the app's order: the Wi-Fi first, even on a 10.x network", () => {
    expect(pickAddress(["10.0.0.23", "192.168.49.1", "192.168.1.5"])).toBe("10.0.0.23");
  });
  it("puts Wi-Fi Direct and public addresses last", () => {
    expect(pickAddress(["192.168.49.1", "100.80.1.2", "192.168.0.14"])).toBe("192.168.0.14");
    expect(pickAddress(["100.80.1.2", "127.0.0.1"])).toBe("100.80.1.2");
    expect(pickAddress([])).toBeNull();
  });
});
