import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import { decide } from "./match";

/**
 * Labels as they appear on real Greenhouse, Lever, Ashby and Workday forms (company names replaced).
 * Every fact is saved, so each label must land on exactly the expected fact.
 */
const everything = Object.fromEntries(CATALOG.map((f) => [f.id, `<${f.id}>`]));

const cases: [label: string, factId: string][] = [
  ["First Name*", "first_name"],
  ["Last Name*", "last_name"],
  ["Full name✱", "full_name"],
  ["Full Name", "full_name"],
  ["Name", "full_name"],
  ["Preferred Name | What would you like us to call you?", "preferred_name"],
  ["Email*", "email"],
  ["Phone*", "phone"],
  ["Location (City)*", "location"],
  ["Current location ✱", "location"],
  ["Current Location", "location"],
  ["Country*", "country"],
  ["Current company", "current_company"],
  ["LinkedIn Profile", "linkedin"],
  ["LinkedIn URL", "linkedin"],
  ["GitHub URL", "github"],
  ["Portfolio URL", "website"],
  ["School*", "school"],
  ["Degree*", "degree"],
  ["Which university are you currently attending or did you last attend? Please select \"Other (School Not Listed)\" if your school is not listed.✱", "school"],
  ["Please include your intended graduation year for the degree or relevant learning program that you are currently pursuing or have completed.✱", "grad_year"],
  ["Please include your intended graduation month for the degree or relevant learning program that you are currently pursuing or have completed.✱", "grad_month"],
  ["Are you legally work authorized to work in the US?*", "authorized_us"],
  ["Will you now (or in the future) require visa sponsorship in order to work in the US?*", "sponsorship_us"],
  ["Will you now or in the future require sponsorship for employment visa status (e.g., H-1B, etc.)?✱", "sponsorship_us"],
  ["What pronouns would you like our team to use when addressing you?", "pronouns"],
  ["What is your race or ethnicity?*", "race"],
  ["What is your military status?*", "veteran"],
  ["What is your disability status?*", "disability"],
  ["Do you identify as part of the LGBTQ+ community?", "sexual_orientation"],
  // Workday-style labels
  ["Given Name(s)*", "first_name"],
  ["Family Name*", "last_name"],
  ["Email Address*", "email"],
  ["Phone Number*", "phone"],
  ["Address Line 1*", "address"],
  ["City*", "city"],
  ["State/Province*", "province_state"],
  ["Province or Territory", "province_state"],
  ["Postal Code*", "postal_code"],
  ["School or University*", "school"],
  ["Field of Study", "discipline"],
];

describe("real form labels", () => {
  it.each(cases)("%s -> %s", (label, factId) => {
    expect(decide({ label, kind: "text", required: true }, everything)).toMatchObject({ action: "fill", factId });
  });
});

describe("real labels that look like a fact but are not", () => {
  it.each([
    "Name Pronunciation | How do you pronounce your name?",
    "Have you ever worked for Acme as an employee, intern or contractor?",
    "Are you willing to work from the office(s) listed on the job description?*",
    "Phone Device Type*",
    "Country Phone Code*",
    "Phone Extension",
  ])("asks you about %s", (label) => {
    expect(decide({ label, kind: "text", required: true }, everything)).toMatchObject({ action: "ask", reason: "unknown" });
  });
});

