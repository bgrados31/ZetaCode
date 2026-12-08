#!/usr/bin/env bun
/**
 * ZetaCode Automated Release & Changelog Script
 *
 * Usage:
 *   bun run release -- patch             # bump 0.1.0 -> 0.1.1, update CHANGELOG.md
 *   bun run release -- minor --tag       # bump, verify, commit & create git tag v0.2.0
 *   bun run release -- 0.3.0 --tag --push
 *   bun run release:dry -- patch         # preview without writing files
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const PKG_PATH = join(ROOT, "package.json");
const TAURI_CONF_PATH = join(ROOT, "src-tauri", "tauri.conf.json");
const CARGO_TOML_PATH = join(ROOT, "src-tauri", "Cargo.toml");
const CARGO_LOCK_PATH = join(ROOT, "src-tauri", "Cargo.lock");
const DAEMON_INDEX_PATH = join(ROOT, "daemon", "src", "index.ts");
const CHANGELOG_PATH = join(ROOT, "CHANGELOG.md");

function run(cmd: string[], allowFail = false): { ok: boolean; stdout: string; stderr: string } {
  const proc = Bun.spawnSync(cmd, {
    cwd: ROOT,
    stdout: "pipe",
    stderr: "pipe",
  });
  const stdout = proc.stdout ? new TextDecoder().decode(proc.stdout).trim() : "";
  const stderr = proc.stderr ? new TextDecoder().decode(proc.stderr).trim() : "";
  if (proc.exitCode !== 0 && !allowFail) {
    console.error(`\n[release] Command failed: ${cmd.join(" ")}\n${stderr || stdout}`);
    process.exit(1);
  }
  return { ok: proc.exitCode === 0, stdout, stderr };
}

function parseSemver(v: string): [number, number, number] {
  const m = v.trim().match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!m) {
    console.error(`[release] Invalid semver version: "${v}"`);
    process.exit(1);
  }
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function computeNextVersion(current: string, bumpArg: string): string {
  const [maj, min, pat] = parseSemver(current);
  if (bumpArg === "major") return `${maj + 1}.0.0`;
  if (bumpArg === "minor") return `${maj}.${min + 1}.0`;
  if (bumpArg === "patch") return `${maj}.${min}.${pat + 1}`;
  parseSemver(bumpArg);
  return bumpArg;
}

function getCommitsSinceLastTag(): { lastTag: string | null; lines: string[] } {
  const tagRes = run(["git", "describe", "--tags", "--abbrev=0", "--match", "v*"], true);
  const lastTag = tagRes.ok && tagRes.stdout ? tagRes.stdout : null;
  const range = lastTag ? `${lastTag}..HEAD` : "HEAD";
  const logRes = run(["git", "log", range, "--pretty=format:%s (%h)"], true);
  const lines = logRes.stdout
    ? logRes.stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0 && !l.startsWith("chore(release):"))
    : [];
  return { lastTag, lines };
}

function buildChangelogSection(version: string, commits: string[]): string {
  const today = new Date().toISOString().slice(0, 10);
  const added: string[] = [];
  const perf: string[] = [];
  const fixed: string[] = [];
  const changed: string[] = [];

  for (const line of commits) {
    if (/^feat(\([^)]+\))?:/i.test(line)) {
      added.push(line.replace(/^feat(\([^)]+\))?:\s*/i, ""));
    } else if (/^perf(\+sec)?(\([^)]+\))?:/i.test(line)) {
      perf.push(line.replace(/^perf(\+sec)?(\([^)]+\))?:\s*/i, ""));
    } else if (/^fix(\([^)]+\))?:/i.test(line)) {
      fixed.push(line.replace(/^fix(\([^)]+\))?:\s*/i, ""));
    } else {
      changed.push(line.replace(/^(refactor|chore|docs|style|test|build|ci)(\([^)]+\))?:\s*/i, ""));
    }
  }

  const parts: string[] = [`## [${version}] - ${today}`];
  if (added.length > 0) {
    parts.push("", "### Added", ...added.map((x) => `- ${x}`));
  }
  if (perf.length > 0) {
    parts.push("", "### Performance & Security", ...perf.map((x) => `- ${x}`));
  }
  if (fixed.length > 0) {
    parts.push("", "### Fixed", ...fixed.map((x) => `- ${x}`));
  }
  if (changed.length > 0) {
    parts.push("", "### Changed", ...changed.map((x) => `- ${x}`));
  }
  if (commits.length === 0) {
    parts.push("", "### Changed", "- Maintenance release.");
  }

  return parts.join("\n");
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const shouldTag = args.includes("--tag");
  const shouldPush = args.includes("--push");
  const skipVerify = args.includes("--skip-verify");
  const bumpArg = args.find((a) => !a.startsWith("--")) ?? "patch";

  const pkg = JSON.parse(readFileSync(PKG_PATH, "utf8")) as { version: string };
  const currentVersion = pkg.version;
  const nextVersion = computeNextVersion(currentVersion, bumpArg);

  console.log(`[release] Current version: v${currentVersion}`);
  console.log(`[release] Next version:    v${nextVersion}${dryRun ? " (DRY RUN)" : ""}`);

  if (shouldTag && !dryRun) {
    const status = run(["git", "status", "--porcelain"]);
    if (status.stdout.length > 0) {
      console.error("[release] Working tree is not clean. Commit or stash changes before tagging.");
      process.exit(1);
    }
  }

  const { lastTag, lines } = getCommitsSinceLastTag();
  console.log(`[release] Commits since ${lastTag ?? "initial commit"}: ${lines.length}`);
  const section = buildChangelogSection(nextVersion, lines);

  if (dryRun) {
    console.log("\n--- Generated CHANGELOG entry ---\n");
    console.log(section);
    console.log("\n--- Dry run complete (no files modified) ---");
    return;
  }

  // 1. Update package.json
  pkg.version = nextVersion;
  writeFileSync(PKG_PATH, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");

  // 2. Update src-tauri/tauri.conf.json
  const tauriConf = JSON.parse(readFileSync(TAURI_CONF_PATH, "utf8")) as { version: string };
  tauriConf.version = nextVersion;
  writeFileSync(TAURI_CONF_PATH, `${JSON.stringify(tauriConf, null, 2)}\n`, "utf8");

  // 3. Update src-tauri/Cargo.toml (only [package] version)
  const cargoRaw = readFileSync(CARGO_TOML_PATH, "utf8");
  const cargoUpdated = cargoRaw.replace(
    /(\[package\][\s\S]*?^version\s*=\s*")[^"]+(")/m,
    `$1${nextVersion}$2`,
  );
  writeFileSync(CARGO_TOML_PATH, cargoUpdated, "utf8");

  // 3b. Keep Cargo.lock's own package entry in sync; otherwise the next local `cargo check`
  // rewrites it and leaves a dirty tree that blocks the following release.
  if (existsSync(CARGO_LOCK_PATH)) {
    const lockRaw = readFileSync(CARGO_LOCK_PATH, "utf8");
    const lockUpdated = lockRaw.replace(
      /(\[\[package\]\]\r?\nname = "zetacode"\r?\nversion = ")[^"]+(")/,
      `$1${nextVersion}$2`,
    );
    writeFileSync(CARGO_LOCK_PATH, lockUpdated, "utf8");
  }

  // 4. Update daemon/src/index.ts health service version
  if (existsSync(DAEMON_INDEX_PATH)) {
    const daemonRaw = readFileSync(DAEMON_INDEX_PATH, "utf8");
    const daemonUpdated = daemonRaw.replace(
      /(service:\s*"ZetaDaemon",\s*\r?\n\s*version:\s*")[^"]+(")/,
      `$1${nextVersion}$2`,
    );
    writeFileSync(DAEMON_INDEX_PATH, daemonUpdated, "utf8");
  }

  // 5. Prepend section into CHANGELOG.md under [Unreleased]
  const existingChangelog = existsSync(CHANGELOG_PATH)
    ? readFileSync(CHANGELOG_PATH, "utf8")
    : "# Changelog\n\nAll notable changes to ZetaCode are documented in this file.\n\n## [Unreleased]\n";

  const unreleasedMarker = "## [Unreleased]";
  let nextChangelog: string;
  if (existingChangelog.includes(unreleasedMarker)) {
    nextChangelog = existingChangelog.replace(
      unreleasedMarker,
      `${unreleasedMarker}\n\n${section}`,
    );
  } else {
    nextChangelog = `${existingChangelog.trimEnd()}\n\n${section}\n`;
  }
  writeFileSync(CHANGELOG_PATH, nextChangelog, "utf8");
  console.log("[release] Synchronized version across package.json, tauri.conf.json, Cargo.toml, daemon & CHANGELOG.md.");

  if (!skipVerify) {
    console.log("[release] Running pre-release verification (tests, build, cargo check)...");
    run(["bun", "test"]);
    run(["bun", "run", "build"]);
    run(["cargo", "check", "--manifest-path", "src-tauri/Cargo.toml"]);
    console.log("[release] Verification passed!");
  }

  if (shouldTag) {
    run([
      "git",
      "add",
      "package.json",
      "src-tauri/tauri.conf.json",
      "src-tauri/Cargo.toml",
      "src-tauri/Cargo.lock",
      "daemon/src/index.ts",
      "CHANGELOG.md",
    ]);
    run(["git", "commit", "-m", `chore(release): v${nextVersion}`]);
    run(["git", "tag", "-a", `v${nextVersion}`, "-m", `ZetaCode v${nextVersion}`]);
    console.log(`[release] Created commit and annotated tag v${nextVersion}.`);

    if (shouldPush) {
      run(["git", "push", "origin", "main", "--follow-tags"]);
      console.log(`[release] Pushed main + v${nextVersion} to origin — GitHub Actions release workflow will build & publish installers.`);
      // Create the release with the maintainer's gh login: the Actions bot has been refused
      // (403 "Resource not accessible by integration") when creating releases, but it can still
      // upload installers to an existing one. The builds take minutes, so this always runs first.
      const notes = [
        "See [CHANGELOG.md](https://github.com/bgrados31/ZetaCode/blob/main/CHANGELOG.md) for the full list of changes in this release.",
        "",
        "### Downloads",
        "- **Windows**: `-setup.exe`",
        "- **macOS**: `.dmg` (Apple Silicon `aarch64` or Intel `x64`)",
        "- **Linux**: `.AppImage` or `.deb`",
      ].join("\n");
      const rel = run(
        ["gh", "release", "create", `v${nextVersion}`, "--title", `ZetaCode v${nextVersion}`, "--notes", notes, "--verify-tag"],
        true,
      );
      console.log(
        rel.ok
          ? `[release] Created GitHub release v${nextVersion}; CI will attach the installers.`
          : `[release] Could not create the GitHub release with gh (${rel.stderr || rel.stdout}); CI will try.`,
      );
    }
  }
}

main();
