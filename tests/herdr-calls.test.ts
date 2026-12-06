import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tool = join(root, "scripts", "check-herdr-calls.mjs");
const header = "// check-herdr-calls v1";

// 直呼びの行は連結して組み立てる。この試験ファイル自身が検査の当たりにならないようにするため。
const bin = "her" + "dr";
const directCall = bin + " pane run w1:p2 pi";

function git(cwd: string, args: string[]): string {
  const r = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, `git ${args.join(" ")} failed: ${r.stderr}`);
  return r.stdout;
}

function runTool(repo: string) {
  return spawnSync(process.execPath, [tool, "--repo", repo], { encoding: "utf8" });
}

function makeRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "check-herdr-calls-"));
  git(dir, ["init", "-q"]);
  git(dir, ["config", "user.name", "test"]);
  git(dir, ["config", "user.email", "test@example.invalid"]);
  return dir;
}

test("the check tool copy starts with the v1 header line", () => {
  const firstLine = readFileSync(tool, "utf8").split(/\r?\n/)[0];
  assert.equal(firstLine, header);
});

test("a repo whose tracked files make no herdr call exits 0 with empty stdout", () => {
  const repo = makeRepo();
  try {
    mkdirSync(join(repo, "src"), { recursive: true });
    writeFileSync(join(repo, "src", "ok.sh"), "echo hello\n");
    git(repo, ["add", "."]);
    const r = runTool(repo);
    assert.equal(r.status, 0, `stderr: ${r.stderr}`);
    assert.equal(r.stdout, "");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("a tracked file with a direct herdr call exits 1 and reports file and line", () => {
  const repo = makeRepo();
  try {
    mkdirSync(join(repo, "src"), { recursive: true });
    writeFileSync(join(repo, "src", "x.sh"), directCall + "\n");
    git(repo, ["add", "."]);
    const r = runTool(repo);
    assert.equal(r.status, 1, `stderr: ${r.stderr}`);
    assert.equal(r.stdout, `src/x.sh:1: ${directCall}\n`);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("the repo itself has no herdr calls (passes after T1 is integrated)", () => {
  const r = runTool(root);
  assert.equal(r.status, 0, `stdout:\n${r.stdout}\nstderr:\n${r.stderr}`);
});
