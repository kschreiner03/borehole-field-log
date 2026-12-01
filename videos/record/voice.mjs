// Narration for the user-guide videos: speak(text) makes (or reuses) a WAV of the line in public/voice/ and says how long it is.
// With an ElevenLabs key in the Mac's Keychain it uses ElevenLabs; otherwise the Mac's own voice (offline).
//   Store the key once, in Terminal:   security add-generic-password -s elevenlabs -a "$USER" -w
//   ELEVEN_VOICE=<voice id> picks another ElevenLabs voice; MAC_VOICE="Ava (Premium)" another Mac voice.
// Only the caption text goes to ElevenLabs. The key is read from the Keychain each run and never written anywhere.
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const VOX = resolve(dirname(fileURLToPath(import.meta.url)), '../public/voice');
const ELEVEN_VOICE = process.env.ELEVEN_VOICE || 'XrExE9yKIg1WjnnlVkGX';   // Matilda: friendly, clear narrator
const ELEVEN_MODEL = process.env.ELEVEN_MODEL || 'eleven_multilingual_v2';
const MAC_VOICE = process.env.MAC_VOICE || 'Samantha', RATE = process.env.RATE || '178';

let key;
function elevenKey() {
  if (key !== undefined) return key;
  if (process.env.MAC_ONLY) return (key = '');
  try { key = execFileSync('security', ['find-generic-password', '-s', 'elevenlabs', '-w'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); }
  catch { key = ''; }
  return key;
}
export const engine = () => (elevenKey() ? `ElevenLabs (${ELEVEN_VOICE})` : `Mac voice (${MAC_VOICE})`);

const toWav = (src, wav) => { execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@44100', src, wav]); rmSync(src); };

export function speak(text, { voice } = {}) {
  text = text.replace(/\*\*/g, '');   // **bold** is for the screen only
  mkdirSync(VOX, { recursive: true });
  const k = elevenKey(), who = k ? `eleven|${voice || ELEVEN_VOICE}|${ELEVEN_MODEL}` : `mac|${voice || MAC_VOICE}|${RATE}`;
  const name = createHash('sha1').update(who + '|' + text).digest('hex').slice(0, 16) + '.wav', wav = `${VOX}/${name}`;
  if (!existsSync(wav)) {
    if (k) {
      const mp3 = wav.replace(/\.wav$/, '.mp3');
      const body = JSON.stringify({ text, model_id: ELEVEN_MODEL, voice_settings: { stability: 0.5, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true } });
      // the key goes to curl on stdin (-H @-), so it never appears in the process list
      execFileSync('curl', ['-sS', '--fail-with-body', '-X', 'POST', `https://api.elevenlabs.io/v1/text-to-speech/${voice || ELEVEN_VOICE}?output_format=mp3_44100_128`,
        '-H', '@-', '-H', 'Content-Type: application/json', '--data-binary', body, '-o', mp3], { input: `xi-api-key: ${k}\n` });
      toWav(mp3, wav);
    } else {
      const aiff = wav.replace(/\.wav$/, '.aiff');
      execFileSync('say', ['-v', voice || MAC_VOICE, '-r', RATE, '-o', aiff, text]);
      toWav(aiff, wav);
    }
  }
  const ms = Math.round(+/estimated duration: ([\d.]+)/.exec(execFileSync('afinfo', [wav]).toString())[1] * 1000);
  return { voice: 'voice/' + name, ms };
}

// node record/voice.mjs voices: lists the voices on the account; node record/voice.mjs say "text" [voice id]: plays one line
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === 'voices') {
    if (!elevenKey()) { console.log('No ElevenLabs key in the Keychain.'); process.exit(1); }
    const out = execFileSync('curl', ['-sS', '--fail-with-body', 'https://api.elevenlabs.io/v1/voices', '-H', '@-'], { input: `xi-api-key: ${elevenKey()}\n` }).toString();
    for (const v of JSON.parse(out).voices) console.log(v.voice_id, v.name, '·', Object.values(v.labels || {}).join(', '));
  } else if (cmd === 'say') {
    const r = speak(a, { voice: b }); console.log(engine(), r); execFileSync('afplay', [resolve(VOX, '..', r.voice)]);
  } else console.log('engine:', engine());
}
