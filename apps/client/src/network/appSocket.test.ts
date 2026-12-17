import { afterEach, describe, expect, it } from "vitest";
import { appCanJoin, appSocket, parseTableAddress, privateAddress } from "./appSocket";
import { parseTables } from "./nearby";

type Fire = (kind: string, id: number, text?: string | null) => void;
const g = globalThis as Record<string, unknown>;
const fire: Fire = (kind, id, text) => (g.__slothLynxLink as { event: Fire }).event(kind, id, text);

function fakeBridge() {
  const calls: unknown[][] = [];
  let next = 1;
  g.SlothLynxLink = {
    open: (host: string, port: number) => (calls.push(["open", host, port]), next++),
    send: (id: number, text: string) => calls.push(["send", id, text]),
    close: (id: number) => calls.push(["close", id]),
  };
  return calls;
}

afterEach(() => {
  delete g.SlothLynxLink;
  delete g.__slothLynxLink;
});

describe("privateAddress", () => {
  it("accepts home and office networks only", () => {
    for (const ok of ["192.168.1.20", "10.0.0.7", "172.16.4.4", "172.31.255.1", "127.0.0.1"]) expect(privateAddress(ok)).toBe(true);
    for (const bad of ["8.8.8.8", "172.32.0.1", "192.169.1.1", "192.168.1", "192.168.1.256", "example.com", "", "1.2.3.4.5"]) expect(privateAddress(bad)).toBe(false);
  });
});

describe("parseTableAddress", () => {
  it("reads what's under the host's code", () => {
    expect(parseTableAddress("192.168.1.20:8765/?table=abcd")).toEqual({ url: "ws://192.168.1.20:8765/room", code: "ABCD" });
    expect(parseTableAddress(" http://10.0.0.9:8766/?table=WXYZ ")).toEqual({ url: "ws://10.0.0.9:8766/room", code: "WXYZ" });
    expect(parseTableAddress("192.168.1.20/?table=ABCD")).toEqual({ url: "ws://192.168.1.20:8765/room", code: "ABCD" });
  });
  it("refuses anything else", () => {
    for (const bad of ["", "192.168.1.20:8765", "8.8.8.8:8765/?table=ABCD", "evil.example/?table=ABCD", "192.168.1.20/?table=AB1"]) expect(parseTableAddress(bad)).toBeNull();
  });
});

describe("appSocket", () => {
  it("is only there inside the app", () => {
    expect(appCanJoin()).toBe(false);
    expect(() => appSocket("ws://192.168.1.20:8765/room")).toThrow();
    fakeBridge();
    expect(appCanJoin()).toBe(true);
  });

  it("opens through the bridge and carries frames both ways", () => {
    const calls = fakeBridge();
    const socket = appSocket("ws://192.168.1.20:8765/room");
    const seen: string[] = [];
    socket.onopen = () => seen.push("open");
    socket.onmessage = (e) => seen.push(`msg ${String(e.data)}`);
    socket.onclose = () => seen.push("close");
    socket.onerror = () => seen.push("error");
    expect(calls[0]).toEqual(["open", "192.168.1.20", 8765]);
    socket.send("early"); // not open yet: dropped
    fire("open", 1);
    expect(socket.readyState).toBe(1);
    socket.send("hi");
    fire("message", 1, '{"e":"pong"}');
    fire("message", 2, "someone else's");
    socket.close();
    fire("close", 1);
    expect(seen).toEqual(["open", 'msg {"e":"pong"}', "close"]);
    expect(calls).toContainEqual(["send", 1, "hi"]);
    expect(calls).not.toContainEqual(["send", 1, "early"]);
    expect(calls).toContainEqual(["close", 1]);
  });

  it("reports a connection that never opened as an error, then closed", () => {
    fakeBridge();
    const socket = appSocket("ws://10.0.0.2:8765/room");
    const seen: string[] = [];
    socket.onerror = () => seen.push("error");
    socket.onclose = () => seen.push("close");
    fire("close", 1);
    expect(seen).toEqual(["error", "close"]);
  });

  it("refuses public addresses and other schemes", () => {
    fakeBridge();
    expect(() => appSocket("ws://8.8.8.8:8765/room")).toThrow();
    expect(() => appSocket("wss://192.168.1.2/room")).toThrow();
  });
});

describe("parseTables", () => {
  it("keeps well-formed tables and drops the rest", () => {
    const text = JSON.stringify([
      { code: "ABCD", host: "Ana", address: "192.168.1.20", port: 8765 },
      { code: "abcd", host: "x", address: "192.168.1.21", port: 8765 },
      { code: "WXYZ", address: "8.8.8.8", port: 8765 },
      { code: "QRST", address: "10.0.0.3", port: 70000 },
      { code: "KLMN", game: "chess", address: "10.0.0.3", port: 8765 },
      null,
    ]);
    expect(parseTables(text)).toEqual([
      { code: "ABCD", game: "mahjong", host: "Ana", address: "192.168.1.20", port: 8765 },
      { code: "KLMN", game: "chess", host: "", address: "10.0.0.3", port: 8765 },
    ]);
    expect(parseTables("not json")).toEqual([]);
    expect(parseTables(42)).toEqual([]);
  });
});
