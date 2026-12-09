import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, win32 } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { claudeCommand, shimTarget } from "./claude-cli.mjs";

// What npm writes for a package whose bin is a .js file.
const JS_SHIM = `@ECHO off
GOTO start
:find_dp0
SET dp0=%~dp0
EXIT /b
:start
SETLOCAL
CALL :find_dp0

IF EXIST "%dp0%\\node.exe" (
  SET "_prog=%dp0%\\node.exe"
) ELSE (
  SET "_prog=node"
  SET PATHEXT=%PATHEXT:;.JS;=;%
)

endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@anthropic-ai\\claude-code\\cli.js" %*
`;
const EXE_SHIM = `@ECHO off\r\n"%dp0%\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe" %*\r\n`;

describe("starting Claude Code", () => {
  it("starts claude directly where there is no shim", () => {
    expect(claudeCommand("linux")).toEqual({ command: "claude", prefix: [] });
  });

  it("reads the program an npm shim runs, never node itself", () => {
    expect(shimTarget(JS_SHIM, "C:\\npm")).toBe(win32.join("C:\\npm", "node_modules", "@anthropic-ai", "claude-code", "cli.js"));
    expect(shimTarget(EXE_SHIM, "C:\\npm")).toBe(win32.join("C:\\npm", "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe"));
    expect(shimTarget("@ECHO off", "C:\\npm")).toBeNull();
  });

  it("on Windows runs a .js target through Node, an .exe as it is, and refuses when there is neither", () => {
    const shim = (text) => () => text;
    expect(claudeCommand("win32", () => ["C:\\npm\\claude", "C:\\npm\\claude.cmd"], shim(JS_SHIM), null))
      .toEqual({ command: process.execPath, prefix: [win32.join("C:\\npm", "node_modules", "@anthropic-ai", "claude-code", "cli.js")] });
    expect(claudeCommand("win32", () => ["C:\\npm\\claude.cmd"], shim(EXE_SHIM), null).command)
      .toBe(win32.join("C:\\npm", "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe"));
    expect(claudeCommand("win32", () => ["C:\\bin\\claude.exe"], undefined, null)).toEqual({ command: "C:\\bin\\claude.exe", prefix: [] });
    expect(() => claudeCommand("win32", () => [], undefined, null)).toThrow(/not found/);
  });

  // A round started from a session of the Claude desktop app uses the copy that app runs.
  it("on Windows uses the copy the Claude desktop app runs, when there is one", () => {
    const app = "C:\\Users\\x\\AppData\\Local\\Claude-Data\\claude.exe";
    expect(claudeCommand("win32", () => [], undefined, app)).toEqual({ command: app, prefix: [] });
    expect(claudeCommand("linux", () => [], undefined, app)).toEqual({ command: "claude", prefix: [] });
  });

  // The fault this guards: through cmd.exe a many-line argument arrived as dozens of words.
  const dir = mkdtempSync(join(tmpdir(), "claude-cli-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  it.skipIf(process.platform !== "win32")("passes a many-line argument and an empty one through whole", () => {
    const pkg = join(dir, "node_modules", "@anthropic-ai", "claude-code");
    mkdirSync(pkg, { recursive: true });
    writeFileSync(join(pkg, "cli.js"), "console.log(JSON.stringify(process.argv.slice(2)));\n");
    writeFileSync(join(dir, "claude.cmd"), JS_SHIM);
    const { command, prefix } = claudeCommand("win32", () => [join(dir, "claude.cmd")], undefined, null);
    const args = ["--tools", "", "--system-prompt", 'You are Anna.\n\nSay "[END]" to stop.', "--json-schema", '{"type":"object"}'];
    const out = spawnSync(command, [...prefix, ...args], { encoding: "utf8" });
    expect(JSON.parse(out.stdout)).toEqual(args);
  });
});
