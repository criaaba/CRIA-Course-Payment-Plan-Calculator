# CRIA QABA Payment Plan Calculator

Learners request a payment plan, the accounts team approves it, and the learner is emailed their final plan.

1. **Learner sends a request.** On the web page, the learner picks a course and sets up their preferred plan (deposit, number of instalments, how often, start date), then clicks **Send payment plan request**. They get a "request received" email.
2. **Accounts team is notified.** They get an email with the request and a link to it in the Google Sheet. The request shows as **Pending** in the **Submissions** tab.
3. **Accounts reviews it.** In the sheet they can change the deposit, number of instalments, frequency or first due date, or add a discount, then click **Payment plans → Recalculate selected request** to update the totals.
4. **Accounts approves or declines** using the **Payment plans** menu:
   - **Approve:** the learner is emailed their final payment plan with a PDF, and each payment is added to the **Instalments** tab with a **Paid** tick box.
   - **Decline:** accounts types a reason, and the learner is emailed it.

## What's in this repository

| File | What it is |
| --- | --- |
| `apps-script/Code.gs` | The back end. Saves requests to the Google Sheet, checks the numbers, adds the accounts menu, sends the emails and PDF. |
| `apps-script/Index.html` | The front end. The page learners fill in. |
| `index.html` | A quick calculator for staff. Open it in any browser; it saves nothing. |

## The Google Sheet

- **Courses**: the courses learners can choose. Edit this to add, change or hide courses.
  Columns: Course, Course fee, Registration fee, Minimum deposit, Max instalments, Active (Yes/No).
- **Settings**: organisation name, currency, tax %, **accounts team email**, allowed frequencies (Weekly, Fortnightly, Monthly), whether to send emails, and how far ahead the first payment may be.
- **Submissions**: one row per request. **Status** is Pending, Approved or Declined. The green-shaded column headers (Discount, Deposit, Instalments, Frequency, First due, Accounts notes) are the ones accounts may edit before approving.
- **Instalments**: one row per payment of each approved plan, with **Paid** and **Paid on** columns for tracking.

The server works out every amount again from the Courses tab, so a learner can't change prices in their browser.

## Setting it up (about 10 minutes, once)

1. **Create the sheet.** Go to [sheets.new](https://sheets.new) and name the spreadsheet e.g. "CRIA QABA Payment Plans".
2. **Open the script editor.** In the sheet, click **Extensions → Apps Script**.
3. **Add the back end.** Delete everything in `Code.gs` in the editor. Paste in the whole contents of `apps-script/Code.gs` from this repository.
4. **Add the front end.** Click **+** next to *Files* → **HTML** and name it exactly `Index`. Delete what's in it and paste in the whole contents of `apps-script/Index.html`.
5. **Save** (the disk icon, or Ctrl/Cmd + S).
6. **Create the tabs.** In the function dropdown at the top, choose `setup` and click **Run**. Google asks for permission the first time: click **Review permissions**, choose your account, then **Advanced → Go to (project name) → Allow**. This lets the script use your sheet and send email.
7. **Fill in your details.** Back in the sheet, edit the **Courses** tab (replace the sample courses) and the **Settings** tab (put the accounts team's email in *Accounts team email*). Reload the sheet. A **Payment plans** menu appears next to *Help*.
8. **Give the accounts team access.** Click **Share** on the sheet and add the accounts team as **Editors**. The first time each person uses the Payment plans menu, Google asks them to allow it, as in step 6.
9. **Publish the learner page.** In the Apps Script editor click **Deploy → New deployment**, click the gear ⚙ → **Web app**, then set:
   - *Execute as*: **Me**
   - *Who has access*: **Anyone**

   Click **Deploy** and copy the **Web app URL**. That's the link you send to learners or put on your website.

### After changing the code later

Paste the new code in, save, then **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. The learner link stays the same.

You don't need to redeploy after editing the Courses or Settings tabs. Changes show up for the next learner who opens the page.

## Notes

- "Request received" and accounts notification emails are sent from the account that deployed the web app. Approval and decline emails are sent from the account of the accounts team member who clicks Approve or Decline. They show the organisation name as the sender name, and replies go to the accounts team email.
- Free Gmail accounts can send about 100 emails a day, Google Workspace accounts about 1,500.
- Tax (if set) applies to course fee − discount + registration fee.
- Instalments are equal; any leftover cents go on the last instalment. If a monthly first due date is the 29th–31st, shorter months use their last day.
- A plan can be approved again (e.g. after a correction) until any of its instalments is ticked as Paid.
