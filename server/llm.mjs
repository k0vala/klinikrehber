// KlinikRehber — LLM sağlayıcı bağdaştırıcıları (Gemini, OpenAI, Anthropic, OpenRouter, Ollama, OpenAI uyumlu özel)

import { PROVIDERS, providerMeta } from './providers.mjs';
import { activeApiKey, activeBaseUrl, activeModel, isProviderConfigured } from './config.mjs';
import { getDeepSeekHighAuth, newOpenCodeSessionId } from './opencode-auth.mjs';

export class LlmError extends Error {
  constructor(message, { provider = '', status = 0, detail = '' } = {}) {
    super(message);
    this.name = 'LlmError';
    this.provider = provider;
    this.status = status;
    this.detail = detail;
  }
}

function friendlyHttpError(provider, status, bodyText) {
  const detail = String(bodyText || '').replace(/\s+/g, ' ').slice(0, 500);
  const label = providerMeta(provider).label;
  let msg;
  if (status === 401 || status === 403) msg = `${label}: API anahtarı geçersiz veya yetkisiz (HTTP ${status}). Ayarlar'dan anahtarı kontrol edin.`;
  else if (status === 404) msg = `${label}: Model veya uç nokta bulunamadı (HTTP 404). Model adını ve taban URL'yi kontrol edin.`;
  else if (status === 429) msg = `${label}: Hız limiti veya kota aşıldı (HTTP 429). Bir süre bekleyip tekrar deneyin veya farklı bir model/anahtar kullanın.`;
  else if (status === 400 || status === 422) msg = `${label}: İstek reddedildi (HTTP ${status}). Model adı/parametreler uyumsuz olabilir.`;
  else if (status >= 500) msg = `${label}: Sağlayıcı sunucu hatası (HTTP ${status}). Geçici olabilir; tekrar deneyin.`;
  else msg = `${label}: HTTP ${status} hatası.`;
  return new LlmError(`${msg}${detail ? ` Ayrıntı: ${detail}` : ''}`, { provider, status, detail });
}

function extractOpenAiText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((p) => {
        if (typeof p === 'string') return p;
        if (p && typeof p.text === 'string') return p.text;
        if (p && typeof p.text?.value === 'string') return p.text.value;
        return '';
      })
      .join('');
  }
  return '';
}

async function fetchJsonSafe(url, options, provider, timeoutMs) {
  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new LlmError(`${providerMeta(provider).label}: Sağlayıcı ${Math.round(timeoutMs / 1000)} saniye içinde yanıt vermedi.`, { provider });
    }
    throw new LlmError(`${providerMeta(provider).label}: Bağlantı kurulamadı (${err?.message || 'ağ hatası'}).`, { provider });
  }
  const text = await res.text();
  if (!res.ok) throw friendlyHttpError(provider, res.status, text);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new LlmError(`${providerMeta(provider).label}: Yanıt JSON olarak ayrıştırılamadı.`, { provider, detail: text.slice(0, 300) });
  }
  return data;
}

function openAiMessage(m) {
  const role = m.role || 'user';
  if (!Array.isArray(m.images) || !m.images.length) return { role, content: m.content ?? '' };
  const content = [{ type: 'text', text: String(m.content ?? '') }];
  for (const img of m.images) {
    if (img?.dataUrl) content.push({ type: 'image_url', image_url: { url: img.dataUrl } });
  }
  return { role, content };
}

async function callOpenAiCompatible({ url, apiKey, provider, model, system, messages, json, maxTokens, temperature, timeoutMs, extraHeaders = {}, extraBody = {}, omitTemperature = false }) {
  const meta = providerMeta(provider);
  const officialOpenAI = provider === 'openai' && /api\.openai\.com/i.test(url);
  const reasoningModel = officialOpenAI && /^(o\d|gpt-5)/i.test(model);
  const headers = { 'Content-Type': 'application/json', ...extraHeaders };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = 'http://localhost';
    headers['X-Title'] = 'KlinikRehber';
  }
  const chatMessages = [{ role: 'system', content: system }, ...messages.map(openAiMessage)];
  const mkBody = (variant = 0) => {
    const body = { model, messages: chatMessages, stream: false, ...extraBody };
    const temp = omitTemperature ? undefined : temperature ?? 0.2;
    if (variant === 0) {
      body.max_tokens = maxTokens;
      if (temp !== undefined) body.temperature = temp;
      if (json) body.response_format = { type: 'json_object' };
    } else if (variant === 1) {
      // response_format kaldırıldı
      body.max_tokens = maxTokens;
      if (temp !== undefined) body.temperature = temp;
    } else if (variant === 2) {
      body.max_completion_tokens = maxTokens;
      if (temp !== undefined) body.temperature = temp;
      if (json) body.response_format = { type: 'json_object' };
    } else {
      body.max_completion_tokens = maxTokens;
    }
    if (reasoningModel && variant === 0) {
      delete body.max_tokens;
      delete body.temperature;
      body.max_completion_tokens = maxTokens;
    }
    return body;
  };

  let variant = 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    const body = mkBody(variant);
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new LlmError(`${meta.label}: Sağlayıcı ${Math.round(timeoutMs / 1000)} saniye içinde yanıt vermedi.`, { provider });
      }
      throw new LlmError(`${meta.label}: Bağlantı kurulamadı (${err?.message || 'ağ hatası'}).`, { provider });
    }
    const text = await res.text();
    if (res.ok) {
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new LlmError(`${meta.label}: Yanıt JSON olarak ayrıştırılamadı.`, { provider, detail: text.slice(0, 300) });
      }
      const choice = data.choices?.[0];
      const content = extractOpenAiText(choice?.message?.content);
      if (!content || !content.trim()) {
        const reason = choice?.finish_reason || data.error?.message || 'boş yanıt';
        throw new LlmError(`${meta.label}: Model boş yanıt döndürdü (${reason}).`, { provider });
      }
      return content;
    }
    const lower = text.toLowerCase();
    const canAdjust =
      (res.status === 400 || res.status === 422) &&
      attempt < 3 &&
      ((body.response_format && /response_format|json_object|json mode|unsupported/i.test(lower)) ||
        (body.temperature !== undefined && /temperature|unsupported value/i.test(lower)) ||
        (body.max_tokens !== undefined && /max_tokens|max_completion_tokens|unsupported parameter/i.test(lower)));
    if (canAdjust) {
      if (body.response_format && /response_format|json_object|json mode/i.test(lower) && variant !== 3) variant = variant === 0 ? 1 : 3;
      else if (body.temperature !== undefined && /temperature/i.test(lower)) {
        variant = body.response_format ? 3 : 2;
      } else variant = variant === 0 ? 3 : variant + 1;
      continue;
    }
    throw friendlyHttpError(provider, res.status, text);
  }
  throw new LlmError(`${meta.label}: İstek uyumlulaştırılamadı.`, { provider });
}

async function callGemini({ baseUrl, apiKey, provider, model, system, messages, json, maxTokens, temperature, timeoutMs }) {
  const base = baseUrl.replace(/\/+$/, '');
  const url = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const geminiParts = [];
  for (const m of messages) {
    const prefix = m.role === 'assistant' ? 'Önceki yanıt' : 'Kullanıcı';
    geminiParts.push({ text: `${prefix}:\n${m.content ?? ''}` });
    if (Array.isArray(m.images)) {
      for (const img of m.images) {
        const data = String(img?.dataUrl || '').split(',')[1] || '';
        if (data) geminiParts.push({ inline_data: { mime_type: img.mime || 'image/jpeg', data } });
      }
    }
  }
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: geminiParts }],
    generationConfig: {
      temperature: temperature ?? 0.2,
      maxOutputTokens: maxTokens,
      ...(json ? { responseMimeType: 'application/json' } : {})
    }
  };
  const data = await fetchJsonSafe(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, provider, timeoutMs);
  if (data.promptFeedback?.blockReason) {
    throw new LlmError(`Gemini: İstek güvenlik filtresi tarafından engellendi (${data.promptFeedback.blockReason}).`, { provider });
  }
  const cand = data.candidates?.[0];
  if (!cand) throw new LlmError('Gemini: Yanıt adayı döndürülmedi.', { provider });
  const parts = Array.isArray(cand.content?.parts) ? cand.content.parts : [];
  const text = parts
    .filter((p) => p && !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('');
  if (!text.trim()) {
    throw new LlmError(`Gemini: Boş yanıt döndürdü${cand.finishReason ? ` (${cand.finishReason})` : ''}.`, { provider });
  }
  return text;
}

async function callAnthropic({ baseUrl, apiKey, provider, model, system, messages, json, maxTokens, temperature, timeoutMs }) {
  const base = baseUrl.replace(/\/+$/, '');
  const url = `${base}/messages`;
  const body = {
    model,
    max_tokens: maxTokens,
    temperature: temperature ?? 0.2,
    system,
    messages: messages.map((m) => {
      const role = m.role === 'assistant' ? 'assistant' : 'user';
      if (!Array.isArray(m.images) || !m.images.length) return { role, content: m.content };
      const parts = [{ type: 'text', text: String(m.content ?? '') }];
      for (const img of m.images) {
        const data = String(img?.dataUrl || '').split(',')[1] || '';
        if (data) parts.push({ type: 'image', source: { type: 'base64', media_type: img.mime || 'image/jpeg', data } });
      }
      return { role, content: parts };
    })
  };
  const data = await fetchJsonSafe(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(body)
    },
    provider,
    timeoutMs
  );
  const text = (data.content || [])
    .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('');
  if (!text.trim()) throw new LlmError('Anthropic: Boş yanıt döndürdü.', { provider });
  return text;
}

/**
 * Aktif yapılandırmayla (veya override ile) sohbet tamamlama çağrısı yapar.
 * @returns {Promise<{text:string, provider:string, model:string}>}
 */
export async function chat({ cfg, override = {}, system = '', messages = [], json = false, maxTokens = 4000, temperature = 0.2, timeoutMs = 120000 }) {
  const provider = override.provider || cfg.provider;
  const meta = providerMeta(provider);
  if (!PROVIDERS[provider]) throw new LlmError('Bilinmeyen AI sağlayıcısı.', { provider });
  const model = String(override.model || activeModel(cfg, provider) || '').trim();
  const baseUrl = String(override.baseUrl || activeBaseUrl(cfg, provider) || '').trim();
  let apiKey = String(override.apiKey || activeApiKey(cfg, provider) || '').trim();
  let extraHeaders = {};
  let extraBody = {};
  let omitTemperature = false;
  if (provider === 'deepseek_high') {
    const auth = getDeepSeekHighAuth(apiKey);
    if (!auth) {
      throw new LlmError('DeepSeek High: OpenCode Go oturumu bulunamadı. OpenCode uygulamasına giriş yapın veya Ayarlar’da API anahtarı girin.', { provider });
    }
    apiKey = auth.token;
    extraHeaders['x-opencode-session'] = newOpenCodeSessionId();
    if (auth.orgId) extraHeaders['x-opencode-org-id'] = auth.orgId;
    extraBody.reasoning_effort = meta.reasoningEffort || 'high';
    omitTemperature = true;
  }
  if (!model) throw new LlmError(`${meta.label}: Model adı boş. Ayarlar'dan model adını girin.`, { provider });
  if (!baseUrl) throw new LlmError(`${meta.label}: Taban URL boş. Ayarlar'dan taban URL'yi girin.`, { provider });
  if (meta.needsKey && !apiKey) {
    throw new LlmError(`${meta.label}: API anahtarı yok. Ayarlar'dan anahtar girin veya ${meta.keyEnv?.[0] || 'ilgili'} ortam değişkenini tanımlayın.`, { provider });
  }

  let text;
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (provider === 'gemini') {
        text = await callGemini({ baseUrl, apiKey, provider, model, system, messages, json, maxTokens, temperature, timeoutMs });
      } else if (provider === 'anthropic') {
        text = await callAnthropic({ baseUrl, apiKey, provider, model, system, messages, json, maxTokens, temperature, timeoutMs });
      } else {
        // deepseek_high, openai, openrouter, ollama, custom — OpenAI Chat Completions uyumlu
        const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
        text = await callOpenAiCompatible({ url, apiKey, provider, model, system, messages, json, maxTokens, temperature, timeoutMs, extraHeaders, extraBody, omitTemperature });
      }
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      // Geçici hız limiti / sunucu hatasında bir kez kısa bekleyip tekrar dene
      if (attempt === 0 && err instanceof LlmError && (err.status === 429 || (err.status >= 500 && err.status < 600))) {
        await new Promise((r) => setTimeout(r, 900));
        continue;
      }
      throw err;
    }
  }
  if (lastErr) throw lastErr;
  return { text, provider, model };
}

export function currentLlmConfig(cfg) {
  return {
    provider: cfg.provider,
    model: activeModel(cfg),
    baseUrl: activeBaseUrl(cfg),
    hasKey: Boolean(activeApiKey(cfg)),
    configured: isProviderConfigured(cfg)
  };
}

export async function testLlmConnection(cfg, override = {}) {
  const started = Date.now();
  const provider = override.provider || cfg.provider;
  const meta = providerMeta(provider);
  const res = await chat({
    cfg,
    override,
    system: 'Sen bir bağlantı testisin. Kullanıcı ne derse de yalnızca "OK" yaz.',
    messages: [{ role: 'user', content: 'Bağlantı testi: yalnızca OK yaz.' }],
    json: false,
    maxTokens: 1200,
    temperature: 0,
    timeoutMs: 45000
  });
  return {
    ok: true,
    provider,
    providerLabel: meta.label,
    model: res.model,
    latencyMs: Date.now() - started,
    sample: res.text.trim().slice(0, 80)
  };
}
