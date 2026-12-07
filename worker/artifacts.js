const palettes = [
  ['#e8cf9a', '#b86749', '#e2aa65', '#626e56'],
  ['#f1dbad', '#859068', '#b6ac75', '#456750'],
  ['#ddd4b9', '#7c8ea1', '#b8a5a0', '#596e78']
];
const melodies = [[60,64,67,69,67,64,62,60], [62,65,69,74,72,69,65,62], [57,60,64,67,69,64,60,57]];
export const formats = {
  svg: { label: 'SVG illustration', type: 'image/svg+xml' },
  mid: { label: 'MIDI composition', type: 'audio/midi' },
  js: { label: 'JavaScript score', type: 'text/plain; charset=utf-8' }
};

export function artifactFor(kind, choice) {
  if (!Number.isInteger(choice) || choice < 0 || choice > 2) return null;
  const notes = melodies[choice];
  if (kind === 'art') {
    const [sky, hill, sun, foreground] = palettes[choice];
    const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 260"><title>Little Horizons</title><path fill="${sky}" d="M0 0h400v260H0z"/><circle fill="${sun}" cx="${270 - choice * 70}" cy="83" r="43"/><path fill="${hill}" d="M0 204 93 103l58 52 55-35 194 101v39H0z"/><path fill="${foreground}" d="M0 231l115-42 53 16 92-34 140 56v33H0z"/></svg>`;
    return { title: ['Little Horizons', 'Moss in the Morning', 'Blue Hour Study'][choice], format: 'svg', body: btoa(body) };
  }
  if (kind === 'score') {
    const data = { bpm: 96, notes: notes.map(pitch => ({ pitch, beats: 0.5 })) };
    return { title: ['Small Hours', 'A Path of Notes', 'After the Rain'][choice], format: 'js', body: btoa(`// Rocky Land melody score\nexport default ${JSON.stringify(data, null, 2)};\n`) };
  }
  if (kind === 'midi') {
    const track = [0, 255, 81, 3, 9, 137, 104];
    for (const note of notes) track.push(0, 144, note, 68, 48, 128, note, 0);
    track.push(0, 255, 47, 0);
    const header = [77,84,104,100,0,0,0,6,0,0,0,1,0,96,77,84,114,107,0,0,0,track.length];
    return { title: ['Pebble Waltz', 'Pondside Notes', 'Amber Footsteps'][choice], format: 'mid', body: btoa(String.fromCharCode(...header, ...track)) };
  }
  return null;
}
