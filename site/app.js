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

function visibleItems() {
  const q = $("#search").value.trim().toLowerCase();
  return items.filter((it) => {
    if (it.sourceKind === "external" && !settings.external) return false;
    if (activeCat !== "all" && it.category !== activeCat) return false;
    if (q && !(it.title + " " + it.snippet + " " + it.source).toLowerCase().includes(q)) return false;
    return true;
  });
}

function renderNews() {
  const list = visibleItems();
  const box = $("#news-list");
  if (!list.length) {
    box.innerHTML = '<p class="muted">لا أخبار مطابقة حالياً. جرّب قسماً آخر أو امسح البحث.</p>';
    return;
  }
  box.innerHTML = list.map((it) => {
    const idx = items.indexOf(it);
    return `<article class="card" data-idx="${idx}" tabindex="0" role="button" aria-label="${esc(it.title)}">
      <div class="meta"><span class="badge ${esc(it.sourceKind)}">${KIND_LABEL[it.sourceKind] || ""}</span>
      <span>${esc(it.source)}</span><span>🕐 ${esc(fmtDate(it.publishedAt))}</span></div>
      <h3 dir="auto">${esc(it.title)}</h3>
      <p class="snippet" dir="auto">${esc(it.snippet)}</p>
      <span class="read-more">قراءة المزيد ←</span></article>`;
  }).join("");
  $$("#news-list .card").forEach((c) => {
    const open = () => openReader(items[Number(c.dataset.idx)]);
    c.addEventListener("click", open);
    c.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
  });
}

function openReader(it) {
  if (!it) return;
  const body = (it.body && it.body.length > 80) ? it.body : (it.snippet || "");
  $("#reader-body").innerHTML = `
    <div class="meta"><span class="badge ${esc(it.sourceKind)}">${KIND_LABEL[it.sourceKind] || ""}</span>
    <span>${esc(it.source)}</span><span>🕐 ${esc(fmtDate(it.publishedAt))}</span></div>
    <h2 dir="auto">${esc(it.title)}</h2>
    ${it.image ? `<img src="${esc(it.image)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
    <p dir="auto">${esc(body)}</p>
    <p class="muted small">النص منقول من مصدره كما نُشر. للتحقق والمتابعة:</p>
    <a class="src-link" href="${esc(it.url)}" target="_blank" rel="noopener">المصدر الأصلي ↗</a>`;
  showView("reader");
  window.scrollTo({ top: 0 });
}

function showView(name) {
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  $$(".tabs button").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
}

function applySettings() {
  document.body.classList.toggle("dark", !!settings.dark);
  document.documentElement.style.setProperty("--font", (settings.font || 16) + "px");
  $("#set-dark").checked = !!settings.dark;
  $("#set-font").value = String(settings.font || 16);
  $("#set-external").checked = !!settings.external;
}
function saveSettings() {
  localStorage.setItem("ali-jeedo-settings", JSON.stringify(settings));
  applySettings();
  renderNews();
}

async function loadNews() {
  try {
    const res = await fetch("news.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    items = (data.items || []).slice().sort((a, b) =>
      String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
    $("#updated").textContent = data.generatedAt
      ? `آخر تحديث للأخبار: ${fmtDate(data.generatedAt)} · ${items.length} خبراً من المصادر المالية`
      : "";
    $("#ticker").textContent = items.length
      ? "🔴 " + items.slice(0, 3).map((i) => i.title).join("  •  ")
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
