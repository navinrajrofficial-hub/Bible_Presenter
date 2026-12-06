const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SONG_FILE = path.join(ROOT, 'song_content.js');

const VOWELS = {
  'அ': 'a', 'ஆ': 'aa', 'இ': 'i', 'ஈ': 'ee',
  'உ': 'u', 'ஊ': 'oo', 'எ': 'e', 'ஏ': 'ae',
  'ஐ': 'ai', 'ஒ': 'o', 'ஓ': 'o', 'ஔ': 'au',
  'ஃ': 'ak'
};

const VOWEL_SIGNS = {
  'ா': 'aa', 'ி': 'i', 'ீ': 'ee',
  'ு': 'u', 'ூ': 'oo', 'ெ': 'e', 'ே': 'ae',
  'ை': 'ai', 'ொ': 'o', 'ோ': 'o', 'ௌ': 'au'
};

const CONSONANTS = {
  'க': 'k', 'ங': 'ng', 'ச': 's', 'ஞ': 'nj',
  'ட': 't', 'ண': 'n', 'த': 'th', 'ந': 'n',
  'ப': 'p', 'ம': 'm', 'ய': 'y', 'ர': 'r',
  'ல': 'l', 'வ': 'v', 'ழ': 'zh', 'ள': 'l',
  'ற': 'r', 'ன': 'n',
  'ஜ': 'j', 'ஷ': 'sh', 'ஸ': 's', 'ஹ': 'h', 'ஶ': 'sh'
};

const VOICED_AFTER_NASAL = {
  'க': 'g', 'ச': 'j', 'ட': 'd', 'த': 'dh', 'ப': 'b', 'ற': 'dr'
};

const MEDIAL_VOICED = {
  'க': 'g', 'ட': 'd', 'த': 'dh', 'ப': 'b'
};

const PULLI = '்';

function isTamilLetter(ch) {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return code >= 0x0B80 && code <= 0x0BFF;
}

function transliterateWord(word) {
  let out = '';
  const chars = Array.from(word);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];
    const prev = chars[i - 1];
    const prev2 = chars[i - 2];

    // Special conjuncts
    if (ch === 'க' && next === PULLI && chars[i + 2] === 'ஷ') {
      const after = chars[i + 3];
      if (after === PULLI) {
        out += 'ksh';
        i += 3;
      } else if (after && VOWEL_SIGNS[after]) {
        out += 'ksh' + VOWEL_SIGNS[after];
        i += 3;
      } else {
        out += 'ksha';
        i += 2;
      }
      continue;
    }
    if (ch === 'ஶ' && next === PULLI && chars[i + 2] === 'ர' && chars[i + 3] === 'ீ') {
      out += 'sri';
      i += 3;
      continue;
    }

    if (VOWELS[ch]) {
      out += VOWELS[ch];
      continue;
    }

    if (CONSONANTS[ch]) {
      let base = CONSONANTS[ch];
      const isStart = i === 0 || !isTamilLetter(prev);

      // Doubled stop: க்க, ச்ச, ட்ட, த்த, ப்ப, ற்ற
      if (next === PULLI && chars[i + 2] === ch) {
        if (ch === 'ச') {
          out += 'ch';
        } else if (ch === 'ற') {
          out += 't';
        } else {
          out += base;
        }
        i += 1;
        continue;
      }

      // Voicing after nasal + pulli (ங்க, ஞ்ச, ண்ட, ந்த, ம்ப, ன்ற)
      if (prev === PULLI && VOICED_AFTER_NASAL[ch] && ['ங', 'ஞ', 'ண', 'ந', 'ம', 'ன'].includes(prev2)) {
        base = VOICED_AFTER_NASAL[ch];
      } else if (!isStart && prev !== PULLI && MEDIAL_VOICED[ch] && next !== PULLI) {
        // Intervocalic voicing (அதிகமாய் -> adhigamai)
        base = MEDIAL_VOICED[ch];
      }

      if (next === PULLI) {
        if (ch === 'ற' && chars[i + 2] === 'ற') {
          out += 't';
        } else {
          out += base;
        }
        i += 1;
      } else if (next && VOWEL_SIGNS[next]) {
        out += base + VOWEL_SIGNS[next];
        i += 1;
      } else {
        out += base + 'a';
      }
      continue;
    }

    if (VOWEL_SIGNS[ch]) {
      out += VOWEL_SIGNS[ch];
      continue;
    }

    if (ch !== PULLI) {
      out += ch;
    }
  }

  return out;
}

function tamilToTanglish(text) {
  if (!text || typeof text !== 'string') return '';
  return text
    .trim()
    .split(/(\s+)/)
    .map(part => {
      if (!part || /^\s+$/.test(part)) return part;
      const converted = transliterateWord(part);
      if (!converted) return '';
      return converted.charAt(0).toUpperCase() + converted.slice(1);
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

function main() {
  const args = process.argv.slice(2);
  const allMode = args.includes('--all');
  const limitIdx = args.indexOf('--limit');
  const limit = allMode ? Infinity : (limitIdx >= 0 ? parseInt(args[limitIdx + 1], 10) || 5000 : 5000);

  const code = fs.readFileSync(SONG_FILE, 'utf8');
  const fn = new Function(code + '; return songContent;');
  const songContent = fn();

  const keys = Object.keys(songContent).map(Number).sort((a, b) => a - b);
  let updated = 0;
  const samples = [];

  for (const id of keys) {
    if (updated >= limit) break;
    const song = songContent[id];
    if (!song || typeof song !== 'object') continue;
    if (!song.titleEn) {
      song.titleEn = tamilToTanglish(song.title || '');
      updated++;
      if (samples.length < 15) {
        samples.push({ id, title: song.title, titleEn: song.titleEn });
      }
    }
  }

  const lines = [
    '// ══════════════════════════════════════════════════════',
    '//  Tamil Songs Content — Auto-generated from tamilsongs.db',
    `//  Total: ${keys.length} songs`,
    '// ══════════════════════════════════════════════════════',
    '',
    'let songContent = {'
  ];

  keys.forEach((id, idx) => {
    const s = songContent[id];
    const comma = idx < keys.length - 1 ? ',' : '';
    lines.push('');
    lines.push(`  // ── Song ${id} ───────────────────────────────────────`);
    lines.push(`  ${id}: {`);
    lines.push(`    title: ${JSON.stringify(String(s.title || ''))},`);
    if (s.titleEn) {
      lines.push(`    titleEn: ${JSON.stringify(String(s.titleEn))},`);
    }
    lines.push(`    artist: ${JSON.stringify(String(s.artist || ''))},`);
    lines.push(`    content: ${JSON.stringify(String(s.content || ''))}`);
    lines.push(`  }${comma}`);
  });

  lines.push('};');
  lines.push('');

  fs.writeFileSync(SONG_FILE, lines.join('\n'), 'utf8');

  console.log(JSON.stringify({ totalSongs: keys.length, updatedThisRun: updated, samples }, null, 2));
}

main();
