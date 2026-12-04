# Vacation days — Unique Courier Service

This is a private website for Unique Courier Service in Houston, Texas. Managers sign in and look up vacation days for Houston or Dallas. The two offices are always separate lists.

Javier Ortega is the owner. He is the only person who can add managers, turn a manager off, or set a new password. There is no sign-up page.

The starting records are the Excel files in the `data` folder:

- `data/vacation_record.xlsx` — Houston
- `data/vacation_record_dallas.xlsx` — Dallas

Former employees are not shown. Each office list comes from that workbook's Summary sheet. The days missed, and the pay date for each day, come from the Log sheet.

## What you will set up

The site runs on Cloudflare (the account you already have). Employee records and passwords are stored in a Cloudflare D1 database. Passwords are scrambled before they are saved. Sign-in uses a secure cookie.

You will create three secrets:

| Name | What it is |
| --- | --- |
| `ADMIN_PASSWORD` | Javier's first password. At least 8 characters. Used only the first time his account is created. |
| `SESSION_SECRET` | A long random string (at least 32 characters) that protects sign-in cookies. |
| `SYNC_TOKEN` | A long random string the weekly Excel update uses. Anyone with this token can replace the vacation records. Do not share it. |

Javier's email is `javier@unique-cs.com` unless you set `ADMIN_EMAIL`. His name is Javier Ortega unless you set `ADMIN_NAME`. You do not have to set those two.

Changing `ADMIN_PASSWORD` later does **not** change the password of an account that already exists. To change Javier's password, sign in and use **Change my password** on the Managers page.

## Put the site on Cloudflare

Do these steps in order. The commands are safe to copy. You run them on a computer, in the project folder (the folder that contains this README).

### 1. Install Node.js, once

Go to [https://nodejs.org](https://nodejs.org) and install the LTS version. This is a free tool. You only do this once on that computer.

### 2. Open a terminal in this folder

- **Windows:** open the project folder in File Explorer. Click the address bar, type `cmd`, and press Enter.
- **Mac:** open Terminal. Type `cd ` (with a space), drag the project folder onto the window, and press Enter.

### 3. Install the site's files

```bash
npm install
```

### 4. Sign in to Cloudflare

```bash
npx wrangler login
```

A browser window opens. Sign in to Cloudflare and click Allow.

### 5. Create the database

```bash
npx wrangler d1 create unique-vacation
```

Cloudflare prints a block that looks like this:

```toml
[[d1_databases]]
binding = "DB"
database_name = "unique-vacation"
database_id = "a1b2c3d4-...."
```

Open `wrangler.toml` in this folder. Replace the line that starts with `database_id = ` with the `database_id` line Cloudflare printed. Leave the name `DB` as it is. The site looks for a database binding named `DB`.

Save the file.

### 6. Create the tables

```bash
npm run db:migrate
```

This runs the SQL file in `migrations` on the Cloudflare database.

### 7. Set the three secrets

The terminal will ask you to paste each value and press Enter. Nothing is printed while you paste a secret. That is normal.

```bash
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put SESSION_SECRET
npx wrangler secret put SYNC_TOKEN
```

Pick a real password for `ADMIN_PASSWORD`. For the other two, use a long jumble of letters and numbers. A password manager can generate them. Write the sync token down somewhere safe. You need it for the weekly update.

**You can set the same secrets in the dashboard instead.** After the site is deployed:

1. Open [https://dash.cloudflare.com](https://dash.cloudflare.com).
2. Go to **Workers & Pages**.
3. Click **unique-vacation**.
4. Open **Settings**, then **Variables and Secrets**.
5. Click **Add**. Choose **Secret** (not plain text).
6. Type the name, paste the value, and save.
7. Add all three secrets. Deploy again if Cloudflare asks you to.

### 8. Publish the site

```bash
npx wrangler deploy
```

When it finishes, it prints a web address that ends in `.workers.dev`. That is the site. Copy it.

### 9. Load the employee records

```bash
npm run seed
```

This reads the two Excel files in `data` and loads Houston and Dallas. You can run it again later. It replaces the vacation lists and does not touch manager accounts.

### 10. Sign in

Open the `.workers.dev` address.

- Email: `javier@unique-cs.com`
- Password: the `ADMIN_PASSWORD` you chose

You should see the Houston list, a **Dallas** button, and a **Managers** button.

## Add a manager

1. Click **Managers**.
2. Type the person's name, email, and a password. The password box stays visible so you can read it to them.
3. Check **Houston**, **Dallas**, or both.
4. Click **Save manager**.
5. Tell them the website address, their email, and the password.

A manager can only see the offices you checked. They cannot change records or add other people.

- **Turn off access** stops that person from signing in. Their old sign-in stops working right away. **Turn on access** lets them in again.
- **Save new password** replaces their password. Tell them the new one.

## How the lists work

- Houston and Dallas are two buttons at the top. One tap switches office. A manager who only has one office does not see the other button.
- The list is alphabetical by last name.
- **0 left** is a red label with white text. **1 left** is a yellow label with black text. The words are always there, so color is not the only signal.
- **Only 0 or 1 days left** filters the list. The search box finds a name as you type.
- Tap a name to see the days missed this vacation year and the pay date for each day.
- **Last updated** is the time the records were last loaded, in Central Time.

Vacation year: from the hire month to the same month next year. Some people use January 1 to December 31 instead (year type Calendar). 5 days for the first 3 years. 10 days after 3 full years. No carryover.

## Weekly automatic update

An assistant keeps the same two Excel files up to date. When the files change, it sends them to the site. You do not upload anything by hand.

Run this from the folder that contains the Excel files. Replace the two placeholders first:

- `https://unique-vacation.<your-subdomain>.workers.dev` — the address from `npx wrangler deploy`. Keep `/api/sync` at the end.
- `YOUR_SYNC_TOKEN` — the `SYNC_TOKEN` secret.

```bash
curl -X POST "https://unique-vacation.<your-subdomain>.workers.dev/api/sync" \
  -H "Authorization: Bearer YOUR_SYNC_TOKEN" \
  -F "houston=@vacation_record.xlsx" \
  -F "dallas=@vacation_record_dallas.xlsx"
```

You can send one office by itself:

```bash
curl -X POST "https://unique-vacation.<your-subdomain>.workers.dev/api/sync" \
  -H "Authorization: Bearer YOUR_SYNC_TOKEN" \
  -F "houston=@vacation_record.xlsx"
```

Use `dallas` instead of `houston` for the Dallas file. The field name must be `houston` or `dallas`.

A successful reply looks like this:

```json
{"ok":true,"updated":[{"office":"houston","employees":68},{"office":"dallas","employees":7}]}
```

The numbers are how many active employees were loaded. If a file is not a real vacation workbook, the reply is an error and the lists already on the site stay as they are.

On Windows, the same command works in Command Prompt. On a Mac, it works in Terminal.

If the automatic update does not run, sign in as Javier, open **Managers**, and use **Update the Excel files yourself** at the bottom of the page.

## Try it on your own computer

This does not publish anything. It uses a database on your computer.

1. Copy `.dev.vars.example` to `.dev.vars`.
2. Put a password and two long random strings in that file.
3. Run:

```bash
npm install
npm run db:migrate:local
npm run seed:local
npm run dev
```

4. Open [http://127.0.0.1:8787](http://127.0.0.1:8787).

## If something goes wrong

- **"The database tables are not created yet."** Run `npm run db:migrate` again. Check that `database_id` in `wrangler.toml` is the id from `wrangler d1 create`, not the all-zero placeholder.
- **"Set the ADMIN_PASSWORD secret."** The owner account is created the first time someone opens the site. Set the secret, then reload.
- **The password you type is rejected, and the account already exists.** `ADMIN_PASSWORD` only sets the first password. Use **Change my password**, or set a new password in the manager list.
- **The weekly update says the token was wrong.** The `Authorization` line must be exactly `Bearer`, a space, then the token. No quotes around the token.
- **Cloudflare says the worker exceeded resource limits.** The free plan allows a very short amount of computing time. In the worker's **Settings**, the paid Workers plan raises that limit. The pages themselves are small. This should not come up for normal use.
