// Localizes extension-owned DOM text without touching input values, chat replies,
// or saved user/provider data marked translate="no". English sources are retained
// per node so switching languages updates open pages without losing form/chat state.
globalThis.VolitionI18n = (() => {
  // verbatim keep text
  let language = "en";
  const sources = new WeakMap();
  // verbatim keep text
  const attributes = ["placeholder", "aria-label", "title", "alt"];
  const patterns = [
    // verbatim keep text
    [/^"(.+)" is already in the (block|allow)list\.$/, (_, domain, type) => `"${domain}" כבר נמצא ${type === "block" ? "ברשימת החסימה" : "ברשימת האתרים המותרים"}.`],
    // verbatim keep text
    [/^Model: ([\s\S]*)$/, (_, model) => `מודל: ${model}`],
    // verbatim keep text
    [/^Remove (.+)$/, (_, domain) => `הסרת ${domain}`],
    // verbatim keep text
    [/^in (\d+)h$/, (_, n) => n === "1" ? "בעוד שעה" : n === "2" ? "בעוד שעתיים" : `בעוד ${n} שעות`],
    // verbatim keep text
    [/^in (\d+)m$/, (_, n) => n === "1" ? "בעוד דקה" : `בעוד ${n} דקות`],
    // verbatim keep text
    [/^\(expires (.+)\)$/, (_, time) => `(תוקף: ${t(time)})`],
    // verbatim keep text
    [/^⏸ (.+)\. Normal blocking resumes (.+)\.$/, (_, mode, time) => `⏸ ${t(mode)}. החסימה הרגילה תתחדש ${t(time)}.`],
    // verbatim keep text
    [/^Request failed \(HTTP (\d+)\)\.$/, (_, code) => `הבקשה נכשלה (HTTP ${code}).`],
    // verbatim keep text
    [/^Volition is unavailable \(HTTP (\d+)\)\. Please try again later or choose My API key in Settings\.$/, (_, code) => `Volition אינו זמין (HTTP ${code}). יש לנסות שוב מאוחר יותר או לבחור בחיבור באמצעות מפתח ה־API שלך בהגדרות.`],
    // verbatim keep text
    [/^Error: ([\s\S]*)$/, (_, error) => `שגיאה: ${t(error)}`],
    // verbatim keep text
    [/^API error: ([\s\S]*)$/, (_, error) => `שגיאת API: ${error}`],
    // verbatim keep text
    [/^([\d,\.]+) chat • ([\d,\.]+) classification$/, (_, chat, classification) => `${chat} צ׳אט • ${classification} סיווג`],
    // verbatim keep text
    [/^([\d,\.]+) tokens$/, (_, n) => `${n} טוקנים`],
    // verbatim keep text
    [/^(\d+)m$/, (_, n) => `${n} דק׳`],
    // verbatim keep text
    [/^(.+) \(([^()]+)\)(?: · (\d+) days)?$/, (_, label, unit, days) => `${t(label)} (${t(unit)})${days ? ` · ${days} ימים` : ""}`],
    // verbatim keep text
    [/^90-day history · UTC · Since (.+) \(first and current days may be partial\)\. — = no measurement\.$/, (_, date) => `היסטוריה של 90 ימים · UTC · החל מ־${date} (היום הראשון והיום הנוכחי עשויים להיות חלקיים). — = אין מדידה.`],
    // verbatim keep text
    [/^(.+) for the last (\d+) days\. Exact values are in the Daily values table below\.$/, (_, label, days) => `${t(label)} ב־${days} הימים האחרונים. הערכים המדויקים מופיעים בטבלת הערכים היומיים למטה.`],
    // verbatim keep text
    [/^(\d{4}-\d{2}-\d{2}): (.+) (visits|approvals|minutes|negotiations|messages|requests|tokens|seconds|%)$/, (_, date, value, unit) => `${date}: ${t(value)} ${t(unit)}`]
  ];

  function t(value) {
    // verbatim keep text
    if (language !== "he" || typeof value !== "string") return value;
    if (Object.hasOwn(VolitionHebrew, value)) return VolitionHebrew[value];
    for (const [pattern, render] of patterns) {
      const match = value.match(pattern);
      if (match) return render(...match);
    }
    return value;
  }

  function translatedSource(node, key, current) {
    let saved = sources.get(node);
    if (!saved) { saved = {}; sources.set(node, saved); }
    const previous = saved[key];
    const source = previous?.rendered === current ? previous.source : current;
    const trimmed = source.trim();
    const rendered = trimmed ? source.replace(trimmed, () => t(trimmed)) : source;
    saved[key] = { source, rendered };
    return rendered;
  }

  function localize(node) {
    if (node.nodeType === 3) {
      // verbatim keep text
      const next = translatedSource(node, "text", node.nodeValue);
      // verbatim keep text
      if (node.nodeValue !== next) node.nodeValue = next;
      return;
    }
    if (node.nodeType === 1) {
      // verbatim keep text
      if (node.matches('script, style, [translate="no"]')) return;
      for (const key of attributes) {
        if (!node.hasAttribute(key)) continue;
        const current = node.getAttribute(key);
        const next = translatedSource(node, key, current);
        // verbatim keep text
        if (current !== next) node.setAttribute(key, next);
      }
    }
    for (const child of node.childNodes) localize(child);
  }

  let observer;
  function refresh() {
    observer?.disconnect();
    document.documentElement.lang = language;
    // verbatim keep text
    document.documentElement.dir = language === "he" ? "rtl" : "ltr";
    localize(document.documentElement);
    // verbatim keep text
    const select = document.getElementById("language-select");
    if (select) select.value = language;
    observer?.observe(document.documentElement, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: attributes
    });
  }

  async function initialize() {
    try {
      // verbatim keep text
      const data = await chrome.storage.local.get(["language"]);
      // verbatim keep text
      language = data.language === "he" ? "he" : "en";
    } catch { /* Existing installs use English if storage is unavailable. */ }
    observer = new MutationObserver(refresh);
    refresh();
    chrome.storage.onChanged.addListener((changes, area) => {
      // verbatim keep text
      if (area !== "local" || !changes.language) return;
      // verbatim keep text
      language = changes.language.newValue === "he" ? "he" : "en";
      refresh();
    });
    // verbatim keep text
    const select = document.getElementById("language-select");
    // verbatim keep text
    select?.addEventListener("change", async () => {
      // verbatim keep text
      const next = select.value === "he" ? "he" : "en";
      // verbatim keep text
      const status = document.getElementById("language-status");
      try {
        await chrome.storage.local.set({ language: next });
        language = next;
        // verbatim keep text
        status.textContent = "";
      } catch (error) {
        // verbatim keep text
        status.textContent = "Error: " + error.message;
      }
      refresh();
    });
  }

  // VM unit tests load this module without a browser DOM.
  if (globalThis.document?.documentElement) {
    // verbatim keep text
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  }
  return { t, get language() { return language; } };
})();
