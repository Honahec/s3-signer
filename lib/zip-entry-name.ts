import { randomUUID } from "node:crypto";

export function sanitizeZipEntryName(name: string) {
  const cleaned = name
    .replace(/\\/g, "/")
    .split("/")
    .filter((part) => part && part !== "." && part !== "..")
    .join("/")
    .replace(/^([a-z]):/i, "$1_");

  return cleaned || `object-${randomUUID()}`;
}
