import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { describe, expect, it } from "vitest";
import { createStoredZipStream } from "@/lib/zip";
import { sanitizeZipEntryName } from "@/lib/zip-entry-name";

describe("zip", () => {
  it("rejects archive consumption if an open source stream fails", async () => {
    const zip = createStoredZipStream([{
      name: "incomplete.txt",
      body: async () => Readable.from((async function* () {
        yield Buffer.from("partial");
        throw new Error("source disconnected");
      })()),
    }]);
    await expect(buffer(zip)).rejects.toThrow("source disconnected");
  });

  it("keeps entry paths relative on Unix and Windows", () => {
    expect(sanitizeZipEntryName("../a/./b.txt")).toBe("a/b.txt");
    expect(sanitizeZipEntryName("/tmp/../../c.txt")).toBe("tmp/c.txt");
    expect(sanitizeZipEntryName("../C:/x")).toBe("C_/x");
  });
});
