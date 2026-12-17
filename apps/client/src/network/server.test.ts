import { describe, expect, it } from "vitest";
import { onlineServer, roomSocketUrl } from "./server";

describe("onlineServer", () => {
  const page = { protocol: "https:", origin: "https://slothlynx.example.dev" };
  it("prefers the server set in Settings", () => {
    expect(onlineServer("https://mine.example", "https://built.example", page)).toBe("https://mine.example");
  });
  it("falls back to the build's server", () => {
    expect(onlineServer("", "https://built.example/", page)).toBe("https://built.example");
    expect(onlineServer("", "", page)).toBe("");
    expect(onlineServer("", "not a url at all !", page)).toBe("");
  });
  it('"self" is the site the page came from, but only over https', () => {
    expect(onlineServer("", "self", page)).toBe("https://slothlynx.example.dev");
    expect(onlineServer("", "self", { protocol: "http:", origin: "http://192.168.1.20:8765" })).toBe("");
    expect(onlineServer("", "self", null)).toBe("");
  });
});

describe("roomSocketUrl", () => {
  it("turns an origin into its room socket", () => {
    expect(roomSocketUrl("https://a.example")).toBe("wss://a.example/room");
    expect(roomSocketUrl("http://127.0.0.1:3101")).toBe("ws://127.0.0.1:3101/room");
  });
});
