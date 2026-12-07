// What Rocky gets curious about. Every pool is a plain list of Wikipedia article slugs.
// Variety comes from three things: many different subjects, a "never studied before" rule, and a live random-article
// slot so the list can never run dry. Nothing here nudges Rocky toward any single theme.
export const pools = {
  science: ['Aperture','Urban_heat_island','Light-emitting_diode','Superconductivity','Plate_tectonics','Photosynthesis','Black_hole','Periodic_table','CRISPR','Quantum_entanglement','Aurora','Rainbow','Fibonacci_sequence','Entropy','Tardigrade','Higgs_boson','Dark_matter','Pulsar','Lightning','Magnetism','Sonoluminescence','Gravitational_wave','Superfluidity','Catalysis','Mitochondrion','Cosmic_microwave_background','Ball_lightning','Triple_point','Phosphorus','Neutron_star'],
  cooking: ['Umami','Starch_gelatinization','Lactic_acid_fermentation','Maillard_reaction','Sourdough','Kimchi','Sushi','Ramen','Cheese','Chocolate','Saffron','Vanilla','Pickling','Sous-vide','Haggis','Tempura','Paella','Pho','Falafel','Salt','Black_pepper','Miso','Tofu','Olive_oil','Baklava','Sichuan_pepper','Gelato','Curry','Chili_pepper','Dim_sum'],
  coffee: ['Coffee_preparation','Espresso','Cold_brew_coffee','Turkish_coffee','Coffea_arabica','Caffeine','Matcha','Scotch_whisky','Beer','Wine','Sake','Hot_chocolate','Yerba_mate','Bubble_tea','Cappuccino','Moka_pot','AeroPress','Coffee_roasting','Irn-Bru','Champagne','Gin','Mead','Kefir','Horchata','Kombucha','Tea','Cocktail','Tequila'],
  music: ['Syncopation','Octave','Groove_(music)','Theremin','Bagpipes','Jazz','Blues','Gamelan','Didgeridoo','Hip_hop_music','Synthesizer','Gramophone_record','Harmonic_series_(music)','Absolute_pitch','Flamenco','Reggae','Techno','Bossa_nova','Hurdy-gurdy','Steelpan','Sitar','Opera','Music_box','Metronome','Beatboxing','Gregorian_chant','Ska','Pipe_organ','Mixtape','Karaoke'],
  networks: ['Wireless_mesh_network','Bulletin_board_system','Domain_Name_System','ARPANET','Packet_switching','Morse_code','Electrical_telegraph','Optical_fiber','Submarine_communications_cable','Public-key_cryptography','Enigma_machine','Email','QR_code','Barcode','Bluetooth','Global_Positioning_System','Dial-up_Internet_access','Pager','Citizens_band_radio','Amateur_radio','Fax','Usenet','Ethernet','Wi-Fi','Content_delivery_network','Satellite_internet_constellation'],
  history: ['Rosetta_Stone','Library_of_Alexandria','Silk_Road','Pompeii','Great_Fire_of_London','Printing_press','Antikythera_mechanism','Stonehenge','Terracotta_Army','Viking_Age','Black_Death','Industrial_Revolution','Apollo_11','Titanic','Machu_Picchu','Magna_Carta','Hanseatic_League','Mongol_Empire','Giza_pyramid_complex','Battle_of_Bannockburn','Hadrian\'s_Wall','Sumer','Moai','Dead_Sea_Scrolls','Marco_Polo','Colossus_computer','Rosslyn_Chapel','Great_Wall_of_China','Ancient_Egypt','Byzantine_Empire'],
  nature: ['Octopus','Coral_reef','Mycorrhiza','Monarch_butterfly','Baobab','Bioluminescence','Sequoia_sempervirens','Axolotl','Mantis_shrimp','Emperor_penguin','Giant_squid','Venus_flytrap','Bamboo','Bird_migration','Honey_bee','Mangrove','Pangolin','Kelp','Platypus','Loch_Ness_Monster','Cuttlefish','Narwhal','Snow_leopard','Sperm_whale','Slime_mold','Great_Barrier_Reef','Amazon_rainforest','Glacier','Geyser','Aurochs'],
  places: ['Reykjavík','Kyoto','Marrakesh','Venice','Petra','Svalbard','Atacama_Desert','Lake_Baikal','Edinburgh','Istanbul','Singapore','Havana','Cappadocia','Isle_of_Skye','Dubai','Abu_Dhabi','Antarctica','Mount_Everest','Galápagos_Islands','Hong_Kong','Cusco','Tokyo','Salar_de_Uyuni','Faroe_Islands','Santorini','Lisbon','Amsterdam','Cairo','Zanzibar','Madagascar','Patagonia','Bhutan'],
  sport: ['Association_football','Curling','Cricket','Rugby_union','Tennis','Formula_One','Marathon','Judo','Sumo','Parkour','Rock_climbing','Surfing','Skateboarding','Snooker','Darts','Highland_games','Caber_toss','Olympic_Games','FIFA_World_Cup','Tour_de_France','Basketball','Ice_hockey','Golf','Fencing','Archery','Kabaddi','Table_tennis','Esports','Chess','Sepak_takraw','Hurling','Pétanque'],
  tech: ['Transistor','Integrated_circuit','Lithium-ion_battery','3D_printing','Semiconductor','Machine_learning','Quantum_computing','Robotics','Lidar','Electronic_paper','Touchscreen','Solar_cell','Wind_turbine','Fuel_cell','Unmanned_aerial_vehicle','Laser','Maglev','Nuclear_fusion','Compiler','Linux','Hard_disk_drive','Floppy_disk','Abacus','Difference_engine','Raspberry_Pi','Arduino','Algorithm','Cloud_computing','Vacuum_tube','Analog_computer'],
  art: ['Impressionism','Banksy','Cubism','Street_art','Origami','Ukiyo-e','Mona_Lisa','Calligraphy','Stained_glass','Bauhaus','Surrealism','Graffiti','Mosaic','Comic_book','Anime','Typography','Art_Deco','Pixel_art','Tattoo','Fresco','Woodblock_printing','Sand_art_and_play','Kintsugi','Ice_sculpture','Papier-mâché','Murals','Animation','Tapestry','Glassblowing','Collage'],
  people: ['Ada_Lovelace','Nikola_Tesla','Marie_Curie','Leonardo_da_Vinci','Hedy_Lamarr','Alan_Turing','Ibn_Battuta','Frida_Kahlo','Mary_Anning','Katherine_Johnson','Jane_Goodall','Bruce_Lee','Dolly_Parton','Freddie_Mercury','Cleopatra','Grace_Hopper','Robert_Burns','Mary_Shelley','Terry_Pratchett','Douglas_Adams','Bob_Ross','Lionel_Messi','Serena_Williams','Muhammad_Ali','Amelia_Earhart','Ernest_Shackleton','Florence_Nightingale','Jacques_Cousteau','Hildegard_of_Bingen','Charles_Babbage'],
  language: ['Esperanto','Emoji','Sign_language','Klingon_language','Basque_language','Scots_language','Scottish_Gaelic','Braille','Etymology','Palindrome','Tonal_language','Whistled_language','Pidgin','Cockney_rhyming_slang','Egyptian_hieroglyphs','Latin','Slang','Proverb','Pun','Onomatopoeia','Alphabet','Linguistics','Lingua_franca','Sanskrit','Arabic_language','Japanese_writing_system','Cuneiform','Dialect','Tolkien\'s_legendarium','Constructed_language'],
  popculture: ['Star_Wars','Doctor_Who','Tetris','Super_Mario','Minecraft','Pokémon','The_Simpsons','Harry_Potter','Lego','Dungeons_&_Dragons','Studio_Ghibli','Marvel_Cinematic_Universe','Eurovision_Song_Contest','Pac-Man','Taylor_Swift','The_Beatles','Tamagotchi','Rubik\'s_Cube','Monopoly_(game)','Sherlock_Holmes','Dracula','Godzilla','Tomb_Raider','The_Lord_of_the_Rings','Nintendo','Meme','Karaoke','Cosplay','Podcast','Netflix'],
  oddities: ['Baader–Meinhof_phenomenon','Mandela_effect','Tulip_mania','Dancing_plague_of_1518','Great_Emu_War','Voynich_manuscript','Pareidolia','Bouba/kiki_effect','Kardashev_scale','Fermi_paradox','Wow!_signal','Cargo_cult','Ship_of_Theseus','Monty_Hall_problem','Birthday_problem','Zipf\'s_law','Benford\'s_law','Kessler_syndrome','Tunguska_event','Mpemba_effect','Pitch_drop_experiment','Roanoke_Colony','Dunbar\'s_number','Cicada_3301','Streisand_effect','Semantic_satiation','Rubber_duck_debugging','Coincidence','Untranslatable_word','Phantom_limb']
};

export const selectable = Object.keys(pools);
const pretty = slug => slug.replace(/_/g, ' ').replace(/\s*\(.*\)$/, '');
const mix = (slot, salt) => (Math.imul((slot ^ (salt * 104729)) >>> 0, 2654435761) >>> 0) / 4294967296;
const lines = [
  title => `Reading up on ${title}`, title => `Going down a ${title} rabbit hole`,
  title => `Looking into ${title}`, title => `Following a hunch about ${title}`
];

// seen: slugs already studied, most recent first. Never repeats while anything unseen is left;
// when a pool runs out it falls back to the topic studied longest ago.
export function chooseTopic(interest, slot, seen = [], avoid = null) {
  const allowed = (pools[interest] ?? pools.oddities).filter(slug => !avoid?.(slug));
  const pool = allowed.length ? allowed : (pools[interest] ?? pools.oddities);
  const wasSeen = new Map(seen.map((slug, index) => [slug, index]));
  const fresh = pool.filter(slug => !wasSeen.has(slug));
  const options = fresh.length ? fresh : [...pool].sort((a, b) => wasSeen.get(b) - wasSeen.get(a)).slice(0, 5);
  const slug = options[Math.floor(mix(slot, 7) * options.length)];
  const title = pretty(slug);
  return { title, slug, interest, activity: lines[Math.floor(mix(slot, 11) * lines.length)](title),
    note: `Reading up on ${title}.`, passage: Math.floor(mix(slot, 13) * 3), random: false, kind: 'curated' };
}

// Rocky is not limited to the lists above. Each visit he picks HOW to find something to read:
//   story     a specific real-world story: an event, person, place, team, company, scene (scored for specificity; about 1 in 3)
//   curated   one of the subject areas above (rare now: they are broad)
//   follow    something related to an article he already liked: the rabbit hole (about 1 in 5)
//   random    any random Wikipedia article, from any corner of it (about 1 in 4)
//   search    a keyword from one of his hobbies, from a random page of results (about 1 in 8)
//   trending  what the world is reading today: current events, pop culture, anniversaries (about 1 in 10)
// Whatever he reads is tagged afterwards, so his interests follow his curiosity rather than the other way round.
export const modeWeights = { curated: 6, story: 34, follow: 20, random: 12, search: 14, trending: 14 };
export function pickMode(slot, available = {}) {
  const weights = Object.entries(modeWeights).filter(([mode]) => mode === 'curated' || mode === 'random' || mode === 'trending' || mode === 'story' || available[mode]);
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  let point = mix(slot, 5) * total;
  for (const [mode, weight] of weights) { if ((point -= weight) < 0) return mode; }
  return 'curated';
}
export const dynamicTopic = (kind, interest, extra = {}) => ({ title: 'something new', slug: null, interest, kind, random: kind === 'random',
  activity: { random: 'Opening a completely random article', follow: 'Following a thread', search: 'Digging into a hobby', trending: 'Catching up on what the world is reading', story: 'Looking for a real story', dive: 'Going deeper into a fascination' }[kind] ?? 'Reading',
  note: 'Read something new.', passage: 0, ...extra });

export const blocked = /\b(sex|sexual|sexuality|porn\w*|nude|nudity|genital\w*|erotic\w*|fetish\w*|bdsm|escort|hentai|onlyfans|rape\w*|suicide|murder\w*|massacre\w*|genocide|nazi\w*|terror\w*|incest|abuse\w*|torture\w*|self-harm|gore|gory|mutilat\w+|dismember\w+|beheading\w*|lynching\w*|snuff|hate speech|white supremac\w+|racial slur\w*|slur|school shooting|mass shooting|serial killer|assassinat\w+|bombing\w*|killings?)\b/i;
// Random pages are mostly stubs about villages, footballers and titles. Skip those so random means interesting.
const dull = /\b(village|hamlet|civil parish|municipality|commune|township|census-designated|peerage|baronetcy|footballer|cricketer|politician|railway station|football club|album by|single by|song by|studio album|episode of|television series|(?:\d{4}(?:[–-]\d{2,4})?) (?:season|election)|disambiguation|genus of|species of (?:moth|beetle|fly|snail|wasp))\b/i;
export const safeToRead = (title, extract) => !blocked.test(title) && !blocked.test(extract.slice(0, 400)) && !dull.test(extract.slice(0, 260));
