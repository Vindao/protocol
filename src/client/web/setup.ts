import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { importIdentity } from "../../identity/index.ts";
import { t } from "../language.ts";
import { Participant } from "../participant.ts";
import { initWorkspace } from "../workspace.ts";
import { agree, field, formToken, optional, problem, required } from "./forms.ts";
import { html } from "./html.ts";
import { type Context, page } from "./layout.ts";
import type { WebReply } from "./server.ts";

const MAX_KEY_BYTES = 10_000;

type SetupContext = Omit<Context, "me">;

/** First run. The only page available while there is no identity. */
export async function setup(context: SetupContext): Promise<WebReply> {
  const { app, request, session } = context;
  const values = request.form;
  const mode = values.get("mode");
  let error: string | undefined;
  if (request.method === "POST") {
    try {
      const pem = mode === "load" ? readKey(required(values, "keyFile", t("Key file"))) : undefined;
      const workspace = await initWorkspace(app.home, pem);
      new Participant(workspace.identity, workspace.ledger).publishIdentity(
        optional(values, "displayName"),
      );
      app.backupPending = true;
      await app.start(workspace);
      return { redirect: "/backup" };
    } catch (cause) {
      error = (cause as Error).message;
    }
  }
  const nameField = (id: string) =>
    field({
      name: "displayName",
      label: t("Your name"),
      values: mode === id ? values : new URLSearchParams(),
      max: 80,
      hint: t("Everyone you connect with sees it. It is not a password and need not be unique."),
    });
  return page(
    context,
    { title: t("Welcome to Vindao"), status: error === undefined ? 200 : 422 },
    problem(error),
    html`<p>${t("Vindao helps people agree on work and on how to share what it brings in, without a company in between. To take part you need an identity: a secret key, kept in a file on this computer, that signs what you agree to.")}</p>
<section class="document"><h2>${t("I am new here")}</h2>
<form method="post" action="${session.base}/setup">${formToken(context)}<input type="hidden" name="mode" value="create">
${nameField("create")}
<div class="actions"><button>${t("Create my identity")}</button></div></form></section>
<details${mode === "load" && html` open`}><summary>${t("I already have a key file")}</summary>
<form method="post" action="${session.base}/setup">${formToken(context)}<input type="hidden" name="mode" value="load">
<div class="field"><label for="keyFile">${t("Where is the key file?")}</label>
<p class="hint" id="keyFile-hint">${t("The full path on this computer, for example {example}. Vindao reads the file itself, so the key never passes through your browser.", { example: join(homedir(), "backup", "identity.key") })}</p>
<input id="keyFile" name="keyFile" value="${mode === "load" && (values.get("keyFile") ?? "")}" aria-describedby="keyFile-hint" required autocomplete="off"></div>
<div class="field"><label for="loadName">${t("Your name")} <span class="optional">${t("optional")}</span></label>
<p class="hint" id="loadName-hint">${t("Enter it again if you used one before. The newest entry applies.")}</p>
<input id="loadName" name="displayName" maxlength="80" aria-describedby="loadName-hint" autocomplete="off"></div>
<div class="actions"><button>${t("Use this key")}</button></div></form></details>`,
  );
}

/** Never quotes the file's content, in case the path was wrong. */
function readKey(typed: string): string {
  const unquoted = typed.replace(/^(["'])(.*)\1$/, "$2");
  const path = resolve(unquoted.replace(/^~(?=[/\\])/, homedir()));
  try {
    const { size } = statSync(path);
    if (!statSync(path).isFile() || size > MAX_KEY_BYTES) throw new Error("not a key file");
    const pem = readFileSync(path, "utf8");
    importIdentity(pem);
    return pem;
  } catch {
    throw new Error(
      t(
        "There is no usable Vindao key at that path. Check the path and that the file is your identity.key.",
      ),
    );
  }
}

export function backup(context: Context): WebReply {
  const { app, request, session, me } = context;
  let error: string | undefined;
  if (request.method === "POST") {
    if (request.form.get("understood") === "yes") {
      app.backupPending = false;
      return { redirect: "/" };
    }
    error = t("Tick the box to confirm that you have read this.");
  }
  return page(
    context,
    { title: t("Back up your key"), status: error === undefined ? 200 : 422 },
    problem(error),
    html`<p>${t("Your identity is ready. It is stored in this file:")}</p>
<p class="copyable"><code id="key-path">${join(app.home, "identity.key")}</code> <button type="button" class="secondary" data-copy="key-path" hidden>${t("Copy path")}</button></p>
<ul>
<li><strong>${t("If you lose the file, your identity is gone.")}</strong> ${t("Nobody can restore it, and there is no password reset.")}</li>
<li><strong>${t("Anyone who has the file can sign as you.")}</strong> ${t("It is not encrypted, and a copied key cannot be cancelled.")}</li>
</ul>
<p>${t('Copy it now to a place only you can reach, such as a USB stick you keep at home. Do not send it by e-mail or chat. If you do not see the folder in your file manager, turn on "show hidden files".')}</p>
<p>${t("Your full identity, which you can share:")} <code>${me.identity.id}</code></p>
<form method="post" action="${session.base}/backup">${formToken(context)}
${agree("understood", t("I have backed up the file, or accept that I can lose this identity."))}
<div class="actions"><button>${t("Continue")}</button></div></form>`,
  );
}
