import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CategoryId } from '../../domain/types';
import {
  analyzeRaioXWithAi,
  clearGeminiModelCache,
  clearStoredGeminiKey,
  discoverAvailableFlashModels,
  extractItemsFromImage,
  generateSmartListFromPrompt,
  getActiveGeminiModel,
  getStoredGeminiKey,
  hasGeminiApiKey,
  identifySingleProductFromImage,
  setStoredGeminiKey,
  testGeminiConnection,
} from '../geminiAi';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

function mockModelsListResponse(
  models: Array<{ name: string; supportedGenerationMethods?: string[] }>,
): Response {
  return new Response(JSON.stringify({ models }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockGeminiSuccess(text: string): Response {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [{ text }],
          },
        },
      ],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

/**
 * Helper que responde automaticamente GET /v1beta/models com modelos padrão
 * e delega chamadas POST :generateContent ao handler fornecido.
 */
function createFetchRouter(
  onGenerate: (url: string, init: RequestInit) => Response | Promise<Response>,
  availableModels: Array<{ name: string; supportedGenerationMethods?: string[] }> = [
    { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] },
  ],
) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (method === 'GET' && url.includes('/v1beta/models?key=')) {
      return mockModelsListResponse(availableModels);
    }
    return onGenerate(url, init ?? {});
  });
}

describe('geminiAi.ts — Descoberta Dinâmica de Modelos e IA Gemini', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    clearGeminiModelCache();
  });

  afterEach(() => {
    clearGeminiModelCache();
    vi.unstubAllGlobals();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('salva, lê, verifica e remove a chave do Gemini no localStorage', () => {
    expect(hasGeminiApiKey()).toBe(false);
    expect(getStoredGeminiKey()).toBeNull();

    setStoredGeminiKey('  AIzaSyTestKey123  ');
    expect(hasGeminiApiKey()).toBe(true);
    expect(getStoredGeminiKey()).toBe('AIzaSyTestKey123');

    clearStoredGeminiKey();
    expect(hasGeminiApiKey()).toBe(false);
    expect(getStoredGeminiKey()).toBeNull();
  });

  it('discoverAvailableFlashModels filtra, exclui incompatíveis, ordena por preferência e faz cache por chave', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockModelsListResponse([
        { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
        { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/imagen-3.0-generate-002', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-2.5-flash-tts', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-2.0-flash-thinking-exp', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-2.0-flash-lite', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-1.5-flash-8b', supportedGenerationMethods: ['embedContent'] }, // sem generateContent
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);

    const discovered = await discoverAvailableFlashModels('AIzaKeyDiscover');
    expect(discovered).toEqual([
      'gemini-2.5-flash',
      'gemini-flash-latest',
      'gemini-2.5-flash-lite',
      'gemini-2.0-flash',
      'gemini-2.0-flash-lite',
      'gemini-2.5-pro',
    ]);
    expect(getActiveGeminiModel()).toBe('gemini-2.5-flash');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Segunda chamada usa cache sem bater na API novamente
    const cached = await discoverAvailableFlashModels('AIzaKeyDiscover');
    expect(cached).toEqual(discovered);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('envia thinkingConfig APENAS em modelos gemini-2.5-* e NÃO em gemini-2.0-flash ou gemini-flash-latest', async () => {
    const capturedBodies: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchMock = createFetchRouter(
      (url, init) => {
        capturedBodies.push({
          url,
          body: JSON.parse(String(init.body)) as Record<string, unknown>,
        });
        if (url.includes('gemini-2.5-flash:generateContent')) {
          return new Response(
            JSON.stringify({ error: { code: 404, message: 'models/gemini-2.5-flash is not found' } }),
            { status: 404 },
          );
        }
        return mockGeminiSuccess(
          JSON.stringify({
            name: 'Leite Integral 1L',
            categoryId: 'laticinios',
            pricingType: 'unit',
            quantity: 1,
            weightGrams: null,
            unitPriceReais: 5.49,
            detectedPriceFromTag: true,
          }),
        );
      },
      [
        { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] },
      ],
    );
    vi.stubGlobal('fetch', fetchMock);

    const draft = await identifySingleProductFromImage('AIzaThinkingTest', 'AAAA', 'image/jpeg');
    expect(draft.name).toBe('Leite Integral 1L');
    expect(getActiveGeminiModel()).toBe('gemini-flash-latest');

    expect(capturedBodies).toHaveLength(2);
    const firstGenConfig = capturedBodies[0]!.body.generationConfig as Record<string, unknown>;
    const secondGenConfig = capturedBodies[1]!.body.generationConfig as Record<string, unknown>;

    expect(firstGenConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });
    expect(firstGenConfig.maxOutputTokens).toBe(512);
    expect(secondGenConfig.thinkingConfig).toBeUndefined();
    expect(secondGenConfig.maxOutputTokens).toBe(512);
  });

  it('re-descobre modelos automaticamente quando todos os modelos do cache falham com 404', async () => {
    // 1. Popula cache com modelo expirado
    const initialFetch = vi.fn().mockResolvedValueOnce(
      mockModelsListResponse([
        { name: 'models/gemini-2.0-flash-old', supportedGenerationMethods: ['generateContent'] },
      ]),
    );
    vi.stubGlobal('fetch', initialFetch);
    await discoverAvailableFlashModels('AIzaRefreshKey');

    // 2. Na chamada seguinte, modelo em cache dá 404 -> força re-descoberta -> sucesso no novo modelo
    const runtimeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'GET' && url.includes('/v1beta/models?key=')) {
        return mockModelsListResponse([
          { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
        ]);
      }
      if (url.includes('gemini-2.0-flash-old:generateContent')) {
        return new Response(
          JSON.stringify({ error: { code: 404, message: 'Model not found' } }),
          { status: 404 },
        );
      }
      return mockGeminiSuccess(
        JSON.stringify({
          headline: 'Tudo certo na compra.',
          tips: ['Compare preços por quilo.'],
          nextMonthSuggestion: 'Mantenha o teto atual.',
        }),
      );
    });
    vi.stubGlobal('fetch', runtimeFetch);

    const analysis = await analyzeRaioXWithAi('AIzaRefreshKey', {
      sessionTitle: 'Compra Teste',
      householdSize: 2,
      focusMode: 'equilibrado',
      totalBudgetCentavos: 100_000,
      totalSpentCentavos: 85_000,
      categoryBreakdown: [],
      topItems: [],
    });

    expect(analysis.headline).toBe('Tudo certo na compra.');
    expect(getActiveGeminiModel()).toBe('gemini-2.5-flash');
  });

  it('interpreta JSON válido em extractItemsFromImage, faz strip de data URL e usa maxOutputTokens 2048', async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    const fetchMock = createFetchRouter((_url, init) => {
      capturedBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return mockGeminiSuccess(
        JSON.stringify({
          items: [
            {
              name: 'Arroz Tio João',
              categoryId: 'outros',
              pricingType: 'unit',
              quantity: 2,
              weightGrams: null,
              packageLabel: '5kg',
              unitPriceReais: 29.9,
            },
            {
              name: 'Patinho moído',
              categoryId: 'categoria_invalida',
              pricingType: 'weight',
              quantity: 1,
              weightGrams: 1500,
              packageLabel: null,
              unitPriceReais: 42.0,
            },
            {
              name: 'Creme de leite',
              categoryId: 'laticinios',
              pricingType: 'unit',
              quantity: 3,
              weightGrams: null,
              packageLabel: '200g',
              unitPriceReais: 'R$ 3,40',
            },
          ],
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const learned = new Map<string, CategoryId>([['creme de leite', 'outros']]);
    const items = await extractItemsFromImage(
      'AIzaTest',
      'data:image/jpeg;base64,AAAA',
      'image/jpeg',
      learned,
    );

    const capturedBody = capturedBodies[0];
    const genConfig = capturedBody?.generationConfig as Record<string, unknown>;
    expect(genConfig.maxOutputTokens).toBe(2048);

    const contents = capturedBody?.contents as Array<{ parts: Array<{ inlineData?: { data: string } }> }>;
    expect(contents[0]?.parts[1]?.inlineData?.data).toBe('AAAA');

    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({
      name: 'Arroz Tio João',
      categoryId: 'outros',
      pricingType: 'unit',
      quantity: 2,
      packageLabel: '5kg',
      unitPriceCentavos: 2990,
      estimatedTotalCentavos: 5980,
    });
    // Categoria inválida cai no motor offline (patinho -> acougue)
    expect(items[1]).toMatchObject({
      name: 'Patinho moído',
      categoryId: 'acougue',
      pricingType: 'weight',
      weightGrams: 1500,
      unitPriceCentavos: 4200,
      estimatedTotalCentavos: 6300,
    });
    // learnedMap tem precedência absoluta
    expect(items[2]).toMatchObject({
      name: 'Creme de leite',
      categoryId: 'outros',
      unitPriceCentavos: 340,
      estimatedTotalCentavos: 1020,
    });
  });

  it('faz fallback seguro quando o Gemini devolve JSON envolvido em bloco markdown', async () => {
    const markdownJson = [
      'Aqui está a lista sugerida:',
      '```json',
      JSON.stringify({
        summary: 'Lista prática para strogonoff e café da manhã.',
        items: [
          {
            name: 'Filé de frango',
            categoryId: 'acougue',
            pricingType: 'weight',
            quantity: 1,
            weightGrams: 1000,
            packageLabel: null,
            unitPriceReais: 22.5,
          },
        ],
      }),
      '```',
    ].join('\n');

    vi.stubGlobal('fetch', createFetchRouter(() => mockGeminiSuccess(markdownJson)));

    const result = await generateSmartListFromPrompt('AIzaTest', 'Strogonoff', {
      totalBudgetCentavos: 80_000,
      householdSize: 2,
      focusMode: 'equilibrado',
    });

    expect(result.summary).toBe('Lista prática para strogonoff e café da manhã.');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.unitPriceCentavos).toBe(2250);
  });

  it('valida a chave com sucesso via GET /v1beta/models e grava o modelo ativo', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockModelsListResponse([
        { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);

    const status = await testGeminiConnection('AIzaValidKey123');
    expect(status.ok).toBe(true);
    expect(status.model).toBe('gemini-2.5-flash');
    expect(getActiveGeminiModel()).toBe('gemini-2.5-flash');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain('/v1beta/models?key=AIzaValidKey123');
    expect(init.method).toBe('GET');
  });

  it('faz fallback automático para gemini-2.5-flash-lite se gemini-2.5-flash retornar 429', async () => {
    let generateCalls = 0;
    const fetchMock = createFetchRouter((url) => {
      generateCalls += 1;
      if (url.includes('gemini-2.5-flash:generateContent')) {
        return new Response(JSON.stringify({ error: { code: 429, message: 'Quota exceeded' } }), {
          status: 429,
        });
      }
      return mockGeminiSuccess(
        JSON.stringify({
          name: 'Detergente',
          categoryId: 'limpeza',
          pricingType: 'unit',
          quantity: 1,
          weightGrams: null,
          unitPriceReais: 2.5,
          detectedPriceFromTag: true,
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const draft = await identifySingleProductFromImage('AIzaTest', 'EEEE', 'image/jpeg');
    expect(generateCalls).toBe(2);
    expect(getActiveGeminiModel()).toBe('gemini-2.5-flash-lite');
    expect(draft.name).toBe('Detergente');
    expect(draft.unitPriceCentavos).toBe(250);
  });

  it('retorna mensagem clara em português para chave inválida (HTTP 400/403)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: { code: 400, message: 'API key not valid. Please pass a valid API key.' },
          }),
          { status: 400 },
        ),
      ),
    );

    const status = await testGeminiConnection('chave-errada');
    expect(status.ok).toBe(false);
    expect(status.error).toContain('Chave de API do Gemini inválida');
  });

  it('retorna análise estruturada do Raio-X em analyzeRaioXWithAi', async () => {
    vi.stubGlobal(
      'fetch',
      createFetchRouter(() =>
        mockGeminiSuccess(
          JSON.stringify({
            headline: 'Compra bem controlada, com espaço para economizar no açougue.',
            tips: [
              'Troque parte dos cortes nobres por sobrecoxa ou acém.',
              'Compre arroz em pacote de 5kg para reduzir o custo por quilo.',
              'Aproveite frutas da estação no hortifruti.',
            ],
            nextMonthSuggestion: 'Mantenha o teto de R$ 800,00 e reserve 5% para extras.',
          }),
        ),
      ),
    );

    const result = await analyzeRaioXWithAi('AIzaTest', {
      sessionTitle: 'Compra de Abril',
      householdSize: 2,
      focusMode: 'equilibrado',
      totalBudgetCentavos: 80_000,
      totalSpentCentavos: 72_500,
      categoryBreakdown: [
        { name: 'Açougue', budgetCentavos: 24_000, spentCentavos: 26_000 },
      ],
      topItems: [{ name: 'Patinho', totalCentavos: 8_400 }],
    });

    expect(result.headline).toContain('Compra bem controlada');
    expect(result.tips).toHaveLength(3);
    expect(result.nextMonthSuggestion).toContain('R$ 800,00');
  });

  it('identifica 1 produto com etiqueta de preço em identifySingleProductFromImage (temperature 0.1, maxOutputTokens 512)', async () => {
    const parsedBodies: Array<{
      generationConfig: { temperature: number; maxOutputTokens: number };
    }> = [];
    const fetchMock = createFetchRouter((_url, init) => {
      parsedBodies.push(
        JSON.parse(String(init.body)) as {
          generationConfig: { temperature: number; maxOutputTokens: number };
        },
      );
      return mockGeminiSuccess(
        JSON.stringify({
          name: 'Creme de leite',
          categoryId: 'laticinios',
          pricingType: 'unit',
          quantity: 1,
          weightGrams: null,
          unitPriceReais: 3.49,
          detectedPriceFromTag: true,
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const draft = await identifySingleProductFromImage(
      'AIzaTest',
      'data:image/jpeg;base64,BBBB',
      'image/jpeg',
    );

    expect(parsedBodies[0]?.generationConfig.temperature).toBe(0.1);
    expect(parsedBodies[0]?.generationConfig.maxOutputTokens).toBe(512);

    expect(draft).toEqual({
      name: 'Creme de leite',
      categoryId: 'laticinios',
      pricingType: 'unit',
      quantity: 1,
      weightGrams: null,
      unitPriceCentavos: 349,
      detectedPriceFromTag: true,
    });
  });

  it('retorna unitPriceCentavos null e detectedPriceFromTag false quando foto não tem etiqueta', async () => {
    vi.stubGlobal(
      'fetch',
      createFetchRouter(() =>
        mockGeminiSuccess(
          JSON.stringify({
            name: 'Patinho',
            categoryId: 'categoria_desconhecida',
            pricingType: 'weight',
            quantity: 1,
            weightGrams: null,
            unitPriceReais: null,
            detectedPriceFromTag: true, // deve ser corrigido para false pois não há preço
          }),
        ),
      ),
    );

    const draft = await identifySingleProductFromImage(
      'AIzaTest',
      'CCCC',
      'image/jpeg',
    );

    expect(draft).toEqual({
      name: 'Patinho',
      categoryId: 'acougue', // fallback via classifyProduct
      pricingType: 'weight',
      quantity: 1,
      weightGrams: null,
      unitPriceCentavos: null,
      detectedPriceFromTag: false,
    });
  });

  it('respeita learnedMap em identifySingleProductFromImage e rejeita imagem vazia', async () => {
    vi.stubGlobal(
      'fetch',
      createFetchRouter(() =>
        mockGeminiSuccess(
          JSON.stringify({
            name: 'Creme de leite',
            categoryId: 'laticinios',
            pricingType: 'unit',
            quantity: 2,
            weightGrams: null,
            unitPriceReais: 'R$ 3,40',
            detectedPriceFromTag: true,
          }),
        ),
      ),
    );

    const learned = new Map<string, CategoryId>([['creme de leite', 'outros']]);
    const draft = await identifySingleProductFromImage('AIzaTest', 'DDDD', 'image/png', learned);
    expect(draft.categoryId).toBe('outros');
    expect(draft.unitPriceCentavos).toBe(340);
    expect(draft.quantity).toBe(2);

    await expect(
      identifySingleProductFromImage('AIzaTest', '   ', 'image/jpeg'),
    ).rejects.toThrow('Imagem inválida ou vazia');
  });
});
