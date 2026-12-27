import { safe } from "../format.ts";
import { inLanguage, preferredLanguage, t } from "../language.ts";
import { interrupted } from "../sync-loop.ts";
import { hasIdentity, openWorkspace } from "../workspace.ts";
import { App } from "./app.ts";
import { createHandler } from "./routes.ts";
import { forgetLink, openBrowser, rememberLink, runningLink } from "./running.ts";
import { startWebServer } from "./server.ts";

/** Runs the node and the interface together until SIGINT or SIGTERM. */
export async function runWeb(
  home: string,
  {
    listen,
    relay,
    port,
    json,
    open,
  }: {
    listen: string[] | undefined;
    relay: string | undefined;
    port: number;
    json: boolean;
    open: boolean;
  },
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

  // The window belongs to this computer, not to a browser, so it follows the system's language.
  const system = preferredLanguage(new Intl.DateTimeFormat().resolvedOptions().locale);
  // Opening Vindao again should show the one that runs, not start a second node with the same keys.
  const running = open ? await runningLink(home) : undefined;
  if (running !== undefined) {
    openBrowser(running);
    const message = inLanguage(system, () =>
      t("Vindao is already running and has been opened in your browser."),
    );
    return log("web", { url: running }, message);
  }

  const app = new App(home, { listen, relay, onError });
  try {
    if (hasIdentity(home)) await app.start(openWorkspace(home));
    const server = await startWebServer(createHandler(app), {
      port,
      onError: (error) => onError(`page failed: ${error.stack ?? error.message}`),
    });
    rememberLink(home, server.url);
    const message = inLanguage(
      system,
      () =>
        `${t("Vindao is running. Open this link in your browser:")}\n\n  ${server.url}\n\n${t("Keep the link to yourself: it lets anyone on this computer act as you.")}\n${t("Keep this window open. Press Ctrl+C to stop.")}`,
    );
    log("web", { url: server.url }, message);
    if (open) openBrowser(server.url);
    await interrupted();
    forgetLink(home);
    await server.stop();
  } finally {
    await app.stop();
  }
}
