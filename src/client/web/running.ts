import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Holds the link of the running interface. As private as the key next to it. */
const linkFile = (home: string) => join(home, "interface.url");

export function rememberLink(home: string, url: string): void {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  writeFileSync(linkFile(home), url, { mode: 0o600 });
}

export const forgetLink = (home: string): void => rmSync(linkFile(home), { force: true });

/** The link of an interface that already runs for this home directory and still answers to it. */
export async function runningLink(home: string): Promise<string | undefined> {
  try {
    const url = readFileSync(linkFile(home), "utf8");
    if (!url.startsWith("http://127.0.0.1:")) return undefined;
    const { status } = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(2_000) });
    return status === 303 ? url : undefined;
  } catch {
    return undefined;
  }
}

/** Opens the default browser. If that fails, the link is still printed. */
export function openBrowser(url: string): void {
  const [command, ...args]: [string, ...string[]] =
    process.platform === "win32"
      ? ["rundll32.exe", "url.dll,FileProtocolHandler", url]
      : [process.platform === "darwin" ? "open" : "xdg-open", url];
  const child = spawn(command, args, { detached: true, stdio: "ignore" });
  child.on("error", () => {});
  child.unref();
}
