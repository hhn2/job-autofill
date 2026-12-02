import type { Facts } from "../match";
import type { ResumeFile } from "../page/widgets";

/** Everything stays in this browser profile on this computer. Not encrypted: no passwords, SIN or date of birth. */
export async function getFacts(): Promise<Facts> {
  return ((await chrome.storage.local.get("facts")).facts as Facts) ?? {};
}

export async function setFacts(facts: Facts): Promise<void> {
  const clean = Object.fromEntries(Object.entries(facts).filter(([, v]) => v.trim() !== ""));
  await chrome.storage.local.set({ facts: clean });
}

export async function saveFact(id: string, value: string): Promise<void> {
  await setFacts({ ...(await getFacts()), [id]: value });
}

export async function getResume(): Promise<ResumeFile | undefined> {
  return (await chrome.storage.local.get("resume")).resume as ResumeFile | undefined;
}

export async function setResume(resume: ResumeFile): Promise<void> {
  await chrome.storage.local.set({ resume });
}
