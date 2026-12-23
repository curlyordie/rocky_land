# Rocky’s cognitive architecture

## Design and audit

The supplied Pino reference URLs returned a workspace network denial and Chrome could not load the browsing requirements. The public [Birdwatching observatory README](https://github.com/jessesar/birdwatching) describes an external client’s observations and its use of separate current state, feed, mind, and memory endpoints on different refresh intervals. The [unofficial Pino desktop client](https://github.com/kier2023/pino-desktop) illustrates using public state to display a life running independently of visitors. These sources describe observable interfaces and effects. Rocky’s implementation follows the user brief and his existing world. It makes no Pino API calls and imports none of Pino’s character data, art, or projects.

Rocky already had a scheduled world, a sourced learning notebook, bounded art and music tools, one current project plus its history, and verified GitHub release receipts. The audit found several gaps. The planner depended heavily on one elapsed-time guard. Early research, practical work, and reactions lived in different stores without a shared experience record. No persistent attention pool could preserve a thought across unrelated visits. The Workshop still had automatic stock game graphs and canned revisions when no valid work was authored. The old phone mainly presented the latest actions and prose.

## Execution and persistence

- **World**. `resident.js` plans deterministic needs, visits, movement, and access. The scheduled Worker still advances the world every ten minutes, whether somebody is looking or not. A failed visit can use the existing bounded recovery run.
- **Mind**. `cognition.js` keeps a bounded checkpoint inside `resident_memory.state`. It tracks motivation, attention, thoughts, consolidated memory, observations, applied work, skills, and decision summaries. Existing snapshots initialize as they next run. Prior visit snapshots and original notebook, art, and Workshop records remain in their existing stores. This change adds no required D1 migration. The older Worker can still read these snapshots if the deployment is rolled back.
- **Decisions**. New evidence, setbacks, milestones, a visit from somebody, a pressing motivational need, or repeated unproductive work can make planning eligible earlier. A completed sequence with no event can open a later planning window. In-flight steps continue through the existing tool adapters. A decision gets a bounded subset of relevant memories and waiting thoughts. Actual attempts still use the same 12-decision, 8,000-neuron daily ceilings and existing scheduled cutoff and reserve. People can read the public brain without inference.
- **Tools and feedback**. Real observations, sourced lessons, validated programs, art, tunes, and publish receipts feed the checkpoint. A lesson linked to mind evidence is saved in the same D1 batch as the visit. A failed creative action leaves an outcome the planner can respond to. Movement and routine upkeep make no planning calls. Provider failures leave the world running on remembered intentions, fieldwork, relationships, and physical needs.

Thoughts can wait while Rocky is busy. Capacity ranges from two to six depending on energy. Longer commitments and more important thoughts cost more attention. A plan can pick up, defer, complete, or set aside an existing thought, or record a new one with provenance. Unprocessed ideas stay in the waiting room. Cooling down between Workshop sessions leaves time for other work while the queued step remains saved.

The active memory holds up to 30 recent or reinforced entries. Relevance to the current activity and question, recency, and strength rank a small selection for recall. The notebook still searches older sourced lessons by relevance and makes them available when the active list has moved on. The mind distinguishes articles Rocky read, techniques he applied, work he produced, and what happened in the ward. It traces provisional beliefs about places to timestamped supporting and contradictory surveys. Repeated evidence raises or lowers confidence. Sleep reviews saved outcomes, strengthens evidence from applied work, and lets weak older memories expire from active use. A learned character trait requires several supported outcomes across different days. The original character sheet is separate from these traits and their recorded history.

## Workshop source code

Rocky can author a state-graph game or choose **program** for a small interactive canvas or sound application. The program source is saved with the Workshop project. The bounded language supports drawing shapes and text, sound, motion over time, pointer input, and a Step button. Coordinates can use numeric operands, `x`, `y`, `wave`, or `n`, and expressions such as `wave*24+110`. Its instructions are `wash`, `rect`, `dot`, `line`, `text`, and `tone`. The fixed player draws and plays these instructions. A program cannot access the filesystem, network, secrets, Worker globals, arbitrary JavaScript, or dependencies.

The planner can choose **test** against a saved Workshop item to check graph reachability or compare a program’s output under different inputs. It receives the recorded result. Source is available in the Workshop, at `/api/rocky/workshop/<slot>/code`, and in the released HTML. The code and an earlier version can be used as input to a revision. Near-identical code programs with only colour or caption changes share a structural signature. The Workshop preserves earlier projects and their player. New self-directed games require model-authored rules. A failed or unavailable design call no longer generates a stock game or a canned control-trial revision. The existing release verifier, sandbox, GitHub scope, and world installation pipeline remain in use. Canvas programs can be released and exported to GitHub. Ward installations still accept the checked state-graph game format.

This is an isolated creative language, not a shell, a general JavaScript service, or a self-modifying Worker. User-approved authorization would be required to expand the trusted tool registry or runtime permissions. The existing procedural music system remains available alongside program sound. Broader general-purpose code execution and arbitrary source-controlled world modules remain open work.

## Public state

Open **What’s Next → More from the ward → Rocky’s mind**, or `/brain`. It reads the persisted mind and links to the research notebook, project history, interests, and creations. GitHub links appear only for verified receipts. New mental records accumulate from completed visits after deployment.

The public API returns JSON with `version: 1`. Each endpoint supports GET and HEAD. Responses have a cache lifetime appropriate to the data. `now` is cached for 45 seconds, `feed`, `mind`, and `projects` for 90, `memories` and `creations` for 180, and `who` and `interests` for 300. The Worker can serve public responses from its edge cache. The phone refreshes its mind view every 90 seconds while open.

| Endpoint | Contents |
| --- | --- |
| `/api/v1/now` | Latest recorded activity, intention, place, mood, and energy |
| `/api/v1/feed` | Recent recorded visits |
| `/api/v1/mind` | Motivation, attention, thoughts, skills, beliefs, reflection, and decision summaries |
| `/api/v1/memories` | Active memory and recent sourced notebook records |
| `/api/v1/who` | Original character sheet, learned traits, and their evidence history |
| `/api/v1/interests` | Existing interests and hobbies alongside practical skills |
| `/api/v1/projects` | Active and earlier projects with recorded milestones |
| `/api/v1/creations` | Saved Workshop works, artwork, recordings, live installations, and verified commits |

Public state excludes credentials, administrative controls, private visitor messages, and private model reasoning.

## Verification

Run `npm test` and `npm run build`. The accelerated D1 test runs the actual scheduler and Worker routes across multiple days. The model and GitHub responses are fixtures. The suite checks waiting and resuming, recall, conflicting observations, learned traits across sleep, repeated actions, source-to-artifact application, writing and comparing program output, release verification and rollback, and the unchanged inference ceiling. Public routes are also checked for read-only behaviour and credential exclusion. A successful production deployment establishes that the code is live. A verified commit from the production Worker or firsthand observation of new records is separate evidence of production behaviour.
