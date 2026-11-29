// Moovin demo site: sample homes, filters, the room-by-room tour, and the forms.
// Everything runs in the browser. Nothing is sent to a server (the full app has the real backend).

const HOMES = [
  { id: 1, deal: "rent", title: "Bright 2 BHK near the lake", area: "HSR Layout", bhk: 2, price: 32000, deposit: 150000, sqft: 1050, furnished: true, verified: true, added: 9,
    rooms: [["Living room", "living-1"], ["Bedroom", "bedroom-1"], ["Kitchen", "kitchen-1"], ["Bathroom", "bathroom-1"], ["Balcony", "balcony-1"]],
    about: "Third floor, lift, covered parking for one car. Five minutes' walk to the lake and 27th Main." },
  { id: 2, deal: "rent", title: "Compact 1 BHK for one or two", area: "Koramangala", bhk: 1, price: 21000, deposit: 80000, sqft: 600, furnished: true, verified: true, added: 8,
    rooms: [["Living room", "living-3"], ["Bedroom", "bedroom-3"], ["Kitchen", "kitchen-3"], ["Bathroom", "bathroom-3"]],
    about: "Semi-independent floor in a quiet lane, close to Forum and plenty of cafés." },
  { id: 3, deal: "rent", title: "Family 3 BHK with two balconies", area: "Whitefield", bhk: 3, price: 45000, deposit: 250000, sqft: 1650, furnished: false, verified: true, added: 7,
    rooms: [["Living room", "living-4"], ["Main bedroom", "bedroom-4"], ["Bedroom 2", "bedroom-5"], ["Kitchen", "kitchen-4"], ["Bathroom", "bathroom-4"], ["Balcony", "balcony-2"]],
    about: "Gated society with a pool, gym and power backup. Near ITPL and the metro." },
  { id: 4, deal: "rent", title: "Airy 2 BHK, semi-furnished", area: "Indiranagar", bhk: 2, price: 38000, deposit: 200000, sqft: 1100, furnished: false, verified: false, added: 6,
    rooms: [["Living room", "living-5"], ["Bedroom", "bedroom-2"], ["Kitchen", "kitchen-2"], ["Bathroom", "bathroom-2"]],
    about: "Wardrobes, geyser and fans fitted. Walk to 100 Feet Road and the metro station." },
  { id: 5, deal: "rent", title: "1 BHK close to the metro", area: "Jayanagar", bhk: 1, price: 18000, deposit: 60000, sqft: 550, furnished: false, verified: true, added: 5,
    rooms: [["Living room", "living-6"], ["Bedroom", "bedroom-6"], ["Kitchen", "kitchen-5"], ["Building", "building-1"]],
    about: "Ground floor of a family-run building. Water and maintenance included in the rent." },
  { id: 6, deal: "rent", title: "Big 3 BHK independent house", area: "HSR Layout", bhk: 3, price: 55000, deposit: 300000, sqft: 2000, furnished: true, verified: true, added: 4,
    rooms: [["Outside", "house-1"], ["Living room", "living-7"], ["Bedroom", "bedroom-5"], ["Kitchen", "kitchen-1"], ["Balcony", "balcony-3"]],
    about: "Whole house with a small garden and terrace. Pets welcome." },
  { id: 7, deal: "buy", title: "2 BHK apartment for sale", area: "Electronic City", bhk: 2, price: 6800000, sqft: 1150, furnished: false, verified: true, added: 3,
    rooms: [["Building", "building-2"], ["Living room", "living-2"], ["Bedroom", "bedroom-1"], ["Kitchen", "kitchen-3"]],
    about: "Ready to move in. Clear title, five years old, close to Infosys and the expressway." },
  { id: 8, deal: "buy", title: "3 BHK villa in a gated layout", area: "Whitefield", bhk: 3, price: 18500000, sqft: 2400, furnished: true, verified: true, added: 2,
    rooms: [["Outside", "house-2"], ["Living room", "living-1"], ["Main bedroom", "bedroom-4"], ["Kitchen", "kitchen-4"], ["Bathroom", "bathroom-1"]],
    about: "Corner villa with a private garden. Clubhouse and 24-hour security." },
  { id: 9, deal: "buy", title: "1 BHK starter flat", area: "Jayanagar", bhk: 1, price: 4200000, sqft: 620, furnished: false, verified: false, added: 1,
    rooms: [["Building", "building-3"], ["Living room", "living-3"], ["Bedroom", "bedroom-3"]],
    about: "Good first home or rental investment. Market and schools nearby." },
];

const BUDGETS = {
  rent: [["", "Any budget"], [20000, "Up to ₹20,000"], [35000, "Up to ₹35,000"], [50000, "Up to ₹50,000"]],
  buy: [["", "Any budget"], [5000000, "Up to ₹50 lakh"], [10000000, "Up to ₹1 crore"], [20000000, "Up to ₹2 crore"]],
};

const $ = (s) => document.querySelector(s);
const state = { deal: "rent", area: "", budget: "", bhk: "", furnished: false, verified: false, sort: "new" };

function money(n, deal) {
  if (deal === "buy") return n >= 10000000 ? `₹${(n / 10000000).toFixed(2).replace(/\.?0+$/, "")} crore` : `₹${Math.round(n / 100000)} lakh`;
  return "₹" + n.toLocaleString("en-IN");
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 3800);
}

// ---------- search + filters ----------
function fillSearch() {
  const areas = [...new Set(HOMES.map((h) => h.area))].sort();
  $("#qArea").insertAdjacentHTML("beforeend", areas.map((a) => `<option>${a}</option>`).join(""));
  fillBudgets();
}
function fillBudgets() {
  $("#qBudget").innerHTML = BUDGETS[$("#qDeal").value].map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
}

function visibleHomes() {
  let list = HOMES.filter((h) =>
    h.deal === state.deal &&
    (!state.area || h.area === state.area) &&
    (!state.budget || h.price <= state.budget) &&
    (!state.bhk || (state.bhk === "3" ? h.bhk >= 3 : h.bhk === Number(state.bhk))) &&
    (!state.furnished || h.furnished) &&
    (!state.verified || h.verified));
  if (state.sort === "low") list.sort((a, b) => a.price - b.price);
  else if (state.sort === "high") list.sort((a, b) => b.price - a.price);
  else list.sort((a, b) => b.added - a.added);
  return list;
}

function render() {
  const list = visibleHomes();
  $("#grid").innerHTML = list.map((h) => `
    <button class="home" data-id="${h.id}" aria-label="${h.title}, ${h.area}">
      <div class="pic">
        <img src="img/${h.rooms[0][1]}-sm.webp" alt="" loading="lazy" width="400" height="300">
        ${h.verified ? '<span class="tag v">Verified tour</span>' : '<span class="tag">Photos</span>'}
      </div>
      <div class="info">
        <p class="price">${money(h.price, h.deal)}${h.deal === "rent" ? " <small>/ month</small>" : ""}</p>
        <h3>${h.title}</h3>
        <p class="meta">${h.area} · ${h.bhk} BHK · ${h.sqft} sq ft${h.furnished ? " · Furnished" : ""}</p>
      </div>
    </button>`).join("");
  $("#empty").hidden = list.length > 0;
  $("#resultCount").textContent = `${list.length} ${list.length === 1 ? "home" : "homes"} to ${state.deal}`;
}

$("#qDeal").addEventListener("change", fillBudgets);
$("#heroSearch").addEventListener("submit", (e) => {
  e.preventDefault();
  state.deal = $("#qDeal").value;
  state.area = $("#qArea").value;
  state.budget = Number($("#qBudget").value) || "";
  render();
  $("#homes").scrollIntoView();
});
$("#bhkChips").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  document.querySelectorAll("#bhkChips .chip").forEach((c) => c.classList.toggle("on", c === chip));
  state.bhk = chip.dataset.bhk;
  render();
});
$("#fFurnished").addEventListener("change", (e) => { state.furnished = e.target.checked; render(); });
$("#fVerified").addEventListener("change", (e) => { state.verified = e.target.checked; render(); });
$("#fSort").addEventListener("change", (e) => { state.sort = e.target.value; render(); });
$("#resetFilters").addEventListener("click", () => {
  Object.assign(state, { area: "", budget: "", bhk: "", furnished: false, verified: false });
  $("#qArea").value = ""; $("#qBudget").value = "";
  $("#fFurnished").checked = false; $("#fVerified").checked = false;
  document.querySelectorAll("#bhkChips .chip").forEach((c, i) => c.classList.toggle("on", i === 0));
  render();
});

// ---------- home details + room-by-room tour ----------
const dlg = $("#homeDlg");
let current = null, roomIdx = 0, slot = "";

function showRoom(i) {
  const rooms = current.rooms;
  roomIdx = (i + rooms.length) % rooms.length;
  const [name, img] = rooms[roomIdx];
  $("#tourImg").src = `img/${img}.webp`;
  $("#tourImg").alt = `${name} (sample photo)`;
  $("#tourRoom").textContent = `${name} · ${roomIdx + 1} of ${rooms.length}`;
  document.querySelectorAll("#tourStrip button").forEach((b, j) => b.classList.toggle("on", j === roomIdx));
}

function openHome(id) {
  current = HOMES.find((h) => h.id === id);
  $("#dlgTitle").textContent = current.title;
  $("#dlgArea").textContent = `${current.area}, Bengaluru`;
  $("#dlgPrice").textContent = money(current.price, current.deal) + (current.deal === "rent" ? " / month" : "");
  const facts = [`${current.bhk} BHK`, `${current.sqft} sq ft`, current.furnished ? "Furnished" : "Unfurnished",
    current.deposit ? `Deposit ${money(current.deposit)}` : "", current.verified ? "Verified tour" : "Owner photos"].filter(Boolean);
  $("#dlgFacts").innerHTML = facts.map((f) => `<li>${f}</li>`).join("");
  $("#dlgAbout").textContent = current.about;
  $("#tourStrip").innerHTML = current.rooms.map(([n, img], j) =>
    `<button type="button" data-j="${j}" aria-label="${n}"><img src="img/${img}-sm.webp" alt=""></button>`).join("");
  fillVisitDays();
  $("#visitErr").textContent = "";
  $("#visitForm").reset();
  showRoom(0);
  dlg.showModal();
}

$("#grid").addEventListener("click", (e) => {
  const card = e.target.closest(".home");
  if (card) openHome(Number(card.dataset.id));
});
$("#tourPrev").addEventListener("click", () => showRoom(roomIdx - 1));
$("#tourNext").addEventListener("click", () => showRoom(roomIdx + 1));
$("#tourStrip").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b) showRoom(Number(b.dataset.j));
});
dlg.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft") showRoom(roomIdx - 1);
  if (e.key === "ArrowRight") showRoom(roomIdx + 1);
});
$("#dlgClose").addEventListener("click", () => dlg.close());
dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

// ---------- visit booking ----------
function fillVisitDays() {
  const opts = [];
  for (let i = 1; i <= 6; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    opts.push(`<option>${d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</option>`);
  }
  $("#visitDay").innerHTML = opts.join("");
  slot = "";
  $("#visitSlots").innerHTML = ["10:00 am", "12:00 pm", "4:00 pm", "6:30 pm"]
    .map((t) => `<button type="button" role="radio" aria-checked="false">${t}</button>`).join("");
}
$("#visitSlots").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  slot = b.textContent;
  document.querySelectorAll("#visitSlots button").forEach((x) => {
    x.classList.toggle("on", x === b);
    x.setAttribute("aria-checked", String(x === b));
  });
});

const phoneOk = (v) => /^[6-9]\d{9}$/.test(v.replace(/[\s-]/g, "").replace(/^(\+91|0)/, ""));

$("#visitForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const phone = e.target.phone.value;
  if (!slot) return ($("#visitErr").textContent = "Pick a time.");
  if (!phoneOk(phone)) return ($("#visitErr").textContent = "Enter a 10-digit Indian mobile number.");
  saveLocal("moovin-visits", { home: current.id, day: $("#visitDay").value, slot, phone });
  dlg.close();
  toast(`Visit requested for ${$("#visitDay").value}, ${slot}. The owner confirms before the address is shared.`);
});

// ---------- list your home (3 steps) ----------
const listForm = $("#listForm");
let listStep = 1;
function showListStep() {
  listForm.querySelectorAll("fieldset").forEach((f) => (f.hidden = Number(f.dataset.step) !== listStep));
  listForm.querySelectorAll(".steps-bar span").forEach((s, i) => s.classList.toggle("on", i < listStep));
  $("#listBack").hidden = listStep === 1;
  $("#listNext").textContent = listStep === 3 ? "Submit listing" : "Next";
  $("#listErr").textContent = "";
}
$("#listBack").addEventListener("click", () => { listStep--; showListStep(); });
listForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const fs = listForm.querySelector(`fieldset[data-step="${listStep}"]`);
  const bad = [...fs.querySelectorAll("[required]")].find((el) => !el.value.trim() || !el.checkValidity());
  if (bad) {
    $("#listErr").textContent = `Please fill in "${bad.closest("label").firstChild.textContent.trim()}".`;
    bad.focus();
    return;
  }
  if (listStep === 3 && !phoneOk(listForm.phone.value)) {
    $("#listErr").textContent = "Enter a 10-digit Indian mobile number.";
    return;
  }
  if (listStep < 3) { listStep++; showListStep(); return; }
  saveLocal("moovin-listings", Object.fromEntries(new FormData(listForm)));
  listForm.reset();
  listStep = 1;
  showListStep();
  toast("Thanks! In the full app you'd now shoot your tour with the camera coach.");
});

// ---------- contact ----------
$("#contactForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const missing = [...f.querySelectorAll("[required]")].find((el) => !el.value.trim());
  if (missing) {
    $("#contactErr").textContent = "Please fill in every field.";
    missing.focus();
    return;
  }
  $("#contactErr").textContent = "";
  const body = `${f.msg.value}\n\n${f.name.value} (${f.who.value})\n${f.reach.value}`;
  window.location.href = `mailto:neeraj@ug30.mesaschool.co?subject=${encodeURIComponent("Moovin enquiry")}&body=${encodeURIComponent(body)}`;
  toast("Opening your email app…");
});

// ---------- small things ----------
function saveLocal(key, item) {
  try {
    const list = JSON.parse(localStorage.getItem(key) || "[]");
    list.push({ ...item, at: new Date().toISOString() });
    localStorage.setItem(key, JSON.stringify(list));
  } catch { /* storage blocked: the demo still works */ }
}

$("#menuBtn").addEventListener("click", () => {
  const open = $("#nav").classList.toggle("open");
  $("#menuBtn").setAttribute("aria-expanded", String(open));
});
$("#nav").addEventListener("click", (e) => {
  if (e.target.tagName === "A") { $("#nav").classList.remove("open"); $("#menuBtn").setAttribute("aria-expanded", "false"); }
});

fillSearch();
render();
