# CRIA QABA Payment Plan Calculator

Learners choose a course, set up their preferred payment plan (deposit, number of instalments, how often, start date) and submit it. Each submission is saved to a **Google Sheet** where you can track every learner's plan and tick off instalments as they're paid. The learner gets a confirmation email with their plan as a PDF, and you get a notification email.

## What's in this repository

| File | What it is |
| --- | --- |
| `apps-script/Code.gs` | The back end. Saves submissions to the Google Sheet, checks the numbers, sends the emails and PDF. |
| `apps-script/Index.html` | The front end. The page learners fill in. |
| `index.html` | A quick calculator for staff. Open it in any browser; it saves nothing. |

## How it works

The Google Sheet is the database. Once set up it has four tabs:

- **Courses**: the courses learners can choose. Edit this to add, change or hide courses.
  Columns: Course, Course fee, Registration fee, Minimum deposit, Max instalments, Active (Yes/No).
- **Settings**: organisation name, currency, tax %, admin email, allowed frequencies (Weekly, Fortnightly, Monthly), whether to send emails, and how far ahead the first payment may be.
- **Submissions**: one row per learner plan, with a **Status** column (starts as "New") for your own tracking.
- **Instalments**: one row per payment for every learner, with a **Paid** tick box and a **Paid on** column.

The server works out the amounts again from the Courses tab, so a learner can't change prices in their browser.

## Setting it up (about 10 minutes, once)

1. **Create the sheet.** Go to [sheets.new](https://sheets.new) and name the spreadsheet e.g. "CRIA QABA Payment Plans".
2. **Open the script editor.** In the sheet, click **Extensions → Apps Script**.
3. **Add the back end.** Delete everything in `Code.gs` in the editor. Paste in the whole contents of `apps-script/Code.gs` from this repository.
4. **Add the front end.** Click **+** next to *Files* → **HTML** and name it exactly `Index`. Delete what's in it and paste in the whole contents of `apps-script/Index.html`.
5. **Save** (the disk icon, or Ctrl/Cmd + S).
6. **Create the tabs.** In the function dropdown at the top, choose `setup` and click **Run**. Google asks for permission the first time: click **Review permissions**, choose your account, then **Advanced → Go to (project name) → Allow**. This lets the script use your sheet and send email from your account.
7. **Fill in your details.** Back in the sheet, edit the **Courses** tab (replace the sample courses) and the **Settings** tab (put your email in *Admin email*).
8. **Publish the page.** In the Apps Script editor click **Deploy → New deployment**, click the gear ⚙ → **Web app**, then set:
   - *Execute as*: **Me**
   - *Who has access*: **Anyone**

   Click **Deploy** and copy the **Web app URL**. That's the link you send to learners or put on your website.

### After changing the code later

Paste the new code in, save, then **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. The learner link stays the same.

You don't need to redeploy after editing the Courses or Settings tabs. Changes show up for the next learner who opens the page.

## Notes

- Emails are sent from the Google account that deployed the script. Free Gmail accounts can send about 100 emails a day, Google Workspace accounts about 1,500.
- Instalments are equal; any leftover cents go on the last instalment.
- If a monthly start date is the 29th–31st, shorter months use their last day.
