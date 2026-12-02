/**
 * Every fact the filler knows how to recognize. Each entry says which question
 * labels it answers. Labels are normalized first (lowercase, no asterisks).
 * A question matching more than one entry is ambiguous and gets asked, never guessed.
 */
export interface FactDef {
  id: string;
  label: string;
  group: FactGroup;
  /** Hint shown under the input on the My facts page. */
  hint?: string;
  /** Suggested answers for the My facts page; values are still free text. */
  choices?: string[];
  match: RegExp;
  /** Labels that look like a match but are not, e.g. "preferred first name". */
  except?: RegExp;
}

export type FactGroup =
  | "Contact"
  | "Links"
  | "Education"
  | "Work"
  | "Eligibility"
  | "Availability"
  | "Voluntary self-identification";

const YES_NO = ["Yes", "No"];
const DECLINE = "Prefer not to say";

export const CATALOG: FactDef[] = [
  // Contact
  { id: "first_name", label: "First name", group: "Contact", match: /\bfirst name\b|\bgiven name\b/, except: /preferred|nick/ },
  { id: "last_name", label: "Last name", group: "Contact", match: /\blast name\b|\bsurname\b|\bfamily name\b/ },
  { id: "full_name", label: "Full name", group: "Contact", match: /^(full |legal |your )?name$|^full legal name$/ },
  { id: "preferred_name", label: "Preferred name", group: "Contact", match: /preferred (first )?name|nickname/ },
  { id: "pronouns", label: "Pronouns", group: "Contact", match: /\bpronouns?\b/ },
  { id: "email", label: "Email", group: "Contact", match: /\be-?mail\b/ },
  { id: "phone", label: "Phone", group: "Contact", match: /\bphone\b|\bmobile\b|\bcell\b/, except: /code|extension|type/ },
  { id: "location", label: "Current location (city, province/state)", group: "Contact", hint: "e.g. Waterloo, ON", match: /^(current )?location( city)?$|^(current )?city.*(state|province)|where are you (currently )?(located|based)/ },
  { id: "city", label: "City", group: "Contact", hint: "e.g. Waterloo", match: /^(current )?city$|^city of residence$/ },
  { id: "province_state", label: "Province / state", group: "Contact", hint: "e.g. Ontario", match: /^(state|province)( or (territory|province|state))?$|^state ?\/ ?province$|^province ?\/ ?state$|^region$/ },
  { id: "address", label: "Street address", group: "Contact", match: /^(street |home |mailing )?address( line 1)?$/ },
  { id: "postal_code", label: "Postal / ZIP code", group: "Contact", match: /postal|\bzip\b/ },
  { id: "country", label: "Country of residence", group: "Contact", match: /^country$|country of residence|^current country$/ },

  // Links
  { id: "linkedin", label: "LinkedIn URL", group: "Links", match: /linkedin/ },
  { id: "github", label: "GitHub URL", group: "Links", match: /github/ },
  { id: "website", label: "Personal website / portfolio", group: "Links", match: /website|portfolio|personal (site|url)/, except: /linkedin|github/ },

  // Education
  { id: "school", label: "School", group: "Education", match: /^(school|university|college|institution)( or (university|college|school))?( name)?$|^(current |most recent )?(school|university)( name)?$|which (school|university)/ },
  { id: "degree", label: "Degree", group: "Education", hint: "e.g. Bachelor's Degree", match: /^degree( type)?$|highest (level of )?(education|degree)|degree you are pursuing/ },
  { id: "discipline", label: "Major / field of study", group: "Education", hint: "e.g. Computer Science", match: /\bmajor\b|discipline|field of study|area of study/ },
  { id: "grad_date", label: "Expected graduation date", group: "Education", hint: "Written exactly as you want it entered, e.g. April 2028", match: /graduat/, except: /year|month/ },
  { id: "grad_month", label: "Expected graduation month", group: "Education", hint: "e.g. April", match: /graduat.*month|month of graduat/ },
  { id: "grad_year", label: "Expected graduation year", group: "Education", hint: "e.g. 2028", match: /graduat.*year|year of graduat/ },
  { id: "gpa", label: "GPA / average", group: "Education", match: /\bgpa\b|grade point|cumulative average/ },
  { id: "enrolled", label: "Currently enrolled as a student?", group: "Education", choices: YES_NO, match: /^are you (currently )?(enrolled|a (current )?student)|^currently enrolled/ },

  // Work
  { id: "current_company", label: "Current or most recent company", group: "Work", match: /current (company|employer)|most recent (company|employer)/ },
  { id: "current_title", label: "Current or most recent job title", group: "Work", match: /current (job )?(title|role|position)|most recent (job )?title/ },

  // Eligibility
  { id: "authorized_ca", label: "Legally authorized to work in Canada?", group: "Eligibility", choices: YES_NO, match: /(authori[sz]ed|eligible|permitted|legally able|right) to work|work authori[sz]ation|work permit/ },
  { id: "authorized_us", label: "Legally authorized to work in the US?", group: "Eligibility", choices: YES_NO, match: /(authori[sz]ed|eligible|permitted|legally able|right) to work|work authori[sz]ation|work permit/ },
  { id: "sponsorship_ca", label: "Will you need visa sponsorship for Canada?", group: "Eligibility", choices: YES_NO, match: /sponsor|\bvisa\b/ },
  { id: "sponsorship_us", label: "Will you need visa sponsorship for the US?", group: "Eligibility", choices: YES_NO, match: /sponsor|\bvisa\b/ },
  { id: "over_18", label: "18 or older?", group: "Eligibility", choices: YES_NO, match: /(18|eighteen) (years|or older)|of legal (working )?age/ },
  { id: "relocate", label: "Willing to relocate?", group: "Eligibility", choices: YES_NO, match: /relocat/ },

  // Availability
  { id: "work_term", label: "Next work term", group: "Availability", hint: "e.g. Summer 2027 (May–Aug)", match: /work term|co-?op term|internship term|which term|term are you (applying|available)|season/ },
  { id: "term_length", label: "Work term length", group: "Availability", hint: "e.g. 4 months", match: /(term|internship|co-?op) (length|duration)|how (many months|long)/ },
  { id: "start_date", label: "Earliest start date", group: "Availability", hint: "e.g. May 4, 2027", match: /^(earliest |desired |available |preferred )?start date$|available to start|earliest (possible )?(start|date)|when can you start/ },

  // Voluntary self-identification. Leave blank to be asked every time.
  { id: "gender", label: "Gender", group: "Voluntary self-identification", choices: [DECLINE], match: /\bgender\b/, except: /identity.*trans|transgender/ },
  { id: "transgender", label: "Transgender?", group: "Voluntary self-identification", choices: [...YES_NO, DECLINE], match: /transgender/ },
  { id: "hispanic", label: "Hispanic or Latino?", group: "Voluntary self-identification", choices: [...YES_NO, DECLINE], match: /hispanic|latin[oax]/ },
  { id: "race", label: "Race / ethnicity", group: "Voluntary self-identification", choices: [DECLINE], match: /\brace\b|ethnicit/, except: /hispanic|latin[oax]/ },
  { id: "sexual_orientation", label: "Sexual orientation", group: "Voluntary self-identification", choices: [DECLINE], match: /sexual orientation|lgbt/ },
  { id: "veteran", label: "Veteran status", group: "Voluntary self-identification", choices: [DECLINE], match: /veteran|military/ },
  { id: "disability", label: "Disability status", group: "Voluntary self-identification", choices: [DECLINE], match: /disabilit/ },
  { id: "indigenous", label: "Indigenous?", group: "Voluntary self-identification", choices: [...YES_NO, DECLINE], match: /indigenous|aboriginal|first nations/ },
  { id: "visible_minority", label: "Visible minority / racialized?", group: "Voluntary self-identification", choices: [...YES_NO, DECLINE], match: /visible minority|raciali[sz]ed/ },
];

export const COUNTRY_SPECIFIC: Record<string, { ca: string; us: string }> = {
  authorized: { ca: "authorized_ca", us: "authorized_us" },
  sponsorship: { ca: "sponsorship_ca", us: "sponsorship_us" },
};

/** "How many years of experience with Python?" -> per-skill fact "years:python". */
export const YEARS_OF_SKILL = /(?:how many )?years (?:of )?(?:professional |hands-on |work )?experience (?:do you have )?(?:with|in|using) (.+?)\??$/;
