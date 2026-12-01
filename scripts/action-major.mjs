#!/usr/bin/env node
// Keeps the GitHub Action's major tag (v1, v2, ...) and the npm major it installs in step.
//
// action/action.yml's `package-version` default names the npm major the action installs (`"1"` on
// v1). release.yml moves the tag for the published version's major, so the two must agree:
//
//   node scripts/action-major.mjs check-next          before publishing: the default must match the
//                                                     major of the release about to be cut
//   node scripts/action-major.mjs check-published V   after publishing V: the default must match V,
//                                                     prints the tag to move (e.g. v1)
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const ACTION = "action/action.yml";
const STABLE_TAG = /^v(\d+)\.(\d+)\.(\d+)$/;

/** The npm major the action installs by default, or null when it isn't a bare major number. */
export function actionDefaultMajor(actionYaml) {
  const block = /^ {2}package-version:\r?\n((?: {4}.*\r?\n?)*)/m.exec(actionYaml)?.[1] ?? "";
  const value = /^ {4}default:\s*(["']?)([^"'\s#]*)\1\s*(?:#.*)?$/m.exec(block)?.[2];
  return value !== undefined && /^\d+$/.test(value) ? Number(value) : null;
}

/** True when a commit message would make semantic-release cut a major release. */
export function isBreaking(message) {
  const [subject = "", ...body] = message.split(/\r?\n/);
  return /^\w+(\([^)]*\))?!:/.test(subject) || body.some((line) => /^BREAKING[ -]CHANGE:/.test(line));
}

/** The major of the next release: one more than the current major when any commit is breaking. */
export function nextMajor(currentVersion, messages) {
  const major = Number(String(currentVersion).split(".")[0]);
  return messages.some(isBreaking) ? major + 1 : major;
}

function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  return pa[0] - pb[0] || pa[1] - pb[1] || pa[2] - pb[2];
}

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

function readDefaultMajor() {
  const major = actionDefaultMajor(readFileSync(ACTION, "utf8"));
  if (major === null) {
    fail(`${ACTION}: package-version must default to a bare npm major such as "1", so the action tag and the package it installs stay on the same major.`);
  }
  return major;
}

function checkNext() {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
  const tags = git("tag", "--merged", "HEAD", "--list", "v*").split(/\r?\n/).filter((tag) => STABLE_TAG.test(tag));
  const packageVersion = JSON.parse(readFileSync("package.json", "utf8")).version;
  const latestTag = tags.sort((a, b) => compareVersions(b.slice(1), a.slice(1)))[0];
  const current = latestTag && compareVersions(latestTag.slice(1), packageVersion) >= 0 ? latestTag.slice(1) : packageVersion;
  const range = latestTag ? [`${latestTag}..HEAD`] : ["HEAD"];
  const messages = git("log", "--format=%B%x00", ...range).split("\0").map((m) => m.trim()).filter(Boolean);
  const expected = nextMajor(current, messages);
  const actual = readDefaultMajor();
  if (actual !== expected) {
    fail(`${ACTION} installs npm major ${actual} by default, but the next release will be major ${expected} (current ${current}${expected > Number(current.split(".")[0]) ? ", with a breaking change since " + (latestTag ?? "the start") : ""}). Set its package-version default to "${expected}".`);
  }
  console.log(`Action default npm major ${actual} matches the next release's major.`);
}

function checkPublished(version) {
  if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) fail(`Expected a published version like 1.2.3, got '${version ?? ""}'.`);
  const major = Number(version.split(".")[0]);
  const actual = readDefaultMajor();
  if (actual !== major) {
    fail(`${ACTION} installs npm major ${actual} by default, but the published version is ${version}. Not moving v${major}; set the default to "${major}".`);
  }
  console.log(`v${major}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, arg] = process.argv.slice(2);
  if (command === "check-next") checkNext();
  else if (command === "check-published") checkPublished(arg);
  else fail("usage: action-major.mjs check-next | check-published <version>");
}
