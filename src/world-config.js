export const rocky = { name: 'Rocky', stone: '#a8adc8', scarf: '#ff754d', feet: '#454258', scale: 1.13 };
// Rocky's black and tan sausage dog. Rename him here and the game, chat and voice all follow.
export const pet = { name: 'Biscuit', coat: '#1d1b24', tan: '#c47a3a', nose: '#0c0b10', scale: 1 };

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
  }
};

export const district = { name: 'Neon Ward', bounds: [19.5, 12.8], spawn: [1.25, 3.92] };
const formerLocations = { cabin: 'relay', garden: 'kitchen', pond: 'pub', lookout: 'university' };

export function cityLocation(location) {
  return (Object.hasOwn(landmarks, location) && location) ||
    (Object.hasOwn(formerLocations, location) && formerLocations[location]) || null;
}

export function lessonAt(location, slot) {
  const place = Object.hasOwn(landmarks, location) && landmarks[location];
  if (!place || !Number.isSafeInteger(slot) || slot < 0) return null;
  const [activity, note] = place.lessons[Math.floor(slot / Object.keys(landmarks).length) % place.lessons.length];
  return { activity, note };
}
