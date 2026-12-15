# CRIA Coursework Payment Plan Calculator

1. The learner opens the calculator page and chooses their course (ABAT, QASP-S or QBA), how to pay the coursework fee (monthly, semester or full) and their supervision. They see their fees in rupees, a timeline and a payment schedule straight away.
2. They click **Continue to send my request**. A **Google Form opens already filled in** with their details and plan. They check it and press **Submit**.
3. The answers land in a **Google Sheet**. The accounts team reviews each request there, marks it Approved or Declined, and emails the learner their plan.

## Setup (once)

### Step 1: Make the Google Form

Go to [forms.new](https://forms.new). Title it "CRIA Coursework Payment Plan Request". Add these questions **in this order**. All are **Short answer** unless marked *Paragraph*.

The learner fills in the first questions themselves. Make Full name and Email **Required**:

| # | Question | Filled in by |
| --- | --- | --- |
| 1 | Full name | Learner |
| 2 | Email | Learner |
| 3 | Phone | Learner |

The calculator fills in the rest:

| # | Question | Placeholder for step 2 |
| --- | --- | --- |
| 4 | Course | `COURSE` |
| 5 | Payment option | `PAYMENT` |
| 6 | Supervision arrangement | `SUPERVISION` |
| 7 | Supervision duration | `SUPDURATION` |
| 8 | Supervision start | `SUPSTART` |
| 9 | Total | `TOTAL` |
| 10 | Payment schedule (*Paragraph*) | `SCHEDULE` |

Optional: add a *Paragraph* question "Anything we should know?" for notes from the learner.

### Step 2: Get the pre-filled link and send it to me

1. In the form editor, click the **⋮** (three dots, top right) → **Get pre-filled link**.
2. Leave name, email and phone blank. For questions 4–10, type the placeholder word from the table above as the answer.
3. Click **Get link** → **Copy link**, and send the link to Claude, or paste it into `index.html` as `FORM_PREFILL_LINK`.

### Step 3: Connect the form to a Google Sheet

In the form, open the **Responses** tab → **Link to Sheets** → **Create a new spreadsheet**. In that sheet, add a column called **Status** (Pending / Approved / Declined) for the accounts team.

### Step 4: Put the calculator page online

The calculator is the single file `index.html`. The free way to host it is **GitHub Pages**:

1. GitHub Pages is free only for public repositories. Go to the repository's **Settings → General → Danger Zone → Change visibility → Public**. The code has no passwords or private data in it.
2. **Settings → Pages**: under *Branch* choose `main` and `/ (root)`, then click **Save**.
3. After a minute, the page is live at `https://prachicria.github.io/CRIA-QABA-Payment-Plan-Calculator/`. Send that link to learners or put it on your website.

## Changing courses and fees

Edit the `COURSES` list near the top of the script in `index.html`. Each course has its theory length, semester length, theory fee, supervision durations, monthly supervision fee and supervision start options. Set `FEES_ARE_SAMPLES` to `false` once the real fees are in.

## Advanced option (not needed)

`apps-script/` holds a fuller version built on Google Apps Script. It adds automatic approval emails with a PDF, an Approve/Decline menu in the sheet, and per-instalment Paid tracking. Its setup is more involved; see the comments at the top of `apps-script/Code.gs`.

## Accounts view (preparing the learner's PDF)

Learners can't download a PDF themselves: they submit a request, and CRIA sends the approved plan as a PDF.

Add `#accounts` to the end of the calculator link (for example `…/index.html#accounts`) to open the internal view (`#admin` also works):

1. Open the learner's request in the Google Sheet.
2. In the Sheet, click the learner's row number to select the whole row and copy it (Ctrl+C / ⌘C). In the accounts view, paste it into **Paste the Learner's Row From the Google Sheet** (Ctrl+V / ⌘V). The full name, email ID, cell number, course, supervision, start, timeline and payment plan fill in automatically; answers are matched by their text, so the column order doesn't matter. A message lists anything it couldn't find, and warns if the request's total doesn't match these choices. Check the choices, then add any agreed discount. If there is no request (for example a CRIA employee who hasn't used the calculator), choose **Enter Manually** and type the full name, email ID and cell number, then set the choices yourself.
3. Once the plan is approved, press **Download PDF** and email it to the learner.

**Discounts** reduce the coursework (theory) fee only; the registration fee and supervision stay the same. Guide buttons fill in the usual rates (Early Bird 5%, Pair Discount 10%, Group Discount for 3 or more 15%, CRIA Employee 30–60%); staff can still type any percentage from 0 to 60. An optional **Offer Valid Until** date can be added.

The PDF is stamped "Prepared by CRIA · Discount applied: …% (reason) · Valid until …" and lists the learner's full name, email ID and cell number. Tip: add **Discount** and **Status** columns to the Sheet to record what was approved.

The accounts view is hidden from learners but not secret: anyone who learns the link can open it.
