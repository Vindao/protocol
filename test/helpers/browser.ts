import { type IncomingHttpHeaders, type RequestOptions, request } from "node:http";
import { App } from "../../src/client/web/app.ts";
import { createHandler } from "../../src/client/web/routes.ts";
import { startWebServer } from "../../src/client/web/server.ts";
import { hasIdentity, openWorkspace } from "../../src/client/workspace.ts";

export interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

/** Unlike `fetch`, lets a test send any Host, Origin or Cookie. */
export function send(url: string, options: RequestOptions = {}, body = ""): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const outgoing = request(url, { agent: false, ...options }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("error", reject);
      response.on("end", () =>
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: Buffer.concat(chunks).toString("utf8"),
        }),
      );
    });
    outgoing.on("error", reject);
    outgoing.end(body);
  });
}

const FORM = "application/x-www-form-urlencoded";
const decode = (text: string) =>
  text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");

/** The interface for one home directory, with a minimal browser that submits the forms it is shown. */
export async function openInterface(home: string, language = "en") {
  const errors: string[] = [];
  const app = new App(home, { onError: (message) => errors.push(message) });
  if (hasIdentity(home)) await app.start(openWorkspace(home));
  const server = await startWebServer(createHandler(app), {
    onError: (error) => errors.push(String(error.stack)),
  });
  const { origin } = new URL(server.url);
  const opened = await send(server.url);
  const cookie = opened.headers["set-cookie"]?.[0]?.split(";")[0] ?? "";
  const base = (opened.headers.location ?? "").replace(/\/$/, "");
  let shown = "";
  let at = "/";

  async function follow(answer: Answer): Promise<Answer> {
    if (answer.status !== 303) {
      shown = answer.body;
      return answer;
    }
    return visit((answer.headers.location ?? "").slice(base.length));
  }
  async function visit(path: string): Promise<Answer> {
    at = path;
    return follow(
      await send(origin + base + path, { headers: { cookie, "accept-language": language } }),
    );
  }
  /** Submits the first form on the page that contains `button`, with its hidden fields. */
  async function submit(button: string, values: Record<string, string> = {}): Promise<Answer> {
    const form = shown.match(/<form[\s\S]*?<\/form>/g)?.find((f) => f.includes(`>${button}<`));
    if (!form) throw new Error(`no form with "${button}" on ${at}:\n${shown}`);
    const fields = new URLSearchParams();
    for (const [, name = "", value = ""] of form.matchAll(
      /<input type="hidden" name="([^"]*)" value="([^"]*)"/g,
    )) {
      fields.append(decode(name), decode(value));
    }
    const [, name, value] =
      new RegExp(`<button[^>]* name="([^"]*)" value="([^"]*)"[^>]*>${button}<`).exec(form) ?? [];
    if (name) fields.set(name, value ?? "");
    for (const [key, text] of Object.entries(values)) fields.set(key, text);
    const action = /action="([^"]*)"/.exec(form)?.[1] ?? "";
    return follow(
      await send(
        origin + action,
        {
          method: "POST",
          headers: { cookie, origin, "content-type": FORM, "accept-language": language },
        },
        fields.toString(),
      ),
    );
  }

  return {
    app,
    errors,
    url: server.url,
    origin,
    base,
    cookie,
    visit,
    submit,
    page: () => shown,
    path: () => at,
    stop: async () => {
      await server.stop();
      await app.stop();
    },
  };
}
