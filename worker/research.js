import { landmarks } from '../src/world-config.js';
import { readLimited } from './limits.js';

const articles = {
  relay: [['Wireless mesh network','Wireless_mesh_network'], ['Bulletin board system','Bulletin_board_system'], ['Domain Name System','Domain_Name_System']],
  university: [['Aperture','Aperture'], ['Urban heat island','Urban_heat_island'], ['Light-emitting diode','Light-emitting_diode']],
  kitchen: [['Umami','Umami'], ['Starch gelatinization','Starch_gelatinization'], ['Lactic acid fermentation','Lactic_acid_fermentation']],
  pub: [['Syncopation','Syncopation'], ['Ephemera','Ephemera'], ['Octave','Octave']],
  diner: [['Coffee extraction','Coffee_extraction'], ['Coffee preparation','Coffee_preparation'], ['Olfaction','Olfaction']]
};

const maxBytes = 32 * 1024;
const origin = 'https://en.wikipedia.org';

const contrastTopics = {
  baking: ['Baking science', 'Baking', 'What heat and moisture actually change in baking',
    'Baking transfers heat from the outside toward the center while water moves through the dough.'],
  motivation: ['Self-help culture', 'Self-help', 'Why motivational advice appeals to some people',
    'Self-help draws on different models of personal improvement, and advice that fits one context may not fit another.']
};

export function topicAt(location, slot, choice, interest) {
  const contrast = contrastTopics[interest];
  if (contrast) {
    const [title, slug, activity, note] = contrast;
    return { title, slug, activity, note, passage: Math.floor(slot / 7) % 3 };
  }
  if (!Object.hasOwn(articles, location)) return null;
  const interestVenue = { networks:'relay', science:'university', cooking:'kitchen', music:'pub', coffee:'diner' };
  location = interestVenue[interest] ?? location;
  const index = choice ?? Math.floor(slot / Object.keys(landmarks).length) % articles[location].length;
  const [title, slug] = articles[location][index];
  const [activity, note] = landmarks[location].lessons[index];
  return { title, slug, activity, note, passage: Math.floor(slot / (Object.keys(landmarks).length * 3)) % 3 };
}

async function searchPublicWeb(topic, key, request) {
  const endpoint = new URL('https://api.search.brave.com/res/v1/web/search');
  endpoint.search = new URLSearchParams({
    q: topic.activity, count: '4', search_lang: 'en', text_decorations: 'false', result_filter: 'web'
  }).toString();
  const response = await request(endpoint.toString(), {
    method: 'GET', redirect: 'error', signal: AbortSignal.timeout(3300),
    headers: { Accept: 'application/json', 'X-Subscription-Token': key }
  });
  if (!response.ok || response.redirected || Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    return null;
  }
  const payload = JSON.parse(await readLimited(response.body, maxBytes));
  for (const result of payload.web?.results?.slice(0,4) ?? []) {
    if (typeof result.url !== 'string' || typeof result.description !== 'string') continue;
    let url;
    try { url = new URL(result.url); } catch { continue; }
    if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.')) continue;
    const observation = result.description.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim().slice(0,420);
    if (observation.length < 30) continue;
    const title = typeof result.title === 'string' ? result.title.replace(/<[^>]*>/g,'').trim().slice(0,100) : topic.title;
    return { source: title + ' · ' + url.hostname, url: url.href, observation, fixture: 0 };
  }
  return null;
}

export async function collectVisitResearch(topic, live, request = fetch, searchKey) {
  const url = `${origin}/wiki/${topic.slug}`;
  const source = topic.title + ' · Wikipedia';
  const fallback = { source, url, observation: topic.note, fixture: 1 };
  if (!live) return fallback;
  if (searchKey) {
    try {
      const found = await searchPublicWeb(topic, searchKey, request);
      if (found) return found;
    } catch { /* The local public-source path is still available. */ }
  }
  try {
    const query = new URLSearchParams({
      action: 'query', prop: 'extracts', exintro: '1', explaintext: '1', exchars: '1200',
      format: 'json', formatversion: '2', redirects: '1', titles: topic.slug
    });
    const endpoint = new URL('/w/api.php',origin);
    endpoint.search = query.toString();
    const response = await request(endpoint.toString(), {
      method: 'GET', headers: { Accept: 'application/json', 'User-Agent': 'RockyLand/1.0 (https://github.com/curlyordie/rocky_land)' },
      redirect: 'error', signal: AbortSignal.timeout(3600)
    });
    if (!response.ok || response.redirected || !/^application\/json\b/i.test(response.headers.get('content-type') ?? '') ||
        Number(response.headers.get('content-length')) > maxBytes) {
      await response.body?.cancel();
      return fallback;
    }
    const data = JSON.parse(await readLimited(response.body, maxBytes));
    const page = data.query?.pages?.[0];
    if (page?.missing || typeof page?.extract !== 'string' || page.extract.trim().length < 30) return fallback;
    const text = page.extract.slice(0,1200).replace(/\s+/g, ' ').trim();
    const sentences = new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text)[Symbol.iterator]();
    let segment = sentences.next().value?.segment ?? text;
    for (let i=0; i<topic.passage; i++) segment = sentences.next().value?.segment ?? segment;
    const observation = segment.length <= 420 ? segment.trim() : segment.slice(0, 416).trimEnd() + '…';
    return { source, url, observation, fixture: 0 };
  } catch {
    return fallback;
  }
}

const links = {
  networks: [
    ['Routing','Routing','How does a network choose an alternate path?','Routing selects paths for network traffic, and those paths can change when links fail.'],
    ['Network latency','Latency_(engineering)','What trade-off comes with sending traffic on a longer route?','Network latency describes delay between sending and receiving information.'],
    ['Community networks','Wireless_community_network','What changes when a community runs the network itself?','Community networks can be operated locally to share connectivity among their participants.']
  ],
  science: [
    ['Urban climate','Urban_climate','What changes between one street and the next?','Street geometry and surfaces influence local shade, airflow, and temperatures.'],
    ['Evapotranspiration','Evapotranspiration','Why does vegetation change the temperature people feel?','Evapotranspiration combines evaporation and water released by plants.'],
    ['Urban planning','Urban_planning','How could a city apply that finding on the ground?','Urban planning considers how land, public space, transportation and infrastructure serve the people who use them.']
  ],
  cooking: [
    ['Food chemistry','Food_chemistry','Which chemical process is doing most of the work?','Food chemistry studies the components and reactions responsible for changes in food.'],
    ['Fermentation','Fermentation_in_food_processing','How does that process change flavor over time?','In food processing, microorganisms can convert sugars into acids, gases, or alcohol.'],
    ['Sensory analysis','Sensory_analysis','How can you tell what made a dish taste different?','Sensory analysis studies perception with structured comparisons rather than relying on one person’s impression.']
  ],
  music: [
    ['Groove','Groove_(music)','What does the audience hear that a score leaves out?','Groove includes the feel of a repeated rhythm and how musicians place notes in time.'],
    ['Music venue','Music_venue','How does the room change what musicians and listeners do?','Music venues shape how acts perform, how audiences gather, and which local scenes form.'],
    ['Music scene','Music_scene','Why do certain places end up with their own sound?','A music scene can form around the relationships between venues, artists, and communities.']
  ],
  coffee: [
    ['Coffee brewing','Coffee_preparation','Which brewing choices could explain the difference?','Grind size, brew time, water temperature, and brewing method change the characteristics of coffee.'],
    ['Extraction','Extraction_(chemistry)','What can a controlled change tell us about extraction?','Extraction separates components by exploiting differences in how they interact with a solvent.'],
    ['Flavor','Flavor','How much of that difference is aroma?','Flavor perception involves both taste and smell as well as other sensory signals.']
  ],
  baking: [
    ['Maillard reaction','Maillard_reaction','Where does browned flavor actually come from?','The Maillard reaction changes flavor and color as reducing sugars react with amino groups.'],
    ['Gluten','Gluten','How does dough hold its shape in the first place?','A hydrated gluten network helps dough retain gas and contributes to its texture.'],
    ['Food chemistry','Food_chemistry','Does the science make the hobby any less corny?','Food chemistry offers explanations for practical changes cooks can observe and repeat.']
  ],
  motivation: [
    ['Self-determination theory','Self-determination_theory','When does advice support agency instead of preaching at people?','Self-determination theory examines motivation in relation to autonomy, competence, and relatedness.'],
    ['Placebo','Placebo','Could expectations explain why the same line lands differently?','Expectations can shape responses, but an observed improvement may have multiple explanations.'],
    ['Motivation','Motivation','What distinguishes a memorable quote from something that changes behavior?','Motivation concerns forces that initiate and sustain behavior; repeating an idea is not evidence of a behavioral change.']
  ]
};

const budgetSchema = `CREATE TABLE IF NOT EXISTS research_budget (
  utc_day TEXT NOT NULL,
  provider TEXT NOT NULL,
  used INTEGER NOT NULL CHECK (used > 0),
  PRIMARY KEY(utc_day,provider)
)`;

export async function reserveBudget(db, provider, cap, period = 'day') {
  if (!provider || !Number.isSafeInteger(cap) || cap < 1) return false;
  const key = period === 'month' ? "strftime('%Y-%m','now')" : "date('now')";
  const statement=()=>db.prepare(`
    INSERT INTO research_budget (utc_day,provider,used) VALUES (${key},?,1)
    ON CONFLICT(utc_day,provider) DO UPDATE SET used=used+1 WHERE used < ?
    RETURNING used
  `).bind(provider,cap).first();
  try {
    return !!await statement();
  } catch (error) {
    if (!/no such table: (?:main\.)?research_budget/i.test(error?.message ?? '')) return false;
    try {
      await db.prepare(budgetSchema).run();
      return !!await statement();
    } catch {
      return false;
    }
  }
}

export function reserveLookup(db, provider) {
  return reserveBudget(db, provider, provider==='web' ? 8 : provider==='wiki' ? 36 : 0);
}

export async function studyVisit(env, topic, plan, request = fetch) {
  const depth=plan.location==='relay' ? 3 : 1;
  const findings=[];
  const explored=new Set([topic.slug]);
  let current=topic;
  const guarded=async (url,options)=>{
    const host=new URL(url).hostname;
    const provider=host==='api.search.brave.com' ? 'web' : host==='en.wikipedia.org' ? 'wiki' : null;
    if (!provider || !await reserveLookup(env.DB,provider)) throw new Error('Research allowance reached');
    return request(url,options);
  };
  for (let step=0;step<depth;step++) {
    const result=await collectVisitResearch(current,env.RESEARCH_MODE==='live',guarded,env.BRAVE_SEARCH_API_KEY);
    findings.push({question:current.activity,...result});
    if (step+1===depth) break;
    const stems=result.observation.toLowerCase();
    const topicLinks=links[plan.interest] ?? links.networks;
    const lead=/cause|control|structure|measur|signal|process|network/.test(stems) ? 0 :
      /public|cultur|commun|social|people|flavor/.test(stems) ? 2 : 1;
    const next=[0,1,2].map(offset=>topicLinks[(lead+offset)%topicLinks.length]).find(([,slug])=>!explored.has(slug));
    if (!next) break;
    const [title,slug,activity,note]=next;
    explored.add(slug);
    current={title,slug,activity,note,passage:0};
  }
  return { location:plan.location, interest:plan.interest, findings };
}
