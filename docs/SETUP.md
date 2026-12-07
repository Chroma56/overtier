# Setup guide: put Overtier online (no installs)

You need two free accounts: **GitHub**, which stores the code, and **Cloudflare**, which runs the website.
This takes about 15 minutes. Nothing is installed on your computer.

---

## Step 1: Create the GitHub repository

1. Sign up at <https://github.com>, or sign in if you already have an account.
2. Click **+** (top right), then **New repository**.
3. Name it `overtier`. Choose **Private**, since you can make it public later. Don't tick any "Add a README" boxes.
4. Click **Create repository**.
5. On the empty repository page, click the link **uploading an existing file**.
6. Open the `overtier` folder on your computer. Select **everything inside it** (`public`, `worker`, `migrations`, `docs`, `tools`, `wrangler.jsonc`, `package.json`, `.gitignore`, `README.md`, `LICENSE`) and drag it into the browser window.
   - Drag the *contents*, not the `overtier` folder itself, so that `wrangler.jsonc` ends up at the top level of the repository.
   - If `.gitignore` doesn't appear in File Explorer, turn on **View → Show → Hidden items**. It's optional anyway.
7. Wait for the upload to finish. In **Commit changes**, type `Phase 1` and click **Commit changes**.

✅ **Check:** the repository's main page lists `public`, `worker` and `wrangler.jsonc` at the top level.

## Step 2: Connect Cloudflare to the repository

1. Sign up at <https://dash.cloudflare.com/sign-up> (the free plan is enough).
2. In the left menu, open **Compute (Workers) → Workers & Pages**, then click **Create**.
3. Choose **Import a repository** (it may also say *Connect to Git*), then **Connect GitHub**. Let Cloudflare access **only the `overtier` repository**.
4. Select `overtier`. Fill in the settings:
   - **Project name:** `overtier`
   - **Build command:** leave empty
   - **Deploy command:** `npx wrangler deploy` (usually pre-filled)
   - **Root directory:** `/` (leave the default)
5. Click **Create and deploy**, then wait about a minute.
6. Cloudflare shows an address like `https://overtier.<your-name>.workers.dev`. Open it.

> Cloudflare renames its menus now and then. If a label above doesn't match exactly, look for the closest one ("Workers", "Create application", "Import from Git").

## Step 3: Test the live site

| Test | Expected result |
|---|---|
| Open the home page | Dark page, logo, and an animated demo overlay with a **rank icon** and a yellow **Demo data** label |
| Open `/status` | Backend API and Game assets API show **Operational**. Others show **Not set up yet** |
| Open `/api/health` | A JSON page with `"overall": "operational"` |
| Open `/api/assets/tiers` | JSON listing tiers from Unranked to Radiant |
| Settings → pick a colour → reload | The new colour stays |
| Open `/overlay/test` | A completely blank, transparent page (the real overlay comes in Phase 6) |
| Phone or narrow window | A menu button appears top-left and opens the navigation |

If something fails, send me a screenshot of the page or of Cloudflare's **Deployments → View build log**.

## Step 4: Add your HenrikDev API key (from Phase 3)

The key is stored as an encrypted **secret** in Cloudflare. It never goes in GitHub, in chat or in any file.

1. In Cloudflare, open **Workers & Pages** and click your **overtier** project.
2. Go to **Settings → Variables and Secrets**, then click **+ Add**.
3. Fill in the form:
   - **Type:** `Secret`
   - **Variable name:** `HENRIK_API_KEY` (exactly this, in capitals)
   - **Value:** paste your HenrikDev key
4. Click **Deploy** (or **Save**). Secrets stay in place when GitHub changes redeploy the site.

To replace a leaked or expired key, edit the same secret, paste the new key and deploy again.

## Step 5: Create the database (from Phase 6, for OBS links)

OBS links are saved in a free Cloudflare **D1** database, so they keep working when the website is closed.

1. In Cloudflare's left menu, open **Storage & databases → D1 SQL database**, then click **Create** (it may say **Create database**).
2. Name it `overtier-db`. Leave the location as automatic and click **Create**.
3. Open the new database and click the **Console** tab.
4. Open `migrations/0001_initial.sql` from the project (on GitHub, or in Notepad on your PC). Copy **all** of it, paste it into the console and click **Execute**. It creates the tables, and running it twice is harmless.
5. On the database's overview page, copy the **Database ID**. It looks like `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`. This ID is not a secret.
6. Send the ID to Claude, who will give you an updated `wrangler.jsonc` that connects the website to the database.

✅ **Check:** after the update deploys, **Status** shows **Database: Operational** and **Overlay service: Operational**.

## Step 6: Twitch sign-in (from Phase 8)

1. Go to <https://dev.twitch.tv/console> and click **Register Your Application**.
   - **Name:** `Overtier` (or another name that's free)
   - **OAuth Redirect URLs:** `https://<your-site>.workers.dev/api/auth/twitch/callback`
   - **Category:** Website Integration · **Client Type:** Confidential
2. Click **Manage** on the app. Copy the **Client ID**, click **New Secret** and copy the **Client Secret**.
3. In Cloudflare, open **Workers & Pages → overtier → Settings → Variables and Secrets**, then **+ Add** twice, both with **Type: Secret**:
   - `TWITCH_CLIENT_ID`: the Client ID
   - `TWITCH_CLIENT_SECRET`: the Client Secret
4. Click **Deploy**. The Status page should show **Authentication (Twitch): Operational**.

The Client Secret goes **only** into Cloudflare, never into GitHub or chat.

## Making changes later

Every time a file changes on GitHub, Cloudflare redeploys automatically within about a minute.
- **Edit one file:** open it on GitHub, click the ✏️ pencil, paste the new content, then **Commit changes**.
- **Add or replace several files:** **Add file → Upload files**, drag them in, then **Commit changes**. Files with the same path are replaced.

## Optional: preview on your own PC

Windows PowerShell can show the website locally. There's no backend, so the Status page will show "Backend unreachable", which is expected.
1. Open the `overtier` folder in File Explorer, click the address bar, type `powershell` and press Enter.
2. Run: `powershell -ExecutionPolicy Bypass -File tools\preview.ps1`
3. Open <http://localhost:8787> in your browser. Press **Ctrl+C** in PowerShell to stop.
