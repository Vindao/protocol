import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { inLanguage, language, preferredLanguage, t, translateMessage } from "../language.ts";
import { type Html, html } from "./html.ts";

const HOST = "127.0.0.1";
/** Room for the largest protocol object after form encoding. */
const MAX_FORM_BYTES = 256 * 1024;

export interface WebRequest {
  method: "GET" | "POST";
  /** Path below the session's own path, such as "/people". */
  path: string;
  query: URLSearchParams;
  /** Empty for GET. Line breaks are normalised to "\n". */
  form: URLSearchParams;
}

export type WebReply =
  | { page: Html; status?: number }
  | { text: string }
  /** A path below the session's own path. */
  | { redirect: string };

/** What pages need to link back into the session. */
export interface Session {
  /** Prefix of every link. */
  base: string;
  /** Must be sent with every form. */
  formToken: string;
}

export type Handler = (request: WebRequest) => WebReply | Promise<WebReply>;

class Refusal extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  // Not "no-referrer": browsers would then send "Origin: null" with our own forms.
  "Referrer-Policy": "same-origin",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Cache-Control": "no-store",
};

const ASSETS: Record<string, { type: string; content: string }> = Object.fromEntries(
  [
    ["style.css", "text/css; charset=utf-8"],
    ["live.js", "text/javascript; charset=utf-8"],
  ].map(([name = "", type = ""]) => [
    `/${name}`,
    { type, content: readFileSync(join(import.meta.dirname, "static", name), "utf8") },
  ]),
);

const secret = () => randomBytes(32).toString("base64url");
const digest = (text: string) => createHash("sha256").update(text).digest();
const matches = (given: string | null | undefined, expected: string) =>
  timingSafeEqual(digest(given ?? ""), digest(expected));

/**
 * Serves one local person. Everything else on this computer and every website is an outsider: a request
 * needs the exact Host, our own Origin and secrets that end with this process.
 */
export async function startWebServer(
  createHandler: (session: Session) => Handler,
  { port = 0, onError }: { port?: number; onError?: (error: Error) => void } = {},
): Promise<{ url: string; stop: () => Promise<void> }> {
  const linkToken = secret();
  const cookieToken = secret();
  // Browsers share cookies between ports. A path that others cannot guess keeps this session's cookie
  // away from other local servers, and apart from a second identity on the same computer.
  const base = `/${randomBytes(16).toString("hex")}`;
  const session: Session = { base, formToken: secret() };
  const handler = createHandler(session);
  let host = "";

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    // A rebound DNS name reaches this server, but still arrives with its own name as Host.
    if (request.headers.host !== host) throw new Refusal(403, "Unexpected Host.");
    const { method } = request;
    if (method !== "GET" && method !== "POST") throw new Refusal(405, "Method not allowed.");
    const { origin, "sec-fetch-site": site } = request.headers;
    if (origin === undefined ? method === "POST" : origin !== `http://${host}`) {
      throw new Refusal(403, t("Requests from other websites are not accepted."));
    }

    const [rawPath = "", rawQuery = ""] = (request.url ?? "").split(/\?(.*)/s);
    const query = new URLSearchParams(rawQuery);
    if (!rawPath.startsWith(`${base}/`)) throw new Refusal(403, t("This link is not valid."));
    const path = rawPath.slice(base.length);

    if (path === "/open" && method === "GET") {
      if (!matches(query.get("token"), linkToken))
        throw new Refusal(403, t("This link is not valid."));
      response.setHeader(
        "Set-Cookie",
        `vindao=${cookieToken}; Path=${base}/; HttpOnly; SameSite=Strict`,
      );
      return redirect(response, `${base}/`);
    }

    if (site !== undefined && site !== "same-origin" && site !== "none") {
      throw new Refusal(403, t("Requests from other websites are not accepted."));
    }
    if (!cookies(request).some((value) => matches(value, cookieToken))) {
      throw new Refusal(403, t("This browser has no open session."));
    }

    const asset = ASSETS[path];
    if (asset && method === "GET") {
      response.writeHead(200, { "Content-Type": asset.type }).end(asset.content);
      return;
    }

    const form = method === "POST" ? await readForm(request) : new URLSearchParams();
    if (method === "POST" && !matches(form.get("formToken"), session.formToken)) {
      throw new Refusal(403, t("This form is out of date."));
    }
    const reply = await handler({ method, path, query, form });
    if ("redirect" in reply) return redirect(response, base + reply.redirect);
    if ("text" in reply) {
      response.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" }).end(reply.text);
      return;
    }
    sendPage(response, reply.status ?? 200, reply.page);
  }

  const server = createServer((request, response) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.setHeader(name, value);
    const preferred = preferredLanguage(request.headers["accept-language"]);
    void inLanguage(preferred, () =>
      handle(request, response).catch((error: Error) => {
        const status = error instanceof Refusal ? error.status : 500;
        if (status === 500) onError?.(error);
        if (response.headersSent) return response.destroy();
        if (!request.complete) response.setHeader("Connection", "close");
        sendPage(response, status, refusalPage(status, error.message));
      }),
    );
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, HOST, resolve);
  });
  host = `${HOST}:${(server.address() as AddressInfo).port}`;

  return {
    url: `http://${host}${base}/open?token=${linkToken}`,
    stop: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

const cookies = (request: IncomingMessage): string[] =>
  (request.headers.cookie ?? "")
    .split(";")
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith("vindao="))
    .map((cookie) => cookie.slice("vindao=".length));

async function readForm(request: IncomingMessage): Promise<URLSearchParams> {
  const type = request.headers["content-type"]?.split(";")[0]?.trim();
  if (type !== "application/x-www-form-urlencoded") throw new Refusal(415, "Unexpected form type.");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_FORM_BYTES) throw new Refusal(413, t("That is too much text for one form."));
    chunks.push(chunk);
  }
  const form = new URLSearchParams();
  for (const [name, value] of new URLSearchParams(Buffer.concat(chunks).toString("utf8"))) {
    form.append(name, value.replace(/\r\n?/g, "\n"));
  }
  return form;
}

function redirect(response: ServerResponse, location: string): void {
  response.writeHead(303, { Location: location }).end();
}

function sendPage(response: ServerResponse, status: number, page: Html): void {
  response.writeHead(status, { "Content-Type": "text/html; charset=utf-8" }).end(page.markup);
}

const refusalPage = (status: number, message: string) => html`<!doctype html>
<html lang="${language()}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vindao</title>
<h1>${status === 500 ? t("Something went wrong") : t("Request refused")}</h1>
<p>${status === 500 ? t("Nothing more is known here. The window that runs Vindao shows details.") : translateMessage(message)}</p>
<p>${t("To continue, open the link shown in the window that runs Vindao. A link stops working when Vindao is restarted.")}</p>
</html>`;
