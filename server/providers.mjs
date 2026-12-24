// Sağlayıcı meta verileri (API anahtarı asla burada tutulmaz)

export const PROVIDERS = {
  deepseek_high: {
    id: 'deepseek_high',
    label: 'DeepSeek High (OpenCode Go)',
    defaultModel: 'deepseek-v4.1-flash-fast',
    defaultBaseUrl: 'https://opencode.ai/inference/go/openai/v1',
    models: ['deepseek-v4.1-flash-fast', 'deepseek-v4.1-flash', 'deepseek-v4-pro'],
    needsKey: false,
    autoAuth: true,
    reasoningEffort: 'high',
    keyEnv: ['OPENCODE_GO_API_KEY'],
    keyUrl: '',
    hint: 'OpenCode Go hesabınızdaki DeepSeek V4.1 Flash Fast modelini “high” reasoning ile kullanır (tam modelden belirgin hızlıdır). Ek API anahtarı gerekmez; OpenCode oturumunuz açıksa otomatik çalışır. Daha yavaş tam model için deepseek-v4.1-flash seçebilirsiniz.'
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: 'gemini-2.5-pro',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    models: ['gemini-2.5-pro', 'gemini-2.5-flash'],
    needsKey: true,
    keyEnv: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    keyUrl: 'https://aistudio.google.com/apikey',
    hint: 'Google AI Studio üzerinden API anahtarı alabilirsiniz.'
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-4.1',
    defaultBaseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4.1', 'gpt-4.1-mini', 'gpt-5', 'gpt-5-mini', 'o4-mini'],
    needsKey: true,
    keyEnv: ['OPENAI_API_KEY'],
    keyUrl: 'https://platform.openai.com/api-keys',
    hint: 'OpenAI Platform üzerinden API anahtarı oluşturabilirsiniz.'
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    defaultModel: 'claude-sonnet-4-20250514',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    models: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
    needsKey: true,
    keyEnv: ['ANTHROPIC_API_KEY'],
    keyUrl: 'https://console.anthropic.com/settings/keys',
    hint: 'Anthropic Console üzerinden API anahtarı oluşturabilirsiniz.'
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultModel: 'openai/gpt-4.1',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    models: ['openai/gpt-4.1', 'anthropic/claude-sonnet-4', 'google/gemini-2.5-pro'],
    needsKey: true,
    keyEnv: ['OPENROUTER_API_KEY'],
    keyUrl: 'https://openrouter.ai/keys',
    hint: 'Tek anahtarla birçok model sağlayıcısına erişim sağlar.'
  },
  ollama: {
    id: 'ollama',
    label: 'Ollama (yerel)',
    defaultModel: 'qwen2.5:14b',
    defaultBaseUrl: 'http://127.0.0.1:11434/v1',
    models: ['qwen2.5:14b', 'llama3.1:8b', 'gemma3:12b'],
    needsKey: false,
    keyEnv: [],
    keyUrl: '',
    hint: 'Hasta verisi cihazdan çıkmaz. Ollama çalışıyor olmalı; model adı kurulu bir modelle eşleşmelidir.'
  },
  custom: {
    id: 'custom',
    label: 'OpenAI uyumlu (özel)',
    defaultModel: '',
    defaultBaseUrl: '',
    models: [],
    needsKey: false,
    keyEnv: ['CUSTOM_LLM_API_KEY'],
    keyUrl: '',
    hint: 'OpenAI Chat Completions uyumlu yerel/uzak sunucu (ör. LM Studio, vLLM). Taban URL genellikle /v1 ile biter.'
  }
};

export const PROVIDER_IDS = Object.keys(PROVIDERS);

export function providerMeta(id) {
  return PROVIDERS[id] || PROVIDERS.deepseek_high || PROVIDERS.gemini;
}

export const DEFAULT_LITERATURE = {
  maxSources: 9,
  recencyYears: 10
};
