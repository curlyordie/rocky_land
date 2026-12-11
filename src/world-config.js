import { cottages, lookout as lookoutSpot, mapBounds, setFlatPads } from './world-map.js';
export const rocky = { name: 'Rocky', stone: '#a8adc8', scarf: '#ff754d', feet: '#454258', scale: 1.13 };
// Ricky's black-and-tan character palette.
export const pet = { name: 'Ricky', coat: '#1d1b24', tan: '#c47a3a', nose: '#0c0b10', scale: 1 };

export const landmarks = {
  relay: {
    name: 'Relay Net Café', short: 'Net Café', sign: 'RELAY', suffix: 'NET CAFÉ', theme: 'network',
    center: [-10.4, -7.6], size: [8.8, 5.8, 4.1], stop: [-10.4, -3.75], front: [0, 1],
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
    center: [9.0, -8.0], size: [10.0, 6.6, 6.9], stop: [9.0, -3.75], front: [0, 1],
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
    center: [8.6, 7.6], size: [8.3, 5.9, 3.75], stop: [8.6, 3.75], front: [0, -1],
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
    center: [-10.5, 7.5], size: [8.6, 5.6, 3.7], stop: [-10.5, 3.75], front: [0, -1],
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
    center: [17.6, 7.6], size: [3.5, 6.1, 3.25], stop: [17.6, 3.75], front: [0, -1],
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
    center: [17.8, -7.4], size: [4.6, 5.0, 3.55], stop: [17.8, -3.75], front: [0, 1],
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
    center: [-25.5, 16.0], size: [3.1, 2.9, 2.35], stop: [-25.5, 13.3], visit: [-25.5, 13.55], front: [0, -1],
    color: '#ffc36b', walls: '#6a4e5a', subject: 'Where Rocky sleeps · Ricky’s kennel',
    description: 'A little hut on Willow Lane in the leafy end of town, with a garden, a brook out the back and Ricky’s kennel by the door.',
    lessons: [
      ['Lying awake listening to the rain on the roof', 'Rain sounds louder on a metal roof because thin sheets vibrate easily.'],
      ['Counting Ricky’s snores', 'Dogs dream during REM sleep, just like people.'],
      ['Setting the alarm for the morning', 'Light in the morning helps reset the body clock.']
    ]
  },
  garden: {
    name: 'Lakeside Garden', short: 'Garden', theme: 'garden', everyday: true, enter: false, outdoor: true,
    center:[8,-19], size:[8.6,4.0,0], stop:[8,-16.6], front:[0,1],
    color:'#9acc8b', subject:'Rocky’s plants on the lake path',
    description:'A fenced bed on the meadow between the university and the lake, where Rocky tries out his own ideas.',
    lessons:[
      ['Walking the garden path','The lake makes the air feel cooler here.'],
      ['Checking the soil','The shady end of the patch stays damp longer.'],
      ['Looking for birds','A moving shadow can make the first bird take off and the others follow.']
    ]
  },
  lake: {
    name: 'Mercury Lake', short: 'Lake', theme: 'lake', everyday: true, enter: false, outdoor: true,
    center: [22,-36], size: [20,20,0], stop: [22,-24.15], front: [0,1],
    color: '#86dbe9', subject: 'North pier and rowboat',
    description: 'Take Lake Road north past the university to the round lake and the pier. Rocky and Ricky sometimes take the rowboat out.',
    lessons: [
      ['Watching the far bank', 'Mist makes the far lights look soft around the edges.'],
      ['Watching the wake', 'The boat leaves two rows of ripples in its wake.'],
      ['Tying up the boat', 'The quietest part of the pier is just past the lamps.']
    ]
  },
  gallery: {
    name:'Afterimage Gallery', short:'Gallery', sign:'AFTERIMAGE', suffix:'GALLERY & PRINT ROOM', theme:'gallery',
    center:[-10.5,17.0], size:[6.0,5.0,3.8], stop:[-6.45,17.0], front:[1,0],
    color:'#ef9ecf', walls:'#50405f', subject:'Painting, prints and sculpture',
    description:'Study original works through reproductions in the print room, from woodcuts to oil painting and sculpture.',
    lessons:[['Looking over the print room','Flat colour, ink, paper and scale all change how a reproduction reads.']]
  },
  // The big chalk wall closing off the south side of Wall Square. Rocky draws what he has been reading about; the gallery of older pictures sits beside it.
  wall: {
    name: 'Rocky’s Chalk Wall', short: 'Wall', sign: 'CHALK WALL', suffix: 'GALLERY', theme: 'wall', everyday: true, enter: false,
    center: [0, 21.2], size: [9.6, .8, 3.9], stop: [2.9, 19.75], visit: [-1.9, 18.9], front: [0, -1],
    color: '#ff9bd2', walls: '#2f2a4d', subject: 'Rocky’s drawings · the gallery',
    description: 'A huge slate wall where Rocky chalks up whatever he has been reading about, with his older pictures hung beside it.',
    lessons: [
      ['Looking over the chalk wall', 'Chalk is mostly calcium carbonate, the compressed shells of tiny sea creatures.'],
      ['Wiping down a corner of the slate', 'Slate splits into flat sheets because its minerals line up under pressure.'],
      ['Picking out a fresh stick of chalk', 'Blackboard chalk is usually gypsum these days, which makes less dust than limestone.']
    ]
  },
  playpark: {
    name:'Ricky’s Play Park', short:'Play Park', theme:'playpark', everyday:true, enter:false, outdoor:true,
    center:[14.6,22.5], size:[8,5,0], stop:[12.1,20.5], front:[0,-1],
    color:'#9ee4c4', subject:'An open lawn with a ball launcher',
    description:'A quiet patch in the park. There is a ball launcher beside the low rails.',
    lessons:[['Looking at the worn grass','The ground is worn smooth in some spots and almost untouched in others.']]
  },
  // A bench on top of the hill north-west of town, looking out over the rooftops and the lake.
  lookout: {
    name: 'Hilltop Lookout', short: 'Lookout', theme: 'lookout', everyday: true, enter: false, outdoor: true,
    center: lookoutSpot.bench, size: [2.2, 1.2, 0], stop: lookoutSpot.stop, front: lookoutSpot.facing,
    color: '#ffd28c', subject: 'A bench above the town',
    description: 'Follow the gravel trail up from Lake Road. There’s a bench at the top with the whole town and the lake below it.',
    lessons: [
      ['Watching the lights come on below', 'From up here the main roads show up first, then the side streets fill in.'],
      ['Following the river out of town', 'Rivers wander more on flat ground, where the water has less reason to go straight.'],
      ['Counting rooftops from the bench', 'Distant things look bluer because the air between scatters blue light.']
    ]
  }
};

// Places Rocky studies at. Kept separate so adding everyday places never reshuffles his lessons.
export const studyVenues = Object.keys(landmarks).filter(id => !landmarks[id].everyday);
// Ricky's kennel sits beside the front door of Rocky's House, facing the street (-z).
// door is where Ricky walks in from, bed is where he curls up, visit is where a visitor stands to see him.
const [homeX, homeZ] = landmarks.home.center;
export const kennel = { center: [homeX + 2.1, homeZ - 2.0], size: [.9, .95], facing: -1, door: [homeX + 2.1, homeZ - 2.8], bed: [homeX + 2.1, homeZ - 2.28], visit: [homeX + 2.1, homeZ - 3.55] };
export const frontDoor = place => {
  const reach=place.size[place.front[0] ? 0 : 1]/2+.25;
  return place.center.map((value,index)=>value+place.front[index]*reach);
};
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
// rockyRange and rockyZ are world positions where Rocky stands to draw: x along the wall, z just in front of it.
const [wallX, wallZ] = landmarks.wall.center;
export const wallLayout = { board: { x: 2.15, y: 2.0, w: 4.6, h: 3.23 }, gallery: { x: -2.35, y: 2.05, w: 3.2, h: 2.4 }, rockyRange: [wallX + .5, wallX + 3.9], rockyZ: wallZ - 1.4 };

// spawn is where a visitor arrives: on the pavement by the crossroads, looking up Lake Road.
export const district = { name: 'Neon Ward', bounds: [Math.max(-mapBounds[0], mapBounds[2]), Math.max(-mapBounds[1], mapBounds[3])], spawn: [1.25, 3.6] };
// Keep the ground level under every building, the kennel and the cottages.
setFlatPads([
  ...Object.values(landmarks).filter(place => !place.outdoor).map(({ center: [x, z], size: [w, d] }) => [x - w / 2 - 1.2, z - d / 2 - 1.2, x + w / 2 + 1.2, z + d / 2 + 1.2]),
  ...cottages.map(({ center: [x, z], size: [w, d] }) => [x - w / 2 - 1.6, z - d / 2 - 1.6, x + w / 2 + 1.6, z + d / 2 + 1.6]),
  [landmarks.garden.center[0] - 5.2, landmarks.garden.center[1] - 3, landmarks.garden.center[0] + 5.2, landmarks.garden.center[1] + 3],
  [-9, 10.6, 9, 24.5]
]);
export const cottagePlaces=cottages.map((place,i)=>{
  const depth=place.front[0] ? place.size[0] : place.size[1];
  return {...place,id:'cottage-'+(i+1),name:'Willow Lane Cottage '+(i+1),theme:'cottage',sign:'WILLOW LANE',
    suffix:'COTTAGE '+(i+1),subject:'A house on Willow Lane',
    stop:place.center.map((value,axis)=>value+place.front[axis]*(depth/2+.95))};
});
const cottageById=new Map(cottagePlaces.map(place=>[place.id,place]));
const formerLocations = { cabin: 'relay', garden: 'kitchen', pond: 'pub', lookout: 'university' };

// Buildings Rocky has put up himself (ids like rocky-3). The browser fills this from the snapshot.
const built = new Map();
export function setBuiltPlaces(places = []) {
  built.clear();
  for (const place of places) built.set(place.id, place);
}
export const builtPlaces = () => [...built.values()];
export const placeOf = id => (Object.hasOwn(landmarks, id) ? landmarks[id] : built.get(id) ?? cottageById.get(id)) ?? null;

export function cityLocation(location) {
  return (Object.hasOwn(landmarks, location) && location) ||
    (Object.hasOwn(formerLocations, location) && formerLocations[location]) || ((built.has(location) || cottageById.has(location)) && location) || null;
}

export function lessonAt(location, slot) {
  const place = Object.hasOwn(landmarks, location) && landmarks[location];
  if (!place || !Number.isSafeInteger(slot) || slot < 0) return null;
  const [activity, note] = place.lessons[Math.floor(slot / studyVenues.length) % place.lessons.length];
  return { activity, note };
}
