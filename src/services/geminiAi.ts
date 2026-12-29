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
const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
] as const;
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const VALID_CATEGORY_SET: ReadonlySet<string> = new Set<string>(CATEGORY_IDS);

// ---------- Armazenamento local da chave ----------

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
  if (!storage) return;
  const trimmed = key.trim();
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

// ---------- Helpers de validação e sanitização ----------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCategoryId(value: unknown): value is CategoryId {
  return typeof value === 'string' && VALID_CATEGORY_SET.has(value);
}

function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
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

// ---------- Cliente REST Gemini 2.5 Flash ----------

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

function mapGeminiHttpError(status: number, bodyText: string): string {
  const lower = bodyText.toLowerCase();
  const detail = extractGoogleErrorMessage(bodyText);

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    status === 401 ||
    status === 403
  ) {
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

  let lastError: Error | null = null;

  for (let i = 0; i < GEMINI_MODELS.length; i += 1) {
    const model = GEMINI_MODELS[i]!;
    const url = `${GEMINI_API_BASE}/${model}:generateContent?key=${encodeURIComponent(
      trimmedKey,
    )}`;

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
      const mapped = new Error(mapGeminiHttpError(response.status, errorBody));
      const canFallback =
        i < GEMINI_MODELS.length - 1 &&
        (response.status === 404 || response.status === 429 || response.status === 503);
      if (canFallback) {
        lastError = mapped;
        continue;
      }
      throw mapped;
    }

    let json: unknown;
    try {
      json = (await response.json()) as unknown;
    } catch {
      throw new Error('Não foi possível ler a resposta da API do Gemini.');
    }

    const rawText = extractCandidateText(json);
    return parseJsonResponse(rawText);
  }

  throw lastError ?? new Error('Não foi possível conectar ao Google Gemini.');
}

// ---------- API Pública do Serviço ----------

export async function testGeminiConnection(
  apiKey: string,
): Promise<{ ok: boolean; error?: string }> {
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

  const url = `${GEMINI_API_BASE}?key=${encodeURIComponent(trimmedKey)}`;

  try {
    const response = await fetch(url, { method: 'GET' });
    if (!response.ok) {
      let errorBody = '';
      try {
        errorBody = await response.text();
      } catch {
        errorBody = '';
      }
      return { ok: false, error: mapGeminiHttpError(response.status, errorBody) };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error:
        'Não foi possível conectar ao Google Gemini. Verifique sua conexão com a internet e tente novamente.',
    };
  }
}

const VALID_CATEGORIES_LIST = CATEGORY_IDS.join(', ');

export async function extractItemsFromImage(
  apiKey: string,
  base64Data: string,
  mimeType: string,
  learnedMap?: ReadonlyMap<string, CategoryId>,
): Promise<ParsedListItem[]> {
  const cleanBase64 = base64Data.replace(/^data:[^;]+;base64,/i, '').trim();
  if (!cleanBase64) {
    throw new Error('Imagem inválida ou vazia. Escolha outra foto e tente novamente.');
  }

  const prompt = [
    'Você é um assistente brasileiro especialista em listas de supermercado.',
    'Analise esta imagem (pode ser uma lista escrita à mão, print do WhatsApp, folheto, etiqueta ou cupom fiscal) e extraia TODOS os produtos de supermercado visíveis.',
    `Use APENAS uma destas categorias em categoryId: ${VALID_CATEGORIES_LIST}.`,
    'Responda ESTRITAMENTE em JSON válido com este formato:',
    '{',
    '  "items": [',
    '    {',
    '      "name": "Nome limpo do produto em português",',
    '      "categoryId": "mercearia",',
    '      "pricingType": "unit" ou "weight",',
    '      "quantity": 1,',
    '      "weightGrams": null ou inteiro em gramas (ex.: 1500 para 1,5kg),',
    '      "packageLabel": null ou string curta (ex.: "5kg", "1L", "500g"),',
    '      "unitPriceReais": null ou número decimal em reais (ex.: 12.90; se for weight, preço por kg)',
    '    }',
    '  ]',
    '}',
    'Regras:',
    '- Ignore totais, cabeçalhos, CNPJ, endereços e mensagens que não sejam itens compráveis.',
    '- Use pricingType "weight" apenas para carnes/hortifruti/frios vendidos a granel por peso; itens embalados (ex.: arroz 5kg, leite 1L) usam "unit" com packageLabel.',
    '- Se não houver preço visível, use null em unitPriceReais.',
  ].join('\n');

  const data = await callGeminiJson(apiKey, [
    { text: prompt },
    {
      inlineData: {
        mimeType: mimeType || 'image/jpeg',
        data: cleanBase64,
      },
    },
  ]);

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
    `Use APENAS estas categorias em categoryId: ${VALID_CATEGORIES_LIST}.`,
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

  const data = await callGeminiJson(apiKey, [{ text: systemPrompt }]);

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

  const data = await callGeminiJson(apiKey, [{ text: prompt }]);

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
  const cleanBase64 = base64Data.replace(/^data:[^;]+;base64,/i, '').trim();
  if (!cleanBase64) {
    throw new Error('Imagem inválida ou vazia. Tire outra foto e tente novamente.');
  }

  const prompt = [
    'Identifique 1 único produto de supermercado brasileiro nesta foto (embalagem ou etiqueta de preço da gôndola).',
    `categoryId deve ser UM destes: ${VALID_CATEGORIES_LIST}.`,
    'Responda ESTRITAMENTE em JSON válido:',
    '{',
    '  "name": "Nome curto limpo em pt-BR (ex.: Creme de leite, Patinho, Arroz 5kg)",',
    '  "categoryId": "laticinios",',
    '  "pricingType": "unit" ou "weight",',
    '  "quantity": 1,',
    '  "weightGrams": null ou inteiro em gramas (apenas se weight com peso visível),',
    '  "unitPriceReais": null ou número decimal em reais (APENAS se houver preço visível na etiqueta; se weight, preço por kg),',
    '  "detectedPriceFromTag": true se leu preço na etiqueta, false caso contrário',
    '}',
    'Regras: nome curto sem slogans; embalados usam "unit"; se não houver etiqueta de preço visível, use unitPriceReais null e detectedPriceFromTag false.',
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
    { temperature: 0.1, maxOutputTokens: 256 },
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
