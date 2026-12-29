import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CategoryId } from '../../domain/types';
import {
  analyzeRaioXWithAi,
  clearStoredGeminiKey,
  extractItemsFromImage,
  generateSmartListFromPrompt,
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

describe('geminiAi.ts — Módulo opcional de IA Gemini 2.5 Flash', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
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

  it('interpreta JSON válido em extractItemsFromImage e sanitiza centavos e categorias', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockGeminiSuccess(
        JSON.stringify({
          items: [
            {
              name: 'Arroz Tio João',
              categoryId: 'mercearia',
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
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const learned = new Map<string, CategoryId>([['creme de leite', 'mercearia']]);
    const items = await extractItemsFromImage(
      'AIzaTest',
      'data:image/jpeg;base64,AAAA',
      'image/jpeg',
      learned,
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl] = fetchMock.mock.calls[0] as [string];
    expect(calledUrl).toContain('gemini-2.5-flash:generateContent?key=AIzaTest');

    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({
      name: 'Arroz Tio João',
      categoryId: 'mercearia',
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
      categoryId: 'mercearia',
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

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockGeminiSuccess(markdownJson)));

    const result = await generateSmartListFromPrompt('AIzaTest', 'Strogonoff', {
      totalBudgetCentavos: 80_000,
      householdSize: 2,
      focusMode: 'equilibrado',
    });

    expect(result.summary).toBe('Lista prática para strogonoff e café da manhã.');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.unitPriceCentavos).toBe(2250);
  });

  it('valida a chave com sucesso via GET /v1beta/models sem gastar tokens', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const status = await testGeminiConnection('AIzaValidKey123');
    expect(status.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain('/v1beta/models?key=AIzaValidKey123');
    expect(init.method).toBe('GET');
  });

  it('faz fallback automático para gemini-2.5-flash-lite se gemini-2.5-flash retornar 429', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: 429, message: 'Quota exceeded' } }), {
          status: 429,
        }),
      )
      .mockResolvedValueOnce(
        mockGeminiSuccess(
          JSON.stringify({
            name: 'Detergente',
            categoryId: 'limpeza',
            pricingType: 'unit',
            quantity: 1,
            weightGrams: null,
            unitPriceReais: 2.5,
            detectedPriceFromTag: true,
          }),
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const draft = await identifySingleProductFromImage('AIzaTest', 'EEEE', 'image/jpeg');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [secondUrl] = fetchMock.mock.calls[1] as [string];
    expect(secondUrl).toContain('gemini-2.5-flash-lite:generateContent');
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
      vi.fn().mockResolvedValue(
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

  it('identifica 1 produto com etiqueta de preço em identifySingleProductFromImage (temperature 0.1)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockGeminiSuccess(
        JSON.stringify({
          name: 'Creme de leite',
          categoryId: 'laticinios',
          pricingType: 'unit',
          quantity: 1,
          weightGrams: null,
          unitPriceReais: 3.49,
          detectedPriceFromTag: true,
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const draft = await identifySingleProductFromImage(
      'AIzaTest',
      'data:image/jpeg;base64,BBBB',
      'image/jpeg',
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsedBody = JSON.parse(String(init.body)) as {
      generationConfig: { temperature: number };
    };
    expect(parsedBody.generationConfig.temperature).toBe(0.1);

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
      vi.fn().mockResolvedValue(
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
      vi.fn().mockResolvedValue(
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

    const learned = new Map<string, CategoryId>([['creme de leite', 'mercearia']]);
    const draft = await identifySingleProductFromImage('AIzaTest', 'DDDD', 'image/png', learned);
    expect(draft.categoryId).toBe('mercearia');
    expect(draft.unitPriceCentavos).toBe(340);
    expect(draft.quantity).toBe(2);

    await expect(
      identifySingleProductFromImage('AIzaTest', '   ', 'image/jpeg'),
    ).rejects.toThrow('Imagem inválida ou vazia');
  });
});
