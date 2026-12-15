/**
 * CRIA QABA Payment Plan Calculator — back end (Google Apps Script).
 *
 * The Google Sheet this script is attached to is the database:
 *   Courses      – courses and fees learners can choose (you edit this)
 *   Settings     – currency, tax, emails, payment frequencies (you edit this)
 *   Submissions  – one row per learner submission (written by the app)
 *   Instalments  – one row per payment, with a "Paid" tick box (written by the app)
 *
 * First time: run setup() once from the Apps Script editor, then deploy as a web app.
 */

const SHEETS = {
  courses: 'Courses',
  settings: 'Settings',
  subs: 'Submissions',
  inst: 'Instalments'
};

const COURSE_HEADERS = ['Course', 'Course fee', 'Registration fee', 'Minimum deposit', 'Max instalments', 'Active'];
const SUB_HEADERS = ['Submitted', 'Reference', 'Learner name', 'Email', 'Phone', 'Course', 'Course fee',
  'Registration fee', 'Tax', 'Total payable', 'Deposit', 'Instalments', 'Frequency', 'Each instalment',
  'Last instalment', 'First due', 'Final due', 'Notes', 'Status'];
const INST_HEADERS = ['Reference', 'Learner name', 'Email', 'Course', 'Payment', 'Due date', 'Amount', 'Paid', 'Paid on', 'Notes'];

const DEFAULT_SETTINGS = [
  ['Organisation name', 'CRIA QABA'],
  ['Currency', 'AUD'],
  ['Tax %', 0],
  ['Admin email', ''],
  ['Frequencies', 'Weekly, Fortnightly, Monthly'],
  ['Email learner', 'Yes'],
  ['Email admin', 'Yes'],
  ['Latest first payment (days ahead)', 60]
];

const SAMPLE_COURSES = [
  ['Course A (sample)', 3000, 150, 300, 6, 'Yes'],
  ['Course B (sample)', 4500, 150, 500, 9, 'Yes'],
  ['Course C (sample)', 6000, 150, 750, 12, 'Yes']
];

/* ---------- Web app entry point ---------- */

function doGet() {
  const s = getSettings_();
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle(s.org + ' Payment Plan Calculator')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Called by the page on load: active courses and the settings the page needs. */
function getConfig() {
  const s = getSettings_();
  return {
    org: s.org,
    currency: s.currency,
    taxPct: s.taxPct,
    frequencies: s.frequencies,
    maxStartDays: s.maxStartDays,
    courses: getCourses_().map(c => ({
      name: c.name, fee: c.fee, reg: c.reg, minDeposit: c.minDeposit, maxInstalments: c.maxInstalments
    }))
  };
}

/**
 * Called by the page when the learner submits. Recalculates everything on the
 * server from the sheet's fees (never trusts amounts sent by the browser).
 */
function submitPlan(form) {
  form = form || {};
  if (form.website) throw new Error('Submission rejected.'); // spam trap field, hidden from people

  const name = clean_(form.name, 100);
  const email = clean_(form.email, 200).toLowerCase();
  const phone = clean_(form.phone, 40);
  const notes = clean_(form.notes, 1000);
  if (!name) throw new Error('Please enter your full name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');

  const s = getSettings_();
  const course = getCourses_().find(c => c.name === form.course);
  if (!course) throw new Error('Please choose a course from the list.');

  const plan = calculatePlan({
    fee: course.fee, reg: course.reg, taxPct: s.taxPct,
    deposit: Number(form.deposit), instalments: Number(form.instalments),
    frequency: String(form.frequency || ''), start: String(form.start || '')
  });

  // Rules from the sheet.
  if (s.frequencies.indexOf(plan.frequency) < 0) throw new Error('Please choose a valid payment frequency.');
  if (plan.instalments < 1 || plan.instalments > course.maxInstalments) {
    throw new Error('This course allows 1 to ' + course.maxInstalments + ' instalments.');
  }
  if (plan.deposit < Math.min(course.minDeposit, plan.total)) {
    throw new Error('The minimum deposit for this course is ' + money_(course.minDeposit, s.currency) + '.');
  }
  if (plan.deposit > plan.total) throw new Error('The deposit cannot be more than the total payable.');
  const today = startOfDay_(new Date());
  const startDate = plan.schedule[0].date;
  if (startDate < today) throw new Error('The first instalment date cannot be in the past.');
  if ((startDate - today) / 86400000 > s.maxStartDays) {
    throw new Error('The first instalment must be within ' + s.maxStartDays + ' days from today.');
  }

  const ref = makeRef_();
  const now = new Date();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActive();
    const subs = ss.getSheetByName(SHEETS.subs);
    const last = plan.schedule[plan.schedule.length - 1];
    subs.appendRow([now, ref, name, email, phone, course.name, plan.fee, plan.reg, plan.tax, plan.total,
      plan.deposit, plan.instalments, plan.frequency, plan.each, last.amount,
      plan.schedule[0].date, last.date, notes, 'New']);

    const inst = ss.getSheetByName(SHEETS.inst);
    const rows = [];
    if (plan.deposit > 0) rows.push([ref, name, email, course.name, 'Deposit', now, plan.deposit, false, '', '']);
    plan.schedule.forEach(p => rows.push([ref, name, email, course.name, p.label, p.date, p.amount, false, '', '']));
    const r0 = inst.getLastRow() + 1;
    inst.getRange(r0, 1, rows.length, rows[0].length).setValues(rows);
    inst.getRange(r0, 8, rows.length, 1).insertCheckboxes();
  } finally {
    lock.releaseLock();
  }

  const record = { ref, name, email, phone, notes, course: course.name, plan, settings: s, submitted: now };
  sendEmails_(record);

  return {
    ref,
    total: plan.total,
    each: plan.each,
    instalments: plan.instalments,
    frequency: plan.frequency,
    emailed: s.emailLearner
  };
}

/* ---------- Calculation (same rules as the page) ---------- */

/**
 * Works in cents to avoid rounding errors. Instalments are equal; leftover cents
 * go on the last one. Returns amounts in dollars (2 decimals).
 */
function calculatePlan(o) {
  const c = x => Math.round((Number(x) || 0) * 100);
  const fee = c(o.fee), reg = c(o.reg);
  const net = fee + reg;
  const tax = Math.round(net * (Number(o.taxPct) || 0) / 100);
  const total = net + tax;
  const deposit = Math.max(0, Math.min(c(o.deposit), total));
  const rest = total - deposit;
  const n = Math.max(1, Math.floor(Number(o.instalments) || 1));
  const each = Math.floor(rest / n);
  const lastAmt = rest - each * (n - 1);

  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(o.start || '');
  if (!m) throw new Error('Please choose the date of your first instalment.');
  const start = new Date(+m[1], +m[2] - 1, +m[3]);

  const schedule = [];
  for (let i = 0; i < n; i++) {
    schedule.push({
      label: 'Instalment ' + (i + 1) + ' of ' + n,
      date: addPeriod_(start, i, o.frequency),
      amount: (i === n - 1 ? lastAmt : each) / 100
    });
  }
  return {
    fee: fee / 100, reg: reg / 100, tax: tax / 100, total: total / 100,
    deposit: deposit / 100, rest: rest / 100, instalments: n, frequency: o.frequency,
    each: each / 100, schedule
  };
}

function addPeriod_(d0, i, freq) {
  if (freq === 'Weekly') return new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 7 * i);
  if (freq === 'Fortnightly') return new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 14 * i);
  const d = new Date(d0.getFullYear(), d0.getMonth() + i, 1);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(d0.getDate(), lastDay));
  return d;
}

/* ---------- Emails & PDF ---------- */

function sendEmails_(r) {
  const s = r.settings;
  const html = planHtml_(r);
  const pdf = Utilities.newBlob(html, 'text/html', 'plan.html')
    .getAs('application/pdf')
    .setName(s.org + ' payment plan ' + r.ref + '.pdf');

  if (s.emailLearner) {
    MailApp.sendEmail({
      to: r.email,
      subject: 'Your ' + s.org + ' payment plan (' + r.ref + ')',
      htmlBody: '<p>Hi ' + esc_(r.name) + ',</p><p>Thank you. We have received your preferred payment plan for <b>' +
        esc_(r.course) + '</b>. Your plan is below and attached as a PDF. Our team will be in touch to confirm it.</p>' + html,
      attachments: [pdf],
      name: s.org
    });
  }
  if (s.emailAdmin && s.adminEmail) {
    MailApp.sendEmail({
      to: s.adminEmail,
      subject: 'New payment plan: ' + r.name + ' – ' + r.course + ' (' + r.ref + ')',
      htmlBody: '<p>A learner submitted a payment plan. It is saved in the Submissions and Instalments tabs: ' +
        '<a href="' + SpreadsheetApp.getActive().getUrl() + '">open the sheet</a>.</p>' + html,
      attachments: [pdf],
      replyTo: r.email
    });
  }
}

function planHtml_(r) {
  const s = r.settings, p = r.plan, cur = s.currency;
  const tz = Session.getScriptTimeZone();
  const d = x => Utilities.formatDate(x, tz, 'd MMM yyyy');
  const row = (a, b) => '<tr><td style="padding:6px 12px 6px 0;color:#555">' + a + '</td><td style="padding:6px 0;text-align:right"><b>' + b + '</b></td></tr>';
  let rows = '';
  if (p.deposit > 0) rows += '<tr><td style="padding:6px 8px;border-bottom:1px solid #ddd">Deposit</td><td style="padding:6px 8px;border-bottom:1px solid #ddd">On enrolment</td><td style="padding:6px 8px;border-bottom:1px solid #ddd;text-align:right">' + money_(p.deposit, cur) + '</td></tr>';
  p.schedule.forEach(x => {
    rows += '<tr><td style="padding:6px 8px;border-bottom:1px solid #ddd">' + x.label + '</td><td style="padding:6px 8px;border-bottom:1px solid #ddd">' + d(x.date) + '</td><td style="padding:6px 8px;border-bottom:1px solid #ddd;text-align:right">' + money_(x.amount, cur) + '</td></tr>';
  });
  return '<div style="font-family:Arial,sans-serif;color:#0b0b10;max-width:640px">' +
    '<h2 style="margin:0 0 4px">' + esc_(s.org) + ' Payment Plan</h2>' +
    '<p style="margin:0 0 16px;color:#555">Reference ' + r.ref + ' · submitted ' + d(r.submitted) + '</p>' +
    '<table style="border-collapse:collapse;margin-bottom:16px">' +
    row('Learner', esc_(r.name)) + row('Email', esc_(r.email)) + (r.phone ? row('Phone', esc_(r.phone)) : '') +
    row('Course', esc_(r.course)) + row('Course fee', money_(p.fee, cur)) +
    (p.reg ? row('Registration fee', money_(p.reg, cur)) : '') + (p.tax ? row('Tax', money_(p.tax, cur)) : '') +
    row('Total payable', money_(p.total, cur)) + row('Deposit', money_(p.deposit, cur)) +
    row('Instalments', p.instalments + ' × ' + p.frequency.toLowerCase()) + '</table>' +
    '<div style="background:#00a862;color:#fff;padding:14px 16px;border-radius:8px;margin-bottom:16px">Each instalment: <b style="font-size:20px">' +
    money_(p.each, cur) + '</b></div>' +
    '<table style="border-collapse:collapse;width:100%"><tr><th style="text-align:left;padding:6px 8px;border-bottom:2px solid #0b0b10">Payment</th><th style="text-align:left;padding:6px 8px;border-bottom:2px solid #0b0b10">Due date</th><th style="text-align:right;padding:6px 8px;border-bottom:2px solid #0b0b10">Amount</th></tr>' +
    rows + '</table>' +
    (r.notes ? '<p style="margin-top:16px"><b>Learner notes:</b> ' + esc_(r.notes) + '</p>' : '') +
    '<p style="margin-top:16px;color:#555;font-size:12px">This is the learner\'s preferred plan and is subject to confirmation by ' + esc_(s.org) + '.</p></div>';
}

/* ---------- Sheet helpers ---------- */

function getSettings_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEETS.settings);
  if (!sh) throw new Error('The sheet is not set up yet. Run setup() in the Apps Script editor first.');
  const map = {};
  sh.getDataRange().getValues().forEach(r => { if (r[0] !== '') map[String(r[0]).trim()] = r[1]; });
  const yes = v => /^(y|yes|true)$/i.test(String(v).trim());
  const freqs = String(map['Frequencies'] || 'Monthly').split(',').map(x => x.trim())
    .map(x => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase())
    .filter(x => ['Weekly', 'Fortnightly', 'Monthly'].indexOf(x) >= 0);
  return {
    org: String(map['Organisation name'] || 'CRIA QABA'),
    currency: String(map['Currency'] || 'AUD').trim().toUpperCase(),
    taxPct: Number(map['Tax %']) || 0,
    adminEmail: String(map['Admin email'] || '').trim() || Session.getEffectiveUser().getEmail(),
    frequencies: freqs.length ? freqs : ['Monthly'],
    emailLearner: yes(map['Email learner']),
    emailAdmin: yes(map['Email admin']),
    maxStartDays: Number(map['Latest first payment (days ahead)']) || 60
  };
}

function getCourses_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEETS.courses);
  if (!sh) throw new Error('The sheet is not set up yet. Run setup() in the Apps Script editor first.');
  return sh.getDataRange().getValues().slice(1)
    .filter(r => String(r[0]).trim() && !/^(n|no|false)$/i.test(String(r[5]).trim()))
    .map(r => ({
      name: String(r[0]).trim(),
      fee: Number(r[1]) || 0,
      reg: Number(r[2]) || 0,
      minDeposit: Number(r[3]) || 0,
      maxInstalments: Math.max(1, Math.floor(Number(r[4]) || 12))
    }));
}

/** Run once from the editor: creates the four tabs with headers, sample courses and settings. */
function setup() {
  const ss = SpreadsheetApp.getActive();
  const make = (name, headers, rows) => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
      if (rows && rows.length) sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
      sh.setFrozenRows(1);
    }
    return sh;
  };
  make(SHEETS.courses, COURSE_HEADERS, SAMPLE_COURSES);
  const st = ss.getSheetByName(SHEETS.settings) || ss.insertSheet(SHEETS.settings);
  if (st.getLastRow() === 0) {
    st.getRange(1, 1, DEFAULT_SETTINGS.length, 2).setValues(DEFAULT_SETTINGS);
    st.getRange(1, 1, DEFAULT_SETTINGS.length, 1).setFontWeight('bold');
    st.setColumnWidth(1, 260);
  }
  const subs = make(SHEETS.subs, SUB_HEADERS);
  subs.getRange('A:A').setNumberFormat('d mmm yyyy h:mm');
  subs.getRange('P:Q').setNumberFormat('d mmm yyyy');
  subs.getRange('G:O').setNumberFormat('#,##0.00');
  const inst = make(SHEETS.inst, INST_HEADERS);
  inst.getRange('F:F').setNumberFormat('d mmm yyyy');
  inst.getRange('I:I').setNumberFormat('d mmm yyyy');
  inst.getRange('G:G').setNumberFormat('#,##0.00');
  const blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
  ss.toast('Setup complete. Now edit the Courses and Settings tabs.');
}

/* ---------- Small utilities ---------- */

function clean_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }
function esc_(v) { return String(v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]); }
function startOfDay_(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function makeRef_() {
  const tz = Session.getScriptTimeZone();
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) s += abc.charAt(Math.floor(Math.random() * abc.length));
  return 'PP-' + Utilities.formatDate(new Date(), tz, 'yyMMdd') + '-' + s;
}
function money_(n, cur) {
  const sym = { AUD: '$', NZD: '$', USD: '$', CAD: '$', SGD: '$', GBP: '£', EUR: '€', INR: '₹' }[cur];
  const s = Number(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return sym ? sym + s : cur + ' ' + s;
}
