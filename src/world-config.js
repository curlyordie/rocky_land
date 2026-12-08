export const rocky = { name: 'Rocky', stone: '#a8adc8', scarf: '#ff754d', feet: '#454258', scale: 1.13 };
// Rocky's black and tan sausage dog. Rename him here and the game, chat and voice all follow.
export const pet = { name: 'Ricky', coat: '#1d1b24', tan: '#c47a3a', nose: '#0c0b10', scale: 1 };

export const landmarks = {
  relay: {
    name: 'Relay Net Café', short: 'Net Café', sign: 'RELAY', suffix: 'NET CAFÉ', theme: 'network',
    center: [-10.4, -7.0], size: [8.8, 5.8, 4.1], stop: [-10.4, -3.1], front: [0, 1],
    color: '#55edff', walls: '#393c6e', subject: 'Networks & digital culture',
    description: 'Old terminals, local message boards, and a view of the network running under the street.',
    lessons: [
      ['Tracing a packet across the neighborhood mesh', 'A mesh can route around a node that goes offline.'],
      ['Reading the café’s neighborhood archive', 'Local bulletin boards were a way for nearby computers to share news before the web.'],
      ['Looking up how the café finds its servers', 'DNS translates human-readable names into addresses computers can use.']
    ]
  },
  university: {
    name: 'Glassline University', short: 'University', sign: 'GLASSLINE', suffix: 'UNIVERSITY', theme: 'science',
    center: [8.5, -7.7], size: [10.0, 6.6, 6.9], stop: [8.5, -3.35], front: [0, 1],
    color: '#a8a3ff', walls: '#454374', subject: 'Science & city systems',
    description: 'An open night campus with an observatory, public lectures, and a room full of city maps.',
    lessons: [
      ['Sketching the campus observatory', 'A telescope’s aperture determines how much light it can gather.'],
      ['Looking at a map of the city’s warmer blocks', 'Street trees cool their surroundings through shade and evaporation.'],
      ['Sitting in on a lesson about streetlights', 'Light-emitting diodes produce light when current crosses a semiconductor junction.']
    ]
  },
  kitchen: {
    name: 'Lantern Kitchen', short: 'Kitchen', sign: 'LANTERN', suffix: 'KITCHEN', theme: 'food',
    center: [9.3, 7.8], size: [8.3, 5.9, 3.75], stop: [14.52, 7.8], front: [1, 0],
    color: '#ff6589', walls: '#63384d', subject: 'Cooking & food science',
    description: 'A late-night noodle counter tucked under warm lanterns. There’s always room at the end of the bar.',
    lessons: [
      ['Watching the cook build a bowl of broth', 'Glutamates in ingredients like kombu contribute to umami.'],
      ['Timing a batch of noodles at the counter', 'Cooling cooked noodles slows the softening that continues after draining.'],
      ['Comparing the kitchen’s pickles', 'Lactic acid bacteria make many naturally fermented foods more acidic.']
    ]
  },
  pub: {
    name: 'The Last Light', short: 'Pub', sign: 'LAST LIGHT', suffix: 'PUBLIC HOUSE', theme: 'music',
    center: [-10.0, 7.3], size: [8.6, 5.6, 3.7], stop: [-4.69, 7.3], front: [1, 0],
    color: '#ffaf58', walls: '#604053', subject: 'Music & local stories',
    description: 'A corner pub with a little stage, worn booths, and a pinboard full of neighborhood history.',
    lessons: [
      ['Listening to the set at The Last Light', 'Syncopation places emphasis where a listener might expect a weaker beat.'],
      ['Reading the old gig posters behind the bar', 'Posters and flyers can preserve local history that never made the newspapers.'],
      ['Watching the band tune up', 'An octave spans a doubling of frequency.']
    ]
  },
  diner: {
    name: 'Orbit Diner', short: 'Diner', sign: 'ORBIT', suffix: 'ALL NIGHT DINER', theme: 'coffee',
    center: [17.0, 0.4], size: [3.5, 6.1, 3.25], stop: [17, 4.57], front: [0, 1],
    color: '#70ffc8', walls: '#34536b', subject: 'Coffee & sensory science',
    description: 'A chrome-sided café with a mint sign and a rotating list of coffees on the wall.',
    lessons: [
      ['Comparing two coffees at Orbit Diner', 'Finer grounds expose more surface area to the water during brewing.'],
      ['Watching the diner dial in a new roast', 'Water temperature affects how quickly compounds are extracted from coffee.'],
      ['Taking notes on the aroma from the grinder', 'Smell contributes much of what we perceive as flavor.']
    ]
  },
  // Everyday places. Rocky shops and sleeps here; he does not study at them.
  market: {
    name: 'Night Owl Market', short: 'Shop', sign: 'NIGHT OWL', suffix: 'SUPERMARKET · 24/7', theme: 'market', everyday: true,
    center: [16.6, -8.45], size: [4.6, 5.0, 3.55], stop: [16.6, -5.05], front: [0, 1],
    color: '#9dff6a', walls: '#33524a', subject: 'Food, water & Ricky’s kibble',
    description: 'A bright all-night supermarket. Rocky stocks up on food and water here, and never leaves without Ricky’s kibble.',
    lessons: [
      ['Reading the labels in the water aisle', 'Bottled water is often just filtered tap water with minerals added back.'],
      ['Comparing bags of dog food', 'Dogs need more protein for their size than people do.'],
      ['Watching the night shift restock the shelves', 'Supermarkets put everyday staples at the back so shoppers walk past everything else.']
    ]
  },
  home: {
    name: 'Rocky’s House', short: 'Home', sign: 'ROCKY’S', suffix: 'HOUSE', theme: 'home', everyday: true,
    center: [-17.25, 9.0], size: [3.1, 2.9, 2.35], stop: [-17.25, 6.3], visit: [-17.25, 6.55], front: [0, -1],
    color: '#ffc36b', walls: '#6a4e5a', subject: 'Where Rocky sleeps · Ricky’s kennel',
    description: 'A little hut at the quiet end of the ward, with Ricky’s kennel by the door.',
    lessons: [
      ['Lying awake listening to the rain on the roof', 'Rain sounds louder on a metal roof because thin sheets vibrate easily.'],
      ['Counting Ricky’s snores', 'Dogs dream during REM sleep, just like people.'],
      ['Setting the alarm for the morning', 'Light in the morning helps reset the body clock.']
    ]
  },
  garden: {
    name: 'Lakeside Garden', short: 'Garden', theme: 'garden', everyday: true, enter: false, outdoor: true,
    center:[15.8,-12.9], size:[7.6,1.0,0], stop:[16.3,-12.06], front:[0,1],
    color:'#9acc8b', subject:'Rocky’s plants and lakeside path',
    description:'A strip of ground above the water where Rocky tries out his own ideas.',
    lessons:[
      ['Walking the garden path','The lake makes the air feel cooler here.'],
      ['Checking the soil','The shady end of the patch stays damp longer.'],
      ['Looking for birds','A moving shadow can make the first bird take off and the others follow.']
    ]
  },
  lake: {
    name: 'Mercury Lake', short: 'Lake', theme: 'lake', everyday: true, enter: false, outdoor: true,
    center: [22.5,-19.7], size: [19.4,12.1,0], stop: [22.5,-16.85], front: [0,1],
    color: '#86dbe9', subject: 'North pier and rowboat',
    description: 'Follow the path behind the university to the pier. Rocky and Ricky sometimes take the rowboat out.',
    lessons: [
      ['Watching the far bank', 'Mist makes the far lights look soft around the edges.'],
      ['Watching the wake', 'The boat leaves two rows of ripples in its wake.'],
      ['Tying up the boat', 'The quietest part of the pier is just past the lamps.']
    ]
  },
  // The big chalk wall at the south end of the avenue. Rocky draws what he has been reading about; the gallery of older pictures sits beside it.
  wall: {
    name: 'Rocky’s Chalk Wall', short: 'Wall', sign: 'CHALK WALL', suffix: 'GALLERY', theme: 'wall', everyday: true, enter: false,
    center: [0, 11.9], size: [9.6, .8, 3.9], stop: [2.9, 10.45], visit: [-1.9, 9.6], front: [0, -1],
    color: '#ff9bd2', walls: '#2f2a4d', subject: 'Rocky’s drawings · the gallery',
    description: 'A huge slate wall where Rocky chalks up whatever he has been reading about, with his older pictures hung beside it.',
    lessons: [
      ['Looking over the chalk wall', 'Chalk is mostly calcium carbonate, the compressed shells of tiny sea creatures.'],
      ['Wiping down a corner of the slate', 'Slate splits into flat sheets because its minerals line up under pressure.'],
      ['Picking out a fresh stick of chalk', 'Blackboard chalk is usually gypsum these days, which makes less dust than limestone.']
    ]
  }
};

// Places Rocky studies at. Kept separate so adding everyday places never reshuffles his lessons.
export const studyVenues = Object.keys(landmarks).filter(id => !landmarks[id].everyday);
// Ricky's kennel sits beside the front door of Rocky's House, facing the street (-z).
// door is where Ricky walks in from, bed is where he curls up, visit is where a visitor stands to see him.
export const kennel = { center: [-15.15, 7.0], size: [.9, .95], facing: -1, door: [-15.15, 6.2], bed: [-15.15, 6.72], visit: [-15.15, 5.45] };
export const frontDoor = place => [place.center[0], place.center[1] + place.front[1] * (place.size[1] / 2 + .25)];
// Walkable hut interior: origin is the middle of the room, +z is the front door (street side).
export const homeInterior = {
  bounds: [3.45, 2.55],
  blocks: [
    [-3.2, -2.45, -0.35, -0.55],
    [1.55, -2.45, 3.2, -1.05]
  ],
  lanes: [[0, .2], [-.2, .8], [.9, .5], [0, 1.35], [-1.1, .6]],
  spawn: [0, 1.45],
  exit: [0, 2.05],
  bed: [-1.55, -1.35],
  window: [3.15, -.15]
};
// Rocky sleeps through the small hours in Dubai (1am to 6am, UTC+4), or whenever he runs out of energy.
export const night = { startUtc: 21, endUtc: 2 };
export const isNight = time => {
  const hour = new Date(time).getUTCHours();
  return night.startUtc > night.endUtc ? hour >= night.startUtc || hour < night.endUtc : hour >= night.startUtc && hour < night.endUtc;
};
// UTC date the current night started (the evening of 21:00 UTC). Null during the day.
export const sleepNightId = time => {
  const date = new Date(time);
  if (Number.isNaN(+date)) return null;
  const hour = date.getUTCHours();
  if (hour >= night.endUtc && hour < night.startUtc) return null;
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  if (hour < night.endUtc) start.setUTCDate(start.getUTCDate() - 1);
  return start.toISOString().slice(0, 10);
};

// Where the picture and the gallery hang, as world x offsets from the middle of the wall. A visitor facing the wall (looking south) sees the main picture on the left, the gallery on the right.
export const wallLayout = { board: { x: 2.15, y: 2.0, w: 4.6, h: 3.23 }, gallery: { x: -2.35, y: 2.05, w: 3.2, h: 2.4 }, rockyRange: [.5, 3.9], rockyZ: 10.5 };

export const district = { name: 'Neon Ward', bounds: [19.5, 12.8], spawn: [1.25, 3.92] };
const formerLocations = { cabin: 'relay', garden: 'kitchen', pond: 'pub', lookout: 'university' };

// Buildings Rocky has put up himself (ids like rocky-3). The browser fills this from the snapshot.
const built = new Map();
export function setBuiltPlaces(places = []) {
  built.clear();
  for (const place of places) built.set(place.id, place);
}
export const builtPlaces = () => [...built.values()];
export const placeOf = id => (Object.hasOwn(landmarks, id) ? landmarks[id] : built.get(id)) ?? null;

export function cityLocation(location) {
  return (Object.hasOwn(landmarks, location) && location) ||
    (Object.hasOwn(formerLocations, location) && formerLocations[location]) || (built.has(location) && location) || null;
}

export function lessonAt(location, slot) {
  const place = Object.hasOwn(landmarks, location) && landmarks[location];
  if (!place || !Number.isSafeInteger(slot) || slot < 0) return null;
  const [activity, note] = place.lessons[Math.floor(slot / studyVenues.length) % place.lessons.length];
  return { activity, note };
}
