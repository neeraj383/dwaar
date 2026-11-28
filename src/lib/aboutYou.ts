// "About you" (Part 31): optional questions for people looking (rent, buy, stay) and for people listing, each with the
// reason we ask. Pure, so the page, the API and the tests agree. Answers are private: never shown to other people,
// included in the data export, erased with the account, and the person can clear them at any time.
//
// Deliberately NOT asked: religion, caste, food habits, marital status. They invite discrimination and aren't needed.

export type Choice = { value: string; label: string };
export type Question = { key: string; label: string; why: string; choices: Choice[]; multi?: boolean };

const c = (o: Record<string, string>): Choice[] => Object.entries(o).map(([value, label]) => ({ value, label }));

export const LANGS = c({ en: "English", hi: "हिन्दी Hindi", kn: "ಕನ್ನಡ Kannada", ta: "தமிழ் Tamil", te: "తెలుగు Telugu", mr: "मराठी Marathi", bn: "বাংলা Bengali", ml: "മലയാളം Malayalam", gu: "ગુજરાતી Gujarati" });

export const SEEKER_QUESTIONS: Question[] = [
  { key: "looking", label: "What are you looking for?", why: "To pick homes to rent, buy or stay in for you.", choices: c({ rent: "A home to rent", buy: "A home to buy", stay: "A short stay" }), multi: true },
  { key: "who", label: "Who's moving or staying?", why: "To show homes whose owners welcome you.", choices: c({ family: "Family", bachelor_men: "Bachelor (men)", bachelor_women: "Bachelor (women)", company: "Company lease", couple: "Couple", students: "Students" }) },
  { key: "people", label: "How many people?", why: "To suggest the right size of home.", choices: c({ "1": "Just me", "2": "2", "3-4": "3 or 4", "5+": "5 or more" }) },
  { key: "pets", label: "Any pets?", why: "To show pet-friendly homes first.", choices: c({ yes: "Yes", no: "No" }) },
  { key: "vehicle", label: "Do you need parking?", why: "To show homes with the parking you need.", choices: c({ car: "For a car", bike: "For a bike", none: "No" }) },
  { key: "work", label: "Where do you work or study?", why: "To work out your commute on every home.", choices: [] }, // filled from lib/commute.ts HUBS
  { key: "lang", label: "Which language do you prefer?", why: "Switches the app to it (new languages are in beta).", choices: LANGS },
];

export const LISTER_QUESTIONS: Question[] = [
  { key: "role", label: "How are you connected to the home?", why: "We list homes from owners and their families, not brokers.", choices: c({ owner: "I own it", family: "Family member of the owner", caretaker: "Caretaker for the owner" }) },
  { key: "homes", label: "How many homes do you have to let or sell?", why: "Helps us build tools for owners with several homes.", choices: c({ "1": "One", "2-3": "2 or 3", "4+": "4 or more" }) },
  { key: "lives", label: "Where do you live?", why: "Helps us plan help with tours and visits for owners who live far away.", choices: c({ same: "In the same city", other: "In another city", abroad: "Abroad (NRI)" }) },
  { key: "visit_time", label: "When are you free for visits?", why: "Helps us suggest visit times in a later update.", choices: c({ morning: "Mornings", afternoon: "Afternoons", evening: "Evenings", weekend: "Weekends only" }), multi: true },
  { key: "lang", label: "Which language do you prefer?", why: "Switches the app to it (new languages are in beta).", choices: LANGS },
  { key: "heard", label: "How did you hear about us?", why: "So we know where to tell more owners.", choices: c({ friend: "A friend or family", whatsapp: "WhatsApp", social: "Instagram or Facebook", search: "Google", other: "Somewhere else" }) },
];

export type AboutAnswers = Record<string, string | string[]>;
export type AboutYou = { seeker: AboutAnswers; lister: AboutAnswers };

// Checks what the page sent. Unknown questions and values are dropped (never an error: every question is optional).
// workHubs: the commute hub slugs (the "work" question's choices).
export function cleanAnswers(input: unknown, questions: Question[], workHubs: Set<string>): AboutAnswers {
  const o = (input && typeof input === "object" && !Array.isArray(input) ? input : {}) as Record<string, unknown>;
  const out: AboutAnswers = {};
  for (const q of questions) {
    const v = o[q.key];
    const ok = (x: unknown): x is string => typeof x === "string" && (q.key === "work" ? workHubs.has(x) : q.choices.some((ch) => ch.value === x));
    if (q.multi) {
      const list = Array.isArray(v) ? [...new Set(v.filter(ok))] : [];
      if (list.length) out[q.key] = list;
    } else if (ok(v)) out[q.key] = v;
  }
  return out;
}

export function parseAbout(json: string | null | undefined): AboutYou {
  try {
    const o = json ? JSON.parse(json) : {};
    return { seeker: o.seeker && typeof o.seeker === "object" ? o.seeker : {}, lister: o.lister && typeof o.lister === "object" ? o.lister : {} };
  } catch {
    return { seeker: {}, lister: {} };
  }
}

export const answeredCount = (a: AboutAnswers) => Object.keys(a).length;

// One value of an answer (the first, for multi-choice).
export const one = (a: AboutAnswers, key: string): string | null => {
  const v = a[key];
  return Array.isArray(v) ? v[0] ?? null : v ?? null;
};
