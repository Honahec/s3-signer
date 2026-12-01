import { Readable } from "node:stream";
import { ZipFile } from "yazl";
import { sanitizeZipEntryName } from "@/lib/zip-entry-name";

interface ZipEntryInput {
  readonly name: string;
  readonly body: () => Promise<Readable>;
}

export function createStoredZipStream(entries: readonly ZipEntryInput[]) {
  const archive = new ZipFile();
  const output = archive.outputStream as Readable;
  let source: Readable | undefined;
  archive.on("error", (error: Error) => output.destroy(error));
  output.once("close", () => source?.destroy());

  for (const entry of entries) {
    archive.addReadStreamLazy(sanitizeZipEntryName(entry.name), { compress: false }, (ready) => {
      if (output.destroyed) return;
      entry.body().then((stream) => {
        if (output.destroyed) {
          stream.destroy();
          return;
        }
        source = stream;
        // yazl pipes caller-provided streams without forwarding their errors.
        stream.once("error", (error) => output.destroy(error));
        ready(null, stream);
      }).catch((error: Error) => output.destroy(error));
    });
  }
  archive.end();
  return output;
}
