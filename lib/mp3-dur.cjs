// The length Chrome's decodeAudioData gives an MP3: whole frames, minus the encoder delay and padding the LAME tag declares (gapless trimming).
// afinfo / the editor's import report the untrimmed length, 26–52 ms longer; the engine ends a clip on a timer of the decoded length.
const BR = [[0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]]; // kbps: MPEG1 L3, MPEG2/2.5 L3
const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
module.exports = (b) => {
  let p = 0; if (b.toString('latin1', 0, 3) === 'ID3') p = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127)) + (b[5] & 16 ? 10 : 0);
  const head = (q) => { if (b[q] !== 0xff || (b[q + 1] & 0xe0) !== 0xe0) return null; const ver = (b[q + 1] >> 3) & 3, layer = (b[q + 1] >> 1) & 3, bri = b[q + 2] >> 4, sri = (b[q + 2] >> 2) & 3; if (ver === 1 || layer !== 1 || !bri || bri === 15 || sri === 3) return null;
    const sr = SR[ver][sri], spf = ver === 3 ? 1152 : 576, kbps = BR[ver === 3 ? 0 : 1][bri]; return { sr, spf, mono: (b[q + 3] >> 6) === 3, ver, len: Math.floor((spf / 8) * kbps * 1000 / sr) + ((b[q + 2] >> 1) & 1) }; };
  while (p < b.length - 4 && !head(p)) p++; const h = head(p); if (!h) return null;
  // Xing/Info tag in the first frame: frame count and, after it, the LAME tag with delay/padding
  const side = h.ver === 3 ? (h.mono ? 17 : 32) : (h.mono ? 9 : 17), x = p + 4 + side, tag = b.toString('latin1', x, x + 4);
  let frames = 0, delay = 0, pad = 0, first = 0;
  if (tag === 'Xing' || tag === 'Info') { const fl = b.readUInt32BE(x + 4); let q = x + 8; if (fl & 1) { frames = b.readUInt32BE(q); q += 4; } if (fl & 2) q += 4; if (fl & 4) q += 100; if (fl & 8) q += 4;
    if (/^(LAME|Lavf|Lavc|GOGO)/.test(b.toString('latin1', q, q + 4))) { delay = (b[q + 21] << 4) | (b[q + 22] >> 4); pad = ((b[q + 22] & 15) << 8) | b[q + 23]; } first = 1; }
  if (!frames) { for (let q = p; q < b.length - 4; ) { const f = head(q); if (!f) break; frames++; q += f.len; } frames -= first; }
  return (frames * h.spf - delay - pad) / h.sr;
};
