import { normalizeCategoryId } from './categories';
import { classifyProduct } from './categorizer';
import type { CategoryId, Centavos, PriceHistoryEntry } from './types';

export interface ProductSuggestion {
  name: string;
  normalizedName: string;
  categoryId: CategoryId;
  lastPriceCentavos: Centavos | null;
  pricingType: 'unit' | 'weight';
  fromHistory: boolean;
}

interface CatalogSeed {
  readonly name: string;
  readonly categoryId: CategoryId;
  readonly pricingType: 'unit' | 'weight';
}

interface IndexedCatalogItem extends CatalogSeed {
  readonly normalizedName: string;
}

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normalizeQueryText(text: string): string {
  return stripAccents(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Catálogo curado 100% offline com ~130 produtos brasileiros mais comprados no supermercado,
 * cobrindo todas as 6 categorias canônicas do Feira Certa.
 */
const CURATED_CATALOG_SEEDS: readonly CatalogSeed[] = [
  // Açougue & Proteínas (19)
  { name: 'Patinho', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Acém', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Alcatra', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Contrafilé', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Picanha', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Coxão mole', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Músculo', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Carne moída', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Costela bovina', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Peito de frango', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Filé de frango', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Coxa e sobrecoxa', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Linguiça toscana', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Linguiça calabresa', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Bacon', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Bisteca suína', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Tilápia', categoryId: 'acougue', pricingType: 'weight' },
  { name: 'Ovos 30un', categoryId: 'acougue', pricingType: 'unit' },
  { name: 'Ovos 12un', categoryId: 'acougue', pricingType: 'unit' },

  // Geral & Extras — Despensa básica (29)
  { name: 'Arroz 5kg', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Arroz 1kg', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Feijão carioca 1kg', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Feijão preto 1kg', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Macarrão espaguete 500g', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Macarrão parafuso 500g', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Café 500g', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Açúcar 1kg', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Açúcar 5kg', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Óleo de soja', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Azeite de oliva', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Sal 1kg', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Farinha de trigo 1kg', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Farinha de mandioca', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Fubá', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Molho de tomate', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Extrato de tomate', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Leite condensado', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Leite em pó', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Milho verde', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Ervilha', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Atum em lata', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Sardinha em lata', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Maionese', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Ketchup', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Biscoito água e sal', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Biscoito recheado', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Chocolate', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Vinagre', categoryId: 'outros', pricingType: 'unit' },

  // Hortifruti (24)
  { name: 'Tomate', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Banana', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Cebola', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Alho', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Batata', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Batata doce', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Cenoura', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Alface', categoryId: 'hortifruti', pricingType: 'unit' },
  { name: 'Couve', categoryId: 'hortifruti', pricingType: 'unit' },
  { name: 'Brócolis', categoryId: 'hortifruti', pricingType: 'unit' },
  { name: 'Abobrinha', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Chuchu', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Pepino', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Pimentão', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Mandioca', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Beterraba', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Maçã', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Laranja', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Limão', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Mamão', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Melancia', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Uva', categoryId: 'hortifruti', pricingType: 'weight' },
  { name: 'Morango', categoryId: 'hortifruti', pricingType: 'unit' },
  { name: 'Cheiro verde', categoryId: 'hortifruti', pricingType: 'unit' },

  // Laticínios & Frios (16)
  { name: 'Creme de leite', categoryId: 'laticinios', pricingType: 'unit' },
  { name: 'Leite integral', categoryId: 'laticinios', pricingType: 'unit' },
  { name: 'Leite desnatado', categoryId: 'laticinios', pricingType: 'unit' },
  { name: 'Queijo mussarela', categoryId: 'laticinios', pricingType: 'weight' },
  { name: 'Queijo prato', categoryId: 'laticinios', pricingType: 'weight' },
  { name: 'Queijo minas', categoryId: 'laticinios', pricingType: 'weight' },
  { name: 'Queijo ralado', categoryId: 'laticinios', pricingType: 'unit' },
  { name: 'Presunto', categoryId: 'laticinios', pricingType: 'weight' },
  { name: 'Mortadela', categoryId: 'laticinios', pricingType: 'weight' },
  { name: 'Peito de peru', categoryId: 'laticinios', pricingType: 'weight' },
  { name: 'Manteiga', categoryId: 'laticinios', pricingType: 'unit' },
  { name: 'Margarina', categoryId: 'laticinios', pricingType: 'unit' },
  { name: 'Requeijão', categoryId: 'laticinios', pricingType: 'unit' },
  { name: 'Iogurte natural', categoryId: 'laticinios', pricingType: 'unit' },
  { name: 'Iogurte bandeja', categoryId: 'laticinios', pricingType: 'unit' },
  { name: 'Leite fermentado', categoryId: 'laticinios', pricingType: 'unit' },

  // Geral & Extras — Pães, matinais e bebidas (20)
  { name: 'Pão francês', categoryId: 'outros', pricingType: 'weight' },
  { name: 'Pão de forma', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Pão integral', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Pão de queijo', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Bisnaguinha', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Torrada', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Bolo', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Aveia', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Achocolatado', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Granola', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Refrigerante 2L', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Coca-Cola 2L', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Guaraná 2L', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Água mineral 1,5L', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Água com gás', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Suco integral 1L', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Suco de caixinha', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Água de coco', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Cerveja lata', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Chá gelado', categoryId: 'outros', pricingType: 'unit' },

  // Limpeza & Casa (14)
  { name: 'Detergente', categoryId: 'limpeza', pricingType: 'unit' },
  { name: 'Sabão em pó', categoryId: 'limpeza', pricingType: 'unit' },
  { name: 'Sabão líquido', categoryId: 'limpeza', pricingType: 'unit' },
  { name: 'Sabão em barra', categoryId: 'limpeza', pricingType: 'unit' },
  { name: 'Amaciante', categoryId: 'limpeza', pricingType: 'unit' },
  { name: 'Água sanitária', categoryId: 'limpeza', pricingType: 'unit' },
  { name: 'Desinfetante', categoryId: 'limpeza', pricingType: 'unit' },
  { name: 'Limpador multiuso', categoryId: 'limpeza', pricingType: 'unit' },
  { name: 'Esponja de louça', categoryId: 'limpeza', pricingType: 'unit' },
  { name: 'Palha de aço', categoryId: 'limpeza', pricingType: 'unit' },
  { name: 'Saco de lixo', categoryId: 'limpeza', pricingType: 'unit' },
  { name: 'Papel toalha', categoryId: 'limpeza', pricingType: 'unit' },
  { name: 'Papel alumínio', categoryId: 'limpeza', pricingType: 'unit' },
  { name: 'Filme PVC', categoryId: 'limpeza', pricingType: 'unit' },

  // Higiene Pessoal (12)
  { name: 'Papel higiênico', categoryId: 'higiene', pricingType: 'unit' },
  { name: 'Sabonete', categoryId: 'higiene', pricingType: 'unit' },
  { name: 'Sabonete líquido', categoryId: 'higiene', pricingType: 'unit' },
  { name: 'Shampoo', categoryId: 'higiene', pricingType: 'unit' },
  { name: 'Condicionador', categoryId: 'higiene', pricingType: 'unit' },
  { name: 'Creme dental', categoryId: 'higiene', pricingType: 'unit' },
  { name: 'Escova de dente', categoryId: 'higiene', pricingType: 'unit' },
  { name: 'Fio dental', categoryId: 'higiene', pricingType: 'unit' },
  { name: 'Desodorante', categoryId: 'higiene', pricingType: 'unit' },
  { name: 'Absorvente', categoryId: 'higiene', pricingType: 'unit' },
  { name: 'Algodão', categoryId: 'higiene', pricingType: 'unit' },
  { name: 'Fralda descartável', categoryId: 'higiene', pricingType: 'unit' },

  // Outros & Extras (5)
  { name: 'Carvão 3kg', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Gelo', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Ração para cachorro', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Ração para gato', categoryId: 'outros', pricingType: 'unit' },
  { name: 'Pilhas', categoryId: 'outros', pricingType: 'unit' },
];

const INDEXED_CATALOG: readonly IndexedCatalogItem[] = CURATED_CATALOG_SEEDS.map((item) => ({
  ...item,
  normalizedName: normalizeQueryText(item.name),
}));

interface ScoredCandidate {
  readonly suggestion: ProductSuggestion;
  readonly matchTier: number; // 0 = exato, 1 = prefixo, 2 = início de palavra, 3 = substring
  readonly recordedAt: number;
}

function computeMatchTier(normalizedName: string, normalizedQuery: string): number | null {
  if (normalizedName === normalizedQuery) return 0;
  if (normalizedName.startsWith(normalizedQuery)) return 1;
  if (normalizedName.includes(` ${normalizedQuery}`)) return 2;
  if (normalizedName.includes(normalizedQuery)) return 3;
  return null;
}

function resolveCategory(
  name: string,
  fallbackCategory: CategoryId,
  learnedMap?: ReadonlyMap<string, CategoryId>,
): CategoryId {
  if (!learnedMap || learnedMap.size === 0) return fallbackCategory;
  const classified = classifyProduct(name, learnedMap);
  return classified.source === 'learned' ? classified.categoryId : fallbackCategory;
}

export function suggestProducts(
  query: string,
  priceHistory: readonly PriceHistoryEntry[],
  learnedMap?: ReadonlyMap<string, CategoryId>,
  limit = 8,
): ProductSuggestion[] {
  const normalizedQuery = normalizeQueryText(query);
  if (normalizedQuery.length < 2 || limit <= 0) {
    return [];
  }

  // 1. Indexa o histórico do usuário mantendo o registro mais recente por normalizedName
  const latestByNorm = new Map<string, PriceHistoryEntry>();
  for (const entry of priceHistory) {
    const norm = normalizeQueryText(entry.normalizedName || entry.displayName);
    if (!norm) continue;
    const prev = latestByNorm.get(norm);
    if (!prev || entry.recordedAt > prev.recordedAt) {
      latestByNorm.set(norm, entry);
    }
  }

  const candidates: ScoredCandidate[] = [];
  const seenNormalized = new Set<string>();

  // 2. Avalia histórico do usuário primeiro (dedup por normalizedName)
  for (const [norm, entry] of latestByNorm) {
    const tier = computeMatchTier(norm, normalizedQuery);
    if (tier === null) continue;

    seenNormalized.add(norm);
    const displayName = entry.displayName.trim() || norm;
    candidates.push({
      suggestion: {
        name: displayName,
        normalizedName: norm,
        categoryId: resolveCategory(
          displayName,
          normalizeCategoryId(entry.categoryId),
          learnedMap,
        ),
        lastPriceCentavos:
          Number.isSafeInteger(entry.unitPriceCentavos) && entry.unitPriceCentavos > 0
            ? entry.unitPriceCentavos
            : null,
        pricingType: entry.pricingType,
        fromHistory: true,
      },
      matchTier: tier,
      recordedAt: entry.recordedAt,
    });
  }

  // 3. Mescla com catálogo curado offline (sem duplicar itens já vindos do histórico)
  for (const item of INDEXED_CATALOG) {
    if (seenNormalized.has(item.normalizedName)) continue;
    const tier = computeMatchTier(item.normalizedName, normalizedQuery);
    if (tier === null) continue;

    seenNormalized.add(item.normalizedName);
    candidates.push({
      suggestion: {
        name: item.name,
        normalizedName: item.normalizedName,
        categoryId: resolveCategory(item.name, item.categoryId, learnedMap),
        lastPriceCentavos: null,
        pricingType: item.pricingType,
        fromHistory: false,
      },
      matchTier: tier,
      recordedAt: 0,
    });
  }

  // 4. Ordena: prefixo > substring; dentro do mesmo grupo de match, histórico > catálogo > mais recente > nome
  candidates.sort((a, b) => {
    const aIsPrefix = a.matchTier <= 1 ? 0 : 1;
    const bIsPrefix = b.matchTier <= 1 ? 0 : 1;
    if (aIsPrefix !== bIsPrefix) return aIsPrefix - bIsPrefix;

    if (a.suggestion.fromHistory !== b.suggestion.fromHistory) {
      return a.suggestion.fromHistory ? -1 : 1;
    }

    if (a.matchTier !== b.matchTier) return a.matchTier - b.matchTier;

    if (a.recordedAt !== b.recordedAt) return b.recordedAt - a.recordedAt;

    if (a.suggestion.name.length !== b.suggestion.name.length) {
      return a.suggestion.name.length - b.suggestion.name.length;
    }

    return a.suggestion.name.localeCompare(b.suggestion.name, 'pt-BR');
  });

  return candidates.slice(0, limit).map((c) => c.suggestion);
}
