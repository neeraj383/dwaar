// Tamil, Telugu, Marathi, Bengali, Malayalam, Gujarati: beta, the core set only (Part 32): the header, bottom bar,
// footer, the top of the home page, search tabs and headings, and card prices. Anything else falls back to English.
// Drafted for the app; each needs review by a native speaker before launch.
import type { MessageKey } from "./en.ts";

type Dict = Partial<Record<MessageKey, string>>;

export const ta: Dict = {
  "skip": "முதன்மை உள்ளடக்கத்திற்குச் செல்லவும்", "hdr.tagline": "சரிபார்க்கப்பட்ட வீட்டு டூர்கள்", "hdr.where": "எங்கே", "hdr.allCity": "முழு பெங்களூரு",
  "hdr.budget": "பட்ஜெட்", "hdr.any": "ஏதேனும்", "hdr.size": "அளவு", "hdr.anyBhk": "ஏதேனும் BHK",
  "nav.rent": "வாடகை", "nav.shortlist": "விருப்பங்கள்", "nav.listHome": "உங்கள் வீட்டைப் பட்டியலிடுங்கள்", "nav.myHomes": "என் வீடுகள்", "nav.myRenting": "என் தேடல்",
  "nav.inbox": "இன்பாக்ஸ்", "nav.account": "கணக்கு", "nav.login": "உள்நுழைக", "bn.home": "முகப்பு", "bn.search": "தேடல்", "bn.me": "நான்",
  "foot.made": "பெங்களூருவில் உருவானது", "foot.rent": "வாடகைக்கு வீடு", "foot.owners": "உரிமையாளர்களுக்கு", "foot.privacy": "தனியுரிமை அறிவிப்பு", "foot.terms": "விதிமுறைகள்",
  "foot.noToken": "பார்வையிடும் முன் நாங்கள் ஒருபோதும் டோக்கன் அல்லது முன்பணம் கேட்பதில்லை.",
  "lang.label": "மொழி", "lang.change": "மாற்று", "lang.beta": "இந்த மொழிபெயர்ப்பு புதியது. ஏதாவது சரியில்லை எனத் தோன்றினால், எங்களிடம் சொல்லுங்கள்.", "lang.suggest": "இந்தப் பக்கத்தை {lang} மொழியில் பார்க்கவா?",
  "home.h1a": "நீங்கள் விரும்பும் வீட்டைக் கண்டுபிடியுங்கள்,", "home.h1b": "பார்க்கச் செல்வதற்கு முன்பே.",
  "home.lead": "உரிமையாளர்களே படம்பிடித்த அறைகளில் சுற்றிப் பாருங்கள். தரகுக் கட்டணமின்றி உரிமையாளர்களுடன் நேரடியாகப் பேசுங்கள்.",
  "home.anyBudget": "ஏதேனும் பட்ஜெட்", "home.upTo": "{amount} வரை", "home.anySize": "ஏதேனும் அளவு", "home.search": "தேடு",
  "sec.rent": "வாடகை வீடுகள்", "sec.sale": "விற்பனைக்கு வீடுகள்", "sec.stays": "குறுகிய கால தங்கல்", "sec.pilgrim": "ஆன்மீக மற்றும் யாத்திரை தங்கல்", "sec.showAll": "அனைத்தையும் காட்டு",
  "rent.tabRent": "வாடகை", "rent.tabBuy": "வாங்க", "rent.tabStay": "தங்க", "rent.allRent": "பெங்களூருவில் வாடகை வீடுகள்", "rent.allSale": "பெங்களூருவில் விற்பனைக்கு வீடுகள்",
  "rent.allStay": "இந்தியா முழுவதும் குறுகிய கால தங்கல்", "rent.pilgrim": "ஆன்மீக மற்றும் யாத்திரை தங்கல்", "rent.nearRent": "{place} அருகே வாடகை வீடுகள்",
  "rent.nearSale": "{place} அருகே விற்பனைக்கு வீடுகள்", "rent.nearStay": "{place} அருகே தங்கல்",
  "card.month": "மாதம்", "card.toMoveIn": "குடியேற {amount}", "card.forSale": "விற்பனைக்கு", "card.from": "முதல்", "per.hour": "/ மணி", "per.night": "/ இரவு", "per.month": "/ மாதம்",
};

export const te: Dict = {
  "skip": "ప్రధాన విషయానికి వెళ్లండి", "hdr.tagline": "ధృవీకరించిన ఇంటి టూర్‌లు", "hdr.where": "ఎక్కడ", "hdr.allCity": "మొత్తం బెంగళూరు",
  "hdr.budget": "బడ్జెట్", "hdr.any": "ఏదైనా", "hdr.size": "సైజు", "hdr.anyBhk": "ఏదైనా BHK",
  "nav.rent": "అద్దె", "nav.shortlist": "నచ్చినవి", "nav.listHome": "మీ ఇంటిని లిస్ట్ చేయండి", "nav.myHomes": "నా ఇళ్లు", "nav.myRenting": "నా వెతుకులాట",
  "nav.inbox": "ఇన్‌బాక్స్", "nav.account": "ఖాతా", "nav.login": "లాగిన్", "bn.home": "హోమ్", "bn.search": "వెతకండి", "bn.me": "నేను",
  "foot.made": "బెంగళూరులో తయారైంది", "foot.rent": "అద్దెకు ఇల్లు", "foot.owners": "యజమానుల కోసం", "foot.privacy": "గోప్యతా నోటీసు", "foot.terms": "నిబంధనలు",
  "foot.noToken": "చూడటానికి ముందు మేము ఎప్పుడూ టోకెన్ లేదా అడ్వాన్స్ అడగము.",
  "lang.label": "భాష", "lang.change": "మార్చండి", "lang.beta": "ఈ అనువాదం కొత్తది. ఏదైనా సరిగా అనిపించకపోతే, మాకు చెప్పండి.", "lang.suggest": "ఈ పేజీని {lang} భాషలో చూడాలా?",
  "home.h1a": "మీకు నచ్చే ఇంటిని కనుగొనండి,", "home.h1b": "చూడటానికి వెళ్లే ముందే.",
  "home.lead": "యజమానులే చిత్రీకరించిన గదుల్లో తిరగండి. బ్రోకరేజ్ లేకుండా యజమానులతో నేరుగా మాట్లాడండి.",
  "home.anyBudget": "ఏదైనా బడ్జెట్", "home.upTo": "{amount} వరకు", "home.anySize": "ఏదైనా సైజు", "home.search": "వెతకండి",
  "sec.rent": "అద్దె ఇళ్లు", "sec.sale": "అమ్మకానికి ఇళ్లు", "sec.stays": "స్వల్పకాల బస", "sec.pilgrim": "ధార్మిక మరియు తీర్థయాత్ర బస", "sec.showAll": "అన్నీ చూడండి",
  "rent.tabRent": "అద్దె", "rent.tabBuy": "కొనండి", "rent.tabStay": "బస", "rent.allRent": "బెంగళూరులో అద్దె ఇళ్లు", "rent.allSale": "బెంగళూరులో అమ్మకానికి ఇళ్లు",
  "rent.allStay": "భారతదేశమంతటా స్వల్పకాల బస", "rent.pilgrim": "ధార్మిక మరియు తీర్థయాత్ర బస", "rent.nearRent": "{place} దగ్గర అద్దె ఇళ్లు",
  "rent.nearSale": "{place} దగ్గర అమ్మకానికి ఇళ్లు", "rent.nearStay": "{place} దగ్గర బస",
  "card.month": "నెల", "card.toMoveIn": "చేరడానికి {amount}", "card.forSale": "అమ్మకానికి", "card.from": "నుండి", "per.hour": "/ గంట", "per.night": "/ రాత్రి", "per.month": "/ నెల",
};

export const mr: Dict = {
  "skip": "मुख्य मजकुराकडे जा", "hdr.tagline": "तपासलेले घर टूर", "hdr.where": "कुठे", "hdr.allCity": "संपूर्ण बेंगळुरू",
  "hdr.budget": "बजेट", "hdr.any": "कोणतेही", "hdr.size": "आकार", "hdr.anyBhk": "कोणतेही BHK",
  "nav.rent": "भाडे", "nav.shortlist": "आवडती", "nav.listHome": "तुमचे घर लिस्ट करा", "nav.myHomes": "माझी घरे", "nav.myRenting": "माझा शोध",
  "nav.inbox": "इनबॉक्स", "nav.account": "खाते", "nav.login": "लॉग इन", "bn.home": "होम", "bn.search": "शोधा", "bn.me": "मी",
  "foot.made": "बेंगळुरूमध्ये बनवले", "foot.rent": "भाड्याने घर", "foot.owners": "मालकांसाठी", "foot.privacy": "गोपनीयता सूचना", "foot.terms": "अटी",
  "foot.noToken": "भेटीपूर्वी आम्ही कधीही टोकन किंवा आगाऊ रक्कम मागत नाही.",
  "lang.label": "भाषा", "lang.change": "बदला", "lang.beta": "हा अनुवाद नवीन आहे. काही विचित्र वाटल्यास, कृपया आम्हाला कळवा.", "lang.suggest": "हे पान {lang} मध्ये पाहायचे?",
  "home.h1a": "तुम्हाला आवडेल असे घर शोधा,", "home.h1b": "पाहायला जाण्यापूर्वीच.",
  "home.lead": "मालकांनी स्वतः चित्रित केलेल्या खोल्यांमधून फिरा. दलालीशिवाय मालकांशी थेट बोला.",
  "home.anyBudget": "कोणतेही बजेट", "home.upTo": "{amount} पर्यंत", "home.anySize": "कोणताही आकार", "home.search": "शोधा",
  "sec.rent": "भाड्याची घरे", "sec.sale": "विक्रीसाठी घरे", "sec.stays": "अल्पकालीन मुक्काम", "sec.pilgrim": "धार्मिक आणि तीर्थ मुक्काम", "sec.showAll": "सर्व पाहा",
  "rent.tabRent": "भाडे", "rent.tabBuy": "खरेदी", "rent.tabStay": "मुक्काम", "rent.allRent": "बेंगळुरूमधील भाड्याची घरे", "rent.allSale": "बेंगळुरूमधील विक्रीसाठी घरे",
  "rent.allStay": "संपूर्ण भारतात अल्पकालीन मुक्काम", "rent.pilgrim": "धार्मिक आणि तीर्थ मुक्काम", "rent.nearRent": "{place} जवळ भाड्याची घरे",
  "rent.nearSale": "{place} जवळ विक्रीसाठी घरे", "rent.nearStay": "{place} जवळ मुक्काम",
  "card.month": "महिना", "card.toMoveIn": "राहायला येण्यासाठी {amount}", "card.forSale": "विक्रीसाठी", "card.from": "पासून", "per.hour": "/ तास", "per.night": "/ रात्र", "per.month": "/ महिना",
};

export const bn: Dict = {
  "skip": "মূল বিষয়বস্তুতে যান", "hdr.tagline": "যাচাই করা বাড়ির ট্যুর", "hdr.where": "কোথায়", "hdr.allCity": "পুরো বেঙ্গালুরু",
  "hdr.budget": "বাজেট", "hdr.any": "যেকোনো", "hdr.size": "আকার", "hdr.anyBhk": "যেকোনো BHK",
  "nav.rent": "ভাড়া", "nav.shortlist": "পছন্দের তালিকা", "nav.listHome": "আপনার বাড়ি তালিকাভুক্ত করুন", "nav.myHomes": "আমার বাড়ি", "nav.myRenting": "আমার খোঁজ",
  "nav.inbox": "ইনবক্স", "nav.account": "অ্যাকাউন্ট", "nav.login": "লগ ইন", "bn.home": "হোম", "bn.search": "খুঁজুন", "bn.me": "আমি",
  "foot.made": "বেঙ্গালুরুতে তৈরি", "foot.rent": "ভাড়ায় বাড়ি", "foot.owners": "মালিকদের জন্য", "foot.privacy": "গোপনীয়তা নোটিশ", "foot.terms": "শর্তাবলী",
  "foot.noToken": "দেখার আগে আমরা কখনও টোকেন বা অগ্রিম চাই না।",
  "lang.label": "ভাষা", "lang.change": "বদলান", "lang.beta": "এই অনুবাদ নতুন। কিছু অদ্ভুত লাগলে, আমাদের জানান।", "lang.suggest": "এই পাতাটি {lang} ভাষায় দেখবেন?",
  "home.h1a": "আপনার পছন্দের বাড়ি খুঁজুন,", "home.h1b": "দেখতে যাওয়ার আগেই।",
  "home.lead": "মালিকদের নিজেদের তোলা ঘরগুলিতে ঘুরে দেখুন। দালালি ছাড়াই মালিকদের সঙ্গে সরাসরি কথা বলুন।",
  "home.anyBudget": "যেকোনো বাজেট", "home.upTo": "{amount} পর্যন্ত", "home.anySize": "যেকোনো আকার", "home.search": "খুঁজুন",
  "sec.rent": "ভাড়ার বাড়ি", "sec.sale": "বিক্রির বাড়ি", "sec.stays": "স্বল্পমেয়াদী থাকা", "sec.pilgrim": "ধর্মীয় ও তীর্থ থাকা", "sec.showAll": "সব দেখুন",
  "rent.tabRent": "ভাড়া", "rent.tabBuy": "কিনুন", "rent.tabStay": "থাকুন", "rent.allRent": "বেঙ্গালুরুতে ভাড়ার বাড়ি", "rent.allSale": "বেঙ্গালুরুতে বিক্রির বাড়ি",
  "rent.allStay": "সারা ভারতে স্বল্পমেয়াদী থাকা", "rent.pilgrim": "ধর্মীয় ও তীর্থ থাকা", "rent.nearRent": "{place}-এর কাছে ভাড়ার বাড়ি",
  "rent.nearSale": "{place}-এর কাছে বিক্রির বাড়ি", "rent.nearStay": "{place}-এর কাছে থাকা",
  "card.month": "মাস", "card.toMoveIn": "উঠতে {amount}", "card.forSale": "বিক্রির জন্য", "card.from": "থেকে", "per.hour": "/ ঘণ্টা", "per.night": "/ রাত", "per.month": "/ মাস",
};

export const ml: Dict = {
  "skip": "പ്രധാന ഉള്ളടക്കത്തിലേക്ക് പോകുക", "hdr.tagline": "പരിശോധിച്ച വീട് ടൂറുകൾ", "hdr.where": "എവിടെ", "hdr.allCity": "മുഴുവൻ ബെംഗളൂരു",
  "hdr.budget": "ബജറ്റ്", "hdr.any": "ഏതും", "hdr.size": "വലുപ്പം", "hdr.anyBhk": "ഏത് BHK-യും",
  "nav.rent": "വാടക", "nav.shortlist": "ഇഷ്ടപ്പെട്ടവ", "nav.listHome": "നിങ്ങളുടെ വീട് ലിസ്റ്റ് ചെയ്യുക", "nav.myHomes": "എന്റെ വീടുകൾ", "nav.myRenting": "എന്റെ തിരച്ചിൽ",
  "nav.inbox": "ഇൻബോക്സ്", "nav.account": "അക്കൗണ്ട്", "nav.login": "ലോഗിൻ", "bn.home": "ഹോം", "bn.search": "തിരയുക", "bn.me": "ഞാൻ",
  "foot.made": "ബെംഗളൂരുവിൽ നിർമ്മിച്ചത്", "foot.rent": "വാടകയ്ക്ക് വീട്", "foot.owners": "ഉടമകൾക്ക്", "foot.privacy": "സ്വകാര്യതാ അറിയിപ്പ്", "foot.terms": "നിബന്ധനകൾ",
  "foot.noToken": "സന്ദർശനത്തിന് മുമ്പ് ഞങ്ങൾ ഒരിക്കലും ടോക്കൺ തുകയോ അഡ്വാൻസോ ചോദിക്കില്ല.",
  "lang.label": "ഭാഷ", "lang.change": "മാറ്റുക", "lang.beta": "ഈ വിവർത്തനം പുതിയതാണ്. എന്തെങ്കിലും വിചിത്രമായി തോന്നിയാൽ, ഞങ്ങളെ അറിയിക്കുക.", "lang.suggest": "ഈ പേജ് {lang} ഭാഷയിൽ കാണണോ?",
  "home.h1a": "നിങ്ങൾക്ക് ഇഷ്ടപ്പെടുന്ന വീട് കണ്ടെത്തൂ,", "home.h1b": "കാണാൻ പോകുന്നതിന് മുമ്പേ.",
  "home.lead": "ഉടമകൾ തന്നെ ചിത്രീകരിച്ച മുറികളിലൂടെ നടക്കൂ. ബ്രോക്കറേജ് ഇല്ലാതെ ഉടമകളോട് നേരിട്ട് സംസാരിക്കൂ.",
  "home.anyBudget": "ഏത് ബജറ്റും", "home.upTo": "{amount} വരെ", "home.anySize": "ഏത് വലുപ്പവും", "home.search": "തിരയുക",
  "sec.rent": "വാടക വീടുകൾ", "sec.sale": "വിൽപ്പനയ്ക്കുള്ള വീടുകൾ", "sec.stays": "ഹ്രസ്വകാല താമസം", "sec.pilgrim": "മതപരവും തീർത്ഥാടനവുമായ താമസം", "sec.showAll": "എല്ലാം കാണുക",
  "rent.tabRent": "വാടക", "rent.tabBuy": "വാങ്ങുക", "rent.tabStay": "താമസം", "rent.allRent": "ബെംഗളൂരുവിലെ വാടക വീടുകൾ", "rent.allSale": "ബെംഗളൂരുവിലെ വിൽപ്പനയ്ക്കുള്ള വീടുകൾ",
  "rent.allStay": "ഇന്ത്യയിലുടനീളം ഹ്രസ്വകാല താമസം", "rent.pilgrim": "മതപരവും തീർത്ഥാടനവുമായ താമസം", "rent.nearRent": "{place}-ന് സമീപം വാടക വീടുകൾ",
  "rent.nearSale": "{place}-ന് സമീപം വിൽപ്പനയ്ക്കുള്ള വീടുകൾ", "rent.nearStay": "{place}-ന് സമീപം താമസം",
  "card.month": "മാസം", "card.toMoveIn": "താമസം മാറാൻ {amount}", "card.forSale": "വിൽപ്പനയ്ക്ക്", "card.from": "മുതൽ", "per.hour": "/ മണിക്കൂർ", "per.night": "/ രാത്രി", "per.month": "/ മാസം",
};

export const gu: Dict = {
  "skip": "મુખ્ય સામગ્રી પર જાઓ", "hdr.tagline": "ચકાસેલી ઘર ટૂર", "hdr.where": "ક્યાં", "hdr.allCity": "આખું બેંગલુરુ",
  "hdr.budget": "બજેટ", "hdr.any": "કોઈપણ", "hdr.size": "સાઇઝ", "hdr.anyBhk": "કોઈપણ BHK",
  "nav.rent": "ભાડું", "nav.shortlist": "પસંદગી", "nav.listHome": "તમારું ઘર લિસ્ટ કરો", "nav.myHomes": "મારાં ઘર", "nav.myRenting": "મારી શોધ",
  "nav.inbox": "ઇનબૉક્સ", "nav.account": "ખાતું", "nav.login": "લૉગ ઇન", "bn.home": "હોમ", "bn.search": "શોધો", "bn.me": "હું",
  "foot.made": "બેંગલુરુમાં બનેલું", "foot.rent": "ભાડે ઘર", "foot.owners": "માલિકો માટે", "foot.privacy": "ગોપનીયતા સૂચના", "foot.terms": "શરતો",
  "foot.noToken": "મુલાકાત પહેલાં અમે ક્યારેય ટોકન કે એડવાન્સ માગતા નથી.",
  "lang.label": "ભાષા", "lang.change": "બદલો", "lang.beta": "આ અનુવાદ નવો છે. કંઈ અજુગતું લાગે, તો અમને જણાવો.", "lang.suggest": "આ પાનું {lang}માં જોવું છે?",
  "home.h1a": "તમને ગમે એવું ઘર શોધો,", "home.h1b": "જોવા જતાં પહેલાં જ.",
  "home.lead": "માલિકોએ જાતે ફિલ્માવેલા ઓરડાઓમાં ફરો. દલાલી વિના માલિકો સાથે સીધી વાત કરો.",
  "home.anyBudget": "કોઈપણ બજેટ", "home.upTo": "{amount} સુધી", "home.anySize": "કોઈપણ સાઇઝ", "home.search": "શોધો",
  "sec.rent": "ભાડાનાં ઘર", "sec.sale": "વેચાણ માટે ઘર", "sec.stays": "ટૂંકા ગાળાનું રોકાણ", "sec.pilgrim": "ધાર્મિક અને તીર્થ રોકાણ", "sec.showAll": "બધું જુઓ",
  "rent.tabRent": "ભાડે", "rent.tabBuy": "ખરીદો", "rent.tabStay": "રોકાઓ", "rent.allRent": "બેંગલુરુમાં ભાડાનાં ઘર", "rent.allSale": "બેંગલુરુમાં વેચાણ માટે ઘર",
  "rent.allStay": "આખા ભારતમાં ટૂંકા ગાળાનું રોકાણ", "rent.pilgrim": "ધાર્મિક અને તીર્થ રોકાણ", "rent.nearRent": "{place} પાસે ભાડાનાં ઘર",
  "rent.nearSale": "{place} પાસે વેચાણ માટે ઘર", "rent.nearStay": "{place} પાસે રોકાણ",
  "card.month": "મહિનો", "card.toMoveIn": "રહેવા આવવા {amount}", "card.forSale": "વેચાણ માટે", "card.from": "થી", "per.hour": "/ કલાક", "per.night": "/ રાત", "per.month": "/ મહિનો",
};
