// KlinikRehber — hızlı değerlendirme hattı: kısa planlayıcı → literatür → kısa sentez → yerel güvenlik birleştirmesi

import { loadConfig, activeModel, isProviderConfigured } from './config.mjs';
import { providerMeta } from './providers.mjs';
import { chat, LlmError } from './llm.mjs';
import { buildPlannerSystem, buildPlannerUser, buildSynthesisSystem, buildSynthesisUser, todayTr } from './prompts.mjs';
import { extractJson, normalizePlan, normalizeAssessment, isUsableAssessment, wrapRawAssessment } from './assessment.mjs';
import { runLiteratureSearch } from './literature.mjs';
import { describeProfile } from '../shared/specialties.mjs';
import { interpretLabs } from '../shared/labs.mjs';
import { allLabsText, detectAllFlags, fallbackQueries, quickTitle } from './local-engine.mjs';
import { calculateLocalScores, mergeLocalScores } from './scores.mjs';
import { sanitizeImages, imagePartsForPrompt } from './images.mjs';
import { summarizeFeedback } from './feedback.mjs';
import { buildFallbackPlanner, buildFallbackAssessment, applyLocalSafety } from './fallback.mjs';

export class UserError extends Error {}

function clampStr(v, max) {
  return String(v ?? '').trim().slice(0, max);
}

function sanitizeVitals(v = {}) {
  const out = {};
  for (const k of ['temp', 'sbp', 'dbp', 'hr', 'rr', 'spo2']) {
    const raw = v?.[k];
    if (raw === '' || raw === null || raw === undefined) {
      out[k] = '';
      continue;
    }
    const num = Number(String(raw).replace(',', '.'));
    out[k] = Number.isFinite(num) ? String(num) : '';
  }
  return out;
}

export function sanitizeRequest(body = {}) {
  const profile = describeProfile(body.profile || {});
  const p = body.patient || {};
  const ageRaw = p.age;
  let age = '';
  if (ageRaw !== '' && ageRaw !== null && ageRaw !== undefined) {
    const n = Number(String(ageRaw).replace(',', '.'));
    if (!Number.isFinite(n) || n < 0 || n > 130) throw new UserError('Yaş 0–130 arasında bir sayı olmalıdır.');
    age = String(Math.round(n));
  }
  const sex = ['female', 'male', 'other', ''].includes(p.sex) ? p.sex : '';
  const pregnancy = ['yok', 'var', 'bilinmiyor', 'emzirme', ''].includes(p.pregnancy) ? p.pregnancy : '';
  const patient = {
    age,
    sex,
    pregnancy: sex === 'female' ? pregnancy || 'bilinmiyor' : '',
    pregnancyWeek: clampStr(p.pregnancyWeek, 8),
    vitals: sanitizeVitals(p.vitals || {}),
    complaints: clampStr(p.complaints, 6000),
    history: clampStr(p.history, 5000),
    knownDiagnosis: clampStr(p.knownDiagnosis, 2000),
    labs: clampStr(p.labs, 4000)
  };
  const mode = body.mode === 'followup' ? 'followup' : 'initial';
  const previousFollowups = (Array.isArray(body.previousFollowups) ? body.previousFollowups : [])
    .filter((x) => typeof x === 'string' && x.trim())
    .slice(-20)
    .map((x) => clampStr(x, 5000));
  const followupText = clampStr(body.followupText, 8000);
  let images = [];
  try {
    images = sanitizeImages(body.images);
  } catch (err) {
    throw new UserError(err.message || 'Fotoğraf doğrulanamadı.');
  }
  if (mode === 'initial' && !patient.complaints) throw new UserError('Ana yakınma ve öykü alanı boş olamaz.');
  if (mode === 'followup' && !followupText && !images.length) throw new UserError('Takip için tetkik sonucu, fotoğraf veya yeni bilgi girin.');
  const previousAssessment =
    body.previousAssessment && typeof body.previousAssessment === 'object'
      ? normalizeAssessment(body.previousAssessment, 0)
      : null;
  const customSources = Array.isArray(body.customSources) ? body.customSources.slice(0, 8) : [];
  return { mode, profile, patient, previousFollowups, followupText, previousAssessment, customSources, images };
}

async function runPlanner({ cfg, patient, profile, previousFollowups, followupText, isFollowUp, labs }) {
  const today = todayTr();
  const system = buildPlannerSystem(today);
  const user = buildPlannerUser({ patient, profile, previousFollowups, followupText, isFollowUp, labs });
  const res = await chat({
    cfg,
    system,
    messages: [{ role: 'user', content: user }],
    json: true,
    maxTokens: 1600,
    temperature: 0.1,
    timeoutMs: 60000
  });
  const parsed = extractJson(res.text);
  if (!parsed) throw new LlmError('Planlayıcı yanıtı geçerli JSON değil.', { status: 0, detail: res.text.slice(0, 200) });
  const plan = normalizePlan(parsed, quickTitle(patient));
  if (!plan.search_queries.length) plan.search_queries = fallbackQueries(patient, [followupText, ...previousFollowups].join('\n'), labs);
  return plan;
}

async function runSynthesis({ cfg, patient, profile, isFollowUp, previousFollowups, followupText, previousAssessment, labs, localScores = [], sources, searchQueries, images = [], feedbackSummary = '' }) {
  const today = todayTr();
  const system = buildSynthesisSystem({ profile, today });
  const user = buildSynthesisUser({
    patient,
    profile,
    isFollowUp,
    previousFollowups,
    followupText,
    previousAssessment,
    labs,
    localScores,
    sources,
    searchQueries,
    images,
    feedbackSummary
  });
  const promptImages = imagePartsForPrompt(images);
  let messages = [{ role: 'user', content: user, ...(promptImages.length ? { images: promptImages } : {}) }];
  let first;
  try {
    first = await chat({ cfg, system, messages, json: true, maxTokens: 12000, temperature: 0.2, timeoutMs: 200000 });
  } catch (err) {
    // Görüntü desteklemeyen model/endpoint: yazılı bilgiyle devam et, değerlendirmeyi düşürme.
    if (promptImages.length && err instanceof LlmError && [400, 404, 415, 422].includes(err.status)) {
      const note = '\n\nNOT: Eklenen tetkik/görüntüleme fotoğrafı bu model tarafından görüntü olarak okunamadı. Yalnızca yazılı bilgiyi değerlendir; fotoğrafın okunamadığını eksik_bilgi veya dikkat alanında kısaca belirt.';
      messages = [{ role: 'user', content: `${user}${note}` }];
      first = await chat({ cfg, system, messages, json: true, maxTokens: 12000, temperature: 0.2, timeoutMs: 200000 });
    } else {
      throw err;
    }
  }
  let parsed = extractJson(first.text);
  if (parsed && isUsableAssessment(parsed)) return { parsed, raw: first.text, model: first.model };
  const repairMessages = [
    ...messages,
    { role: 'assistant', content: first.text.slice(0, 9000) },
    {
      role: 'user',
      content:
        'Önceki yanıtın geçerli JSON değildi veya yarım kaldı. Aynı içeriği koruyarak yalnızca istenen şemaya uyan TEK bir geçerli JSON nesnesi yaz. Kod bloğu veya ek metin ekleme; kaynak numaralarını [n] koru, kısa tut.'
    }
  ];
  try {
    const second = await chat({ cfg, system, messages: repairMessages, json: true, maxTokens: 12000, temperature: 0.1, timeoutMs: 200000 });
    parsed = extractJson(second.text);
    if (parsed && isUsableAssessment(parsed)) return { parsed, raw: second.text, model: second.model };
    return { parsed: null, raw: second.text || first.text, model: second.model };
  } catch {
    return { parsed: null, raw: first.text, model: first.model };
  }
}

export async function runAnalysis({ body, emit, cfg: providedCfg = null, feedback = null }) {
  const req = sanitizeRequest(body);
  const cfg = providedCfg || loadConfig();
  const profileInfo = describeProfile(req.profile);
  const patient = req.patient;
  const isFollowUpMode = req.mode === 'followup';
  const llmConfigured = isProviderConfigured(cfg);
  const provider = cfg.provider;
  const modelName = activeModel(cfg);
  const localErrors = [];
  const startedAt = Date.now();

  const allExtra = [...req.previousFollowups, req.followupText].filter(Boolean).join('\n');
  const labsText = allLabsText(patient, req.previousFollowups, req.followupText);
  const labs = interpretLabs(labsText, { sex: patient.sex });
  const localFlagsAll = detectAllFlags(patient, allExtra, labs);
  const localScores = calculateLocalScores({ patient, labsText, extraText: allExtra });

  emit('status', { stage: 'plan', message: llmConfigured ? 'Hasta bilgileri değerlendiriliyor…' : 'Hasta bilgileri yerel güvenlik motoruyla değerlendiriliyor…' });

  let plan;
  let plannerFailedFatal = false;
  let plannerErrorMsg = '';
  let llmUsable = llmConfigured;

  if (llmConfigured) {
    try {
      plan = await runPlanner({ cfg, patient, profile: req.profile, previousFollowups: req.previousFollowups, followupText: req.followupText, isFollowUp: isFollowUpMode, labs });
    } catch (err) {
      plannerErrorMsg = err?.message || 'Planlayıcı çağrısı başarısız oldu.';
      localErrors.push(`Planlayıcı: ${plannerErrorMsg}`);
      plan = buildFallbackPlanner({ patient, profile: req.profile, extraText: allExtra, labs });
      if (err instanceof LlmError && [401, 403, 404, 429].includes(err.status)) {
        plannerFailedFatal = true;
        llmUsable = false;
      }
    }
  } else {
    plan = buildFallbackPlanner({ patient, profile: req.profile, extraText: allExtra, labs });
  }

  emit('plan', {
    case_title: plan.case_title,
    search_queries: plan.search_queries || [],
    fallback: Boolean(plan._fallback)
  });

  const queries = (plan.search_queries && plan.search_queries.length ? plan.search_queries : fallbackQueries(patient, allExtra, labs)).slice(0, 3);
  emit('status', {
    stage: 'literature',
    message: `Güvenilir kaynaklar taranıyor (${queries.length} sorgu)…`
  });

  let lit = { sources: [], queriesUsed: queries, providers: {}, errors: [], tookMs: 0, uptodate: [], alternatives: [], cached: false };
  try {
    lit = await runLiteratureSearch({
      queries,
      years: cfg.recencyYears,
      maxSources: cfg.maxSources,
      profile: profileInfo,
      uptodateTerms: plan.uptodate_terms || [],
      customSources: req.customSources,
      patientAge: patient.age !== '' && patient.age !== undefined ? Number(patient.age) : null,
      feedback
    });
  } catch (err) {
    localErrors.push(`Literatür: ${err?.message || err}`);
  }
  const sources = lit.sources || [];
  const searchErrors = [...new Set([...(lit.errors || []), ...localErrors])];

  emit('sources', {
    sources,
    uptodate: lit.uptodate || [],
    alternatives: lit.alternatives || [],
    queriesUsed: lit.queriesUsed || queries,
    providers: lit.providers || {},
    errors: searchErrors,
    cached: Boolean(lit.cached),
    tookMs: lit.tookMs || 0
  });

  let assessment = null;
  let fallback = true;
  let fallbackReason = '';
  let rawResponse = false;
  let usedModel = modelName;
  let usedProvider = provider;

  if (llmUsable) {
    emit('status', { stage: 'synthesize', message: `Kısa tedavi ve yönlendirme planı hazırlanıyor… (${sources.length} kaynak)` });
    try {
      const synth = await runSynthesis({
        cfg,
        patient,
        profile: req.profile,
        isFollowUp: isFollowUpMode,
        previousFollowups: req.previousFollowups,
        followupText: req.followupText,
        previousAssessment: req.previousAssessment,
        labs,
        localScores,
        sources,
        searchQueries: lit.queriesUsed || queries,
        images: req.images,
        feedbackSummary: summarizeFeedback(feedback, profileInfo)
      });
      usedModel = synth.model || modelName;
      if (synth.parsed) {
        const normalized = normalizeAssessment(synth.parsed, sources.length);
        if (!isUsableAssessment(normalized)) throw new Error('AI yanıtı beklenen değerlendirme alanlarını içermiyor.');
        assessment = normalized;
        fallback = false;
      } else {
        assessment = wrapRawAssessment(synth.raw || '');
        fallback = false;
        rawResponse = true;
        localErrors.push('AI yanıtı geçerli JSON olarak ayrıştırılamadı; ham yanıt gösteriliyor.');
      }
    } catch (err) {
      const msg = err?.message || 'AI sentezi başarısız oldu.';
      fallbackReason = msg;
      localErrors.push(`Sentez: ${msg}`);
      assessment = null;
    }
  } else {
    fallbackReason = plannerFailedFatal
      ? `AI sağlayıcısına erişilemedi: ${plannerErrorMsg}`
      : 'AI sağlayıcısı yapılandırılmadığı için kısa tanı, skor ve reçete üretilmedi. Ayarlar’dan bir sağlayıcı yapılandırın.';
  }

  if (!assessment) {
    assessment = buildFallbackAssessment({
      patient,
      profile: req.profile,
      previousFollowups: req.previousFollowups,
      followupText: req.followupText,
      previousAssessment: req.previousAssessment,
      isFollowUp: isFollowUpMode,
      reason: fallbackReason,
      sources
    });
    fallback = true;
  }

  if (!assessment._raw) assessment = mergeLocalScores(assessment, localScores);

  let localAdded = 0;
  try {
    const merged = applyLocalSafety(assessment, localFlagsAll, sources.length);
    assessment = merged.assessment;
    localAdded = merged.added.length;
  } catch {
    /* güvenlik birleştirmesi başarısız olsa da değerlendirme dönsün */
  }

  const result = {
    assessment,
    sources,
    plan: {
      case_title: plan.case_title,
      search_queries: plan.search_queries || [],
      uptodate_terms: plan.uptodate_terms || []
    },
    searchLog: {
      queriesUsed: lit.queriesUsed || queries,
      plannerQueries: plan.search_queries || [],
      uptodate: lit.uptodate || [],
      alternatives: lit.alternatives || [],
      providers: lit.providers || {},
      errors: [...new Set([...searchErrors, ...localErrors])],
      cached: Boolean(lit.cached),
      tookMs: lit.tookMs || 0
    },
    meta: {
      fallback,
      fallbackReason,
      rawResponse,
      llmConfigured,
      provider: llmConfigured ? usedProvider : '',
      model: llmConfigured && !fallback ? usedModel : '',
      providerLabel: llmConfigured && !fallback ? providerMeta(usedProvider).label : '',
      profile: {
        specialty: profileInfo.specialty,
        specialtyLabel: profileInfo.specialtyLabel,
        setting: profileInfo.setting,
        settingLabel: profileInfo.settingLabel,
        label: profileInfo.label,
        roleNote: profileInfo.roleNote
      },
      localFlagsAdded: localAdded,
      imageCount: req.images.length,
      feedbackApplied: Boolean(summarizeFeedback(feedback, profileInfo)),
      createdAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt
    }
  };

  emit('result', result);
  emit('done', { ok: true });
  return result;
}
