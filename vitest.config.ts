import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "jsdom",
    projects: [
      // The library: contract tests (cube/contract, the public behavior), the
      // core's own tests, the React and server-rendering ones.
      {
        extends: true,
        test: {
          name: "cube",
          include: ["cube/**/*.test.{ts,tsx}"],
          benchmark: { include: ["cube/bench/**/*.bench.{ts,tsx}"] },
        },
      },
      // Task checks for the agent skills (skills/, tests/skills/README.md):
      // reference solutions import "palistor" like a consumer does, resolved
      // to the package entry.
      {
        extends: true,
        resolve: { alias: { palistor: fileURLToPath(new URL("./index.ts", import.meta.url)) } },
        test: {
          name: "skills",
          include: ["tests/skills/**/*.test.{ts,tsx}"],
        },
      },
      // `palistor init` (bin/palistor.mjs), run as a process in temporary projects.
      {
        extends: true,
        test: {
          name: "cli",
          environment: "node",
          include: ["tests/cli/**/*.test.ts"],
        },
      },
    ],
  },
});
