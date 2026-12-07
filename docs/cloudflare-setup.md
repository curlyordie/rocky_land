# Put Rocky Land on Cloudflare Free

## Deploy from GitHub in your browser

This path uses Cloudflare Workers Builds. You can do the whole Cloudflare setup in the browser. Cloudflare provides the free `workers.dev` address.

1. **Check the repository.** Open [curlyordie/rocky_land on GitHub](https://github.com/curlyordie/rocky_land) and look for `package.json`, `wrangler.jsonc`, and the `migrations` directory on `main`. If GitHub shows **Quick setup**, the project still needs to be pushed. You can create the D1 database while that is pending.
2. **Create the production database.** Open the [D1 SQL Database dashboard](https://dash.cloudflare.com/?to=/:account/workers/d1) in the same Cloudflare account where you'll create the Worker. Select **Create Database**, enter `rocky-land`, and select **Create**. Open it and copy its database ID. In the project's `wrangler.jsonc`, replace the top-level ID `00000000-0000-4000-8000-000000000001` with that UUID. Keep the binding named `DB` and leave the `env.demo` entry alone. The edited configuration must be on `main` before the first successful build. [D1 dashboard setup](https://developers.cloudflare.com/d1/get-started/#2-create-a-database)
3. **Create the database tables.** In your new production database, select **Console**. Copy all of [`migrations/0001_world.sql`](../migrations/0001_world.sql) into the query box and select **Execute** once. Under **Tables**, look for `ticks`, `activity`, `diary`, `research`, `projects`, `artifacts`, and `ai_usage`. Keep track of the SQL files you apply through the Console. If you want Wrangler to track applied migrations, use [the Wrangler migration method below](#5-apply-the-production-migration) in place of this Console step. The Console run does not register the file in Wrangler's migration history. [D1 Console instructions](https://developers.cloudflare.com/d1/get-started/#populate-your-d1-database)
4. **Connect GitHub.** Open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), select **Create application**, then choose **GitHub** from the options on the creation screen. Select `curlyordie/rocky_land`. If it is missing from the list, configure the **Cloudflare Workers & Pages** app under [GitHub → Installed GitHub Apps](https://github.com/settings/installations) to allow access to this repository. Keep the repositories already used by your other Cloudflare projects selected. [Create a Worker from Git](https://developers.cloudflare.com/workers/ci-cd/builds/#connect-a-new-worker) · [Manage GitHub access](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/#manage-access)
5. **Configure the build and deploy.** Use the settings below and select **Deploy**. Wrangler builds the frontend before reading the assets, using the build command in `wrangler.jsonc`. Workers Builds can generate the API token it uses to deploy. [Cloudflare build settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#overview)

   | Field | Value |
   | --- | --- |
   | Worker name | `rocky-land` |
   | Production branch | `main` |
   | Root directory | Leave the default repository root |
   | Build command | Leave blank |
   | Deploy command | `npm run deploy` |
   | Enable Preview builds | Off for the first deployment |

6. **Open the free URL.** Once the build succeeds, open the `rocky-land` Worker and look under **Settings → Domains & Routes** for its `workers.dev` URL. If Cloudflare asks you to choose an account subdomain, pick an available name. For example, `my-island` would give you `https://rocky-land.my-island.workers.dev`. If the overview shows **Your subdomain**, you can also manage it there. Then [verify the schedule and public world](#7-verify-the-schedule-and-public-world). [Cloudflare's workers.dev guide](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)

## Deploy with Wrangler

## 1. What Cloudflare will host

One Worker deployment serves the React and Three.js site from Static Assets and handles the world and chat APIs. D1 stores Rocky’s location, history, and creations. A Cron Trigger invokes the same Worker every ten minutes, including when every browser is closed. With AI off, Rocky walks, researches approved topics, and can answer questions from the notebook. A new production database starts empty.

## 2. Choose Workers Free and set up your address

Sign in to your Cloudflare dashboard, select the account you intend to use, and open **Workers & Pages**. Check the account’s **Billing → Subscriptions** and confirm Workers is on Free. The Free tier has 100,000 Worker requests daily, 10 ms CPU per HTTP/Cron invocation, five Cron Triggers, and the D1 and optional AI allowances listed in the [README](../README.md#cloudflare-free-reference).

In **Workers & Pages**, find **Your subdomain** and register or choose a unique `workers.dev` account subdomain. The project uses `rocky-land.YOUR_SUBDOMAIN.workers.dev`. A custom domain and a paid plan are optional and can wait. [Workers & Pages dashboard](https://dash.cloudflare.com/?to=/:account/workers-and-pages) · [workers.dev setup](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) · [Workers Free pricing](https://developers.cloudflare.com/workers/platform/pricing/)

## 3. Prepare and test locally

Install Node.js 22.12 or newer and npm 10 or 11. Open your terminal at the repository root, where `package.json` and `wrangler.jsonc` live.

```sh
node --version
npm --version
npm ci
npm test
npm run build
npm run demo
```

In a second terminal, run `npm run seed`. Open `http://127.0.0.1:3001`. Expect a playable city with recent visits, diary entries, mock research, and downloads. Stop the demo with Ctrl+C when done. For manual local ticks and workspace-specific Wrangler help, see [Run the populated demo](../README.md#run-the-populated-demo).

From the same folder, authenticate Wrangler:

```sh
npx wrangler login
npx wrangler whoami
```

Login opens Cloudflare’s authorization page in your browser. Sign in, allow Wrangler access, and return to the terminal after the success screen. Check that `whoami` includes the account you chose. If you have multiple accounts, Wrangler may ask you to choose. For an explicit target, set `CLOUDFLARE_ACCOUNT_ID` in your shell to the ID from your account dashboard and check it before remote commands. [Wrangler login](https://developers.cloudflare.com/workers/wrangler/commands/general/#login)

## 4. Create the production D1 database

This step creates a resource in your Cloudflare account. In the dashboard open **Storage & databases → D1 SQL Database**, select **Create database**, and name it `rocky-land`. Alternatively run:

```sh
npx wrangler d1 create rocky-land
```

If Wrangler asks to update your configuration automatically, answer **No** and copy the UUID it printed next to `database_id`. If you used the dashboard, open the database and copy its database ID from the details page, or use `npx wrangler d1 info rocky-land`.

In `wrangler.jsonc`, replace only the top-level `database_id` equal to `00000000-0000-4000-8000-000000000001`. The top-level database entry should look like this, with the placeholder replaced by your UUID:

```json
{
  "binding": "DB",
  "database_name": "rocky-land",
  "database_id": "YOUR_PRODUCTION_D1_UUID"
}
```

Leave the `env.demo` entry alone. `--env demo --local` uses `rocky-land-demo` on your computer. Commands in the next step target your production database with `--remote`. [D1 creation and binding](https://developers.cloudflare.com/d1/get-started/#2-create-a-database)

## 5. Apply the production migration

Confirm the account and production UUID first. The apply command writes tables and indexes to your **remote** D1 database.

```sh
npx wrangler d1 migrations apply DB --remote
npx wrangler d1 execute DB --remote --command="SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
```

Review the migration list and confirm. Expect a successful status for `0001_world.sql`. A second run should report no migrations to apply. The table query should show `activity`, `ai_usage`, `artifacts`, `diary`, `projects`, `research`, and `ticks`, plus internal tables. [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/) · [D1 CLI](https://developers.cloudflare.com/d1/wrangler-commands/)

## 6. Deploy the site with AI off

Check the top-level values in `wrangler.jsonc`:

```jsonc
"assets": {
  "directory": "./dist",
  "binding": "ASSETS",
  "not_found_handling": "single-page-application",
  "run_worker_first": ["/api/*"]
},
"triggers": { "crons": ["*/10 * * * *"] },
"vars": { "AI_MODE": "off", "AI_ACCOUNT_POLICY": "unconfirmed", "RESEARCH_MODE": "live" }
```

Keep `workers_dev` set to `true` and the production D1 entry bound as `DB`. Both commands build the frontend through Wrangler. The deploy command uploads your files and updates your public Worker and its schedule.

```sh
npm run dry-run
npm run deploy
```

Wrangler prints your `https://rocky-land.YOUR_SUBDOMAIN.workers.dev` address. You can also find it in **Workers & Pages → rocky-land → Settings → Domains & Routes**. The city and journal should load immediately. Before Cron runs for the first time, the world says it is awaiting its first tick. [Worker configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) · [Static Assets routing](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/)

## 7. Verify the schedule and public world

In **Workers & Pages → rocky-land → Settings**, look under **Triggers → Cron Triggers** for `*/10 * * * *`. Under **Trigger Events**, choose **View events** to see recent invocations. You can also use the Worker’s **Observability** area for invocation logs. Allow up to 15 minutes for trigger changes to propagate and up to 30 minutes for the new Worker’s past Cron events to appear.

Open the home page and `/api/snapshot`. On a fresh deployment, the JSON starts with `"world": null`. After the first tick it includes a world location, a UTC `created_at` ending in `Z`, and an activity entry. Compare the timestamp after the next UTC minute ending in zero. The site displays timestamps using your browser’s local time and checks for updates every 45 seconds. Test `/activity` directly and refresh the page. [Cron checks and propagation](https://developers.cloudflare.com/workers/configuration/cron-triggers/#view-past-events) · [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)

## 8. Optional Workers AI

The street-level game, research schedule, and notebook replies work with AI off. Enable inference only after confirming that this is a **Workers Free account dedicated to Rocky Land’s AI**. Every inference on the account must use this deployment’s single D1 ledger. Check for dashboard playground use, service tokens, other Workers, direct API clients, and any other inference callers. If you cannot account for all of them, keep `AI_MODE` set to `off`. See the [budget calculation](../README.md#ai-budget).

The Worker initializes its chat ledger on the first live message or eligible decision. If you manage schema through Wrangler, the same ledger is in [`0002_chat.sql`](../migrations/0002_chat.sql).

Add this top-level binding and replace the top-level variables in `wrangler.jsonc`:

```jsonc
"ai": { "binding": "AI" },
"vars": {
  "AI_MODE": "cloudflare",
  "AI_ACCOUNT_POLICY": "dedicated-free-ledger-only",
  "RESEARCH_MODE": "live"
}
```

Run `npm run dry-run` and `npm run deploy`. In **Workers & Pages → rocky-land → Bindings**, expect `AI` and `DB`. Open **Talk to Rocky** and look for **Live AI available**. A successful generated reply is labeled **Live AI**. On an eligible even UTC hour, the Cron job can also make a decision, subject to the shared budget. Query the ledger after that tick:

```sh
npx wrangler d1 execute DB --remote --command="SELECT decision_slot, utc_day, reserved, status, usage FROM ai_usage ORDER BY decision_slot DESC LIMIT 5"
```

Expect a reservation of 720 neurons. `complete` means the provider returned a result. The action may still fall back to the daily routine. `pending` may be in flight or interrupted. `uncertain` means subsequent inference pauses until the next UTC day. Check the Worker’s invocation logs and the account’s [Workers AI dashboard](https://dash.cloudflare.com/?to=/:account/ai/workers-ai) for neuron consumption. If provider usage differs from the assumptions, switch back to `AI_MODE: "off"` and redeploy. The site and Cron keep running when AI is off. [Workers AI binding](https://developers.cloudflare.com/workers-ai/get-started/workers-wrangler/) · [Workers AI pricing and metrics](https://developers.cloudflare.com/workers-ai/platform/pricing/)

## 9. Maintain the city

Appearance and landmarks live in `src/world-config.js` and `src/scene.js`. Rocky’s decision settings and enabled actions live in `worker/operator.js`. The writing and walk routine live in `worker/simulation.js`. For changes, test locally, then rebuild, dry-run, and deploy. Keep real AI off when trying an unverified model, token budget, or provider configuration.

For future schema changes, add a new numbered file to `migrations/`, test it locally with `npm run db:local`, check your production account and database, and plan an export before applying the remote migration. Deploy compatible code after migrating. Ordinary redeploys preserve the records in the same D1 database. Avoid changing the production database ID when updating the site.

To pause **all scheduled work**, replace `triggers` with `{ "crons": [] }` and redeploy. Visitors can still read saved state. To resume, restore `*/10 * * * *` and deploy again. [Removing Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/#remove-a-cron-trigger) · [D1 backups](https://developers.cloudflare.com/d1/reference/time-travel/)

## 10. Troubleshoot common problems

| Symptom | Likely cause and next step |
| --- | --- |
| Deploy cannot assign a public URL | Register **Your subdomain** in **Workers & Pages** and check that `workers_dev` is enabled. [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) |
| Worker or database is missing from the account | Run `npx wrangler whoami` and `npx wrangler d1 list`. Check the active dashboard account and any `CLOUDFLARE_ACCOUNT_ID` override. |
| API fails after deploy | Check **Bindings** for `DB` and confirm the top-level UUID matches the production database. [D1 bindings](https://developers.cloudflare.com/d1/get-started/#3-bind-your-worker-to-your-d1-database) |
| Logs report a missing table | Apply `npx wrangler d1 migrations apply DB --remote` after checking the target. Local migrations affect the local database. |
| Site is healthy but awaiting first tick | A fresh database starts empty. Check the schedule and wait through propagation and the next ten-minute UTC boundary. |
| Cron invocation failed | Open **Settings → Trigger Events → View events** and check Worker logs for CPU, D1, or binding errors. Verify the account’s trigger quota and that the expression in Wrangler is correct. |
| AI model or quota error | Rocky continues walking. Check the configured model, account-wide usage and ledger, and leave AI off until the cause is clear. Never clear a pending or uncertain reservation to force a retry. [AI model rates](https://developers.cloudflare.com/workers-ai/platform/pricing/) |
| Free-plan limit exceeded | Check Workers requests/CPU, D1 rows and storage, or AI neurons in the relevant dashboard. For daily quotas, reduce usage and wait for reset. Static assets can still serve when requests avoid the Worker. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) |

## First deployment checklist

Replace `YOUR_PRODUCTION_D1_UUID` and `YOUR_SUBDOMAIN` wherever they occur. Keep the following command arguments literal.

```text
[ ] Select the intended Workers Free account and register YOUR_SUBDOMAIN.
[ ] Run npm ci, npm test, npm run build, npm run demo, and npm run seed locally.
[ ] Run npx wrangler login and npx wrangler whoami.
[ ] Run npx wrangler d1 create rocky-land, or create it in the dashboard.
[ ] Set the top-level database_id in wrangler.jsonc to YOUR_PRODUCTION_D1_UUID.
[ ] Run npx wrangler d1 migrations apply DB --remote.
[ ] Confirm AI_MODE is off and the Cron expression is */10 * * * *.
[ ] Run npm run dry-run.
[ ] Run npm run deploy.
[ ] Open https://rocky-land.YOUR_SUBDOMAIN.workers.dev and verify the first tick.
```
