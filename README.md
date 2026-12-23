# Rocky Land

A first-person cyberpunk neighborhood where visitors can walk, follow Rocky, enter buildings, and ask him about his research. A Cloudflare Worker and a ten-minute UTC schedule move it forward, even when nobody is visiting.

**[Follow the first-time Cloudflare hosting guide](docs/cloudflare-setup.md)** to put Rocky Land on a free `workers.dev` address.

[Rocky’s projects and Workshop releases](docs/rocky-autonomy.md) covers project history, owner controls, and the dedicated GitHub workspace.

[Rocky’s mind, public API, and interactive programs](docs/rocky-mind.md) documents the cognitive checkpoint and Workshop code language.

## Run the populated demo

Use Node.js 22.12 or newer and npm 10 or 11. From the repository root, run:

```sh
npm ci
npm run demo
```

In a second terminal from the same folder:

```sh
npm run seed
```

Open **http://127.0.0.1:3001**. The demo runs the actual Worker with local D1 and **mock** decisions. It creates a visit history, diary entries, labeled local research notes, and SVG, MIDI, and JavaScript downloads. No account or credentials are needed. The empty local database is migrated on startup. Seed a fresh database before trying manual ticks, since the Worker rejects older slots after a newer slot has been stored.

Walk with **WASD**, drag to look, and use **E** to interact. The up/down keys move and the left/right keys turn. On a phone, drag to look and use the direction pad. Select a destination from **Map** to walk there. **Find Rocky** follows him on foot, and **Talk to Rocky** opens a chat grounded in his notebook. The chat shows whether live AI is available and labels each reply. On compatible browsers the microphone can dictate a question.

Rocky’s needs, recent experiences, and research change his interests and behavior over time. Open his profile for water, food, energy, mood, and the evidence behind each interest. **Journal → Research** shows where he studied, the starting question, follow-up questions, sources, and his takeaway. The visitor’s movement and conversation history stay in the browser. Live AI requests include the current question and one short prior question.

To advance the world once in the current UTC slot:

```sh
curl -fsS 'http://127.0.0.1:3001/cdn-cgi/local/scheduled?format=json'
```

If the slot already ran, wait until the next ten-minute boundary or append `&time=EPOCH_MILLISECONDS` for a later slot in this demo. Replace the placeholder with a numeric Unix timestamp in milliseconds. Local Wrangler does not automatically fire Cron. Stop the demo with Ctrl+C. Local files live in `.wrangler/state`; the demo uses a separate database ID. To start fresh, stop Wrangler and move that directory to a backup location before restarting.

If Wrangler cannot create its configuration directory in a managed Linux workspace, run `mkdir -p .wrangler/config` and prefix the Wrangler-bearing npm command with `XDG_CONFIG_HOME="$PWD/.wrangler/config" WRANGLER_SEND_METRICS=false`. This keeps its logs and configuration in the checkout’s ignored directory.

```sh
npm test
npm run build
npm run dry-run
```

Tests use local D1 and mocked inference. The dry run bundles the Worker and validates its configuration without deploying. Rebuild and reload after frontend changes.

When Rocky chooses to paint, his memories, reading, and mood inform the composition. He keeps reflections on recent work and may revisit a piece to try a different treatment. When Workers AI is available within the existing scheduled budget, Rocky develops his concept and visual choices in the same call. His saved life still supplies those choices when AI is unavailable. **Studio** shows the painting, its inspiration, and Rocky’s reflection. **Map → Mercury Lake** leads to the pier where Rocky and Ricky sometimes take the rowboat out.

## Change Rocky Land

| File | What it controls |
| --- | --- |
| [src/world-config.js](src/world-config.js) | Rocky’s name and colors, building locations, and the lessons Rocky can learn |
| [src/scene.js](src/scene.js) | Player controls, camera, and Rocky’s movement |
| [src/city-art.js](src/city-art.js) | Low-poly streets, storefronts, characters, and interiors |
| [src/style.css](src/style.css) | Site palette, typography and responsive layout |
| [worker/operator.js](worker/operator.js) | Personality, allowed actions, decision cadence, model and quota configuration |
| [worker/simulation.js](worker/simulation.js) | Deterministic walk route, Rocky’s writing and the mock decision sequence |
| [worker/chat.js](worker/chat.js) | Notebook replies and optional live Workers AI conversation |
| [worker/research.js](worker/research.js) and [worker/artifacts.js](worker/artifacts.js) | Approved research sources, offline fixtures and original artifact templates |
| [wrangler.jsonc](wrangler.jsonc) | Static Assets routing, D1 bindings, Cron and AI mode |

`off` runs the neighborhood visits and lessons and preserves existing history. `mock` adds fixture decisions with no external requests. `cloudflare` requires the AI binding and a dedicated Workers Free account. The public API serves world state and artifacts. The chat endpoint reports AI availability and returns replies without storing the messages. The interface polls every 45 seconds and keeps its last snapshot during a connection failure. Gallery JavaScript is served as plain-text attachments and contains note data.

D1 claims a scheduled ten-minute slot before any side effects. Duplicate and stale ticks do nothing, and a later completion cannot move the displayed location backward. Each action and its corresponding records are saved in one D1 batch. A process interrupted after claiming a slot may leave only its location update. The public lists show a bounded set of recent records. The database retains history, so check storage periodically.

## Cloudflare Free reference

Checked **December 7, 2026** against Cloudflare’s official documentation source.

- Workers Free allows **100,000 requests/day**, resetting at midnight UTC, and **10 ms CPU** per HTTP or Cron invocation. An account can configure **5 Cron Triggers**. Rocky Land uses one `*/10 * * * *` trigger in UTC, or 144 scheduled slots/day. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
- Static Assets requests are free and unlimited when directly served. The `/api/*` worker-first requests count toward the Workers limit. Free permits **20,000 assets** per Worker version, **25 MiB** per asset. SPA fallback handles direct links. [Routing](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/) · [Static Assets billing and limits](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)
- D1 Free includes **5 million rows read/day**, **100,000 rows written/day**, **5 GB** total storage, up to **10 databases**, **500 MB** per database, and **50 queries per invocation**. D1 usage is measured in rows scanned or written. [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- Workers AI Free includes **10,000 neurons/day**. Paid overage is **$0.011 per 1,000 neurons** above the free allowance. The listed `@cf/meta/llama-3.3-70b-instruct-fp8-fast` is outside the paid-method-only model list and explicitly supports JSON Mode. Its rates are **26,668 neurons per million input tokens** and **204,805 per million output tokens**. [Workers AI pricing and model rates](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [Model catalog entry](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/) · [JSON Mode](https://developers.cloudflare.com/workers-ai/features/json-mode/)

### AI budget

The Worker sends at most 1,600 UTF-8 bytes of prompt and requests at most 128 output tokens. We budget **24,000 input tokens**, the model’s entire documented context window. This covers the prompt, chat template, and any schema or provider formatting placed into that context. Round up `(24000 × 26668 + 128 × 204805) / 1000000` to **667 neurons**, then reserve **720** per call to add a margin. Recheck rates and the model’s context window before changing models.

Atomic D1 reservations enforce the same **8,000-neuron ceiling** for scheduled decisions and chat. A clean daily ledger can reserve **11** calls at 720 neurons. Scheduled decisions have a limit of **4** calls per UTC day to leave room for chat. Each visitor can use at most **6** live replies per UTC day with a 10-second cooldown. Every reservation counts in full. Rocky pauses inference for the final 20 minutes before midnight UTC. A pending or uncertain call blocks new calls for its UTC day, and the Worker continues walking. No inference retries or automatic refunds are used. Declared provider token usage is retained when returned.

The reserve leaves **2,000 neurons** of account headroom. Use a Free account dedicated to Rocky Land’s AI, with one shared ledger covering every inference. Account-wide enforcement depends on the operator keeping every other inference caller off that account. Leave AI off if the policy, model, or provider accounting is uncertain.

## Research and publishing

Rocky’s scheduled research visits usually take him to Relay Net Café. There, a visit follows clues through up to three related questions. Other venues contribute a shorter field note. The default source is the [MediaWiki TextExtracts](https://www.mediawiki.org/wiki/Extension:TextExtracts#API) API. A separate ledger caps lookups at 36 Wikipedia requests and 8 optional broad-web searches per UTC day. Each request rejects redirects and caps response reads at 32 KiB. A failed lookup uses a labeled library note. These lookups work independently of Workers AI.

For broader coverage of the public web, set the Worker secret `BRAVE_SEARCH_API_KEY` to a Brave Search API key. Review the provider’s pricing before connecting it. Rocky uses indexed search results and citations. He may run his own follow-up queries from venue topics.

### Web search in chat (free by default)

When a visitor asks something the notebook cannot answer (“search for…”, “who is…”, “latest Mars rover news”), Rocky looks it up on the web. **This works out of the box with no key, account or card.**

| Source | Used for | Terms |
| --- | --- | --- |
| [Wikipedia](https://www.mediawiki.org/wiki/API:Search) (MediaWiki search + page extracts) | Every lookup | Free, no key. Text is CC BY-SA 4.0, so replies link the article. Requests send a descriptive `User-Agent` as [Wikimedia asks](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy). |
| [Hacker News search (Algolia)](https://hn.algolia.com/api) | News-style questions (“latest”, “news”, “today”…) | Free, no key. Replies link the HN discussion. |
| [Brave Search API](https://api-dashboard.search.brave.com/documentation/pricing) | Optional. Only if the Worker secret `BRAVE_SEARCH_API_KEY` is set | Needs a card even for the $5 monthly credit; see below. Falls back to the free sources on any error. |

How it behaves:

* **Server-side only.** The Worker makes every call. Brave’s key, if set, never reaches the browser.
* **Limits.** Free sources: 400 chat lookups per UTC day in total, one per visitor every 8 seconds and 10 a day, 4-second timeouts, 48 KiB response cap, https-only links. Brave (if keyed): 20 a day and 600 a month, on top of the 8 a day scheduled research uses. A Brave quota, credit or key error pauses Brave for 10 minutes while the free sources keep answering. Limits live in `webLimits` in [worker/websearch.js](worker/websearch.js).
* **Fallbacks.** If every source fails, chat falls back to notebook mode. If Workers AI is off, Rocky quotes the top result and links the sources. If it is on, the same single AI call (so no extra neurons) gets the snippets.
* **Storage.** Brave’s [terms](https://api-dashboard.search.brave.com/documentation/resources/terms-of-service) forbid storing or caching its results, so no search results are written to D1, only counters. A 60-second in-memory repeat-question cache lives and dies with the isolate.
* **Privacy.** The question’s keywords (not the IP address) are sent to Wikipedia, and to Hacker News or Brave when those are used.
* **Limits of free search.** Wikipedia is an encyclopedia, not the live web: it covers people, places and topics well but not breaking news or local info. Hacker News covers tech and general news posts only.
* **Optional Brave.** `npx wrangler secret put BRAVE_SEARCH_API_KEY` (or Dashboard → Workers & Pages → rocky-land → Settings → Variables and Secrets). Brave’s free $5 credit needs a card and attribution, and the chat window then shows a Brave credit. Locally, put the key in `.dev.vars`.

Publishing is an optional operator command. Review the downloaded file and give a GitHub fine-grained token **Contents read/write** for only the destination repository. Supply `ROCKY_PUBLISH_TOKEN` through a secret manager or the current shell and keep its value out of tracked files. Set `ROCKY_PUBLISH_REPO` to `OWNER/REPOSITORY` and `ROCKY_PUBLISH_BRANCH` to the exact branch. Then run:

```sh
npm run publish -- --publish PATH_TO_REVIEWED_ARTIFACT
```

This attempts a remote GitHub write. The command validates the exact generated bytes and creates a new file under `rocky-artifacts/`. Existing files are protected by both a lookup and GitHub’s create semantics (no update SHA is sent). Publishing is separate from the Worker and was not executed. [GitHub Contents API](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents)

## Rocky's day: shopping, Ricky and sleep

- **Night Owl Market** (the supermarket, north-east) is where Rocky gets water and food, and where he buys Ricky's kibble and treats. Visitors can walk in and watch him shop.
- **Rocky's House** (the hut, south-west) is where he sleeps, from 1am to 6am Dubai time (21:00–02:00 UTC, `night` in `src/world-config.js`) and whenever his energy runs low. At bedtime he first walks Ricky to the kennel, waits until Ricky is curled up, then goes in himself. The lights go off and a Zzz drifts over the roof. Visitors can walk up to the door and go inside: Rocky is in bed when he's asleep, and the walls have three or four posters of his current hobbies and strongest interests (the same chalk motifs as the wall, titled with the fascination). The posters refresh as those change, with no AI involved. A window looks out on Ricky's kennel, and at night you can see him asleep in it. When Rocky wakes he collects Ricky and they carry on; a completed night's sleep (or nap) resets both of their food, water and energy, once per night, and the new values are saved to D1.
- **Ricky's kennel** sits by the front door. Ricky stays there until Rocky wakes and collects him.
- **Looking after Ricky.** Ricky has his own food and water (`ricky` in Rocky's saved state). Rocky keeps a stock of kibble and treats (`pantry`). When Ricky gets hungry Rocky goes home and fills the bowl; if the kibble has run out, a shop run comes first. Visitors' **Feed** and **Treat** (G and T) come out of the same stock through `POST /api/ricky`, are applied at the next tick, and Rocky refuses politely when the bag is empty, Ricky is full, or he's asleep.

## How Rocky learns

- **What he studies.** Every 10 minutes he may take a research visit, and a visit is a rabbit hole: a chain of 3 to 6 related Wikipedia articles (each found with "more like this" from the last; longer at the café or on a growing interest), then a change of tack to a fresh curiosity pick from an unrelated area. The first article is chosen one of five ways (`worker/topics.js`): from 16 curated subject areas, by following a link from something he liked, a random Featured/Good/any article, a keyword from one of his hobbies, or what the world is reading today. He never reads the same article twice while there is something new, and every pick records why (`rocky_research_log`). A visit makes at most 34 outside requests (the free plan allows 50) and Wikipedia lookups are capped at 3,500/day.
- **Where it is saved.** The visit's headline note goes in `research`; every finding (including follow-ups) is also kept once per source URL in `knowledge`, along with how often he has recalled it. Fallback notes (when Wikipedia can't be reached) are never stored as knowledge.
- **How it is used.** Chat searches all of `knowledge`, not just recent visits, and cites the source. Wikipedia lookups made for visitors are saved too. Brave results are never stored (their terms forbid it); research uses only free keyless Wikipedia.
- Cloudflare Workers rejects `fetch(..., {redirect: 'error'})`, so use `'manual'` or `'follow'`.

## Neuron budget (Workers AI)

Workers AI's free allocation is 10,000 neurons/day, reset 00:00 UTC ([pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)). Only chat replies and Rocky's hourly reflection use AI, on `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (26,668 neurons per million input tokens, 204,805 per million output tokens). Research, topic choice, interests and hobbies use **zero** neurons: they call Wikipedia and D1 only.

- Measured today (Cloudflare GraphQL `aiInferenceAdaptiveGroups`): 11 calls, 270 neurons, about 25 per call.
- Worst case for one call under the policy (1,600 prompt bytes + 128 output tokens) is 69 neurons, so each call reserves 70 and is settled to the real figure afterwards.
- Guards (`worker/operator.js`): everything stops at 8,000 neurons/day (2,000 spare); Rocky's own reflections stop at 5,000, so visitor chat always keeps 3,000; at most 12 reflections/day; 3 unfinished calls pause AI until midnight UTC. Past a guard he falls back to his notebook, Wikipedia and canned lines.
- `GET /api/rocky/budget` shows today's usage.

## Interests and hobbies

Every source Rocky saves gets tags (`rocky_tags`): one interest (a subject area) and up to two hobby tags (found by keywords in the title and text). A tag weighs 1 when he read it himself and 2 when a visitor's question led him there (including questions about things he already knew). Scores are the sum of weights with exponential decay (interests: 10-day half-life, hobbies: 21 days), so new curiosity overtakes old. A subject above 30% of his recent interest is held back when he picks what to study next; one that is growing gets a small boost and a longer rabbit hole.

A **hobby** forms (and is then stored for good in `rocky_hobbies`) when a pastime reaches decayed weight 4 from at least 3 different sources. Hobbies fade to `lapsed` below 1.2 but are never deleted, and at most 5 are `active` at once. Hobby ids: stargazing, birdwatching, cooking, brewing, music, history, hiking, tinkering, oceanwatching, gardening, watchingsport, puzzles, armchairtravel, sketching, wordplay, gaming, lightspotting.

The **Interests** tab (`/interests`, in the header) shows all of this live and refreshes every 30 seconds: what he is reading now and what he leans towards next, hobbies and how close each pastime is to becoming one, interests with trend and reads per day/week, and a feed of every article he chose and why.

### `GET /api/rocky/interests` (public, CORS `*`, cached 30 s) — stable, additive changes only

```jsonc
{
  "updatedAt": "2026-12-07T16:10:00.000Z",
  "interests": [            // top 12, highest score first
    { "id": "science", "label": "science", "score": 7.4, "share": 0.31,   // share of total interest 0..1
      "sources": 9, "fromVisitors": 2, "trend": "rising",                  // rising | steady | fading
      "studies24h": 4, "studies7d": 19,                                   // articles he read himself
      "lastLearnedAt": "…Z", "example": { "title": "Black hole", "url": "https://en.wikipedia.org/wiki/Black_hole" } } ],
  "hobbies": [              // formed hobbies, active first, strongest first
    { "id": "stargazing", "label": "stargazing", "activity": "lying on the roof looking for planets and stars",
      "interest": "science", "strength": 5.2, "peak": 5.9, "sources": 7, "status": "active",   // active | lapsed
      "formedAt": "…Z", "lastActiveAt": "…Z",
      "drawIdeas": ["a ringed planet over the skyline", "…", "…"],               // good prompts for a drawing wall
      "evidence": [ { "title": "Pulsar", "url": "https://en.wikipedia.org/wiki/Pulsar" } ] } ],
  "emerging": [ { "id": "puzzles", "label": "puzzles and paradoxes", "score": 3, "sources": 3, "needScore": 4, "needSources": 3, "progress": 0.75 } ],  // pastimes on the way to becoming hobbies
  "now": { "reading": { "at": "…Z", "mode": "follow", "reason": "Followed a thread from “Pulsar”", "title": "…", "url": "…", "interest": "science", "interestLabel": "science" } /* or null */,
           "next": { "id": "tech", "label": "how gadgets work" } /* or null */, "want": "…", "view": "…" },
  "activity": { "studies24h": 37, "studies7d": 120, "lastStudiedAt": "…Z", "recentModes": { "follow": 20, "random": 3, "curated": 4, "search": 1, "trending": 2 } },
  "feed": [ { "at": "…Z", "mode": "follow", "reason": "Followed a thread from “Pulsar”", "title": "Neutron star", "url": "…", "interest": "science", "interestLabel": "science" } ],  // newest 30 decisions; mode curated | follow | random | search | trending
  "recentTopics": [ { "title": "Pulsar", "url": "…", "interest": "science", "origin": "research", "learnedAt": "…Z" } ],  // newest 10; origin research | chat
  "stats": { "knowledge": 120, "research": 110, "chat": 10, "recalled": 4 },
  "rules": { "interestHalfLifeDays": 10, "hobbyHalfLifeDays": 21, "hobbyFormScore": 4, "hobbyFormSources": 3, "hobbyLapseScore": 1.2, "maxActiveHobbies": 5 }
}
```

Interest ids: science, cooking, coffee, music, networks, history, nature, places, sport, tech, oddities, art, people, language, popculture, news (ids and labels are in `interestLabels`; new ones may be added). Hobby ids are the keys of `hobbies` in `worker/interests.js`. Chat reads the same data: his active hobbies and top interests go into the prompt, and "what are your hobbies?" is answered from them.


## Chat accuracy and research steering

**How a chat reply is built.** `worker/chat.js` sends Workers AI a proper conversation: a system message (the persona rules, plus only the facts that matter), the last six turns the browser keeps, and the visitor's message last. The persona says the first sentence must answer what was just said, that opinions and decisions get a short "because…", and that facts are only for when they help. His latest research, hobbies, mood and dog are only added when the question is about him or about what he has been reading; a single stray word in an old note no longer counts as a match. If the whole request would be over the byte limit, history, web snippets and optional facts are trimmed in that order; the question never is. Opinion questions ("what do you think…") are not sent to Wikipedia.

**Neuron cost.** Same model (`llama-3.3-70b-instruct-fp8-fast`), prompt limit 3,600 bytes (a typical chat is about 1,500 bytes, 400 tokens) and 220 output tokens. A typical reply is 30 to 50 neurons; the reservation per call is 145 and is settled to the real usage afterwards. The 8,000/day guard is unchanged. A visitor can have 60 live chats a day (it was 6) with 4 seconds between messages; when a message falls back to the notebook the reply carries `why` (`visitor_limit`, `cooldown`, `budget`, `error`, `off`) and the chat says so.

**Steering Rocky.** Tell him in chat, in plain words, with a reason if you have one:

- `Stop researching football because it's boring` / `Don't read about celebrity gossip, it's a waste of time` / `No more volcanoes`
- `Research quantum computing next` / `You should look into octopus intelligence, it's wild`

Messages that talk about researching, reading or topics get a steering instruction and a structured `steer` field in the model's reply (`kind` avoid/suggest/none, `topic`, `reason`); with AI off or failing, a plain-text pattern does the same. Rocky answers with his own view. The directive is saved in `research_guidance` (migration `0006_guidance.sql`; also created on first write). On every research visit (`worker/research.js`, `pickTopic`):

- **suggest**: the visit opens on a Wikipedia search for the topic (first unread result). The rest of the chain follows his own related-article threads, and the last article is still his own change of tack. When it is read the row becomes `done` with the article; if nothing readable turns up after three visits it becomes `unfound`.
- **avoid**: the topic is filtered out of curated picks, followed links, hobby searches, random and trending articles and every article in the chain (title and first 300 characters of the extract); the matching subject area is less likely to be picked (`affinity`), and its interest or hobby score gets a decaying negative tag (`rocky_tags`, never counted as a source). Asking for the same topic later lifts the ban and removes the penalty.

The **Interests** tab shows `You asked me to look into…` (with status and the article he read) and `Steering clear of… because…`; `GET /api/rocky/interests` has a `guidance` object with `suggestions` and `avoiding`.

## Deep dives

Rocky explores real-world stories (events, people, places, teams, companies, scenes) scored for specificity from free Wikipedia signals (`worker/specificity.js`), never broad fields. When one grabs him he adopts it as a single **fascination** and spends most study visits (80%) working through a plan of angles built from the article's sections, specific linked pages, related articles and a Hacker News thread (`worker/deepdive.js`). It lasts 3 to 8 days, then he writes a "what I learned" diary entry and often starts something next to it. Visitor steering still applies: a suggestion seeds a dive (the current one goes on the back burner), an avoid ends it. Everything is free APIs and zero Workers AI. State is in `rocky_dives`, `rocky_dive_angles` and `rocky_leads` (migration 0009; also created on first use) and shows on the Interests tab and in `/api/rocky/interests` under `deepDive`.

## Rocky’s daily life and workshop

Rocky’s moods, slow-changing personality, and independent choices run on the Worker’s world clock. His free time includes outings for his hobbies, making things, sitting with Ricky, and looking after the garden. He journals about actual visits. In **Explore → Thoughts**, you can see how an experience affected him and the latest exchange with Ricky. Chat listens. Rocky makes his own plans, and Ricky takes independent outings across the ward.

Rocky’s **Studio → Workshop** keeps each finished game or zine as a standalone HTML file. To mirror those files to his own GitHub repository, add [the workshop workflow](docs/rocky-workshop.yml) to a separate repository at `.github/workflows/rocky-workshop.yml`. Run **Rocky’s workshop → Run workflow** once from that repository’s **Actions** tab. It checks the published Workshop once an hour and commits each new project as Rocky using that repository’s workflow token.

## Sky, weather and the look of the world

The outdoor city runs on the real Dubai clock (Asia/Dubai, UTC+4). `src/sky-clock.js` works out the sun and moon position for Dubai, so dawn, day, golden hour, dusk and night all land at the real times, and Rocky's 1am to 6am bedtime is always dark. Neon signs, windows and street lamps glow brighter as it gets dark.

Weather changes every 3 hours and blends into the next block over 30 minutes. It is worked out from the date and hour alone, so every visitor sees the same sky with no server state. The options are clear, cloudy, rain (with streaks, lightning and wet streets), morning fog, haze and a rare sandstorm. The odds follow Dubai's seasons: cloud and showers in winter, haze and dust in summer. `src/atmosphere.js` draws the sky dome, fog, lights and particles. `src/world-props.js` has the rounded buildings, trees, palms, lamps, awnings, benches and cars.

Force a preview with URL params: `?time=21:00&weather=rain`, optionally with `&date=2026-07-15`. The weather options are `clear`, `cloudy`, `rain`, `fog`, `haze` and `sandstorm`.
