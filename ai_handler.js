// Handles the Gemini API Logic and chat-style modal for extracting verses from an image

let uploadedBase64Image = null;
let uploadedImageMimeType = null;
let uploadedImages = []; // [{ base64, mimeType, dataUrl }]
let aiAssistantMode = "verses"; // 'verses' | 'songs'
let extractedVersesData = []; // [{book, chapter, verse}]
let aiChatHistory = []; // [{ role: 'user'|'model', text: string }]
let _lastSongContext = null; // { songId, matchedBy, title, titleEn, rawStanzas }
const aiChatStateByMode = {
  verses: { nodes: [], chatHistory: [] },
  songs: { nodes: [], chatHistory: [] }
};
let _aiLastRenderedMode = null;
let cachedBookRegex = null;
let cachedBookNames = null;

function getGeminiApiKey() {
  if (typeof AI_CONFIG !== "undefined" && AI_CONFIG && AI_CONFIG.apiKey && AI_CONFIG.apiKey !== "YOUR_API_KEY_HERE") {
    return AI_CONFIG.apiKey.trim();
  }
  if (typeof authGetCloudGeminiKey === "function") {
    const cloudKey = authGetCloudGeminiKey();
    if (cloudKey) return cloudKey;
  }
  try {
    return (localStorage.getItem("bp_gemini_api_key") || "").trim();
  } catch (_) {
    return "";
  }
}

async function refreshAIQuotaBadge() {
  const badge = document.getElementById("ai-quota-badge");
  if (!badge || typeof authGetAiQuotaStatus !== "function") return;
  const status = await authGetAiQuotaStatus();
  if (status.unlimited) {
    badge.textContent = "Unlimited";
    badge.style.color = "#34d399";
    badge.style.background = "rgba(16,185,129,0.15)";
  } else {
    badge.textContent = `${status.remaining}/${status.limit} left today`;
    badge.style.color = status.remaining > 0 ? "#93c5fd" : "#f87171";
    badge.style.background = status.remaining > 0 ? "rgba(59,130,246,0.15)" : "rgba(239,68,68,0.15)";
  }
}

function toggleAICloudKeyBar() {
  const bar = document.getElementById("ai-cloud-key-bar");
  const input = document.getElementById("ai-cloud-key-input");
  if (!bar) return;
  const show = bar.style.display === "none" || !bar.style.display;
  bar.style.display = show ? "flex" : "none";
  if (show && input) {
    input.value = getGeminiApiKey();
    input.focus();
  }
}

async function saveAICloudKeyFromModal() {
  const input = document.getElementById("ai-cloud-key-input");
  if (!input) return;
  const val = input.value.trim();
  if (!val) {
    appendChatMessage("assistant", "Please paste a valid Gemini API key first.");
    return;
  }
  try {
    if (typeof authSaveCloudGeminiKey === "function") {
      await authSaveCloudGeminiKey(val);
      appendChatMessage("assistant", "✓ Shared Gemini API key saved to Firebase for all logged-in users.");
    } else {
      localStorage.setItem("bp_gemini_api_key", val);
      appendChatMessage("assistant", "✓ Gemini API key saved locally.");
    }
    const bar = document.getElementById("ai-cloud-key-bar");
    if (bar) bar.style.display = "none";
  } catch (err) {
    appendChatMessage("assistant", `Error saving key to Firebase: ${err.message}`);
  }
}

function _saveCurrentAIChatModeState(mode) {
  const historyEl = document.getElementById("ai-chat-history");
  if (!historyEl || !aiChatStateByMode[mode]) return;
  const savedNodes = [];
  while (historyEl.children.length > 1) {
    savedNodes.push(historyEl.removeChild(historyEl.children[1]));
  }
  aiChatStateByMode[mode].nodes = savedNodes;
  aiChatStateByMode[mode].chatHistory = aiChatHistory.slice();
}

function _restoreAIChatModeState(mode) {
  const historyEl = document.getElementById("ai-chat-history");
  if (!historyEl || !aiChatStateByMode[mode]) return;
  while (historyEl.children.length > 1) {
    historyEl.removeChild(historyEl.lastChild);
  }
  aiChatStateByMode[mode].nodes.forEach((node) => historyEl.appendChild(node));
  aiChatHistory = aiChatStateByMode[mode].chatHistory.slice();
  historyEl.scrollTop = historyEl.scrollHeight;
}

function _openAIModalWithMode(mode) {
  const nextMode = mode === "songs" ? "songs" : "verses";
  if (_aiLastRenderedMode && _aiLastRenderedMode !== nextMode) {
    _saveCurrentAIChatModeState(_aiLastRenderedMode);
  }
  aiAssistantMode = nextMode;

  const modal = document.getElementById("extract-verses-modal");
  if (!modal) return;
  modal.style.display = "flex";

  if (_aiLastRenderedMode !== nextMode) {
    _restoreAIChatModeState(nextMode);
    _aiLastRenderedMode = nextMode;
  }

  const iconEl = document.getElementById("ai-modal-icon");
  const titleEl = document.getElementById("ai-modal-title");
  const subEl = document.getElementById("ai-modal-subtitle");
  const inputEl = document.getElementById("ai-chat-input");
  const dialogEl = document.getElementById("ai-modal-dialog");

  if (aiAssistantMode === "songs") {
    if (dialogEl) {
      dialogEl.style.width = "min(860px, 95vw)";
      dialogEl.style.height = "min(88vh, 880px)";
    }
    if (iconEl) iconEl.textContent = "🎵";
    if (titleEl) titleEl.textContent = "AI Song Assistant";
    if (subEl) subEl.textContent = "Paste or upload 1–3 song screenshots";
    if (inputEl) inputEl.placeholder = "Paste 1–3 song screenshots (Ctrl+V) or upload...";
  } else {
    if (dialogEl) {
      dialogEl.style.width = "min(540px, 95vw)";
      dialogEl.style.height = "min(82vh, 800px)";
    }
    if (iconEl) iconEl.textContent = "✨";
    if (titleEl) titleEl.textContent = "AI Verse Assistant";
    if (subEl) subEl.textContent = "Paste image (Ctrl+V) or text to extract verses";
    if (inputEl) inputEl.placeholder = "Paste image (Ctrl+V), upload screenshot, or type a message...";
  }

  const keyBtn = document.getElementById("ai-cloud-key-btn");
  const keyBar = document.getElementById("ai-cloud-key-bar");
  if (keyBtn) {
    keyBtn.style.display = (typeof authIsUnlimitedAiUser === "function" && authIsUnlimitedAiUser()) ? "" : "none";
  }
  if (keyBar) keyBar.style.display = "none";
  refreshAIQuotaBadge();

  if (inputEl) inputEl.focus();
}

function openExtractVersesModal() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    if (typeof showToast === "function") {
      showToast("📴 Connect to internet to use AI Verse Assistant.", "error", 3200);
    }
    return;
  }
  if (typeof authIsExtractVersesAllowed === "function" && !authIsExtractVersesAllowed()) {
    if (typeof showToast === "function") {
      showToast("Please sign in to use AI Verse Assistant.", "error");
    }
    return;
  }
  _openAIModalWithMode("verses");
}

function openExtractSongsModal() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    if (typeof showToast === "function") {
      showToast("📴 Connect to internet to use Extract Songs AI.", "error", 3200);
    }
    return;
  }
  const allowed = typeof authIsExtractSongsAllowed === "function"
    ? authIsExtractSongsAllowed()
    : (typeof authIsUnlimitedAiUser === "function" && authIsUnlimitedAiUser());
  if (!allowed) {
    if (typeof showToast === "function") {
      showToast("Extract Songs is currently restricted.", "error");
    }
    return;
  }
  _openAIModalWithMode("songs");
}

function closeExtractVersesModal() {
  const modal = document.getElementById("extract-verses-modal");
  if (!modal) return;
  modal.style.display = "none";
}

function resetAIChatState() {
  uploadedBase64Image = null;
  uploadedImageMimeType = null;
  uploadedImages = [];
  extractedVersesData = [];
  aiChatHistory = [];

  renderAIImagePreviews();

  const input = document.getElementById("ai-chat-input");
  if (input) input.value = "";

  const actions = document.getElementById("ai-chat-actions");
  const checklist = document.getElementById("ai-chat-checklist");
  if (actions) actions.style.display = "none";
  if (checklist) checklist.innerHTML = "";

  if (aiChatStateByMode[aiAssistantMode]) {
    aiChatStateByMode[aiAssistantMode].nodes = [];
    aiChatStateByMode[aiAssistantMode].chatHistory = [];
  }
  if (aiAssistantMode === "songs") {
    _lastSongContext = null;
  }

  const history = document.getElementById("ai-chat-history");
  if (history && history.children.length > 1) {
    while (history.children.length > 1) {
      history.removeChild(history.lastChild);
    }
  }
}

function initAIVerseAssistant() {
  const input = document.getElementById("ai-chat-input");
  if (!input) return;

  input.addEventListener("paste", handleAIPaste);
  input.addEventListener("keydown", function(event) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      processAIInput();
    }
  });
}

function renderAIImagePreviews() {
  const previewWrap = document.getElementById("ai-input-preview-container");
  if (!previewWrap) return;
  previewWrap.innerHTML = "";

  if (!uploadedImages.length) {
    previewWrap.style.display = "none";
    uploadedBase64Image = null;
    uploadedImageMimeType = null;
    return;
  }

  uploadedBase64Image = uploadedImages[0].base64;
  uploadedImageMimeType = uploadedImages[0].mimeType;
  previewWrap.style.display = "flex";

  uploadedImages.forEach((imgObj, idx) => {
    const box = document.createElement("div");
    box.style.position = "relative";
    box.style.width = "fit-content";

    const img = document.createElement("img");
    img.src = imgObj.dataUrl;
    img.style.height = "58px";
    img.style.borderRadius = "4px";
    img.style.border = "1px solid #3f3f46";

    const rm = document.createElement("button");
    rm.type = "button";
    rm.textContent = "✕";
    rm.onclick = () => removeAIImageAt(idx);
    rm.style.position = "absolute";
    rm.style.top = "-6px";
    rm.style.right = "-6px";
    rm.style.background = "#ef4444";
    rm.style.color = "#fff";
    rm.style.border = "none";
    rm.style.borderRadius = "50%";
    rm.style.width = "18px";
    rm.style.height = "18px";
    rm.style.fontSize = "10px";
    rm.style.cursor = "pointer";
    rm.style.display = "flex";
    rm.style.alignItems = "center";
    rm.style.justifyContent = "center";

    box.appendChild(img);
    box.appendChild(rm);
    previewWrap.appendChild(box);
  });
}

function removeAIImageAt(index) {
  uploadedImages.splice(index, 1);
  renderAIImagePreviews();
}

function loadAIImageFile(file) {
  if (!file) return;
  const maxImages = aiAssistantMode === "songs" ? 3 : 1;
  const reader = new FileReader();
  reader.onload = function(e) {
    const dataUrl = e.target.result;
    if (!dataUrl) return;

    const parts = dataUrl.split(",");
    if (parts.length < 2) return;

    const item = {
      base64: parts[1],
      mimeType: file.type || "image/png",
      dataUrl
    };

    if (maxImages === 1) {
      uploadedImages = [item];
    } else {
      if (uploadedImages.length >= maxImages) {
        uploadedImages.shift();
      }
      uploadedImages.push(item);
    }
    renderAIImagePreviews();
  };
  reader.readAsDataURL(file);
}

function handleAIImageFileSelect(event) {
  const files = event && event.target && event.target.files ? Array.from(event.target.files) : [];
  const limit = aiAssistantMode === "songs" ? 3 : 1;
  files.slice(0, limit).forEach((file) => loadAIImageFile(file));
  if (event && event.target) event.target.value = "";
}

function handleAIPaste(event) {
  if (!event.clipboardData || !event.clipboardData.items) return;

  const items = Array.from(event.clipboardData.items);
  const imageItems = items.filter((item) => item.type && item.type.startsWith("image/"));

  if (!imageItems.length) return;

  event.preventDefault();
  const limit = aiAssistantMode === "songs" ? 3 : 1;
  imageItems.slice(0, limit).forEach((it) => loadAIImageFile(it.getAsFile()));
}

function clearAIImage() {
  uploadedImages = [];
  uploadedBase64Image = null;
  uploadedImageMimeType = null;
  renderAIImagePreviews();
}

function processAIInput() {
  const input = document.getElementById("ai-chat-input");
  const textValue = input ? input.value.trim() : "";

  const imagesCopy = uploadedImages.slice();
  if (imagesCopy.length === 0 && !textValue) return;

  if (textValue) {
    appendChatMessage("user", textValue, { isText: true });
  }
  imagesCopy.forEach((imgObj) => {
    appendChatMessage("user", "[image pasted]", { isImage: true, imageSrc: imgObj.dataUrl });
  });
  if (imagesCopy.length > 0) {
    clearAIImage();
  }

  if (input) {
    input.value = "";
    input.style.height = "";
  }

  if (aiAssistantMode === "songs") {
    if (imagesCopy.length > 0) {
      extractSongFromImages(imagesCopy, textValue);
    } else if (textValue) {
      chatWithGemini(textValue);
    }
    return;
  }

  if (imagesCopy.length > 0) {
    extractVersesFromImage(imagesCopy[0].base64, imagesCopy[0].mimeType, textValue);
  } else if (textValue) {
    // Check if pasted text directly contains Bible references
    const parsed = extractRefsFromText(textValue);
    if (parsed.length > 0) {
      extractedVersesData = parsed;
      renderExtractedVerses(parsed);
      appendChatMessage("assistant", `Found ${parsed.length} verse reference(s). Confirm and click "Add Selected to Slides" below.`);
      return;
    }

    // Otherwise, chat with Gemini AI
    chatWithGemini(textValue);
  }
}

function _ensureAILoaderStyles() {
  if (document.getElementById("ai-loader-keyframes")) return;
  const style = document.createElement("style");
  style.id = "ai-loader-keyframes";
  style.textContent = "@keyframes aiSpin { to { transform: rotate(360deg); } }";
  document.head.appendChild(style);
}

function _showAILoadingBubble(labelText) {
  const historyEl = document.getElementById("ai-chat-history");
  if (!historyEl) return null;
  _ensureAILoaderStyles();

  const row = document.createElement("div");
  row.className = "ai-chat-row assistant";

  const bubble = document.createElement("div");
  bubble.className = "ai-chat-bubble assistant";
  bubble.style.display = "inline-flex";
  bubble.style.alignItems = "center";
  bubble.style.gap = "8px";
  bubble.style.color = "#93c5fd";

  const spinner = document.createElement("span");
  spinner.style.width = "14px";
  spinner.style.height = "14px";
  spinner.style.border = "2px solid rgba(147,197,253,0.25)";
  spinner.style.borderTopColor = "#60a5fa";
  spinner.style.borderRadius = "50%";
  spinner.style.display = "inline-block";
  spinner.style.animation = "aiSpin 0.8s linear infinite";

  const txt = document.createElement("span");
  txt.textContent = labelText || "Processing...";

  bubble.appendChild(spinner);
  bubble.appendChild(txt);
  row.appendChild(bubble);
  historyEl.appendChild(row);
  historyEl.scrollTop = historyEl.scrollHeight;
  return row;
}

function _removeAILoadingBubble(row) {
  if (row && row.parentNode) row.parentNode.removeChild(row);
}

function appendChatMessage(role, content, options) {
  if (aiChatStateByMode[aiAssistantMode]) {
    aiChatStateByMode[aiAssistantMode].nodes = [];
    aiChatStateByMode[aiAssistantMode].chatHistory = [];
  }
  if (aiAssistantMode === "songs") {
    _lastSongContext = null;
  }

  const history = document.getElementById("ai-chat-history");
  if (!history) return;

  const wrapper = document.createElement("div");
  wrapper.className = `ai-chat-row ${role}`;

  const bubble = document.createElement("div");
  bubble.className = `ai-chat-bubble ${role}`;

  if (options && options.isImage) {
    const img = document.createElement("img");
    img.src = (options && options.imageSrc) || (document.getElementById("ai-input-image-preview") && document.getElementById("ai-input-image-preview").src) || "";
    img.alt = "Pasted image";
    img.className = "ai-chat-image";
    bubble.appendChild(img);
  } else {
    bubble.textContent = content;
    bubble.style.whiteSpace = "pre-wrap";
  }

  wrapper.appendChild(bubble);
  history.appendChild(wrapper);
  history.scrollTop = history.scrollHeight;
}

function getSelectedProvider() {
  const select = document.getElementById("ai-provider-select");
  if (!select) return "gemini";
  return select.value || "gemini";
}

async function listAvailableModels() {
  const provider = getSelectedProvider();

  if (provider === "openai") {
    await listOpenAIModels();
    return;
  }

  if (provider === "groq") {
    await listGroqModels();
    return;
  }

  if (provider === "openrouter") {
    await listOpenRouterModels();
    return;
  }

  const geminiKey = getGeminiApiKey();
  if (!geminiKey) {
    appendChatMessage("assistant", "Please configure your Gemini API Key in ai_config.js first.");
    return;
  }

  appendChatMessage("assistant", "Fetching Gemini models...");

  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${geminiKey}`;

  try {
    const response = await fetch(apiUrl, {
      method: "GET",
      headers: {
        "Content-Type": "application/json"
      }
    });

    if (!response.ok) {
      const errData = await response.json();
      throw new Error(errData.error && errData.error.message ? errData.error.message : "List models failed");
    }

    const data = await response.json();
    const models = Array.isArray(data.models) ? data.models : [];
    const usable = models.filter((model) => {
      const methods = model.supportedGenerationMethods || [];
      return methods.includes("generateContent");
    });

    if (usable.length === 0) {
      appendChatMessage("assistant", "No models with generateContent are available for this key.");
      return;
    }

    const lines = usable
      .map((model) => model.name || "")
      .filter((name) => name.length > 0)
      .sort();

    appendChatMessage(
      "assistant",
      "Available Gemini models:\n" + lines.join("\n")
    );
  } catch (error) {
    appendChatMessage("assistant", `Error: ${error.message}`);
    console.error("List models error:", error);
  }
}

async function listOpenAIModels() {
  if (!AI_CONFIG || !AI_CONFIG.openaiApiKey || AI_CONFIG.openaiApiKey === "YOUR_OPENAI_KEY_HERE") {
    appendChatMessage("assistant", "Please configure your OpenAI API Key in ai_config.js first.");
    return;
  }

  appendChatMessage("assistant", "Fetching OpenAI models...");

  try {
    const response = await fetch("https://api.openai.com/v1/models", {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${AI_CONFIG.openaiApiKey}`
      }
    });

    if (!response.ok) {
      const errData = await response.json();
      const message = errData && errData.error && errData.error.message ? errData.error.message : "List models failed";
      throw new Error(message);
    }

    const data = await response.json();
    const models = Array.isArray(data.data) ? data.data : [];
    const lines = models
      .map((model) => model.id || "")
      .filter((name) => name.length > 0)
      .sort();

    if (lines.length === 0) {
      appendChatMessage("assistant", "No models returned by OpenAI.");
      return;
    }

    appendChatMessage(
      "assistant",
      "Available OpenAI models:\n" + lines.join("\n")
    );
  } catch (error) {
    appendChatMessage("assistant", `Error: ${error.message}`);
    console.error("List OpenAI models error:", error);
  }
}

async function listGroqModels() {
  if (!AI_CONFIG || !AI_CONFIG.groqApiKey || AI_CONFIG.groqApiKey === "YOUR_GROQ_KEY_HERE") {
    appendChatMessage("assistant", "Please configure your Groq API Key in ai_config.js first.");
    return;
  }

  appendChatMessage("assistant", "Fetching Groq models...");

  try {
    const response = await fetch("https://api.groq.com/openai/v1/models", {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${AI_CONFIG.groqApiKey}`
      }
    });

    if (!response.ok) {
      const errData = await response.json();
      const message = errData && errData.error && errData.error.message ? errData.error.message : "List models failed";
      throw new Error(message);
    }

    const data = await response.json();
    const models = Array.isArray(data.data) ? data.data : [];
    const lines = models
      .map((model) => model.id || "")
      .filter((name) => name.length > 0)
      .sort();

    if (lines.length === 0) {
      appendChatMessage("assistant", "No models returned by Groq.");
      return;
    }

    const vision = lines.filter((name) => isGroqVisionModel(name));
    const others = lines.filter((name) => !isGroqVisionModel(name));
    const visionBlock = vision.length > 0 ? "Vision models:\n" + vision.join("\n") : "Vision models: (none)";
    const otherBlock = others.length > 0 ? "Other models:\n" + others.join("\n") : "Other models: (none)";

    appendChatMessage("assistant", visionBlock + "\n\n" + otherBlock);
  } catch (error) {
    appendChatMessage("assistant", `Error: ${error.message}`);
    console.error("List Groq models error:", error);
  }
}

async function listOpenRouterModels() {
  appendChatMessage("assistant", "Fetching OpenRouter models...");

  try {
    const response = await fetch("https://openrouter.ai/api/v1/models");

    if (!response.ok) {
      const errData = await response.json();
      const message = errData && errData.error && errData.error.message ? errData.error.message : "List models failed";
      throw new Error(message);
    }


    const data = await response.json();
    const models = Array.isArray(data.data) ? data.data : [];
    const lines = models
      .map((model) => model.id || "")
      .filter((name) => name.length > 0)
      .sort();

    if (lines.length === 0) {
      appendChatMessage("assistant", "No models returned by OpenRouter.");
      return;
    }

    appendChatMessage(
      "assistant",
      "Available OpenRouter models:\n" + lines.join("\n")
    );
  } catch (error) {
    appendChatMessage("assistant", `Error: ${error.message}`);
    console.error("List OpenRouter models error:", error);
  }
}

const UNIVERSAL_AI_PROMPT = `
Analyze this image and identify all the Tamil Bible verse references.
Read the text horizontally first, then vertically.

Return the result strictly as a JSON object with two fields:
- "verses": an array of strictly parsed objects.
- "unparseable": an array of strings representing lines you could not parse.

For "verses", map each verse to an object with exactly these keys:
"book" (Full Tamil book name, e.g., "சங்கீதம்", "மத்தேயு", "லூக்கா"). Resolve abbreviations (e.g., "மத்" -> "மத்தேயு", "லூக்" -> "லூக்கா").
"chapter" (number),
"verse" (number).

Important Context & Rules:
1. Shortened forms like "லூக்" should be expanded to "லூக்கா". Match to common standard Tamil Bible book namings.
2. If text contains a range like "1-5" (e.g., "மத்தேயு 1:1-5"), expand it! Expand it to create 5 objects: chapter 1 verse 1, chapter 1 verse 2, chapter 1 verse 3, chapter 1 verse 4, and chapter 1 verse 5.
3. Ignore extra content, titles, or commentary. Focus only on book, chapter, and verse references.
4. If a line looks like a reference but lacks clear book/chapter/verse, place its literal text into the "unparseable" array.

Example Response Format:
{
  "verses": [
    {"book": "சங்கீதம்", "chapter": 35, "verse": 1},
    {"book": "யோவான்", "chapter": 3, "verse": 16},
    {"book": "லூக்கா", "chapter": 2, "verse": 1},
    {"book": "லூக்கா", "chapter": 2, "verse": 2}
  ],
  "unparseable": [
    "பாடல்கள் - 5",
    "Some unreadable text"
  ]
}

Do not include any explanation, markdown formatting, or text outside the JSON object.
`;

function extractRefsFromText(text) {
  if (!text) return [];

  const trimmed = text.trim();
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      let list = [];
      if (Array.isArray(parsed)) {
          list = parsed;
      } else if (parsed && Array.isArray(parsed.verses)) {
          list = parsed.verses;
      }

      const normalized = list
        .filter((item) => item && item.book && item.chapter && item.verse)
        .map((item) => ({
          book: String(item.book).trim(),
          chapter: parseInt(item.chapter, 10),
          verse: parseInt(item.verse, 10)
        }))
        .filter((item) => !Number.isNaN(item.chapter) && !Number.isNaN(item.verse));

      return dedupeRefs(normalized);
    } catch (e) {
      // Continue with regex parsing if JSON fails.
    }
  }

  const bookPattern = getBookRegex();
  if (!bookPattern) return [];

  const refs = [];
  // Matches e.g. "எபிரேயர் 11:1", "எபிரேயர் 11:1-4", "எபிரேயர் 11:1,6,9", "எபிரேயர் 11:1, 3-5, 9"
  const regex = new RegExp(`${bookPattern}\\s*(\\d{1,3})\\s*[:.\\-]\\s*([\\d,\\-\\s]+?)(?=$|\\n|;|\\.(?!\\d)|${bookPattern})`, "g");
  let match = null;
  while ((match = regex.exec(text)) !== null) {
    const book = match[1];
    const chapter = parseInt(match[2], 10);
    const verseSpec = String(match[3] || "").trim();
    if (Number.isNaN(chapter) || !verseSpec) continue;

    verseSpec.split(",").forEach((part) => {
      const token = part.trim();
      if (!token) return;
      const rangeM = token.match(/^(\d{1,3})\s*-\s*(\d{1,3})$/);
      if (rangeM) {
        let a = parseInt(rangeM[1], 10);
        let b = parseInt(rangeM[2], 10);
        if (Number.isNaN(a) || Number.isNaN(b)) return;
        if (a > b) { const t = a; a = b; b = t; }
        for (let v = a; v <= b; v++) {
          refs.push({ book, chapter, verse: v });
        }
      } else {
        const v = parseInt(token, 10);
        if (!Number.isNaN(v)) {
          refs.push({ book, chapter, verse: v });
        }
      }
    });
  }

  return dedupeRefs(refs);
}

function dedupeRefs(refs) {
  const seen = new Set();
  const unique = [];
  refs.forEach((ref) => {
    const key = `${ref.book}|${ref.chapter}|${ref.verse}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(ref);
    }
  });
  return unique;
}

function getBookRegex() {
  if (cachedBookRegex) return cachedBookRegex;

  let names = [];
  if (typeof bibleData !== "undefined") {
    // bibleData is an object with book names as keys
    names = Object.keys(bibleData).filter((name) => name && name.trim().length > 0);
  }

  if (names.length === 0) return null;

  cachedBookNames = names.sort((a, b) => b.length - a.length);
  const escaped = cachedBookNames.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

  cachedBookRegex = `(${escaped.join("|")})`;
  return cachedBookRegex;
}

async function extractVersesFromImage(imageBase64, imageMime, extraNote) {
  const b64 = imageBase64 || uploadedBase64Image;
  const mime = imageMime || uploadedImageMimeType || "image/png";

  if (!b64) {
    appendChatMessage("assistant", "Please paste or upload an image first (Ctrl+V).");
    return;
  }

  const provider = getSelectedProvider();

  if (provider === "openai") {
    appendChatMessage("assistant", "Processing image with OpenAI...");
    await extractVersesWithOpenAI();
    return;
  }

  if (provider === "groq") {
    appendChatMessage("assistant", "Processing image with Groq...");
    await extractVersesWithGroq();
    return;
  }

  if (provider === "openrouter") {
    appendChatMessage("assistant", "Processing image with OpenRouter...");
    await extractVersesWithOpenRouter();
    return;
  }

  appendChatMessage("assistant", "Processing image with Gemini AI...");

  const geminiKey = getGeminiApiKey();
  if (!geminiKey) {
    appendChatMessage("assistant", "Gemini API Key is not configured yet. Please ask the admin to set it.");
    return;
  }

  if (typeof authConsumeAiPromptQuota === "function") {
    const quota = await authConsumeAiPromptQuota();
    refreshAIQuotaBadge();
    if (!quota.allowed) {
      appendChatMessage("assistant", `Daily limit reached (${quota.limit}/${quota.limit} prompts used today). Please try again tomorrow.`);
      return;
    }
  }

  const model = (typeof AI_CONFIG !== "undefined" && AI_CONFIG.model) || "gemini-3.8-flash";
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;

  const promptText = extraNote
    ? `${UNIVERSAL_AI_PROMPT}\n\nAdditional user note: ${extraNote}`
    : UNIVERSAL_AI_PROMPT;

  const requestBody = {
    contents: [
      {
        parts: [
          { text: promptText },
          {
            inlineData: {
              mimeType: mime,
              data: b64
            }
          }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.1
    }
  };

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errData = await response.json();
      throw new Error(errData.error && errData.error.message ? errData.error.message : "API Request Failed");
    }

    const data = await response.json();
    let textResponse = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] ? data.candidates[0].content.parts[0].text : "";

    if (!textResponse) {
      appendChatMessage("assistant", "Empty response from AI.");
      return;
    }

    textResponse = textResponse.replace(/```json/g, "").replace(/```/g, "").trim();

    let parsedVerses = [];
    let unparseable = [];
    try {
      const parsedData = JSON.parse(textResponse);
      if (Array.isArray(parsedData)) {
          parsedVerses = parsedData;
      } else if (parsedData.verses) {
          parsedVerses = parsedData.verses || [];
          unparseable = parsedData.unparseable || [];
      }
    } catch (e) {
      console.error("Failed to parse Gemini response:", textResponse);
      appendChatMessage("assistant", "Failed to parse AI response. Check console for details.");
      return;
    }

    if (!Array.isArray(parsedVerses) || parsedVerses.length === 0) {
      appendChatMessage("assistant", "No Bible verses found in the image.");
      if (unparseable.length > 0) {
        appendChatMessage("assistant", "Unparseable lines:\n" + unparseable.join("\n"));
      }
      return;
    }

    extractedVersesData = parsedVerses;
    aiChatHistory.push({
      role: "user",
      text: extraNote ? `[Uploaded Bible verse image] ${extraNote}` : "[Uploaded Bible verse image]"
    });
    aiChatHistory.push({
      role: "model",
      text: JSON.stringify({ verses: parsedVerses, unparseable })
    });
    renderExtractedVerses(parsedVerses);
    appendChatMessage("assistant", `Found ${parsedVerses.length} verse(s). Review and add to slides below.`);
    if (unparseable.length > 0) {
        appendChatMessage("assistant", "Unparseable lines (please add manually):\n" + unparseable.join("\n"));
    }
  } catch (error) {
    appendChatMessage("assistant", `Error: ${error.message}`);
    console.error("Gemini API Error:", error);
  }
}

async function chatWithGemini(userMessage) {
  const geminiKey = getGeminiApiKey();
  if (!geminiKey) {
    appendChatMessage("assistant", "Gemini API Key is not configured yet. Please ask the admin to set it.");
    return;
  }

  if (typeof authConsumeAiPromptQuota === "function") {
    const quota = await authConsumeAiPromptQuota();
    refreshAIQuotaBadge();
    if (!quota.allowed) {
      appendChatMessage("assistant", `Daily limit reached (${quota.limit}/${quota.limit} prompts used today). Please try again tomorrow.`);
      return;
    }
  }

  const model = (typeof AI_CONFIG !== "undefined" && AI_CONFIG.model) || "gemini-3.8-flash";
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;

  aiChatHistory.push({ role: "user", text: userMessage });

  const contents = aiChatHistory.map((msg) => ({
    role: msg.role === "model" ? "model" : "user",
    parts: [{ text: msg.text }]
  }));

  const systemText = aiAssistantMode === "songs"
    ? `You are a helpful Tamil Christian Song Presenter assistant. You already have the extracted song(s) and DB match context from this session in the conversation history.
When the user asks to restructure, edit, separate chorus/sub-chorus/stanzas, or save/add a song or version to the DB/history/slides, respond briefly AND include a single JSON code block at the end with this exact schema so the app can show a Save & Add to Slides confirmation button:
\`\`\`json
{
  "action": "confirm_song",
  "title": "Tamil Song Title",
  "titleEn": "English Title",
  "rawStanzas": ["stanza 1", "stanza 2"],
  "orderedStanzas": [
    { "label": "Main Chorus", "text": "..." },
    { "label": "Sub Chorus", "text": "..." },
    { "label": "Verse 1", "text": "..." }
  ],
  "youtubeUrl": ""
}
\`\`\`
Keep the user's printed-book Tamil lyrics accurate unless they explicitly ask to edit a word.`
    : "You are a helpful Tamil Bible Presenter assistant. Help the user find, clarify, or format Tamil Bible verse references (Book, Chapter/Adhigaram, Verse). When listing Bible verse references, write them clearly in standard Tamil format like 'யோவான் 3:16' or 'சங்கீதம் 23:1' so the app parser can detect them.";

  const requestBody = {
    systemInstruction: {
      parts: [{
        text: systemText
      }]
    },
    contents,
    generationConfig: {
      temperature: 0.3
    }
  };

  // Show animated loading spinner while waiting for Gemini
  const loadingRow = _showAILoadingBubble("Thinking...");

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody)
    });

    _removeAILoadingBubble(loadingRow);

    if (!response.ok) {
      const errData = await response.json();
      throw new Error(errData.error && errData.error.message ? errData.error.message : "Gemini chat request failed");
    }

    const data = await response.json();
    const reply = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0]
      ? data.candidates[0].content.parts[0].text
      : "";

    if (!reply) {
      appendChatMessage("assistant", "Empty response from Gemini.");
      return;
    }

    aiChatHistory.push({ role: "model", text: reply });

    if (aiAssistantMode === "songs") {
      // Check if Gemini returned an actionable song JSON block
      let songActionPlan = null;
      const jsonBlocks = reply.match(/```json\s*([\s\S]*?)```/gi) || [];
      for (let bi = jsonBlocks.length - 1; bi >= 0; bi--) {
        try {
          const parsedBlock = _safeParseAiJson(jsonBlocks[bi]);
          if (parsedBlock && Array.isArray(parsedBlock.orderedStanzas) && parsedBlock.orderedStanzas.length > 0) {
            songActionPlan = parsedBlock;
            break;
          }
        } catch (_) {}
      }
      if (!songActionPlan) {
        try {
          const fallbackParsed = _safeParseAiJson(reply);
          if (fallbackParsed && Array.isArray(fallbackParsed.orderedStanzas) && fallbackParsed.orderedStanzas.length > 0) {
            songActionPlan = fallbackParsed;
          }
        } catch (_) {}
      }

      if (songActionPlan) {
        const cleanNote = reply.replace(/```json[\s\S]*?```/gi, "").trim();
        if (cleanNote) appendChatMessage("assistant", cleanNote);
        const ctx = _lastSongContext || {};
        const firstStanzaText = (Array.isArray(songActionPlan.rawStanzas) && songActionPlan.rawStanzas[0])
          || (ctx.rawStanzas && ctx.rawStanzas[0])
          || (songActionPlan.orderedStanzas[0] && songActionPlan.orderedStanzas[0].text)
          || "";
        const ytSearchLines = String(firstStanzaText).split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 2).join(" ");
        const ytQuery = ytSearchLines.length > (songActionPlan.title || ctx.title || "").length
          ? ytSearchLines
          : (songActionPlan.title || ctx.title || "Tamil Christian song");
        const ytUrl = (songActionPlan.youtubeUrl && /^https?:\/\//i.test(songActionPlan.youtubeUrl))
          ? songActionPlan.youtubeUrl
          : `https://www.youtube.com/results?search_query=${encodeURIComponent(ytQuery + " Tamil Christian song")}`;
        _renderSongOrderConfirmation(
          {
            title: songActionPlan.title || ctx.title || "Song",
            titleEn: songActionPlan.titleEn || ctx.titleEn || "",
            rawStanzas: Array.isArray(songActionPlan.rawStanzas) && songActionPlan.rawStanzas.length
              ? songActionPlan.rawStanzas
              : (ctx.rawStanzas || songActionPlan.orderedStanzas.map((s) => s.text)),
            orderedStanzas: songActionPlan.orderedStanzas,
            extraWebStanzas: Array.isArray(songActionPlan.extraWebStanzas) ? songActionPlan.extraWebStanzas : [],
            youtubeUrl: ytUrl
          },
          ctx.songId !== undefined ? ctx.songId : null,
          ctx.matchedBy || "none"
        );
        return;
      }
    }

    appendChatMessage("assistant", reply);

    if (aiAssistantMode === "verses") {
      const detected = extractRefsFromText(reply);
      if (detected.length > 0) {
        extractedVersesData = detected;
        renderExtractedVerses(detected);
      }
    }
  } catch (error) {
    _removeAILoadingBubble(loadingRow);
    appendChatMessage("assistant", `Error: ${error.message}`);
    console.error("Gemini Chat Error:", error);
  }
}

async function extractVersesWithOpenAI() {
  if (!AI_CONFIG || !AI_CONFIG.openaiApiKey || AI_CONFIG.openaiApiKey === "YOUR_OPENAI_KEY_HERE") {
    appendChatMessage("assistant", "Please configure your OpenAI API Key in ai_config.js first.");
    return;
  }

  const model = AI_CONFIG.openaiModel || "gpt-4o";
  const apiUrl = "https://api.openai.com/v1/responses";

  const promptText = UNIVERSAL_AI_PROMPT;

  const imageUrl = `data:${uploadedImageMimeType || "image/png"};base64,${uploadedBase64Image}`;

  const requestBody = {
    model,
    input: [
      {
        role: "user",
        content: [
          { type: "input_text", text: promptText },
          { type: "input_image", image_url: imageUrl }
        ]
      }
    ]
  };

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${AI_CONFIG.openaiApiKey}`
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errData = await response.json();
      const message = errData && errData.error && errData.error.message ? errData.error.message : "OpenAI request failed";
      throw new Error(message);
    }

    const data = await response.json();
    const textResponse = extractOpenAIText(data);
    if (!textResponse) {
      appendChatMessage("assistant", "Empty response from OpenAI.");
      return;
    }

    let parsedVerses = [];
    let unparseable = [];
    try {
      const parsedData = JSON.parse(textResponse);
      if (Array.isArray(parsedData)) {
          parsedVerses = parsedData;
      } else if (parsedData.verses) {
          parsedVerses = parsedData.verses || [];
          unparseable = parsedData.unparseable || [];
      }
    } catch (e) {
      console.error("Failed to parse OpenAI response:", textResponse);
      appendChatMessage("assistant", "Failed to parse OpenAI response. Check console for details.");
      return;
    }

    if (!Array.isArray(parsedVerses) || parsedVerses.length === 0) {
      appendChatMessage("assistant", "No Bible verses found in the image.");
      if (unparseable.length > 0) {
        appendChatMessage("assistant", "Unparseable lines:\n" + unparseable.join("\n"));
      }
      return;
    }

    extractedVersesData = parsedVerses;
    renderExtractedVerses(parsedVerses);
    appendChatMessage("assistant", `Found ${parsedVerses.length} verse(s). Review and add to slides below.`);
    if (unparseable.length > 0) {
        appendChatMessage("assistant", "Unparseable lines (please add manually):\n" + unparseable.join("\n"));
    }
  } catch (error) {
    appendChatMessage("assistant", `Error: ${error.message}`);
    console.error("OpenAI API Error:", error);
  }
}

function extractOpenAIText(data) {
  if (!data || !Array.isArray(data.output)) return "";
  for (let i = 0; i < data.output.length; i++) {
    const item = data.output[i];
    if (!item || !Array.isArray(item.content)) continue;
    for (let j = 0; j < item.content.length; j++) {
      const part = item.content[j];
      if (part && part.type === "output_text" && part.text) {
        return part.text.trim().replace(/```json/g, "").replace(/```/g, "").trim();
      }
    }
  }
  return "";
}

async function extractVersesWithGroq() {
  if (!AI_CONFIG || !AI_CONFIG.groqApiKey || AI_CONFIG.groqApiKey === "YOUR_GROQ_KEY_HERE") {
    appendChatMessage("assistant", "Please configure your Groq API Key in ai_config.js first.");
    return;
  }

  const model = AI_CONFIG.groqModel || "llama-3.2-11b-vision-preview";
  if (!isGroqVisionModel(model)) {
    appendChatMessage("assistant", "Selected Groq model does not support images. Choose a Groq vision model (name contains 'vision').");
    return;
  }
  const apiUrl = "https://api.groq.com/openai/v1/chat/completions";

  const promptText = UNIVERSAL_AI_PROMPT;

  const imageUrl = `data:${uploadedImageMimeType || "image/png"};base64,${uploadedBase64Image}`;

  const requestBody = {
    model,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: promptText },
          { type: "image_url", image_url: { url: imageUrl } }
        ]
      }
    ],
    temperature: 0.1
  };

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${AI_CONFIG.groqApiKey}`
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errData = await response.json();
      const message = errData && errData.error && errData.error.message ? errData.error.message : "Groq request failed";
      throw new Error(message);
    }

    const data = await response.json();
    const textResponse = extractGroqText(data);
    if (!textResponse) {
      appendChatMessage("assistant", "Empty response from Groq.");
      return;
    }

    let parsedVerses = [];
    let unparseable = [];
    try {
      const parsedData = JSON.parse(textResponse);
      if (Array.isArray(parsedData)) {
          parsedVerses = parsedData;
      } else if (parsedData.verses) {
          parsedVerses = parsedData.verses || [];
          unparseable = parsedData.unparseable || [];
      }
    } catch (e) {
      console.error("Failed to parse Groq response:", textResponse);
      appendChatMessage("assistant", "Failed to parse Groq response. Check console for details.");
      return;
    }

    if (!Array.isArray(parsedVerses) || parsedVerses.length === 0) {
      appendChatMessage("assistant", "No Bible verses found in the image.");
      if (unparseable.length > 0) {
        appendChatMessage("assistant", "Unparseable lines:\n" + unparseable.join("\n"));
      }
      return;
    }

    extractedVersesData = parsedVerses;
    renderExtractedVerses(parsedVerses);
    appendChatMessage("assistant", `Found ${parsedVerses.length} verse(s). Review and add to slides below.`);
    if (unparseable.length > 0) {
        appendChatMessage("assistant", "Unparseable lines (please add manually):\n" + unparseable.join("\n"));
    }
  } catch (error) {
    appendChatMessage("assistant", `Error: ${error.message}`);
    console.error("Groq API Error:", error);
  }
}

async function extractVersesWithOpenRouter() {
  if (!AI_CONFIG || !AI_CONFIG.openrouterApiKey || AI_CONFIG.openrouterApiKey === "YOUR_OPENROUTER_KEY_HERE") {
    appendChatMessage("assistant", "Please configure your OpenRouter API Key in ai_config.js first.");
    return;
  }

  const model = AI_CONFIG.openrouterModel || "openai/gpt-4o-mini";
  const apiUrl = "https://openrouter.ai/api/v1/chat/completions";

  const promptText = UNIVERSAL_AI_PROMPT;

  const imageUrl = `data:${uploadedImageMimeType || "image/png"};base64,${uploadedBase64Image}`;

  const requestBody = {
    model,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: promptText },
          { type: "image_url", image_url: { url: imageUrl } }
        ]
      }
    ],
    temperature: 0.1
  };

  const headers = {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${AI_CONFIG.openrouterApiKey}`
  };

  if (AI_CONFIG.openrouterReferer) {
    headers["HTTP-Referer"] = AI_CONFIG.openrouterReferer;
  }
  if (AI_CONFIG.openrouterTitle) {
    headers["X-Title"] = AI_CONFIG.openrouterTitle;
  }

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errData = await response.json();
      const message = errData && errData.error && errData.error.message ? errData.error.message : "OpenRouter request failed";
      throw new Error(message);
    }

    const data = await response.json();
    const textResponse = extractOpenRouterText(data);
    if (!textResponse) {
      appendChatMessage("assistant", "Empty response from OpenRouter.");
      return;
    }

    let parsedVerses = [];
    let unparseable = [];
    try {
      const parsedData = JSON.parse(textResponse);
      if (Array.isArray(parsedData)) {
          parsedVerses = parsedData;
      } else if (parsedData.verses) {
          parsedVerses = parsedData.verses || [];
          unparseable = parsedData.unparseable || [];
      }
    } catch (e) {
      console.error("Failed to parse OpenRouter response:", textResponse);
      appendChatMessage("assistant", "Failed to parse OpenRouter response. Check console for details.");
      return;
    }

    if (!Array.isArray(parsedVerses) || parsedVerses.length === 0) {
      appendChatMessage("assistant", "No Bible verses found in the image.");
      if (unparseable.length > 0) {
        appendChatMessage("assistant", "Unparseable lines:\n" + unparseable.join("\n"));
      }
      return;
    }

    extractedVersesData = parsedVerses;
    renderExtractedVerses(parsedVerses);
    appendChatMessage("assistant", `Found ${parsedVerses.length} verse(s). Review and add to slides below.`);
    if (unparseable.length > 0) {
        appendChatMessage("assistant", "Unparseable lines (please add manually):\n" + unparseable.join("\n"));
    }
  } catch (error) {
    appendChatMessage("assistant", `Error: ${error.message}`);
    console.error("OpenRouter API Error:", error);
  }
}

function extractOpenRouterText(data) {
  if (!data || !Array.isArray(data.choices) || data.choices.length === 0) return "";
  const message = data.choices[0] && data.choices[0].message ? data.choices[0].message.content : "";
  if (!message) return "";
  return String(message).trim().replace(/```json/g, "").replace(/```/g, "").trim();
}

function extractGroqText(data) {
  if (!data || !Array.isArray(data.choices) || data.choices.length === 0) return "";
  const message = data.choices[0] && data.choices[0].message ? data.choices[0].message.content : "";
  if (!message) return "";
  return String(message).trim().replace(/```json/g, "").replace(/```/g, "").trim();
}

function isGroqVisionModel(modelName) {
  if (!modelName) return false;
  return String(modelName).toLowerCase().includes("vision");
}

function renderExtractedVerses(verses) {
  if (aiChatStateByMode[aiAssistantMode]) {
    aiChatStateByMode[aiAssistantMode].nodes = [];
    aiChatStateByMode[aiAssistantMode].chatHistory = [];
  }
  if (aiAssistantMode === "songs") {
    _lastSongContext = null;
  }

  const history = document.getElementById("ai-chat-history");
  if (!history) return;

  const wrapper = document.createElement("div");
  wrapper.className = "ai-chat-row assistant";

  const bubble = document.createElement("div");
  bubble.className = "ai-chat-bubble assistant";
  bubble.style.width = "100%"; // Give it full width for the UI

  const clForm = document.createElement("div");
  clForm.style.display = "flex";
  clForm.style.flexDirection = "column";
  clForm.style.gap = "6px";
  clForm.style.marginBottom = "12px";
  clForm.style.maxHeight = "200px";
  clForm.style.overflowY = "auto";

  const checkboxes = [];
  verses.forEach((v, index) => {
    const item = document.createElement("div");
    item.className = "ai-check-item";

    const verseData = lookupVerseInBible(v.book, v.chapter, v.verse);

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.id = `ai-inline-cb-${Date.now()}-${index}`;
    cb.checked = !!verseData;

    const label = document.createElement("label");
    label.htmlFor = cb.id;
    label.textContent = verseData
      ? `${verseData.reference}`
      : `${v.book} ${v.chapter}:${v.verse} (not found)`;
    if (!verseData) {
      label.style.color = "#f87171";
    }

    item.appendChild(cb);
    item.appendChild(label);
    clForm.appendChild(item);
    checkboxes.push({ cb, verse: v });
  });

  const btn = document.createElement("button");
  btn.textContent = "Add Selected to Slides";
  btn.style.width = "100%";
  btn.style.background = "#22c55e";
  btn.style.color = "#18181b";
  btn.style.border = "none";
  btn.style.padding = "10px";
  btn.style.borderRadius = "6px";
  btn.style.cursor = "pointer";
  btn.style.fontFamily = "'DM Mono', monospace";
  btn.style.fontWeight = "600";
  btn.style.transition = "0.2s";

  btn.onclick = () => {
    let addedCount = 0;
    const notFound = [];
    checkboxes.forEach((c) => {
      if (c.cb.checked) {
        const verseData = lookupVerseInBible(c.verse.book, c.verse.chapter, c.verse.verse);
        if (verseData && addSlideFromVerse(verseData.text, verseData.reference)) {
          addedCount++;
        } else {
          notFound.push(`${c.verse.book} ${c.verse.chapter}:${c.verse.verse}`);
        }
      }
    });
    if (addedCount > 0) {
      appendChatMessage("assistant", `✓ Added ${addedCount} verse(s) to the main slides.`);
    }
    if (notFound.length > 0) {
      appendChatMessage("assistant", `⚠ Not found in Bible: ${notFound.join(", ")}`);
    }
    btn.textContent = addedCount > 0 ? "Added!" : "Nothing Added";
    btn.disabled = true;
    btn.style.background = "#3f3f46";
    btn.style.color = "#a1a1aa";
    btn.style.cursor = "not-allowed";
  };

  bubble.appendChild(clForm);
  bubble.appendChild(btn);
  wrapper.appendChild(bubble);
  history.appendChild(wrapper);
  history.scrollTop = history.scrollHeight;
}

// Reuse the existing verse searching behavior from app.js to add it to the main slide.
// We need to fetch the verse text. The system already has bible_content.js with bibleData object.
// We will look up the verse manually.
function addSelectedVersesToMain() {
  // Deprecated globally: Checkboxes and Add buttons are now generated inline in the chat history.
  closeExtractVersesModal();
}

// Function to find the verse text in bibleData and add to main slide
function addVerseToMain(bookName, chapter, verse) {
  // Check if bibleData exists (from bible_content.js)
  if (typeof bibleData === 'undefined') {
    console.error("bibleData is not loaded");
    return false;
  }
  
  // Try to find the book in bibleData. Usually the book name inside bibleData might include English or full Tamil.
  // The bibleData structure inside bible_content.js usually is an array of objects.
  // We may need to search by regex or directly if it matches tightly.
  let targetBook = null;
  // Let's iterate bibleData
  for (let bi = 0; bi < bibleData.length; bi++) {
    const b = bibleData[bi];
    // Compare tamil name roughly.
    // Sometimes it's exactly the same, sometimes it has variations.
    if (b.BookName.trim() === bookName.trim() || b.BookName.includes(bookName.trim()) || bookName.trim().includes(b.BookName.trim())) {
        targetBook = b;
        break;
    }
  }
  
  if (!targetBook) {
      console.warn(`Book not found for: ${bookName}`);
      return false;
  }
  
  // Find the exact chapter (1-indexed based on how data is structured. Usually b.Chapter is array)
  // Check if chapters are arrays of arrays or what they look like
  const chapterData = targetBook.Chapter[chapter]; 
  // wait, targetBook.Chapter could be undefined if it is 0 indexed. Let's assume 1-based logic normally used in this app.
  // Looking at app.js, the logic expects `book.Chapter[chapter][verse]`.
  
  let verseText = "";
  try {
      verseText = targetBook.Chapter[chapter][verse];
  } catch(e) {
      console.warn(`Verse not found: ${bookName} ${chapter}:${verse}`);
  }
  
  if (!verseText) {
      console.warn(`Verse text empty: ${bookName} ${chapter}:${verse}`);
      return false;
  }
  
  // Found the verse. Now, we want to create a slide directly.
  // Let's use the format similar to app.js addAsSlide()
  // Since we are separated, let's create the slide object and append it.
  const theId = 'bs-' + Date.now() + Math.random().toString(36).substr(2, 5);
  
  // Need to append to `slides` array which is global in app.js
  if (typeof slides === 'undefined') {
      console.error("slides array not found");
      return false;
  }
  
  const newItem = {
      id: theId,
      type: 'bible',
      title: `${targetBook.BookName} ${chapter}:${verse}`,
      subtitle: '',
      content: verseText,
      theme: currentTheme || 'theme-1' // app.js has currentTheme, fallback 'theme-1'
  };
  slides.push(newItem);
  
  // We call some methods from app.js to reflect the change
  if (typeof renderSlides === 'function') {
      renderSlides();
      scheduleSave();
  }
  
  return true;
}

initAIVerseAssistant();


// ══════════════════════════════════════════════════
//  OFFLINE VERSE LOOKUP & SLIDE HELPERS
// ══════════════════════════════════════════════════

/**
 * Look up a verse in the local bibleData
 * Returns {text: string, reference: string} or null if not found
 */
function lookupVerseInBible(bookName, chapter, verse) {
  if (typeof bibleData === 'undefined') {
    console.error('bibleData not available');
    return null;
  }

  // bibleData is an object with book names as keys
  const searchName = bookName.trim();
  
  // Try exact match first
  let targetBook = bibleData[searchName];
  
  // If not found, try partial match
  if (!targetBook) {
    const bookKeys = Object.keys(bibleData);
    for (let i = 0; i < bookKeys.length; i++) {
      const key = bookKeys[i];
      if (key.includes(searchName) || searchName.includes(key)) {
        targetBook = bibleData[key];
        bookName = key; // Use the full book name
        break;
      }
    }
  }

  if (!targetBook) {
    console.warn(`Book not found: ${bookName}`);
    return null;
  }

  // Get verse text from the content structure (support string or numeric keys)
  const chKey = parseInt(chapter, 10);
  const vKey = parseInt(verse, 10);
  let verseText = '';
  try {
    if (targetBook.content && targetBook.content[chKey] && targetBook.content[chKey][vKey]) {
      verseText = targetBook.content[chKey][vKey];
    } else if (targetBook.content && targetBook.content[chapter] && targetBook.content[chapter][verse]) {
      verseText = targetBook.content[chapter][verse];
    }
  } catch (e) {
    console.warn(`Verse not found: ${bookName} ${chapter}:${verse}`, e);
  }

  if (!verseText || !verseText.trim()) {
    console.warn(`Verse text empty: ${bookName} ${chapter}:${verse}`);
    return null;
  }

  const reference = `${bookName} ${chapter}:${verse}`;
  return {
    text: verseText.trim(),
    reference: reference
  };
}

/**
 * Add a verse slide with flip card (front: title, back: verse text)
 * Same logic as Bible panel - click to flip between reference and verse
 * Automatically bookmarked for easy access
 */
function addSlideFromVerse(verseText, verseRef) {
  if (typeof slides === 'undefined' || typeof createAnimeVasanamHtml === 'undefined') {
    console.error('Required functions not available');
    return false;
  }

  const html = createAnimeVasanamHtml(verseText, verseRef, false);
  const slide = {
    id: Date.now() + Math.random(),
    type: 'html',
    name: verseRef || 'வசனம்',
    html: html,
    bookmarked: true, // ✅ Auto-bookmark all AI-added verses
    _rev: 0
  };

  // Add to end of slides & make it active so it's immediately visible
  slides.push(slide);
  if (typeof currentIdx !== 'undefined') {
    currentIdx = slides.length - 1;
  }

  // Update UI if functions are available
  if (typeof renderAll === 'function') renderAll();
  if (typeof renderPreview === 'function') renderPreview();
  if (typeof renderEditor === 'function') renderEditor();
  if (typeof dsRenderBookmarks === 'function') dsRenderBookmarks();
  if (typeof scheduleSave === 'function') scheduleSave();
  if (typeof showToast === 'function') showToast(`✓ Added slide: ${verseRef}`, 'success');

  return true;
}

// ══════════════════════════════════════════════════
//  EXTRACT SONGS FROM 1-3 SCREENSHOTS (CASES 1-4)
// ══════════════════════════════════════════════════

const SONG_EXTRACT_PROMPT = `
You are reading 1 to 3 screenshots of a Tamil Christian songbook / song page.
A page may show lines from neighboring songs at the top or bottom—ignore unrelated lines from other songs and extract ONLY the single main target song (using the title and continuation across the screenshots).

Return strictly a JSON object with these fields:
{
  "title": "Main Tamil song title (first line or heading of the target song)",
  "titleEn": "English / Tanglish transliteration of the title if visible or easy to transliterate",
  "subChorus": "Optional 1-3 line Sub-Chorus / Anupallavi (often indented or bolded and repeated after numbered stanzas), or empty string if none",
  "stanzas": [
    "Main Chorus (Pallavi) Tamil lines separated by \\n",
    "Verse 1 Tamil lines separated by \\n (WITHOUT the repeated sub-chorus lines)",
    "Verse 2 Tamil lines separated by \\n (WITHOUT the repeated sub-chorus lines)"
  ]
}

Rules:
1. Keep the exact Tamil lyrics as written in the screenshots (do not invent or alter words).
2. Ignore trailing single-word chorus repeat cues in parentheses at the right edge or end of a stanza (e.g., "(ஆராதனை)", "(பல்லவி)", "(யெகோவா)")—do NOT include those repeat cues in the stanza text.
3. IMPORTANT: If an indented or bolded 1–3 line refrain/sub-chorus repeats at the bottom of numbered stanzas (for example, "அப்பா உமக்கு ஸ்தோத்திரம்\\nஅன்பே உமக்கு ஸ்தோத்திரம் - 2" after stanzas 1, 2, 3), extract it ONCE into "subChorus" and DO NOT include those repeated lines inside each stanza in "stanzas".
4. If the opening chorus before Verse 1 is 4 lines where lines 3–4 are only indented for poetic layout (and do NOT repeat separately after verses), keep all 4 lines together as ONE single Main Chorus stanza.
5. Keep each numbered stanza clean (typically 4 lines).
6. Do not include any markdown, explanation, or text outside the JSON object.
`;

function _autoSeparateSubChorus(stanzas, explicitSubChorus) {
  let cleanStanzas = (stanzas || []).map((s) => String(s || "").trim()).filter(Boolean);
  let sub = String(explicitSubChorus || "").trim();

  // If Gemini didn't separate subChorus, detect repeated 1-3 trailing lines across >= 2 stanzas
  if (!sub && cleanStanzas.length >= 3) {
    const candidates = cleanStanzas.slice(1); // skip Pallavi at index 0
    for (let tailLen = 3; tailLen >= 1; tailLen--) {
      const counts = {};
      const rawMap = {};
      candidates.forEach((st) => {
        const lines = st.split("\n").map((l) => l.trim()).filter(Boolean);
        if (lines.length <= tailLen + 1) return; // keep at least 2 lines in the stanza
        const tail = lines.slice(-tailLen).join("\n");
        const key = _normalizeSongText(tail);
        if (!key || key.length < 8) return;
        counts[key] = (counts[key] || 0) + 1;
        if (!rawMap[key]) rawMap[key] = tail;
      });
      const bestKey = Object.keys(counts).find((k) => counts[k] >= 2);
      if (bestKey) {
        sub = rawMap[bestKey];
        break;
      }
    }
  }

  // Strip subChorus lines from the end of any stanza that still contains them
  if (sub) {
    const subNorm = _normalizeSongText(sub);
    const subLineCount = sub.split("\n").filter((l) => l.trim()).length;
    cleanStanzas = cleanStanzas.map((st, idx) => {
      if (idx === 0) return st;
      const lines = st.split("\n").map((l) => l.trim()).filter(Boolean);
      if (lines.length > subLineCount) {
        const tailNorm = _normalizeSongText(lines.slice(-subLineCount).join("\n"));
        if (tailNorm === subNorm) {
          return lines.slice(0, lines.length - subLineCount).join("\n").trim();
        }
      }
      return st;
    }).filter(Boolean);

    // Insert subChorus right after Main Chorus (index 1) if not already there
    const alreadyPresent = cleanStanzas.some((st) => _normalizeSongText(st) === subNorm);
    if (!alreadyPresent && cleanStanzas.length >= 1) {
      cleanStanzas.splice(1, 0, sub);
    }
  }

  return { stanzas: cleanStanzas, subChorus: sub };
}

function _normalizeSongText(str) {
  return String(str || "")
    .replace(/\([^)\n]{1,25}\)\s*$/gm, "") // ignore trailing repeat cues like (ஆராதனை)
    .replace(/[0-9௦-௯]+/g, "") // ignore numbers
    .replace(/[\s.,;:!?'"`~@#$%^&*()\-_=+\[\]{}|\\/<>—–•·]+/g, "") // ignore spaces & punctuation
    .toLowerCase();
}

function _splitSongStanzas(content) {
  return String(content || "")
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function _computeWordOverlapRatio(screenshotStanzas, targetContentText) {
  const shotWords = _tokenizeForDiffWithLines((screenshotStanzas || []).join("\n"))
    .filter((t) => !t.isNewline)
    .map((t) => t.norm);
  if (!shotWords.length) return 0;
  const targetWordSet = new Set(
    _tokenizeForDiffWithLines(targetContentText || "")
      .filter((t) => !t.isNewline)
      .map((t) => t.norm)
  );
  let hits = 0;
  shotWords.forEach((w) => { if (targetWordSet.has(w)) hits++; });
  return hits / shotWords.length;
}

function _findSongMatchInDb(title, titleEn, stanzas) {
  if (typeof songContent === "undefined") return null;
  const normTitle = _normalizeSongText(title);
  const normTitleEn = _normalizeSongText(titleEn);
  const normFirstLine = _normalizeSongText((stanzas && stanzas[0] ? stanzas[0].split("\n")[0] : ""));

  const keys = Object.keys(songContent);
  const titleCandidates = [];

  // Pass 1 & 2: collect all exact/substring title matches, and score them by content overlap
  for (let i = 0; i < keys.length; i++) {
    const id = Number(keys[i]);
    const s = songContent[id];
    if (!s) continue;
    const t = _normalizeSongText(s.title);
    const te = _normalizeSongText(s.titleEn);
    const isExact = (normTitle && t === normTitle) || (normTitleEn && te === normTitleEn) || (normFirstLine && t === normFirstLine);
    const isSub = !isExact && normTitle && normTitle.length >= 5 && t && (t.includes(normTitle) || normTitle.includes(t));
    if (isExact || isSub) {
      const overlap = _computeWordOverlapRatio(stanzas, s.content || "");
      titleCandidates.push({ id, song: s, matchedBy: "title", isExact, overlap });
    }
  }

  if (titleCandidates.length > 0) {
    titleCandidates.sort((a, b) => (b.overlap - a.overlap) || ((b.isExact ? 1 : 0) - (a.isExact ? 1 : 0)));
    const best = titleCandidates[0];
    // If content overlap is >= 30%, it's genuinely the same song (or a version of it)
    if (best.overlap >= 0.30) {
      return { id: best.id, song: best.song, matchedBy: "title" };
    }
    // Otherwise keep reference to note that title existed for a completely different song
    var unrelatedTitleMatch = best;
  }

  // Pass 3: partial/fuzzy title match first (e.g. நாயகன் vs நாயகர்), then verify by content
  const titleWords = String(title || "")
    .replace(/[0-9௦-௯.,;:!?'"()\-_/]+/g, " ")
    .split(/\s+/)
    .map((w) => _normalizeSongText(w))
    .filter((w) => w.length >= 3);

  const normStanza0 = _normalizeSongText(stanzas && stanzas[0] ? stanzas[0] : "");
  const shotLines = (stanzas || [])
    .join("\n")
    .split("\n")
    .map((l) => _normalizeSongText(l))
    .filter((l) => l.length >= 6);

  let bestContentMatch = null;
  let bestScore = 0;

  if (titleWords.length > 0) {
    for (let i = 0; i < keys.length; i++) {
      const id = Number(keys[i]);
      const s = songContent[id];
      if (!s || !s.title || !s.content) continue;

      const dbTitleNorm = _normalizeSongText(s.title);
      let wordHits = 0;
      for (let wi = 0; wi < titleWords.length; wi++) {
        if (dbTitleNorm.includes(titleWords[wi])) wordHits++;
      }
      // Require at least 1 matching word (or >= 50% of title words) before checking content
      const minNeeded = titleWords.length >= 2 ? Math.ceil(titleWords.length * 0.5) : 1;
      if (wordHits < minNeeded) continue;

      const normContent = _normalizeSongText(s.content);
      if (!normContent) continue;

      if (normStanza0 && normStanza0.length >= 12 && normContent.includes(normStanza0)) {
        return { id, song: s, matchedBy: "content" };
      }

      if (shotLines.length >= 2) {
        let hits = 0;
        for (let li = 0; li < shotLines.length; li++) {
          if (normContent.includes(shotLines[li])) hits++;
        }
        const ratio = hits / shotLines.length;
        if (hits >= 2 && ratio >= 0.5 && ratio > bestScore) {
          bestScore = ratio;
          bestContentMatch = { id, song: s, matchedBy: "content" };
        }
      }
    }
  }

  if (bestContentMatch) return bestContentMatch;
  if (typeof unrelatedTitleMatch !== "undefined" && unrelatedTitleMatch) {
    return { id: null, song: null, matchedBy: "none", unrelatedMatch: unrelatedTitleMatch };
  }
  return null;
}

/**
 * Compares screenshot stanzas against target stanzas (history queue or DB song).
 * Extra stanzas in target (history/DB) are allowed.
 * Any stanza in screenshot missing or differing by >= 1 word (ignoring spaces & numbers) is a mismatch/red flag.
 */
function _compareScreenshotToTarget(screenshotStanzas, targetStanzas) {
  const normTargetList = (targetStanzas || []).map((t) => _normalizeSongText(t)).filter(Boolean);
  const unmatched = [];

  (screenshotStanzas || []).forEach((st, idx) => {
    const normShot = _normalizeSongText(st);
    if (!normShot) return;
    const matched = normTargetList.some((nt) => nt === normShot);
    if (!matched) {
      unmatched.push({ index: idx + 1, text: st });
    }
  });

  return {
    allMatched: unmatched.length === 0 && (screenshotStanzas || []).length > 0,
    unmatched
  };
}

function _copyTextToClipboard(text, btnEl) {
  const val = String(text || "");
  if (!val) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(val).then(() => {
      if (btnEl) {
        const prev = btnEl.textContent;
        btnEl.textContent = "Copied ✓";
        setTimeout(() => { btnEl.textContent = prev; }, 1500);
      }
      if (typeof showToast === "function") showToast("Copied to clipboard!", "success");
    }).catch(() => {});
  }
}

function _tokenizeForDiff(str) {
  return String(str || "")
    .replace(/\([^)\n]{1,25}\)\s*$/gm, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function _findClosestStanza(targetStanzas, shotStanza) {
  const shotWords = new Set(_tokenizeForDiff(shotStanza).map((w) => _normalizeSongText(w)).filter(Boolean));
  let best = "";
  let bestScore = 0;
  (targetStanzas || []).forEach((cand) => {
    const candWords = _tokenizeForDiff(cand).map((w) => _normalizeSongText(w)).filter(Boolean);
    if (!candWords.length) return;
    let hits = 0;
    candWords.forEach((w) => { if (shotWords.has(w)) hits++; });
    const score = hits / Math.max(candWords.length, shotWords.size || 1);
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  });
  return bestScore >= 0.35 ? best : "";
}

function _tokenizeForDiffWithLines(str) {
  const lines = String(str || "")
    .replace(/\([^)\n]{1,25}\)\s*$/gm, "")
    .replace(/\r\n/g, "\n")
    .split("\n");
  const tokens = [];
  lines.forEach((line, lineIdx) => {
    const words = line.trim().split(/\s+/).filter(Boolean);
    words.forEach((w) => {
      const norm = _normalizeSongText(w);
      if (norm) {
        tokens.push({ raw: w, norm, isNewline: false });
      }
    });
    if (lineIdx < lines.length - 1) {
      tokens.push({ raw: "\n", norm: "", isNewline: true });
    }
  });
  return tokens;
}

function _buildWordDiffNode(existingText, fetchedText, stanzaLabel) {
  const box = document.createElement("div");
  box.style.background = "#09090b";
  box.style.border = "1px solid #27272a";
  box.style.borderRadius = "6px";
  box.style.padding = "8px 10px";
  box.style.fontSize = "12px";
  box.style.lineHeight = "1.6";

  const title = document.createElement("div");
  title.style.fontWeight = "600";
  title.style.color = "#fbbf24";
  title.style.marginBottom = "6px";
  title.textContent = stanzaLabel;
  box.appendChild(title);

  if (!existingText) {
    const tag = document.createElement("div");
    tag.style.color = "#86efac";
    tag.style.whiteSpace = "pre-wrap";
    tag.textContent = `+ (Not in Existing)\n${fetchedText}`;
    box.appendChild(tag);
    return box;
  }

  const aAll = _tokenizeForDiffWithLines(existingText);
  const bAll = _tokenizeForDiffWithLines(fetchedText);
  const aWords = aAll.filter((t) => !t.isNewline);
  const bWords = bAll.filter((t) => !t.isNewline);

  // LCS on normalized word tokens (ignoring spaces, numbers, punctuation)
  const m = aWords.length, n = bWords.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (aWords[i].norm === bWords[j].norm) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const aMatched = new Array(m).fill(false);
  const bMatched = new Array(n).fill(false);
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (aWords[i].norm === bWords[j].norm) {
      aMatched[i] = true;
      bMatched[j] = true;
      i++; j++;
    } else if (dp[i][j + 1] >= dp[i + 1][j]) {
      j++;
    } else {
      i++;
    }
  }

  function _renderPane(paneTitle, paneTitleColor, allTokens, matchedFlags, hlBg, hlColor) {
    const pane = document.createElement("div");
    pane.style.background = "#111114";
    pane.style.border = "1px solid #27272a";
    pane.style.borderRadius = "6px";
    pane.style.padding = "8px 10px";

    const hdr = document.createElement("div");
    hdr.style.fontSize = "11px";
    hdr.style.fontWeight = "600";
    hdr.style.color = paneTitleColor;
    hdr.style.marginBottom = "4px";
    hdr.textContent = paneTitle;
    pane.appendChild(hdr);

    const body = document.createElement("div");
    body.style.whiteSpace = "pre-wrap";
    let wIdx = 0;
    allTokens.forEach((tok) => {
      if (tok.isNewline) {
        body.appendChild(document.createTextNode("\n"));
        return;
      }
      const isMatch = matchedFlags[wIdx++];
      if (isMatch) {
        body.appendChild(document.createTextNode(tok.raw + " "));
      } else {
        const span = document.createElement("span");
        span.textContent = tok.raw;
        span.style.background = hlBg;
        span.style.color = hlColor;
        span.style.padding = "0 3px";
        span.style.borderRadius = "3px";
        span.style.marginRight = "4px";
        span.style.fontWeight = "600";
        body.appendChild(span);
      }
    });
    pane.appendChild(body);
    return pane;
  }

  const grid = document.createElement("div");
  grid.style.display = "grid";
  grid.style.gridTemplateColumns = "repeat(auto-fit, minmax(220px, 1fr))";
  grid.style.gap = "8px";
  grid.appendChild(_renderPane("Existing (DB / History)", "#fca5a5", aAll, aMatched, "rgba(239,68,68,0.25)", "#fca5a5"));
  grid.appendChild(_renderPane("Screenshot (Fetched)", "#86efac", bAll, bMatched, "rgba(34,197,94,0.25)", "#86efac"));

  box.appendChild(grid);
  return box;
}

function _appendSongActionBubble(titleText, bodyText, buttons, isWarning = false, copyText = "", extraNodes = []) {
  if (aiChatStateByMode[aiAssistantMode]) {
    aiChatStateByMode[aiAssistantMode].nodes = [];
    aiChatStateByMode[aiAssistantMode].chatHistory = [];
  }
  if (aiAssistantMode === "songs") {
    _lastSongContext = null;
  }

  const history = document.getElementById("ai-chat-history");
  if (!history) return;

  const wrapper = document.createElement("div");
  wrapper.className = "ai-chat-row assistant";

  const bubble = document.createElement("div");
  bubble.className = "ai-chat-bubble assistant";
  bubble.style.width = "100%";
  if (isWarning) {
    bubble.style.border = "1px solid rgba(239,68,68,0.5)";
  }

  const headerRow = document.createElement("div");
  headerRow.style.display = "flex";
  headerRow.style.justifyContent = "space-between";
  headerRow.style.alignItems = "center";
  headerRow.style.gap = "8px";
  headerRow.style.marginBottom = "6px";

  const heading = document.createElement("div");
  heading.style.fontWeight = "600";
  heading.style.color = isWarning ? "#fca5a5" : "#6ee7b7";
  heading.textContent = titleText;
  headerRow.appendChild(heading);

  if (copyText) {
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.textContent = "📋 Copy";
    copyBtn.style.background = "#27272a";
    copyBtn.style.color = "#e4e4e7";
    copyBtn.style.border = "1px solid #3f3f46";
    copyBtn.style.padding = "3px 8px";
    copyBtn.style.borderRadius = "5px";
    copyBtn.style.fontSize = "11px";
    copyBtn.style.cursor = "pointer";
    copyBtn.style.flexShrink = "0";
    copyBtn.onclick = () => _copyTextToClipboard(copyText, copyBtn);
    headerRow.appendChild(copyBtn);
  }
  bubble.appendChild(headerRow);

  const body = document.createElement("div");
  body.style.fontSize = "13px";
  body.style.whiteSpace = "pre-wrap";
  body.style.marginBottom = (extraNodes && extraNodes.length) || (buttons && buttons.length) ? "10px" : "0";
  body.textContent = bodyText;
  bubble.appendChild(body);

  if (extraNodes && extraNodes.length) {
    const extraWrap = document.createElement("div");
    extraWrap.style.display = "flex";
    extraWrap.style.flexDirection = "column";
    extraWrap.style.gap = "8px";
    extraWrap.style.marginBottom = buttons && buttons.length ? "10px" : "0";
    extraNodes.forEach((n) => extraWrap.appendChild(n));
    bubble.appendChild(extraWrap);
  }

  if (buttons && buttons.length) {
    const btnRow = document.createElement("div");
    btnRow.style.display = "flex";
    btnRow.style.flexDirection = "column";
    btnRow.style.gap = "6px";
    buttons.forEach((b) => {
      const btn = document.createElement("button");
      btn.textContent = b.label;
      btn.style.width = "100%";
      btn.style.background = b.bg || "#22c55e";
      btn.style.color = b.color || "#18181b";
      btn.style.border = "none";
      btn.style.padding = "9px 12px";
      btn.style.borderRadius = "6px";
      btn.style.cursor = "pointer";
      btn.style.fontFamily = "'DM Mono', monospace";
      btn.style.fontWeight = "600";
      btn.onclick = () => b.onClick(btn);
      btnRow.appendChild(btn);
    });
    bubble.appendChild(btnRow);
  }

  wrapper.appendChild(bubble);
  history.appendChild(wrapper);
  history.scrollTop = history.scrollHeight;
}

function _commitSongToMainWithId(songId, queueItems) {
  if (typeof spCommitQueueToMain !== "function") {
    appendChatMessage("assistant", "Song slide builder is not available.");
    return false;
  }
  _spSongId = songId;
  spCommitQueueToMain(queueItems, false);
  if (typeof _spRefreshSongListAndSelect === "function") {
    _spRefreshSongListAndSelect(songId);
  }
  return true;
}

function _safeParseAiJson(rawText) {
  const cleaned = String(rawText || "").replace(/```json/gi, "").replace(/```/g, "").trim();
  if (!cleaned) throw new Error("Empty JSON response from AI");
  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error("Invalid or truncated JSON from AI");
  }
}

function _appendRetryBubble(errorText, retryFn) {
  const history = document.getElementById("ai-chat-history");
  if (!history) return;

  const wrapper = document.createElement("div");
  wrapper.className = "ai-chat-row assistant";

  const bubble = document.createElement("div");
  bubble.className = "ai-chat-bubble assistant";
  bubble.style.border = "1px solid rgba(239,68,68,0.45)";

  const msg = document.createElement("div");
  msg.style.whiteSpace = "pre-wrap";
  msg.style.marginBottom = retryFn ? "8px" : "0";
  msg.textContent = errorText;
  bubble.appendChild(msg);

  if (retryFn) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "🔄 Retry";
    btn.style.background = "#3b82f6";
    btn.style.color = "#fff";
    btn.style.border = "none";
    btn.style.padding = "6px 12px";
    btn.style.borderRadius = "6px";
    btn.style.fontSize = "12px";
    btn.style.fontWeight = "600";
    btn.style.cursor = "pointer";
    btn.onclick = () => {
      btn.disabled = true;
      btn.textContent = "Retrying...";
      retryFn();
    };
    bubble.appendChild(btn);
  }

  wrapper.appendChild(bubble);
  history.appendChild(wrapper);
  history.scrollTop = history.scrollHeight;
}

async function extractSongFromImages(images, extraNote) {
  const geminiKey = getGeminiApiKey();
  if (!geminiKey) {
    appendChatMessage("assistant", "Gemini API Key is not configured yet.");
    return;
  }

  if (typeof authConsumeAiPromptQuota === "function") {
    const quota = await authConsumeAiPromptQuota();
    refreshAIQuotaBadge();
    if (!quota.allowed) {
      appendChatMessage("assistant", `Daily limit reached (${quota.limit}/${quota.limit} prompts used today).`);
      return;
    }
  }

  const loadingRow = _showAILoadingBubble(`Analyzing ${images.length} song screenshot(s) with Gemini AI...`);

  const model = (typeof AI_CONFIG !== "undefined" && AI_CONFIG.model) || "gemini-3.8-flash";
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;

  const promptText = extraNote
    ? `${SONG_EXTRACT_PROMPT}\n\nAdditional user note: ${extraNote}`
    : SONG_EXTRACT_PROMPT;

  const parts = [{ text: promptText }];
  images.forEach((imgObj) => {
    parts.push({
      inlineData: {
        mimeType: imgObj.mimeType || "image/png",
        data: imgObj.base64
      }
    });
  });

  try {
    let parsed = null;
    let lastErr = null;
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await fetch(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: "application/json"
            }
          })
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.error && errData.error.message ? errData.error.message : "Song extraction failed");
        }

        const data = await response.json();
        const textResponse = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts
          ? data.candidates[0].content.parts.map((p) => p.text || "").join("")
          : "";
        parsed = _safeParseAiJson(textResponse);
        if (parsed && parsed.title && Array.isArray(parsed.stanzas) && parsed.stanzas.length > 0) {
          break;
        }
        throw new Error("Incomplete song data returned");
      } catch (err) {
        lastErr = err;
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    }

    if (!parsed) {
      throw lastErr || new Error("Failed to extract song after retries");
    }
    _removeAILoadingBubble(loadingRow);
    const title = String(parsed.title || "").trim();
    const titleEn = String(parsed.titleEn || "").trim();
    const rawExtractedStanzas = Array.isArray(parsed.stanzas) ? parsed.stanzas.map((s) => String(s || "").trim()).filter(Boolean) : [];
    const sep = _autoSeparateSubChorus(rawExtractedStanzas, parsed.subChorus);
    const stanzas = sep.stanzas;
    const subChorus = sep.subChorus;

    if (!title || stanzas.length === 0) {
      appendChatMessage("assistant", "Could not detect a clear song title and lyrics from the screenshot(s).");
      return;
    }

    const extractedSong = { title, titleEn, stanzas, subChorus };
    const extractedCopyText = `${title}\n\n${stanzas.join("\n\n")}`;
    aiChatHistory.push({
      role: "user",
      text: extraNote ? `[Uploaded ${images.length} song screenshot(s)] ${extraNote}` : `[Uploaded ${images.length} song screenshot(s)]`
    });
    aiChatHistory.push({
      role: "model",
      text: JSON.stringify(extractedSong)
    });
    const match = _findSongMatchInDb(title, titleEn, stanzas);
    _lastSongContext = {
      songId: (match && match.id !== null) ? match.id : null,
      matchedBy: match ? match.matchedBy : "none",
      title,
      titleEn,
      rawStanzas: stanzas
    };

    // CASE 4: Song NOT in DB (or title matched a completely different song with <30% lyrics overlap)
    if (!match || !match.song || match.id === null) {
      const unrelatedNote = (match && match.unrelatedMatch)
        ? `\n\n(Note: DB has #${match.unrelatedMatch.id} "${match.unrelatedMatch.song.title}", but its lyrics are completely different—so this will be added as a separate New Song.)`
        : "";
      _appendSongActionBubble(
        "Case 4: New Song (Not in Song DB)",
        `Detected song: "${title}" (${stanzas.length} stanza(s)).\nThis song is not in the Song DB. Can I add it as a new song, order the main chorus / sub chorus / stanzas with AI, populate history, and look up its YouTube video?${unrelatedNote}`,
        [
          {
            label: "Add as New Song (AI)",
            bg: "#3b82f6",
            color: "#ffffff",
            onClick: (btn) => {
              btn.disabled = true;
              btn.textContent = "Preparing...";
              prepareAiOrderedSong(extractedSong, null, "none", btn);
            }
          }
        ],
        false,
        extractedCopyText
      );
      return;
    }

    const { id: songId, song, matchedBy } = match;
    const titleNote = matchedBy === "content"
      ? `ℹ Matched by lyrics content (DB title "${song.title}" differs from screenshot "${title}" — will add as a new song if modified).\n\n`
      : "";
    const historyList = typeof spGetSongHistory === "function" ? spGetSongHistory(songId) : [];

    // CASE 1: Song in DB + Latest History available
    if (historyList.length > 0 && Array.isArray(historyList[0].queue) && historyList[0].queue.length > 0) {
      const latestHistory = historyList[0];
      const historyTexts = latestHistory.queue.map((q) => q.text || "");
      const cmp = _compareScreenshotToTarget(stanzas, historyTexts);

      if (cmp.allMatched) {
        _appendSongActionBubble(
          `Case 1: History Matched (#${songId}: ${song.title})`,
          `${titleNote}Latest history is available (${latestHistory.queue.length} slides) and its content matches the screenshot song content.\nCan I add it to the main slide?`,
          [
            {
              label: "Add History to Main Slide",
              bg: "#22c55e",
              color: "#18181b",
              onClick: (btn) => {
                _commitSongToMainWithId(songId, latestHistory.queue);
                btn.disabled = true;
                btn.textContent = "Added to Main Slides ✓";
              }
            }
          ],
          false,
          extractedCopyText
        );
      } else {
        const actionLabel = matchedBy === "title"
          ? "Add My Version & Fetch Sing Order (AI)"
          : "Add New Song & Fetch Sing Order (AI)";
        const diffNodes = cmp.unmatched.map((u) => {
          const closest = _findClosestStanza(historyTexts, u.text);
          return _buildWordDiffNode(closest, u.text, `Diff — Stanza ${u.index} (Red = Existing, Green = Screenshot)`);
        });
        const buttons = [
          {
            label: "Use Existing History & Add to Main Slide",
            bg: "#22c55e",
            color: "#18181b",
            onClick: (btn) => {
              _commitSongToMainWithId(songId, latestHistory.queue);
              btn.disabled = true;
              btn.textContent = "Added Existing History ✓";
            }
          },
          {
            label: actionLabel,
            bg: "#f59e0b",
            color: "#18181b",
            onClick: (btn) => {
              btn.disabled = true;
              btn.textContent = "Preparing...";
              prepareAiOrderedSong(extractedSong, songId, matchedBy, btn);
            }
          }
        ];
        if (matchedBy === "title") {
          buttons.push({
            label: "Add as New Song (AI)",
            bg: "#3b82f6",
            color: "#ffffff",
            onClick: (btn) => {
              btn.disabled = true;
              btn.textContent = "Preparing...";
              prepareAiOrderedSong(extractedSong, null, "none", btn);
            }
          });
        }
        _appendSongActionBubble(
          `🚩 Red Flag: Screenshot has extra/different stanzas (#${songId}: ${song.title})`,
          `${titleNote}Song is in DB and latest history exists, but ${cmp.unmatched.length} stanza(s) differed. Review the diff below (you can also type a follow-up in chat):`,
          buttons,
          true,
          extractedCopyText,
          diffNodes
        );
      }
      return;
    }

    // CASE 2 & CASE 3: Song in DB, NO History
    const dbStanzas = _splitSongStanzas(song.content);
    const dbCmp = _compareScreenshotToTarget(stanzas, dbStanzas);

    // Also check Global Original (_masterSongBackup) if user has a custom My Version
    const masterBackup = (typeof _masterSongBackup !== "undefined" && _masterSongBackup[String(songId)])
      ? _masterSongBackup[String(songId)]
      : null;
    const masterStanzas = masterBackup ? _splitSongStanzas(masterBackup.content) : [];
    const masterCmp = masterBackup ? _compareScreenshotToTarget(stanzas, masterStanzas) : { allMatched: false };

    if (dbCmp.allMatched || masterCmp.allMatched) {
      // CASE 2: DB content (My Version or Global Original) matches screenshot
      const matchedSourceLabel = dbCmp.allMatched
        ? (masterBackup ? "your saved My Version" : "the DB content")
        : "the Global Original version (differs from your My Version)";
      const queueToSave = stanzas.map((text, idx) => ({
        text,
        name: idx === 0 ? "Pallavi" : `Stanza ${idx}`
      }));
      _appendSongActionBubble(
        `Case 2: DB Content Matched (#${songId}: ${song.title})`,
        `${titleNote}Song is available in DB, history is not available yet, and ${matchedSourceLabel} matches your screenshot.\nClick below to save history and add to the main slide.`,
        [
          {
            label: "Save History & Add to Main Slide",
            bg: "#22c55e",
            color: "#18181b",
            onClick: (btn) => {
              _commitSongToMainWithId(songId, queueToSave);
              btn.disabled = true;
              btn.textContent = "Saved History & Added ✓";
            }
          }
        ],
        false,
        extractedCopyText
      );
    } else {
      // CASE 3: DB content does NOT match screenshot (even by 1 word)
      const actionLabel = matchedBy === "title"
        ? "Add My Version & Fetch Sing Order (AI)"
        : "Add New Song & Fetch Sing Order (AI)";
      const diffNodes = dbCmp.unmatched.map((u) => {
        const closest = _findClosestStanza(dbStanzas, u.text);
        return _buildWordDiffNode(closest, u.text, `Diff — Stanza ${u.index} (Red = Existing DB, Green = Screenshot)`);
      });
      const dbQueue = dbStanzas.map((text, idx) => ({
        text,
        name: idx === 0 ? "Pallavi" : `Stanza ${idx}`
      }));
      const case3Buttons = [
        {
          label: "Ignore Diff: Save DB History & Add to Main Slide",
          bg: "#22c55e",
          color: "#18181b",
          onClick: (btn) => {
            _commitSongToMainWithId(songId, dbQueue);
            btn.disabled = true;
            btn.textContent = "Saved DB History & Added ✓";
          }
        },
        {
          label: actionLabel,
          bg: "#3b82f6",
          color: "#ffffff",
          onClick: (btn) => {
            btn.disabled = true;
            btn.textContent = "Preparing...";
            prepareAiOrderedSong(extractedSong, songId, matchedBy, btn);
          }
        }
      ];
      if (matchedBy === "title") {
        case3Buttons.push({
          label: "Add as New Song (AI)",
          bg: "#6366f1",
          color: "#ffffff",
          onClick: (btn) => {
            btn.disabled = true;
            btn.textContent = "Preparing...";
            prepareAiOrderedSong(extractedSong, null, "none", btn);
          }
        });
      }
      _appendSongActionBubble(
        `Case 3: Content Mismatch (#${songId}: ${song.title})`,
        `${titleNote}Song is available in DB with no history, and ${dbCmp.unmatched.length} stanza(s) differ. Review the diff below:`,
        case3Buttons,
        true,
        extractedCopyText,
        diffNodes
      );
    }
  } catch (error) {
    _removeAILoadingBubble(loadingRow);
    _appendRetryBubble(`Error: ${error.message}`, () => extractSongFromImages(images, extraNote));
    console.error("Extract Song Error:", error);
  }
}

async function prepareAiOrderedSong(extractedSong, relatedSongId, matchedBy, triggerBtn) {
  const geminiKey = getGeminiApiKey();
  if (!geminiKey) {
    appendChatMessage("assistant", "Gemini API Key is not configured.");
    return;
  }

  const loadingRow = _showAILoadingBubble(`Structuring sing order & searching YouTube for "${extractedSong.title}"...`);

  const model = (typeof AI_CONFIG !== "undefined" && AI_CONFIG.model) || "gemini-3.8-flash";
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;

  const orderPrompt = `
Given this Tamil Christian song extracted from the user's printed songbook screenshots:
Title: ${extractedSong.title}
English Title: ${extractedSong.titleEn || ""}
${extractedSong.subChorus ? `Detected Sub-Chorus:\n${extractedSong.subChorus}\n` : ""}Screenshot Stanzas:
${extractedSong.stanzas.map((s, i) => `[${i + 1}]\n${s}`).join("\n\n")}

CRITICAL RULES:
1. People in church sing from the printed book screenshot. NEVER alter, replace, or rewrite any Tamil words in the screenshot stanzas. Use the EXACT screenshot text verbatim inside "orderedStanzas".
2. Use web search / knowledge ONLY to determine:
   - Which stanza is Main Chorus (Pallavi), Sub Chorus (Anupallavi, if any), and Stanzas (Charanam 1, 2, ...).
   - The MOST COMMON real-world Tamil church/worship singing order for this specific song (including if a cue in the book or online worship recording repeats Anupallavi before Pallavi between stanzas, e.g., "Pallavi -> Anupallavi -> Charanam 1 -> Anupallavi -> Pallavi -> ..."). Always follow the authentic Tamil worship order.
   - If the web version has fewer stanzas or different wording, IGNORE web wording and keep ALL screenshot stanzas in the singing order.
3. If the web has ADDITIONAL stanzas not present in the screenshot at all, put ONLY those extra stanzas in "extraWebStanzas" (do NOT mix them into "orderedStanzas").
4. If you find an official/popular YouTube video URL for this Tamil song, put it in "youtubeUrl" (otherwise "").

Return strictly JSON:
{
  "title": "${extractedSong.title}",
  "titleEn": "${extractedSong.titleEn || ""}",
  "orderedStanzas": [
    { "label": "Pallavi", "text": "..." },
    { "label": "Charanam 1", "text": "..." }
  ],
  "extraWebStanzas": [
    { "label": "Charanam 4 (Web)", "text": "..." }
  ],
  "youtubeUrl": ""
}
`;

  async function _callOrderApi(useSearchTool, forceJsonMime) {
    const generationConfig = { temperature: 0.2 };
    if (forceJsonMime) {
      generationConfig.responseMimeType = "application/json";
    }
    const body = {
      contents: [{ parts: [{ text: orderPrompt }] }],
      generationConfig
    };
    if (useSearchTool) {
      body.tools = [{ google_search: {} }];
    }
    const res = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err.error && err.error.message) || "AI ordering failed");
    }
    return res.json();
  }

  try {
    // Attempt 1: with Google Search grounding; Attempts 2-3: guaranteed JSON mode without search tool
    const attemptPlans = [
      { useSearch: true, forceJson: false },
      { useSearch: false, forceJson: true },
      { useSearch: false, forceJson: true }
    ];

    let parsed = null;
    let lastErr = null;
    for (let i = 0; i < attemptPlans.length; i++) {
      const plan = attemptPlans[i];
      try {
        const data = await _callOrderApi(plan.useSearch, plan.forceJson);
        const raw = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts
          ? data.candidates[0].content.parts.map((p) => p.text || "").join("")
          : "";
        parsed = _safeParseAiJson(raw);
        if (parsed && Array.isArray(parsed.orderedStanzas) && parsed.orderedStanzas.length > 0) {
          break;
        }
        throw new Error("Incomplete song order JSON");
      } catch (e) {
        lastErr = e;
        if (i < attemptPlans.length - 1) {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    }

    if (!parsed) {
      throw lastErr || new Error("Failed to prepare song order after retries");
    }
    _removeAILoadingBubble(loadingRow);

    const ordered = Array.isArray(parsed.orderedStanzas) && parsed.orderedStanzas.length
      ? parsed.orderedStanzas
      : extractedSong.stanzas.map((t, idx) => ({ label: idx === 0 ? "Pallavi" : `Stanza ${idx}`, text: t }));

    const extraWebStanzas = Array.isArray(parsed.extraWebStanzas)
      ? parsed.extraWebStanzas.filter((x) => x && x.text && String(x.text).trim())
      : [];

    const firstStanzaLines = String((extractedSong.stanzas && extractedSong.stanzas[0]) || "")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 2)
      .join(" ");
    const ytSearchQuery = firstStanzaLines.length > extractedSong.title.length
      ? firstStanzaLines
      : extractedSong.title;

    const ytUrl = (parsed.youtubeUrl && /^https?:\/\//i.test(parsed.youtubeUrl))
      ? parsed.youtubeUrl
      : `https://www.youtube.com/results?search_query=${encodeURIComponent(ytSearchQuery + " Tamil Christian song")}`;

    aiChatHistory.push({
      role: "user",
      text: `Prepare sing order and YouTube link for "${extractedSong.title}".`
    });
    aiChatHistory.push({
      role: "model",
      text: JSON.stringify({
        title: parsed.title || extractedSong.title,
        orderedStanzas: ordered,
        extraWebStanzas,
        youtubeUrl: ytUrl
      })
    });

    _renderSongOrderConfirmation(
      {
        title: parsed.title || extractedSong.title,
        titleEn: parsed.titleEn || extractedSong.titleEn || "",
        rawStanzas: extractedSong.stanzas,
        orderedStanzas: ordered,
        extraWebStanzas,
        youtubeUrl: ytUrl
      },
      relatedSongId,
      matchedBy
    );
  } catch (err) {
    _removeAILoadingBubble(loadingRow);
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = "🔄 Retry";
    }
    _appendRetryBubble(
      `Error preparing song order: ${err.message}`,
      () => prepareAiOrderedSong(extractedSong, relatedSongId, matchedBy, triggerBtn)
    );
    console.error("prepareAiOrderedSong error:", err);
  }
}

function _renderSongOrderConfirmation(songPlan, relatedSongId, matchedBy) {
  if (aiChatStateByMode[aiAssistantMode]) {
    aiChatStateByMode[aiAssistantMode].nodes = [];
    aiChatStateByMode[aiAssistantMode].chatHistory = [];
  }
  if (aiAssistantMode === "songs") {
    _lastSongContext = null;
  }

  const history = document.getElementById("ai-chat-history");
  if (!history) return;

  const wrapper = document.createElement("div");
  wrapper.className = "ai-chat-row assistant";

  const bubble = document.createElement("div");
  bubble.className = "ai-chat-bubble assistant";
  bubble.style.width = "100%";

  const headerRow = document.createElement("div");
  headerRow.style.display = "flex";
  headerRow.style.justifyContent = "space-between";
  headerRow.style.alignItems = "center";
  headerRow.style.gap = "8px";
  headerRow.style.marginBottom = "6px";

  const heading = document.createElement("div");
  heading.style.fontWeight = "600";
  heading.style.color = "#93c5fd";
  const isLoggedIn = typeof _authCurrentUser !== "undefined" && !!_authCurrentUser;
  const saveModeNote = (relatedSongId !== null && relatedSongId !== undefined && matchedBy === "title")
    ? (isLoggedIn ? " (My Version)" : " (Update song_content.js)")
    : " (New Song)";
  heading.textContent = `🎵 Confirm Song: ${songPlan.title}${saveModeNote}`;
  headerRow.appendChild(heading);

  const fullCopyText = `${songPlan.title}\n\n` + songPlan.orderedStanzas
    .concat(songPlan.extraWebStanzas || [])
    .map((s, i) => `${i + 1}. ${s.label || "Stanza"}\n${s.text || ""}`)
    .join("\n\n");
  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.textContent = "📋 Copy All";
  copyBtn.style.background = "#27272a";
  copyBtn.style.color = "#e4e4e7";
  copyBtn.style.border = "1px solid #3f3f46";
  copyBtn.style.padding = "3px 8px";
  copyBtn.style.borderRadius = "5px";
  copyBtn.style.fontSize = "11px";
  copyBtn.style.cursor = "pointer";
  copyBtn.style.flexShrink = "0";
  copyBtn.onclick = () => _copyTextToClipboard(fullCopyText, copyBtn);
  headerRow.appendChild(copyBtn);
  bubble.appendChild(headerRow);

  const ytRow = document.createElement("div");
  ytRow.style.marginBottom = "10px";
  ytRow.style.fontSize = "12px";
  const ytLink = document.createElement("a");
  ytLink.href = songPlan.youtubeUrl;
  ytLink.target = "_blank";
  ytLink.rel = "noopener noreferrer";
  ytLink.textContent = "▶ Open YouTube Video / Search";
  ytLink.style.color = "#f87171";
  ytLink.style.textDecoration = "underline";
  ytRow.appendChild(ytLink);
  bubble.appendChild(ytRow);

  const list = document.createElement("div");
  list.style.display = "flex";
  list.style.flexDirection = "column";
  list.style.gap = "6px";
  list.style.maxHeight = "45vh";
  list.style.overflowY = "auto";
  list.style.marginBottom = "10px";

  const workingItems = songPlan.orderedStanzas.map((s) => ({ ...s, isExtraWeb: false, checked: true }))
    .concat((songPlan.extraWebStanzas || []).map((s) => ({ ...s, isExtraWeb: true, checked: false })));

  // Quick-insert chips (Main Chorus, Sub Chorus, Verses) for instant order flexibility
  const quickBar = document.createElement("div");
  quickBar.style.display = "flex";
  quickBar.style.flexWrap = "wrap";
  quickBar.style.gap = "6px";
  quickBar.style.marginBottom = "8px";

  const seenQuick = new Set();
  workingItems.forEach((st) => {
    const lbl = String(st.label || "Stanza").trim();
    if (seenQuick.has(lbl)) return;
    seenQuick.add(lbl);
    const chip = document.createElement("button");
    chip.type = "button";
    chip.textContent = `+ ${lbl}`;
    chip.style.background = "#27272a";
    chip.style.color = "#93c5fd";
    chip.style.border = "1px solid #3f3f46";
    chip.style.padding = "3px 8px";
    chip.style.borderRadius = "5px";
    chip.style.fontSize = "11px";
    chip.style.cursor = "pointer";
    chip.onclick = () => {
      workingItems.push({ label: st.label, text: st.text, isExtraWeb: st.isExtraWeb, checked: true });
      renderOrderRows();
      list.scrollTop = list.scrollHeight;
    };
    quickBar.appendChild(chip);
  });
  bubble.appendChild(quickBar);

  let dragSrcIdx = null;
  function renderOrderRows() {
    list.innerHTML = "";
    workingItems.forEach((st, idx) => {
      const row = document.createElement("div");
      row.draggable = true;
      row.style.display = "flex";
      row.style.gap = "8px";
      row.style.alignItems = "flex-start";
      row.style.fontSize = "12px";
      row.style.background = st.isExtraWeb ? "#1e1b2e" : "#18181b";
      row.style.border = st.isExtraWeb ? "1px dashed #6366f1" : "1px solid transparent";
      row.style.padding = "6px 8px";
      row.style.borderRadius = "6px";
      row.style.cursor = "grab";

      row.ondragstart = (e) => {
        dragSrcIdx = idx;
        row.style.opacity = "0.5";
        if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
      };
      row.ondragend = () => {
        dragSrcIdx = null;
        row.style.opacity = "1";
      };
      row.ondragover = (e) => {
        e.preventDefault();
        row.style.borderColor = "#60a5fa";
      };
      row.ondragleave = () => {
        row.style.borderColor = st.isExtraWeb ? "#6366f1" : "transparent";
      };
      row.ondrop = (e) => {
        e.preventDefault();
        row.style.borderColor = st.isExtraWeb ? "#6366f1" : "transparent";
        if (dragSrcIdx === null || dragSrcIdx === idx) return;
        const moved = workingItems.splice(dragSrcIdx, 1)[0];
        workingItems.splice(idx, 0, moved);
        dragSrcIdx = null;
        renderOrderRows();
      };

      const grip = document.createElement("span");
      grip.textContent = "⠿";
      grip.title = "Drag to reorder";
      grip.style.color = "#71717a";
      grip.style.marginTop = "2px";
      grip.style.userSelect = "none";

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = !!st.checked;
      cb.style.marginTop = "3px";
      cb.style.cursor = "pointer";
      cb.onchange = () => { st.checked = cb.checked; };

      const txt = document.createElement("div");
      txt.style.flex = "1";
      txt.style.whiteSpace = "pre-wrap";
      const badgeHtml = st.isExtraWeb
        ? ` <span style="font-size:10px;color:#a5b4fc;background:rgba(99,102,241,0.2);padding:1px 5px;border-radius:4px;">Extra from Web</span>`
        : "";
      txt.innerHTML = `<b style="color:#6ee7b7;">${idx + 1}. ${st.label || "Stanza"}</b>${badgeHtml}\n`;
      const bodySpan = document.createElement("span");
      bodySpan.textContent = st.text || "";
      txt.appendChild(bodySpan);

      const ctrls = document.createElement("div");
      ctrls.style.display = "flex";
      ctrls.style.gap = "3px";
      ctrls.style.flexShrink = "0";

      const mkBtn = (label, title, onClick) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.title = title;
        b.style.background = "#27272a";
        b.style.color = "#e4e4e7";
        b.style.border = "1px solid #3f3f46";
        b.style.borderRadius = "4px";
        b.style.padding = "2px 6px";
        b.style.fontSize = "11px";
        b.style.cursor = "pointer";
        b.onclick = onClick;
        return b;
      };

      if (idx > 0) {
        ctrls.appendChild(mkBtn("↑", "Move up", () => {
          const tmp = workingItems[idx - 1];
          workingItems[idx - 1] = workingItems[idx];
          workingItems[idx] = tmp;
          renderOrderRows();
        }));
      }
      if (idx < workingItems.length - 1) {
        ctrls.appendChild(mkBtn("↓", "Move down", () => {
          const tmp = workingItems[idx + 1];
          workingItems[idx + 1] = workingItems[idx];
          workingItems[idx] = tmp;
          renderOrderRows();
        }));
      }
      ctrls.appendChild(mkBtn("✕", "Remove", () => {
        workingItems.splice(idx, 1);
        renderOrderRows();
      }));

      row.appendChild(grip);
      row.appendChild(cb);
      row.appendChild(txt);
      row.appendChild(ctrls);
      list.appendChild(row);

      // "+" Merge button between two adjacent stanzas
      if (idx < workingItems.length - 1) {
        const mergeWrap = document.createElement("div");
        mergeWrap.style.display = "flex";
        mergeWrap.style.justifyContent = "center";
        mergeWrap.style.margin = "-2px 0";

        const mergeBtn = document.createElement("button");
        mergeBtn.type = "button";
        mergeBtn.textContent = "+ Merge";
        mergeBtn.title = `Merge #${idx + 1} and #${idx + 2} into one slide`;
        mergeBtn.style.background = "#1e293b";
        mergeBtn.style.color = "#93c5fd";
        mergeBtn.style.border = "1px solid #334155";
        mergeBtn.style.borderRadius = "999px";
        mergeBtn.style.padding = "1px 10px";
        mergeBtn.style.fontSize = "10px";
        mergeBtn.style.cursor = "pointer";
        mergeBtn.onclick = () => {
          const cur = workingItems[idx];
          const nxt = workingItems[idx + 1];
          workingItems[idx] = {
            label: cur.label || nxt.label || "Stanza",
            text: `${cur.text || ""}\n${nxt.text || ""}`.trim(),
            isExtraWeb: cur.isExtraWeb && nxt.isExtraWeb,
            checked: cur.checked || nxt.checked
          };
          workingItems.splice(idx + 1, 1);
          renderOrderRows();
        };

        mergeWrap.appendChild(mergeBtn);
        list.appendChild(mergeWrap);
      }
    });
  }
  renderOrderRows();
  bubble.appendChild(list);

  const confirmBtn = document.createElement("button");
  confirmBtn.textContent = "Confirm: Save Song, History & Add to Slides";
  confirmBtn.style.width = "100%";
  confirmBtn.style.background = "#22c55e";
  confirmBtn.style.color = "#18181b";
  confirmBtn.style.border = "none";
  confirmBtn.style.padding = "10px";
  confirmBtn.style.borderRadius = "6px";
  confirmBtn.style.cursor = "pointer";
  confirmBtn.style.fontFamily = "'DM Mono', monospace";
  confirmBtn.style.fontWeight = "600";

  confirmBtn.onclick = async () => {
    const selectedQueue = workingItems
      .filter((it) => it.checked)
      .map((it) => ({
        name: String(it.label || "Stanza"),
        text: String(it.text || "")
      }))
      .filter((q) => q.text.trim().length > 0);

    if (selectedQueue.length === 0) {
      appendChatMessage("assistant", "Please keep at least one stanza checked.");
      return;
    }

    confirmBtn.disabled = true;
    confirmBtn.textContent = "Saving...";
    const savedId = await _saveSeparateAiSongAndCommit(songPlan, selectedQueue, relatedSongId, matchedBy);
    const isLoggedIn = typeof _authCurrentUser !== "undefined" && !!_authCurrentUser;
    const modeMsg = (relatedSongId !== null && relatedSongId !== undefined && matchedBy === "title")
      ? (isLoggedIn ? `Saved My Version on #${savedId}` : `Updated song_content.js #${savedId}`)
      : `Saved as Song #${savedId}`;
    confirmBtn.textContent = `${modeMsg} & Added ✓`;
    confirmBtn.style.background = "#3f3f46";
    confirmBtn.style.color = "#a1a1aa";
    appendChatMessage("assistant", `✓ ${modeMsg} ("${songPlan.title}"), populated history, and added ${selectedQueue.length} slides.`);
  };

  bubble.appendChild(confirmBtn);
  wrapper.appendChild(bubble);
  history.appendChild(wrapper);
  history.scrollTop = history.scrollHeight;
}

async function _saveSeparateAiSongAndCommit(songPlan, queueItems, relatedSongId, matchedBy) {
  const isUpdateExisting = relatedSongId !== null && relatedSongId !== undefined && matchedBy === "title";
  const targetId = isUpdateExisting
    ? relatedSongId
    : (Math.max(0, ...Object.keys(songContent).map(Number)) + 1);

  const extraTexts = (songPlan.extraWebStanzas || []).map((s) => String(s.text || "").trim()).filter(Boolean);
  const fullContent = (songPlan.rawStanzas || []).concat(extraTexts).join("\n\n");

  const songData = {
    title: songPlan.title,
    titleEn: songPlan.titleEn || "",
    artist: "",
    content: fullContent
  };

  const isLoggedIn = typeof _authCurrentUser !== "undefined" && !!_authCurrentUser;

  if (isLoggedIn) {
    // Logged-in mode: per-user versioning + Firestore history
    if (isUpdateExisting) {
      if (
        typeof _masterSongBackup !== "undefined" &&
        typeof _authAddedSongIds !== "undefined" &&
        !_authAddedSongIds.has(targetId) &&
        !Object.prototype.hasOwnProperty.call(_masterSongBackup, String(targetId)) &&
        songContent[targetId]
      ) {
        _masterSongBackup[String(targetId)] = Object.assign({}, songContent[targetId]);
      }
    } else if (typeof _authAddedSongIds !== "undefined" && _authAddedSongIds) {
      _authAddedSongIds.add(targetId);
    }

    songContent[targetId] = songData;
    if (typeof _authSaveUserSong === "function") {
      _authSaveUserSong(_authCurrentUser, targetId, songData, false);
    }
  } else if (typeof IS_ONLINE_HOSTED === "undefined" || !IS_ONLINE_HOSTED) {
    // Local non-logged-in mode: update original song_content.js + local history via SongSaver (localhost:7777)
    songContent[targetId] = songData;
    try {
      const endpoint = isUpdateExisting ? "http://localhost:7777/update" : "http://localhost:7777/append";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: targetId,
          title: songData.title || "",
          artist: songData.artist || "",
          content: songData.content || ""
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      if (typeof showToast === "function") {
        showToast("⚠ Start SongSaver.bat to persist changes to song_content.js", "info", 3500);
      }
    }
  }

  _commitSongToMainWithId(targetId, queueItems);
  return targetId;
}
