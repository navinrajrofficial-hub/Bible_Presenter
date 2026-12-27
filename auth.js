// ══════════════════════════════════════════════════════════════════
//  AUTH MODULE (Firebase Cloud Sync + Offline Salted Local Fallback)
//  - Online (when FIREBASE_CONFIG.apiKey is set):
//      * Google Sign-In & Email/Password via Firebase Auth
//      * Per-user songs & history synced to Firestore:
//          users/{uid}/songs/{songId}
//          users/{uid}/meta/history
//  - Offline / file:// / unconfigured:
//      * Salted PBKDF2-SHA256 in browser localStorage
//
//  Firestore Security Rules (paste into Firebase Console -> Firestore -> Rules):
//    rules_version = '2';
//    service cloud.firestore {
//      match /databases/{database}/documents {
//        match /users/{userId}/{document=**} {
//          allow read, write: if request.auth != null && request.auth.uid == userId;
//        }
//      }
//    }
// ══════════════════════════════════════════════════════════════════

// Paste your public Firebase Web App config here (from Firebase Console -> Project Settings -> Your apps):
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCt6q2Cvuh43dom1svfGR7EafO01Bq6WJQ",
  authDomain: "tamilbiblepresenter.firebaseapp.com",
  projectId: "tamilbiblepresenter",
  storageBucket: "tamilbiblepresenter.firebasestorage.app",
  messagingSenderId: "61748887875",
  appId: "1:61748887875:web:2409122daacbf7b5d7eff6",
  measurementId: "G-QDT0GJ3SZX"
};

// Optional fallback: Google OAuth Web Client ID if using standalone GIS without Firebase
const AUTH_GOOGLE_CLIENT_ID = '1078883116338-694tbfb22118tasofmp7um53qho4mm2e.apps.googleusercontent.com';

// Optional: pre-seeded local salted accounts (usernameKey -> { username, salt, hash })
const AUTH_PRESET_USERS = {};

const AUTH_USERS_KEY = 'bp_local_users_v1';
const AUTH_SESSION_KEY = 'bp_local_session_v1';
const AUTH_SONGS_PREFIX = 'bp_user_songs_v1_';
const AUTH_HISTORY_PREFIX = 'bp_user_history_v1_';

let _authCurrentUser = null;
let _authModalMode = 'login';
let _authGoogleInitialized = false;
let _fbApp = null;
let _fbAuth = null;
let _fbDb = null;
let _fbInitPromise = null;
const _masterSongBackup = {};
const _authAddedSongIds = new Set();

function _authIsHttp() {
  return location.protocol === 'http:' || location.protocol === 'https:';
}

function _authHasFirebaseConfig() {
  return !!(FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.appId);
}

// ── DYNAMIC FIREBASE SDK LOADER (never blocks offline startup) ───
function _authLoadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === '1') return resolve();
      existing.addEventListener('load', resolve, { once: true });
      existing.addEventListener('error', reject, { once: true });
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => { s.dataset.loaded = '1'; resolve(); };
    s.onerror = () => reject(new Error('Failed to load ' + src));
    document.head.appendChild(s);
  });
}

async function _authEnsureFirebase() {
  if (!_authHasFirebaseConfig() || !_authIsHttp()) return false;
  if (_fbAuth && _fbDb) return true;
  if (_fbInitPromise) return _fbInitPromise;

  _fbInitPromise = (async () => {
    try {
      const base = 'https://www.gstatic.com/firebasejs/10.12.5';
      await _authLoadScript(`${base}/firebase-app-compat.js`);
      await _authLoadScript(`${base}/firebase-auth-compat.js`);
      await _authLoadScript(`${base}/firebase-firestore-compat.js`);

      if (!window.firebase) return false;
      _fbApp = firebase.apps.length ? firebase.app() : firebase.initializeApp(FIREBASE_CONFIG);
      _fbAuth = firebase.auth();
      _fbDb = firebase.firestore();

      _fbAuth.onAuthStateChanged(async (user) => {
        if (user) {
          const users = _authLoadUsers();
          users[user.uid] = {
            username: user.email || user.displayName || user.uid,
            name: user.displayName || user.email || 'User',
            email: user.email || '',
            provider: 'firebase',
            updatedAt: Date.now()
          };
          _authSaveUsers(users);
          await _authSyncFromFirestore(user.uid);
          _authActivateUser(user.uid);
        } else if (_authCurrentUser && _authIsFirebaseUid(_authCurrentUser)) {
          _authCurrentUser = null;
          _authCloudGeminiKey = '';
          localStorage.removeItem(AUTH_SESSION_KEY);
          _authRestoreMasterSongs();
          _spHistoryBySong = null;
          spEnsureHistoryLoaded();
          spRenderHistoryForCurrentSong();
          _authUpdateUi();
        }
      });

      return true;
    } catch (_) {
      return false;
    }
  })();

  return _fbInitPromise;
}

function _authIsFirebaseUid(key) {
  const users = _authLoadUsers();
  return !!(users[key] && users[key].provider === 'firebase');
}

async function _authSyncFromFirestore(uid) {
  if (!_fbDb || !uid) return;
  try {
    const songsSnap = await _fbDb.collection('users').doc(uid).collection('songs').get();
    const songMap = _authLoadUserSongs(uid);
    songsSnap.forEach(doc => {
      const d = doc.data();
      if (d) {
        songMap[String(doc.id)] = {
          title: String(d.title || ''),
          titleEn: String(d.titleEn || ''),
          artist: String(d.artist || ''),
          content: String(d.content || ''),
          updatedAt: d.updatedAt || Date.now()
        };
      }
    });
    localStorage.setItem(AUTH_SONGS_PREFIX + uid, JSON.stringify(songMap));

    const histDoc = await _fbDb.collection('users').doc(uid).collection('meta').doc('history').get();
    if (histDoc.exists) {
      const hData = histDoc.data();
      if (hData && hData.map && typeof hData.map === 'object') {
        localStorage.setItem(
          AUTH_HISTORY_PREFIX + uid,
          JSON.stringify(spNormalizeHistoryMap(hData.map))
        );
      }
    }

    try {
      const aiDoc = await _fbDb.collection('app_config').doc('ai').get();
      if (aiDoc.exists) {
        const aiData = aiDoc.data();
        if (aiData && typeof aiData.geminiApiKey === 'string') {
          _authCloudGeminiKey = aiData.geminiApiKey.trim();
        }
      }
    } catch (_) {
      // app_config/ai not yet configured or rules not published
    }
  } catch (_) {
    // Offline or Firestore rules not yet published — keep localStorage cache
  }
}

// ── LOCAL STORAGE & SALTED HASH HELPERS ──────────────────────────
function _authToHex(bytes) {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function _authFromHex(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function _authGenerateSalt() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return _authToHex(bytes);
}

async function _authHashPassword(password, saltHex) {
  const enc = new TextEncoder();
  if (window.crypto && crypto.subtle) {
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: _authFromHex(saltHex),
        iterations: 100000,
        hash: 'SHA-256'
      },
      key,
      256
    );
    return _authToHex(new Uint8Array(bits));
  }
  // Fallback for non-secure contexts (e.g. file://) without crypto.subtle
  let h = 2166136261;
  const input = saltHex + ':' + password;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function _authLoadUsers() {
  const merged = Object.assign({}, AUTH_PRESET_USERS);
  try {
    const raw = localStorage.getItem(AUTH_USERS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === 'object') {
      Object.assign(merged, parsed);
    }
  } catch (_) { }
  return merged;
}

function _authSaveUsers(users) {
  try {
    localStorage.setItem(AUTH_USERS_KEY, JSON.stringify(users));
  } catch (_) { }
}

function _authLoadUserSongs(usernameKey) {
  try {
    const raw = localStorage.getItem(AUTH_SONGS_PREFIX + usernameKey);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function _authSaveUserSong(usernameKey, songId, songData, useGlobal = false) {
  const clean = {
    title: String(songData.title || ''),
    titleEn: String(songData.titleEn || ''),
    artist: String(songData.artist || ''),
    content: String(songData.content || ''),
    useGlobal: !!useGlobal,
    updatedAt: Date.now()
  };
  try {
    const map = _authLoadUserSongs(usernameKey);
    map[String(songId)] = clean;
    localStorage.setItem(AUTH_SONGS_PREFIX + usernameKey, JSON.stringify(map));
  } catch (_) { }

  if (_fbDb && _fbAuth && _fbAuth.currentUser && _fbAuth.currentUser.uid === usernameKey) {
    _fbDb.collection('users').doc(usernameKey).collection('songs').doc(String(songId))
      .set(clean, { merge: true })
      .catch(() => { });
  }
}

function _authSaveUserHistory(usernameKey) {
  const normalized = spNormalizeHistoryMap(_spHistoryBySong);
  try {
    localStorage.setItem(AUTH_HISTORY_PREFIX + usernameKey, JSON.stringify(normalized));
  } catch (_) { }

  if (_fbDb && _fbAuth && _fbAuth.currentUser && _fbAuth.currentUser.uid === usernameKey) {
    _fbDb.collection('users').doc(usernameKey).collection('meta').doc('history')
      .set({ map: normalized, updatedAt: Date.now() }, { merge: true })
      .catch(() => { });
  }
}

function _authLoadUserHistory(usernameKey) {
  try {
    const raw = localStorage.getItem(AUTH_HISTORY_PREFIX + usernameKey);
    const parsed = raw ? JSON.parse(raw) : {};
    return spNormalizeHistoryMap(parsed);
  } catch (_) {
    return {};
  }
}

const AUTH_UNLIMITED_AI_EMAILS = ['navinrajr1998@gmail.com'];
const AUTH_AI_DAILY_LIMIT = 10;
const AUTH_AI_USAGE_PREFIX = 'bp_ai_usage_v1_';
let _authCloudGeminiKey = '';

function _authGetCurrentEmail() {
  if (!_authCurrentUser) return '';
  const users = _authLoadUsers();
  const rec = users[_authCurrentUser];
  return rec && (rec.email || rec.username) ? String(rec.email || rec.username).trim().toLowerCase() : '';
}

function authIsUnlimitedAiUser() {
  return AUTH_UNLIMITED_AI_EMAILS.includes(_authGetCurrentEmail());
}

function authIsExtractVersesAllowed() {
  if (typeof IS_ONLINE_HOSTED !== 'undefined' && !IS_ONLINE_HOSTED && !_authCurrentUser) {
    return true;
  }
  return !!_authCurrentUser;
}

function authIsExtractSongsAllowed() {
  if (typeof IS_ONLINE_HOSTED !== 'undefined' && !IS_ONLINE_HOSTED && !_authCurrentUser) {
    return true;
  }
  return authIsUnlimitedAiUser();
}

function authGetCloudGeminiKey() {
  return _authCloudGeminiKey || '';
}

async function authSaveCloudGeminiKey(apiKey) {
  if (!authIsUnlimitedAiUser()) {
    throw new Error('Only the admin account can update the shared API key.');
  }
  const ok = await _authEnsureFirebase();
  if (!ok || !_fbDb || !_fbAuth || !_fbAuth.currentUser) {
    throw new Error('Firebase is not connected. Sign in online first.');
  }
  const cleaned = String(apiKey || '').trim();
  await _fbDb.collection('app_config').doc('ai').set({
    geminiApiKey: cleaned,
    updatedAt: Date.now(),
    updatedBy: _authGetCurrentEmail()
  }, { merge: true });
  _authCloudGeminiKey = cleaned;
  return true;
}

function _authTodayDateStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function _authUsageStorageKey() {
  const id = _authGetCurrentEmail() || _authCurrentUser || 'anon';
  return AUTH_AI_USAGE_PREFIX + id;
}

function _authReadLocalAiUsage() {
  const today = _authTodayDateStr();
  try {
    const raw = JSON.parse(localStorage.getItem(_authUsageStorageKey()) || 'null');
    if (raw && raw.date === today && typeof raw.count === 'number') {
      return { date: today, count: Math.max(0, raw.count) };
    }
  } catch (_) {}
  return { date: today, count: 0 };
}

function _authWriteLocalAiUsage(usage) {
  try {
    localStorage.setItem(_authUsageStorageKey(), JSON.stringify(usage));
  } catch (_) {}
}

async function authGetAiQuotaStatus() {
  // Local mode: always unlimited (with or without login)
  if (typeof IS_ONLINE_HOSTED === 'undefined' || !IS_ONLINE_HOSTED) {
    return { allowed: true, unlimited: true, used: 0, remaining: Infinity, limit: Infinity };
  }
  if (!_authCurrentUser) {
    return { allowed: false, unlimited: false, used: 0, remaining: 0, limit: AUTH_AI_DAILY_LIMIT };
  }
  if (authIsUnlimitedAiUser()) {
    return { allowed: true, unlimited: true, used: 0, remaining: Infinity, limit: Infinity };
  }

  const today = _authTodayDateStr();
  let usage = _authReadLocalAiUsage();

  if (_fbDb && _fbAuth && _fbAuth.currentUser && _authIsFirebaseUid(_authCurrentUser)) {
    try {
      const doc = await _fbDb.collection('users').doc(_fbAuth.currentUser.uid).collection('meta').doc('ai_usage').get();
      if (doc.exists) {
        const d = doc.data();
        if (d && d.date === today && typeof d.count === 'number') {
          usage = { date: today, count: Math.max(usage.count, d.count) };
          _authWriteLocalAiUsage(usage);
        }
      }
    } catch (_) {}
  }

  const remaining = Math.max(0, AUTH_AI_DAILY_LIMIT - usage.count);
  return {
    allowed: remaining > 0,
    unlimited: false,
    used: usage.count,
    remaining,
    limit: AUTH_AI_DAILY_LIMIT
  };
}

async function authConsumeAiPromptQuota() {
  const status = await authGetAiQuotaStatus();
  if (!status.allowed) return status;
  if (status.unlimited) return status;

  const today = _authTodayDateStr();
  const nextCount = status.used + 1;
  const nextUsage = { date: today, count: nextCount };
  _authWriteLocalAiUsage(nextUsage);

  if (_fbDb && _fbAuth && _fbAuth.currentUser && _authIsFirebaseUid(_authCurrentUser)) {
    try {
      await _fbDb.collection('users').doc(_fbAuth.currentUser.uid).collection('meta').doc('ai_usage').set({
        date: today,
        count: nextCount,
        email: _authGetCurrentEmail(),
        updatedAt: Date.now()
      }, { merge: true });
    } catch (_) {}
  }

  const remaining = Math.max(0, AUTH_AI_DAILY_LIMIT - nextCount);
  return {
    allowed: true,
    unlimited: false,
    used: nextCount,
    remaining,
    limit: AUTH_AI_DAILY_LIMIT
  };
}

function _authUpdateUi() {
  const wrap = document.getElementById('local-auth-wrap');
  const signInBtn = document.getElementById('local-signin-btn');
  const userPill = document.getElementById('local-user-pill');
  const nameEl = document.getElementById('local-user-name');
  if (!wrap) return;

  wrap.style.display = 'flex';

  if (_authCurrentUser) {
    if (signInBtn) signInBtn.style.display = 'none';
    if (userPill) userPill.style.display = 'flex';
    const users = _authLoadUsers();
    const rec = users[_authCurrentUser];
    const display = (rec && (rec.name || rec.username)) || _authCurrentUser;
    if (nameEl) {
      nameEl.textContent = (rec && (rec.provider === 'google' || rec.provider === 'firebase'))
        ? display
        : '@' + display;
    }
  } else {
    if (signInBtn) signInBtn.style.display = '';
    if (userPill) userPill.style.display = 'none';
  }
  const extractBtn = document.getElementById('btn-extract-verses');
  if (extractBtn) {
    extractBtn.style.display = authIsExtractVersesAllowed() ? '' : 'none';
  }
  const extractSongsBtn = document.getElementById('btn-extract-songs');
  if (extractSongsBtn) {
    extractSongsBtn.style.display = authIsExtractSongsAllowed() ? '' : 'none';
  }
  if (typeof spSetFsEditorMode === 'function') {
    spSetFsEditorMode(_spFsEditorMode);
  }
}

function _authRestoreMasterSongs() {
  Object.keys(_masterSongBackup).forEach(key => {
    const id = Number(key);
    songContent[id] = _masterSongBackup[key];
    delete _masterSongBackup[key];
  });
  _authAddedSongIds.forEach(id => {
    delete songContent[id];
  });
  _authAddedSongIds.clear();
  _spSongKeys = Object.keys(songContent).map(Number).sort((a, b) => a - b);
  spOnSearch();
  spUpdatePreview();
}

function _authActivateUser(usernameKey) {
  _authRestoreMasterSongs();
  _authCurrentUser = usernameKey;
  localStorage.setItem(AUTH_SESSION_KEY, usernameKey);

  const userSongs = _authLoadUserSongs(usernameKey);
  let changed = false;
  Object.keys(userSongs).forEach(key => {
    const id = Number(key);
    const data = userSongs[key];
    if (Number.isNaN(id) || !data) return;
    if (songContent[id]) {
      if (!Object.prototype.hasOwnProperty.call(_masterSongBackup, String(id))) {
        _masterSongBackup[String(id)] = Object.assign({}, songContent[id]);
      }
    } else {
      _authAddedSongIds.add(id);
    }
    if (!data.useGlobal) {
      songContent[id] = {
        title: String(data.title || ''),
        titleEn: String(data.titleEn || ''),
        artist: String(data.artist || ''),
        content: String(data.content || '')
      };
      changed = true;
    }
  });

  _spHistoryBySong = _authLoadUserHistory(usernameKey);
  spRenderHistoryForCurrentSong();

  if (changed) {
    _spSongKeys = Object.keys(songContent).map(Number).sort((a, b) => a - b);
    spOnSearch();
    spUpdatePreview();
    if (_spSongId !== null && songContent[_spSongId]) {
      spSyncFsEditorFromCurrentSong();
      _spPopulateVerses(songContent[_spSongId]);
      const pf = document.getElementById('present-iframe');
      const overlay = document.getElementById('present-overlay');
      if (pf && overlay && overlay.classList.contains('panel-fs')) {
        pf.srcdoc = _spBuildPageHtml();
      }
    }
  }
  _authUpdateUi();
}

// ── GOOGLE SIGN-IN (Firebase Popup or Standalone GIS) ────────────
async function authSignInWithGoogle() {
  const errEl = document.getElementById('auth-error');
  const showErr = msg => {
    if (errEl) { errEl.textContent = msg; errEl.style.display = 'block'; }
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    showErr('📴 Connect to internet to sign in with Google.');
    if (typeof showToast === 'function') showToast('📴 Connect to internet to sign in with Google', 'error', 3200);
    return;
  }

  if (!_authIsHttp()) {
    showErr('Google Sign-In requires http://localhost (run start_localhost.bat), not file://');
    return;
  }

  const fbReady = await _authEnsureFirebase();
  if (fbReady && _fbAuth) {
    try {
      const provider = new firebase.auth.GoogleAuthProvider();
      const res = await _fbAuth.signInWithPopup(provider);
      closeAuthModal();
      const label = (res.user && (res.user.displayName || res.user.email)) || 'Google User';
      showToast(`✓ Signed in & synced as ${label}`, 'success');
    } catch (err) {
      showErr((err && err.message) || 'Google Sign-In failed.');
    }
    return;
  }

  showErr('Add FIREBASE_CONFIG in auth.js for cloud sync, or use username & password below.');
}

function _authDecodeJwtPayload(token) {
  const parts = String(token || '').split('.');
  if (parts.length < 2) return null;
  const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '==='.slice((b64.length + 3) % 4);
  const json = decodeURIComponent(
    atob(padded).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join('')
  );
  return JSON.parse(json);
}

function _authHandleGoogleCredential(response) {
  try {
    const payload = _authDecodeJwtPayload(response && response.credential);
    if (!payload || !payload.sub) {
      showToast('Google sign-in failed', 'error');
      return;
    }
    const key = 'google_' + payload.sub;
    const users = _authLoadUsers();
    users[key] = {
      username: payload.email || payload.name || key,
      name: payload.name || payload.email || 'Google User',
      email: payload.email || '',
      provider: 'google',
      updatedAt: Date.now()
    };
    _authSaveUsers(users);
    _authActivateUser(key);
    closeAuthModal();
    showToast(`✓ Signed in as ${users[key].name}`, 'success');
  } catch (_) {
    showToast('Failed to process Google login', 'error');
  }
}

function _authRenderGoogleButton() {
  const section = document.getElementById('auth-google-section');
  const btnWrap = document.getElementById('auth-google-btn');
  const noteEl = document.getElementById('auth-google-note');
  if (!section || !btnWrap) return;

  section.style.display = 'flex';

  if (!_authIsHttp()) {
    btnWrap.innerHTML = '';
    if (noteEl) {
      noteEl.textContent = 'Google Sign-In requires http://localhost (run start_localhost.bat), not file://';
      noteEl.style.display = 'block';
    }
    return;
  }

  if (_authHasFirebaseConfig()) {
    if (noteEl) noteEl.style.display = 'none';
    btnWrap.innerHTML = `
      <button type="button" onclick="authSignInWithGoogle()"
        style="width:100%;padding:10px 14px;border-radius:8px;border:1px solid #3f3f46;background:#111827;color:#f3f4f6;font-size:13px;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;">
        <span>G</span><span>Continue with Google (Cloud Sync)</span>
      </button>`;
    return;
  }

  if (!AUTH_GOOGLE_CLIENT_ID) {
    btnWrap.innerHTML = '';
    if (noteEl) {
      noteEl.textContent = 'To enable Cloud Sync + Google Sign-In, add FIREBASE_CONFIG in auth.js.';
      noteEl.style.display = 'block';
    }
    return;
  }

  if (!window.google || !google.accounts || !google.accounts.id) {
    btnWrap.innerHTML = '';
    if (noteEl) {
      noteEl.textContent = 'Loading Google Sign-In... (if offline or blocked by Brave Shields, use username & password below)';
      noteEl.style.display = 'block';
    }
    const modal = document.getElementById('auth-modal');
    if (modal && modal.style.display !== 'none') {
      setTimeout(_authRenderGoogleButton, 600);
    }
    return;
  }

  if (noteEl) noteEl.style.display = 'none';
  if (!_authGoogleInitialized) {
    google.accounts.id.initialize({
      client_id: AUTH_GOOGLE_CLIENT_ID,
      callback: _authHandleGoogleCredential
    });
    _authGoogleInitialized = true;
  }
  btnWrap.innerHTML = '';
  google.accounts.id.renderButton(btnWrap, {
    theme: 'filled_black',
    size: 'large',
    width: 334,
    text: 'continue_with'
  });
}

// ── MODAL & LOGIN / SIGNUP ───────────────────────────────────────
function openAuthModal(mode = 'login') {
  const modal = document.getElementById('auth-modal');
  if (!modal) return;
  setAuthModalMode(mode);
  const errEl = document.getElementById('auth-error');
  if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }

  const uEl = document.getElementById('auth-username');
  const pEl = document.getElementById('auth-password');
  const footerNote = document.getElementById('auth-footer-note');
  const useCloud = _authHasFirebaseConfig() && _authIsHttp();
  if (uEl) {
    uEl.placeholder = useCloud ? 'Email address' : 'Username (min 3 chars)';
  }
  if (pEl) {
    pEl.placeholder = useCloud ? 'Password (min 6 chars)' : 'Password (min 4 chars)';
  }
  if (footerNote) {
    footerNote.textContent = useCloud
      ? 'Cloud sync enabled (Firebase Auth + Firestore)'
      : 'Salted PBKDF2-SHA256 stored in browser';
  }

  modal.style.display = 'flex';
  _authRenderGoogleButton();
  if (uEl) { uEl.focus(); uEl.select(); }
}

function closeAuthModal() {
  const modal = document.getElementById('auth-modal');
  if (modal) modal.style.display = 'none';
}

function setAuthModalMode(mode) {
  _authModalMode = mode === 'signup' ? 'signup' : 'login';
  const titleEl = document.getElementById('auth-modal-title');
  const submitEl = document.getElementById('auth-submit-btn');
  const tabLogin = document.getElementById('auth-tab-login');
  const tabSignup = document.getElementById('auth-tab-signup');
  const isSignup = _authModalMode === 'signup';
  if (titleEl) titleEl.textContent = isSignup ? '🔐 Create Account' : '🔐 Sign In';
  if (submitEl) submitEl.textContent = isSignup ? 'Create Account' : 'Login';
  if (tabLogin) {
    tabLogin.style.borderColor = isSignup ? '#2a2a2e' : '#34d399';
    tabLogin.style.background = isSignup ? '#111827' : 'rgba(52,211,153,0.16)';
    tabLogin.style.color = isSignup ? '#9ca3af' : '#6ee7b7';
  }
  if (tabSignup) {
    tabSignup.style.borderColor = isSignup ? '#34d399' : '#2a2a2e';
    tabSignup.style.background = isSignup ? 'rgba(52,211,153,0.16)' : '#111827';
    tabSignup.style.color = isSignup ? '#6ee7b7' : '#9ca3af';
  }
}

async function submitAuthModal() {
  const uEl = document.getElementById('auth-username');
  const pEl = document.getElementById('auth-password');
  const errEl = document.getElementById('auth-error');
  const showErr = msg => {
    if (errEl) { errEl.textContent = msg; errEl.style.display = 'block'; }
  };

  const username = (uEl ? uEl.value : '').trim();
  const password = pEl ? pEl.value : '';

  // Cloud path (Firebase Email/Password)
  if (_authHasFirebaseConfig() && _authIsHttp()) {
    if (!username.includes('@')) {
      showErr('Please enter a valid email address for cloud sync.');
      return;
    }
    if (password.length < 6) {
      showErr('Password must be at least 6 characters.');
      return;
    }
    const fbReady = await _authEnsureFirebase();
    if (!fbReady || !_fbAuth) {
      showErr('Could not reach Firebase right now. Check your internet connection.');
      return;
    }
    try {
      if (_authModalMode === 'signup') {
        await _fbAuth.createUserWithEmailAndPassword(username, password);
        closeAuthModal();
        showToast(`✓ Cloud account created for ${username}`, 'success');
      } else {
        await _fbAuth.signInWithEmailAndPassword(username, password);
        closeAuthModal();
        showToast(`✓ Signed in & synced as ${username}`, 'success');
      }
    } catch (err) {
      showErr((err && err.message) || 'Authentication failed.');
    }
    return;
  }

  // Offline / Local Salted PBKDF2-SHA256 path
  const key = username.toLowerCase();
  if (username.length < 3) { showErr('Username must be at least 3 characters.'); return; }
  if (password.length < 4) { showErr('Password must be at least 4 characters.'); return; }

  const users = _authLoadUsers();

  if (_authModalMode === 'signup') {
    if (users[key]) { showErr('Username already exists. Please login.'); return; }
    const salt = _authGenerateSalt();
    const hash = await _authHashPassword(password, salt);
    users[key] = { username, salt, hash, createdAt: Date.now() };
    _authSaveUsers(users);
    _authActivateUser(key);
    closeAuthModal();
    showToast(`✓ Account @${username} created & signed in!`, 'success');
  } else {
    const rec = users[key];
    if (!rec || !rec.salt || !rec.hash) {
      showErr('Account not found. Switch to Create Account.');
      return;
    }
    const hash = await _authHashPassword(password, rec.salt);
    if (hash !== rec.hash) { showErr('Incorrect password.'); return; }
    _authActivateUser(key);
    closeAuthModal();
    showToast(`✓ Signed in as @${rec.username}`, 'success');
  }
}

async function authSignOut() {
  if (_fbAuth && _fbAuth.currentUser) {
    try { await _fbAuth.signOut(); } catch (_) { }
  }
  _authCurrentUser = null;
  localStorage.removeItem(AUTH_SESSION_KEY);
  if (window.google && google.accounts && google.accounts.id) {
    try { google.accounts.id.disableAutoSelect(); } catch (_) { }
  }
  _authRestoreMasterSongs();
  _spHistoryBySong = null;
  spEnsureHistoryLoaded();
  spRenderHistoryForCurrentSong();
  _authUpdateUi();
  showToast('Signed out — master database restored', 'info');
}

function _authGetSongVersionState(songId) {
  if (songId === null || songId === undefined || !songContent[songId]) return null;
  if (_authAddedSongIds.has(songId)) return 'custom';
  if (_authCurrentUser && Object.prototype.hasOwnProperty.call(_masterSongBackup, String(songId))) {
    const userSongs = _authLoadUserSongs(_authCurrentUser);
    const rec = userSongs[String(songId)];
    if (rec && rec.useGlobal) return 'global-overridden';
    return 'edited';
  }
  return 'global';
}

function authSwitchSongVersion(songId, mode) {
  if (!_authCurrentUser || songId === null || songId === undefined) return;
  const key = String(songId);
  const userSongs = _authLoadUserSongs(_authCurrentUser);
  const rec = userSongs[key];
  const master = _masterSongBackup[key];
  if (!rec || !master) return;

  const useGlobal = mode === 'global';
  _authSaveUserSong(_authCurrentUser, songId, rec, useGlobal);

  if (useGlobal) {
    songContent[songId] = Object.assign({}, master);
    showToast('🌐 Switched to Global Version', 'info');
  } else {
    songContent[songId] = {
      title: String(rec.title || ''),
      titleEn: String(rec.titleEn || ''),
      artist: String(rec.artist || ''),
      content: String(rec.content || '')
    };
    showToast('✏️ Switched to Your Edited Version', 'success');
  }

  spUpdatePreview();
  spSyncFsEditorFromCurrentSong();
  _spPopulateVerses(songContent[songId]);
  const pf = document.getElementById('present-iframe');
  const overlay = document.getElementById('present-overlay');
  if (pf && overlay && overlay.classList.contains('panel-fs')) {
    pf.srcdoc = _spBuildPageHtml();
  }
}

function _authUpdateVersionBars(songId) {
  const state = _authGetSongVersionState(songId);
  const bars = [
    document.getElementById('sp-version-bar'),
    document.getElementById('sp-fs-version-bar')
  ];
  bars.forEach(bar => {
    if (!bar) return;
    if (!state) {
      bar.style.display = 'none';
      bar.innerHTML = '';
      return;
    }
    bar.style.display = 'flex';
    if (state === 'edited') {
      bar.innerHTML = `
        <span style="display:inline-flex;align-items:center;gap:5px;color:#fbbf24;font-weight:600;">✏️ Edited Version</span>
        <button type="button" onclick="authSwitchSongVersion(${songId}, 'global')"
          style="background:rgba(59,130,246,0.16);border:1px solid rgba(59,130,246,0.45);color:#93c5fd;border-radius:5px;padding:3px 8px;font-size:11px;cursor:pointer;font-family:inherit;">🌐 Use Global Version</button>`;
    } else if (state === 'global-overridden') {
      bar.innerHTML = `
        <span style="display:inline-flex;align-items:center;gap:5px;color:#93c5fd;font-weight:600;">🌐 Global Version</span>
        <button type="button" onclick="authSwitchSongVersion(${songId}, 'edited')"
          style="background:rgba(251,191,36,0.14);border:1px solid rgba(251,191,36,0.45);color:#fde68a;border-radius:5px;padding:3px 8px;font-size:11px;cursor:pointer;font-family:inherit;">✏️ Use My Edit</button>`;
    } else if (state === 'custom') {
      bar.innerHTML = `<span style="display:inline-flex;align-items:center;gap:5px;color:#6ee7b7;font-weight:600;">⭐ My Custom Song</span>`;
    } else {
      bar.innerHTML = `<span style="display:inline-flex;align-items:center;gap:5px;color:#9ca3af;font-weight:500;">🌐 Global Version</span>`;
    }
  });
}

// ══════════════════════════════════════════════════════════════════
//  CLOUD PRESENTATIONS (Firestore users/{uid}/presentations/{id})
//  Stores .json.gz as base64; auto-chunks > 700 KB into subcollection
// ══════════════════════════════════════════════════════════════════
const CLOUD_CHUNK_SIZE = 700000;

async function _authGetCloudContext() {
  if (!_authIsHttp()) {
    throw new Error('Cloud storage requires http:// or https:// (not file://)');
  }
  const ok = await _authEnsureFirebase();
  if (!ok || !_fbDb || !_fbAuth) {
    throw new Error('Firebase is unavailable');
  }
  const user = _fbAuth.currentUser;
  if (!user) {
    return null;
  }
  return { db: _fbDb, uid: user.uid };
}

function _cloudDocIdFromName(name) {
  const clean = String(name || '')
    .trim()
    .replace(/\.json\.gz$/i, '')
    .replace(/\.json$/i, '')
    .replace(/\.prsn$/i, '')
    .replace(/[\/\\#?\[\]]+/g, '_')
    .slice(0, 120);
  return clean || `presentation_${Date.now()}`;
}

async function _cloudDeleteSubcollectionChunks(presRef) {
  const chunksSnap = await presRef.collection('chunks').get();
  if (chunksSnap.empty) return;
  let batch = _fbDb.batch();
  let ops = 0;
  for (const doc of chunksSnap.docs) {
    batch.delete(doc.ref);
    ops++;
    if (ops >= 450) {
      await batch.commit();
      batch = _fbDb.batch();
      ops = 0;
    }
  }
  if (ops > 0) await batch.commit();
}

async function authCloudListPresentations() {
  const ctx = await _authGetCloudContext();
  if (!ctx) return null;
  const snap = await ctx.db
    .collection('users')
    .doc(ctx.uid)
    .collection('presentations')
    .orderBy('updatedAt', 'desc')
    .get();
  const list = [];
  snap.forEach(doc => {
    const d = doc.data() || {};
    list.push({
      id: doc.id,
      name: String(d.name || doc.id),
      format: String(d.format || 'json.gz'),
      slideCount: Number(d.slideCount || 0),
      rawBytes: Number(d.rawBytes || 0),
      gzBytes: Number(d.gzBytes || 0),
      chunkCount: Number(d.chunkCount || 1),
      createdAt: Number(d.createdAt || d.updatedAt || 0),
      updatedAt: Number(d.updatedAt || 0)
    });
  });
  return list;
}

async function authCloudSavePresentation({ name, b64, slideCount, rawBytes, gzBytes, overwrite = false }) {
  const ctx = await _authGetCloudContext();
  if (!ctx) return { needsAuth: true };

  const docId = _cloudDocIdFromName(name);
  const presRef = ctx.db.collection('users').doc(ctx.uid).collection('presentations').doc(docId);
  const existing = await presRef.get();

  if (existing.exists && !overwrite) {
    return { exists: true, docId, name: (existing.data() && existing.data().name) || docId };
  }

  const now = Date.now();
  const createdAt = existing.exists ? Number((existing.data() || {}).createdAt || now) : now;

  const chunks = [];
  for (let i = 0; i < b64.length; i += CLOUD_CHUNK_SIZE) {
    chunks.push(b64.slice(i, i + CLOUD_CHUNK_SIZE));
  }
  if (!chunks.length) chunks.push('');

  // Clean up any prior chunks before writing new layout
  await _cloudDeleteSubcollectionChunks(presRef);

  const meta = {
    name: String(name || docId).trim() || docId,
    format: 'json.gz',
    slideCount: Number(slideCount || 0),
    rawBytes: Number(rawBytes || 0),
    gzBytes: Number(gzBytes || 0),
    chunkCount: chunks.length,
    data: chunks.length === 1 ? chunks[0] : null,
    createdAt,
    updatedAt: now
  };

  await presRef.set(meta);

  if (chunks.length > 1) {
    let batch = ctx.db.batch();
    let ops = 0;
    for (let i = 0; i < chunks.length; i++) {
      const chunkRef = presRef.collection('chunks').doc(String(i));
      batch.set(chunkRef, { index: i, data: chunks[i] });
      ops++;
      if (ops >= 450) {
        await batch.commit();
        batch = ctx.db.batch();
        ops = 0;
      }
    }
    if (ops > 0) await batch.commit();
  }

  return { ok: true, docId, name: meta.name, chunkCount: chunks.length };
}

async function authCloudLoadPresentation(docId) {
  const ctx = await _authGetCloudContext();
  if (!ctx) return { needsAuth: true };

  const presRef = ctx.db.collection('users').doc(ctx.uid).collection('presentations').doc(docId);
  const snap = await presRef.get();
  if (!snap.exists) {
    throw new Error('Presentation not found in cloud');
  }
  const meta = snap.data() || {};
  let b64 = '';
  if (Number(meta.chunkCount || 1) <= 1 && typeof meta.data === 'string') {
    b64 = meta.data;
  } else {
    const chunksSnap = await presRef.collection('chunks').get();
    const parts = [];
    chunksSnap.forEach(d => {
      const cd = d.data() || {};
      parts.push({ index: Number(cd.index || 0), data: String(cd.data || '') });
    });
    parts.sort((a, b) => a.index - b.index);
    b64 = parts.map(p => p.data).join('');
  }
  return { meta, b64 };
}

async function authCloudDeletePresentation(docId) {
  const ctx = await _authGetCloudContext();
  if (!ctx) return { needsAuth: true };

  const presRef = ctx.db.collection('users').doc(ctx.uid).collection('presentations').doc(docId);
  await _cloudDeleteSubcollectionChunks(presRef);
  await presRef.delete();
  return { ok: true };
}

(function authInit() {
  if (typeof IS_ONLINE_HOSTED !== 'undefined' && IS_ONLINE_HOSTED) {
    const fb = document.getElementById('footer-bar');
    if (fb) fb.style.display = 'none';
  }
  const saved = localStorage.getItem(AUTH_SESSION_KEY);
  const users = _authLoadUsers();
  if (saved && users[saved]) {
    _authActivateUser(saved);
  } else {
    _authUpdateUi();
  }
  if (_authHasFirebaseConfig() && _authIsHttp()) {
    _authEnsureFirebase();
  }
})();
