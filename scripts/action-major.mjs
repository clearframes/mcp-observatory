#!/usr/bin/env node
// Keeps the GitHub Action's major tag (v1, v2, ...) and the npm major it installs in step.
//
// action/action.yml's `package-version` default names the npm major the action installs (`"1"` on
// v1). release.yml moves the tag for the published version's major, so the two must agree:
//
//   SEMANTIC_RELEASE_DIR=<dir> node scripts/action-major.mjs check-next
//       Before publishing: the default must match the major of the release about to be cut. The
//       release type comes from semantic-release's own commit analyzer, loaded from <dir> (an npm
//       install of the semantic-release version release.yml runs), with this repo's .releaserc.json.
//
//   node scripts/action-major.mjs check-published <version> <ref>
//       After publishing <version>: the default in action.yml at <ref>, the commit the tag will
//       point to, must match <version>'s major. Prints the tag to move (e.g. v1).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const ACTION = "action/action.yml";
const ANALYZER = "@semantic-release/commit-analyzer";
const STABLE_TAG = /^v(\d+)\.(\d+)\.(\d+)$/;
// semantic-release options that are not passed to plugins.
const NOT_PLUGIN_OPTIONS = new Set(["branches", "plugins", "extends"]);

/** The npm major the action installs by default, or null when it isn't a bare major number. */
export function actionDefaultMajor(actionYaml) {
  const block = /^ {2}package-version:\r?\n((?: {4}.*\r?\n?)*)/m.exec(actionYaml)?.[1] ?? "";
  const value = /^ {4}default:\s*(["']?)([^"'\s#]*)\1\s*(?:#.*)?$/m.exec(block)?.[2];
  return value !== undefined && /^\d+$/.test(value) ? Number(value) : null;
}

/** The options semantic-release gives the commit analyzer: global options, then the plugin's own. */
export function analyzerConfig(releaserc) {
  const entry = (releaserc.plugins ?? []).find((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) === ANALYZER);
  if (entry === undefined) throw new Error(`.releaserc.json does not list ${ANALYZER}.`);
  const global = Object.fromEntries(Object.entries(releaserc).filter(([key]) => !NOT_PLUGIN_OPTIONS.has(key)));
  return { ...global, ...(Array.isArray(entry) ? (entry[1] ?? {}) : {}) };
}

/** The major of the next release, given the release type the analyzer returned (null: no release). */
export function nextMajor(currentVersion, releaseType) {
  const major = Number(String(currentVersion).split(".")[0]);
  return releaseType === "major" ? major + 1 : major;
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

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });

function defaultMajorIn(actionYaml, where) {
  const major = actionDefaultMajor(actionYaml);
  if (major === null) {
    fail(`${ACTION}${where}: package-version must default to a bare npm major such as "1", so the action tag and the package it installs stay on the same major.`);
  }
  return major;
}

async function checkNext() {
  const dir = process.env.SEMANTIC_RELEASE_DIR;
  if (!dir) fail("Set SEMANTIC_RELEASE_DIR to an npm install of the semantic-release version release.yml runs.");
  const { analyzeCommits } = await import(pathToFileURL(join(dir, "node_modules", ANALYZER, "index.js")).href);

  const tags = git("tag", "--merged", "HEAD", "--list", "v*").split(/\r?\n/).filter((tag) => STABLE_TAG.test(tag));
  const packageVersion = JSON.parse(readFileSync("package.json", "utf8")).version;
  const latestTag = tags.sort((a, b) => compareVersions(b.slice(1), a.slice(1)))[0];
  const current = latestTag && compareVersions(latestTag.slice(1), packageVersion) >= 0 ? latestTag.slice(1) : packageVersion;
  const commits = git("log", "--format=%H%x01%B%x00", ...(latestTag ? [`${latestTag}..HEAD`] : ["HEAD"]))
    .split("\0")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [hash, message] = entry.split("\x01");
      return { hash, message };
    });

  const config = analyzerConfig(JSON.parse(readFileSync(".releaserc.json", "utf8")));
  const releaseType = await analyzeCommits(config, { cwd: process.cwd(), commits, logger: { log() {}, error() {} } });
  const expected = nextMajor(current, releaseType);
  const actual = defaultMajorIn(readFileSync(ACTION, "utf8"), "");
  const next = releaseType ? `the next release (${releaseType}, from ${current}) will be major ${expected}` : `no release is due, so the current major ${expected} stays`;
  if (actual !== expected) fail(`${ACTION} installs npm major ${actual} by default, but ${next}. Set its package-version default to "${expected}".`);
  console.log(`Action default npm major ${actual} matches: ${next}.`);
}

function checkPublished(version, ref) {
  if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) fail(`Expected a published version like 1.2.3, got '${version ?? ""}'.`);
  if (!ref) fail("Expected the ref the major tag will point to.");
  const major = Number(version.split(".")[0]);
  const actual = defaultMajorIn(git("show", `${ref}:${ACTION}`), ` at ${ref}`);
  if (actual !== major) {
    fail(`${ACTION} at ${ref} installs npm major ${actual} by default, but the published version is ${version}. Not moving v${major}; release a version whose action.yml defaults to "${major}".`);
  }
  console.log(`v${major}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...args] = process.argv.slice(2);
  if (command === "check-next") await checkNext();
  else if (command === "check-published") checkPublished(args[0], args[1]);
  else fail("usage: action-major.mjs check-next | check-published <version> <ref>");
}
