import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ getAuthOptions: () => ({ providers: [] }) }));

const routes = readdirSync("app", { recursive: true, encoding: "utf8" })
  .filter((path) => path.endsWith("/route.ts"));

it.each(routes)("%s limits requests to its declared GET and POST handlers", async (path) => {
  const route = await import(resolve("app", path));
  const allowed = ["GET", "POST"].filter((verb) => typeof route[verb] === "function");
  expect(allowed.length).toBeGreaterThan(0);
  for (const verb of ["HEAD", "OPTIONS"]) {
    const response = await route[verb]();
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe(allowed.join(", "));
  }
  for (const verb of ["PUT", "PATCH", "DELETE"]) {
    expect(route[verb]).toBeUndefined();
  }
});
