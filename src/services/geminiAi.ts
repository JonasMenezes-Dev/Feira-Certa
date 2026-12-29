import { CATEGORY_IDS } from '../domain/categories';
import { classifyProduct } from '../domain/categorizer';
import { normalizeItemName } from '../domain/listParser';
import {
  calculateItemTotalCentavos,
  formatBRL,
  MAX_QUANTITY,
  MAX_UNIT_PRICE_CENTAVOS,
  MAX_WEIGHT_GRAMS,
  parseBRLToCentavos,
} from '../domain/money';
import type {
  CategoryId,
  Centavos,
  FocusModeId,
  Grams,
  ParsedListItem,
} from '../domain/types';

const GEMINI_KEY_STORAGE = 'feira_certa_gemini_api_key_v1';
const GEMINI_MODEL_CACHE_STORAGE = 'feira_certa_gemini_models_cache_v1';
const GEMINI_ACTIVE_MODEL_STORAGE = 'feira_certa_gemini_active_model_v1';
const MODEL_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const DEFAULT_FALLBACK_MODELS: readonly string[] = [
  'gemini-2.5-flash',
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
];

const EXCLUDED_MODEL_PATTERN =
  /(embedding|imagen|tts|audio|veo|aqa|learnlm|robotics|computer-use|thinking-exp)/i;

const CANONICAL_CATEGORIES_PROMPT_LIST =
  'acougue, laticinios, hortifruti, limpeza, higiene, outros';

// ---------- Cache de modelos descobertos (memória + localStorage) ----------

interface CachedModelList {
  readonly keyHash: string;
  readonly models: readonly string[];
  readonly discoveredAt: number;
}

let memoryModelCache: CachedModelList | null = null;
let memoryActiveModel: string | null = null;

function hashApiKey(apiKey: string): string {
  // FNV-1a 32-bit simples — evita persistir a chave crua no cache de modelos
  let hash = 0x811c9dc5;
  for (let i = 0; i < apiKey.length; i += 1) {
    hash ^= apiKey.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `k_${(hash >>> 0).toString(36)}_${apiKey.length}`;
}

function getStorageSafe(): Storage | null {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
      return null;
    }
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function readCachedModels(apiKey: string): readonly string[] | null {
  const keyHash = hashApiKey(apiKey);
  const now = Date.now();

  if (
    memoryModelCache &&
    memoryModelCache.keyHash === keyHash &&
    now - memoryModelCache.discoveredAt < MODEL_CACHE_TTL_MS &&
    memoryModelCache.models.length > 0
  ) {
    return memoryModelCache.models;
  }

  const storage = getStorageSafe();
  if (!storage) return null;

  try {
    const raw = storage.getItem(GEMINI_MODEL_CACHE_STORAGE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return null;
    if (parsed.keyHash !== keyHash) return null;
    if (
      typeof parsed.discoveredAt !== 'number' ||
      now - parsed.discoveredAt >= MODEL_CACHE_TTL_MS
    ) {
      return null;
    }
    if (!Array.isArray(parsed.models)) return null;
    const models = parsed.models.filter(
      (item): item is string => typeof item === 'string' && item.trim().length > 0,
    );
    if (models.length === 0) return null;

    memoryModelCache = {
      keyHash,
      models,
      discoveredAt: parsed.discoveredAt,
    };
    return models;
  } catch {
    return null;
  }
}

function writeCachedModels(apiKey: string, models: readonly string[]): void {
  if (models.length === 0) return;
  const entry: CachedModelList = {
    keyHash: hashApiKey(apiKey),
    models: [...models],
    discoveredAt: Date.now(),
  };
  memoryModelCache = entry;

  const storage = getStorageSafe();
  if (!storage) return;
  try {
    storage.setItem(GEMINI_MODEL_CACHE_STORAGE, JSON.stringify(entry));
  } catch {
    // Ignora falha de quota/modo privado
  }
}

function setActiveGeminiModelInternal(model: string | null): void {
  const normalized = model?.trim() || null;
  memoryActiveModel = normalized;
  const storage = getStorageSafe();
  if (!storage) return;
  try {
    if (!normalized) {
      storage.removeItem(GEMINI_ACTIVE_MODEL_STORAGE);
    } else {
      storage.setItem(GEMINI_ACTIVE_MODEL_STORAGE, normalized);
    }
  } catch {
    // Ignora falha de acesso ao storage
  }
}

export function clearGeminiModelCache(): void {
  memoryModelCache = null;
  memoryActiveModel = null;
  const storage = getStorageSafe();
  if (!storage) return;
  try {
    storage.removeItem(GEMINI_MODEL_CACHE_STORAGE);
    storage.removeItem(GEMINI_ACTIVE_MODEL_STORAGE);
  } catch {
    // Ignora falha de acesso ao storage
  }
}

export function getActiveGeminiModel(): string | null {
  if (memoryActiveModel) return memoryActiveModel;
  const storage = getStorageSafe();
  if (!storage) return null;
  try {
    const raw = storage.getItem(GEMINI_ACTIVE_MODEL_STORAGE)?.trim() ?? '';
    if (raw.length > 0) {
      memoryActiveModel = raw;
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

// ---------- Armazenamento local da chave ----------

export function getStoredGeminiKey(): string | null {
  const storage = getStorageSafe();
  if (!storage) return null;
  try {
    const raw = storage.getItem(GEMINI_KEY_STORAGE);
    const trimmed = raw?.trim() ?? '';
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export function setStoredGeminiKey(key: string): void {
  const storage = getStorageSafe();
  const trimmed = key.trim();
  const previous = getStoredGeminiKey();
  if (previous !== (trimmed || null)) {
    clearGeminiModelCache();
  }
  if (!storage) return;
  try {
    if (!trimmed) {
      storage.removeItem(GEMINI_KEY_STORAGE);
    } else {
      storage.setItem(GEMINI_KEY_STORAGE, trimmed);
    }
  } catch {
    // Ignora falha de quota/modo privado
  }
}

export function clearStoredGeminiKey(): void {
  clearGeminiModelCache();
  const storage = getStorageSafe();
  if (!storage) return;
  try {
    storage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    // Ignora falha de acesso ao storage
  }
}

export function hasGeminiApiKey(): boolean {
  return getStoredGeminiKey() !== null;
}

// ---------- Descoberta dinâmica e ranking de modelos ----------

function rankGeminiModel(modelName: string): number {
  const lower = modelName.toLowerCase();

  // Preferência explícita por modelos rápidos e estáveis
  if (lower === 'gemini-2.5-flash') return 0;
  if (lower === 'gemini-flash-latest') return 1;
  if (lower === 'gemini-2.5-flash-lite') return 2;
  if (lower === 'gemini-2.0-flash') return 3;
  if (lower === 'gemini-2.0-flash-lite') return 4;

  const isPreviewOrExp = /(preview|exp|experimental|001|002)/i.test(lower);

  // Qualquer outro modelo gemini-*-flash*
  if (lower.includes('flash')) {
    if (lower.startsWith('gemini-2.5-')) return isPreviewOrExp ? 12 : 10;
    if (lower.startsWith('gemini-3')) return isPreviewOrExp ? 13 : 11;
    if (lower.startsWith('gemini-2.0-')) return isPreviewOrExp ? 15 : 14;
    return isPreviewOrExp ? 18 : 16;
  }

  // Fallback para modelos Pro estáveis caso a conta não tenha Flash
  if (lower === 'gemini-pro-latest') return 30;
  if (lower === 'gemini-2.5-pro') return 31;
  if (lower.includes('pro')) return isPreviewOrExp ? 36 : 34;

  return 50;
}

function extractCompatibleModelsFromResponse(responseJson: unknown): string[] {
  if (!isRecord(responseJson) || !Array.isArray(responseJson.models)) {
    return [];
  }

  const unique = new Set<string>();

  for (const rawModel of responseJson.models) {
    if (!isRecord(rawModel) || typeof rawModel.name !== 'string') continue;

    // Se supportedGenerationMethods vier presente, exige generateContent
    if (Array.isArray(rawModel.supportedGenerationMethods)) {
      const supportsGenerate = rawModel.supportedGenerationMethods.some(
        (m) => m === 'generateContent',
      );
      if (!supportsGenerate) continue;
    }

    const shortName = rawModel.name.replace(/^models\//i, '').trim();
    if (!shortName) continue;

    const lower = shortName.toLowerCase();
    if (!lower.includes('gemini')) continue;
    if (EXCLUDED_MODEL_PATTERN.test(lower)) continue;

    unique.add(shortName);
  }

  return Array.from(unique).sort((a, b) => {
    const rankDiff = rankGeminiModel(a) - rankGeminiModel(b);
    if (rankDiff !== 0) return rankDiff;
    return a.localeCompare(b);
  });
}

export async function discoverAvailableFlashModels(
  apiKey: string,
  options?: { readonly forceRefresh?: boolean },
): Promise<string[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('Informe uma chave de API do Google Gemini.');
  }

  if (!options?.forceRefresh) {
    const cached = readCachedModels(trimmedKey);
    if (cached && cached.length > 0) {
      return [...cached];
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'Você está sem internet. O Feira Certa continua funcionando 100% offline, mas os recursos de IA precisam de conexão.',
    );
  }

  const url = `${GEMINI_API_BASE}?key=${encodeURIComponent(trimmedKey)}`;
  let response: Response;
  try {
    response = await fetch(url, { method: 'GET' });
  } catch {
    throw new Error(
      'Não foi possível conectar ao Google Gemini. Verifique sua conexão com a internet e tente novamente.',
    );
  }

  if (!response.ok) {
    let errorBody = '';
    try {
      errorBody = await response.text();
    } catch {
      errorBody = '';
    }
    throw new Error(mapGeminiHttpError(response.status, errorBody));
  }

  let json: unknown;
  try {
    json = (await response.json()) as unknown;
  } catch {
    throw new Error('Não foi possível ler a lista de modelos da API do Gemini.');
  }

  const discovered = extractCompatibleModelsFromResponse(json);
  if (discovered.length > 0) {
    writeCachedModels(trimmedKey, discovered);
    if (!getActiveGeminiModel() || !discovered.includes(getActiveGeminiModel()!)) {
      setActiveGeminiModelInternal(discovered[0]!);
    }
    return discovered;
  }

  return [...DEFAULT_FALLBACK_MODELS];
}

// ---------- Helpers de validação e sanitização ----------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCategoryId(value: unknown): value is CategoryId {
  return typeof value === 'string' && (CATEGORY_IDS as readonly string[]).includes(value);
}

function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function stripBase64DataUrlPrefix(base64Data: string): string {
  return base64Data.replace(/^data:[^;]+;base64,/i, '').trim();
}

function extractJsonText(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return '';

  // Remove bloco markdown ```json ... ``` ou ``` ... ```
  const fencedMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }

  // Se houver texto extra ao redor do objeto/array JSON, recorta o delimitador mais externo
  const firstBrace = trimmed.indexOf('{');
  const firstBracket = trimmed.indexOf('[');
  let start = -1;
  let end = -1;

  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    start = firstBrace;
    end = trimmed.lastIndexOf('}');
  } else if (firstBracket !== -1) {
    start = firstBracket;
    end = trimmed.lastIndexOf(']');
  }

  if (start !== -1 && end > start) {
    return trimmed.slice(start, end + 1).trim();
  }

  return trimmed;
}

function parseJsonResponse(rawText: string): unknown {
  const cleaned = extractJsonText(rawText);
  if (!cleaned) {
    throw new Error('A IA retornou uma resposta vazia. Tente novamente.');
  }
  try {
    return JSON.parse(cleaned) as unknown;
  } catch {
    throw new Error(
      'Não foi possível interpretar a resposta da IA. Tente novamente em instantes.',
    );
  }
}

/**
 * Converte preço retornado pela IA (string BRL ou número em reais) para centavos inteiros
 * seguros na fronteira da resposta externa.
 */
function sanitizePriceToCentavos(rawValue: unknown): Centavos | null {
  if (rawValue == null) return null;

  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    if (!trimmed) return null;
    try {
      const parsed = parseBRLToCentavos(trimmed);
      return parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  }

  if (typeof rawValue === 'number' && Number.isFinite(rawValue) && rawValue > 0) {
    const centavos = Math.round(rawValue * 100);
    if (!Number.isSafeInteger(centavos) || centavos <= 0) return null;
    return Math.min(centavos, MAX_UNIT_PRICE_CENTAVOS);
  }

  return null;
}

function sanitizeQuantity(rawValue: unknown): number {
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    const rounded = Math.round(rawValue);
    if (rounded >= 1) return Math.min(rounded, MAX_QUANTITY);
  }
  if (typeof rawValue === 'string') {
    const parsed = Number.parseInt(rawValue.trim(), 10);
    if (Number.isSafeInteger(parsed) && parsed >= 1) {
      return Math.min(parsed, MAX_QUANTITY);
    }
  }
  return 1;
}

function sanitizeWeightGrams(rawValue: unknown): Grams | null {
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    const rounded = Math.round(rawValue);
    if (rounded >= 1 && rounded <= MAX_WEIGHT_GRAMS) return rounded;
  }
  if (typeof rawValue === 'string') {
    const parsed = Number.parseInt(rawValue.trim(), 10);
    if (Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= MAX_WEIGHT_GRAMS) {
      return parsed;
    }
  }
  return null;
}

function sanitizeAiItems(
  rawItems: unknown,
  learnedMap?: ReadonlyMap<string, CategoryId>,
): ParsedListItem[] {
  if (!Array.isArray(rawItems)) return [];

  const seenKeys = new Set<string>();
  const results: ParsedListItem[] = [];

  for (const entry of rawItems) {
    if (!isRecord(entry)) continue;

    const name = readNonEmptyString(entry.name);
    if (!name) continue;

    const normalizedName = normalizeItemName(name);
    if (!normalizedName) continue;

    const packageLabel = readNonEmptyString(entry.packageLabel);
    const offlineClassification = classifyProduct(name, learnedMap);

    // Prioridade: categoria aprendida pelo usuário -> categoria válida da IA (exceto outros) -> motor offline
    let categoryId: CategoryId;
    if (offlineClassification.source === 'learned') {
      categoryId = offlineClassification.categoryId;
    } else if (isCategoryId(entry.categoryId) && entry.categoryId !== 'outros') {
      categoryId = entry.categoryId;
    } else {
      categoryId = offlineClassification.categoryId;
    }

    const rawPricingType = entry.pricingType;
    const rawGrams = sanitizeWeightGrams(entry.weightGrams);
    const pricingType: 'unit' | 'weight' =
      rawPricingType === 'weight' && rawGrams !== null ? 'weight' : 'unit';

    const quantity = pricingType === 'weight' ? 1 : sanitizeQuantity(entry.quantity);
    const weightGrams = pricingType === 'weight' ? rawGrams : null;

    // Aceita tanto unitPriceReais (preferido) quanto unitPriceCentavos/estimatedPriceReais
    let unitPriceCentavos =
      sanitizePriceToCentavos(entry.unitPriceReais) ??
      sanitizePriceToCentavos(entry.estimatedPriceReais) ??
      sanitizePriceToCentavos(entry.unitPrice);

    if (
      unitPriceCentavos === null &&
      typeof entry.unitPriceCentavos === 'number' &&
      Number.isFinite(entry.unitPriceCentavos) &&
      entry.unitPriceCentavos > 0
    ) {
      const centavos = Math.round(entry.unitPriceCentavos);
      if (Number.isSafeInteger(centavos) && centavos > 0) {
        unitPriceCentavos = Math.min(centavos, MAX_UNIT_PRICE_CENTAVOS);
      }
    }

    let estimatedTotalCentavos: Centavos | null = null;
    if (unitPriceCentavos !== null) {
      estimatedTotalCentavos =
        pricingType === 'weight' && weightGrams !== null
          ? calculateItemTotalCentavos({
              pricingType: 'weight',
              weightGrams,
              unitPriceCentavos,
            })
          : calculateItemTotalCentavos({
              pricingType: 'unit',
              quantity,
              unitPriceCentavos,
            });
    }

    const dedupeKey = `${normalizedName}::${packageLabel ?? ''}`;
    const isDuplicate = seenKeys.has(dedupeKey);
    seenKeys.add(dedupeKey);

    results.push({
      rawInput: name,
      name,
      normalizedName,
      packageLabel,
      categoryId,
      confidence: categoryId === 'outros' ? 'medium' : 'high',
      pricingType,
      quantity,
      weightGrams,
      unitPriceCentavos,
      estimatedTotalCentavos,
      priceNeedsConfirmation: false,
      dedupeKey,
      isDuplicate,
      duplicateSource: isDuplicate ? 'batch' : null,
    });
  }

  return results;
}

// ---------- Cliente REST Gemini com fallback dinâmico ----------

interface GeminiPart {
  readonly text?: string;
  readonly inlineData?: {
    readonly mimeType: string;
    readonly data: string;
  };
}

interface GeminiRequestBody {
  readonly contents: ReadonlyArray<{
    readonly role: 'user';
    readonly parts: readonly GeminiPart[];
  }>;
  readonly generationConfig: {
    readonly responseMimeType: 'application/json';
    readonly temperature: number;
    readonly maxOutputTokens?: number;
    readonly thinkingConfig?: {
      readonly thinkingBudget: number;
    };
  };
}

function extractGoogleErrorMessage(bodyText: string): string | null {
  try {
    const parsed = JSON.parse(bodyText) as unknown;
    if (isRecord(parsed) && isRecord(parsed.error) && typeof parsed.error.message === 'string') {
      return parsed.error.message.trim();
    }
  } catch {
    // ignore non-JSON error body
  }
  return null;
}

function isAuthError(status: number, bodyText: string): boolean {
  const lower = bodyText.toLowerCase();
  return (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied')
  );
}

function isRetryableModelError(status: number, bodyText: string): boolean {
  if (isAuthError(status, bodyText)) return false;
  if (status === 404 || status === 429 || status === 503) return true;
  if (status === 400) {
    const lower = bodyText.toLowerCase();
    return (
      lower.includes('model') ||
      lower.includes('not found') ||
      lower.includes('not supported') ||
      lower.includes('thinkingconfig') ||
      lower.includes('thinking_config')
    );
  }
  return false;
}

function mapGeminiHttpError(status: number, bodyText: string): string {
  const lower = bodyText.toLowerCase();
  const detail = extractGoogleErrorMessage(bodyText);

  if (isAuthError(status, bodyText)) {
    return 'Chave de API do Gemini inválida ou sem permissão. Confira sua chave no Google AI Studio.';
  }

  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return 'Limite gratuito do Gemini atingido no momento. Aguarde alguns instantes e tente novamente.';
  }

  if (status >= 500) {
    return 'O serviço do Google Gemini está instável no momento. Tente novamente em instantes.';
  }

  if (status === 400) {
    return detail
      ? `Erro na requisição ao Gemini (HTTP 400): ${detail}`
      : 'Chave de API do Gemini inválida ou requisição recusada. Confira sua chave no Google AI Studio.';
  }

  return detail
    ? `Erro ao consultar o Gemini (HTTP ${status}): ${detail}`
    : `Erro ao consultar o Gemini (HTTP ${status}). Tente novamente.`;
}

function extractCandidateText(responseJson: unknown): string {
  if (!isRecord(responseJson)) {
    throw new Error('Resposta inesperada da API do Gemini.');
  }

  const candidates = responseJson.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new Error(
      'A IA não retornou nenhuma sugestão para esse pedido. Tente novamente com mais detalhes.',
    );
  }

  const first = candidates[0];
  if (!isRecord(first) || !isRecord(first.content)) {
    throw new Error('Resposta da IA veio sem conteúdo utilizável.');
  }

  const parts = first.content.parts;
  if (!Array.isArray(parts)) {
    throw new Error('Resposta da IA veio em formato incompleto.');
  }

  const textChunks: string[] = [];
  for (const part of parts) {
    if (isRecord(part) && typeof part.text === 'string') {
      textChunks.push(part.text);
    }
  }

  const joined = textChunks.join('\n').trim();
  if (!joined) {
    throw new Error('A IA retornou uma resposta vazia. Tente novamente.');
  }
  return joined;
}

async function callSingleGeminiModel(
  apiKey: string,
  model: string,
  parts: readonly GeminiPart[],
  options?: { readonly maxOutputTokens?: number; readonly temperature?: number },
): Promise<
  | { readonly ok: true; readonly data: unknown }
  | { readonly ok: false; readonly error: Error; readonly retryable: boolean }
> {
  const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(
    apiKey,
  )}`;

  // Apenas modelos gemini-2.5-* aceitam thinkingConfig; outros retornam HTTP 400
  const isThinkingCapable = model.startsWith('gemini-2.5-');
  const payload: GeminiRequestBody = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: options?.temperature ?? 0.2,
      ...(options?.maxOutputTokens ? { maxOutputTokens: options.maxOutputTokens } : {}),
      ...(isThinkingCapable ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    },
  };

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error(
      'Não foi possível conectar ao Google Gemini. Verifique sua conexão com a internet e tente novamente.',
    );
  }

  if (!response.ok) {
    let errorBody = '';
    try {
      errorBody = await response.text();
    } catch {
      errorBody = '';
    }
    return {
      ok: false,
      error: new Error(mapGeminiHttpError(response.status, errorBody)),
      retryable: isRetryableModelError(response.status, errorBody),
    };
  }

  let json: unknown;
  try {
    json = (await response.json()) as unknown;
  } catch {
    throw new Error('Não foi possível ler a resposta da API do Gemini.');
  }

  const rawText = extractCandidateText(json);
  const parsed = parseJsonResponse(rawText);
  setActiveGeminiModelInternal(model);
  return { ok: true, data: parsed };
}

async function callGeminiJson(
  apiKey: string,
  parts: readonly GeminiPart[],
  options?: { readonly maxOutputTokens?: number; readonly temperature?: number },
): Promise<unknown> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('Informe uma chave de API do Google Gemini.');
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'Você está sem internet. O Feira Certa continua funcionando 100% offline, mas os recursos de IA precisam de conexão.',
    );
  }

  // 1. Usa cache de modelos descobertos ou descobre dinamicamente
  const cachedModels = readCachedModels(trimmedKey);
  let usedCache = cachedModels !== null;
  let modelsToTry: string[];

  if (cachedModels && cachedModels.length > 0) {
    modelsToTry = [...cachedModels];
  } else {
    try {
      modelsToTry = await discoverAvailableFlashModels(trimmedKey, { forceRefresh: true });
      usedCache = false;
    } catch (err) {
      // Se erro de chave inválida ou falta de rede, propaga imediatamente
      if (err instanceof Error && err.message.includes('Chave de API')) {
        throw err;
      }
      modelsToTry = [...DEFAULT_FALLBACK_MODELS];
      usedCache = true;
    }
  }

  const triedModels = new Set<string>();
  let lastError: Error | null = null;

  for (const model of modelsToTry) {
    triedModels.add(model);
    const result = await callSingleGeminiModel(trimmedKey, model, parts, options);
    if (result.ok) {
      return result.data;
    }
    lastError = result.error;
    if (!result.retryable) {
      throw result.error;
    }
  }

  // 2. Se todos os modelos do cache falharam, força re-descoberta antes de desistir
  if (usedCache) {
    try {
      const freshModels = await discoverAvailableFlashModels(trimmedKey, {
        forceRefresh: true,
      });
      for (const model of freshModels) {
        if (triedModels.has(model)) continue;
        triedModels.add(model);
        const result = await callSingleGeminiModel(trimmedKey, model, parts, options);
        if (result.ok) {
          return result.data;
        }
        lastError = result.error;
        if (!result.retryable) {
          throw result.error;
        }
      }
    } catch (refreshErr) {
      if (refreshErr instanceof Error && refreshErr.message.includes('Chave de API')) {
        throw refreshErr;
      }
    }
  }

  throw lastError ?? new Error('Não foi possível conectar ao Google Gemini.');
}

// ---------- API Pública do Serviço ----------

export async function testGeminiConnection(
  apiKey: string,
): Promise<{ ok: boolean; model?: string; error?: string }> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    return { ok: false, error: 'Informe uma chave de API do Google Gemini.' };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      error:
        'Você está sem internet. Conecte-se ao Wi-Fi ou 4G para validar sua chave do Gemini.',
    };
  }

  try {
    const models = await discoverAvailableFlashModels(trimmedKey, { forceRefresh: true });
    const active = models[0] ?? getActiveGeminiModel() ?? undefined;
    if (active) {
      setActiveGeminiModelInternal(active);
    }
    return { ok: true, ...(active ? { model: active } : {}) };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível conectar ao Google Gemini. Verifique sua conexão com a internet e tente novamente.',
    };
  }
}

export async function extractItemsFromImage(
  apiKey: string,
  base64Data: string,
  mimeType: string,
  learnedMap?: ReadonlyMap<string, CategoryId>,
): Promise<ParsedListItem[]> {
  const cleanBase64 = stripBase64DataUrlPrefix(base64Data);
  if (!cleanBase64) {
    throw new Error('Imagem inválida ou vazia. Escolha outra foto e tente novamente.');
  }

  const prompt = [
    'Extraia TODOS os produtos de supermercado visíveis nesta imagem (lista à mão, print, folheto, etiqueta ou cupom).',
    `Use APENAS uma destas 6 categorias em categoryId: ${CANONICAL_CATEGORIES_PROMPT_LIST}.`,
    'Responda ESTRITAMENTE em JSON válido:',
    '{',
    '  "items": [',
    '    {',
    '      "name": "Nome limpo do produto em pt-BR",',
    '      "categoryId": "outros",',
    '      "pricingType": "unit" ou "weight",',
    '      "quantity": 1,',
    '      "weightGrams": null ou inteiro em gramas (ex.: 1500 para 1,5kg),',
    '      "packageLabel": null ou string curta (ex.: "5kg", "1L", "500g"),',
    '      "unitPriceReais": null ou número decimal em reais (se weight, preço por kg)',
    '    }',
    '  ]',
    '}',
    'Regras: ignore totais/CNPJ/cabeçalhos; use "weight" só para granel por peso (embalados usam "unit" com packageLabel); sem preço visível -> unitPriceReais null.',
  ].join('\n');

  const data = await callGeminiJson(
    apiKey,
    [
      { text: prompt },
      {
        inlineData: {
          mimeType: mimeType || 'image/jpeg',
          data: cleanBase64,
        },
      },
    ],
    { maxOutputTokens: 2048 },
  );

  const rawItems = Array.isArray(data)
    ? data
    : isRecord(data)
      ? data.items
      : [];

  return sanitizeAiItems(rawItems, learnedMap);
}

export async function generateSmartListFromPrompt(
  apiKey: string,
  prompt: string,
  context: {
    totalBudgetCentavos: number;
    householdSize: number;
    focusMode: FocusModeId;
  },
  learnedMap?: ReadonlyMap<string, CategoryId>,
): Promise<{ summary: string; items: ParsedListItem[] }> {
  const trimmedPrompt = prompt.trim();
  if (!trimmedPrompt) {
    throw new Error('Descreva o que você deseja cozinhar ou comprar.');
  }

  const budgetLabel = formatBRL(context.totalBudgetCentavos);

  const systemPrompt = [
    'Você é um planejador brasileiro especialista em compras de supermercado econômicas e práticas.',
    `Contexto da compra: orçamento total de ${budgetLabel}, para ${context.householdSize} ${
      context.householdSize === 1 ? 'pessoa' : 'pessoas'
    }, foco "${context.focusMode}".`,
    `Pedido do usuário: "${trimmedPrompt}"`,
    `Use APENAS estas 6 categorias em categoryId: ${CANONICAL_CATEGORIES_PROMPT_LIST}.`,
    'Monte uma lista objetiva, realista para supermercado brasileiro, respeitando o orçamento e o número de pessoas.',
    'Responda ESTRITAMENTE em JSON válido com este formato:',
    '{',
    '  "summary": "Resumo curto em 1 frase amigável explicando a lista gerada",',
    '  "items": [',
    '    {',
    '      "name": "Nome limpo do produto",',
    '      "categoryId": "acougue",',
    '      "pricingType": "unit" ou "weight",',
    '      "quantity": 1,',
    '      "weightGrams": null ou inteiro em gramas,',
    '      "packageLabel": null ou string curta (ex.: "500g", "1L"),',
    '      "unitPriceReais": número decimal realista em reais no Brasil (ou preço por kg se weight)',
    '    }',
    '  ]',
    '}',
  ].join('\n');

  const data = await callGeminiJson(apiKey, [{ text: systemPrompt }], {
    maxOutputTokens: 2048,
  });

  if (!isRecord(data)) {
    throw new Error('A IA não retornou uma lista válida. Tente detalhar um pouco mais o pedido.');
  }

  const summary =
    readNonEmptyString(data.summary) ??
    'Lista montada sob medida para o seu pedido e orçamento.';
  const items = sanitizeAiItems(data.items, learnedMap);

  return { summary, items };
}

export async function analyzeRaioXWithAi(
  apiKey: string,
  payload: {
    sessionTitle: string;
    householdSize: number;
    focusMode: FocusModeId;
    totalBudgetCentavos: number;
    totalSpentCentavos: number;
    categoryBreakdown: Array<{
      name: string;
      budgetCentavos: number;
      spentCentavos: number;
    }>;
    topItems: Array<{ name: string; totalCentavos: number }>;
  },
): Promise<{ headline: string; tips: string[]; nextMonthSuggestion: string }> {
  const breakdownLines = payload.categoryBreakdown.map(
    (cat) =>
      `- ${cat.name}: orçado ${formatBRL(cat.budgetCentavos)} | gasto ${formatBRL(cat.spentCentavos)}`,
  );

  const topItemsLines = payload.topItems
    .slice(0, 10)
    .map((item) => `- ${item.name}: ${formatBRL(item.totalCentavos)}`);

  const prompt = [
    'Você é um consultor brasileiro prático e acolhedor de finanças de supermercado.',
    'Analise o Raio-X desta compra e gere conselhos concretos, sem julgamentos e fáceis de aplicar na próxima feira:',
    `Compra: ${payload.sessionTitle}`,
    `Pessoas na casa: ${payload.householdSize} | Foco: ${payload.focusMode}`,
    `Orçamento total: ${formatBRL(payload.totalBudgetCentavos)} | Total gasto: ${formatBRL(
      payload.totalSpentCentavos,
    )}`,
    'Resumo por categoria:',
    ...(breakdownLines.length > 0 ? breakdownLines : ['- Sem categorias com gasto ainda']),
    'Itens mais caros:',
    ...(topItemsLines.length > 0 ? topItemsLines : ['- Sem itens precificados ainda']),
    '',
    'Responda ESTRITAMENTE em JSON válido com este formato:',
    '{',
    '  "headline": "Frase curta de diagnóstico (máx. 90 caracteres)",',
    '  "tips": [',
    '    "Dica prática 1 de economia ou substituição inteligente",',
    '    "Dica prática 2 de economia ou substituição inteligente",',
    '    "Dica prática 3 de economia ou substituição inteligente"',
    '  ],',
    '  "nextMonthSuggestion": "Sugestão concreta de ajuste de orçamento ou planejamento para o próximo mês (1 a 2 frases)"',
    '}',
  ].join('\n');

  const data = await callGeminiJson(apiKey, [{ text: prompt }], {
    maxOutputTokens: 2048,
  });

  if (!isRecord(data)) {
    throw new Error('Não foi possível gerar a análise do Raio-X. Tente novamente.');
  }

  const headline =
    readNonEmptyString(data.headline) ??
    'Resumo da sua compra pronto com oportunidades de economia.';

  const rawTips = Array.isArray(data.tips) ? data.tips : [];
  const tips = rawTips
    .map((tip) => readNonEmptyString(tip))
    .filter((tip): tip is string => tip !== null)
    .slice(0, 5);

  const nextMonthSuggestion =
    readNonEmptyString(data.nextMonthSuggestion) ??
    'Revise os tetos das categorias que mais pesaram antes de iniciar a próxima compra.';

  return {
    headline,
    tips:
      tips.length > 0
        ? tips
        : ['Compare o preço por quilo nos itens que mais pesaram nesta compra.'],
    nextMonthSuggestion,
  };
}

export interface ExpressPhotoDraft {
  name: string;
  categoryId: CategoryId;
  pricingType: 'unit' | 'weight';
  quantity: number;
  weightGrams: number | null;
  unitPriceCentavos: Centavos | null;
  detectedPriceFromTag: boolean;
}

export async function identifySingleProductFromImage(
  apiKey: string,
  base64Data: string,
  mimeType: string,
  learnedMap?: ReadonlyMap<string, CategoryId>,
): Promise<ExpressPhotoDraft> {
  const cleanBase64 = stripBase64DataUrlPrefix(base64Data);
  if (!cleanBase64) {
    throw new Error('Imagem inválida ou vazia. Tire outra foto e tente novamente.');
  }

  const prompt = [
    'Identifique 1 único produto de supermercado brasileiro nesta foto (embalagem ou etiqueta de preço).',
    `categoryId deve ser UMA destas 6 categorias: ${CANONICAL_CATEGORIES_PROMPT_LIST}.`,
    'Responda ESTRITAMENTE em JSON válido:',
    '{',
    '  "name": "Nome curto em pt-BR (ex.: Creme de leite, Patinho, Arroz 5kg)",',
    '  "categoryId": "laticinios",',
    '  "pricingType": "unit" ou "weight",',
    '  "quantity": 1,',
    '  "weightGrams": null ou inteiro em gramas (só se weight com peso visível),',
    '  "unitPriceReais": null ou número decimal em reais (SÓ se houver preço visível na etiqueta; se weight, preço por kg),',
    '  "detectedPriceFromTag": true se leu preço na etiqueta, false caso contrário',
    '}',
    'Regras: nome curto sem slogans; embalados usam "unit"; sem preço visível -> unitPriceReais null e detectedPriceFromTag false.',
  ].join('\n');

  const data = await callGeminiJson(
    apiKey,
    [
      { text: prompt },
      {
        inlineData: {
          mimeType: mimeType || 'image/jpeg',
          data: cleanBase64,
        },
      },
    ],
    { temperature: 0.1, maxOutputTokens: 512 },
  );

  if (!isRecord(data)) {
    throw new Error('Não foi possível identificar o produto nesta foto. Tente aproximar a câmera.');
  }

  const name = readNonEmptyString(data.name);
  if (!name) {
    throw new Error('Não foi possível identificar o nome do produto na foto. Tente novamente.');
  }

  const offlineClassification = classifyProduct(name, learnedMap);
  let categoryId: CategoryId;
  if (offlineClassification.source === 'learned') {
    categoryId = offlineClassification.categoryId;
  } else if (isCategoryId(data.categoryId) && data.categoryId !== 'outros') {
    categoryId = data.categoryId;
  } else {
    categoryId = offlineClassification.categoryId;
  }

  const rawGrams = sanitizeWeightGrams(data.weightGrams);
  const pricingType: 'unit' | 'weight' = data.pricingType === 'weight' ? 'weight' : 'unit';
  const quantity = pricingType === 'weight' ? 1 : sanitizeQuantity(data.quantity);
  const weightGrams = pricingType === 'weight' ? rawGrams : null;

  let unitPriceCentavos =
    sanitizePriceToCentavos(data.unitPriceReais) ??
    sanitizePriceToCentavos(data.unitPrice);

  if (
    unitPriceCentavos === null &&
    typeof data.unitPriceCentavos === 'number' &&
    Number.isFinite(data.unitPriceCentavos) &&
    data.unitPriceCentavos > 0
  ) {
    const centavos = Math.round(data.unitPriceCentavos);
    if (Number.isSafeInteger(centavos) && centavos > 0) {
      unitPriceCentavos = Math.min(centavos, MAX_UNIT_PRICE_CENTAVOS);
    }
  }

  const detectedPriceFromTag =
    unitPriceCentavos !== null && data.detectedPriceFromTag !== false;

  return {
    name,
    categoryId,
    pricingType,
    quantity,
    weightGrams,
    unitPriceCentavos,
    detectedPriceFromTag,
  };
}
