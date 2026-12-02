import { CATALOG, type FactGroup } from "../catalog";
import type { Facts } from "../match";
import { getFacts, getResume, setFacts, setResume } from "./storage";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let facts: Facts = {};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function renderCatalog() {
  const box = $("groups");
  box.innerHTML = "";
  const groups = [...new Set(CATALOG.map((f) => f.group))] as FactGroup[];
  for (const group of groups) {
    box.append(el("h2", "", group));
    const fs = el("fieldset");
    if (group === "Voluntary self-identification") {
      fs.append(el("p", "muted", "Optional. Blank means you're asked each time. \"Prefer not to say\" matches any decline option."));
    }
    for (const def of CATALOG.filter((f) => f.group === group)) {
      const row = el("div", "fact");
      const label = el("label", "", def.label);
      label.htmlFor = `fact-${def.id}`;
      const right = el("div");
      const input = el("input");
      input.type = "text";
      input.id = `fact-${def.id}`;
      input.dataset.fact = def.id;
      input.value = facts[def.id] ?? "";
      if (def.choices) {
        const list = el("datalist");
        list.id = `choices-${def.id}`;
        def.choices.forEach((c) => list.append(new Option(c)));
        input.setAttribute("list", list.id);
        right.append(list);
      }
      right.append(input);
      if (def.hint) right.append(el("div", "hint", def.hint));
      row.append(label, right);
      fs.append(row);
    }
    box.append(fs);
  }
}

function renderExtras() {
  const skills = Object.entries(facts).filter(([k]) => k.startsWith("years:"));
  const custom = Object.entries(facts).filter(([k]) => k.startsWith("q:"));
  const list = (entries: [string, string][], prefix: string, empty: string) => {
    if (!entries.length) return el("div", "muted", empty);
    const ul = el("ul", "summary");
    for (const [k, v] of entries) {
      const li = el("li");
      const left = el("div");
      left.append(el("div", "", k.slice(prefix.length)), el("div", "val", v));
      const del = el("button", "", "Delete");
      del.onclick = async () => {
        delete facts[k];
        await setFacts(facts);
        renderExtras();
      };
      li.append(left, del);
      ul.append(li);
    }
    return ul;
  };
  $("skills").replaceChildren(list(skills, "years:", "None yet. Questions like \"Years of experience with Python?\" ask you, and can save here."));
  $("custom").replaceChildren(list(custom, "q:", "None yet. Use \"Save for next time\" in the side panel."));
}

async function save() {
  for (const input of document.querySelectorAll<HTMLInputElement>("input[data-fact]")) {
    facts[input.dataset.fact!] = input.value.trim();
  }
  await setFacts(facts);
  facts = await getFacts();
  $("saved").textContent = `Saved ${new Date().toLocaleTimeString()}`;
}

function toBase64(buf: ArrayBuffer): string {
  let s = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function showResume() {
  const r = await getResume();
  $("resume-name").textContent = r ? `Using ${r.name}` : "No resume chosen";
}

$("resume-file").addEventListener("change", async (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  await setResume({ name: file.name, type: file.type || "application/pdf", base64: toBase64(await file.arrayBuffer()) });
  await showResume();
});

$("import").onclick = () => $("import-file").click();
$("import-file").addEventListener("change", async (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    const incoming = JSON.parse(await file.text()) as Record<string, unknown>;
    const entries = Object.entries(incoming.facts ?? incoming).filter(([, v]) => typeof v === "string") as [string, string][];
    // Imported values fill the form for you to check; nothing is stored until you press Save.
    for (const [k, v] of entries) facts[k] = v;
    renderCatalog();
    renderExtras();
    $("saved").textContent = `Imported ${entries.length} facts. Check them, then press Save.`;
  } catch {
    $("saved").textContent = "That file isn't a facts JSON file.";
  }
});

$("export").onclick = async () => {
  await save();
  const blob = new Blob([JSON.stringify({ facts }, null, 2)], { type: "application/json" });
  const a = el("a");
  a.href = URL.createObjectURL(blob);
  a.download = `job-autofill-facts-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  $("saved").textContent = "Backup downloaded. It contains your personal details; keep it private.";
};

$("add-skill").onclick = async () => {
  const name = $<HTMLInputElement>("skill-name").value.trim().toLowerCase();
  const years = $<HTMLInputElement>("skill-years").value.trim();
  if (!name || !years) return;
  facts[`years:${name}`] = years;
  await setFacts(facts);
  $<HTMLInputElement>("skill-name").value = "";
  $<HTMLInputElement>("skill-years").value = "";
  renderExtras();
};

$("save").onclick = save;

(async () => {
  facts = await getFacts();
  renderCatalog();
  renderExtras();
  await showResume();
})();
