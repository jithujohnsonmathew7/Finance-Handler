# Finance Handler

Finance Handler is a static web app for institutes, churches, and other organisations. A member submits a bill, a finance head reviews it, and a reimbursement is recorded only after the money has actually been paid.

There is no application server and no database. Each institute is a folder in **that institute’s Google Drive**. The site only talks to Google. It can be hosted on GitHub Pages.

## What lives in Drive

Creating an institute adds a folder under `Finance Handler` in the signed-in Google account:

```
Institute name/
  institute.json          roles, categories, folder ids
  Expenses/               one JSON file per expense
  Receipts/2026/12 December/
  Reports/2026/           monthly and yearly Excel and CSV files
  Notifications/
  Audit/
```

A second institute, even one created by the same person, is a different folder. The app can only open folders the signed-in Google account can access. It will not copy a bill into another institute’s Drive, or into a fallback folder, if that institute’s folder cannot be written.

## Roles

| Role | How it is granted | What they can do |
| --- | --- | --- |
| Institute admin | The creator, or an admin invite | Manage people, settings, audit, and everything a finance head can do |
| Finance head | Admin invite | See every expense in the institute, review, reject, ask for information, record a payment, export reports |
| Accounts / viewer | Admin invite | See every expense, download bills and reports, and record a payment after a finance head has started the review |
| Member | Admin invite, or first visit after the folder is shared | Submit expenses, edit their own while they are pending review or waiting for information, and see only their own |
| Platform admin | Optional build-time email list | Treated as an institute admin on folders already shared with that Google account |

Finance heads can submit their own expenses. Recording a payment does not move money. Two finance heads cannot record a payment on the same expense at the same time: the first person to start a review holds it, and the other must choose **Take over review**. Saves use the Drive file version, so a conflicting update asks you to reload.

Rejected expenses stay in the record. The member can submit again, which creates a new expense. Rejected amounts are not counted as money the institute still owes. A partial payment is stored once; the remainder stays in the outstanding total, and a second payment cannot be added to the same expense.

## Images

JPG and PNG receipts may be resized so the long edge is at most 2600 pixels and saved as JPEG at quality 91. That is **lossy** compression. Small receipt text should remain readable, but it is not a lossless copy. PDFs are uploaded unchanged. Modest PNG screenshots and JPEGs that are already a reasonable size are stored as they are. When **Keep original images** is on (the default) and a file is actually recompressed, the original is uploaded next to it.

## Security limits

Google sign-in and Drive sharing are the real boundary. The app hides other people’s expenses from members, and it checks the action again before writing, but a person with **Editor** access to the folder can open the JSON files in Drive. Invite only people who should be able to see the institute’s bills. Do not put a client secret in the site. The OAuth client is a public web client; the access token stays in the browser tab.

## Run it locally

1. Create a Google Cloud project.
2. Configure the OAuth consent screen. Add the scopes for email, profile, and Google Drive (`https://www.googleapis.com/auth/drive`).
3. Enable the **Google Drive API**.
4. Create an OAuth client of type **Web application**.
5. Add authorised JavaScript origins:
   - `http://localhost:5173`
   - `https://YOUR_GITHUB_NAME.github.io` for GitHub Pages
6. While the consent screen is in **Testing**, add every person who will sign in as a test user. Drive is a sensitive scope, so an unverified app shows Google’s warning screen until you publish and verify it. A Google Workspace **Internal** app avoids that for users in the same organisation.
7. Copy `.env.example` to `.env` and set `VITE_GOOGLE_CLIENT_ID`. Optionally set `VITE_PLATFORM_ADMIN_EMAILS` to a comma-separated list.

```bash
npm install
npm test
npm run dev
```

Open `http://localhost:5173`. Sign in, create an institute, then invite people from **People**. That shares the Drive folder with them.

## GitHub Pages

1. In the repository settings, set **Secrets and variables → Actions**:
   - `VITE_GOOGLE_CLIENT_ID`
   - `VITE_PLATFORM_ADMIN_EMAILS` (optional)
2. Under **Pages**, set the source to **GitHub Actions**.
3. Push to `main`. The workflow in `.github/workflows/pages.yml` tests, builds, and deploys.
4. Add `https://YOUR_GITHUB_NAME.github.io` as an authorised JavaScript origin on the OAuth client. The path (`/Finance-Handler`) is not part of the origin.

The published site uses hash URLs (`/#/institutes`), so GitHub Pages does not need a server rewrite.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local site |
| `npm test` | Money, workflow, permissions, and spreadsheet tests |
| `npm run build` | Typecheck and production build in `dist` |

## Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_GOOGLE_CLIENT_ID` | Yes, to sign in | Public OAuth web client ID |
| `VITE_PLATFORM_ADMIN_EMAILS` | No | Comma-separated Google accounts that can administer every institute folder already shared with them |
