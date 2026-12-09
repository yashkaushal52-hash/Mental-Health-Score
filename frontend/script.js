/* Mental Health Predictor – frontend logic (vanilla JS).
   Flow: build the form from FIELDS -> validate each step -> POST /predict -> render the score. */
'use strict';

const API_BASE = 'https://mental-health-score-fxy9.onrender.com';

// Result scale and categories. The model's score runs from 0 to 10 and a higher score means
// better well-being. THRESHOLDS are PROVISIONAL lower bounds (inclusive) that are compared
// against the RAW score; rounding happens only when the number is displayed. Adjust them here.
// The categories are illustrative interpretations of an ML prediction, not clinical classifications.
const SCORE_MAX = 10;
const THRESHOLDS = { moderate: 5.5, strong: 7.5 };
const CATEGORIES = {
  strong: {
    label: 'Strong', icon: 'fa-circle-check',
    text: 'For the answers you gave, the model estimates a higher score. That is an encouraging result, but it reflects patterns in past data, not how you actually feel.'
  },
  moderate: {
    label: 'Moderate', icon: 'fa-circle-half-stroke',
    text: 'For the answers you gave, the model estimates a score in the middle range. It is only an estimate and cannot capture the full picture of how you are doing.'
  },
  attention: {
    label: 'Needs Attention', icon: 'fa-heart-circle-exclamation',
    text: 'For the answers you gave, the model estimates a lower score. It may not reflect how you actually feel. If you are concerned about your well-being, consider speaking with a qualified mental health professional.'
  }
};
const RING_LENGTH = 2 * Math.PI * 52; // circumference of the SVG ring (r = 52)

// One entry per field of the FastAPI StudentData model. Keys match the schema exactly
// and are kept in schema order, so the JSON payload has the same shape the backend expects.
const FIELDS = {
  age: { step: 0, label: 'Age', type: 'number', int: true, min: 10, max: 100, ph: 'e.g. 21', hint: 'Whole years, 10 to 100.' },
  gender: { step: 0, label: 'Gender', type: 'radio', options: ['Male', 'Female'] },
  country: {
    step: 0, label: 'Country', type: 'select',
    options: ['India', 'USA', 'Canada', 'Australia', 'UK', 'Germany', 'Turkey', 'Mexico', 'France', 'Other'],
    hint: 'If your country is not listed, choose Other.'
  },
  academic_level: { step: 0, label: 'Academic level', type: 'select', options: ['High School', 'Undergraduate', 'Graduate'] },
  most_used_platform: {
    step: 1, label: 'Most-used platform', type: 'select',
    options: ['Facebook', 'LinkedIn', 'Instagram', 'Snapchat', 'Twitter', 'YouTube', 'TikTok', 'LINE', 'KakaoTalk', 'VKontakte', 'WhatsApp', 'WeChat']
  },
  purpose_of_use: { step: 1, label: 'Main purpose of use', type: 'select', options: ['Networking', 'Education', 'Entertainment', 'News'] },
  avg_daily_usage_hours: { step: 1, label: 'Average daily usage (hours)', type: 'number', min: 0, max: 24, ph: 'e.g. 4.5', hint: 'Hours per day on social media, 0 to 24.' },
  daily_unlocks: { step: 1, label: 'Daily phone unlocks', type: 'number', int: true, min: 0, ph: 'e.g. 60', hint: 'Whole number, 0 or more.' },
  study_hours: { step: 2, label: 'Study hours (per day)', type: 'number', min: 0, max: 24, ph: 'e.g. 3', hint: '0 to 24 hours.' },
  physical_activity_hours: { step: 2, label: 'Physical activity (hours per day)', type: 'number', min: 0, max: 24, ph: 'e.g. 1', hint: '0 to 24 hours.' },
  sleep_hours_per_night: { step: 2, label: 'Sleep per night (hours)', type: 'number', min: 0, max: 24, ph: 'e.g. 7', hint: '0 to 24 hours.' },
  stress_level: { step: 2, label: 'Stress level', type: 'radio', options: ['Low', 'Medium', 'High', 'Very High'] }
};

const $ = (sel) => document.querySelector(sel);
const form = $('#form');
const steps = [...document.querySelectorAll('.step')];
const dots = [...document.querySelectorAll('.progress li')];
const LAST = steps.length - 1;
let current = 0;
let submitting = false;

/* ---------- Build the form ---------- */
function buildForm() {
  for (const [name, f] of Object.entries(FIELDS)) {
    const box = document.createElement('div');
    box.className = 'field' + (f.type === 'radio' ? ' full' : '');
    box.dataset.field = name;

    const star = '<span class="req" aria-hidden="true">*</span>';
    let head, control;

    if (f.type === 'number') {
      head = `<label for="${name}">${f.label} ${star}</label>`;
      control = `<input id="${name}" name="${name}" type="number" inputmode="${f.int ? 'numeric' : 'decimal'}"
        min="${f.min}" ${f.max != null ? `max="${f.max}"` : ''} step="${f.int ? 1 : 'any'}"
        placeholder="${f.ph}" aria-describedby="err-${name}" required>`;
    } else if (f.type === 'select') {
      head = `<label for="${name}">${f.label} ${star}</label>`;
      control = `<select id="${name}" name="${name}" aria-describedby="err-${name}" required>
        <option value="" disabled selected>Select…</option>
        ${f.options.map((o) => `<option value="${o}">${o}</option>`).join('')}</select>`;
    } else {
      head = `<div class="lbl" id="l-${name}">${f.label} ${star}</div>`;
      control = `<div class="choices" role="radiogroup" aria-labelledby="l-${name}">
        ${f.options.map((o) => `<label><input type="radio" name="${name}" value="${o}"><span>${o}</span></label>`).join('')}</div>`;
    }

    box.innerHTML = `${head}${control}${f.hint ? `<p class="hint">${f.hint}</p>` : ''}<p class="err" id="err-${name}" aria-live="polite"></p>`;
    steps[f.step].querySelector('.grid').appendChild(box);
  }
}

/* ---------- Validation (mirrors the Pydantic rules in main.py) ---------- */
function getValue(name) {
  const c = form.elements[name];
  return c instanceof RadioNodeList ? c.value : c.value.trim();
}

function validate(name) {
  const f = FIELDS[name];
  const v = getValue(name);
  if (v === '') return f.type === 'number' ? 'Enter a value.' : 'Choose an option.';
  if (f.type !== 'number') return f.options.includes(v) ? '' : 'Choose one of the listed options.';

  const n = Number(v);
  if (!Number.isFinite(n)) return 'Enter a number.';
  if (f.int && !Number.isInteger(n)) return 'Enter a whole number.';
  if (f.max != null && (n < f.min || n > f.max)) return `Enter a value between ${f.min} and ${f.max}.`;
  if (f.max == null && n < f.min) return `Enter ${f.min} or more.`;
  return '';
}

function setError(name, msg) {
  const box = form.querySelector(`[data-field="${name}"]`);
  box.classList.toggle('invalid', !!msg);
  box.querySelector('.err').textContent = msg;
}

function check(name) {
  const msg = validate(name);
  setError(name, msg);
  return !msg;
}

function focusField(name) {
  const c = form.elements[name];
  (c instanceof RadioNodeList ? c[0] : c).focus();
}

const namesInStep = (n) => Object.keys(FIELDS).filter((k) => FIELDS[k].step === n);

function validateStep(n) {
  const bad = namesInStep(n).filter((k) => !check(k));
  if (bad.length) focusField(bad[0]);
  return bad.length === 0;
}

// Once a field shows an error, re-check it as the user edits so the message clears right away.
function onEdit(e) {
  const name = e.target.name;
  if (name && FIELDS[name] && form.querySelector(`[data-field="${name}"]`).classList.contains('invalid')) check(name);
}

/* ---------- Multi-step navigation ---------- */
function showStep(n, moveFocus = true) {
  current = n;
  steps.forEach((s, i) => (s.hidden = i !== n));
  dots.forEach((d, i) => {
    d.classList.toggle('active', i === n);
    d.classList.toggle('done', i < n);
    if (i === n) d.setAttribute('aria-current', 'step'); else d.removeAttribute('aria-current');
  });
  $('#back').hidden = n === 0;
  $('#next').hidden = n === LAST;
  $('#submit-btn').hidden = n !== LAST;
  if (moveFocus) {
    $('.form-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
    steps[n].querySelector('input, select').focus({ preventScroll: true });
  }
}

function nextStep() {
  if (validateStep(current)) showStep(current + 1);
}

/* ---------- Alerts and loading state ---------- */
function showAlert(msg) {
  $('#alert span').textContent = msg;
  $('#alert').hidden = false;
}
const clearAlert = () => { $('#alert').hidden = true; };

function setBusy(on) {
  submitting = on;
  $('#busy').hidden = !on;
  $('#submit-btn').disabled = on;
  form.setAttribute('aria-busy', String(on));
}

/* ---------- API call ---------- */
function buildPayload() {
  const payload = {};
  for (const [name, f] of Object.entries(FIELDS)) {
    const v = getValue(name);
    payload[name] = f.type === 'number' ? Number(v) : v; // numbers go as JSON numbers, not strings
  }
  return payload;
}

async function predict(payload) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  let res;
  try {
    res = await fetch(`${API_BASE}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal
    });
  } catch (e) {
    throw { kind: 'network', aborted: e.name === 'AbortError' };
  } finally {
    clearTimeout(timer);
  }

  const data = await res.json().catch(() => null);
  if (res.status === 422) throw { kind: 'validation', detail: data && data.detail };
  if (!res.ok) throw { kind: 'server', status: res.status };
  if (!data || typeof data.predicted_mental_health_score !== 'number') throw { kind: 'shape' };
  return data.predicted_mental_health_score;
}

function handleError(err) {
  if (err.kind === 'validation') {
    // FastAPI 422 body: { detail: [{ loc: ['body', 'age'], msg: '...' }, ...] }
    let first = null;
    (Array.isArray(err.detail) ? err.detail : []).forEach((d) => {
      const name = d.loc && d.loc[d.loc.length - 1];
      if (FIELDS[name]) { setError(name, d.msg); first = first || name; }
    });
    if (first) { showStep(FIELDS[first].step, false); focusField(first); }
    showAlert('The server rejected some of the values. Check the highlighted fields.');
  } else if (err.kind === 'network') {
    showAlert(err.aborted
      ? 'The server took too long to respond. Try again.'
      : `Can't reach the backend at ${API_BASE}. Start it with: python -m uvicorn main:app --reload`);
  } else if (err.kind === 'server') {
    showAlert(`The server hit an error (HTTP ${err.status}). Check the uvicorn terminal for details, then try again.`);
  } else {
    console.error(err);
    showAlert('The server replied in an unexpected format. Try again.');
  }
}

/* ---------- Result ---------- */
function categoryFor(score) {
  if (score >= THRESHOLDS.strong) return 'strong';
  if (score >= THRESHOLDS.moderate) return 'moderate';
  return 'attention';
}

// Round only for display, using the fewest decimals (1 to 3) that keep the shown number in the
// same category as the raw score, so 7.46 never appears as "7.5" beside "Moderate".
function formatScore(score) {
  for (let d = 1; d <= 3; d++) {
    const s = score.toFixed(d);
    if (categoryFor(Number(s)) === categoryFor(score)) return s;
  }
  return (Math.floor(score * 1000) / 1000).toFixed(3); // truncation never crosses a threshold
}

function countUp(target) {
  const el = $('#score-value');
  const done = () => { el.textContent = formatScore(target); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
  const t0 = performance.now();
  (function tick(now) {
    const p = Math.min((now - t0) / 1000, 1);
    if (p < 1) {
      el.textContent = (target * (1 - Math.pow(1 - p, 3))).toFixed(1);
      requestAnimationFrame(tick);
    } else done();
  })(t0);
}

function showResult(score) {
  const section = $('#result');
  const card = $('#result-card');
  const ring = $('#ring');
  const key = categoryFor(score);            // the raw score decides the category
  const cat = CATEGORIES[key];

  section.hidden = false;
  card.className = `card result-card tone-${key}`;
  void card.offsetWidth; card.classList.add('reveal'); // replay the reveal animation

  $('#badge-icon').className = `fa-solid ${cat.icon}`;
  $('#badge-label').textContent = cat.label;
  $('#explain').textContent = cat.text;
  $('#score-max').textContent = `/${SCORE_MAX}`;

  // Legend is generated from THRESHOLDS so it always matches the rules in use.
  const t = THRESHOLDS;
  $('#legend').innerHTML = [
    ['attention', `below ${t.moderate}`],
    ['moderate', `${t.moderate} to below ${t.strong}`],
    ['strong', `${t.strong} and above`]
  ].map(([k, range]) => `<li class="tone-${k}${k === key ? ' on' : ''}"><i></i>${CATEGORIES[k].label}: ${range}</li>`).join('');

  const fill = Math.min(Math.max(score / SCORE_MAX, 0), 1);
  ring.style.strokeDasharray = RING_LENGTH;
  ring.style.strokeDashoffset = RING_LENGTH;
  requestAnimationFrame(() => requestAnimationFrame(() => { ring.style.strokeDashoffset = RING_LENGTH * (1 - fill); }));

  countUp(score);
  section.scrollIntoView({ behavior: 'smooth' });
}

function resetAll() {
  HTMLFormElement.prototype.reset.call(form);
  Object.keys(FIELDS).forEach((k) => setError(k, ''));
  clearAlert();
  $('#result').hidden = true;
  showStep(0, false);
}

/* ---------- Events ---------- */
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (submitting) return;                       // block double submits
  if (current < LAST) { nextStep(); return; }   // Enter on an earlier step acts like Next

  const bad = Object.keys(FIELDS).filter((k) => !check(k));
  if (bad.length) {
    showStep(FIELDS[bad[0]].step, false);
    focusField(bad[0]);
    showAlert('Please fix the highlighted fields.');
    return;
  }

  clearAlert();
  setBusy(true);
  try {
    showResult(await predict(buildPayload()));
  } catch (err) {
    handleError(err);
  } finally {
    setBusy(false);
  }
});

form.addEventListener('input', onEdit);
form.addEventListener('change', onEdit);
$('#next').addEventListener('click', nextStep);
$('#back').addEventListener('click', () => showStep(current - 1));
$('#reset-btn').addEventListener('click', resetAll);
$('#again').addEventListener('click', () => {
  resetAll();
  $('#assessment').scrollIntoView({ behavior: 'smooth' });
});

// Mobile navigation
$('#burger').addEventListener('click', () => {
  const open = $('#nav').classList.toggle('open');
  $('#burger').setAttribute('aria-expanded', String(open));
});
$('#links').addEventListener('click', (e) => {
  if (e.target.closest('a')) {
    $('#nav').classList.remove('open');
    $('#burger').setAttribute('aria-expanded', 'false');
  }
});

/* ---------- Init ---------- */
buildForm();
showStep(0, false);
$('#year').textContent = new Date().getFullYear();