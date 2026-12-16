# CRIA Coursework Payment Plan Calculator

1. The learner opens the calculator page and chooses their course (ABAT, QASP-S or QBA), how to pay the coursework fee (monthly, semester or full) and their supervision. They see their fees in rupees, a timeline and a payment schedule straight away.
2. They click **Continue to the Request Form**. A **Google Form opens already filled in** with their details and plan. They check it and press **Submit**.
3. The answers land in a **Google Sheet**. The accounts team reviews each request there, marks it Approved or Declined, and emails the learner their plan.

## Setup (once)

### Steps 1–3: Make the Google Form and Sheet (one click)

The script `apps-script/CreateForm.gs` builds the form, the response Sheet and the pre-filled link for you:

1. Go to [script.google.com](https://script.google.com) and click **New project**.
2. Delete what is in the editor, paste the whole of `apps-script/CreateForm.gs`, and click **Save** (the disk icon).
3. In the toolbar, make sure **createPaymentPlanForm** is selected, then click **Run**.
4. Google asks for permission the first time: **Review permissions** → choose your account → **Advanced** → **Go to Untitled project (unsafe)** → **Allow**. ("Unsafe" only means Google hasn't reviewed your own script.)
5. When the log says *Execution completed*, open Google Drive. You'll find:
   - the form **CRIA Coursework Payment Plan Request**
   - the Sheet **CRIA Payment Plan Requests**, with **Status** (Pending / Approved / Declined / Replaced), **Discount** and **Notes from accounts** columns for the accounts team, and a **Setup links** tab
6. In the Setup links tab, copy the **PRE-FILLED LINK** and send it to Claude, or paste it into `index.html` as `FORM_PREFILL_LINK`.

What the form asks:

| # | Question | Filled in by |
| --- | --- | --- |
| 1 | Full name (required) | Learner |
| 2 | Email (required, checked) | Learner |
| 3 | Cell number (required) | Learner |
| 4 | Course | Calculator (`COURSE`) |
| 5 | Payment plan | Calculator (`PAYMENT`) |
| 6 | Supervision arrangement | Calculator (`SUPERVISION`) |
| 7 | Supervision duration | Calculator (`SUPDURATION`) |
| 8 | Supervision start | Calculator (`SUPSTART`) |
| 9 | Total estimated course fees | Calculator (`TOTAL`) |
| 10 | Payment schedule (*Paragraph*) | Calculator (`SCHEDULE`) |
| 11 | Anything we should know? (optional, *Paragraph*) | Learner |
| 12 | Are you a current CRIA employee? (*Multiple choice*, required; options exactly `Yes, Less Than 6 Months`, `Yes, 6 Months or More` and `No`) | Calculator (pick a Yes option when making the pre-filled link) |

You can change the form's wording, colours and header image afterwards in the form editor. Don't change the questions' order or type, and if you add questions, add them at the end.

<details><summary>Making the form by hand instead</summary>

Create the questions above at [forms.new](https://forms.new) (all *Short answer* unless marked *Paragraph*). Then click **⋮ → Get pre-filled link**, leave questions 1–3 and 11 blank, type the placeholder word (for example `COURSE`) as the answer to questions 4–10, and click **Get link → Copy link**. Finally, in **Responses → Link to Sheets**, create a new spreadsheet and add **Status** and **Discount** columns.

</details>

### Step 4: Put the calculator page online

The calculator is the single file `index.html`. The free way to host it is **GitHub Pages**:

1. GitHub Pages is free only for public repositories. Go to the repository's **Settings → General → Danger Zone → Change visibility → Public**. The code has no passwords or private data in it.
2. **Settings → Pages**: under *Branch* choose `main` and `/ (root)`, then click **Save**.
3. After a minute, the page is live at `https://criaaba.github.io/CRIA-Course-Payment-Plan-Calculator/`. Send that link to learners or put it on your website.

## Changing courses and fees

Edit the `COURSES` list near the top of the script in `index.html`. Each course has its theory length, semester length, theory fee, supervision durations, monthly supervision fee and supervision start options. Set `FEES_ARE_SAMPLES` to `false` once the real fees are in.

## Advanced option (not needed)

`apps-script/` holds a fuller version built on Google Apps Script. It adds automatic approval emails with a PDF, an Approve/Decline menu in the sheet, and per-instalment Paid tracking. Its setup is more involved; see the comments at the top of `apps-script/Code.gs`.

## Accounts view (preparing the learner's PDF)

Learners can't download a PDF themselves: they submit a request, and CRIA sends the approved plan as a PDF.

Add `#accounts` to the end of the calculator link (for example `…/index.html#accounts`) to open the internal view (`#admin` also works):

1. Open the learner's request in the Google Sheet.
2. In the Sheet, click the learner's row number to select the whole row and copy it (Ctrl+C / ⌘C). In the accounts view, paste it into **Paste the Learner's Row From the Google Sheet** (Ctrl+V / ⌘V). The full name, email ID, cell number, course, supervision, start, timeline and payment plan fill in automatically; answers are matched by their text, so the column order doesn't matter. Each field filled from the row gets a green tick (the tick goes if you change that field by hand), and a green message confirms when everything was found. Anything it couldn't find gets an amber outline and is listed in an amber message, which also warns if the request's total doesn't match these choices. Check the choices, then add any agreed discount. If there is no request (for example a CRIA employee who hasn't used the calculator), choose **Enter Manually** and type the full name, email ID and cell number, then set the choices yourself.
3. Once the plan is approved, press **Download PDF**, then **Copy Email**. Copy Email copies a ready-written message for the learner (with their plan at a glance) and shows the To and Subject to copy too. Paste them into a new email, attach the PDF and send. The wording can be edited before copying, and changed for good in `index.html` (search for "buildEmail"). Pasting a new learner's row clears the last learner's discount. To start the next learner from a blank page, click **Clear for Next Learner** at the top of the accounts view.

**Supervision Discount** (accounts only) reduces CRIA supervision fees: type a % (100% makes it free) and a reason. ABAT supervision is free for CRIA employees, so it is set to 100% automatically when a CRIA employee's ABAT row is pasted (Accounts can change it).

**Registration Fee Concession** (accounts only): when Accounts has agreed the learner pays the registration fee in two parts, enter the amount paid at enrolment and the month the balance is due. The total stays the same; the schedule, PDF and email show the split.

**Discounts** reduce the coursework (theory) fee only; the registration fee and supervision stay the same. Guide buttons fill in the usual rates (Early Bird 5%, Pair Discount 10%, Group Discount for 3 or more 15%, CRIA Employee 30–60%); staff can still type any percentage from 0 to 60. An optional **Offer Valid Until** date can be added.

Set **Payment Cycle Starts**, the month and year of the first instalment (Month 1). It is required: **Download PDF** won't open until it is set, so the schedule and PDF show calendar months (for example Mar 2027) instead of Month 1, 2, 3. Page 1 of the PDF shows the summary with the grouped schedule; page 2 is a **Monthly Payment Calendar** listing every payment as a checklist (tick box, month, amounts and a Date Paid column). The PDF is titled **Approved Payment Plan**, shows the fee summary (coursework fee with any discount, supervision fees, total course fees), the schedule, how the plan works, what's not included and a **How to Pay** section, with page numbers. Edit the How to Pay wording in `index.html` (search for "How to Pay").

The PDF is stamped "Prepared by CRIA · Discount applied: …% (reason) · Valid until …" and lists the learner's full name, email ID and cell number. Tip: add **Discount** and **Status** columns to the Sheet to record what was approved.

The accounts view is hidden from learners but not secret: anyone who learns the link can open it.
