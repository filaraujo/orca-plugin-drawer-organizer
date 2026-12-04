import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { crc32, zip } from "../src/web/zip.js";

/** Reads a zip back through its central directory: [name, bytes] per file. */
function unzip(bytes: Uint8Array): [string, Uint8Array][] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  expect(v.getUint32(end, true)).toBe(0x06054b50);
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  const out: [string, Uint8Array][] = [];
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(at, true)).toBe(0x02014b50);
    const size = v.getUint32(at + 24, true);
    const nameLen = v.getUint16(at + 28, true);
    const local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    expect(v.getUint32(local, true)).toBe(0x04034b50);
    const start = local + 30 + v.getUint16(local + 26, true);
    const data = bytes.slice(start, start + size);
    expect(crc32(data)).toBe(v.getUint32(at + 16, true));
    out.push([name, data]);
    at += 46 + nameLen;
  }
  return out;
}

const enc = (s: string) => new TextEncoder().encode(s);

describe("zip", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(enc("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("stores each file under its name, bytes unchanged", () => {
    const files = [
      { name: "kitchen_r1c1.stl", data: new Uint8Array([0, 1, 2, 255]) },
      { name: "Küche.json", data: enc('{"name":"Küche"}') },
      { name: "empty.svg", data: new Uint8Array() },
    ];
    expect(unzip(zip(files))).toEqual(files.map((f) => [f.name, f.data]));
  });

  // The real check: another zip reader accepts it (Python's zipfile, when there is a Python).
  it("opens in Python's zipfile", () => {
    const python = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
    const dir = mkdtempSync(join(tmpdir(), "zip-test-"));
    const file = join(dir, "t.zip");
    writeFileSync(file, zip([{ name: "a.stl", data: enc("solid a") }, { name: "b.json", data: enc("{}") }], new Date(2026, 11, 3, 10, 30, 14)));
    let out: string;
    try {
      out = execFileSync(python, ["-I", "-c", "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print([(i.filename, z.read(i).decode(), i.date_time) for i in z.infolist()])", file], { encoding: "utf8" });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return; // no Python here
      throw e;
    }
    expect(out.trim()).toBe("[('a.stl', 'solid a', (2026, 12, 3, 10, 30, 14)), ('b.json', '{}', (2026, 12, 3, 10, 30, 14))]");
  });
});
