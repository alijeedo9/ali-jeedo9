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
  ["الشرطة الوطنية – خلية الإعلام", "Cellule de Communication de la Police Nationale", "https://www.facebook.com/ccpndgpn"],
  ["الدرك الوطني", "Gendarmerie Nationale", "https://www.facebook.com/profile.php?id=100057592833545"],
  ["الحماية المدنية", "Protection Civile (DGPC)", "https://www.facebook.com/profile.php?id=100066828819199"],
  ["التلفزيون الرسمي ORTM (الموقع)", "ORTM", "https://www.ortm.ml"],
];

const KIND_LABEL = { official: "مصدر رسمي مالي", malian: "مصدر مالي", external: "مصدر خارجي", press: "صحيفة خاصة – ليست رسمية", aes: "مصدر رسمي – دولة تحالف", africa: "الاتحاد الأفريقي – رسمي" };

// 🔔 OneSignal (إشعارات الأخبار): ضع App ID هنا فقط بعد إنشاء حساب OneSignal،
// مثال: const ONESIGNAL_APP_ID = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx";
// ما دام فارغاً، زر الإشعارات يحفظ اختيارات القارئ على هاتفه ويعرض شرحاً لطيفاً دون كسر أي شيء.
const ONESIGNAL_APP_ID = "d3ffb150-c720-4172-b295-d3ecf6836288";
let items = [];
let pressItems = [];   // private Malian newspapers: own tab + mixed into home with a warning badge
const pressLang = {};  // per-press-card language override: idx -> "ar" | "fr"
let aesItems = [];     // AES allies (Burkina/Niger, official only) + Africa (AU official): own tab
const aesLang = {};    // per-AES-card language override: idx -> "ar" | "fr"
let readerReturn = "home";
let activeCat = "all";
let activeDay = "all";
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
function shortSummary(text) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (t.length <= 220) return t;
  const cut = t.slice(0, 220);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("؟ "), cut.lastIndexOf("! "));
  return (end > 90 ? cut.slice(0, end + 1) : cut.trim()) + " …";
}
function displaySnippet(it, override) {
  if (wantAr(it, override) && it.bodyAr) return shortSummary(it.bodyAr);
  return shortSummary(it.snippet || it.body || "");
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
  for (const chunk of chunkText(text, 700)) {
    let done = null;
    for (const client of ["gtx", "dict-chrome-ex", "gtx"]) {
      try {
        const url = "https://translate.googleapis.com/translate_a/single?client=" + client + "&sl=fr&tl=ar&dt=t&q="
          + encodeURIComponent(chunk);
        const res = await fetch(url);
        if (!res.ok) throw new Error(res.status);
        const data = await res.json();
        done = (data[0] || []).map((seg) => seg && seg[0] ? seg[0] : "").join("").trim();
        if (done) break;
      } catch (e) { await new Promise((r) => setTimeout(r, 2500)); }
    }
    if (!done) throw new Error("translate failed");
    parts.push(done);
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
    renderPress();
    if (readerItem === it) openReader(it, true);
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = "تعذّرت الترجمة، حاول مجدداً"; }
  }
}

function likedIds(){ try{return JSON.parse(localStorage.getItem("ali-jeedo-likes")||"[]")}catch(e){return[]} }
function likeBtn(id){ const on=likedIds().includes(id); return `<button class="card-listen" data-like="${esc(id)}" type="button">${on?"❤️ أعجبني":"🤍 إعجاب"}</button>`; }
function shareBtn(id){ return `<button class="card-listen" data-share="${esc(id)}" type="button">🖼️ شارك الخبر كصورة</button>`; }
function bindLikeShare(scope, find){
  $$(scope+" [data-like]").forEach((b)=>b.addEventListener("click",(e)=>{e.stopPropagation();
    let l=likedIds(); const id=b.dataset.like;
    l=l.includes(id)?l.filter(x=>x!==id):[...l,id];
    localStorage.setItem("ali-jeedo-likes",JSON.stringify(l));
    b.textContent=l.includes(id)?"❤️ أعجبني":"🤍 إعجاب";}));
  $$(scope+" [data-share]").forEach((b)=>b.addEventListener("click",async(e)=>{e.stopPropagation();
    const it=find(b.dataset.share); if(!it)return;
    // One merged button (owner 2026-12-30): share the story as a framed
    // Ali_jeedo image; plain share below is only the fallback.
    if(window.__shareFramedImage){ const old=b.textContent; b.textContent="⏳ جارٍ تجهيز الصورة…";
      try{ await window.__shareFramedImage(it); b.textContent=old; return; }catch(err){ b.textContent=old; } }
    const title=displayTitle(it,null)||"أخبار مالي";
    const url="https://alijeedo9.github.io/ali-jeedo9/";
    const text=title+"\nعلي_جدو | Ali_jeedo – أخبار مالي";
    // Share WITH the story photo attached, so the big picture shows in
    // WhatsApp/Snapchat/etc. (owner report 2026-12-30). Falls back to a
    // plain link share when the photo cannot be fetched or attached.
    let shared=false;
    if(navigator.share && it.image){
      try{
        const res=await fetch(it.image);
        if(res.ok){
          const blob=await res.blob();
          const ext=(blob.type.split("/")[1]||"jpg").replace("jpeg","jpg");
          const file=new File([blob],"ali-jeedo-news."+ext,{type:blob.type||"image/jpeg"});
          if(navigator.canShare && navigator.canShare({files:[file]})){
            await navigator.share({title,text:text+"\n"+url,files:[file]});
            shared=true;
          }
        }
      }catch(err){ if(err && err.name==="AbortError") shared=true; }
    }
    if(!shared && navigator.share){ try{await navigator.share({title,text,url})}catch(err){} }
    else { try{await navigator.clipboard.writeText(text); b.textContent="✅ نُسخ الرابط";}catch(err){} }
  }));
}
function visibleItems() {
  const q = $("#search").value.trim().toLowerCase();
  return items.filter((it) => {
    if (it.sourceKind === "external" && !settings.external) return false;
    if (activeCat !== "all" && it.category !== activeCat) return false;
    if (activeDay !== "all") {
      const d = new Date(it.publishedAt); if (isNaN(d)) return false;
      const start = new Date(); start.setHours(0, 0, 0, 0);
      const diff = Math.floor((start - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
      if (diff !== Number(activeDay)) return false;
    }
    if (q && !(it.title + " " + (it.titleAr || "") + " " + it.snippet + " "
      + (it.bodyAr || "") + " " + it.source).toLowerCase().includes(q)) return false;
    return true;
  });
}


// --- Listen button: reads the story aloud with the reader's own device voice ---
let speakingIdx = null; // key of the item being read aloud
function stopSpeech() {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  speakingIdx = null;
  $$("[data-listen]").forEach((b) => { b.textContent = "🔊 استمع للخبر"; b.classList.remove("speaking"); });
  const rb = $("#reader-listen");
  if (rb) { rb.textContent = "🔊 استمع للخبر"; rb.classList.remove("speaking"); }
}
let speechRate = 0.95;  // shared voice speed for all stories (cards + reader)
const SPEECH_RATES = [0.75, 0.95, 1.25, 1.5];
const SPEECH_LABELS = ["🐢 بطيء", "🔊 عادي", "⏩ سريع", "🚀 أسرع"];
function speedBtn() {
  const i = SPEECH_RATES.indexOf(speechRate);
  return `<button class="card-listen" data-speed type="button">${i === 1 ? "⏩ سرعة الصوت" : SPEECH_LABELS[i] + " ×" + SPEECH_RATES[i]}</button>`;
}
function bindSpeed(scope) {
  $$ (scope + " [data-speed]").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation();
    const i = (SPEECH_RATES.indexOf(speechRate) + 1) % SPEECH_RATES.length;
    speechRate = SPEECH_RATES[i];
    $$("[data-speed]").forEach((x) => {
      x.textContent = i === 1 ? "⏩ سرعة الصوت" : SPEECH_LABELS[i] + " ×" + SPEECH_RATES[i];
    });
  }));
}
function speakItem(it, override, btn, rate) {
  if (!("speechSynthesis" in window)) { btn.textContent = "الصوت غير مدعوم في هذا المتصفح"; return; }
  const speakKey = it.id || items.indexOf(it);
  if (speakingIdx === speakKey && speechSynthesis.speaking) { stopSpeech(); return; }
  stopSpeech();
  const ar = isArShown(it, override);
  // Clean the text for the ear: drop links/emojis/brackets, space out
  // numbers and punctuation so the voice pronounces clearly.
  const clean = (t) => String(t || "")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, " ")
    .replace(/\(([^)]{0,40})\)/g, "، $1، ")
    .replace(/\s*[-–—]\s*/g, "، ")
    .replace(/\s+/g, " ").trim();
  const text = clean(displayTitle(it, override)) + ". " + clean(displayBody(it, override));
  // Short pieces (~10 words) so a speed change while listening
  // applies within a second or two, not after a long sentence.
  const chunks = [];
  (text.match(/[^.!?…؟،,;؛:]+[.!?…؟،,;؛:]?/g) || [text]).forEach((part) => {
    const words = part.trim().split(/\s+/).filter(Boolean);
    for (let i = 0; i < words.length; i += 10) chunks.push(words.slice(i, i + 10).join(" "));
  });
  // Pick the BEST voice the reader's phone offers (owner: high quality).
  // Prefer enhanced/premium/neural voices, then the right dialect.
  const pickVoice = () => {
    const voices = speechSynthesis.getVoices().filter((v) =>
      v.lang && v.lang.toLowerCase().startsWith(ar ? "ar" : "fr"));
    if (!voices.length) return null;
    const score = (v) => {
      const n = (v.name + " " + v.lang).toLowerCase();
      let sc = 0;
      if (/premium|enhanced|neural|natural|wavenet/.test(n)) sc += 50;
      if (ar && /ar[-_](sa|001|eg)/.test(n)) sc += 10;
      if (!ar && /fr[-_]fr/.test(n)) sc += 10;
      if (v.localService) sc += 5;
      if (v.default) sc += 2;
      return sc;
    };
    return voices.sort((a, b) => score(b) - score(a))[0];
  };
  let voice = pickVoice();
  speakingIdx = speakKey;
  btn.textContent = "⏹ إيقاف الصوت"; btn.classList.add("speaking");
  // Speak sentence by sentence, reading the CURRENT speed for each
  // one, so the reader can speed up or slow down while listening
  // and it applies from the next sentence (owner 2026-12-31).
  const speakAll = () => {
    let i = 0;
    const next = () => {
      if (speakingIdx !== speakKey) return;
      if (i >= chunks.length) { stopSpeech(); return; }
      const u = new SpeechSynthesisUtterance(chunks[i++]);
      u.lang = ar ? "ar-SA" : "fr-FR";
      if (voice) u.voice = voice;
      u.rate = (typeof rate === "function" ? rate() : rate) || speechRate;
      u.pitch = 1;
      u.volume = 1;
      u.onend = next;
      u.onerror = (e) => { if (e && (e.error === "interrupted" || e.error === "canceled")) return; next(); };
      speechSynthesis.speak(u);
    };
    next();
  };
  // Voices sometimes load late on iPhone; wait briefly for the good one.
  if (!voice && speechSynthesis.getVoices().length === 0) {
    let done = false;
    const go = () => { if (done) return; done = true; voice = pickVoice(); speakAll(); };
    speechSynthesis.onvoiceschanged = go;
    setTimeout(go, 600);
  } else {
    speakAll();
  }
}
if ("speechSynthesis" in window) {
  speechSynthesis.getVoices();
  speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices();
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
    const ar = isArShown(it, cardLang[idx]);
    const toggle = `<button class="card-listen card-translate" data-toggle="${idx}" type="button">${ar ? "🇫🇷 الأصل" : "🌐 الترجمة العربية"}</button>`;
    return `<article class="card${it.sourceKind === "press" ? " press-card" : ""}" data-idx="${idx}" tabindex="0" role="button" aria-label="${esc(displayTitle(it, cardLang[idx]))}">
      <div class="meta"><span class="badge ${esc(it.sourceKind)}">${KIND_LABEL[it.sourceKind] || ""}</span>
      <span>${esc(it.source)}</span><span>🕐 ${esc(fmtDate(it.publishedAt))}</span>
      ${ar ? '<span class="tr-badge">🌐 مترجم إلى العربية</span>' : ""}</div>
      <h3 dir="auto" class="${ar ? "" : "fr-text"}">${esc(displayTitle(it, cardLang[idx]))}</h3>
      <p class="snippet ${ar ? "" : "fr-text"}" dir="auto">${esc(displaySnippet(it, cardLang[idx]))}</p>
      <div class="card-foot"><span class="read-more">📖 قراءة المزيد ←</span><button class="card-listen" data-listen="${idx}" type="button">🔊 استمع للخبر</button>${speedBtn()}${toggle}${likeBtn(it.id||it.url)}${shareBtn(it.id||it.url)}</div></article>`;
  }).join("");
  $$("#news-list .card").forEach((c) => {
    const open = (e) => { if (e && e.target.closest && e.target.closest("button")) return; openReader(items[Number(c.dataset.idx)], false, "home"); };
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
      if (!isArShown(items[idx], cardLang[idx]) && !items[idx].titleAr) { translateItem(items[idx], b); return; }
      cardLang[idx] = isArShown(items[idx], cardLang[idx]) ? "fr" : "ar";
      renderNews();
    });
  });
  bindSpeed("#news-list");
  bindLikeShare("#news-list", (id) => items.find((x) => (x.id || x.url) === id));
}

// --- Private Malian newspapers: own tab, and mixed into home with a warning badge ---
function renderPress() {
  const box = $("#press-list");
  if (!box) return;
  if (!pressItems.length) {
    box.innerHTML = '<p class="muted">لا أخبار صحف محملة حالياً. زر مواقع الصحف أعلاه مباشرة.</p>';
    return;
  }
  box.innerHTML = pressItems.map((it, idx) => {
    const ar = isArShown(it, pressLang[idx]);
    const toggle = `<button class="card-listen card-translate" data-press-toggle="${idx}" type="button">${ar ? "🇫🇷 الأصل" : "🌐 الترجمة العربية"}</button>`;
    return `<article class="card press-card" data-press-idx="${idx}" tabindex="0" role="button" aria-label="${esc(displayTitle(it, pressLang[idx]))}">
      <div class="meta"><span class="badge press">${KIND_LABEL.press}</span>
      <span>${esc(it.source)}</span><span>🕐 ${esc(fmtDate(it.publishedAt))}</span>
      ${ar ? '<span class="tr-badge">🌐 مترجم إلى العربية</span>' : ""}</div>
      <h3 dir="auto" class="${ar ? "" : "fr-text"}">${esc(displayTitle(it, pressLang[idx]))}</h3>
      <p class="snippet ${ar ? "" : "fr-text"}" dir="auto">${esc(displaySnippet(it, pressLang[idx]))}</p>
      <div class="card-foot"><span class="read-more">📖 قراءة المزيد ←</span><button class="card-listen" data-press-listen="${idx}" type="button">🔊 استمع للخبر</button>${speedBtn()}${toggle}${likeBtn(it.id || it.url)}${shareBtn(it.id || it.url)}</div></article>`;
  }).join("");
  $$("#press-list .card").forEach((c) => {
    const open = (e) => { if (e && e.target.closest && e.target.closest("button")) return; openReader(pressItems[Number(c.dataset.pressIdx)], false, "press"); };
    c.addEventListener("click", open);
    c.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
  });
  $$("#press-list [data-press-listen]").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const idx = Number(b.dataset.pressListen);
      speakItem(pressItems[idx], pressLang[idx], b);
    });
  });
  $$("#press-list [data-press-toggle]").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const idx = Number(b.dataset.pressToggle);
      if (!isArShown(pressItems[idx], pressLang[idx]) && !pressItems[idx].titleAr) { translateItem(pressItems[idx], b); return; }
      pressLang[idx] = isArShown(pressItems[idx], pressLang[idx]) ? "fr" : "ar";
      renderPress();
    });
  });
  bindSpeed("#press-list");
  bindLikeShare("#press-list", (id) => pressItems.find((x) => (x.id || x.url) === id));
}

// --- AES allies + Africa: official sources only, own tab, brief cards ---
function renderAes() {
  const box = $("#aes-list");
  if (!box) return;
  if (!aesItems.length) {
    box.innerHTML = '<p class="muted">لا أخبار محملة حالياً. ستظهر هنا بعد أول تحديث.</p>';
    return;
  }
  const flag = { burkina: "🇧🇫 بوركينا فاسو", niger: "🇳🇪 النيجر", africa: "🌍 أفريقيا" };
  box.innerHTML = aesItems.map((it, idx) => {
    const ar = isArShown(it, aesLang[idx]);
    const toggle = `<button class="card-listen card-translate" data-aes-toggle="${idx}" type="button">${ar ? "🇫🇷 الأصل" : "🌐 الترجمة العربية"}</button>`;
    return `<article class="card aes-card" data-aes-idx="${idx}" tabindex="0" role="button" aria-label="${esc(displayTitle(it, aesLang[idx]))}">
      <div class="meta"><span class="badge ${esc(it.sourceKind)}">${esc(flag[it.country] || "")} · ${KIND_LABEL[it.sourceKind] || ""}</span>
      <span>${esc(it.source)}</span><span>🕐 ${esc(fmtDate(it.publishedAt))}</span>
      ${ar ? '<span class="tr-badge">🌐 مترجم إلى العربية</span>' : ""}</div>
      <h3 dir="auto" class="${ar ? "" : "fr-text"}">${esc(displayTitle(it, aesLang[idx]))}</h3>
      <p class="snippet ${ar ? "" : "fr-text"}" dir="auto">${esc(displaySnippet(it, aesLang[idx]))}</p>
      <div class="card-foot"><span class="read-more">📖 قراءة المزيد ←</span><button class="card-listen" data-aes-listen="${idx}" type="button">🔊 استمع للخبر</button>${speedBtn()}${toggle}${likeBtn(it.id || it.url)}${shareBtn(it.id || it.url)}</div></article>`;
  }).join("");
  $$("#aes-list .card").forEach((c) => {
    const open = (e) => { if (e && e.target.closest && e.target.closest("button")) return; openReader(aesItems[Number(c.dataset.aesIdx)], false, "aes"); };
    c.addEventListener("click", open);
    c.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
  });
  $$("#aes-list [data-aes-listen]").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const idx = Number(b.dataset.aesListen);
      speakItem(aesItems[idx], aesLang[idx], b);
    });
  });
  $$("#aes-list [data-aes-toggle]").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const idx = Number(b.dataset.aesToggle);
      if (!isArShown(aesItems[idx], aesLang[idx]) && !aesItems[idx].titleAr) { translateItem(aesItems[idx], b); return; }
      aesLang[idx] = isArShown(aesItems[idx], aesLang[idx]) ? "fr" : "ar";
      renderAes();
    });
  });
  bindSpeed("#aes-list");
  bindLikeShare("#aes-list", (id) => aesItems.find((x) => (x.id || x.url) === id));
}

function paragraphs(text) {
  const sentences = String(text || "").split(/(?<=[.!?…؟])\s+/).filter(Boolean);
  const paras = [];
  for (let i = 0; i < sentences.length; i += 3) paras.push(sentences.slice(i, i + 3).join(" "));
  return paras.length ? paras : [text || ""];
}

let homeScrollY = 0;
function openReader(it, keepLang, returnView) {
  if (!keepLang) homeScrollY = window.scrollY;
  if (!it) return;
  if (!keepLang) readerReturn = returnView || "home";
  readerItem = it;
  if (!keepLang) readerLang = null;
  const ar = isArShown(it, readerLang);
  if (it.sourceKind === "important") {
    try {
      const r = JSON.parse(localStorage.getItem("ali-jeedo-imp-read") || "[]");
      if (!r.includes(it.id)) { r.push(it.id); localStorage.setItem("ali-jeedo-imp-read", JSON.stringify(r)); }
    } catch (e) {}
    $("#reader-body").innerHTML = `
      <div class="meta"><span class="badge important">⭐ خبر مهم</span>
      <span>${esc(it.source)}</span><span>🕐 ${esc(fmtDate(it.publishedAt))}</span></div>
      ${it.image ? `<img src="${esc(it.image)}" alt="" style="width:100%;border-radius:14px">` : ""}
      <div class="reader-toggle"><button type="button" id="reader-listen">🔊 استمع للخبر</button><button type="button" id="reader-speed">⏩ سرعة الصوت</button></div>`;
    const lb = $("#reader-listen");
    if (lb) lb.addEventListener("click", async () => {
      const speakText = (t) => {
        if (!t) { lb.textContent = "لا نص واضح في الصورة"; return; }
        speakItem({ id: it.id, titleAr: "", title: "", bodyAr: t, body: t }, "ar", lb, () => impSpeechRate);
      };
      const existing = displayBody(it, null);
      if (!existing && it.image) {
        lb.textContent = "⏳ جارٍ قراءة الصورة…";
        try { const t = await ocrImage(it.image); it.bodyAr = t; it.bodyFr = t; speakText(t); }
        catch (e) { speakText(""); }
      } else speakText(existing);
    });
    const sb = $("#reader-speed");
    if (sb) sb.addEventListener("click", () => {
      const rates = [0.75, 0.95, 1.25, 1.5];
      const labels = ["🐢 بطيء", "🔊 عادي", "⏩ سريع", "🚀 أسرع"];
      const i = (rates.indexOf(impSpeechRate) + 1) % rates.length;
      impSpeechRate = rates[i];
      sb.textContent = labels[i] + " ×" + rates[i];
    });
    showView("reader");
    requestAnimationFrame(() => requestAnimationFrame(() => { const r = $("#reader-body"); if (r) window.scrollTo({ top: r.getBoundingClientRect().top + window.scrollY - 70 }); }));
    return;
  }
  const langBar = `<div class="reader-toggle" role="group" aria-label="لغة الخبر">
      ${hasAr(it) ? `<button type="button" data-lang="ar" class="${ar ? "active" : ""}">🇸🇦 الترجمة العربية</button>
         <button type="button" data-lang="fr" class="${ar ? "" : "active"}">🇫🇷 الأصل</button>` : ""}
      ${!it.bodyAr ? `<button type="button" id="reader-translate">🌐 ترجم إلى العربية</button>` : ""}
      <button type="button" id="reader-listen">🔊 استمع للخبر</button>
      <button type="button" data-speed>${SPEECH_RATES.indexOf(speechRate) === 1 ? "⏩ سرعة الصوت" : SPEECH_LABELS[SPEECH_RATES.indexOf(speechRate)] + " ×" + speechRate}</button>
    </div>`;
  $("#reader-body").innerHTML = `
    <div class="meta"><span class="badge ${esc(it.sourceKind)}">${esc(it.badgeLabel || KIND_LABEL[it.sourceKind] || "")}</span>
    <span>${esc(it.source)}</span><span>🕐 ${esc(fmtDate(it.publishedAt))}</span>
    ${ar ? '<span class="tr-badge">🌐 مترجم إلى العربية</span>' : ""}</div>
    ${it.sourceKind === "press" ? '<p class="press-warning">⚠️ صحيفة خاصة ليست رسمية — تحقق من الخبر عند مصدر رسمي قبل اعتماده.</p>' : ""}
    ${langBar}
    <h2 dir="auto" class="${ar ? "" : "fr-text"}">${esc(displayTitle(it, readerLang))}</h2>
    ${it.image ? `<img src="${esc(it.image)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
    ${paragraphs(displayBody(it, readerLang)).map((p) =>
      `<p dir="auto" class="${ar ? "" : "fr-text"}">${esc(p)}</p>`).join("")}
    <p class="muted small">${ar
      ? "الترجمة العربية آلية من النص الفرنسي الأصلي، والأسماء والأرقام كما وردت. للتحقق والمتابعة:"
      : "النص منقول من مصدره كما نُشر. للتحقق والمتابعة:"}</p>
    ${it.url ? `<a class="src-link" href="${esc(it.url)}" target="_blank" rel="noopener">المصدر الأصلي ↗</a>` : ""}`;
  $$("#reader-body [data-lang]").forEach((b) => {
    b.addEventListener("click", () => { stopSpeech(); readerLang = b.dataset.lang; openReader(it, true); });
  });
  const listenBtn = $("#reader-listen");
  if (listenBtn) listenBtn.addEventListener("click", () => speakItem(it, readerLang, listenBtn));
  bindSpeed("#reader-body");
  const trBtn = $("#reader-translate");
  if (trBtn) trBtn.addEventListener("click", () => translateItem(it, trBtn));
  showView("reader");
  requestAnimationFrame(() => requestAnimationFrame(() => { const r = $("#reader-body"); if (r) window.scrollTo({ top: r.getBoundingClientRect().top + window.scrollY - 70 }); }));
}

function showView(name) {
  if (name !== "reader") stopSpeech();
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  $$(".tabs button").forEach((b) => { const on = b.dataset.view === name; b.classList.toggle("active", on); if (on) b.scrollIntoView({ inline: "center", block: "nearest" }); });
  if (name !== "reader") window.scrollTo({ top: 0 });
}

function applySettings() {
  if (!settings.darkAuto) document.body.classList.toggle("dark", !!settings.dark);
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
  renderPress();
  renderAes();
  renderImportant();
}
function setTicker() {
  const heads = items.filter((i) => i.sourceKind !== "press").slice(0, 8)
    .filter((i) => i.titleAr).map((i) => i.titleAr).filter(Boolean);
  const el = $("#ticker");
  if (!el || !heads.length) return;
  const line = heads.map((h) => "🔴 " + h).join("   •   ") + "   •   ";
  el.innerHTML = '<div class="ticker-track"><span>' + esc(line) + '</span><span aria-hidden="true">' + esc(line) + "</span></div>";
  const track = el.querySelector(".ticker-track");
  if (track) track.style.animationDuration = Math.max(28, line.length / 2.2) + "s";
}
function loadNewsTickerOnly() { setTicker(); }

async function loadNews() {
  try {
    const res = await fetch("news.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    items = (data.items || []).slice();
    pressItems = (data.pressItems || []).slice().sort((a, b) =>
      String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
    // Press also appears on the home page, mixed in by date and badged
    // «صحيفة خاصة – ليست رسمية». Merge without duplicates (the fetcher
    // may already include press items in "items"); press tab kept as is.
    const byUrl = new Map(items.map((it) => [it.url, it]));
    pressItems = pressItems.map((it) => byUrl.get(it.url) || it);
    pressItems.forEach((it) => { if (!byUrl.has(it.url)) items.push(it); });
    items.sort((a, b) =>
      String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
    items.forEach((it) => { it.id = it.id || it.url; loadCachedTranslation(it); });
    aesItems = (data.aesItems || []).slice().sort((a, b) =>
      String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
    aesItems.forEach((it) => { it.id = it.id || it.url; loadCachedTranslation(it); });
    // Reader choice: AES/Africa news also on the home page, mixed by date.
    if (settings.aesHome) {
      const have = new Set(items.map((it) => it.url));
      aesItems.forEach((it) => { if (!have.has(it.url)) items.push(it); });
      items.sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
    }
    const withAr = items.filter(hasAr).length;
    $("#updated").textContent = data.generatedAt
      ? `آخر تحديث للأخبار: ${fmtDate(data.generatedAt)} · ${items.length} خبراً${pressItems.length ? ` منها ${pressItems.length} من صحف خاصة` : ""} · ${withAr} مترجماً إلى العربية`
      : "";
    setTicker();
  } catch (e) {
    $("#news-list").innerHTML = '<p class="muted">تعذّر تحميل الأخبار. تحقق من اتصالك ثم حدّث الصفحة.</p>';
    return;
  }
  renderNews();
  renderPress();
  renderAes();
}

function init() {
  // Every entry starts on the home page top, important news collapsed,
  // so readers see the newest main news first.
  try { history.scrollRestoration = "manual"; } catch (e) {}
  window.scrollTo(0, 0);
  $("#year").textContent = new Date().getFullYear();
  $("#official-list").innerHTML = OFFICIAL_PAGES.map(([ar, fr, url]) =>
    `<a href="${url}" target="_blank" rel="noopener"><span>${ar}<br><small dir="ltr">${fr}</small></span><span>↗</span></a>`).join("");
  $$(".tabs button").forEach((b) => b.addEventListener("click", () => {
    showView(b.dataset.view);
    // Home always returns to the top of the home page, wherever the reader is.
    if (b.dataset.view === "home") window.scrollTo({ top: 0, behavior: "smooth" });
  }));
  $$(".cats:not(#archive-cats) button").forEach((b) => b.addEventListener("click", () => {
    activeCat = b.dataset.cat;
    $$(".cats:not(#archive-cats) button").forEach((x) => x.classList.toggle("active", x === b));
    renderNews();
  }));
  $("#search").addEventListener("input", renderNews);
  $("#reader-back").addEventListener("click", () => { showView(readerReturn); if (readerReturn === "home") requestAnimationFrame(() => window.scrollTo({ top: homeScrollY })); });
  $("#set-dark").addEventListener("change", (e) => { settings.dark = e.target.checked; settings.darkAuto = false; saveSettings(); const a = $("#set-dark-auto"); if (a) a.checked = false; });
  $("#set-font").addEventListener("change", (e) => { settings.font = Number(e.target.value); saveSettings(); });
  $("#set-external").addEventListener("change", (e) => { settings.external = e.target.checked; saveSettings(); });
  const setAesHome = $("#set-aes-home");
  if (setAesHome) { setAesHome.checked = !!settings.aesHome; setAesHome.addEventListener("change", (e) => { settings.aesHome = e.target.checked; saveSettings(); loadNews(); }); }
  const setAr = $("#set-arabic");
  if (setAr) setAr.addEventListener("change", (e) => { settings.showAr = e.target.checked; saveSettings(); });
  $$(".lang-toggle button").forEach((b) => b.addEventListener("click", () => {
    settings.showAr = b.dataset.lang === "ar";
    saveSettings();
    loadNewsTickerOnly();
  }));
  applySettings();
  initNotifications();
  loadNews();
  loadImportant();
  initImportantEditor();

  // Permanent install button in Settings: whoever dismissed the card
  // finds it here. It opens the same card with his phone's own way.
  $("#install-btn").addEventListener("click", () => {
    const card = $("#install-card");
    if (card) { card.hidden = false; const b = $("#install-now"); if (b) b.click(); }
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js?v=12").then((reg) => {
      // Owner rule 2026-12-30: every renewal must reach everyone, even
      // readers who installed the platform on their home screen. Check
      // for a new version on every open and every 15 minutes.
      reg.update();
      setInterval(() => reg.update(), 15 * 60 * 1000);
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) reg.update();
      });
      let reloaded = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (reloaded || sessionStorage.getItem("aj-reloaded")) return;
        reloaded = true;
        sessionStorage.setItem("aj-reloaded", "1");
        location.reload();
      });
      reg.addEventListener("updatefound", () => {
        const nw = reg.installing;
        if (nw) nw.addEventListener("statechange", () => {
          if (nw.state === "activated" && !sessionStorage.getItem("aj-reloaded")) {
            sessionStorage.setItem("aj-reloaded", "1");
            location.reload();
          }
        });
      });
    }).catch(() => {});
  }
}
document.addEventListener("DOMContentLoaded", init);

// Opening dhikr rotates every minute with a gentle wiggle; Fridays: blessings on the Prophet ﷺ
(function () {
  const el = document.getElementById("dhikr");
  if (!el) return;
  if (new Date().getDay() === 5) {
    el.textContent = "🕌 جمعة مباركة — اللهم صلِّ وسلِّم وبارك على نبينا محمد ﷺ";
    el.classList.add("friday");
    return;
  }
  const adhkar = [
    "🤲 سبحان الله وبحمده، سبحان الله العظيم",
    "🤲 لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير",
    "🤲 أستغفر الله العظيم وأتوب إليه",
    "🤲 اللهم صلِّ وسلِّم على نبينا محمد ﷺ",
    "🤲 لا حول ولا قوة إلا بالله",
    "🤲 الحمد لله، والله أكبر، ولا إله إلا الله",
    "🤲 سبحان الله، والحمد لله، ولا إله إلا الله، والله أكبر",
    "🤲 يا حي يا قيوم برحمتك أستغيث",
  ];
  let i = 0;
  try {
    i = (parseInt(localStorage.getItem("ali-jeedo-dhikr-start") || "0", 10) + 1) % adhkar.length;
    localStorage.setItem("ali-jeedo-dhikr-start", String(i));
  } catch (e) { i = Math.floor(Math.random() * adhkar.length); }
  el.textContent = adhkar[i];
  setInterval(() => {
    i = (i + 1) % adhkar.length;
    el.textContent = adhkar[i];
  }, 60000);
  setInterval(() => {
    el.classList.remove("dhikr-wiggle");
    void el.offsetWidth;
    el.classList.add("dhikr-wiggle");
  }, 5000);
})();


// ================= ⭐ Important news (owner-published) =================
let importantItems = [];
let impExpanded = false;       // published items, normalized like news items
const impLang = {};            // per-card language override by id
const IMP_DRAFT_KEY = "ali-jeedo-important-drafts";
const IMP_TOKEN_KEY = "ali-jeedo-gh-token";
const IMP_REPO = "alijeedo9/ali-jeedo9";

function normalizeImportant(raw) {
  return {
    id: raw.id || ("imp-" + Math.random().toString(36).slice(2, 10)),
    title: raw.titleFr || raw.titleAr || "",
    titleAr: raw.titleAr || "",
    body: raw.bodyFr || raw.bodyAr || "",
    bodyAr: raw.bodyAr || "",
    snippet: raw.bodyFr || raw.bodyAr || "",
    source: raw.source || "علي_جدو | Ali_jeedo",
    url: raw.sourceUrl || "",
    image: raw.image || "",
    publishedAt: raw.publishedAt || "",
    order: typeof raw.order === "number" ? raw.order : 0,
    sourceKind: "important",
    badgeLabel: "⭐ خبر مهم",
  };
}
function sortImportant(list) {
  return list.slice().sort((a, b) =>
    (a.order - b.order) ||
    String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
}
async function loadImportant() {
  try {
    const res = await fetch("important.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    importantItems = sortImportant((data.items || []).map(normalizeImportant));
  } catch (e) {
    importantItems = [];
  }
  renderImportant();
}
function renderImportant() {
  const section = $("#important-section");
  const box = $("#important-list");
  if (!section || !box) return;
  section.hidden = !importantItems.length;
  if (!importantItems.length) { box.innerHTML = ""; return; }
  let readIds = [];
  try { readIds = JSON.parse(localStorage.getItem("ali-jeedo-imp-read") || "[]"); } catch (e) {}
  const unread = importantItems.filter((x) => !readIds.includes(x.id));
  const shownItems = impExpanded ? importantItems : (unread.length ? unread.slice(0, 1) : importantItems.slice(0, 1));
  box.innerHTML = shownItems.map((it) => {
    const ar = isArShown(it, impLang[it.id]);
    const toggle = "";
    return `<article class="card important-card" data-imp-id="${esc(it.id)}" tabindex="0" role="button" aria-label="${esc(displayTitle(it, impLang[it.id]))}">
      <div class="meta"><span class="badge important">⭐ خبر مهم</span>
      <span>${esc(it.source)}</span><span>🕐 ${esc(fmtDate(it.publishedAt))}</span>
      </div>
      ${it.image ? `<img src="${esc(it.image)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
      <h3 dir="auto" class="${ar ? "" : "fr-text"}">${esc(displayTitle(it, impLang[it.id]))}</h3>
      <div class="card-foot"><span class="read-more">📖 قراءة المزيد ←</span><button class="card-listen" data-imp-listen="${esc(it.id)}" type="button">🔊 استمع للخبر</button><button class="card-listen" data-imp-speed type="button">⏩ سرعة الصوت</button>${likeBtn(it.id)}${shareBtn(it.id)}</div></article>`;
  }).join("") + (importantItems.length > 1 ? `<button class="imp-btn" id="imp-more" type="button" style="width:100%;padding:.9rem;font-size:1.05rem">${impExpanded ? "🔼 إخفاء الصور السابقة" : "⭐ اكتشف المزيد من الأخبار المهمة (" + importantItems.length + ")"}</button>` : "");
  if (!impExpanded && readIds.length) box.innerHTML += `<button class="imp-btn" id="imp-read" type="button" style="width:100%;padding:.7rem">📚 الأخبار التي قرأتها (${readIds.filter((id) => importantItems.some((x) => x.id === id)).length})</button>`;
  const readBtn = $("#imp-read");
  if (readBtn) readBtn.addEventListener("click", () => { impExpanded = true; renderImportant(); });
  const moreBtn = $("#imp-more");
  if (moreBtn) moreBtn.addEventListener("click", () => { impExpanded = !impExpanded; renderImportant(); });
  bindLikeShare("#important-list", (id) => importantItems.find((x) => x.id === id));
  const byId = (id) => importantItems.find((x) => x.id === id);
  $$("#important-list .card").forEach((c) => {
    const open = () => openReader(byId(c.dataset.impId));
    c.addEventListener("click", open);
    c.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
  });
  $$("#important-list [data-imp-speed]").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const rates = [0.75, 0.95, 1.25, 1.5];
      const labels = ["🐢 بطيء", "🔊 عادي", "⏩ سريع", "🚀 أسرع"];
      const i = (rates.indexOf(impSpeechRate) + 1) % rates.length;
      impSpeechRate = rates[i];
      $$("#important-list [data-imp-speed]").forEach((x) => { x.textContent = labels[i] + " ×" + rates[i]; });
    });
  });
  $$("#important-list [data-imp-listen]").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const it = byId(b.dataset.impListen);
      const speakImageText = (t) => {
        if (!t) { b.textContent = "لا نص واضح في الصورة"; return; }
        const tmp = { id: it.id, titleAr: "", title: "", bodyAr: t, body: t };
        speakItem(tmp, "ar", b, () => impSpeechRate);
      };
      const existing = displayBody(it, impLang[it.id]);
      if (!existing && it.image) {
        b.textContent = "⏳ جارٍ قراءة الصورة…";
        ocrImage(it.image).then((t) => { it.bodyAr = t; it.bodyFr = t; speakImageText(t); })
          .catch(() => speakImageText(""));
      } else speakImageText(existing);
    });
  });
}


// ---------- OCR: read text inside important-news images ----------
let impOcrText = "";
let tesseractLoading = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve();
  if (!tesseractLoading) tesseractLoading = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
    s.onload = res; s.onerror = rej; document.head.appendChild(s);
  });
  return tesseractLoading;
}
async function ocrImage(src) {
  await loadTesseract();
  let input = src;
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = rej; i.src = src; });
    const y0 = Math.round(img.height * 0.50), y1 = Math.round(img.height * 0.81);
    const c = document.createElement("canvas");
    c.width = img.width; c.height = Math.max(1, y1 - y0);
    c.getContext("2d").drawImage(img, 0, y0, img.width, c.height, 0, 0, img.width, c.height);
    input = c;
  } catch (e) { input = src; }
  const { data } = await Tesseract.recognize(input, "ara+fra");
  return (data.text || "").replace(/\s+/g, " ").trim();
}
let impSpeechRate = 0.95;

// ---------- Owner editor ----------
let impDrafts = null;      // raw draft items (may carry imageData)
let impEditingId = null;
let impImageData = "";     // data URL of the picked photo, resized

function existingImage(){ const d=loadImpDrafts().find(x=>x.id===impEditingId); return d&&(d.imageData||d.image); }
function impStatus(msg) { const el = $("#imp-status"); if (el) el.textContent = msg; }
function loadImpDrafts() {
  if (impDrafts) return impDrafts;
  try { impDrafts = JSON.parse(localStorage.getItem(IMP_DRAFT_KEY) || "null"); } catch (e) { impDrafts = null; }
  if (!Array.isArray(impDrafts)) {
    impDrafts = importantItems.map((it) => ({
      id: it.id, titleFr: it.title, titleAr: it.titleAr, bodyFr: it.body,
      bodyAr: it.bodyAr, source: it.source, sourceUrl: it.url,
      image: it.image, publishedAt: it.publishedAt, order: it.order,
    }));
  }
  return impDrafts;
}
function saveImpDrafts() {
  try { localStorage.setItem(IMP_DRAFT_KEY, JSON.stringify(impDrafts)); }
  catch (e) { impStatus("⚠️ ذاكرة الهاتف ممتلئة، لم تُحفظ المسودة. انشر أو احذف صوراً قديمة."); }
}
let impListExpanded = false;
function renderImpList() {
  const box = $("#imp-list");
  if (!box) return;
  const drafts = loadImpDrafts();
  if (!drafts.length) {
    box.innerHTML = '<p class="muted small">لا أخبار مهمة بعد. أضف أول خبر من الخانات أعلاه.</p>';
    return;
  }
  const shown = impListExpanded ? drafts : drafts.slice(0, 3);
  box.innerHTML = shown.map((d) => { const i = drafts.indexOf(d); return `
    <div class="imp-item">
      ${d.imageData || d.image ? `<img src="${esc(d.imageData || d.image)}" alt="">` : ""}
      <span class="imp-item-title" dir="auto">${esc(d.titleAr || d.titleFr || "بدون عنوان")}</span>
      <button type="button" data-imp-up="${i}" aria-label="رفع">⬆️</button>
      <button type="button" data-imp-down="${i}" aria-label="خفض">⬇️</button>
      <button type="button" data-imp-edit="${i}" aria-label="تعديل">✏️</button>
      <button type="button" data-imp-del="${i}" aria-label="حذف">🗑️</button>
    </div>`; }).join("") + (drafts.length > 3 ? `<button type="button" class="imp-btn plain" id="imp-list-more" style="width:100%;margin-top:8px">${impListExpanded ? "🔼 إخفاء الأخبار القديمة" : "⭐ عرض كل أخباري (" + drafts.length + ")"}</button>` : "");
  const moreB = $("#imp-list-more");
  if (moreB) moreB.addEventListener("click", () => { impListExpanded = !impListExpanded; renderImpList(); });
  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= drafts.length) return;
    [drafts[i], drafts[j]] = [drafts[j], drafts[i]];
    drafts.forEach((d, k) => { d.order = k; });
    saveImpDrafts(); renderImpList();
  };
  $$("#imp-list [data-imp-up]").forEach((b) => b.addEventListener("click", () => move(Number(b.dataset.impUp), -1)));
  $$("#imp-list [data-imp-down]").forEach((b) => b.addEventListener("click", () => move(Number(b.dataset.impDown), 1)));
  $$("#imp-list [data-imp-del]").forEach((b) => b.addEventListener("click", () => {
    drafts.splice(Number(b.dataset.impDel), 1);
    drafts.forEach((d, k) => { d.order = k; });
    saveImpDrafts(); renderImpList();
    impStatus("حُذف الخبر من القائمة. اضغط «انشر» ليختفي من الموقع.");
  }));
  $$("#imp-list [data-imp-edit]").forEach((b) => b.addEventListener("click", () => {
    const d = drafts[Number(b.dataset.impEdit)];
    impEditingId = d.id;
    impImageData = d.imageData || "";
    const prev = $("#imp-preview");
    if (d.imageData || d.image) { prev.src = d.imageData || d.image; prev.hidden = false; }
    else prev.hidden = true;
    $("#imp-add").textContent = "💾 حفظ تعديل الخبر";
    impStatus("أنت تعدّل خبراً موجوداً. عدّل ثم اضغط «حفظ تعديل الخبر».");
    $("#important-editor").scrollIntoView({ behavior: "smooth" });
  }));
}
function clearImpForm() {
  ["imp-image"]
    .forEach((id) => { $("#" + id).value = ""; });
  impImageData = ""; impOcrText = ""; impEditingId = null;
  $("#imp-preview").hidden = true;
  $("#imp-add").textContent = "➕ أضف الخبر إلى القائمة";
}
function resizeImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = reject;
    img.src = url;
  });
}
function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin);
}
async function ghPutFile(token, path, base64Content, message) {
  const api = `https://api.github.com/repos/${IMP_REPO}/contents/${path}`;
  const headers = { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" };
  let sha = null;
  const head = await fetch(api + "?ref=main", { headers });
  if (head.ok) sha = (await head.json()).sha;
  else if (head.status !== 404) throw new Error("github-" + head.status);
  const res = await fetch(api, {
    method: "PUT", headers,
    body: JSON.stringify({ message, content: base64Content, branch: "main", ...(sha ? { sha } : {}) }),
  });
  if (!res.ok) throw new Error("github-" + res.status);
  return res.json();
}
function impPublishedJson(drafts) {
  return JSON.stringify({
    items: drafts.map((d, i) => ({
      id: d.id, titleAr: d.titleAr || "", titleFr: d.titleFr || "",
      bodyAr: d.bodyAr || "", bodyFr: d.bodyFr || "",
      image: d.image || "", source: d.source || "علي_جدو | Ali_jeedo",
      sourceUrl: d.sourceUrl || "", publishedAt: d.publishedAt || new Date().toISOString(),
      order: i,
    })),
  }, null, 2);
}
async function publishImportant() {
  const btn = $("#imp-publish");
  const token = $("#imp-token").value.trim();
  const drafts = loadImpDrafts();
  if (!token) { impStatus("⚠️ الصق مفتاح النشر أولاً. إن لم يكن عندك مفتاح، افتح «كيف أنشئ مفتاح النشر؟» أعلاه."); return; }
  localStorage.setItem(IMP_TOKEN_KEY, token);
  btn.disabled = true;
  try {
    for (const d of drafts) {
      if (d.imageData) {
        impStatus("⏳ جارٍ رفع صورة: " + (d.titleAr || d.titleFr || "خبر مهم") + " …");
        const path = `site/assets/important/${d.id}.jpg`;
        await ghPutFile(token, path, d.imageData.split(",")[1], "Add important news image " + d.id);
        d.image = `assets/important/${d.id}.jpg`;
        delete d.imageData;
      }
    }
    impStatus("⏳ جارٍ نشر الأخبار المهمة على موقعك …");
    await ghPutFile(token, "site/important.json", utf8ToBase64(impPublishedJson(drafts)),
      "Update important news");
    saveImpDrafts(); renderImpList();
    importantItems = sortImportant(drafts.map(normalizeImportant));
    renderImportant();
    impStatus("✅ نُشرت أخبارك المهمة بنجاح! ستظهر على موقعك خلال دقائق بعد اكتمال النشر.");
  } catch (e) {
    const code = String(e.message || e);
    impStatus(code.includes("401") || code.includes("403")
      ? "❌ المفتاح غير صحيح أو لا يملك صلاحية الكتابة في مستودعك. تحقق من المفتاح، أو استخدم «تنزيل ملفات النشر»."
      : "❌ تعذّر النشر (" + code + "). تحقق من اتصالك، أو استخدم «تنزيل ملفات النشر» وارفعها يدوياً.");
  } finally {
    btn.disabled = false;
  }
}
function downloadFile(name, href) {
  const a = document.createElement("a");
  a.href = href; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}
function downloadImportantFiles() {
  const drafts = loadImpDrafts();
  drafts.forEach((d) => {
    if (d.imageData) {
      d.image = `assets/important/${d.id}.jpg`;
      downloadFile(d.id + ".jpg", d.imageData);
    }
  });
  const blob = new Blob([impPublishedJson(drafts)], { type: "application/json" });
  downloadFile("important.json", URL.createObjectURL(blob));
  saveImpDrafts();
  impStatus("⬇️ نُزّلت ملفات النشر: ارفع important.json إلى مجلد site، وكل صورة إلى مجلد site/assets/important في مستودعك.");
}
function initImportantEditor() {
  if (!$("#important-editor")) return;
  const tokenInput = $("#imp-token");
  tokenInput.value = localStorage.getItem(IMP_TOKEN_KEY) || "";
  tokenInput.addEventListener("change", () =>
    localStorage.setItem(IMP_TOKEN_KEY, tokenInput.value.trim()));
  renderImpList();

  $("#imp-image").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      impImageData = await resizeImageFile(file);
      const prev = $("#imp-preview");
      prev.src = impImageData; prev.hidden = false;
      impStatus("📷 أُضيفت الصورة. جارٍ قراءة النص داخلها للصوت…");
      impOcrText = "";
      try { impOcrText = await ocrImage(impImageData); } catch (e) { impOcrText = ""; }
      impStatus(impOcrText ? "✅ قُرئ النص داخل الصورة وسيقرأه زر الصوت. اضغط «أضف الخبر إلى القائمة»." : "📷 أُضيفت الصورة. اضغط «أضف الخبر إلى القائمة».");
    } catch (err) {
      impStatus("❌ تعذّرت قراءة هذه الصورة. جرّب صورة أخرى.");
    }
  });
  $("#imp-add").addEventListener("click", () => {
    const item = {
      id: impEditingId || ("imp-" + Date.now().toString(36)),
      titleFr: "⭐ خبر مهم",
      bodyFr: impOcrText || "",
      titleAr: "⭐ خبر مهم",
      bodyAr: impOcrText || "",
      source: "علي_جدو | Ali_jeedo",
      sourceUrl: "",
      publishedAt: new Date().toISOString(),
    };
    if (!impImageData && !existingImage()) { impStatus("⚠️ اختر الصورة أولاً."); return; }
    const drafts = loadImpDrafts();
    const existing = drafts.find((d) => d.id === item.id);
    if (existing) {
      Object.assign(existing, item);
      if (impImageData) existing.imageData = impImageData;
      impStatus("💾 حُفظ تعديل الخبر. اضغط «انشر» ليظهر التعديل على موقعك.");
    } else {
      if (impImageData) item.imageData = impImageData;
      drafts.unshift(item);
      impStatus("➕ أُضيف الخبر إلى قائمتك. رتّبه إن أردت، ثم اضغط «انشر الأخبار المهمة الآن».");
    }
    drafts.forEach((d, k) => { d.order = k; });
    saveImpDrafts(); renderImpList(); clearImpForm();
  });
  $("#imp-clear").addEventListener("click", clearImpForm);
  $("#imp-publish").addEventListener("click", publishImportant);
  $("#imp-download").addEventListener("click", downloadImportantFiles);
}

document.addEventListener("DOMContentLoaded", () => {
  const b = document.getElementById("owner-add-btn");
  if (b) b.addEventListener("click", () => {
    showView("settings");
    setTimeout(() => document.getElementById("important-editor")?.scrollIntoView({behavior:"smooth"}), 80);
  });
});

fetch("https://alijeedo.goatcounter.com/counter/TOTAL.json")
  .then((r) => r.json())
  .then((d) => {
    const total = parseInt(d.count || "0", 10), unique = parseInt(d.count_unique || d.count || "0", 10);
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set("stats-unique", unique);
    try {
      const prev = parseInt(localStorage.getItem("ali-jeedo-stats-unique") || "", 10);
      set("stats-new", isNaN(prev) ? "—" : Math.max(0, unique - prev));
      localStorage.setItem("ali-jeedo-stats-unique", String(unique));
    } catch (e) {} set("stats-total", total); set("stats-repeat", Math.max(0, total - unique));
  })
  .catch(() => {});

function revealOwnerTools() {
  const sb = document.getElementById("stats-box");
  if (sb) sb.hidden = false;
  const ob = document.getElementById("owner-add-btn");
  if (ob) ob.hidden = false;
  const ie = document.getElementById("important-editor");
  if (ie) ie.hidden = false;
}
try {
  if (localStorage.getItem("ali-jeedo-gh-token")) revealOwnerTools();
} catch (e) {}
// Owner unlock (2026-12-31): the publishing key lives in the storage of
// the copy where it was pasted (Safari vs home-screen app are separate
// on iPhone), so the owner tools can vanish in the other copy with no
// way back. Tapping the AJ logo 5 times quickly reveals the editor so
// the key can be pasted once there; publishing still needs the key.
(function () {
  let taps = 0, timer = null;
  document.addEventListener("click", (e) => {
    if (!e.target.closest || !e.target.closest(".owner-avatar")) return;
    taps += 1;
    clearTimeout(timer);
    timer = setTimeout(() => { taps = 0; }, 2500);
    if (taps >= 5) {
      taps = 0;
      revealOwnerTools();
      showView("settings");
      setTimeout(() => document.getElementById("important-editor")?.scrollIntoView({ behavior: "smooth" }), 80);
    }
  });
})();

// ================= 🔔 إشعارات الأخبار (OneSignal) =================
// القارئ يختار اهتماماته وتُحفظ على هاتفه، وتُرسل إلى OneSignal كوسوم (Tags)
// ليُرسل لكل قارئ ما اختاره فقط: interest_important / interest_security /
// interest_sport / interest_press / interest_all = "1".
const NOTIF_PREFS_KEY = "ali-jeedo-notif-prefs";
const NOTIF_INTERESTS = ["important", "security", "sport", "press", "all"];
let oneSignalReady = null; // Promise<OneSignal> once the SDK is loaded+initialised

function notifPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(NOTIF_PREFS_KEY) || "{}");
    return { enabled: !!p.enabled, interests: Array.isArray(p.interests) ? p.interests.filter((i) => NOTIF_INTERESTS.includes(i)) : [] };
  } catch (e) { return { enabled: false, interests: [] }; }
}
function saveNotifPrefs(p) {
  try { localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(p)); } catch (e) {}
}
function isIPhone() {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
function isInstalledApp() {
  return window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
}
function notifStatus(msg) {
  const el = $("#notif-status");
  if (el) el.textContent = msg;
}

// Loads the OneSignal SDK only when an App ID is configured; never breaks the page.
function loadOneSignal() {
  if (!ONESIGNAL_APP_ID) return Promise.resolve(null);
  if (oneSignalReady) return oneSignalReady;
  oneSignalReady = new Promise((resolve) => {
    const timer = setTimeout(() => { oneSignalReady = null; resolve(null); }, 20000);
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async (OneSignal) => {
      try {
        // The site lives under a sub-path (…github.io/ali-jeedo9/), and its PWA
        // worker (sw.js) owns that scope, so OneSignal's worker sits in its own
        // push/onesignal/ folder with its own scope to avoid any conflict.
        const basePath = location.pathname.replace(/[^/]*$/, "");
        await OneSignal.init({
          appId: ONESIGNAL_APP_ID,
          serviceWorkerPath: basePath.replace(/^\//, "") + "push/onesignal/OneSignalSDKWorker.js",
          serviceWorkerParam: { scope: basePath + "push/onesignal/" },
          autoResubscribe: true,
          promptOptions: { slidedown: { prompts: [{ type: "push", autoPrompt: false, text: (() => { const l = (navigator.language || "ar").slice(0, 2); if (l === "fr") return { actionMessage: "Activez les notifications pour recevoir les infos du Mali en premier 🇲🇱", acceptButton: "Activer", cancelButton: "Plus tard" }; if (l === "en") return { actionMessage: "Enable notifications to get Mali news first 🇲🇱", acceptButton: "Enable", cancelButton: "Later" }; return { actionMessage: "فعّل الإشعارات لتصلك أخبار مالي أولاً بأول 🇲🇱", acceptButton: "تفعيل", cancelButton: "لاحقاً" }; })() }] } },
          welcomeNotification: {
            title: "علي_جدو | Ali_jeedo – أخبار مالي",
            message: "تم تفعيل الإشعارات. ستصلك أخبار مالي حسب اهتماماتك 🇲🇱",
          },
        });
        clearTimeout(timer);
        resolve(OneSignal);
      } catch (e) {
        clearTimeout(timer);
        // Already initialised is success, not failure (owner phone
        // 2026-12-31: "SDK already initialized" blocked enabling).
        if (/already initialized/i.test(String(e && e.message || e))) { resolve(OneSignal); return; }
        oneSignalReady = null; window.__notifError = String(e && e.message || e); resolve(null);
      }
    });
    const s = document.createElement("script");
    s.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js";
    s.defer = true;
    s.onerror = () => { clearTimeout(timer); oneSignalReady = null; resolve(null); };
    document.head.appendChild(s);
  });
  return oneSignalReady;
}

async function syncNotifTags() {
  const OneSignal = await loadOneSignal();
  if (!OneSignal) return false;
  const prefs = notifPrefs();
  const add = { last_visit: String(Math.floor(Date.now() / 1000)) }, remove = [];
  NOTIF_INTERESTS.forEach((i) => {
    if (prefs.interests.includes(i)) add["interest_" + i] = "1";
    else remove.push("interest_" + i);
  });
  try {
    if (Object.keys(add).length) OneSignal.User.addTags(add);
    if (remove.length) OneSignal.User.removeTags(remove);
  } catch (e) {}
  return true;
}

function initNotifications() {
  const box = $("#notif-box");
  if (!box) return;
  const checks = $$("[data-notif-interest]");
  const enableBtn = $("#notif-enable");
  const disableBtn = $("#notif-disable");
  const iphoneNote = $("#notif-iphone");

  const prefs = notifPrefs();
  checks.forEach((c) => { c.checked = prefs.interests.includes(c.dataset.notifInterest); });
  if (iphoneNote && isIPhone() && !isInstalledApp()) iphoneNote.hidden = false;
  if (disableBtn) disableBtn.hidden = !prefs.enabled;
  if (prefs.enabled) notifStatus("✅ الإشعارات مفعّلة على هذا الجهاز. يمكنك تغيير اهتماماتك في أي وقت.");

  const readChecks = () => checks.filter((c) => c.checked).map((c) => c.dataset.notifInterest);
  checks.forEach((c) => c.addEventListener("change", () => {
    // «كل الأخبار» وحدها تكفي؛ اختيار اهتمام معيّن يلغي «الكل» والعكس.
    if (c.checked && c.dataset.notifInterest === "all") {
      checks.forEach((o) => { if (o !== c) o.checked = false; });
    } else if (c.checked) {
      checks.forEach((o) => { if (o.dataset.notifInterest === "all") o.checked = false; });
    }
    const p = notifPrefs();
    p.interests = readChecks();
    saveNotifPrefs(p);
    // Changing interests while notifications are on applies at once
    // to the new choice (owner 2026-12-31), no need to enable again.
    if (p.enabled) {
      notifStatus("جارٍ حفظ اختيارك الجديد…");
      (async () => {
        const OneSignal = await loadOneSignal();
        if (OneSignal) { try { await OneSignal.User.PushSubscription.optIn(); } catch (e) {} }
        const ok = await syncNotifTags();
        notifStatus(ok
          ? "✅ تم حفظ اختيارك. ستصلك الإشعارات حسب اهتماماتك الجديدة 🇲🇱"
          : "حُفظ اختيارك على هاتفك، وسيثبت عند خدمة الإشعارات عند فتح المنصة مرة أخرى.");
      })();
    }
  }));

  enableBtn.addEventListener("click", async () => {
    const interests = readChecks();
    if (!interests.length) {
      notifStatus("اختر اهتماماً واحداً على الأقل أولاً، ثم اضغط «فعّل الإشعارات».");
      return;
    }
    const p = notifPrefs();
    p.interests = interests;
    saveNotifPrefs(p);

    // آيفون: الإشعارات لا تعمل من تبويب سفاري؛ لا بد من إضافة الموقع للشاشة الرئيسية أولاً.
    if (isIPhone() && !isInstalledApp()) {
      if (iphoneNote) {
        iphoneNote.hidden = false;
        iphoneNote.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      notifStatus("📱 حفظنا اختياراتك. على آيفون: أضف الموقع إلى الشاشة الرئيسية أولاً (مشاركة ⬆️ ← «إضافة إلى الشاشة الرئيسية»)، ثم افتحه من أيقونته وفعّل الإشعارات.");
      return;
    }
    if (!ONESIGNAL_APP_ID) {
      notifStatus("✅ حفظنا اختياراتك على هاتفك. خدمة الإشعارات تُجهَّز الآن وستعمل قريباً بإذن الله، وستصلك الأخبار حسب اهتماماتك.");
      return;
    }
    enableBtn.disabled = true;
    notifStatus("جارٍ تفعيل الإشعارات… اضغط «السماح» إذا ظهر لك طلب الإذن.");
    try {
      // iPhone: the permission prompt must follow the tap directly,
      // with no waiting in between, or it never appears.
      const withTimeout = (pr, ms) => Promise.race([
        Promise.resolve(pr).catch(() => null),
        new Promise((res) => setTimeout(() => res(null), ms)),
      ]);
      let native = ("Notification" in window) ? Notification.permission : "none";
      if (native === "default") {
        native = await withTimeout(Notification.requestPermission(), 20000);
      }
      if (native === "denied") {
        notifStatus("الإشعارات مرفوضة في إعدادات هاتفك لهذه المنصة. فعّلها من إعدادات آيفون ← الإشعارات ← Ali Jeedo، ثم ارجع واضغط «فعّل الإشعارات».");
        return;
      }
      let OneSignal = await loadOneSignal();
      if (!OneSignal) OneSignal = await loadOneSignal();
      if (!OneSignal) throw new Error("sdk");
      const granted = native === "granted" ||
        await withTimeout(OneSignal.Notifications.requestPermission(), 20000);
      if (!granted) {
        notifStatus("لم تُفعَّل الإشعارات. إذا رفضت الإذن، فعّله من إعدادات المتصفح لهذا الموقع ثم حاول مرة أخرى.");
        return;
      }
      // Confirm the subscription really registered before claiming
      // success (owner 2026-12-31: success showed, no push arrived).
      notifStatus("جارٍ تسجيل هاتفك في خدمة الإشعارات… لحظات.");
      let subError = "";
      try { await withTimeout(OneSignal.User.PushSubscription.optIn(), 20000); }
      catch (e) { subError = String(e && e.message || e); }
      await syncNotifTags();
      const sub = OneSignal.User && OneSignal.User.PushSubscription;
      const subId = sub && sub.id;
      const optedIn = !!(sub && sub.optedIn);
      if (!subId || !optedIn) {
        notifStatus("⚠️ الإذن موجود لكن تسجيل الهاتف لم يكتمل بعد. اترك المنصة مفتوحة دقيقة ثم اضغط «فعّل الإشعارات» مرة أخرى." +
          (subError ? " (" + subError.slice(0, 120) + ")" : ""));
        return;
      }
      p.enabled = true;
      saveNotifPrefs(p);
      if (disableBtn) disableBtn.hidden = false;
      notifStatus("✅ تم تفعيل الإشعارات وسُجّل هاتفك. ستصلك أخبار مالي حسب اهتماماتك 🇲🇱");
    } catch (e) {
      notifStatus("تعذّر تفعيل الإشعارات الآن. أغلق المنصة وافتحها من أيقونتها على الشاشة الرئيسية، وتأكد من اتصالك بالإنترنت، ثم اضغط «فعّل الإشعارات» مرة أخرى." +
        (window.__notifError ? " (" + window.__notifError.slice(0, 160) + ")" : ""));
    } finally {
      enableBtn.disabled = false;
    }
  });

  if (disableBtn) disableBtn.addEventListener("click", async () => {
    const p = notifPrefs();
    p.enabled = false;
    saveNotifPrefs(p);
    disableBtn.hidden = true;
    notifStatus("تم إيقاف الإشعارات على هذا الجهاز. يمكنك تفعيلها متى شئت.");
    const OneSignal = await loadOneSignal();
    if (OneSignal) { try { await OneSignal.User.PushSubscription.optOut(); } catch (e) {} }
  });

  // Preload the SDK now so the enable tap works immediately (iPhone
  // requires the permission prompt to follow the tap directly).
  if (ONESIGNAL_APP_ID) loadOneSignal();
  // Returning reader who already enabled: keep OneSignal tags in sync quietly.
  if (ONESIGNAL_APP_ID && prefs.enabled) {
    syncNotifTags();
    setInterval(syncNotifTags, 60 * 60 * 1000);
  }
}

// ================= 📲 إضافة المنصة إلى الشاشة الرئيسية =================
// بطاقة لطيفة غير مضايقة: تظهر بعد ثوانٍ، مرة واحدة في الجلسة، ولا تظهر
// إذا كان الموقع مثبّتاً أصلاً، وإذا أغلقها القارئ لا تعود إلا بعد 7 أيام.
(function initInstallCard() {
  const DISMISSED_KEY = "ali-jeedo-install-dismissed-at";
  const INSTALLED_KEY = "ali-jeedo-install-installed";
  const SESSION_KEY = "ali-jeedo-install-shown-session";
  const QUIET_MS = 7 * 24 * 60 * 60 * 1000; // 7 أيام بعد الإغلاق
  let installPromptEvent = null;
  let installWanted = false;

  // أندرويد/كروم: نحتفظ بطلب التثبيت الحقيقي لاستخدامه عند ضغط «أضفها الآن».
  // إذا ضغط القارئ قبل جاهزية الطلب، يفتح التثبيت فور وصوله بضغطة واحدة.
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installPromptEvent = e;
    if (installWanted) {
      installWanted = false;
      const btn = $("#install-now");
      if (btn) btn.click();
    }
  });
  window.addEventListener("appinstalled", () => {
    try { localStorage.setItem(INSTALLED_KEY, "1"); } catch (e) {}
    const card = $("#install-card");
    if (card) card.hidden = true;
  });

  function shouldShow() {
    if (isInstalledApp()) return false; // مثبّت أصلاً (standalone)
    try {
      if (localStorage.getItem(INSTALLED_KEY) === "1") return false;
      if (sessionStorage.getItem(SESSION_KEY) === "1") return false; // مرة في الجلسة
      const dismissedAt = parseInt(localStorage.getItem(DISMISSED_KEY) || "0", 10);
      if (dismissedAt && Date.now() - dismissedAt < QUIET_MS) return false;
    } catch (e) {}
    return true;
  }
  function dismiss(card) {
    card.hidden = true;
    try { localStorage.setItem(DISMISSED_KEY, String(Date.now())); } catch (e) {}
  }

  document.addEventListener("DOMContentLoaded", () => {
    const card = $("#install-card");
    if (!card) return;
    const nowBtn = $("#install-now");
    const closeBtn = $("#install-close");
    const steps = $("#install-steps");

    // تتعرف المنصة على هاتف القارئ مباشرة وتعطي كل واحد حقه الخاص:
    // آيفون شرح طريقته، أندرويد زر التثبيت المباشر، وداخل تطبيق آخر نسخ الرابط.
    if (/FBAN|FBAV|Instagram|Snapchat|WhatsApp|Line\//i.test(navigator.userAgent)) {
      nowBtn.textContent = "انسخ الرابط واذهب للمتصفح";
    } else if (isIPhone()) {
      nowBtn.textContent = "طريقة التثبيت على آيفون";
    } else {
      nowBtn.textContent = "ثبّت الآن بضغطة واحدة";
    }
    closeBtn.addEventListener("click", () => dismiss(card));
    nowBtn.addEventListener("click", async () => {
      // أندرويد/كروم: نافذة التثبيت الحقيقية من المتصفح.
      if (installPromptEvent) {
        const promptEvent = installPromptEvent;
        installPromptEvent = null;
        promptEvent.prompt();
        let accepted = false;
        try { accepted = (await promptEvent.userChoice).outcome === "accepted"; } catch (e) {}
        if (accepted) {
          try { localStorage.setItem(INSTALLED_KEY, "1"); } catch (e) {}
          card.hidden = true;
        } else {
          dismiss(card); // رفض الآن: لا نزعجه لأيام
        }
        return;
      }
      // داخل تطبيقات مثل واتساب وسناب شات لا يعمل التثبيت أصلاً:
      // نوجه القارئ لفتح المنصة في متصفح الهاتف أولاً.
      if (/FBAN|FBAV|Instagram|Snapchat|WhatsApp|Line\//i.test(navigator.userAgent)) {
        steps.innerHTML = "أنت داخل تطبيق آخر، والتثبيت لا يعمل منه.<br><b>١</b> اضغط زر <b>«انسخ الرابط»</b> أسفل<br><b>٢</b> افتح متصفح هاتفك والصق الرابط فيه<br><b>٣</b> اضغط «أضفها الآن» وستثبت مباشرة 📲" +
          "<br><button type='button' id='install-copy' style='margin-top:8px;background:#ffe600;color:#111;border:none;border-radius:999px;padding:8px 16px;font:inherit;font-weight:900;cursor:pointer'>📋 انسخ الرابط</button>";
        steps.hidden = false;
        const copyBtn = $("#install-copy");
        if (copyBtn) copyBtn.addEventListener("click", async () => {
          try { await navigator.clipboard.writeText("https://alijeedo9.github.io/ali-jeedo9/"); copyBtn.textContent = "✅ تم النسخ، اذهب للمتصفح والصقه"; }
          catch (e) { copyBtn.textContent = "انسخ هذا الرابط: alijeedo9.github.io"; }
        });
        return;
      }
      // آيفون: لا توجد نافذة تثبيت تلقائية، نشرح الطريقة باختصار.
      if (isIPhone()) {
        steps.innerHTML = "<div style='display:flex;gap:8px;text-align:center;font-size:.95rem'>" +
          "<div style='flex:1;background:rgba(255,255,255,.14);border-radius:12px;padding:10px 4px'><div style='font-size:1.7rem'>⬆️</div><b>١</b> اضغط المشاركة ⬆️ أو النقاط ⋯ ثم مشاركة</div>" +
          "<div style='flex:1;background:rgba(255,255,255,.14);border-radius:12px;padding:10px 4px'><div style='font-size:1.7rem'>➕</div><b>٢</b> انزل واختر إضافة إلى الشاشة الرئيسية</div>" +
          "<div style='flex:1;background:rgba(255,255,255,.14);border-radius:12px;padding:10px 4px'><div style='font-size:1.7rem'>📲</div><b>٣</b> اضغط إضافة</div></div>" +
          "<div style='text-align:center;font-size:1.6rem;animation:installUp .6s infinite alternate'>⬇️</div>";
        steps.hidden = false;
        return;
      }
      // أندرويد ولم يجهز طلب التثبيت بعد: ننتظره ونفتحه تلقائياً عند وصوله،
      // فإن تأخر نشرح قائمة المتصفح.
      installWanted = true;
      nowBtn.textContent = "جارٍ تجهيز التثبيت…";
      steps.innerHTML = "انتظر ثواني وستظهر نافذة التثبيت، ثم اضغط <b>«تثبيت»</b> وستصل الأيقونة إلى شاشتك 📲";
      steps.hidden = false;
      setTimeout(() => {
        if (!installWanted) return;
        installWanted = false;
        nowBtn.textContent = "ثبّت الآن بضغطة واحدة";
        steps.innerHTML = "افتح قائمة المتصفح <b>⋮</b> أعلى الشاشة ثم اختر <b>«تثبيت التطبيق»</b> أو <b>«إضافة إلى الشاشة الرئيسية»</b>، وستظهر أيقونة المنصة على شاشتك كتطبيق 📲";
      }, 6000);
    });

    // تظهر بعد ثوانٍ من الدخول حتى يرى القارئ الأخبار أولاً.
    setTimeout(() => {
      if (!shouldShow()) return;
      try { sessionStorage.setItem(SESSION_KEY, "1"); } catch (e) {}
      card.hidden = false;
    }, 4000);
  });
})();

// Pull-to-refresh (owner request 2026-12-30): installed app has no browser
// pull gesture, so pulling down at the top refetches news + important items
// in place — followers see newly added items without closing the app.
// Additive only: no existing feature or layout is touched.
(function () {
  const THRESHOLD = 72; // px of pull needed to trigger a refresh
  let startY = null, pulling = false, refreshing = false, indicator = null;

  function ensureIndicator() {
    if (indicator) return indicator;
    indicator = document.createElement("div");
    indicator.id = "pull-refresh";
    indicator.setAttribute("aria-hidden", "true");
    indicator.innerHTML = '<span class="pull-refresh-icon">↻</span><span class="pull-refresh-text">اسحب للتحديث</span>';
    document.body.appendChild(indicator);
    return indicator;
  }
  function setPull(px, ready) {
    const el = ensureIndicator();
    const shown = Math.min(px, THRESHOLD + 28);
    el.style.transform = "translate(-50%," + (shown - 56) + "px)";
    el.style.opacity = px > 8 ? "1" : "0";
    el.querySelector(".pull-refresh-icon").style.transform =
      "rotate(" + Math.min(px * 3, 300) + "deg)";
    el.querySelector(".pull-refresh-text").textContent =
      ready ? "اترك للتحديث" : "اسحب للتحديث";
  }
  function hide() {
    if (!indicator) return;
    indicator.style.transform = "translate(-50%,-56px)";
    indicator.style.opacity = "0";
    indicator.classList.remove("spinning");
  }
  async function refresh() {
    refreshing = true;
    const el = ensureIndicator();
    el.classList.add("spinning");
    el.querySelector(".pull-refresh-text").textContent = "جارٍ التحديث…";
    el.style.transform = "translate(-50%,14px)";
    el.style.opacity = "1";
    // Pull refresh always returns to the home page top with newest news.
    showView("home"); window.scrollTo(0, 0);
    try { await Promise.all([loadNews(), loadImportant()]); } catch (e) {}
    el.querySelector(".pull-refresh-text").textContent = "تم التحديث ✓";
    setTimeout(() => { hide(); refreshing = false; }, 650);
  }

  document.addEventListener("touchstart", (e) => {
    if (refreshing || window.scrollY > 0 || e.touches.length !== 1) {
      startY = null; return;
    }
    startY = e.touches[0].clientY; pulling = false;
  }, { passive: true });

  document.addEventListener("touchmove", (e) => {
    if (startY === null || refreshing) return;
    const dy = e.touches[0].clientY - startY;
    if (dy <= 0 || window.scrollY > 0) { if (pulling) { hide(); pulling = false; } return; }
    pulling = true;
    setPull(dy * 0.55, dy * 0.55 >= THRESHOLD);
  }, { passive: true });

  function end() {
    if (startY === null) return;
    const wasPulling = pulling;
    const dy = lastDy;
    startY = null; pulling = false; lastDy = 0;
    if (wasPulling && dy * 0.55 >= THRESHOLD && !refreshing) refresh();
    else hide();
  }
  let lastDy = 0;
  document.addEventListener("touchmove", (e) => {
    if (startY !== null) lastDy = e.touches[0].clientY - startY;
  }, { passive: true });
  document.addEventListener("touchend", end, { passive: true });
  document.addEventListener("touchcancel", end, { passive: true });
})();

// ===== Seven reader features (owner-approved 2026-12-30) =====
// 1 most-read today · 2 save for later · 3 share as framed image ·
// 4 breaking badge · 5 auto night mode · 6 gold/currency/prayer card ·
// 7 "updated X minutes ago" counter. Additive only.
(function () {
  const $q = (s) => document.querySelector(s);
  const escH = (t) => String(t || "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const allStories = () => [...items, ...pressItems, ...aesItems];
  const findStory = (id) => allStories().find((x) => (x.id || x.url) === id);

  // ---- 7) updated-ago counter (refreshes every minute) ----
  let generatedAt = null;
  function agoText(iso) {
    const mins = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
    if (mins < 1) return "الآن";
    if (mins < 60) return "قبل " + mins + (mins === 1 ? " دقيقة" : " دقيقة");
    const h = Math.round(mins / 60);
    return "قبل " + h + (h === 1 ? " ساعة" : " ساعات");
  }
  function paintUpdated() {
    const el = $q("#updated");
    if (!el || !generatedAt) return;
    el.textContent = "🕐 آخر تحديث للأخبار: " + agoText(generatedAt) +
      " · " + items.length + " خبراً · تتحدث كل ساعة";
  }
  setInterval(paintUpdated, 60000);

  // ---- 2) save for later (on the reader's phone) ----
  const savedIds = () => { try { return JSON.parse(localStorage.getItem("ali-jeedo-saved") || "[]"); } catch (e) { return []; } };
  function saveBtn(id) {
    const on = savedIds().includes(id);
    return `<button class="card-listen" data-save="${escH(id)}" type="button">${on ? "🔖 محفوظ" : "🔖 احفظ"}</button>`;
  }
  function paintSaved() {
    const box = $q("#saved-box");
    if (!box) return;
    const saved = savedIds().map(findStory).filter(Boolean);
    if (!saved.length) { box.hidden = true; box.innerHTML = ""; return; }
    const html = "<h3>🔖 محفوظاتي</h3>" + saved.map((it) =>
      `<button type="button" class="mini-row" data-open="${escH(it.id || it.url)}"><span>${escH(displayTitle(it, null))}</span><small>${escH(it.source || "")}</small></button>`).join("");
    if (box.dataset.html === html) return;
    box.dataset.html = html; box.hidden = false; box.style.cssText = "display:block;background:#fff8e1;border:2px solid #d4af37;border-radius:16px;padding:10px 14px;margin:12px 0"; box.innerHTML = html;
    bindOpen(box);
  }
  function bindOpen(box) {
    box.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => {
      const it = findStory(b.dataset.open);
      if (it) openReader(it, false, "home");
    }));
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-save]");
    if (!b) return;
    e.stopPropagation();
    let l = savedIds();
    l = l.includes(b.dataset.save) ? l.filter((x) => x !== b.dataset.save) : [...l, b.dataset.save];
    localStorage.setItem("ali-jeedo-saved", JSON.stringify(l));
    b.textContent = l.includes(b.dataset.save) ? "🔖 محفوظ" : "🔖 احفظ";
    paintSaved();
  });

  // ---- 1) most read today (counts opens on this phone, honest label) ----
  function bumpRead(id) {
    try {
      const key = "ali-jeedo-reads-" + new Date().toISOString().slice(0, 10);
      const m = JSON.parse(localStorage.getItem(key) || "{}");
      m[id] = (m[id] || 0) + 1;
      localStorage.setItem(key, JSON.stringify(m));
    } catch (e) {}
  }
  function paintMostRead() {
    const box = $q("#mostread-box");
    if (!box) return;
    let m = {};
    try { m = JSON.parse(localStorage.getItem("ali-jeedo-reads-" + new Date().toISOString().slice(0, 10)) || "{}"); } catch (e) {}
    const ranked = Object.entries(m).sort((a, b) => b[1] - a[1])
      .map(([id]) => findStory(id)).filter(Boolean).slice(0, 5);
    const list = ranked.length ? ranked
      : items.filter((i) => i.sourceKind === "official").slice(0, 5);
    if (!list.length) { box.hidden = true; return; }
    const html = "<h3>🔥 الأكثر قراءة اليوم</h3>" + list.map((it, i) =>
      `<button type="button" class="mini-row" data-open="${escH(it.id || it.url)}"><b class="rank">${i + 1}</b><span>${escH(displayTitle(it, null))}</span></button>`).join("");
    if (box.dataset.html === html) return;
    box.dataset.html = html; box.hidden = false; box.style.cssText = "display:block;background:#fff8e1;border:2px solid #d4af37;border-radius:16px;padding:10px 14px;margin:12px 0"; box.innerHTML = html;
    bindOpen(box);
  }

  // ---- 4) breaking: newest official story < 2h, pulsing red badge ----
  function paintBreaking() {
    const box = $q("#breaking-box");
    if (!box) return;
    const fresh = items.find((i) => i.sourceKind === "official" && i.publishedAt &&
      (Date.now() - new Date(i.publishedAt)) < 2 * 3600 * 1000);
    if (!fresh) { box.hidden = true; box.innerHTML = ""; return; }
    const html = `<button type="button" data-open="${escH(fresh.id || fresh.url)}"
      style="display:block;width:100%;text-align:start;background:#fff;border:2px solid #ce1126;border-radius:18px;padding:0;overflow:hidden;cursor:pointer;font:inherit">
      ${fresh.image ? `<span style="display:block;position:relative"><img src="${escH(fresh.image)}" alt="" style="width:100%;height:210px;object-fit:cover;display:block"><span class="breaking-badge" style="position:absolute;top:10px;inset-inline-start:10px">🔴 عاجل</span></span>` : `<span class="breaking-badge">🔴 عاجل</span>`}
      <span style="display:block;padding:12px 14px;font-size:20px;font-weight:900;line-height:1.5;color:#0a2819">${escH(displayTitle(fresh, null))}</span>
      <span style="display:block;padding:0 14px 12px;color:#0b6e3f;font-weight:700">${escH(fresh.source || "")}</span>
    </button>`;
    if (box.dataset.html === html) return;
    box.dataset.html = html; box.hidden = false; box.style.cssText = "display:block;background:#fff8e1;border:2px solid #d4af37;border-radius:16px;padding:10px 14px;margin:12px 0"; box.innerHTML = html;
    bindOpen(box);
  }

  // ---- 6) daily card: Bamako prayer times + gold + franc rate ----
  async function paintDaily() {
    const box = $q("#daily-box");
    if (!box || box.dataset.done) return;
    box.dataset.done = "1";
    let prayer = "", chips = [];
    try {
      const r = await fetch("https://api.aladhan.com/v1/timingsByCity?city=Bamako&country=Mali&method=3");
      const t = (await r.json()).data.timings;
      prayer = `🕌 باماكو: الفجر ${t.Fajr} · الظهر ${t.Dhuhr} · العصر ${t.Asr} · المغرب ${t.Maghrib} · العشاء ${t.Isha}`;
    } catch (e) {}
    try {
      const g = await (await fetch("https://api.gold-api.com/price/XAU")).json();
      if (g.price) chips.push(`🥇 الذهب ${Math.round(g.price).toLocaleString("en")}$`);
    } catch (e) {}
    try {
      const fx = await (await fetch("https://open.er-api.com/v6/latest/USD")).json();
      if (fx.rates && fx.rates.XOF) {
        chips.push(`💵 الدولار ${Math.round(fx.rates.XOF)} فرنك`);
        if (fx.rates.SAR) chips.push(`🇸🇦 الريال ${Math.round(fx.rates.XOF / fx.rates.SAR)} فرنك`);
      }
    } catch (e) {}
    if (!prayer && !chips.length) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML =
      (prayer ? `<div class="daily-prayer">${escH(prayer)}</div>` : "") +
      (chips.length ? `<div class="daily-chips">${chips.map((c) =>
        `<span class="daily-chip">${escH(c)}</span>`).join("")}</div>` : "");
  }

  // ---- 3) share story as a framed image (owner's brand on every share) ----
  async function shareAsImage(it) {
    // Owner layout 2026-12-31: brand + headline on top, the story's own
    // photo large below it filling the green space, link at the bottom.
    const W = 1080, H = 1350;
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const c = cv.getContext("2d");
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high";
    c.fillStyle = "#042f1a"; c.fillRect(0, 0, W, H);
    ["#0b6e3c", "#fcd116", "#ce1126"].forEach((col, i) => {
      c.fillStyle = col; c.fillRect(i * W / 3, 0, W / 3, 16);
    });
    c.textAlign = "center"; c.fillStyle = "#fcd116";
    c.font = "bold 54px 'Segoe UI', Tahoma, sans-serif";
    c.fillText("علي_جدو | Ali_jeedo", W / 2, 105);
    c.fillStyle = "#ffffff"; c.font = "34px 'Segoe UI', Tahoma, sans-serif";
    c.fillText("أخبار مالي – كل أخبار مالي في مكان واحد", W / 2, 160);
    // Where the story comes from (owner 2026-12-31): a clear badge
    // under the brand — Mali, AES ally, Africa, press, important…
    const countryName = { mali: "🇲🇱 مالي", burkina: "🇧🇫 بوركينا فاسو – دول الساحل AES",
      niger: "🇳🇪 النيجر – دول الساحل AES", africa: "🌍 أفريقيا" };
    const origin = it.badgeLabel || countryName[it.country] ||
      KIND_LABEL[it.sourceKind] || "🇲🇱 مالي";
    const kind = KIND_LABEL[it.sourceKind] || "";
    const badgeText = kind && !origin.includes(kind) ? origin + " · " + kind : origin;
    c.font = "bold 30px 'Segoe UI', Tahoma, sans-serif";
    const bw = c.measureText(badgeText).width + 56;
    c.fillStyle = "#0b6e3c";
    c.beginPath(); c.roundRect((W - bw) / 2, 182, bw, 52, 26); c.fill();
    c.strokeStyle = "#c9a227"; c.lineWidth = 2; c.stroke();
    c.fillStyle = "#ffffff";
    c.fillText(badgeText, W / 2, 218);
    // Headline first, on top.
    c.font = "bold 52px 'Segoe UI', Tahoma, sans-serif";
    const words = String(displayTitle(it, null) || "").split(/\s+/);
    const lines = []; let line = "";
    for (const w of words) {
      if (c.measureText(line + " " + w).width > W - 140 && line) { lines.push(line); line = w; }
      else line = (line + " " + w).trim();
    }
    if (line) lines.push(line);
    let y = 300;
    lines.slice(0, 4).forEach((l) => { c.fillText(l, W / 2, y); y += 70; });
    // The story photo fills everything below the headline.
    const photoTop = y + 15, photoBottom = H - 115;
    let drew = false;
    const photoSrc = it.image;
    if (photoSrc) {
      // Try CORS first (keeps canvas exportable), then a plain load via
      // fetch->blob; many news sites block one or the other.
      const loadImg = (src, cors) => new Promise((res, rej) => {
        const im = new Image();
        if (cors) im.crossOrigin = "anonymous";
        im.onload = () => res(im); im.onerror = rej; im.src = src;
      });
      let img = null;
      try { img = await loadImg(photoSrc, true); } catch (e) {}
      if (!img && /^https?:\/\//.test(photoSrc)) {
        try {
          img = await loadImg("https://images.weserv.nl/?url=" +
            encodeURIComponent(photoSrc.replace(/^https?:\/\//, "")) + "&w=1200", true);
        } catch (e) {}
      }
      if (!img) {
        try {
          const blob = await (await fetch(photoSrc)).blob();
          img = await loadImg(URL.createObjectURL(blob), false);
        } catch (e) {}
      }
      if (img) {
        const iw = W - 80, ih = photoBottom - photoTop;
        const scale = Math.max(iw / img.width, ih / img.height);
        c.save(); c.beginPath(); c.rect(40, photoTop, iw, ih); c.clip();
        c.drawImage(img, 40 + (iw - img.width * scale) / 2,
          photoTop + (ih - img.height * scale) / 2,
          img.width * scale, img.height * scale);
        c.restore();
        c.strokeStyle = "#c9a227"; c.lineWidth = 4;
        c.strokeRect(40, photoTop, iw, ih);
        drew = true;
      }
    }
    if (!drew) {
      // No usable photo: centre the headline in the space instead of
      // leaving a big empty green area.
      c.fillStyle = "#fcd116"; c.font = "bold 40px 'Segoe UI', Tahoma, sans-serif";
      c.fillText("🇲🇱 كل أخبار مالي في مكان واحد", W / 2, (photoTop + photoBottom) / 2);
    }
    c.fillStyle = "#fcd116"; c.font = "32px 'Segoe UI', Tahoma, sans-serif";
    c.fillText("alijeedo9.github.io/ali-jeedo9", W / 2, H - 55);
    const blob = await new Promise((res) => cv.toBlob(res, "image/png"));
    const file = new File([blob], "ali-jeedo-news.png", { type: "image/png" });
    const text = displayTitle(it, null) + "\nعلي_جدو | Ali_jeedo – أخبار مالي\nhttps://alijeedo9.github.io/ali-jeedo9/";
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], text });
    } else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "ali-jeedo-news.png"; a.click();
    }
  }
  window.__shareFramedImage = shareAsImage;
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-share-img]");
    if (!b) return;
    e.stopPropagation();
    const it = findStory(b.dataset.shareImg);
    if (!it) return;
    const old = b.textContent; b.textContent = "⏳ جارٍ تجهيز الصورة…";
    try { await shareAsImage(it); } catch (err) {}
    b.textContent = old;
  });

  // Add save + framed-share buttons to every card, and count reads.
  let btnTimer = null;
  const observer = new MutationObserver(() => {
    clearTimeout(btnTimer);
    btnTimer = setTimeout(() => {
    document.querySelectorAll(".card[data-idx], .card[data-press-idx], .card[data-aes-idx]:not([data-extra-btns])")
      .forEach((card) => {
        if (card.dataset.extraBtns) return;
        const foot = card.querySelector(".card-foot");
        if (!foot) return;
        const list = card.dataset.idx !== undefined ? items
          : card.dataset.pressIdx !== undefined ? pressItems : aesItems;
        const idx = Number(card.dataset.idx ?? card.dataset.pressIdx ?? card.dataset.aesIdx);
        const it = list[idx];
        if (!it) return;
        card.dataset.extraBtns = "1";
        const id = it.id || it.url;
        foot.insertAdjacentHTML("beforeend", saveBtn(id));
      });
    }, 250);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("click", (e) => {
    const card = e.target.closest(".card[data-idx], .card[data-press-idx], .card[data-aes-idx]");
    if (!card || e.target.closest("button")) return;
    const list = card.dataset.idx !== undefined ? items
      : card.dataset.pressIdx !== undefined ? pressItems : aesItems;
    const it = list[Number(card.dataset.idx ?? card.dataset.pressIdx ?? card.dataset.aesIdx)];
    if (it) { bumpRead(it.id || it.url); setTimeout(paintMostRead, 400); }
  });

  // ---- 5) auto night mode (follows the phone) ----
  function applyAutoDark() {
    const auto = $q("#set-dark-auto");
    if (settings.darkAuto === undefined) settings.darkAuto = true;
    if (settings.darkAuto) {
      const h = new Date().getHours();
      const dark = h >= 19 || h < 6;
      document.body.classList.toggle("dark", dark);
      const manual = $q("#set-dark"); if (manual) manual.checked = dark;
    }
    if (auto) auto.checked = !!settings.darkAuto;
  }
  setInterval(applyAutoDark, 60000);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", applyAutoDark);
  document.addEventListener("change", (e) => {
    if (e.target.id === "set-dark-auto") {
      settings.darkAuto = e.target.checked;
      localStorage.setItem("ali-jeedo-settings", JSON.stringify(settings));
      if (!settings.darkAuto) applySettings(); else applyAutoDark();
    }
  });

  // Paint once news arrive; debounced and self-disconnecting so the
  // page never repaints in a loop (owner report 2026-12-30: very slow).
  const paintAll = () => { paintUpdated(); paintBreaking(); paintMostRead(); paintSaved(); paintDaily(); applyAutoDark(); };
  let paintTimer = null, paintedFor = "";
  const schedulePaint = () => {
    if (!items.length) return;
    const key = items.length + ":" + (items[0] && (items[0].id || items[0].url));
    if (key === paintedFor) return;
    clearTimeout(paintTimer);
    paintTimer = setTimeout(() => {
      paintedFor = key;
      if (!generatedAt) {
        fetch("news.json", { cache: "no-cache" }).then((r) => r.json())
          .then((d) => { generatedAt = d.generatedAt; paintAll(); }).catch(() => paintAll());
      } else paintAll();
    }, 600);
  };
  const newsObserver = new MutationObserver(schedulePaint);
  newsObserver.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => newsObserver.disconnect(), 30000);
  document.addEventListener("DOMContentLoaded", () => setTimeout(schedulePaint, 1200));
})();

// ===== Reader back: floating button + swipe (owner 2026-12-30/31) =====
// Reading to the end of a story should not force scrolling back up.
// Edge swipe back like native apps, matched to the reader's phone.
(function () {
  const backBtn = document.querySelector("#reader-back");
  const readerView = document.querySelector("#view-reader");
  if (!backBtn || !readerView) return;
  const fab = document.createElement("button");
  fab.type = "button";
  fab.id = "reader-fab";
  fab.textContent = "→ عودة إلى الأخبار";
  // Inline styles: the button must show even if a stylesheet is cached
  // old on the reader's phone (owner screenshot 2026-12-31: no button).
  fab.style.cssText = "position:fixed;left:14px;bottom:calc(16px + env(safe-area-inset-bottom));" +
    "z-index:9999;background:#042f1a;color:#fff;border:2px solid #c9a227;border-radius:999px;" +
    "padding:12px 20px;font:inherit;font-weight:800;font-size:1rem;" +
    "box-shadow:0 6px 20px rgba(0,0,0,.4);cursor:pointer;display:none";
  document.body.appendChild(fab);
  const goBack = () => backBtn.click();
  fab.addEventListener("click", goBack);
  const inReader = () => readerView.classList.contains("active");
  const syncFab = () => { fab.style.display = inReader() ? "block" : "none"; };
  new MutationObserver(syncFab).observe(readerView, { attributes: true, attributeFilter: ["class"] });
  setInterval(syncFab, 800);
  syncFab();
  // Swipe back exactly like native apps, matched to the reader's phone:
  // Arabic (RTL) phones swipe in from the RIGHT edge moving left;
  // other (LTR) phones swipe in from the LEFT edge moving right.
  const rtlPhone = /^(ar|fa|ur|he|ps|sd|ug|yi)/i.test(navigator.language || "") ||
    document.documentElement.dir === "rtl";
  let startX = null, startY = null, startT = 0;
  document.addEventListener("touchstart", (e) => {
    if (!inReader() || e.touches.length !== 1) { startX = null; return; }
    const t = e.touches[0];
    const atEdge = rtlPhone ? t.clientX > window.innerWidth - 45 : t.clientX < 45;
    if (!atEdge) { startX = null; return; }
    startX = t.clientX;
    startY = t.clientY;
    startT = Date.now();
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (startX === null || !inReader() || !e.changedTouches.length) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - startX;
    const dy = Math.abs(t.clientY - startY);
    const dt = Date.now() - startT;
    const inward = rtlPhone ? dx < -55 : dx > 55;
    if (inward && dy < 90 && dt < 1000) goBack();
    startX = null;
  }, { passive: true });
})();

// Archive by day + share the platform itself (owner approved 2026-12-31).
(function () {
  document.querySelectorAll("#archive-cats button").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll("#archive-cats button").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      activeDay = b.dataset.day;
      renderNews();
    });
  });
  const sp = document.getElementById("share-platform");
  if (sp) sp.addEventListener("click", async () => {
    const text = "🇲🇱 علي_جدو | Ali_jeedo — كل أخبار مالي في مكان واحد\nhttps://alijeedo9.github.io/";
    try { await navigator.share({ title: "Ali Jeedo – أخبار مالي", text }); }
    catch (e) {
      try { await navigator.clipboard.writeText(text); sp.textContent = "✅ نُسخ رابط المنصة"; }
      catch (err) {}
    }
  });
})();

// ⬆️ أحدث الأخبار + 🔴 تنبيه خبر جديد أثناء القراءة
(function () {
  const toTop = document.getElementById("to-top");
  const newNews = document.getElementById("new-news");
  if (!toTop || !newNews) return;
  window.addEventListener("scroll", () => { toTop.hidden = window.scrollY < 900; }, { passive: true });
  toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  let knownTop = null;
  async function checkNew() {
    try {
      const r = await fetch("news.json", { cache: "no-cache" });
      if (!r.ok) return;
      const d = await r.json();
      const top = (d.items && d.items[0] && (d.items[0].url || d.items[0].title)) || null;
      if (knownTop && top && top !== knownTop) newNews.hidden = false;
      if (top) knownTop = top;
    } catch (e) {}
  }
  newNews.addEventListener("click", () => { newNews.hidden = true; loadNews(); window.scrollTo({ top: 0, behavior: "smooth" }); });
  setTimeout(checkNew, 8000);
  setInterval(checkNew, 5 * 60 * 1000);
})();

// 🏙️ المدن فوق: الضغط يفتح معلومات المدينة ومعالمها وشعبها
(function () {
  const CITIES = {
    "djenné": ["🕌 جينيه", "<img src=\"assets/cities/djenne.jpg\" alt=\"\" loading=\"lazy\" style=\"width:100%;border-radius:14px;margin-bottom:10px\"><p><b>الموقع:</b> وسط مالي على دلتا نهر النيجر الداخلية.</p><p><b>المعالم:</b> جامع جينيه الكبير، أكبر بناء طيني في العالم، وسوقها الأسبوعي الشهير.</p><p><b>الشعب والتاريخ:</b> مدينة علم وتجارة قديمة، ازدهرت في عهد إمبراطوريتي مالي وسونغاي، وأهلها من السونغاي والبامبارا والفولاني وغيرهم.</p><p><b>العرقيات الموجودة:</b> السونغاي والبامبارا والفولاني والبوزو.</p><img src=\"assets/cities/boubou.jpg\" alt=\"\" loading=\"lazy\" style=\"width:100%;border-radius:14px;margin:6px 0\"><p><b>لباسهم:</b> الجلابية الواسعة الملونة للرجال والفساتين الزاهية وأغطية الرأس للنساء.</p><p><b>معروفون بـ:</b> العلم والتجارة وسوق الاثنين الشهير وبناء الطين.</p>"],
    "timbuktu": ["📚 تمبكتو", "<img src=\"assets/cities/timbuktu.jpg\" alt=\"\" loading=\"lazy\" style=\"width:100%;border-radius:14px;margin-bottom:10px\"><p><b>الموقع:</b> شمال مالي على حافة الصحراء قرب نهر النيجر.</p><p><b>المعالم:</b> جامعاتها ومخطوطاتها القديمة ومساجدها الطينية، وجامع سانكوري الشهير.</p><p><b>الشعب والتاريخ:</b> مدينة العلم والذهب، كانت مركزاً عالمياً للعلم الشرعي والتجارة، وأهلها من السونغاي والطوارق والعرب وغيرهم.</p><p><b>العرقيات الموجودة:</b> السونغاي والطوارق والعرب والفولاني.</p><img src=\"assets/cities/tuareg.jpg\" alt=\"\" loading=\"lazy\" style=\"width:100%;border-radius:14px;margin:6px 0\"><p><b>لباسهم:</b> العباءة الزرقاء واللثام عند الطوارق، والجلابيات الواسعة عند السونغاي.</p><p><b>معروفون بـ:</b> المخطوطات والعلم والذهب وقوافل الصحراء.</p>"],
    "bamako": ["🏙️ باماكو", "<img src=\"assets/cities/bamako.jpg\" alt=\"\" loading=\"lazy\" style=\"width:100%;border-radius:14px;margin-bottom:10px\"><p><b>الموقع:</b> عاصمة مالي وأكبر مدنها، على ضفاف نهر النيجر جنوب غرب البلاد.</p><p><b>المعالم:</b> قصر كولوبا، والمتحف الوطني، والجسور على نهر النيجر، وأسواقها الكبيرة.</p><p><b>الشعب:</b> تجمع أهل مالي من كل المناطق والعرقيات، وفيها الحكومة والوزارات والجامعات.</p><p><b>العرقيات الموجودة:</b> البامبارا والمالينكي والفولاني والسونينكي وكل عرقيات مالي.</p><img src=\"assets/cities/boubou.jpg\" alt=\"\" loading=\"lazy\" style=\"width:100%;border-radius:14px;margin:6px 0\"><p><b>لباسهم:</b> البوبو الواسع الملون للرجال والفساتين الأفريقية الزاهية للنساء.</p><p><b>معروفون بـ:</b> الموسيقى والأسواق والحياة على نهر النيجر.</p>"],
    "niger": ["🌊 نهر النيجر", "<img src=\"assets/cities/niger.jpg\" alt=\"\" loading=\"lazy\" style=\"width:100%;border-radius:14px;margin-bottom:10px\"><p><b>المسار:</b> يعبر مالي من الجنوب الغربي إلى الشمال الشرقي ماراً بباماكو وسيغو وموبتي وتمبكتو وغاو.</p><p><b>أهميته:</b> شريان الزراعة والنقل وصيد الأسماك، وعلى ضفافه قامت حضارات مالي وإمبراطورياتها.</p><p><b>أهله:</b> يعيش على ضفافه البامبارا والسونغاي والبوزو صيادو السمك وغيرهم.</p><p><b>العرقيات الموجودة:</b> البامبارا والسونغاي والبوزو والفولاني.</p><img src=\"assets/cities/boubou.jpg\" alt=\"\" loading=\"lazy\" style=\"width:100%;border-radius:14px;margin:6px 0\"><p><b>لباسهم:</b> ملابس خفيفة ملونة تناسب العمل على الماء، وقبعات القش عند الصيادين.</p><p><b>معروفون بـ:</b> الصيد والزراعة والنقل بالقوارب الخشبية.</p>"],
    "bandiagara": ["⛰️ باندياغارا", "<img src=\"assets/cities/bandiagara.jpg\" alt=\"\" loading=\"lazy\" style=\"width:100%;border-radius:14px;margin-bottom:10px\"><p><b>الموقع:</b> وسط مالي، عند منحدرات باندياغارا الصخرية الشهيرة.</p><p><b>المعالم:</b> بيوت الدوغون المنحوتة في الصخر وقراهم القديمة على المنحدرات.</p><p><b>الشعب والتاريخ:</b> موطن شعب الدوغون، المشهور بثقافته وفنه وأقنعته ورقصاته التقليدية.</p><p><b>العرقيات الموجودة:</b> الدوغون أساساً، ومعهم الفولاني والبامبارا.</p><img src=\"assets/cities/dogon.jpg\" alt=\"\" loading=\"lazy\" style=\"width:100%;border-radius:14px;margin:6px 0\"><p><b>لباسهم:</b> الأقمشة المنسوجة يدوياً والأقنعة الخشبية في الاحتفالات.</p><p><b>معروفون بـ:</b> الفن والأقنعة والرقصات التقليدية وبيوت الصخر.</p>"]
  };
  const modal = document.getElementById("city-modal");
  if (!modal) return;
  const title = document.getElementById("city-title");
  const body = document.getElementById("city-body");
  document.querySelectorAll("[data-city]").forEach((b) => b.addEventListener("click", () => {
    const c = CITIES[b.dataset.city]; if (!c) return;
    title.textContent = c[0]; body.innerHTML = c[1]; modal.hidden = false; modal.style.display = "flex";
  }));
  document.getElementById("city-close").addEventListener("click", () => { modal.hidden = true; modal.style.display = "none"; });
  modal.addEventListener("click", (e) => { if (e.target === modal) { modal.hidden = true; modal.style.display = "none"; } });
})();
