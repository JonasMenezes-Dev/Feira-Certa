import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CategoryId } from '../../domain/types';
import {
  analyzeRaioXWithAi,
  clearStoredGeminiKey,
  extractItemsFromImage,
  generateSmartListFromPrompt,
  getStoredGeminiKey,
  hasGeminiApiKey,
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
});
