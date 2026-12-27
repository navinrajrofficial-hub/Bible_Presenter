# 🙏 Tamil Bible Presenter - Free Church Presentation Software

🌐 **Live Web App:** [https://navinrajrofficial-hub.github.io/Bible_Presenter/](https://navinrajrofficial-hub.github.io/Bible_Presenter/)

**A free, open-source, zero-installation presentation application designed specifically for Tamil Christian churches to display Tamil Bible verses, Tanglish search results, worship song lyrics, announcements, and special occasion slides smoothly on dual screens.**

> Built with love for **நல்ல சமாரியன் இயேசு ஜெப வீடு** (Good Samaritan Jesus Prayer House) and shared freely with Tamil churches worldwide.

---

## 🌟 Highlights & Core Features

- 📺 **Dual Screen Presentation (TV + Laptop Control)** — Dedicated clean TV output tab (`index.html?tv=1`) with full operator controls on the laptop
- 🔒 **Lock TV + Private Draft Preview** — Freeze the live TV slide while browsing/editing slides privately, with a **5-second centered lock reminder popup**
- 📖 **Complete Tamil Bible** — Tamil, English, and Tanglish search, comma/range multi-verse adding (`1,6,9`, `1-4`), and a **Quick Bible Navigation Bar** right below the slide preview
- 🎵 **Powerful Song Editor & Live Stanza Switcher** — Drag verses straight into the Queue, drag-to-delete red dustbin, full-screen left-side Lyrics Editor, inline live edits, and history logging
- 🤖 **AI Verse & Song Extraction (BETA)** — Extract Tamil verses and songs from screenshots with side-by-side word diff, auto retry, and persistent chat context
- ✨ **Live Effects & Graphics** — Clap, Hallelujah Amen, Fireworks, Floating Church Name, and sticky **Rainbow** mode synced across laptop and TV
- 💾 **Local Backup & Cloud Slides** — Auto-backup to `Church Backup/`, `.prsn` Export/Import, and optional per-user cloud sync (Firebase)
- 📱 **Phone Remote & Voice Control** — Control slides from your phone over Wi-Fi or with optional voice commands
- 📂 **Direct `.html` Slide Loading** — Load ready-made HTML title/template slides directly without copy-pasting

---

## 🚀 Quick Start

### Option A — Simple (Local HTML / Live Server)
- Double-click `start_localhost.bat` (opens `http://127.0.0.1:5500`) or open `index.html` in Chrome / Edge / Brave.
- Works offline with full Tamil Bible, Song Database, and Dual Screen mode.

### Option B — Full Features (Recommended for Church Services)
- Double-click `start_all.bat` to start:
  - Local web server (`http://127.0.0.1:5500`)
  - Remote control server (for phone control)
  - Automatic backups to `Church Backup/`
- If you want permanent local edits written back into `song_content.js`, also start `SongSaver.bat` (`localhost:7777`).

### Connect Your TV / Projector (Dual Screen)
1. Press **`Windows + P`** and select **Extend**.
2. Click **`▶ Present`** in the app — a clean second tab (`index.html?tv=1`) opens automatically.
3. Drag that TV tab to your second monitor/TV and press **`F11`** for fullscreen.

---

## 🎛️ Top Toolbar Buttons

| Button | Purpose |
|---|---|
| `Legacy` | Switch/access legacy mode options |
| `⬇ Export` | Save presentation slides to a `.prsn` backup file (supports ranges & duplicate compare) |
| `⬆ Import` | Load a saved `.prsn` presentation (**Replace All** or **Append**) |
| `☁ Save Slides` / `Cloud Slides` | Save/load presentations in your signed-in cloud account |
| `▶ Present` | Start Dual Screen TV presentation (or single-screen if disabled in Settings) |
| `📖 பரிசுத்த வேதாகமம்` | Open the Tamil Bible panel |
| `🎵 பாடல் புத்தகம்` | Open the Song Book & fullscreen Song Editor |
| `⌨ Shortcuts` | View keyboard shortcuts |
| `⚙ Settings` | Open app settings (Dual Screen toggle, slide transition mode, etc.) |
| `Login` | Sign in for cloud slides, per-user song versioning, and online AI quota |
| `🖼 Extract Verses BETA` | Extract Bible verses from images using AI |
| `🎵 Extract Songs BETA` | Extract songs from 1–3 screenshots using AI |
| `✕ Delete` | Delete the currently selected slide |
| `✕ Delete Range` | Delete a range of slides (also includes **Delete All**) |

---

## ⚙️ Settings Reference

Open **`⚙ Settings`** from the top toolbar:

| Setting | Default | Description |
|---|---|---|
| **Dual Screen (New TV Tab)** | **ON** | Opens a clean, dedicated TV tab (`index.html?tv=1`) when presenting so all original graphics and animations run identically on the TV while your laptop keeps full editing controls. When **OFF**, classic single-screen fullscreen presentation is used. |
| **Slide Transition Mode** | Random / Fade | Choose transitions between slides (including `page-view` slide transitions). |
| **Panel Visibility (Saved Automatically)** | All visible | Toggle `◧ Slides`, `📑 Bookmarks`, and `◨ Preview` in the Dual Screen bar; your preferences persist in `localStorage`. |
| **Column Resizers** | Draggable | Drag the vertical divider bars between Slides, Bookmarks, Editor/Switcher, and Preview to customize widths freely. |

---

## 📺 Dual Screen Control Bar

When presenting in Dual Screen mode, a compact single-row control bar appears at the top:

| Control | Description |
|---|---|
| `● TV LIVE: #x/y` | Shows which slide is currently live on the TV |
| `🏠 Title` (Shortcut: **`T`**) | Immediately jumps to **Slide #1 (Title Slide)** on the TV (even if TV was locked) |
| `◧ Slides` | Show / hide the left main slide list |
| `📑 Bookmarks` | Show / hide the vertical Bookmarks sub-panel |
| `◨ Preview` | Show / hide the right live preview pane |
| `◀ Prev` / `Next ▶` | Step backward / forward on the TV |
| `📺 Send Selected` | Push the currently selected slide to the TV |
| `↻ Flip Verse` | Flip a Bible verse card between reference front and verse text on **both** laptop and TV |
| `👏 Clap` (Shortcut: **`C`**) | Trigger clap animation on both screens |
| `🙏 Amen` (Shortcut: **`A`**) | Trigger Hallelujah Amen graphic on both screens |
| `🎆 Fireworks` (Shortcut: **`S`**) | Trigger fireworks graphic on both screens |
| `✨ Church` (Shortcut: **`L`**) | Toggle floating church name overlay |
| `🌈 Rainbow` (Shortcut: **`G`**) | **Sticky Rainbow toggle** — once ON, Rainbow text effect stays active across **every slide** you switch to until you turn it OFF |
| `↗ Focus TV` | Bring the TV tab to the front (or reopen it if closed) |
| `⏹ Stop TV` | Stop presenting and show the Church Name standby screen on the TV |

### 🔒 Lock TV & Secondary Draft Preview
Located in the header directly above the right-side preview screen:

- Click **`🔓 Lock TV`** to freeze the TV tab and top preview on the current slide (border turns amber: `● LOCKED ON TV (frozen)`).
- While locked, a second **`✎ DRAFT / PREVIEW`** screen appears below it, both cleanly fitted at **exact 16:9 aspect ratio**.
- Clicking any slide in the main list, Bookmarks, Song Switcher, or Quick Bible bar updates **only the private draft preview** — the audience sees zero distraction!
- A **large centered amber popup** (`🔒 TV SCREEN IS LOCKED`) reminds you every **5 seconds** (with a one-click **`🔓 Unlock TV`** button) so you never forget the TV is locked.
- Clicking **`🔒 Unlock TV`** immediately pushes your current draft slide live to the TV and hides the second preview.

---

## 📖 Bible Features

### 1. Main Bible Panel (`📖 பரிசுத்த வேதாகமம்`)
- **Smart Book Search:** Type in **Tamil**, **English**, or **Tanglish** (prefix matches ranked first, then word-boundary, then substring).
- **Single or Multi-Verse Adding:** In the Verse (`வசனம்`) box, enter:
  - Single verse: `1`
  - Comma-separated verses: `1,6,9` → adds 3 separate slides in one click
  - Ranges: `1-4` or `1,3-5,9` → adds every verse in order
  - Click the blue **`i`** icon next to the label for a quick reminder tip.
- **Ad-Hoc Live Display:** Clicking **`Show Fullscreen`** sends the verse directly to the TV tab when Dual Screen is enabled.
- **Larger On-Slide Controls:** Verse slides include crisp, easy-to-click **`‹` / `›`** page arrows, **`2/2`** page indicator, and **`Full` / `Pages`** toggle.

### 2. Quick Bible Navigation Bar (Right Side Below Slide Preview)
Appears automatically in Dual Screen mode whenever you click a **Bible verse slide**:
- **Book Search:** Search by **Tamil, English, or Tanglish**; dropdown opens **upward** so it never clips off-screen; press **`Enter`** to select and jump focus to Chapter.
- **Chapter (`அதி`) & Verse (`வச`):**
  - **Hover or click** to open a scrollable upward number list (zero-gap hover bridge so it stays smoothly open).
  - **Or type a number** and press **`Enter`** to jump directly.
- **`◀ Prev Verse` / `Next Verse ▶`:** Instantly step through verses as the speaker reads (automatically wraps across chapters and books).
- **`↻ Flip`:** Flip the verse card right from the bar.
- **Safe & Lock-Aware:** Does **not** overwrite your saved bookmark slide in the deck, and respects **`Lock TV`** when locked.

---

## 🎵 Song Editor & Live Song Stanza Switcher

### 1. Fullscreen Song Editor (`🎵 பாடல் புத்தகம்`)
Organized into 3 comfortable columns:

- **Left Column (Large Lyrics Preview + Big Editor):**
  - Click **`✎ Edit Lyrics`** next to **`✕ Exit`** to open a **large Tamil-friendly full-height editor** over the left pane.
  - Edit the Title and full Lyrics comfortably (`19px` font, generous line spacing).
  - Press **`Ctrl + Enter`** or click **`💾 Save to Database`** to update `songContent`, refresh the right-side verses list, save to database, and refresh the preview immediately (`Esc` cancels).
- **Middle Column (`QUEUE` Ordering):**
  - Click any card to preview; hover to highlight the matching verse in the left lyrics view.
  - Drag to reorder cards smoothly.
  - While dragging any queued slide, a floating red **`🗑 Drop here to Delete`** dustbin appears at the bottom-center — drop on it to delete the slide instantly.
  - **`History Log`:** Save/Load/Add/Delete song slide orderings.
  - **`+ Add All to Main Slides`:** Adds queued slides to the presentation deck (immediately refreshes main slide list and bookmarks).
  - **`⚡ Quick Slide` / `▶ Temp Slide`:** Previews slides locally on your laptop so you can verify them safely without hijacking the live TV tab.
  - **`📝 Update Song in Database`:** Saves edits permanently (`song_content.js` via `SongSaver` when local & logged out, or per-user cloud versioning when signed in).
- **Right Column (Song Details & Verses):**
  - Tag verses as **`M`** (Main Chorus), **`m`** (Sub-Chorus), or enter a stanza number **`#`**.
  - Typing a stanza number (e.g., `1`) automatically **auto-fills consecutive numbers (`2`, `3`, ...)** in the boxes below; use **`↑` / `↓` arrow keys** to move between `#` boxes.
  - Click **`➕`** OR **drag any verse card (`⠿`) directly into the middle `QUEUE`** (with a green dashed drop area and exact drop-position line).
  - Hovering a verse card highlights that verse in the left lyrics preview.

### 2. Dual Screen Live Song Stanza Switcher
When you click any **song slide** while Dual Screen is active, the middle editor column automatically widens into a **3-column responsive stanza grid**:
- Click any card to jump to that stanza on the TV (or Draft preview if TV is locked).
- **Smooth Pointer Drag & Drop:** Grab and drag any card left/right/across rows (green vertical drop bar shows exact placement). Updates the main `slides[]` order, bookmarks, left slide list, and `LIVE` indicator immediately.
- **Drag-to-Delete Red Dustbin:** Drag any song card onto the bottom-center **`🗑 Drop here to Delete`** dustbin to remove it cleanly from the main slides (no cluttering `✕` buttons on every card).
- **Inline `✎ Edit`:** Edit lyrics right inside a card during worship with options:
  - **`Update all matching slides`** (checked by default)
  - **`Add to history`**
  - **`Sync to song_content.js (SongSaver)`** (updates `song_content.js` directly when `SongSaver.bat` is running)
- **`〈/〉 Edit HTML`:** Switch back to raw HTML editor if needed.

---

## 📂 HTML Slides & Special Templates

- Inside the **HTML** editor tab, click **`📂 Load .html File`** to pick any `.html` file straight from disk without opening Notepad or copy-pasting.
- Included Christmas & Church title pages:
  - `santa_html.html` — Starry Christmas title page with shimmering silver Tamil church name and dancing Santa (uses GPU SVG `<feColorMatrix>` green-screen removal that works even on `file://`).
  - `christmas_title.html` / `christmas_title_new.html` — Alternate Christmas title slides.
  - `church_3d.html` — 3D Church title template.
  - `Html Untouched/` — Ready-to-use templates for announcements, offerings, birthdays/anniversaries, Palm Sunday, Women's Day, and rainbow church titles.

---

## 🤖 AI Verse & Song Extraction (BETA)

- Uses **Gemini** (`gemini-3.8-flash`) with **automatic retry**, JSON recovery, loading spinner, and **`🔄 Retry`** button on failures.
- **Persistent Session History:** Chat history stays open separately for each mode until you click **`🗑 Clear Context`**, allowing natural follow-up instructions.
- **Quota & API Key:**
  - **Local mode:** Unlimited even without signing in.
  - **Online hosted:** Daily quota per email (admin unlimited). API key is managed securely in Firestore (`app_config/ai`) via the admin-only **`🔑 Key`** button.
  - *Security tip:* Never commit your real API key to a public GitHub repo — keep `apiKey: ""` in `ai_config.js` and store the key in Firestore.
- **Extract Songs BETA:**
  - Upload **1–3 screenshots** of a song book page.
  - Ignores minor trailing parenthetical cues (e.g., `(ஆராதனை)`).
  - Auto-separates repeated Sub-Chorus blocks.
  - Checks both **title and content overlap** (avoids false matches on similar titles).
  - Compares against both the original song and saved version with a **side-by-side line-preserving word diff**.
  - Includes **`📋 Copy` / `📋 Copy All`**, **`+ Merge`** between adjacent stanzas, drag-and-drop (`⠿`), quick-insert chips, and improved YouTube search queries.

---

## ⌨️ Keyboard Shortcuts

### Dual Screen Presentation
| Key | Action |
|---|---|
| `→` | Next slide (or Draft preview if TV is locked) |
| `←` | Previous slide (or Draft preview if TV is locked) |
| `T` | Jump to **Title Slide (#1)** on TV |
| `C` | Clap animation |
| `A` | Hallelujah Amen graphic |
| `S` | Fireworks graphic |
| `L` | Toggle Floating Church Name |
| `G` | Toggle sticky **Rainbow** effect |

### Single-Screen Presentation & Editors
| Key | Action |
|---|---|
| `→` / `Space` | Next slide |
| `←` | Previous slide |
| `Home` / `End` | First / Last slide |
| `Esc` | Exit presentation / Close editor overlay |
| `B` | Toggle bookmark on current slide |
| `Ctrl + Enter` | Save lyrics inside left-side Song Lyrics Editor |
| `↑` / `↓` | Move between stanza order (`#`) inputs in Song Editor |
| `Enter` (Quick Bible Bar) | Select matched book / Jump to typed chapter or verse |

---

## 📱 Phone Remote & Voice Control

### Phone Remote Control
1. Run `start_all.bat` on your laptop.
2. Click the phone icon in the toolbar and scan the QR code (or open the URL on the same Wi-Fi).
3. Swipe/tap to navigate slides, jump by slide number, or open bookmarks from anywhere in the hall.

### Voice Control (Optional)
- Run `start_voice_control.bat` (requires Python & microphone permission) for hands-free navigation.

---

## 🐛 Troubleshooting

| Problem | Solution |
|---|---|
| **App updates not showing after edit** | Press **`Ctrl + Shift + R`** (hard refresh) on **both** the main tab and TV tab. |
| **TV tab shows a black screen** | `index.html?tv=1` waits for the main laptop tab to send a slide. Click any slide or **`📺 Send Selected`**. |
| **TV popup blocked** | Allow popups for this site/file in Chrome/Edge/Brave address bar, then click **`↗ Focus TV`**. |
| **AI says `API key not valid`** | Delete the revoked key in Google AI Studio, generate a new key, and save it via **`🔑 Key`** (Firestore) rather than pushing it to GitHub. |
| **SongSaver not updating `song_content.js`** | Make sure `SongSaver.bat` is running on `http://localhost:7777` and you checked **Sync to song_content.js**. |
| **Slides not saving to `Church Backup/`** | Make sure `start_all.bat` (or `start_remote_control.bat`) is running, or manually pick the `Church Backup` folder when prompted. |
| **Bible / Songs empty** | Confirm `bible_content.js` and `song_content.js` are in the same folder as `index.html`. |

---

## 📴 Offline Mode (Browser Cache / PWA)

No `.exe` or installer needed — once you open the live URL **once with internet**, a Service Worker (`sw.js`) saves the entire lightweight app inside your browser cache so it opens instantaneously **without internet** in future services.

### What Gets Cached Automatically
- App shell: `index.html`, `styles.css`, `app.js`, `auth.js`, `ai_config.js`, `ai_handler.js`, `manifest.json`, logos & favicons (**network-first** so online users automatically receive updates).
- Full databases: `bible_content.js` and `song_content.js` (**cache-first** for instant loading & full offline access).
- Heavy `.mp4` videos and `.db` files are excluded so caching stays fast.

### Offline vs. Online Features
| Feature | Works Offline? | Notes |
|---|---|---|
| Tamil Bible & Tanglish Search | ✅ Yes | Full Bible cached locally |
| Song Book, Editor & Stanza Switcher | ✅ Yes | Full song list & local editing |
| Dual Screen TV, Lock TV & Effects | ✅ Yes | Works completely offline |
| Local `.prsn` Export / Import & Auto-save | ✅ Yes | Saved to browser / disk |
| Google Login | 🌐 Internet required | Shows *"Connect to internet to sign in with Google"* |
| Cloud Slides (Save / Load) | 🌐 Internet required | Shows *"Connect to internet to save/get slides from the cloud"* |
| Cloud Song Edits & History Sync | 🌐 Internet required | History still saves locally; shows notice to sync when back online |
| AI Verse & Song Extraction (BETA) | 🌐 Internet required | Shows *"Connect to internet to use AI..."* |

- A subtle **`📴 Offline`** pill appears in the top bar whenever internet is disconnected, plus toast alerts when going offline or back online.
- Chrome/Edge also lets you optionally install it as a lightweight **Add to Desktop / App** shortcut (no `.exe`).

---

## 📁 Project Structure

```text
Bible_Presenter/
├── index.html                # Main UI, Dual Screen bar, Quick Bible Bar, SEO & SW registration
├── app.js                    # Core presentation, Bible, Song Editor & Dual Screen logic
├── styles.css                # Base theme and layout styles
├── sw.js                     # Service Worker for offline browser caching (PWA)
├── manifest.json             # Web App Manifest (optional desktop shortcut)
├── bible_content.js          # Tamil Bible database
├── song_content.js           # Tamil song database
├── auth.js                   # Firebase Auth, cloud slides & per-user song versioning
├── ai_handler.js             # Gemini AI Verse & Song extraction logic
├── ai_config.js              # AI model configuration (keep apiKey empty in public repos)
├── SongSaver.java            # Optional local server (localhost:7777) to save song_content.js
├── robots.txt                # Search & AI crawler permissions
├── sitemap.xml               # Search engine sitemap
├── llms.txt                  # Concise LLM/AI summary file
├── santa_html.html           # Christmas Santa title slide (GPU green-screen removal)
├── christmas_title*.html     # Alternate Christmas title templates
├── church_3d.html            # 3D Church title page
├── CHRISTMASGIF/             # Media assets for Christmas title slides
├── Html Untouched/           # Ready-made church slide templates
├── Church Backup/            # Auto-saved .prsn service presentations
├── start_localhost.bat       # Simple local server launcher
├── start_all.bat             # Full launcher (web + remote + backup)
├── start_remote_control.bat  # Phone remote server only
├── start_voice_control.bat   # Optional voice control launcher
└── README.md                 # This documentation
```

---

## 📚 Guides & Articles

- **Hashnode:** [I Built a Free, Zero-Install Tamil Bible & Song Presenter for Churches (Dual Screen, Offline-Ready, Pure HTML/JS)](https://tamil-bible-presenter.hashnode.dev/i-built-a-free-zero-install-tamil-bible-song-presenter-for-churches-dual-screen-offline-ready-pure-html-js)
- **Dev.to:** [I Built a Free, Zero-Install Tamil Bible & Song Presenter for Churches (Dual Screen, Offline-Ready)](https://dev.to/navinraj/i-built-a-free-zero-install-tamil-bible-song-presenter-for-churches-dual-screen-offline-ready-5240)
- **Medium:** [I Built a Free, Zero-Install Tamil Bible & Song Presenter for Churches (Dual Screen, Offline-Ready)](https://medium.com/@navinrajr1998/i-built-a-free-zero-install-tamil-bible-song-presenter-for-churches-dual-screen-offline-ready-d3b5b50a73f5)

---

## 📜 License & Support

**Free and Open Source** for Tamil Christian churches worldwide — use, modify, and share freely.

- **Contact / Support / Bug Reports:** `navinrajr1998@gmail.com`

**May God bless your ministry! 🙏**
