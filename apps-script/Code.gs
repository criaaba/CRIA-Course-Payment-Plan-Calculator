/**
 * CRIA QABA Payment Plan Calculator — back end (Google Apps Script).
 *
 * Flow:
 *   1. A learner submits a payment plan REQUEST from the web page.
 *      It is saved in the Submissions tab as "Pending", the learner gets a
 *      "request received" email and the accounts team gets a notification.
 *   2. The accounts team reviews the row in the sheet. They may change the
 *      deposit, number of instalments, frequency, first due date or add a discount,
 *      then use the "Payment plans" menu to Recalculate, Approve or Decline.
 *   3. On approval the learner is emailed their final plan (with a PDF) and one
 *      row per payment is added to the Instalments tab for tracking.
 *
 * Tabs of the Google Sheet this script is attached to:
 *   Courses      – courses and fees learners can choose (you edit this)
 *   Settings     – currency, tax, emails, payment frequencies (you edit this)
 *   Submissions  – one row per request (written by the app; accounts may edit the plan columns)
 *   Instalments  – one row per payment of approved plans, with a "Paid" tick box
 *
 * First time: run setup() once from the Apps Script editor, then deploy as a web app.
 */

const SHEETS = { courses: 'Courses', settings: 'Settings', subs: 'Submissions', inst: 'Instalments' };

const STATUS = { pending: 'Pending', approved: 'Approved', declined: 'Declined' };
const STATUS_COLOURS = { Pending: '#fff4ce', Approved: '#d7f5e6', Declined: '#fde2e1' };

const COURSE_HEADERS = ['Course', 'Course fee', 'Registration fee', 'Minimum deposit', 'Max instalments', 'Active'];

// Columns are found by header name, so you can move them or add your own columns.
const COL = {
  submitted: 'Submitted', ref: 'Reference', status: 'Status', name: 'Learner name', email: 'Email',
  phone: 'Phone', course: 'Course', fee: 'Course fee', reg: 'Registration fee', discount: 'Discount',
  tax: 'Tax', total: 'Total payable', deposit: 'Deposit', instalments: 'Instalments',
  frequency: 'Frequency', firstDue: 'First due', each: 'Each instalment', last: 'Last instalment',
  finalDue: 'Final due', learnerNotes: 'Learner notes', accountsNotes: 'Accounts notes',
  decidedBy: 'Decided by', decidedOn: 'Decided on'
};
const SUB_HEADERS = Object.keys(COL).map(k => COL[k]);
const INST_HEADERS = ['Reference', 'Learner name', 'Email', 'Course', 'Payment', 'Due date', 'Amount', 'Paid', 'Paid on', 'Notes'];
const FREQUENCIES = ['Weekly', 'Fortnightly', 'Monthly'];

const DEFAULT_SETTINGS = [
  ['Organisation name', 'CRIA QABA'],
  ['Currency', 'AUD'],
  ['Tax %', 0],
  ['Accounts team email', ''],
  ['Frequencies', 'Weekly, Fortnightly, Monthly'],
  ['Email learner', 'Yes'],
  ['Email accounts team', 'Yes'],
  ['Latest first payment (days ahead)', 60]
];

const SAMPLE_COURSES = [
  ['Course A (sample)', 3000, 150, 300, 6, 'Yes'],
  ['Course B (sample)', 4500, 150, 500, 9, 'Yes'],
  ['Course C (sample)', 6000, 150, 750, 12, 'Yes']
];

/* ======================= Web app (learners) ======================= */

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
    org: s.org, currency: s.currency, taxPct: s.taxPct, frequencies: s.frequencies, maxStartDays: s.maxStartDays,
    courses: getCourses_().map(c => ({
      name: c.name, fee: c.fee, reg: c.reg, minDeposit: c.minDeposit, maxInstalments: c.maxInstalments
    }))
  };
}

/**
 * Called by the page when the learner submits a request. Recalculates everything
 * on the server from the sheet's fees (never trusts amounts sent by the browser).
 */
function submitPlan(form) {
  form = form || {};
  if (form.website) throw new Error('Submission rejected.'); // spam trap field, hidden from people

  const name = clean_(form.name, 100);
  const email = clean_(form.email, 200).toLowerCase();
  const phone = clean_(form.phone, 40);
  const notes = clean_(form.notes, 1000);
  if (!name) throw new Error('Please enter your full name.');
  if (!isEmail_(email)) throw new Error('Please enter a valid email address.');

  const s = getSettings_();
  const course = getCourses_().find(c => c.name === form.course);
  if (!course) throw new Error('Please choose a course from the list.');

  const plan = calculatePlan({
    fee: course.fee, reg: course.reg, discount: 0, taxPct: s.taxPct,
    deposit: Number(form.deposit), instalments: Number(form.instalments),
    frequency: String(form.frequency || ''), start: String(form.start || '')
  });

  if (s.frequencies.indexOf(plan.frequency) < 0) throw new Error('Please choose a valid payment frequency.');
  if (plan.instalments < 1 || plan.instalments > course.maxInstalments) {
    throw new Error('This course allows 1 to ' + course.maxInstalments + ' instalments.');
  }
  if (plan.deposit < Math.min(course.minDeposit, plan.total)) {
    throw new Error('The minimum deposit for this course is ' + money_(course.minDeposit, s.currency) + '.');
  }
  if (Number(form.deposit) > plan.total) throw new Error('The deposit cannot be more than the total payable.');
  const today = startOfDay_(new Date());
  const first = plan.schedule[0].date;
  if (first < today) throw new Error('The first instalment date cannot be in the past.');
  if ((first - today) / 86400000 > s.maxStartDays) {
    throw new Error('The first instalment must be within ' + s.maxStartDays + ' days from today.');
  }

  const ref = makeRef_();
  const now = new Date();
  let rowNum;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_(SHEETS.subs);
    const cols = cols_(sh);
    const row = new Array(sh.getLastColumn()).fill('');
    const put = (key, v) => { if (cols[COL[key]] != null) row[cols[COL[key]]] = v; };
    put('submitted', now); put('ref', ref); put('status', STATUS.pending); put('name', name); put('email', email);
    put('phone', phone); put('course', course.name); put('learnerNotes', notes);
    writePlan_(put, plan);
    sh.appendRow(row);
    rowNum = sh.getLastRow();
    colourStatus_(sh, rowNum, cols, STATUS.pending);
  } finally {
    lock.releaseLock();
  }

  const rec = { ref, name, email, phone, course: course.name, learnerNotes: notes, plan, submitted: now };
  if (s.emailLearner) {
    MailApp.sendEmail({
      to: email,
      subject: 'We received your payment plan request (' + ref + ')',
      htmlBody: '<p>Hi ' + esc_(name) + ',</p><p>Thank you. We have received your payment plan request for <b>' +
        esc_(course.name) + '</b>. Our accounts team will review it and email you once it is approved.</p>' +
        '<p>This is the plan you requested. It is <b>not yet approved</b>:</p>' + planHtml_(rec, s, 'request'),
      name: s.org
    });
  }
  if (s.emailAccounts && s.accountsEmail) {
    MailApp.sendEmail({
      to: s.accountsEmail,
      subject: 'Payment plan request to review: ' + name + ' – ' + course.name + ' (' + ref + ')',
      htmlBody: '<p>A learner has requested a payment plan. To review it, <a href="' + rowUrl_(rowNum) +
        '">open the request in the sheet</a>, select its row, then use <b>Payment plans → Approve</b> or <b>Decline</b>.</p>' +
        planHtml_(rec, s, 'request'),
      replyTo: email,
      name: s.org + ' Payment Plans'
    });
  }

  return { ref, total: plan.total, each: plan.each, instalments: plan.instalments, frequency: plan.frequency, emailed: s.emailLearner };
}

/* ======================= Sheet menu (accounts team) ======================= */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Payment plans')
    .addItem('Recalculate selected request', 'recalculateSelected')
    .addItem('Approve selected request', 'approveSelected')
    .addItem('Decline selected request', 'declineSelected')
    .addSeparator()
    .addItem('Help', 'showHelp')
    .addToUi();
}

/** Updates the totals of the selected row after accounts edits deposit/instalments/etc. No emails. */
function recalculateSelected() {
  const ui = SpreadsheetApp.getUi();
  const sel = selectedRequest_();
  if (!sel) return;
  const plan = planFromRow_(sel);
  if (!plan) return;
  sel.write(p => writePlan_(p, plan));
  ui.alert('Recalculated ' + sel.v.ref + ':\n\n' + summary_(sel.v, plan, getSettings_()) +
    '\n\nNothing was sent. Use Approve when you are ready.');
}

function approveSelected() {
  const ui = SpreadsheetApp.getUi();
  const sel = selectedRequest_();
  if (!sel) return;
  const s = getSettings_();
  const v = sel.v;
  if (!isEmail_(v.email)) { ui.alert('The Email in this row is not a valid email address.'); return; }

  const inst = sheet_(SHEETS.inst);
  const existing = inst.getDataRange().getValues().slice(1).filter(r => r[0] === v.ref);
  if (existing.some(r => r[7] === true)) {
    ui.alert(v.ref + ' already has instalments ticked as Paid, so it cannot be approved again. Edit the Instalments tab directly instead.');
    return;
  }
  const plan = planFromRow_(sel);
  if (!plan) return;

  const again = v.status === STATUS.approved ? 'This request is ALREADY APPROVED. Approving again replaces its instalments and emails the learner the updated plan.\n\n' : '';
  const ok = ui.alert('Approve payment plan ' + v.ref + '?',
    again + summary_(v, plan, s) + '\n\n' +
    (s.emailLearner ? 'The learner will be emailed this plan with a PDF at ' + v.email + '.' : 'No email will be sent (Email learner is off in Settings).'),
    ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // Replace any earlier instalment rows for this reference.
    const all = inst.getDataRange().getValues();
    for (let r = all.length - 1; r >= 1; r--) if (all[r][0] === v.ref) inst.deleteRow(r + 1);

    const rows = [];
    if (plan.deposit > 0) rows.push([v.ref, v.name, v.email, v.course, 'Deposit', sheetDate_(new Date()), plan.deposit, false, '', '']);
    plan.schedule.forEach(p => rows.push([v.ref, v.name, v.email, v.course, p.label, sheetDate_(p.date), p.amount, false, '', '']));
    const r0 = inst.getLastRow() + 1;
    inst.getRange(r0, 1, rows.length, rows[0].length).setValues(rows);
    inst.getRange(r0, 8, rows.length, 1).insertCheckboxes();

    sel.write(p => {
      writePlan_(p, plan);
      p('status', STATUS.approved);
      p('decidedBy', Session.getActiveUser().getEmail() || 'Accounts');
      p('decidedOn', new Date());
    });
    colourStatus_(sel.sh, sel.row, sel.cols, STATUS.approved);
  } finally {
    lock.releaseLock();
  }

  if (s.emailLearner) {
    const rec = Object.assign({}, v, { plan, submitted: v.submitted instanceof Date ? v.submitted : new Date() });
    const html = planHtml_(rec, s, 'approved');
    MailApp.sendEmail({
      to: v.email,
      subject: 'Your ' + s.org + ' payment plan is approved (' + v.ref + ')',
      htmlBody: '<p>Hi ' + esc_(v.name) + ',</p><p>Good news: your payment plan for <b>' + esc_(v.course) +
        '</b> has been approved. Your payment details are below and attached as a PDF.</p>' +
        (v.accountsNotes ? '<p><b>Note from our accounts team:</b> ' + esc_(v.accountsNotes) + '</p>' : '') + html,
      attachments: [pdf_(html, s.org + ' payment plan ' + v.ref + '.pdf')],
      replyTo: s.accountsEmail || undefined,
      name: s.org
    });
  }
  SpreadsheetApp.getActive().toast(v.ref + ' approved' + (s.emailLearner ? ' and emailed to ' + v.email : '') + '.', 'Payment plans', 8);
}

function declineSelected() {
  const ui = SpreadsheetApp.getUi();
  const sel = selectedRequest_();
  if (!sel) return;
  const s = getSettings_();
  const v = sel.v;
  if (v.status === STATUS.approved) {
    ui.alert(v.ref + ' is already approved. To cancel it, change its Status and remove its rows from the Instalments tab by hand.');
    return;
  }
  const res = ui.prompt('Decline payment plan ' + v.ref + '?',
    'Learner: ' + v.name + ' (' + v.course + ')\n\nReason for the learner (optional, included in the email):',
    ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const reason = clean_(res.getResponseText(), 1000);

  sel.write(p => {
    p('status', STATUS.declined);
    p('decidedBy', Session.getActiveUser().getEmail() || 'Accounts');
    p('decidedOn', new Date());
    if (reason) p('accountsNotes', reason);
  });
  colourStatus_(sel.sh, sel.row, sel.cols, STATUS.declined);

  if (s.emailLearner && isEmail_(v.email)) {
    MailApp.sendEmail({
      to: v.email,
      subject: 'About your ' + s.org + ' payment plan request (' + v.ref + ')',
      htmlBody: '<p>Hi ' + esc_(v.name) + ',</p><p>Thank you for your payment plan request for <b>' + esc_(v.course) +
        '</b>. Unfortunately we are not able to approve it as requested.</p>' +
        (reason ? '<p><b>Reason:</b> ' + esc_(reason) + '</p>' : '') +
        '<p>Please reply to this email or submit a new request and our accounts team will be happy to help.</p>',
      replyTo: s.accountsEmail || undefined,
      name: s.org
    });
  }
  SpreadsheetApp.getActive().toast(v.ref + ' declined' + (s.emailLearner ? ' and the learner was emailed' : '') + '.', 'Payment plans', 8);
}

function showHelp() {
  SpreadsheetApp.getUi().alert('Payment plans – how to review a request',
    '1. Go to the Submissions tab and click any cell in the request\'s row.\n' +
    '2. If needed, change Deposit, Instalments, Frequency, First due or Discount in that row, ' +
    'then use Payment plans → Recalculate selected request to update the totals.\n' +
    '3. Use Payment plans → Approve selected request. The learner is emailed their plan with a PDF, ' +
    'and the payments appear in the Instalments tab.\n' +
    '   Or use Decline selected request and give a reason.\n\n' +
    'Track payments by ticking Paid in the Instalments tab.',
    SpreadsheetApp.getUi().ButtonSet.OK);
}

/* ======================= Calculation ======================= */

/**
 * Works in cents to avoid rounding errors. Discount comes off the course fee;
 * tax applies to (course fee − discount + registration fee). Instalments are equal;
 * leftover cents go on the last one. Returns amounts in dollars.
 */
function calculatePlan(o) {
  const c = x => Math.round((Number(x) || 0) * 100);
  const fee = c(o.fee), reg = c(o.reg);
  const discount = Math.max(0, Math.min(c(o.discount), fee));
  const net = fee - discount + reg;
  const tax = Math.round(net * (Number(o.taxPct) || 0) / 100);
  const total = net + tax;
  const deposit = Math.max(0, Math.min(c(o.deposit), total));
  const rest = total - deposit;
  const n = Math.max(1, Math.floor(Number(o.instalments) || 1));
  const each = Math.floor(rest / n);
  const lastAmt = rest - each * (n - 1);

  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(o.start || '');
  if (!m) throw new Error('Please choose the date of the first instalment.');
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
    fee: fee / 100, reg: reg / 100, discount: discount / 100, tax: tax / 100, total: total / 100,
    deposit: deposit / 100, rest: rest / 100, instalments: n, frequency: o.frequency,
    each: each / 100, last: lastAmt / 100, schedule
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

/** Writes the calculated plan columns of a Submissions row through a put(key, value) function. */
function writePlan_(put, plan) {
  put('fee', plan.fee); put('reg', plan.reg); put('discount', plan.discount); put('tax', plan.tax);
  put('total', plan.total); put('deposit', plan.deposit); put('instalments', plan.instalments);
  put('frequency', plan.frequency); put('firstDue', sheetDate_(plan.schedule[0].date));
  put('each', plan.each); put('last', plan.last);
  put('finalDue', sheetDate_(plan.schedule[plan.schedule.length - 1].date));
}

/** Reads the (possibly edited) plan columns of a selected row and recalculates. Shows an alert and returns null if invalid. */
function planFromRow_(sel) {
  const ui = SpreadsheetApp.getUi();
  const v = sel.v, s = getSettings_();
  const freq = String(v.frequency || '').trim();
  const f = FREQUENCIES.find(x => x.toLowerCase() === freq.toLowerCase());
  if (!f) { ui.alert('Frequency must be Weekly, Fortnightly or Monthly.'); return null; }
  const n = Number(v.instalments);
  if (!(n >= 1 && n <= 120 && Math.floor(n) === n)) { ui.alert('Instalments must be a whole number from 1 to 120.'); return null; }
  const start = cellYmd_(v.firstDue);
  if (!start) { ui.alert('First due must be a date.'); return null; }
  try {
    const plan = calculatePlan({
      fee: v.fee, reg: v.reg, discount: v.discount, taxPct: s.taxPct,
      deposit: v.deposit, instalments: n, frequency: f, start
    });
    if (Number(v.deposit) > plan.total) { ui.alert('The deposit is more than the total payable.'); return null; }
    return plan;
  } catch (e) {
    ui.alert(e.message);
    return null;
  }
}

/* ======================= Emails & PDF ======================= */

function pdf_(html, name) {
  return Utilities.newBlob(html, 'text/html', 'plan.html').getAs('application/pdf').setName(name);
}

/** kind: 'request' (not yet approved) or 'approved'. */
function planHtml_(r, s, kind) {
  const p = r.plan, cur = s.currency;
  const tz = Session.getScriptTimeZone();
  const d = x => Utilities.formatDate(x, tz, 'd MMM yyyy');
  const row = (a, b) => '<tr><td style="padding:6px 16px 6px 0;color:#555">' + a + '</td><td style="padding:6px 0;text-align:right"><b>' + b + '</b></td></tr>';
  const td = 'padding:6px 8px;border-bottom:1px solid #ddd';
  const th = 'padding:6px 8px;border-bottom:2px solid #0b0b10';
  let rows = '';
  if (p.deposit > 0) rows += '<tr><td style="' + td + '">Deposit</td><td style="' + td + '">' + (kind === 'approved' ? 'Due now' : 'On enrolment') + '</td><td style="' + td + ';text-align:right">' + money_(p.deposit, cur) + '</td></tr>';
  p.schedule.forEach(x => {
    rows += '<tr><td style="' + td + '">' + x.label + '</td><td style="' + td + '">' + d(x.date) + '</td><td style="' + td + ';text-align:right">' + money_(x.amount, cur) + '</td></tr>';
  });
  const approved = kind === 'approved';
  return '<div style="font-family:Arial,sans-serif;color:#0b0b10;max-width:640px">' +
    '<h2 style="margin:0 0 4px">' + esc_(s.org) + (approved ? ' Payment Plan' : ' Payment Plan Request') + '</h2>' +
    '<p style="margin:0 0 16px;color:#555">Reference ' + esc_(r.ref) + ' · ' +
    (approved ? 'approved ' + d(new Date()) : 'requested ' + d(r.submitted)) + '</p>' +
    '<table style="border-collapse:collapse;margin-bottom:16px">' +
    row('Learner', esc_(r.name)) + row('Email', esc_(r.email)) + (r.phone ? row('Phone', esc_(r.phone)) : '') +
    row('Course', esc_(r.course)) + row('Course fee', money_(p.fee, cur)) +
    (p.discount ? row('Discount', '−' + money_(p.discount, cur)) : '') +
    (p.reg ? row('Registration fee', money_(p.reg, cur)) : '') + (p.tax ? row('Tax', money_(p.tax, cur)) : '') +
    row('Total payable', money_(p.total, cur)) + row('Deposit', money_(p.deposit, cur)) +
    row('Instalments', p.instalments + ' × ' + String(p.frequency).toLowerCase()) + '</table>' +
    '<div style="background:' + (approved ? '#00a862' : '#5b6168') + ';color:#fff;padding:14px 16px;border-radius:8px;margin-bottom:16px">' +
    (approved ? 'Each instalment' : 'Requested instalment') + ': <b style="font-size:20px">' + money_(p.each, cur) + '</b>' +
    (p.last !== p.each ? ' (last one ' + money_(p.last, cur) + ')' : '') + '</div>' +
    '<table style="border-collapse:collapse;width:100%"><tr><th style="text-align:left;' + th + '">Payment</th><th style="text-align:left;' + th + '">Due date</th><th style="text-align:right;' + th + '">Amount</th></tr>' +
    rows + '</table>' +
    (r.learnerNotes ? '<p style="margin-top:16px"><b>Learner notes:</b> ' + esc_(r.learnerNotes) + '</p>' : '') +
    '<p style="margin-top:16px;color:#555;font-size:12px">' +
    (approved ? 'Approved by the ' + esc_(s.org) + ' accounts team.' : 'This is a request only and is not yet approved by the ' + esc_(s.org) + ' accounts team.') +
    '</p></div>';
}

function summary_(v, plan, s) {
  const cur = s.currency;
  return v.name + ' – ' + v.course + '\n' +
    'Total payable: ' + money_(plan.total, cur) + (plan.discount ? ' (after ' + money_(plan.discount, cur) + ' discount)' : '') + '\n' +
    'Deposit: ' + money_(plan.deposit, cur) + '\n' +
    plan.instalments + ' ' + plan.frequency.toLowerCase() + ' instalments of ' + money_(plan.each, cur) +
    (plan.last !== plan.each ? ' (last ' + money_(plan.last, cur) + ')' : '') + '\n' +
    'First due ' + Utilities.formatDate(plan.schedule[0].date, Session.getScriptTimeZone(), 'd MMM yyyy');
}

/* ======================= Sheet helpers ======================= */

function sheet_(name) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) throw new Error('The "' + name + '" tab is missing. Run setup() in the Apps Script editor first.');
  return sh;
}

/** Header name → zero-based column index. */
function cols_(sh) {
  const out = {};
  sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].forEach((h, i) => { if (h !== '') out[String(h).trim()] = i; });
  return out;
}

/** The request row the accounts user has selected in the Submissions tab, or null (after an alert). */
function selectedRequest_() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getActiveSheet();
  if (sh.getName() !== SHEETS.subs) { ui.alert('Go to the Submissions tab and click a cell in the request\'s row first.'); return null; }
  const range = ss.getActiveRange();
  if (!range || range.getRow() < 2 || range.getNumRows() !== 1) { ui.alert('Click a single cell in the request\'s row (not the header) first.'); return null; }
  const row = range.getRow();
  const cols = cols_(sh);
  const missing = SUB_HEADERS.filter(h => cols[h] == null);
  if (missing.length) { ui.alert('These column headers are missing from Submissions: ' + missing.join(', ')); return null; }
  const vals = sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0];
  const v = {};
  Object.keys(COL).forEach(k => { v[k] = vals[cols[COL[k]]]; });
  if (!v.ref) { ui.alert('That row has no Reference. Pick a request row.'); return null; }
  return {
    sh, row, cols, v,
    write(fn) {
      const cur = sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0];
      fn((key, val) => { cur[cols[COL[key]]] = val; });
      sh.getRange(row, 1, 1, cur.length).setValues([cur]);
    }
  };
}

function colourStatus_(sh, row, cols, status) {
  if (cols[COL.status] == null) return;
  sh.getRange(row, cols[COL.status] + 1).setBackground(STATUS_COLOURS[status] || null).setFontWeight('bold');
}

function rowUrl_(row) {
  const ss = SpreadsheetApp.getActive();
  return ss.getUrl() + '#gid=' + ss.getSheetByName(SHEETS.subs).getSheetId() + '&range=A' + row;
}

/** A date as yyyy-mm-dd text, which Sheets stores as a date in the sheet's own time zone. */
function sheetDate_(d) { return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd'); }

/** A date cell (read in the sheet's time zone) or yyyy-mm-dd text → 'yyyy-mm-dd', else ''. */
function cellYmd_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(v).trim());
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : '';
}

function getSettings_() {
  const map = {};
  sheet_(SHEETS.settings).getDataRange().getValues().forEach(r => { if (r[0] !== '') map[String(r[0]).trim()] = r[1]; });
  const yes = v => /^(y|yes|true)$/i.test(String(v).trim());
  const freqs = String(map['Frequencies'] || 'Monthly').split(',').map(x => x.trim())
    .map(x => FREQUENCIES.find(f => f.toLowerCase() === x.toLowerCase())).filter(Boolean);
  const accounts = String(map['Accounts team email'] || map['Admin email'] || '').trim();
  return {
    org: String(map['Organisation name'] || 'CRIA QABA'),
    currency: String(map['Currency'] || 'AUD').trim().toUpperCase(),
    taxPct: Number(map['Tax %']) || 0,
    accountsEmail: accounts || Session.getEffectiveUser().getEmail(),
    frequencies: freqs.length ? freqs : ['Monthly'],
    emailLearner: yes(map['Email learner']),
    emailAccounts: yes(map['Email accounts team'] != null ? map['Email accounts team'] : map['Email admin']),
    maxStartDays: Number(map['Latest first payment (days ahead)']) || 60
  };
}

function getCourses_() {
  return sheet_(SHEETS.courses).getDataRange().getValues().slice(1)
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
  const c = cols_(subs);
  const col = h => subs.getRange(2, c[h] + 1, subs.getMaxRows() - 1, 1);
  col(COL.submitted).setNumberFormat('d mmm yyyy h:mm');
  col(COL.decidedOn).setNumberFormat('d mmm yyyy h:mm');
  [COL.firstDue, COL.finalDue].forEach(h => col(h).setNumberFormat('d mmm yyyy'));
  [COL.fee, COL.reg, COL.discount, COL.tax, COL.total, COL.deposit, COL.each, COL.last].forEach(h => col(h).setNumberFormat('#,##0.00'));
  col(COL.frequency).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(FREQUENCIES, true).build());
  // Shade the columns accounts may edit before approving.
  [COL.discount, COL.deposit, COL.instalments, COL.frequency, COL.firstDue, COL.accountsNotes]
    .forEach(h => subs.getRange(1, c[h] + 1).setBackground('#eafaf2'));

  const inst = make(SHEETS.inst, INST_HEADERS);
  inst.getRange('F:F').setNumberFormat('d mmm yyyy');
  inst.getRange('I:I').setNumberFormat('d mmm yyyy');
  inst.getRange('G:G').setNumberFormat('#,##0.00');

  const blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
  onOpen();
  ss.toast('Setup complete. Edit the Courses and Settings tabs next.');
}

/* ======================= Small utilities ======================= */

function isEmail_(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '')); }
function clean_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }
function esc_(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]); }
function startOfDay_(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function makeRef_() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) s += abc.charAt(Math.floor(Math.random() * abc.length));
  return 'PP-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyMMdd') + '-' + s;
}
function money_(n, cur) {
  const sym = { AUD: '$', NZD: '$', USD: '$', CAD: '$', SGD: '$', GBP: '£', EUR: '€', INR: '₹' }[cur];
  const s = Number(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return sym ? sym + s : cur + ' ' + s;
}
