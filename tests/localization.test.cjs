const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

// A small DOM fixture exercises source retention, not a replacement Chrome API.
async function setup(language = 'en') {
  let initialize, storageChanged, mutation;
  const state = { language };
  const elements = {};
  function element(text, attrs = {}) {
    const node = {
      nodeType: 1, attrs, childNodes: [], handlers: {}, value: '',
      matches(selector) {
        return selector === '.domain-text' ? attrs.class === 'domain-text' : attrs.translate === 'no';
      },
      hasAttribute(key) { return Object.hasOwn(attrs, key); },
      getAttribute(key) { return attrs[key]; },
      setAttribute(key, value) { attrs[key] = value; },
      addEventListener(key, fn) { this.handlers[key] = fn; }
    };
    if (text !== undefined) node.childNodes.push({ nodeType: 3, nodeValue: text, parentElement: node });
    return node;
  }
  const root = element();
  elements['language-select'] = element();
  elements['language-status'] = element();
  root.childNodes.push(...Object.values(elements));
  const s = { state, root, elements, element };
  const context = vm.createContext({
    document: {
      documentElement: root,
      addEventListener(_, fn) { initialize = fn; },
      getElementById(id) { return elements[id]; }
    },
    MutationObserver: class {
      constructor(fn) { mutation = fn; }
      observe() {} disconnect() {}
    },
    chrome: { storage: {
      local: {
        async get() { return { ...state }; },
        async set(values) {
          if (s.failStorage) throw Error('Disk full');
          Object.assign(state, values);
        }
      },
      onChanged: { addListener(fn) { storageChanged = fn; } }
    } }
  });
  for (const file of ['translations.js', 'i18n.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
  }
  await initialize();
  s.t = context.VolitionI18n.t;
  s.dictionary = context.VolitionHebrew;
  s.refresh = () => mutation();
  s.change = value => storageChanged({ language: { newValue: value } }, 'local');
  s.select = async value => {
    elements['language-select'].value = value;
    await elements['language-select'].handlers.change();
  };
  return s;
}

test('saved language controls labels, attributes and direction while preserving raw data and input values', async () => {
  const s = await setup('he');
  const label = s.element(' Save ', { 'aria-label': 'API key' });
  const raw = s.element('Save', { translate: 'no' });
  const domain = s.element('Save (expires in 5m)', { translate: 'no' });
  const input = s.element(undefined, { placeholder: 'Paste your key here' });
  input.value = 'Save';
  s.root.childNodes.push(label, raw, domain, input);
  s.refresh();
  assert.equal(label.childNodes[0].nodeValue, ' שמירה ');
  assert.equal(label.attrs['aria-label'], 'מפתח API');
  assert.equal(input.attrs.placeholder, 'יש להדביק כאן את המפתח שלך');
  assert.equal(raw.childNodes[0].nodeValue, 'Save');
  assert.equal(domain.childNodes[0].nodeValue, 'Save (expires in 5m)');
  assert.equal(input.value, 'Save');
  assert.equal(s.root.lang, 'he');
  assert.equal(s.root.dir, 'rtl');
  await s.select('en');
  assert.equal(s.state.language, 'en');
  assert.equal(label.childNodes[0].nodeValue, ' Save ');
  assert.equal(label.attrs['aria-label'], 'API key');
  assert.equal(input.attrs.placeholder, 'Paste your key here');
  assert.equal(s.root.dir, 'ltr');
  s.change('he');
  label.childNodes[0].nodeValue = 'Saved!';
  s.refresh();
  assert.equal(label.childNodes[0].nodeValue, 'נשמר!');
  s.change('en');
  assert.equal(label.childNodes[0].nodeValue, 'Saved!');
});

test('every catalog entry translates and English fallback preserves unknown provider content', async () => {
  const s = await setup('he');
  for (const [source, expected] of Object.entries(s.dictionary)) assert.equal(s.t(source), expected, source);
  assert.equal(s.t('unknown provider reply'), 'unknown provider reply');
  s.change('invalid-language');
  assert.equal(s.t('Save'), 'Save');
  assert.equal(s.root.lang, 'en');
});

test('dynamic UI templates translate while preserving domains, model IDs, counts and dates', async () => {
  const s = await setup('he');
  const samples = [
    ['Model: custom/model-123', 'מודל: custom/model-123'],
    ['You attempted to visit', 'ניסית לבקר בכתובת'],
    ['Remove example.com', 'הסרת example.com'],
    ['(expires in 5m)', '(תוקף: בעוד 5 דקות)'],
    ['⏸ Partial pause – really bad sites remain blocked. Normal blocking resumes in 1h.', '⏸ השהיה חלקית – אתרים בעייתיים במיוחד נשארים חסומים. החסימה הרגילה תתחדש בעוד שעה.'],
    ['Blocked visits (visits) · 30 days', 'ביקורים שנחסמו (ביקורים) · 30 ימים'],
    ['2026-12-11: 3 visits', '2026-12-11: 3 ביקורים'],
    ['1 chat • 2 classification', '1 צ׳אט • 2 סיווג'],
    ['1,234 tokens', '1,234 טוקנים'],
    ['Error: Request failed (HTTP 500).', 'שגיאה: הבקשה נכשלה (HTTP 500).']
  ];
  for (const [source, expected] of samples) assert.equal(s.t(source), expected, source);
});

test('failed language saves restore the saved selection and report the error', async () => {
  const s = await setup('en');
  s.failStorage = true;
  await s.select('he');
  assert.equal(s.state.language, 'en');
  assert.equal(s.elements['language-select'].value, 'en');
  assert.equal(s.root.dir, 'ltr');
  assert.equal(s.elements['language-status'].textContent, 'Error: Disk full');
});

test('all static screen text and accessible names have Hebrew translations', async () => {
  const s = await setup('he');
  const technical = new Set(['Volition', 'ℹ️', 'English', 'עברית', '0', '16px', 'example.com', '4096',
    'https://api.openai.com/v1/chat/completions']);
  for (const file of ['options.html', 'blocked.html', 'stats.html']) {
    const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const copy = [...source.matchAll(/>([^<>]+)</g)].map(m => m[1].trim()).filter(Boolean);
    copy.push(...[...source.matchAll(/(?:placeholder|aria-label|title|alt)="([^"]+)"/g)].map(m => m[1]));
    for (const text of copy) {
      assert.ok(technical.has(text) || Object.hasOwn(s.dictionary, text), `${file}: ${text}`);
    }
  }
});
