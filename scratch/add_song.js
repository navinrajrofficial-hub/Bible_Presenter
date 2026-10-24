const fs = require('fs');
const file = 'C:/Git/Bible_Presenter/frontend/public/data/song_content.js';
let content = fs.readFileSync(file, 'utf8');

const vm = require('vm');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(content + '; window.songContent = typeof songContent !== "undefined" ? songContent : window.songContent;', sandbox);
const songs = sandbox.window.songContent || sandbox.songContent;

let maxId = 0;
for (let key in songs) {
  if (parseInt(key) > maxId) {
    maxId = parseInt(key);
  }
}
const newId = maxId + 1;

const newSongEntry = `  , "${newId}": {
    "title": "வான் சேனைகளே (Vaan Senaigale)",
    "artist": "Vyasar Lawrence",
    "content": "வான் சேனைகளே தூதர் கூட்டங்கள்\\nபாடிடும் வல்ல நாமமே\\nமூப்பர் யாவரும் விழுந்து வணங்கிடும்\\nஇணையற்ற வல்ல நாமமே"
  }
};`;

content = content.replace(/\s*\};\s*$/, newSongEntry);

fs.writeFileSync(file, content, 'utf8');

const otherCopies = [
  'C:/Git/Bible_Presenter/song_content.js',
  'C:/Git/Bible_Presenter/android/app/build/intermediates/assets/debug/www/song_content.js',
  'C:/Git/Bible_Presenter/android/app/src/main/assets/www/song_content.js',
  'C:/Git/Bible_Presenter/frontend/dist/frontend/browser/data/song_content.js'
];

otherCopies.forEach(copy => {
  if (fs.existsSync(copy)) {
    fs.writeFileSync(copy, content, 'utf8');
  }
});
console.log('Successfully added Vaan Senaigale to the song database!');
