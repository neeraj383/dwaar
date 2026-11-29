// The first-visit tour's words (2026-11-30), kept apart from the main dictionaries: the tour is downloaded only on
// someone's first visit, so its words travel with it and never sit in the home page itself. English, Hindi and
// Kannada (the fully translated languages); the others show English. Drafts, like the rest: needs a native speaker.
export type CoachText = { count: string; skip: string; back: string; next: string; done: string; tips: { title: string; body: string }[] };

const en: CoachText = {
  count: "{i} of {n}", skip: "Skip tour", back: "Back", next: "Next", done: "Got it",
  tips: [
    { title: "Search your way", body: "Pick an area, budget and size. Typing \"2bhk in HSR under 30k\" works too." },
    { title: "Verified means filmed on the spot", body: "The owner filmed the tour inside the home, with our app, at the map pin. No brokers' stock photos." },
    { title: "Shortlist with the heart", body: "Save homes you like, add notes, and compare up to 3 side by side." },
    { title: "Visits and chat, number hidden", body: "Log in to book a visit or message an owner. Your phone number is never shown." },
  ],
};

const hi: CoachText = {
  count: "{n} में से {i}", skip: "टूर छोड़ें", back: "पीछे", next: "आगे", done: "समझ गया",
  tips: [
    { title: "अपने तरीके से खोजें", body: "इलाका, बजट और साइज़ चुनें। \"2bhk in HSR under 30k\" लिखना भी चलता है।" },
    { title: "जाँचा हुआ मतलब मौके पर फ़िल्माया गया", body: "मालिक ने टूर हमारे ऐप से, घर के अंदर, मैप पिन पर ही फ़िल्माया है। ब्रोकर की पुरानी फ़ोटो नहीं।" },
    { title: "दिल से शॉर्टलिस्ट करें", body: "पसंद के घर सेव करें, नोट लिखें, और 3 घरों की साथ-साथ तुलना करें।" },
    { title: "विज़िट और चैट, नंबर छिपा रहता है", body: "विज़िट बुक करने या मालिक को मैसेज करने के लिए लॉग इन करें। आपका फ़ोन नंबर कभी नहीं दिखता।" },
  ],
};

const kn: CoachText = {
  count: "{n} ರಲ್ಲಿ {i}", skip: "ಪರಿಚಯ ಬಿಡಿ", back: "ಹಿಂದೆ", next: "ಮುಂದೆ", done: "ಅರ್ಥವಾಯಿತು",
  tips: [
    { title: "ನಿಮ್ಮ ರೀತಿಯಲ್ಲಿ ಹುಡುಕಿ", body: "ಪ್ರದೇಶ, ಬಜೆಟ್ ಮತ್ತು ಗಾತ್ರ ಆರಿಸಿ. \"2bhk in HSR under 30k\" ಎಂದು ಟೈಪ್ ಮಾಡಿದರೂ ಸಾಕು." },
    { title: "ಪರಿಶೀಲಿಸಿದ ಎಂದರೆ ಸ್ಥಳದಲ್ಲೇ ಚಿತ್ರೀಕರಿಸಿದ್ದು", body: "ಮಾಲೀಕರು ನಮ್ಮ ಆ್ಯಪ್ ಬಳಸಿ, ಮನೆಯೊಳಗೆ, ನಕ್ಷೆಯ ಪಿನ್ ಇರುವ ಸ್ಥಳದಲ್ಲೇ ಟೂರ್ ಚಿತ್ರೀಕರಿಸಿದ್ದಾರೆ. ಬ್ರೋಕರ್‌ಗಳ ಹಳೆಯ ಫೋಟೋಗಳಿಲ್ಲ." },
    { title: "ಹೃದಯ ಗುರುತಿನಿಂದ ಉಳಿಸಿ", body: "ಇಷ್ಟವಾದ ಮನೆಗಳನ್ನು ಉಳಿಸಿ, ಟಿಪ್ಪಣಿ ಬರೆಯಿರಿ, 3 ಮನೆಗಳನ್ನು ಅಕ್ಕಪಕ್ಕ ಹೋಲಿಸಿ." },
    { title: "ಭೇಟಿ ಮತ್ತು ಚಾಟ್, ಸಂಖ್ಯೆ ಮರೆಯಾಗಿರುತ್ತದೆ", body: "ಭೇಟಿ ಬುಕ್ ಮಾಡಲು ಅಥವಾ ಮಾಲೀಕರಿಗೆ ಸಂದೇಶ ಕಳುಹಿಸಲು ಲಾಗಿನ್ ಆಗಿ. ನಿಮ್ಮ ಫೋನ್ ಸಂಖ್ಯೆ ಯಾರಿಗೂ ಕಾಣುವುದಿಲ್ಲ." },
  ],
};

// The page's language comes from <html lang> ("hi-IN" → hi).
export function coachText(htmlLang: string): CoachText {
  const l = htmlLang.slice(0, 2);
  return l === "hi" ? hi : l === "kn" ? kn : en;
}
