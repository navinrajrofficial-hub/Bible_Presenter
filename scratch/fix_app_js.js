const fs = require('fs');

const file = 'app.js';
let content = fs.readFileSync(file, 'utf8');

// There are multiple templates in app.js that use this pattern.
// We need to replace:
// 1. The pagesHTML generation
// 2. The script variables
// 3. The navigatePage function
// 4. The autoFit function
// 5. The event listeners (visibilitychange, IntersectionObserver, keydown)

const templates = [
  { name: 'createVasanamHtml', start: 'function createVasanamHtml' },
  { name: 'createAnimeVasanamHtml', start: 'function createAnimeVasanamHtml' },
  // Let's check for others if they exist
];

// Let's replace the common blocks
const pageHtmlRegex = /let pagesHTML = '';\s*for\s*\(\s*let\s*i\s*=\s*0;\s*i\s*<\s*pages\.length;\s*i\+\+\s*\)\s*\{\s*pagesHTML \+= `<div class="vpage" id="vpage\$\{i\}" style="display:\$\{i === 0 \? 'flex' : 'none'\};">\s*<div class="verse-text" id="vtext\$\{i\}">\$\{pages\[i\]\}<\/div>\s*\$\{verseRef \? `<div class="verse-ref" id="vref\$\{i\}">— \$\{verseRef\}<\/div>` : ''\}\s*<\/div>`;\s*\}/g;

const pageHtmlReplacement = `let pagesHTML = \`<div class="vpage" id="vpage" style="display:flex;">
      <div class="verse-text" id="vtext">\$\{pages[0]\}</div>
      \$\{verseRef ? \\\`<div class="verse-ref" id="vref">— \$\{verseRef\}</div>\\\` : ''\}
    </div>\`;`;

content = content.replace(pageHtmlRegex, pageHtmlReplacement);

const scriptVarsRegex = /var MAX_FONT = 130;\s*var currentPage = 0;\s*var totalPages = \$\{pages\.length\};\s*function navigatePage\(dir\) \{/g;
const scriptVarsReplacement = `var MAX_FONT = 130;
var currentPage = 0;
var pagesData = \$\{JSON.stringify(pages)\};
var totalPages = pagesData.length;

function navigatePage(dir) {`;
content = content.replace(scriptVarsRegex, scriptVarsReplacement);

const navPageLogicRegex = /function navigatePage\(dir\) \{\s*event\.stopPropagation\(\);\s*var newPage = currentPage \+ dir;\s*if \(newPage < 0 \|\| newPage >= totalPages\) return;\s*document\.getElementById\('vpage' \+ currentPage\)\.style\.display = 'none';\s*currentPage = newPage;\s*document\.getElementById\('vpage' \+ currentPage\)\.style\.display = 'flex';\s*var indicator = document\.getElementById\('pageIndicator'\);\s*if \(indicator\) indicator\.textContent = \(currentPage \+ 1\) \+ '\/' \+ totalPages;\s*autoFit\(\);\s*\}/g;
const navPageLogicReplacement = `function navigatePage(dir) {
  event.stopPropagation();
  var newPage = currentPage + dir;
  if (newPage < 0 || newPage >= totalPages) return;
  currentPage = newPage;
  
  var vt = document.getElementById('vtext');
  if (vt) vt.textContent = pagesData[currentPage];
  
  var indicator = document.getElementById('pageIndicator');
  if (indicator) indicator.textContent = (currentPage + 1) + '/' + totalPages;
  autoFit();
}`;
content = content.replace(navPageLogicRegex, navPageLogicReplacement);

// Replace autoFit's vtext+currentPage with just vtext
const autoFitRegex = /var vt\s*=\s*document\.getElementById\('vtext' \+ currentPage\);\s*var vr\s*=\s*document\.getElementById\('vref' \+ currentPage\);/g;
const autoFitReplacement = `var vt   = document.getElementById('vtext');
  var vr   = document.getElementById('vref');`;
content = content.replace(autoFitRegex, autoFitReplacement);

// Fix visibilitychange
const visChangeRegex = /document\.addEventListener\("visibilitychange", function\(\) \{\s*if \(document\.hidden\) \{\s*var card = document\.getElementById\('flip-card'\);\s*if \(card\) card\.classList\.remove\('flipped'\);\s*currentPage = 0;\s*for \(var i = 0; i < totalPages; i\+\+\) \{\s*var pg = document\.getElementById\('vpage' \+ i\);\s*if \(pg\) pg\.style\.display = i === 0 \? 'flex' : 'none';\s*\}\s*var indicator = document\.getElementById\('pageIndicator'\);\s*if \(indicator\) indicator\.textContent = '1\/' \+ totalPages;\s*\}\s*\}\);/g;
const visChangeReplacement = `document.addEventListener("visibilitychange", function() {
    if (document.hidden) {
        var card = document.getElementById('flip-card');
        if (card) card.classList.remove('flipped');
        currentPage = 0;
        var vt = document.getElementById('vtext');
        if (vt && pagesData.length > 0) vt.textContent = pagesData[0];
        var indicator = document.getElementById('pageIndicator');
        if (indicator) indicator.textContent = '1/' + totalPages;
    }
});`;
content = content.replace(visChangeRegex, visChangeReplacement);

// Fix IntersectionObserver
const obsRegex = /if \(typeof IntersectionObserver !== 'undefined'\) \{\s*let observer = new IntersectionObserver\(\(entries\) => \{\s*entries\.forEach\(entry => \{\s*if\(!entry\.isIntersecting\) \{\s*var card = document\.getElementById\('flip-card'\);\s*if \(card\) card\.classList\.remove\('flipped'\);\s*currentPage = 0;\s*for \(var i = 0; i < totalPages; i\+\+\) \{\s*var pg = document\.getElementById\('vpage' \+ i\);\s*if \(pg\) pg\.style\.display = i === 0 \? 'flex' : 'none';\s*\}\s*var indicator = document\.getElementById\('pageIndicator'\);\s*if \(indicator\) indicator\.textContent = '1\/' \+ totalPages;\s*for \(var j = 0; j < totalPages; j\+\+\) \{\s*var vtReset = document\.getElementById\('vtext' \+ j\);\s*var vrReset = document\.getElementById\('vref' \+ j\);\s*if \(vtReset\) vtReset\.classList\.remove\('rainbow-active'\);\s*if \(vrReset\) vrReset\.classList\.remove\('rainbow-active'\);\s*\}\s*\}\s*\}\);\s*\}\);\s*observer\.observe\(document\.body\);\s*\}/g;
const obsReplacement = `if (typeof IntersectionObserver !== 'undefined') {
  let observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if(!entry.isIntersecting) {
         var card = document.getElementById('flip-card');
         if (card) card.classList.remove('flipped');
         currentPage = 0;
         var vt = document.getElementById('vtext');
         if (vt && pagesData.length > 0) vt.textContent = pagesData[0];
         var indicator = document.getElementById('pageIndicator');
         if (indicator) indicator.textContent = '1/' + totalPages;
         if (vt) vt.classList.remove('rainbow-active');
         var vr = document.getElementById('vref');
         if (vr) vr.classList.remove('rainbow-active');
      }
    });
  });
  observer.observe(document.body);
}`;
content = content.replace(obsRegex, obsReplacement);

// Fix keydown event
const keydownRegex = /document\.addEventListener\('keydown', function\(e\) \{\s*if \(e\.key === 'Enter'\) \{\s*var card = document\.getElementById\('flip-card'\);\s*if \(card\) card\.classList\.toggle\('flipped'\);\s*e\.preventDefault\(\);\s*\}\s*if \(e\.key === 'g' \|\| e\.key === 'G'\) \{\s*for \(var i = 0; i < totalPages; i\+\+\) \{\s*var vt = document\.getElementById\('vtext' \+ i\);\s*var vr = document\.getElementById\('vref' \+ i\);\s*if \(vt\) vt\.classList\.toggle\('rainbow-active'\);\s*if \(vr\) vr\.classList\.toggle\('rainbow-active'\);\s*\}\s*e\.preventDefault\(\);\s*\}\s*\}\);/g;
const keydownReplacement = `document.addEventListener('keydown', function(e) {
  if (e.key === 'Enter') {
      var card = document.getElementById('flip-card');
      if (card) card.classList.toggle('flipped');
      e.preventDefault();
  }
  if (e.key === 'g' || e.key === 'G') {
      var vt = document.getElementById('vtext');
      var vr = document.getElementById('vref');
      if (vt) vt.classList.toggle('rainbow-active');
      if (vr) vr.classList.toggle('rainbow-active');
      e.preventDefault();
  }
});`;
content = content.replace(keydownRegex, keydownReplacement);

fs.writeFileSync('app.js', content, 'utf8');
console.log("Replaced successfully!");
