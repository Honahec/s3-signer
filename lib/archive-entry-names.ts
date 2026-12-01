import { ARCHIVE_LAYOUTS, type ArchiveLayout } from "@/lib/archive-layout";
import { sanitizeZipEntryName } from "@/lib/zip-entry-name";

export function buildArchiveEntryNames(
  objectKeys: readonly string[],
  layout: ArchiveLayout
) {
  const usedNames = new Map<string, number>();

  return objectKeys.map((objectKey) =>
    uniqueEntryName(
      layout === ARCHIVE_LAYOUTS.flat
        ? basenameEntryName(objectKey)
        : sanitizeZipEntryName(objectKey),
      usedNames
    )
  );
}

function basenameEntryName(objectKey: string) {
  const sanitized = sanitizeZipEntryName(objectKey);
  const segments = sanitized.split("/");
  return segments[segments.length - 1] ?? sanitized;
}

function uniqueEntryName(name: string, usedNames: Map<string, number>) {
  if (!usedNames.has(name)) {
    usedNames.set(name, 1);
    return name;
  }

  const dot = name.lastIndexOf(".");
  const split = dot > name.lastIndexOf("/") + 1 ? dot : name.length;
  let next = usedNames.get(name)!;
  let candidate: string;
  do {
    next += 1;
    candidate = `${name.slice(0, split)}-${next}${name.slice(split)}`;
  } while (usedNames.has(candidate));
  usedNames.set(name, next);
  usedNames.set(candidate, 1);
  return candidate;
}
