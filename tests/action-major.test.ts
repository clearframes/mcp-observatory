import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { actionDefaultMajor, analyzerConfig, nextMajor } from "../scripts/action-major.mjs";

const action = (defaultLine: string) =>
  `inputs:\n  node-version:\n    description: "Node"\n    default: "24"\n  package-version:\n    description: "npm version"\n    required: false\n${defaultLine}\n  cloud-token:\n    default: ""\n`;

describe("action-major", () => {
  it("reads the committed action's default npm major", () => {
    expect(actionDefaultMajor(readFileSync("action/action.yml", "utf8"))).toBe(1);
  });

  it("reads the package-version default however it is quoted, and only that input's default", () => {
    expect(actionDefaultMajor(action('    default: "2"'))).toBe(2);
    expect(actionDefaultMajor(action("    default: '2'"))).toBe(2);
    expect(actionDefaultMajor(action("    default: 2"))).toBe(2);
    expect(actionDefaultMajor(action('    default: "2" # npm major'))).toBe(2);
  });

  it("refuses a default that is not a bare major", () => {
    expect(actionDefaultMajor(action('    default: "latest"'))).toBeNull();
    expect(actionDefaultMajor(action('    default: "1.50.1"'))).toBeNull();
    expect(actionDefaultMajor(action('    default: "^1"'))).toBeNull();
    expect(actionDefaultMajor(action(""))).toBeNull();
  });

  it("moves to the next major only when the analyzer says major", () => {
    expect(nextMajor("1.50.1", "major")).toBe(2);
    expect(nextMajor("1.50.1", "minor")).toBe(1);
    expect(nextMajor("1.50.1", "patch")).toBe(1);
    expect(nextMajor("1.50.1", null)).toBe(1);
  });

  it("gives the analyzer the options semantic-release would", () => {
    const releaserc = JSON.parse(readFileSync(".releaserc.json", "utf8")) as Record<string, unknown>;
    expect(analyzerConfig(releaserc)).toEqual({});
    expect(
      analyzerConfig({
        branches: ["main"],
        preset: "angular",
        plugins: [["@semantic-release/commit-analyzer", { preset: "conventionalcommits" }], "@semantic-release/npm"],
      }),
    ).toEqual({ preset: "conventionalcommits" });
    expect(analyzerConfig({ preset: "eslint", plugins: ["@semantic-release/commit-analyzer"] })).toEqual({ preset: "eslint" });
    expect(() => analyzerConfig({ plugins: ["@semantic-release/npm"] })).toThrow();
  });
});
