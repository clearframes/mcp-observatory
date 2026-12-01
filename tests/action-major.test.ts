import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { actionDefaultMajor, isBreaking, nextMajor } from "../scripts/action-major.mjs";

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

  it("predicts a major bump only from breaking commits", () => {
    expect(isBreaking("feat!: require Node.js 24")).toBe(true);
    expect(isBreaking("fix(action)!: change inputs")).toBe(true);
    expect(isBreaking("feat: thing\n\nBREAKING CHANGE: drops Node 20")).toBe(true);
    expect(isBreaking("feat: thing\n\nmentions a BREAKING CHANGE in prose")).toBe(false);
    expect(isBreaking("fix: keep each action major tag on its own npm major")).toBe(false);
    expect(nextMajor("1.50.1", ["fix: a", "feat: b"])).toBe(1);
    expect(nextMajor("1.50.1", ["fix: a", "feat!: b"])).toBe(2);
  });
});
