// Reads an MP3 byte stream without decoding it: skips an ID3v2 tag, walks the frame headers and reports what is inside.
// Used by the Worker to accept an upload only if it really is a clean MP3 of the length Rocky's score calls for.
const bitrates = { 2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0], 1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0] };
const rates = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

export function id3Length(bytes) {
  if (bytes.length >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33 && bytes.slice(6, 10).every(b => b < 128)) {
    return 10 + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9]);
  }
  return 0;
}

// Returns { frames, seconds, sampleRate, kbps, channels, start, clean } or null when this is not Layer III audio.
export function inspectMp3(bytes) {
  let at = id3Length(bytes);
  const start = at;
  let frames = 0, samples = 0, sampleRate = 0, kbps = 0, channels = 0, bad = 0;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0) {
      // Allow a trailing ID3v1 tag, nothing else.
      if (bytes.length - at === 128 && bytes[at] === 0x54 && bytes[at + 1] === 0x41 && bytes[at + 2] === 0x47) break;
      bad++;
      if (frames === 0 || ++at > bytes.length || bad > 4) return null;
      continue;
    }
    const version = (bytes[at + 1] >> 3) & 3, layer = (bytes[at + 1] >> 1) & 3;
    const rateIndex = (bytes[at + 2] >> 2) & 3, bitrateIndex = bytes[at + 2] >> 4, pad = (bytes[at + 2] >> 1) & 1;
    if (version === 1 || layer !== 1 || rateIndex === 3 || bitrateIndex === 0 || bitrateIndex === 15) return null;
    const mpeg1 = version === 3;
    const rate = rates[version][rateIndex], rateKbps = bitrates[mpeg1 ? 1 : 2][bitrateIndex];
    const length = Math.floor((mpeg1 ? 144 : 72) * rateKbps * 1000 / rate) + pad;
    if (frames === 0) { sampleRate = rate; kbps = rateKbps; channels = (bytes[at + 3] >> 6) === 3 ? 1 : 2; }
    else if (rate !== sampleRate) return null;
    if (at + length > bytes.length) { bad++; break; }
    frames++;
    samples += mpeg1 ? 1152 : 576;
    at += length;
  }
  if (!frames) return null;
  return { frames, seconds: samples / sampleRate, sampleRate, kbps, channels, start, clean: bad === 0 };
}
