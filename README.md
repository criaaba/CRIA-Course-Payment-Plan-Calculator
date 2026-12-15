# CRIA Coursework Payment Plan Calculator

1. The learner opens the calculator page and chooses their course (ABAT, QASP-S or QBA), how to pay the coursework fee (monthly, semester or full) and their supervision. They see their fees in rupees, a timeline and a payment schedule straight away.
2. They click **Continue to send my request**. A **Google Form opens already filled in** with their details and plan. They check it and press **Submit**.
3. The answers land in a **Google Sheet**. The accounts team reviews each request there, marks it Approved or Declined, and emails the learner their plan.

## Setup (once)

### Step 1: Make the Google Form

Go to [forms.new](https://forms.new). Title it "CRIA Coursework Payment Plan Request". Add these 12 questions **in this order**, all of type **Short answer** except the two marked *Paragraph*:

| # | Question | Placeholder for step 2 |
| --- | --- | --- |
| 1 | Full name | `NAME` |
| 2 | Email | `EMAIL` |
| 3 | Phone | `PHONE` |
| 4 | Course | `COURSE` |
| 5 | Payment option | `PAYMENT` |
| 6 | Supervision arrangement | `SUPERVISION` |
| 7 | Supervision duration | `SUPDURATION` |
| 8 | Supervision start | `SUPSTART` |
| 9 | Theory start date | `THEORYSTART` |
| 10 | Total | `TOTAL` |
| 11 | Payment schedule (*Paragraph*) | `SCHEDULE` |
| 12 | Notes (*Paragraph*) | `NOTES` |

Optional: make Full name and Email **Required**.

### Step 2: Get the pre-filled link and send it to me

1. In the form editor, click the **⋮** (three dots, top right) → **Get pre-filled link**.
2. Type the placeholder word from the table above as each question's answer.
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
