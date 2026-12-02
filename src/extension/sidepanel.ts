import type { FieldReport, PageReport } from "../page/report";
import type { Request, Response } from "./messages";
import { getFacts, getResume, saveFact } from "./storage";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** One entry per page filled in this tab, so earlier pages stay reviewable after Next. */
let pages: { url: string; report: PageReport }[] = [];
let tabId: number | undefined;

const REASONS: Record<string, string> = {
  unknown: "No saved fact covers this.",
  "missing-fact": "You haven't saved this fact yet.",
  ambiguous: "More than one saved fact could fit, e.g. which country is meant.",
  "no-option": "Your saved answer doesn't clearly match any option.",
  yours: "Yours to write. Nothing here is saved or reused.",
  "other-file": "An upload other than your resume.",
  "did-not-stick": "Tried to fill it, but the page didn't accept the value.",
};

const STOPPED: Record<PageReport["stoppedAt"], string> = {
  submit: "Stopped at the submit button. Review everything, then submit yourself.",
  "needs-you": "Waiting on required questions below before moving to the next page.",
  "next-blocked": "Pressed Next, but the site stayed on this page. Look for its error message.",
  "unclear-button": "Stopped: couldn't tell which button goes to the next page.",
  "no-buttons": "Stopped: no Next button found. Scroll the page to check.",
  "page-limit": "Stopped after 10 pages, to be safe.",
};

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  // For testing the panel in a normal tab: sidepanel.html?tab=<id> targets that tab.
  const pinned = Number(new URLSearchParams(location.search).get("tab"));
  if (pinned) return chrome.tabs.get(pinned);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function send(msg: Request): Promise<Response | undefined> {
  if (tabId === undefined) return undefined;
  try {
    return (await chrome.tabs.sendMessage(tabId, msg)) as Response | undefined;
  } catch {
    return undefined;
  }
}

async function showSetup() {
  const [facts, resume] = await Promise.all([getFacts(), getResume()]);
  const missing: string[] = [];
  if (!Object.keys(facts).length) missing.push("no saved facts yet");
  if (!resume) missing.push("no resume chosen");
  $("setup").innerHTML = "";
  if (missing.length) {
    const div = el("div", "status", `Setup: ${missing.join(", ")}. `);
    const b = el("button", "link", "Open My facts");
    b.onclick = () => chrome.runtime.openOptionsPage();
    div.append(b);
    $("setup").append(div);
  }
}

/**
 * Sites in the current tab (the page plus any embedded form frames), kept ready so the
 * permission prompt can open straight from the Fill click, as Chrome requires.
 */
let siteOrigins: string[] = [];

async function refreshSites() {
  const tab = await activeTab();
  if (!tab?.id) return;
  const frames = (await chrome.webNavigation.getAllFrames({ tabId: tab.id }).catch(() => null)) ?? [];
  const urls = [tab.url ?? "", ...frames.map((f) => f.url)];
  siteOrigins = [...new Set(urls.filter((u) => /^https?:/.test(u)).map((u) => `${new URL(u).origin}/*`))];
}

/** Asks once per site. Already-allowed sites don't prompt again. */
function askForSites(): Promise<boolean> {
  if (!siteOrigins.length) return Promise.resolve(false);
  return chrome.permissions.request({ origins: siteOrigins }).catch(() => false);
}

async function inject(id: number): Promise<boolean> {
  try {
    await chrome.scripting.executeScript({ target: { tabId: id, allFrames: true }, files: ["content.js"] });
    return true;
  } catch {
    // Some embedded frame isn't allowed: fall back to the page itself.
    try {
      await chrome.scripting.executeScript({ target: { tabId: id }, files: ["content.js"] });
      return true;
    } catch {
      return false;
    }
  }
}

async function fill() {
  const allowed = askForSites(); // first, while the click still counts as yours
  const tab = await activeTab();
  tabId = tab?.id;
  if (!(await allowed) || tabId === undefined) {
    setStatus("Job Autofill needs your permission to read this site. Press Fill and choose Allow. It only runs when you press Fill.");
    return;
  }
  if (!(await inject(tabId))) {
    setStatus("Chrome doesn't let extensions run on this page (for example Chrome's own pages or the Web Store).");
    return;
  }
  const button = $<HTMLButtonElement>("fill");
  button.disabled = true;
  button.textContent = "Filling…";
  setStatus("Filling. Your resume goes first, then it waits for the site to read it.", true);
  const [facts, resume] = await Promise.all([getFacts(), getResume()]);
  const res = await send({ type: "fill", facts, resume });
  button.disabled = false;
  button.textContent = "Fill again";

  if (res?.type !== "filled") {
    setStatus("No application form found on this page. If the form is on a later step, open it and press Fill again.");
    return;
  }
  const existing = pages.find((p) => p.url === res.url);
  if (existing) existing.report = res.report;
  else pages.push({ url: res.url, report: res.report });
  render();
}

function setStatus(text: string, ok = false) {
  $("status").innerHTML = "";
  $("status").append(el("div", ok ? "status ok" : "status", text));
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function current(): PageReport | undefined {
  return pages[pages.length - 1]?.report;
}

function render() {
  const report = current();
  if (!report) return;
  const needs = report.fields.filter((f) => f.status === "needs-you");
  const requiredLeft = needs.filter((f) => f.required).length;
  let status = STOPPED[report.stoppedAt];
  if (report.pagesAdvanced) status += ` Moved forward ${report.pagesAdvanced} page${report.pagesAdvanced > 1 ? "s" : ""}.`;
  if (requiredLeft) status += ` ${requiredLeft} required question${requiredLeft > 1 ? "s" : ""} still need you.`;
  setStatus(status, report.stoppedAt === "submit" && !requiredLeft);

  const needsBox = $("needs");
  needsBox.innerHTML = "";
  if (needs.length) {
    needsBox.append(el("h2", "", `Needs you (${needs.length})`));
    // Required first, then in page order.
    for (const f of [...needs].sort((a, b) => Number(b.required) - Number(a.required))) needsBox.append(needCard(f));
  }
  renderSummary();
}

function needCard(f: FieldReport): HTMLElement {
  const card = el("div", "card");
  const q = el("div", "q", f.label || "(unlabelled field)");
  if (f.required) q.append(el("span", "req", " required"));
  card.append(q, el("div", "why", REASONS[f.reason ?? "unknown"] ?? ""));

  if (f.kind === "file") {
    const show = el("button", "", "Show on page");
    show.onclick = () => send({ type: "reveal", key: f.key });
    card.append(el("div", "why", "Upload this yourself on the page."), show);
    return card;
  }

  let input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  if (f.options?.length) {
    input = el("select");
    input.append(new Option("Choose…", ""));
    for (const o of f.options) input.append(new Option(o, o));
  } else if (f.kind === "textarea" || f.reason === "yours") {
    input = el("textarea");
    input.placeholder = "Type your answer. It's entered exactly as written.";
  } else {
    input = el("input");
    input.type = "text";
  }

  const save = el("input");
  save.type = "checkbox";
  const canSave = !!f.saveAs && f.reason !== "yours";
  const saveLabel = el("label");
  saveLabel.append(save, "Save for next time");

  const enter = el("button", "primary", "Enter");
  const show = el("button", "", "Show on page");
  const note = el("span", "muted");
  show.onclick = () => send({ type: "reveal", key: f.key });
  enter.onclick = async () => {
    const value = input.value;
    if (!value.trim()) return;
    enter.disabled = true;
    const res = await send({ type: "answer", key: f.key, value });
    enter.disabled = false;
    if (res?.type !== "answered" || !res.field || res.field.status !== "answered") {
      note.textContent = "The page didn't accept that. Try entering it on the page directly.";
      return;
    }
    if (canSave && save.checked) await saveFact(f.saveAs!, value);
    Object.assign(f, res.field);
    render();
  };

  card.append(input);
  const row = el("div", "row");
  row.style.marginTop = "8px";
  row.append(enter, show);
  if (canSave) row.append(saveLabel);
  row.append(note);
  card.append(row);
  return card;
}

const SUMMARY_GROUPS: { status: FieldReport["status"]; title: string; tag: string; tagClass: string }[] = [
  { status: "parsed", title: "Check these: the site filled them from your resume", tag: "check", tagClass: "warn" },
  { status: "corrected", title: "Corrected from your saved facts", tag: "corrected", tagClass: "ok" },
  { status: "filled", title: "Filled from your saved facts", tag: "filled", tagClass: "ok" },
  { status: "answered", title: "Answered by you", tag: "you", tagClass: "ok" },
  { status: "uploaded", title: "Uploaded", tag: "resume", tagClass: "ok" },
  { status: "kept", title: "Already had a value, left alone", tag: "kept", tagClass: "" },
  { status: "left", title: "Never touched: consents and certifications are yours", tag: "yours", tagClass: "warn" },
];

function renderSummary() {
  const box = $("summary");
  box.innerHTML = "";
  pages.forEach((page, i) => {
    if (pages.length > 1) box.append(el("h2", "", `Page ${i + 1}: ${new URL(page.url).pathname}`));
    for (const g of SUMMARY_GROUPS) {
      const fields = page.report.fields.filter((f) => f.status === g.status);
      if (!fields.length) continue;
      box.append(el("h2", "", `${g.title} (${fields.length})`));
      const ul = el("ul", "summary");
      for (const f of fields) {
        const li = el("li");
        const left = el("div");
        left.append(el("div", "", f.label || "(unlabelled field)"));
        if (f.value) left.append(el("div", "val", f.value));
        left.style.cursor = "pointer";
        left.onclick = () => send({ type: "reveal", key: f.key });
        li.append(left, el("span", `tag ${g.tagClass}`, g.tag));
        ul.append(li);
      }
      box.append(ul);
    }
  });
}

$("fill").onclick = fill;
$("open-facts").onclick = () => chrome.runtime.openOptionsPage();
chrome.storage.onChanged.addListener(showSetup);
// A different tab means a different application: start a fresh summary.
chrome.tabs.onActivated.addListener(({ tabId: id }) => {
  refreshSites();
  if (id === tabId) return;
  tabId = id;
  pages = [];
  $("needs").innerHTML = "";
  $("summary").innerHTML = "";
  $("status").innerHTML = "";
  $<HTMLButtonElement>("fill").textContent = "Fill";
});
chrome.tabs.onUpdated.addListener((_id, change) => change.status === "complete" && refreshSites());
chrome.webNavigation.onCompleted.addListener(() => refreshSites());
refreshSites();
showSetup();
