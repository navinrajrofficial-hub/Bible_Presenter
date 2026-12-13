// Handles the Gemini API Logic and chat-style modal for extracting verses from an image

let uploadedBase64Image = null;
let uploadedImageMimeType = null;
let uploadedImages = []; // [{ base64, mimeType, dataUrl }]
let aiAssistantMode = "verses"; // 'verses' | 'songs'
let extractedVersesData = []; // [{book, chapter, verse}]
let aiChatHistory = []; // [{ role: 'user'|'model', text: string }]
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

function _openAIModalWithMode(mode) {
  aiAssistantMode = mode === "songs" ? "songs" : "verses";
  const modal = document.getElementById("extract-verses-modal");
  if (!modal) return;
  modal.style.display = "flex";
  resetAIChatState();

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
  if (typeof authIsExtractVersesAllowed === "function" && !authIsExtractVersesAllowed()) {
    if (typeof showToast === "function") {
      showToast("Please sign in to use AI Verse Assistant.", "error");
    }
    return;
  }
  _openAIModalWithMode("verses");
}

function openExtractSongsModal() {
  if (typeof authIsUnlimitedAiUser === "function" && !authIsUnlimitedAiUser()) {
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

function appendChatMessage(role, content, options) {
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
  const regex = new RegExp(`${bookPattern}\\s*(\\d{1,3})\\s*[:.\\-]\\s*(\\d{1,3})`, "g");
  let match = null;
  while ((match = regex.exec(text)) !== null) {
    const book = match[1];
    const chapter = parseInt(match[2], 10);
    const verse = parseInt(match[3], 10);
    if (!Number.isNaN(chapter) && !Number.isNaN(verse)) {
      refs.push({ book, chapter, verse });
    }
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

  const requestBody = {
    systemInstruction: {
      parts: [{
        text: "You are a helpful Tamil Bible Presenter assistant. Help the user find, clarify, or format Tamil Bible verse references (Book, Chapter/Adhigaram, Verse). When listing Bible verse references, write them clearly in standard Tamil format like 'யோவான் 3:16' or 'சங்கீதம் 23:1' so the app parser can detect them."
      }]
    },
    contents,
    generationConfig: {
      temperature: 0.3
    }
  };

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody)
    });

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
    appendChatMessage("assistant", reply);

    const detected = extractRefsFromText(reply);
    if (detected.length > 0) {
      extractedVersesData = detected;
      renderExtractedVerses(detected);
    }
  } catch (error) {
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

  // Get verse text from the content structure
  let verseText = '';
  try {
    if (targetBook.content && targetBook.content[chapter] && targetBook.content[chapter][verse]) {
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

  // Add to end of slides
  slides.push(slide);

  // Update UI if functions are available
  if (typeof renderAll === 'function') renderAll();
  if (typeof scheduleSave === 'function') scheduleSave();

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
  "stanzas": [
    "Stanza 1 full Tamil lines separated by \\n",
    "Stanza 2 full Tamil lines separated by \\n"
  ]
}

Rules:
1. Keep the exact Tamil lyrics as written in the screenshots (do not invent or alter words).
2. Split into logical stanzas/choruses in the order they appear across the screenshots.
3. Do not include any markdown, explanation, or text outside the JSON object.
`;

function _normalizeSongText(str) {
  return String(str || "")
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

function _findSongMatchInDb(title, titleEn, stanzas) {
  if (typeof songContent === "undefined") return null;
  const normTitle = _normalizeSongText(title);
  const normTitleEn = _normalizeSongText(titleEn);
  const normFirstLine = _normalizeSongText((stanzas && stanzas[0] ? stanzas[0].split("\n")[0] : ""));

  const keys = Object.keys(songContent);
  // Pass 1: exact normalized title match
  for (let i = 0; i < keys.length; i++) {
    const id = Number(keys[i]);
    const s = songContent[id];
    if (!s) continue;
    const t = _normalizeSongText(s.title);
    const te = _normalizeSongText(s.titleEn);
    if ((normTitle && t === normTitle) || (normTitleEn && te === normTitleEn) || (normFirstLine && t === normFirstLine)) {
      return { id, song: s, matchedBy: "title" };
    }
  }

  // Pass 2: strong substring match on title
  if (normTitle && normTitle.length >= 5) {
    for (let i = 0; i < keys.length; i++) {
      const id = Number(keys[i]);
      const s = songContent[id];
      if (!s) continue;
      const t = _normalizeSongText(s.title);
      if (t && (t.includes(normTitle) || normTitle.includes(t))) {
        return { id, song: s, matchedBy: "title" };
      }
    }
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

  return bestContentMatch;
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

function _appendSongActionBubble(titleText, bodyText, buttons, isWarning = false, copyText = "") {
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
  body.style.marginBottom = buttons && buttons.length ? "10px" : "0";
  body.textContent = bodyText;
  bubble.appendChild(body);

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

  appendChatMessage("assistant", `Analyzing ${images.length} song screenshot(s) with Gemini AI...`);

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
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { temperature: 0.1 }
      })
    });

    if (!response.ok) {
      const errData = await response.json();
      throw new Error(errData.error && errData.error.message ? errData.error.message : "Song extraction failed");
    }

    const data = await response.json();
    let textResponse = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0]
      ? data.candidates[0].content.parts[0].text
      : "";
    textResponse = String(textResponse).replace(/```json/g, "").replace(/```/g, "").trim();

    const parsed = JSON.parse(textResponse);
    const title = String(parsed.title || "").trim();
    const titleEn = String(parsed.titleEn || "").trim();
    const stanzas = Array.isArray(parsed.stanzas) ? parsed.stanzas.map((s) => String(s || "").trim()).filter(Boolean) : [];

    if (!title || stanzas.length === 0) {
      appendChatMessage("assistant", "Could not detect a clear song title and lyrics from the screenshot(s).");
      return;
    }

    const extractedSong = { title, titleEn, stanzas };
    const extractedCopyText = `${title}\n\n${stanzas.join("\n\n")}`;
    const match = _findSongMatchInDb(title, titleEn, stanzas);

    // CASE 4: Song NOT in DB
    if (!match) {
      _appendSongActionBubble(
        "Case 4: New Song (Not in Song DB)",
        `Detected song: "${title}" (${stanzas.length} stanza(s)).\nThis song is not in the Song DB. Can I add it to the Song DB, order the main chorus / sub chorus / stanzas with AI, populate history, and look up its YouTube video?`,
        [
          {
            label: "Yes, Prepare New Song (AI)",
            bg: "#3b82f6",
            color: "#ffffff",
            onClick: (btn) => {
              btn.disabled = true;
              btn.textContent = "Preparing...";
              prepareAiOrderedSong(extractedSong, null, "none");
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
        _appendSongActionBubble(
          `🚩 Red Flag: Screenshot has extra/different stanzas (#${songId}: ${song.title})`,
          `${titleNote}Song is in DB and latest history exists, but ${cmp.unmatched.length} stanza(s) in your screenshot are not in the latest history (or differ by at least one word).`,
          [
            {
              label: actionLabel,
              bg: "#f59e0b",
              color: "#18181b",
              onClick: (btn) => {
                btn.disabled = true;
                btn.textContent = "Preparing...";
                prepareAiOrderedSong(extractedSong, songId, matchedBy);
              }
            }
          ],
          true,
          extractedCopyText
        );
      }
      return;
    }

    // CASE 2 & CASE 3: Song in DB, NO History
    const dbStanzas = _splitSongStanzas(song.content);
    const dbCmp = _compareScreenshotToTarget(stanzas, dbStanzas);

    if (dbCmp.allMatched) {
      // CASE 2: DB content matches screenshot
      const queueToSave = stanzas.map((text, idx) => ({
        text,
        name: idx === 0 ? "Pallavi" : `Stanza ${idx}`
      }));
      _appendSongActionBubble(
        `Case 2: DB Content Matched (#${songId}: ${song.title})`,
        `${titleNote}Song is available in DB, history is not available yet, and the DB content matches your screenshot.\nClick below to save history and add to the main slide.`,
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
      _appendSongActionBubble(
        `Case 3: Content Mismatch (#${songId}: ${song.title})`,
        `${titleNote}Song is available in DB with no history, but the DB content does not match the uploaded screenshot (${dbCmp.unmatched.length} stanza(s) differ).`,
        [
          {
            label: actionLabel,
            bg: "#3b82f6",
            color: "#ffffff",
            onClick: (btn) => {
              btn.disabled = true;
              btn.textContent = "Preparing...";
              prepareAiOrderedSong(extractedSong, songId, matchedBy);
            }
          }
        ],
        true,
        extractedCopyText
      );
    }
  } catch (error) {
    appendChatMessage("assistant", `Error: ${error.message}`);
    console.error("Extract Song Error:", error);
  }
}

async function prepareAiOrderedSong(extractedSong, relatedSongId, matchedBy) {
  const geminiKey = getGeminiApiKey();
  if (!geminiKey) {
    appendChatMessage("assistant", "Gemini API Key is not configured.");
    return;
  }

  appendChatMessage("assistant", `Structuring sing order & searching YouTube for "${extractedSong.title}"...`);

  const model = (typeof AI_CONFIG !== "undefined" && AI_CONFIG.model) || "gemini-3.8-flash";
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;

  const orderPrompt = `
Given this Tamil Christian song extracted from the user's printed songbook screenshots:
Title: ${extractedSong.title}
English Title: ${extractedSong.titleEn || ""}
Screenshot Stanzas:
${extractedSong.stanzas.map((s, i) => `[${i + 1}]\n${s}`).join("\n\n")}

CRITICAL RULES:
1. People in church sing from the printed book screenshot. NEVER alter, replace, or rewrite any Tamil words in the screenshot stanzas. Use the EXACT screenshot text verbatim inside "orderedStanzas".
2. Use web search / knowledge ONLY to determine:
   - Which stanza is Main Chorus (Pallavi), Sub Chorus (Anupallavi, if any), and Stanzas (Charanam 1, 2, ...).
   - The standard church singing order (e.g., Pallavi, Anupallavi, Charanam 1, Pallavi, Charanam 2, Pallavi...).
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

  async function _callOrderApi(useSearchTool) {
    const body = {
      contents: [{ parts: [{ text: orderPrompt }] }],
      generationConfig: { temperature: 0.2 }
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
    let data;
    try {
      data = await _callOrderApi(true);
    } catch (_) {
      data = await _callOrderApi(false);
    }

    let raw = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts
      ? data.candidates[0].content.parts.map((p) => p.text || "").join("")
      : "";
    raw = raw.replace(/```json/g, "").replace(/```/g, "").trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw);

    const ordered = Array.isArray(parsed.orderedStanzas) && parsed.orderedStanzas.length
      ? parsed.orderedStanzas
      : extractedSong.stanzas.map((t, idx) => ({ label: idx === 0 ? "Pallavi" : `Stanza ${idx}`, text: t }));

    const extraWebStanzas = Array.isArray(parsed.extraWebStanzas)
      ? parsed.extraWebStanzas.filter((x) => x && x.text && String(x.text).trim())
      : [];

    const ytUrl = (parsed.youtubeUrl && /^https?:\/\//i.test(parsed.youtubeUrl))
      ? parsed.youtubeUrl
      : `https://www.youtube.com/results?search_query=${encodeURIComponent(extractedSong.title + " Tamil Christian song")}`;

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
    appendChatMessage("assistant", `Error preparing song order: ${err.message}`);
    console.error("prepareAiOrderedSong error:", err);
  }
}

function _renderSongOrderConfirmation(songPlan, relatedSongId, matchedBy) {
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
  const saveModeNote = (relatedSongId !== null && relatedSongId !== undefined && matchedBy === "title")
    ? " (My Version)"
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

  const items = [];
  const combined = songPlan.orderedStanzas.map((s) => ({ ...s, isExtraWeb: false }))
    .concat((songPlan.extraWebStanzas || []).map((s) => ({ ...s, isExtraWeb: true })));

  combined.forEach((st, idx) => {
    const row = document.createElement("label");
    row.style.display = "flex";
    row.style.gap = "8px";
    row.style.alignItems = "flex-start";
    row.style.fontSize = "12px";
    row.style.background = st.isExtraWeb ? "#1e1b2e" : "#18181b";
    row.style.border = st.isExtraWeb ? "1px dashed #6366f1" : "1px solid transparent";
    row.style.padding = "6px 8px";
    row.style.borderRadius = "6px";
    row.style.cursor = "pointer";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = !st.isExtraWeb; // Extra web stanzas unchecked by default
    cb.style.marginTop = "3px";

    const txt = document.createElement("div");
    txt.style.whiteSpace = "pre-wrap";
    const badgeHtml = st.isExtraWeb
      ? ` <span style="font-size:10px;color:#a5b4fc;background:rgba(99,102,241,0.2);padding:1px 5px;border-radius:4px;">Extra from Web</span>`
      : "";
    txt.innerHTML = `<b style="color:#6ee7b7;">${idx + 1}. ${st.label || "Stanza"}</b>${badgeHtml}\n`;
    const bodySpan = document.createElement("span");
    bodySpan.textContent = st.text || "";
    txt.appendChild(bodySpan);

    row.appendChild(cb);
    row.appendChild(txt);
    list.appendChild(row);
    items.push({ cb, st });
  });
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

  confirmBtn.onclick = () => {
    const selectedQueue = items
      .filter((it) => it.cb.checked)
      .map((it) => ({
        name: String(it.st.label || "Stanza"),
        text: String(it.st.text || "")
      }))
      .filter((q) => q.text.trim().length > 0);

    if (selectedQueue.length === 0) {
      appendChatMessage("assistant", "Please keep at least one stanza checked.");
      return;
    }

    const savedId = _saveSeparateAiSongAndCommit(songPlan, selectedQueue, relatedSongId, matchedBy);
    confirmBtn.disabled = true;
    const modeMsg = (relatedSongId !== null && relatedSongId !== undefined && matchedBy === "title")
      ? `Saved My Version on #${savedId}`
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

function _saveSeparateAiSongAndCommit(songPlan, queueItems, relatedSongId, matchedBy) {
  const isVersionUpdate = relatedSongId !== null && relatedSongId !== undefined && matchedBy === "title";
  const targetId = isVersionUpdate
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

  if (isVersionUpdate) {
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
  if (typeof _authCurrentUser !== "undefined" && _authCurrentUser && typeof _authSaveUserSong === "function") {
    _authSaveUserSong(_authCurrentUser, targetId, songData, false);
  }

  _commitSongToMainWithId(targetId, queueItems);
  return targetId;
}
