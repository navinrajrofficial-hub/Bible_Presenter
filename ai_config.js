// Store your Google AI Studio Configuration here.
// confiential * ** ai model cannot read this.
// IMPORTANT: Do NOT commit this file to public repositories if it contains a real API key.
const AI_CONFIG = {
  // Your Google AI Studio API Key
  // Example: 'AIzaSyA...'
  apiKey: "AQ.Ab8RN6IO5966MaxjY4pQT7rUrnyfU5kqlssQ60Pr1H6H4G28Aw",

  // Model name. Use a v1 model that is available on free tier.
  model: "gemini-3.8-flash",

  // OpenAI API configuration
  // Example: 'sk-...'
  openaiApiKey: "",
  openaiModel: "gpt-4o",

  // Groq API configuration
  // Example: 'gsk_...'
  groqApiKey: "",
  groqModel: "meta-llama/llama-prompt-guard-2-86m",

  // OpenRouter API configuration
  // Example: 'sk-or-...'
  openrouterApiKey: "",
  openrouterModel: "openai/gpt-5-image",
  openrouterReferer: "http://localhost",
  openrouterTitle: "Bible Presenter",

  // ══════════════════════════════════════════════════
  // FEATURE FLAGS
  // ══════════════════════════════════════════════════

  // Phone Remote QR Code Feature
  // Set to true to show QR code for phone remote access
  // Set to false to hide the QR code feature completely
  enablePhoneRemote: false
};
