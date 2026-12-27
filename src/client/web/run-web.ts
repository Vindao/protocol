import { safe } from "../format.ts";
import { interrupted } from "../sync-loop.ts";
import { hasIdentity, openWorkspace } from "../workspace.ts";
import { App } from "./app.ts";
import { createHandler } from "./routes.ts";
import { startWebServer } from "./server.ts";

/** Runs the node and the interface together until SIGINT or SIGTERM. */
export async function runWeb(
  home: string,
  {
    listen,
    relay,
    port,
    json,
  }: { listen: string[] | undefined; relay: string | undefined; port: number; json: boolean },
): Promise<void> {
  const log = (event: string, data: object, human: string) =>
    console.log(json ? JSON.stringify({ event, ...data }) : human);
  // Retries repeat the same message every few seconds, which would push the link out of view.
  const reported = new Set<string>();
  const onError = (message: string) => {
    if (reported.has(message)) return;
    if (reported.size > 1000) reported.clear();
    reported.add(message);
    log("error", { message }, `Warning: ${safe(message)}`);
  };

  const app = new App(home, { listen, relay, onError });
  try {
    if (hasIdentity(home)) await app.start(openWorkspace(home));
    const server = await startWebServer(createHandler(app), {
      port,
      onError: (error) => onError(`page failed: ${error.stack ?? error.message}`),
    });
    log(
      "web",
      { url: server.url },
      `Vindao is running. Open this link in your browser:\n\n  ${server.url}\n\nKeep the link to yourself: it lets anyone on this computer act as you.\nKeep this window open. Press Ctrl+C to stop.`,
    );
    await interrupted();
    await server.stop();
  } finally {
    await app.stop();
  }
}
