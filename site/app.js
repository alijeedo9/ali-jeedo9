"use strict";
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const OFFICIAL_PAGES = [
  ["رئاسة الجمهورية", "Présidence de la République", "https://www.facebook.com/presidence.mali"],
  ["رئاسة الحكومة", "Primature du Mali", "https://www.facebook.com/profile.php?id=100069237008628"],
  ["حكومة مالي", "Gouvernement du Mali", "https://www.facebook.com/gouvmali"],
  ["الجيش المالي FAMa", "Forces Armées Maliennes", "https://www.facebook.com/lesforcesarmeesmaliennes"],
  ["وزارة الشؤون الخارجية", "Affaires Étrangères", "https://www.facebook.com/maeciia1960"],
  ["وزارة الأمن والحماية المدنية", "Sécurité et Protection Civile", "https://www.facebook.com/securite.gov.ml"],
  ["وزارة الصحة", "Santé et Développement Social", "https://www.facebook.com/msdsmali1"],
  ["وزارة التربية الوطنية", "Éducation Nationale", "https://www.facebook.com/ministere.educ.mali"],
  ["وزارة الاقتصاد والمالية", "Économie et Finances", "https://www.facebook.com/mefmali"],
  ["وزارة المناجم", "Ministère des Mines", "https://www.facebook.com/profile.php?id=100064679081890"],
  ["وزارة الزراعة", "Ministère de l'Agriculture", "https://www.facebook.com/magriculturemali"],
  ["وزارة النقل والبنية التحتية", "Transports et Infrastructures", "https://www.facebook.com/mieccom"],
  ["وزارة الإدارة الترابية", "Administration Territoriale", "https://www.facebook.com/matdmali"],
  ["الشرطة الوطنية", "Police Nationale", "https://www.facebook.com/ccpndgpn"],
  ["الدرك الوطني", "Gendarmerie Nationale", "https://www.facebook.com/profile.php?id=100057592833545"],
  ["الحماية المدنية", "Protection Civile (DGPC)", "https://www.facebook.com/profile.php?id=100066828819199"],
  ["التلفزيون الرسمي ORTM (الموقع)", "ORTM", "https://www.ortm.ml"],
];

const KIND_LABEL = { official: "مصدر رسمي مالي", malian: "مصدر مالي", external: "مصدر خارجي" };
let items = [];
let activeCat = "all";
let settings = JSON.parse(localStorage.getItem("ali-jeedo-settings") || "{}");
// News is mostly French; show the Arabic translation by default.
if (settings.showAr === undefined) settings.showAr = true;
const cardLang = {};   // per-card override: idx -> "ar" | "fr"
let readerLang = null; // per-reader override, reset on each open
let readerItem = null;

function hasAr(it) { return !!(it && (it.titleAr || it.bodyAr)); }
function wantAr(it, override) {
  if (override) return override === "ar";
  return !!settings.showAr;
}
function displayTitle(it, override) {
  return wantAr(it, override) && it.titleAr ? it.titleAr : it.title;
}
function displaySnippet(it, override) {
  if (wantAr(it, override) && it.bodyAr) return it.bodyAr.slice(0, 600);
  return it.snippet || "";
}
function displayBody(it, override) {
  if (wantAr(it, override) && it.bodyAr) return it.bodyAr;
  return (it.body && it.body.length > 80) ? it.body : (it.snippet || "");
}
function isArShown(it, override) {
  return wantAr(it, override) && hasAr(it);
}

function esc(s) {
  return String(s || "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const mins = Math.round((Date.now() - d) / 60000);
  let rel = "";
  if (mins < 60) rel = mins <= 1 ? "الآن" : `قبل ${mins} دقيقة`;
  else if (mins < 1440) rel = `قبل ${Math.round(mins / 60)} ساعة`;
  else if (mins < 2880) rel = "أمس";
  else rel = `قبل ${Math.round(mins / 1440)} يوم`;
  const abs = d.toLocaleString("ar", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return `${rel} · ${abs}`;
}

// --- Client-side translation fallback (items without a stored translation)
function trCacheKey(it) { return "ali-jeedo-tr-" + it.url; }
function loadCachedTranslation(it) {
  try {
    const cached = JSON.parse(localStorage.getItem(trCacheKey(it)) || "null");
    if (cached && (cached.titleAr || cached.bodyAr)) {
      it.titleAr = it.titleAr || cached.titleAr || "";
      it.bodyAr = it.bodyAr || cached.bodyAr || "";
    }
  } catch (e) { /* ignore */ }
}
function chunkText(text, limit) {
  const sentences = String(text || "").split(/(?<=[.!?…])\s+/);
  const chunks = [];
  let current = "";
  for (let s of sentences) {
    while (s.length > limit) {
      const cut = s.lastIndexOf(" ", limit) > 0 ? s.lastIndexOf(" ", limit) : limit;
      if (current) { chunks.push(current); current = ""; }
      chunks.push(s.slice(0, cut).trim());
      s = s.slice(cut).trim();
    }
    if (!s) continue;
    if (current && current.length + 1 + s.length > limit) { chunks.push(current); current = s; }
    else current = (current + " " + s).trim();
  }
  if (current) chunks.push(current);
  return chunks;
}
async function translateFrAr(text) {
  const parts = [];
  for (const chunk of chunkText(text, 1200)) {
    const url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=fr&tl=ar&dt=t&q="
      + encodeURIComponent(chunk);
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    parts.push((data[0] || []).map((seg) => seg && seg[0] ? seg[0] : "").join("").trim());
  }
  return parts.join(" ").trim();
}
async function translateItem(it, btn) {
  if (btn) { btn.disabled = true; btn.textContent = "جارٍ الترجمة…"; }
  try {
    if (!it.titleAr) it.titleAr = await translateFrAr(it.title);
    const body = (it.body && it.body.length > 80) ? it.body : (it.snippet || "");
    if (!it.bodyAr && body) it.bodyAr = await translateFrAr(body);
    try {
      localStorage.setItem(trCacheKey(it),
        JSON.stringify({ titleAr: it.titleAr, bodyAr: it.bodyAr }));
    } catch (e) { /* storage full: translation still shows now */ }
    readerLang = "ar";
    renderNews();
    if (readerItem === it) openReader(it, true);
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = "تعذّرت الترجمة، حاول مجدداً"; }
  }
}

function visibleItems() {
  const q = $("#search").value.trim().toLowerCase();
  return items.filter((it) => {
    if (it.sourceKind === "external" && !settings.external) return false;
    if (activeCat !== "all" && it.category !== activeCat) return false;
    if (q && !(it.title + " " + (it.titleAr || "") + " " + it.snippet + " "
      + (it.bodyAr || "") + " " + it.source).toLowerCase().includes(q)) return false;
    return true;
  });
}


// --- Listen button: reads the story aloud with the reader's own device voice ---
let speakingIdx = null;
function stopSpeech() {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  speakingIdx = null;
  $$("[data-listen]").forEach((b) => { b.textContent = "🔊 استمع للخبر"; b.classList.remove("speaking"); });
  const rb = $("#reader-listen");
  if (rb) { rb.textContent = "🔊 استمع للخبر"; rb.classList.remove("speaking"); }
}
function speakItem(it, override, btn) {
  if (!("speechSynthesis" in window)) { btn.textContent = "الصوت غير مدعوم في هذا المتصفح"; return; }
  if (speakingIdx === items.indexOf(it) && speechSynthesis.speaking) { stopSpeech(); return; }
  stopSpeech();
  const ar = isArShown(it, override);
  const text = displayTitle(it, override) + ". " + displayBody(it, override);
  const chunks = text.match(/[^.!?…؟]+[.!?…؟]?/g) || [text];
  const voices = speechSynthesis.getVoices();
  const voice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(ar ? "ar" : "fr"));
  speakingIdx = items.indexOf(it);
  btn.textContent = "⏹ إيقاف الصوت"; btn.classList.add("speaking");
  chunks.forEach((chunk, i) => {
    const u = new SpeechSynthesisUtterance(chunk.trim());
    u.lang = ar ? "ar-SA" : "fr-FR";
    if (voice) u.voice = voice;
    u.rate = 0.95;
    if (i === chunks.length - 1) u.onend = stopSpeech;
    u.onerror = stopSpeech;
    speechSynthesis.speak(u);
  });
}
if ("speechSynthesis" in window) speechSynthesis.getVoices();

function renderNews() {
  const list = visibleItems();
  const box = $("#news-list");
  if (!list.length) {
    box.innerHTML = '<p class="muted">لا أخبار مطابقة حالياً. جرّب قسماً آخر أو امسح البحث.</p>';
    return;
  }
  box.innerHTML = list.map((it) => {
    const idx = items.indexOf(it);
    const ar = isArShown(it, cardLang[idx]);
    const toggle = hasAr(it)
      ? `<button class="card-toggle" data-toggle="${idx}" type="button">${ar ? "الأصل 🇫🇷" : "الترجمة العربية 🇸🇦"}</button>`
      : "";
    return `<article class="card" data-idx="${idx}" tabindex="0" role="button" aria-label="${esc(displayTitle(it, cardLang[idx]))}">
      <div class="meta"><span class="badge ${esc(it.sourceKind)}">${KIND_LABEL[it.sourceKind] || ""}</span>
      <span>${esc(it.source)}</span><span>🕐 ${esc(fmtDate(it.publishedAt))}</span>
      ${ar ? '<span class="tr-badge">🌐 مترجم إلى العربية</span>' : ""}</div>
      <h3 dir="auto" class="${ar ? "" : "fr-text"}">${esc(displayTitle(it, cardLang[idx]))}</h3>
      <p class="snippet ${ar ? "" : "fr-text"}" dir="auto">${esc(displaySnippet(it, cardLang[idx]))}</p>
      <div class="card-foot"><span class="read-more">📖 قراءة المزيد ←</span><button class="card-listen" data-listen="${idx}" type="button">🔊 استمع للخبر</button>${toggle}</div></article>`;
  }).join("");
  $$("#news-list .card").forEach((c) => {
    const open = () => openReader(items[Number(c.dataset.idx)]);
    c.addEventListener("click", open);
    c.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
  });
  $$("#news-list [data-listen]").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const idx = Number(b.dataset.listen);
      speakItem(items[idx], cardLang[idx], b);
    });
  });
  $$("#news-list [data-toggle]").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const idx = Number(b.dataset.toggle);
      cardLang[idx] = isArShown(items[idx], cardLang[idx]) ? "fr" : "ar";
      renderNews();
    });
  });
}

function paragraphs(text) {
  const sentences = String(text || "").split(/(?<=[.!?…؟])\s+/).filter(Boolean);
  const paras = [];
  for (let i = 0; i < sentences.length; i += 3) paras.push(sentences.slice(i, i + 3).join(" "));
  return paras.length ? paras : [text || ""];
}

function openReader(it, keepLang) {
  if (!it) return;
  readerItem = it;
  if (!keepLang) readerLang = null;
  const ar = isArShown(it, readerLang);
  const langBar = `<div class="reader-toggle" role="group" aria-label="لغة الخبر">
      ${hasAr(it) ? `<button type="button" data-lang="ar" class="${ar ? "active" : ""}">🇸🇦 الترجمة العربية</button>
         <button type="button" data-lang="fr" class="${ar ? "" : "active"}">🇫🇷 الأصل</button>` : ""}
      ${!it.bodyAr ? `<button type="button" id="reader-translate">🌐 ترجم إلى العربية</button>` : ""}
      <button type="button" id="reader-listen">🔊 استمع للخبر</button>
    </div>`;
  $("#reader-body").innerHTML = `
    <div class="meta"><span class="badge ${esc(it.sourceKind)}">${KIND_LABEL[it.sourceKind] || ""}</span>
    <span>${esc(it.source)}</span><span>🕐 ${esc(fmtDate(it.publishedAt))}</span>
    ${ar ? '<span class="tr-badge">🌐 مترجم إلى العربية</span>' : ""}</div>
    ${langBar}
    <h2 dir="auto" class="${ar ? "" : "fr-text"}">${esc(displayTitle(it, readerLang))}</h2>
    ${it.image ? `<img src="${esc(it.image)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
    ${paragraphs(displayBody(it, readerLang)).map((p) =>
      `<p dir="auto" class="${ar ? "" : "fr-text"}">${esc(p)}</p>`).join("")}
    <p class="muted small">${ar
      ? "الترجمة العربية آلية من النص الفرنسي الأصلي، والأسماء والأرقام كما وردت. للتحقق والمتابعة:"
      : "النص منقول من مصدره كما نُشر. للتحقق والمتابعة:"}</p>
    <a class="src-link" href="${esc(it.url)}" target="_blank" rel="noopener">المصدر الأصلي ↗</a>`;
  $$("#reader-body [data-lang]").forEach((b) => {
    b.addEventListener("click", () => { stopSpeech(); readerLang = b.dataset.lang; openReader(it, true); });
  });
  const listenBtn = $("#reader-listen");
  if (listenBtn) listenBtn.addEventListener("click", () => speakItem(it, readerLang, listenBtn));
  const trBtn = $("#reader-translate");
  if (trBtn) trBtn.addEventListener("click", () => translateItem(it, trBtn));
  showView("reader");
  window.scrollTo({ top: 0 });
}

function showView(name) {
  if (name !== "reader") stopSpeech();
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  $$(".tabs button").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
}

function applySettings() {
  document.body.classList.toggle("dark", !!settings.dark);
  document.documentElement.style.setProperty("--font", (settings.font || 16) + "px");
  $("#set-dark").checked = !!settings.dark;
  $("#set-font").value = String(settings.font || 16);
  $("#set-external").checked = !!settings.external;
  const setAr = $("#set-arabic");
  if (setAr) setAr.checked = !!settings.showAr;
  $$(".lang-toggle button").forEach((b) =>
    b.classList.toggle("active", (b.dataset.lang === "ar") === !!settings.showAr));
}
function saveSettings() {
  localStorage.setItem("ali-jeedo-settings", JSON.stringify(settings));
  applySettings();
  renderNews();
}
function loadNewsTickerOnly() {
  if (items.length) {
    $("#ticker").textContent =
      "🔴 " + items.slice(0, 3).map((i) => displayTitle(i)).join("  •  ");
  }
}

async function loadNews() {
  try {
    const res = await fetch("news.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    items = (data.items || []).slice().sort((a, b) =>
      String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
    items.forEach(loadCachedTranslation);
    const withAr = items.filter(hasAr).length;
    $("#updated").textContent = data.generatedAt
      ? `آخر تحديث للأخبار: ${fmtDate(data.generatedAt)} · ${items.length} خبراً من المصادر المالية · ${withAr} مترجماً إلى العربية`
      : "";
    $("#ticker").textContent = items.length
      ? "🔴 " + items.slice(0, 3).map((i) => displayTitle(i)).join("  •  ")
      : "";
  } catch (e) {
    $("#news-list").innerHTML = '<p class="muted">تعذّر تحميل الأخبار. تحقق من اتصالك ثم حدّث الصفحة.</p>';
    return;
  }
  renderNews();
}

function init() {
  $("#year").textContent = new Date().getFullYear();
  $("#official-list").innerHTML = OFFICIAL_PAGES.map(([ar, fr, url]) =>
    `<a href="${url}" target="_blank" rel="noopener"><span>${ar}<br><small dir="ltr">${fr}</small></span><span>↗</span></a>`).join("");
  $$(".tabs button").forEach((b) => b.addEventListener("click", () => showView(b.dataset.view)));
  $$(".cats button").forEach((b) => b.addEventListener("click", () => {
    activeCat = b.dataset.cat;
    $$(".cats button").forEach((x) => x.classList.toggle("active", x === b));
    renderNews();
  }));
  $("#search").addEventListener("input", renderNews);
  $("#reader-back").addEventListener("click", () => showView("home"));
  $("#set-dark").addEventListener("change", (e) => { settings.dark = e.target.checked; saveSettings(); });
  $("#set-font").addEventListener("change", (e) => { settings.font = Number(e.target.value); saveSettings(); });
  $("#set-external").addEventListener("change", (e) => { settings.external = e.target.checked; saveSettings(); });
  const setAr = $("#set-arabic");
  if (setAr) setAr.addEventListener("change", (e) => { settings.showAr = e.target.checked; saveSettings(); });
  $$(".lang-toggle button").forEach((b) => b.addEventListener("click", () => {
    settings.showAr = b.dataset.lang === "ar";
    saveSettings();
    loadNewsTickerOnly();
  }));
  applySettings();
  loadNews();

  let deferred = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); deferred = e; $("#install-btn").hidden = false;
  });
  $("#install-btn").addEventListener("click", async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice;
    deferred = null; $("#install-btn").hidden = true;
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}
document.addEventListener("DOMContentLoaded", init);

// Opening dhikr; on Fridays it becomes blessings on the Prophet ﷺ
(function () {
  const el = document.getElementById("dhikr");
  if (el && new Date().getDay() === 5) {
    el.textContent = "🕌 جمعة مباركة — اللهم صلِّ وسلِّم وبارك على نبينا محمد ﷺ";
    el.classList.add("friday");
  }
})();
