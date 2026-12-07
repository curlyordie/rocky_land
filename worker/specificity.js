// How specific and real-world an article is, from free Wikipedia signals only: the short description, categories,
// readers per day (MediaWiki's pageviews), article length, and the shape of the title.
//
// The research cron used to take whatever "morelike" or "random" returned, so he drifted from a forest to a fern to a
// season of a German women's cup. This scores candidates so he reads stories, people, places, teams, companies, events and
// things, and skips broad fields ("Science"), abstract ideas, lists, stubs and endless numbered siblings.
// Everything here is pure and offline-testable. Fields that are missing never count against a page.

export const scoreLimits = Object.freeze({
  explore: 45,   // lowest score he will read while exploring
  follow: 40,    // lowest score for a link he follows in a chain
  lead: 60,      // a page this strong is a "lead": something that might grab him
  adopt: 75,     // lead strength (plus a bonus for related reads) at which he adopts it as a fascination
  adoptFloor: 60 // adoption gets easier the longer he goes without one, down to this
});

// Broad fields and abstract concepts: never a fascination, never worth a visit on their own.
export const broadTopics = new Set([
  'science', 'physics', 'chemistry', 'biology', 'mathematics', 'maths', 'philosophy', 'psychology', 'sociology', 'economics', 'history', 'geography',
  'technology', 'engineering', 'medicine', 'art', 'music', 'literature', 'religion', 'politics', 'society', 'culture', 'nature', 'life', 'universe',
  'self-help', 'self help', 'self-improvement', 'personal development', 'motivation', 'productivity', 'mindfulness', 'happiness', 'success', 'leadership',
  'astronomy', 'geology', 'ecology', 'anthropology', 'linguistics', 'law', 'education', 'business', 'finance', 'sport', 'sports', 'food', 'cooking',
  'energy', 'matter', 'time', 'space', 'knowledge', 'mind', 'human', 'animal', 'plant', 'earth', 'world', 'water', 'computer science', 'artificial intelligence',
  'quantum mechanics', 'evolution', 'ethics', 'logic', 'metaphysics', 'epistemology', 'consciousness', 'thought', 'language', 'communication', 'information',
  'entertainment', 'game', 'games', 'film', 'television', 'internet', 'media', 'transport', 'architecture', 'agriculture', 'mythology', 'folklore'
]);

const plural = source => new RegExp('\\b(?:' + source + ')(?:s|es)?\\b', 'i');
const occupations = 'mountaineer|explorer|inventor|engineer|architect|chef|footballer|player|athlete|boxer|racer|driver|pilot|astronaut|musician|singer|rapper|composer|guitarist|drummer|dj|producer|director|actor|actress|comedian|painter|sculptor|photographer|designer|entrepreneur|businessman|businesswoman|spy|outlaw|gangster|thief|forger|pirate|adventurer|sailor|cyclist|swimmer|runner|climber|chess player|poker player|gamer|streamer|youtuber|writer|author|journalist|broadcaster';
const kinds = [
  ['event', plural('disaster|accident|incident|crash(?:es)?|sinking|shipwreck|explosion|fire|collapse|earthquake|eruption|famine|heist|robbery|robberi|theft|burglary|raid|escape|scandal|affair|hoax|mutiny|siege|expedition|voyage|rescue|strike|riot|protest|festival|trial|race|rally|final|derby|derbie|rivalry|rivalrie|feud|battle|campaign|summit|flood|storm|hurricane|blackout|outbreak|contest|auction|smuggling|fraud|swindle|rebellion|revolution|coup|stunt|record attempt')],
  ['person', new RegExp('\\b(?:births|living people|deaths)\\b|^(?:[A-Z][\\w\'.-]*\\s){0,3}(?:[a-z]+\\s){0,2}(?:' + occupations + ')\\b|\\b(?:American|British|Scottish|English|French|German|Italian|Spanish|Japanese|Canadian|Australian|Irish|Welsh|Dutch|Brazilian|Argentine|Russian|Indian|Chinese)\\s(?:' + occupations + ')\\b', 'i')],
  ['place', plural('building|castle|palace|bridge|tunnel|tower|skyscraper|stadium|arena|station|museum|theatre|theater|cinema|hotel|lighthouse|market|bazaar|street|road|square|district|neighbou?rhood|quarter|island|ghost town|venue|nightclub|club|pub|cafe|café|restaurant|mall|department store|canal|dam|railway|railroad|metro|subway|airport|harbou?r|fortress|monastery|cathedral|mosque|temple|prison|asylum|amusement park|theme park|zoo|cave|mine')],
  ['organisation', plural('company|brand|manufacturer|retailer|airline|corporation|conglomerate|organi[sz]ation|record label|newspaper|magazine|publisher|studio|franchise|chain|startup|bank|team|football club|band|collective|crew|gang|league|agency|firm|brewery|distillery|carmaker|automaker|toy maker|developer')],
  ['invention', plural('invention|machine|device|vehicle|engine|aircraft|airliner|locomotive|motorcycle|bicycle|camera|console|computer|calculator|instrument|synthesi[sz]er|gadget|toy|satellite|spacecraft|rocket|submarine|ship|train|tram|robot|operating system|protocol|programming language|website')],
  ['mystery', plural('mystery|mysterious|disappearance|unsolved|conspiracy|legend|myth|ghost|cryptid|curse|haunted|unexplained|urban legend|cold case|treasure|lost city')],
  ['game', plural('video game|board game|card game|arcade|puzzle|tabletop|game show|esports|chess|poker|toy line|game console')],
  ['scene', plural('subculture|music genre|genre|music scene|youth culture|dance style|movement|fandom|club culture|rave|scene')],
  ['food', plural('dish|cuisine|beverage|cheese|cocktail|sauce|pastry|street food|soup|sweet|dessert|snack|bread|noodle|sausage|spirit|liqueur|beer|whisk(?:e)?y|wine|coffee|tea|sandwich|confection|candy')]
];
const kindPhrase = { event: 'an event', person: 'a person', place: 'a place', organisation: 'an organisation', invention: 'an invention', mystery: 'a mystery', game: 'a game', scene: 'a scene or subculture', food: 'a food or drink' };

// Descriptions of whole fields, concepts and classes of thing: not a specific subject.
const broadDescription = /^(?:the\s+)?(?:branch|field|study|science|discipline|concept|process|set|type|group|class|family|genus|species|term|idea|theory|principle|phenomenon|method|technique|practice|system|body)\b|\b(?:academic discipline|field of study|branch of|systematic (?:enterprise|endeavou?r)|study of|science of|class of|type of|form of|set of|group of|way of|process of|state of being|abstract|philosophical|school of thought|scientific theory)\b/i;
const broadCategory = /\b(processes|phenomena|main topic articles|fundamental|academic disciplines|disciplines|concepts in|branches of|self-help|ethical (?:theories|principles)|theories of|schools of thought|philosophical concepts|scientific method|human behaviou?r|mental processes)\b/i;
const notAnArticle = /\b(disambiguation|set index|list article|wikimedia (?:list|disambiguation|set index)|surname|given name)\b/i;
const recurringEdition = /\b(seasons?|episodes?|elections?|championships?|tournaments?|cups?|games|leagues?|series|finals|squads?)\b/i;
const fiction = /\b(film|novel|television series|tv series|sitcom|fictional|anime|manga|comic|album|single|song|ep|soundtrack|musical|web series|play)\b/i;
const meta = /^(?:list|lists|index|outline|timeline|glossary|comparison|bibliography|history|overview|history and (?:development|culture)|terminology|category) of\b/i;

export const seriesKey = title => {
  const key = String(title ?? '').toLowerCase().replace(/\d+(?:\s?[–-]\s?\d+)?/g, '#').replace(/\s+/g, ' ').trim();
  return key.includes('#') ? key : null;
};

export function viewsOf(page) {
  if (Number.isFinite(page?.views)) return page.views;
  const days = Object.values(page?.pageviews ?? {}).filter(value => Number.isFinite(value));
  return days.length ? days.reduce((sum, value) => sum + value, 0) / days.length : null;
}

export const categoriesOf = page => (page?.categories ?? []).map(item => String(item?.title ?? item).replace(/^Category:/, ''));
const hasSignals = page => Boolean(page?.description || (page?.categories?.length ?? 0) || Number.isFinite(page?.length) || viewsOf(page) !== null);

// -> { score 0..100, kind, reject, reasons[] }. null means there was nothing to judge by, so callers should not filter on it.
export function specificity(page) {
  if (!page || !hasSignals(page)) return null;
  const title = String(page.title ?? '').replace(/_/g, ' ');
  const description = String(page.description ?? '');
  const categories = categoriesOf(page);
  const text = `${description} ${categories.join(' ')}`;
  const reasons = [];
  const rejected = reason => ({ score: 0, kind: null, reject: true, reasons: [reason] });
  if (broadTopics.has(title.toLowerCase())) return rejected('a broad field, not a specific subject');
  if (meta.test(title) || /^(?:\d{4}|\d{4}[–-]\d{2,4})\s/.test(title) && recurringEdition.test(title)) return rejected('a list or a numbered edition');
  if (notAnArticle.test(description) || categories.some(item => notAnArticle.test(item) || /\b(seasons|episodes)\b/i.test(item) || /\bdisambiguation\b/i.test(item))) return rejected('a list, disambiguation or one season of something');
  let score = 20;
  const views = viewsOf(page);
  const broad = broadDescription.test(description) || categories.some(item => broadCategory.test(item));
  const madeUp = !broad && fiction.test(description) && !/\b(video game|board game)\b/i.test(description);
  const found = broad || madeUp ? [] : kinds.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
  const kind = found[0] ?? null;
  if (kind) { score += 28; reasons.push('it is ' + kindPhrase[kind]); }
  if (kind === 'person' && views !== null && views < 100) score -= 8;
  if (found.length > 1) score += Math.min(8, (found.length - 1) * 4);
  if (/\b(1[5-9]\d\d|20\d\d)\b/.test(description) || /[A-Z][a-z]+ [A-Z][a-z]+/.test(description)) score += 4;
  if (broad) { score -= 38; reasons.push('it reads like a field or a concept'); }
  if (madeUp) { score -= 28; reasons.push('fiction rather than the real world'); }
  if (views !== null) {
    score += views < 5 ? -25 : views < 20 ? -12 : views < 50 ? 0 : views < 200 ? 8 : views < 1000 ? 14 : 18;
    if (views >= 50) reasons.push(`about ${Math.round(views).toLocaleString('en-GB')} readers a day`);
  }
  if (Number.isFinite(page.length)) {
    score += page.length < 3000 ? -20 : page.length < 8000 ? -5 : page.length < 90000 ? 8 : 5;
    if (page.length >= 20000) reasons.push('a long, well-covered article');
  }
  // An article with many categories is usually a thing people care to organise; a one-liner stub is not.
  if (categories.length >= 6) score += 3;
  return { score: Math.max(0, Math.min(100, Math.round(score))), kind, reject: false, broad, reasons };
}

// One short, human reason why a page grabbed him, from the same signals.
export function whyGrabbed(page, spec, related = 0) {
  const bits = spec?.reasons?.length ? spec.reasons.filter(item => !/^it is/.test(item)).slice(0, 2) : [];
  const what = page.description ? page.description.charAt(0).toLowerCase() + page.description.slice(1) : 'something I hadn’t looked at properly';
  const first = related >= 2 ? `I kept landing on connected stories in one visit and this was the best of them: ${what}` : `${what[0].toUpperCase() + what.slice(1)}. I couldn’t stop thinking about it`;
  return (first + (bits.length ? ' (' + bits.join(', ') + ')' : '') + '.').replace(/\.\.$/, '.');
}

// Where explore-mode looks for real stories: Wikipedia categories (exact, shallow) and plain keyword searches. Validated against the live API.
export const storySeeds = [
  { q: 'incategory:"Bank robberies"', random: true }, { q: 'incategory:"Aviation accidents and incidents"', random: true },
  { q: 'incategory:"Mountaineering disasters"', random: true }, { q: 'incategory:"Shipwrecks"', random: true }, { q: 'incategory:"Maritime incidents"', random: true },
  { q: 'incategory:"Association football rivalries"', random: true }, { q: 'incategory:"Sports rivalries"', random: true }, { q: 'incategory:"Sports controversies"', random: true },
  { q: 'incategory:"Hoaxes"', random: true }, { q: 'incategory:"Impostors"', random: true }, { q: 'incategory:"Counterfeiters"', random: true },
  { q: 'incategory:"Prison escapes"', random: true }, { q: 'incategory:"Corporate scandals"', random: true }, { q: 'incategory:"Financial scandals"', random: true },
  { q: 'incategory:"Political scandals"', random: true }, { q: 'incategory:"Smuggling"', random: true }, { q: 'incategory:"Pirates"', random: true },
  { q: 'incategory:"Treasure troves"', random: true }, { q: 'incategory:"Subcultures"', random: true }, { q: 'incategory:"Youth culture"', random: true },
  { q: 'incategory:"Music scenes"', random: true }, { q: 'incategory:"Music venues"', random: true }, { q: 'incategory:"Nightclubs"', random: true },
  { q: 'incategory:"Record labels"', random: true }, { q: 'incategory:"Video game franchises"', random: true }, { q: 'incategory:"Arcade games"', random: true },
  { q: 'incategory:"Video game consoles"', random: true }, { q: 'incategory:"Board games"', random: true }, { q: 'incategory:"Street food"', random: true },
  { q: 'incategory:"Department stores"', random: true }, { q: 'incategory:"Hotels"', random: true }, { q: 'incategory:"Lighthouses"', random: true },
  { q: 'incategory:"Suspension bridges"', random: true }, { q: 'incategory:"Skyscrapers"', random: true }, { q: 'incategory:"Tunnels"', random: true },
  { q: 'incategory:"Stadiums"', random: true }, { q: 'incategory:"Expeditions"', random: true }, { q: 'incategory:"Explosions"', random: true },
  { q: 'incategory:"Earthquakes"', random: true }, { q: 'incategory:"Famines"', random: true }, { q: 'incategory:"Ghost towns"', random: true },
  { q: 'famous heist stolen never recovered' }, { q: 'unsolved disappearance mystery' }, { q: 'bitter rivalry between two clubs derby' },
  { q: 'metro system opened construction history' }, { q: 'company collapse founder scandal' }, { q: 'underground music scene 1980s clubs' },
  { q: 'shipwreck rediscovered wreck found' }, { q: 'mountaineering expedition tragedy' }, { q: 'daring escape plan' }, { q: 'lost film rediscovered' },
  { q: 'invention that failed spectacularly' }, { q: 'historic landmark restoration controversy' }, { q: 'arcade cabinet classic game history' },
  { q: 'legendary restaurant founded family recipe' }, { q: 'record-breaking world record attempt' }, { q: 'cult following fans convention' }
];
