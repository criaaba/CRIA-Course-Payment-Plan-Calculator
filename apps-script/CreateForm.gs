/**
 * CRIA Coursework Payment Plan Request: creates the Google Form, its response Sheet
 * and the pre-filled link the calculator needs. Run it once.
 *
 * How to use:
 *   1. Go to https://script.google.com and click "New project".
 *   2. Delete what is in the editor, paste this whole file, and click Save.
 *   3. Choose "createPaymentPlanForm" in the toolbar and click Run.
 *      Google asks for permission the first time: click Review permissions,
 *      choose your account, then Advanced > Go to project > Allow.
 *   4. When it finishes, open Google Drive. A Sheet called
 *      "CRIA Payment Plan Requests" has a "Setup links" tab with the form link,
 *      the Sheet link and the PRE-FILLED LINK. Copy the pre-filled link into the
 *      calculator (FORM_PREFILL_LINK in index.html), or send it to Claude.
 *      The same links are also shown under "Execution log".
 */
function createPaymentPlanForm() {
  const form = FormApp.create('CRIA Coursework Payment Plan Request');
  form.setDescription(
    'Your choices and payment summary from the CRIA Coursework Payment Plan Calculator are filled in below. ' +
    'Add your name, email and cell number, check the details and press Submit. ' +
    'Our accounts team will review your request and email you your approved payment plan as a PDF.');
  form.setConfirmationMessage(
    'Thank you! Your payment plan request has been sent to the CRIA accounts team. ' +
    'We will review it and email you your approved payment plan as a PDF.');
  form.setShowLinkToRespondAgain(false);
  form.setProgressBar(false);

  // Your details (typed in by the learner)
  form.addSectionHeaderItem().setTitle('Your Details');
  form.addTextItem().setTitle('Full name').setRequired(true);
  form.addTextItem().setTitle('Email').setRequired(true)
    .setValidation(FormApp.createTextValidation()
      .setHelpText('Please enter a valid email address.')
      .requireTextIsEmail()
      .build());
  form.addTextItem().setTitle('Cell number').setRequired(true);

  // Your payment plan (filled in by the calculator). The placeholder words build the pre-filled link.
  form.addSectionHeaderItem().setTitle('Your Payment Plan')
    .setHelpText('Filled in from the calculator. Please check these details but do not change them. ' +
                 'If something is wrong, go back to the calculator, change your choices and press Continue again.');
  const prefilled = [
    [form.addTextItem().setTitle('Course'), 'COURSE'],
    [form.addTextItem().setTitle('Payment plan'), 'PAYMENT'],
    [form.addTextItem().setTitle('Supervision arrangement'), 'SUPERVISION'],
    [form.addTextItem().setTitle('Supervision duration'), 'SUPDURATION'],
    [form.addTextItem().setTitle('Supervision start'), 'SUPSTART'],
    [form.addTextItem().setTitle('Total estimated course fees'), 'TOTAL'],
    [form.addParagraphTextItem().setTitle('Payment schedule'), 'SCHEDULE']
  ];

  form.addParagraphTextItem().setTitle('Anything we should know? (optional)');

  // Response Sheet, with columns for the accounts team.
  const ss = SpreadsheetApp.create('CRIA Payment Plan Requests');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  SpreadsheetApp.flush();
  Utilities.sleep(2000);
  const sheets = SpreadsheetApp.openById(ss.getId()).getSheets();
  const sheet = sheets.find(s => s.getFormUrl()) || sheets[0];
  sheets.forEach(s => { if (s.getSheetId() !== sheet.getSheetId() && s.getLastRow() === 0) ss.deleteSheet(s); });

  const first = sheet.getLastColumn() + 1;
  const extra = ['Status', 'Discount', 'Notes from accounts'];
  sheet.getRange(1, first, 1, extra.length).setValues([extra]).setFontWeight('bold').setBackground('#EFE7F8');
  sheet.getRange(2, first, 999, 1).setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInList(['Pending', 'Approved', 'Declined', 'Replaced'], true)
      .setAllowInvalid(false)
      .build());
  sheet.setFrozenRows(1);

  // Pre-filled link: each calculator answer is the placeholder word.
  let response = form.createResponse();
  prefilled.forEach(([item, word]) => {
    const it = item.getType() === FormApp.ItemType.PARAGRAPH_TEXT ? item.asParagraphTextItem() : item.asTextItem();
    response = response.withItemResponse(it.createResponse(word));
  });
  const prefillUrl = response.toPrefilledUrl();

  const links = [
    ['What', 'Link'],
    ['Form (learners fill this in)', form.getPublishedUrl()],
    ['Form editor', form.getEditUrl()],
    ['Responses Sheet', ss.getUrl()],
    ['PRE-FILLED LINK (put this in the calculator)', prefillUrl]
  ];
  const tab = ss.insertSheet('Setup links');
  tab.getRange(1, 1, links.length, 2).setValues(links);
  tab.getRange(1, 1, 1, 2).setFontWeight('bold');
  tab.setColumnWidth(1, 320);
  tab.setColumnWidth(2, 900);
  ss.setActiveSheet(sheet);

  links.slice(1).forEach(([what, url]) => Logger.log(what + ':\n' + url + '\n'));
}
