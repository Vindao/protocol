// Keeps the page current and adds copy buttons. Everything else works without this script.
const POLL_MS = 2000;
const GERMAN = {
  "Show it": "Anzeigen",
  "Updated with new activity.": "Aktualisiert: Es gibt Neues.",
  "This session has ended. Open the new link shown in the window that runs Vindao.":
    "Diese Sitzung ist beendet. Starte Vindao noch einmal über das Symbol, oder öffne den neuen Link.",
  "There is new activity.": "Es gibt Neues.",
  "There is new activity. You will see it when you are done here.":
    "Es gibt Neues. Du siehst es, wenn du hier fertig bist.",
  "Vindao is not running. Start it again and open the new link it prints.":
    "Vindao läuft nicht. Starte es noch einmal.",
  "Copied.": "Kopiert.",
};
const t = (text) => (document.documentElement.lang === "de" ? GERMAN[text] : text);

const { base, live } = document.body.dataset;
let shown = document.body.dataset.version;
let written = false;

const notice = document.getElementById("notice");

function announce(text, action) {
  notice.replaceChildren(document.createTextNode(text));
  if (!action) return;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = t("Show it");
  button.addEventListener("click", action);
  notice.append(" ", button);
}

/** Replacing the page would lose what someone has typed, opened or focused. */
function busy() {
  const main = document.getElementById("main");
  return (
    written ||
    main.querySelector("details[open]") !== null ||
    (main !== document.activeElement && main.contains(document.activeElement))
  );
}

async function refresh() {
  const response = await fetch(location.href);
  if (!response.ok) return;
  const next = new DOMParser().parseFromString(await response.text(), "text/html");
  for (const selector of ["main", "header"]) {
    const [current, updated] = [document, next].map((page) => page.querySelector(selector));
    if (selector === "header" && current.contains(document.activeElement)) continue;
    current.replaceWith(document.adoptNode(updated));
  }
  document.title = next.title;
  shown = next.body.dataset.version;
  written = false;
  showCopyButtons();
  announce(t("Updated with new activity."));
  setTimeout(() => {
    if (notice.textContent === t("Updated with new activity.")) notice.replaceChildren();
  }, 8000);
}

async function poll() {
  try {
    const response = await fetch(`${base}/version`);
    if (!response.ok) {
      announce(
        t("This session has ended. Open the new link shown in the window that runs Vindao."),
      );
      return;
    }
    const version = await response.text();
    if (version !== shown) {
      if (live === "yes" && !busy()) {
        await refresh();
      } else {
        shown = version;
        if (live === "yes") announce(t("There is new activity."), refresh);
        else announce(t("There is new activity. You will see it when you are done here."));
      }
    }
  } catch {
    announce(t("Vindao is not running. Start it again and open the new link it prints."));
  }
  setTimeout(poll, POLL_MS);
}

function showCopyButtons() {
  for (const button of document.querySelectorAll("[data-copy]")) button.hidden = false;
}

document.addEventListener("input", () => {
  written = true;
});
document.addEventListener("click", async (event) => {
  const button = event.target.closest?.("[data-copy]");
  if (!button) return;
  await navigator.clipboard.writeText(document.getElementById(button.dataset.copy).textContent);
  announce(t("Copied."));
});

showCopyButtons();
document.querySelector(".problem")?.focus();
setTimeout(poll, POLL_MS);
