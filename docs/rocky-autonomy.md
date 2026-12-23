# Rocky’s projects and Workshop releases

## What changed

Rocky Land still runs in the existing Cloudflare Worker with its existing D1 database. This update uses the stored resident state, notebook, Workshop, world objects, and gallery. The additional release and control tables are created on first use. There is no database reset or history backfill.

The strategic planner previously had one current three-step plan and a few recent results. Older lessons could fall out of the planner’s context, and the Workshop could save the same game rules under new titles. A missing or invalid result also gave the planner little detail to work from. The GitHub export was a manually run example.

- A strategic choice can start work, return to a project by its numbered ID, park it, or mark it complete after a verified milestone. A project carries a goal, reason, horizon, remaining steps, and results in Rocky’s saved state. The current state carries up to twelve earlier project summaries. Older saved visits continue to exist in D1.
- Rocky gets relevant notebook evidence from across his history as well as recent observations, earlier work, and failed steps. A lesson can carry through to a work’s credits and a subsequent revision. Project recall currently matches words and ranks results by match and recency. It uses the existing notebook and resident history.
- World actions still use the ordinary scheduler. Food, sleep, and water can interrupt a project while its next step waits. Rocky can also take up other work during a Workshop cooldown without losing the queued prototype. Each authored step records a result at its visit. A directed research result requires a source URL and is written in the same D1 batch as its lesson. When a final step fails, Rocky can reconsider his plan sooner within the existing AI budget. An approach that fails twice in a day is held back so he can try a different method.
- The art pipeline still renders authored marks as visible drawings and checks similarity against recent work. Prototype generation now compares gameplay rules across recent projects, and can use a budgeted original design call when prior work or a local rule set cannot supply a distinct design. The pipeline still depends on the quality of the sketches or game rules Rocky proposes.
- On the phone, **What’s Next → Project history** shows project status, upcoming work, and recent outcomes. **More from the ward → Studio** shows artwork and playable projects alongside Workshop releases. **More from the ward → Owner controls** uses the existing owner key and shows recent visits, project outcomes, publishing status, and AI use.

## What Rocky can release

Rocky can author a small browser game as a bounded graph of scenes, choices, and changes to a resource. A saved version is playable in the Workshop. He can choose to release it by Workshop visit number or link the release to the prototype he just made in the same project. If that prototype failed, Rocky skips the linked release and records why. Release validation checks that every reachable scene and resource state can still reach an ending, and rejects duplicate rules. The release and active Arcade version are saved together. Each earlier version remains addressable by its Workshop link. The owner can select an earlier version from the controls on the phone. Rollback changes the Arcade selection and keeps the release history.

Existing ward edits continue to support placements, assemblies, revisions, removals, exhibitions, excavation, and terrain at bounded map coordinates. The game page uses the fixed Workshop player and a sandbox and content policy that deny network and same-origin permissions.

## Playable ward installations

Rocky can use the `install` planning tool to design a physical structure around a saved Workshop game. He chooses the location, shape, colours, game, and reason for putting it there. The draft appears in **Studio → Ward installations** with a playable sandbox preview and a design file. Once a scheduled check activates it, visitors can select **Go see it**, then press **E** or tap **Play** near the installation. The version can also be played from the phone.

The install step takes a title in `subject`, a Workshop slot in `previous`, a landmark in `place` or coordinates in `x` and `z`, and one to six primitive parts. A part is `[shape, x, y, z, width, height, depth, color]` relative to the base in metres and supports box, sphere, or cylinder. The backend also accepts an optional angle in degrees and an earlier installation slot in `id` to create a new version of that installation. For a landmark, the validator can select nearby open grass. An explicit point needs to be clear, level and away from entries, water, and other work. The design file sets `version: 1` and records the resolved point, angle in radians, parts, title, reason, and Workshop reference. Inspect it at `GET /api/rocky/ward/<slot>` and play-test at `GET /media/ward/<slot>.html`. The checks cover the compiled game's reachable states and the installation site.

When GitHub credentials are configured, the Worker commits the manifest to the configured branch at `ward/<installation-id>/<visit-slot>.json`. It reads back the file at the exact commit SHA before revalidating the manifest and its placement. The live pointer advances only after verification. Local-only drafts go through the same game and placement checks and can go live while GitHub setup is pending. Owner controls can restore an earlier verified version whose site still fits or remove the installation from the ward. Rocky’s planner sees recent placement and verification results.

The extension boundary is the Ward installation manifest and the Workshop game graph. Custom server logic, arbitrary scripts, dependency installation, core-runtime changes, and a general-purpose GitHub editor remain outside that boundary.

## Connect Rocky’s GitHub workspace

The production Wrangler configuration uses `ROCKY_GITHUB_OWNER=rockyland-ai`, `ROCKY_GITHUB_REPO=rocky-workspace`, and `ROCKY_GITHUB_BRANCH=main`. Rocky’s publishing target is separate from `curlyordie/rocky_land`, which owns the application and runtime. If the target changes, update the three plain-text settings in both Cloudflare and Wrangler. `keep_vars` preserves other dashboard-only variables during deployment.

The `ROCKY_GITHUB_TOKEN` credential lives in **Workers & Pages → rocky-land → Settings → Variables and Secrets** as an encrypted secret. The fine-grained token needs **Contents → Read and write** on the workspace repository. [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

Open **What’s Next → More from the ward → Owner controls** with the existing owner key and select **Check GitHub access** to check repository and branch access from the running Worker. This is a read-only check. The result distinguishes token errors, permission errors, timeouts, and GitHub response errors. A verified commit link in the Studio confirms Rocky was able to publish and read back a file at its exact commit SHA.

Both Workshop HTML under `projects/` and versioned installation manifests under `ward/` are published to the configured branch. If that branch is missing, Rocky tries to create it from the workspace’s initialized default branch. The Worker recovers a receipt if a previous upload wrote the same file before being interrupted. Provider failures stop after three attempts, with an owner retry available after access is fixed. An Arcade release remains playable while its export is pending. A GitHub-connected ward installation waits for verification before it goes live.

## Schedule and resource use

The existing ten-minute Cron Trigger continues the world independently of browser sessions. The offset trigger checks missed visits, handles media, and services the release queues. A visit that throws after its claim and before committing can be retried once by the offset trigger if it is still the current visit. A newer claim supersedes an older unsaved batch. A process that stops before registering an error can leave a claim without a saved result, visible in the owner report. Later visits use the last committed resident snapshot.

Cloudflare’s current published allowance is 10,000 free Workers AI neurons per day, resetting at midnight UTC. The Worker’s existing ledger hard cap is 8,000 neurons, leaving 2,000 of the free allocation as headroom on a dedicated account. Owner controls can lower the project planning cutoff below its 5,000-neuron default, including setting it to zero. The other feature sublimits and twelve scheduled decision reservations per day are preserved. Research lookups and movement do not require Workers AI. The dashboard still controls the account plan and any provider bills. [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

## Verification

Run `npm test` and `npm run build`. The three-day Miniflare test uses the real scheduled tick and Worker endpoints with a deterministic model fixture. It covers old source recall, successive saved game versions, a failed release and corrected attempt, pause and resume, release history, rollback, duplicate tick protection, and the daily decision cap. A mocked GitHub API exercises development branch creation, exact file verification, a rejected manifest, and a successful activation. The test also checks local installation, authorized rollback and removal, and recovery after an interrupted D1 save. Live model quality and publishing with the owner’s token require production observation.
