// Run against a real unpacked extension using an isolated Chrome profile.
// node scripts/test-localization.mjs --chrome=/absolute/path/to/chrome
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, CDP } from './promo/live-browser.mjs';

const extension = process.argv.find(arg => arg.startsWith('--extension='))?.slice(12) || '.';
const browser = await launch(path.resolve(extension));
const { page, id } = browser;
const checks = [];
const screenshots = process.argv.includes('--screenshots');
let worker;
try {
  const targets = await (await fetch('http://127.0.0.1:19334/json/list')).json();
  worker = await CDP.connect(targets.find(t => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${id}/`)).webSocketDebuggerUrl);
  await worker.call('Runtime.enable');
  await worker.evaluate(`chrome.storage.local.set({language:'en', blocklist:['facebook.com','Save (expires in 5m)'], reallyBadSites:[],
    allowlist:[], aiProvider:'free', apiUsageStats:{Save:{totalCalls:3,totalTokens:123,chatCalls:2,classificationCalls:1}},
    apiUsageHistory:[{timestamp:Date.now(),model:'Save',type:'chat',tokens:123}],
    proofHistory:[{domain:'example.com',url:'https://example.com/',timestamp:new Date().toISOString(),desc:'Save',model:'Save',approvedMs:300000}]})`);
  await page.navigate(`chrome-extension://${id}/options.html`);
  await page.wait('!!document.querySelector("#language-select") && VolitionI18n.language === "en" && !!document.querySelector("#text-model-select option")');
  assert.equal(await page.evaluate('document.querySelector("h1").textContent'), 'Volition Settings');
  await page.evaluate(`document.querySelector('#neg-prompt').value='Unsaved original prompt';
    document.querySelector('#language-select').value='he';
    document.querySelector('#language-select').dispatchEvent(new Event('change'))`);
  await page.wait('document.documentElement.lang === "he" && document.querySelector("h1").textContent === "הגדרות Volition"');
  assert.equal(await page.evaluate('document.documentElement.dir'), 'rtl');
  assert.equal(await page.evaluate('document.querySelector("#neg-prompt").value'), 'Unsaved original prompt');
  assert.equal(await page.evaluate('Array.from(document.querySelectorAll(".domain-text bdi")).find(n=>n.textContent.startsWith("Save")).textContent'), 'Save (expires in 5m)');
  if (screenshots) await page.screenshot('/tmp/volition-he-settings.png');
  await page.evaluate('document.querySelector("#save-prompts").scrollIntoView({block:"center"})');
  await page.click('#save-prompts');
  await page.wait('document.querySelector("#prompt-status").textContent === "ההנחיות נשמרו!"');
  checks.push('Settings selector saves Hebrew, uses RTL, translates dynamic status, and preserves unsaved input');
  await page.navigate(`chrome-extension://${id}/stats.html`);
  await page.wait('document.documentElement.lang === "he" && !!document.querySelector("#daily-chart svg")');
  assert.equal(await page.evaluate('document.querySelector("h1").textContent'), 'נתוני שימוש');
  assert.match(await page.evaluate('document.querySelector("#chart-summary").textContent'), /ביקורים שנחסמו/);
  assert.match(await page.evaluate('document.querySelector("#daily-chart svg").getAttribute("aria-label")'), /הימים האחרונים/);
  assert.equal(await page.evaluate('document.querySelector("#model-stats strong").textContent'), 'Save');
  assert.equal(await page.evaluate('document.querySelector("#approvals tbody tr td:last-child").textContent'), 'Save');
  await page.evaluate(`document.querySelector('#stats-metric').value='tokens';document.querySelector('#stats-metric').dispatchEvent(new Event('change'))`);
  await page.wait('document.querySelector("#chart-summary").textContent.includes("טוקנים")');
  if (screenshots) await page.screenshot('/tmp/volition-he-statistics.png');
  checks.push('Statistics, chart controls, SVG accessible names and rerendered charts translate while raw model/proof data survives');
  await page.navigate(`chrome-extension://${id}/blocked.html?original=https%3A%2F%2Ffacebook.com%2F`);
  await page.wait('document.documentElement.lang === "he"');
  assert.equal(await page.evaluate('document.querySelector("#site-info bdi").textContent'), 'https://facebook.com/');
  assert.equal(await page.evaluate('document.querySelector("#site-info bdi").dir'), 'ltr');
  await page.evaluate(`appendMessage('user','Save');appendMessage('assistant','Send');
    appendMessage('assistant','[Thinking…]',true);document.querySelector('#user-input').value='טיוטה מקורית';`);
  await page.wait('document.querySelector(".assistant-msg:last-child").textContent === "[חושב…]"');
  assert.equal(await page.evaluate('document.querySelector(".user-msg").textContent'), 'Save');
  assert.equal(await page.evaluate('document.querySelector(".assistant-msg").textContent'), 'Send');
  await page.evaluate('refreshNegotiationContext()');
  assert.match(await page.evaluate('conversation[0].content'), /Write your conversational replies in Hebrew/);
  await worker.evaluate(`chrome.storage.local.set({language:'en'})`);
  await page.wait('document.documentElement.dir === "ltr" && document.querySelector("#send-btn").textContent === "Send"');
  assert.equal(await page.evaluate('document.querySelector("#user-input").value'), 'טיוטה מקורית');
  assert.equal(await page.evaluate('document.querySelector(".assistant-msg:last-child").textContent'), '[Thinking…]');
  checks.push('Blocked screen, chat statuses and cross-tab switching preserve original messages and draft text');
  await worker.evaluate(`chrome.storage.local.set({language:'he'})`);
  await page.wait('document.documentElement.lang === "he"');
  await page.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Hebrew blocked screen fits mobile viewport');
  if (screenshots) await page.screenshot('/tmp/volition-he-blocked-mobile.png');
  checks.push('Hebrew blocked screen fits a 390px viewport');
  await page.call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await worker.evaluate(`chrome.storage.local.set({allowlist:[{domain:'example.com',approvalSite:'example.com',expiresAt:Date.now()+300000}]})`);
  await page.navigate('https://example.com/');
  await page.wait('!!document.querySelector("#focus-timer-overlay")');
  assert.match(await page.evaluate('document.querySelector("#focus-timer-overlay").textContent'), /דק׳|כמה דקות/);
  await worker.evaluate(`chrome.storage.local.set({language:'en'})`);
  await page.wait('document.querySelector("#focus-timer-overlay").dir === "ltr"');
  assert.match(await page.evaluate('document.querySelector("#focus-timer-overlay").textContent'), /m|a few minutes/);
  checks.push('Real injected countdown translates and follows language changes on the allowed site');
} finally {
  console.log(JSON.stringify({ checks, pageErrors: page.errors }, null, 2));
  worker?.close();
  browser.close();
  assert.deepEqual(page.errors, []);
}
