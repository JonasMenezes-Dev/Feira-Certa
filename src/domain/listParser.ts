import { calculateItemTotalCentavos, parseBRLToCentavos } from './money';
import type {
  CategoryId,
  Centavos,
  Grams,
  ParsedListItem,
  ParseListResult,
} from './types';

// ---------- Normalização & Dicionários PT-BR ----------

const TYPO_REPLACEMENTS: readonly (readonly [RegExp, string])[] = [
  [/\bdetegente\b/gi, 'detergente'],
  [/\bdetergenti\b/gi, 'detergente'],
  [/\bmusarela\b/gi, 'mussarela'],
  [/\bmuzarela\b/gi, 'mussarela'],
  [/\bmucarela\b/gi, 'mussarela'],
  [/\bfeijao\b/gi, 'feijão'],
  [/\bacucar\b/gi, 'açúcar'],
  [/\bcafe\b/gi, 'café'],
  [/\boleo\b/gi, 'óleo'],
  [/\bpao\b/gi, 'pão'],
  [/\bsabao\b/gi, 'sabão'],
  [/\bmacarrao\b/gi, 'macarrão'],
  [/\bagua\b/gi, 'água'],
  [/\blimao\b/gi, 'limão'],
  [/\bmamao\b/gi, 'mamão'],
  [/\bmaca\b/gi, 'maçã'],
  [/\brequeijao\b/gi, 'requeijão'],
  [/\biogurte\b/gi, 'iogurte'],
  [/\bshampo\b/gi, 'shampoo'],
  [/\bxampu\b/gi, 'shampoo'],
  [/\blinguica\b/gi, 'linguiça'],
  [/\bsalsicha\b/gi, 'salsicha'],
  [/\bpapel higienico\b/gi, 'papel higiênico'],
  [/\bagua sanitaria\b/gi, 'água sanitária'],
];

const GREETING_NOISE_PATTERNS: readonly RegExp[] = [
  /^(bom dia|boa tarde|boa noite|oi+|ol[aá]|fala|e a[ií]|obrigad[oa]|valeu|beijos?|bjs|tchau)\b/i,
  /^(lista(\s+de\s+compras)?|compras(\s+do\s+m[eê]s)?|supermercado|mercado)\s*:?$/i,
];

const SECTION_HEADER_MAP: readonly (readonly [RegExp, CategoryId])[] = [
  [/^(a[cç]ougue|carnes?|prote[ií]nas?)\s*:?$/i, 'acougue'],
  [/^(mercearia|despensa|gr[aã]os|b[aá]sicos)\s*:?$/i, 'mercearia'],
  [/^(hortifruti|frutas|verduras|legumes|feira)\s*:?$/i, 'hortifruti'],
  [/^(latic[ií]nios|frios|leite e derivados)\s*:?$/i, 'laticinios'],
  [/^(padaria|matinais|caf[eé] da manh[aã]|p[aã]es)\s*:?$/i, 'padaria'],
  [/^(bebidas?)\s*:?$/i, 'bebidas'],
  [/^(limpeza|casa|produtos de limpeza)\s*:?$/i, 'limpeza'],
  [/^(higiene|higiene pessoal|banheiro)\s*:?$/i, 'higiene'],
  [/^(outros|extras)\s*:?$/i, 'outros'],
];

const EMOJI_CATEGORY_HINTS: readonly (readonly [RegExp, CategoryId])[] = [
  [/[🥩🍗🍖🥓🐟🥚]/u, 'acougue'],
  [/[🍅🥔🍌🍎🍊🥬🥕🧅🧄🥦🍇🍓🍉🍋]/u, 'hortifruti'],
  [/[🥛🧀🧈]/u, 'laticinios'],
  [/[🍞🥐🥖🥞]/u, 'padaria'],
  [/[🥤🧃🍺🍷☕💧]/u, 'bebidas'],
  [/[🧼🧽🧹🧺]/u, 'limpeza'],
  [/[🧻🪥🧴🪒]/u, 'higiene'],
  [/[🍚🍝🥫🧂]/u, 'mercearia'],
];

/** Expressões compostas avaliadas ANTES de palavras isoladas (Seção 6, estágio 6). */
const COMPOUND_CATEGORY_RULES: readonly (readonly [string, CategoryId])[] = [
  ['creme de leite', 'laticinios'],
  ['leite condensado', 'mercearia'],
  ['leite de coco', 'mercearia'],
  ['peito de peru', 'laticinios'],
  ['peito de frango', 'acougue'],
  ['coxa de frango', 'acougue'],
  ['file de frango', 'acougue'],
  ['carne moida', 'acougue'],
  ['carne seca', 'acougue'],
  ['agua sanitaria', 'limpeza'],
  ['sabao em po', 'limpeza'],
  ['sabao liquido', 'limpeza'],
  ['papel higienico', 'higiene'],
  ['papel toalha', 'limpeza'],
  ['creme dental', 'higiene'],
  ['pasta de dente', 'higiene'],
  ['fio dental', 'higiene'],
  ['escova de dente', 'higiene'],
  ['pao de queijo', 'padaria'],
  ['pao de forma', 'padaria'],
  ['pao frances', 'padaria'],
  ['molho de tomate', 'mercearia'],
  ['extrato de tomate', 'mercearia'],
  ['oleo de soja', 'mercearia'],
  ['azeite de oliva', 'mercearia'],
  ['farinha de trigo', 'mercearia'],
  ['queijo mussarela', 'laticinios'],
  ['queijo prato', 'laticinios'],
  ['queijo minas', 'laticinios'],
  ['queijo ralado', 'laticinios'],
  ['agua mineral', 'bebidas'],
  ['agua com gas', 'bebidas'],
  ['suco de', 'bebidas'],
  ['cha mate', 'bebidas'],
  ['saco de lixo', 'limpeza'],
  ['esponja de aco', 'limpeza'],
  ['bombril', 'limpeza'],
];

const KEYWORD_CATEGORY_RULES: readonly (readonly [CategoryId, readonly string[]])[] = [
  [
    'acougue',
    [
      'patinho', 'picanha', 'alcatra', 'acem', 'musculo', 'paleta', 'coxao',
      'contrafile', 'maminha', 'fraldinha', 'costela', 'cupim', 'lagarto',
      'frango', 'sobrecoxa', 'asa', 'salsicha', 'linguica', 'bacon', 'calabresa',
      'lombo', 'bisteca', 'pernil', 'porco', 'suino', 'peixe', 'tilapia',
      'salmao', 'merluza', 'sardinha', 'ovo', 'ovos', 'carne', 'bife', 'hamburguer',
    ],
  ],
  [
    'laticinios',
    [
      'leite', 'mussarela', 'queijo', 'requeijao', 'manteiga', 'margarina',
      'iogurte', 'presunto', 'mortadela', 'salame', 'ricota', 'nata',
      'chantilly', 'danone', 'yakult', 'coalhada', 'cheddar', 'parmesao',
    ],
  ],
  [
    'padaria',
    [
      'pao', 'aveia', 'achocolatado', 'toddy', 'nescau', 'granola', 'cereal',
      'sucrilhos', 'bolo', 'torrada', 'bisnaguinha', 'biscoito', 'bolacha',
      'croissant', 'sonho', 'brioche', 'tapioca', 'cuscuz', 'geleia', 'mel',
    ],
  ],
  [
    'mercearia',
    [
      'arroz', 'feijao', 'macarrao', 'espaguete', 'cafe', 'acucar', 'oleo',
      'azeite', 'sal', 'farinha', 'fuba', 'amido', 'maizena', 'vinagre',
      'tempero', 'caldo', 'shoyu', 'ketchup', 'mostarda', 'maionese', 'atum',
      'milho', 'ervilha', 'azeitona', 'palmito', 'fermento', 'pipoca',
      'lentilha', 'grao de bico', 'chocolate', 'cacau', 'gelatina', 'pudim',
      'miojo', 'molho', 'extrato',
    ],
  ],
  [
    'hortifruti',
    [
      'tomate', 'batata', 'cebola', 'alho', 'cenoura', 'beterraba', 'chuchu',
      'abobrinha', 'abobora', 'pepino', 'pimentao', 'alface', 'rucula', 'couve',
      'repolho', 'brocolis', 'espinafre', 'cheiro verde', 'coentro', 'salsinha',
      'cebolinha', 'banana', 'maca', 'laranja', 'limao', 'mamao', 'melancia',
      'melao', 'uva', 'morango', 'abacaxi', 'manga', 'pera', 'kiwi', 'abacate',
      'goiaba', 'tangerina', 'mexerica', 'mandioca', 'inhame', 'quiabo', 'vagem',
    ],
  ],
  [
    'bebidas',
    [
      'refrigerante', 'coca', 'guarana', 'fanta', 'sprite', 'pepsi', 'suco',
      'cerveja', 'vinho', 'agua', 'energetico', 'isotonico', 'gatorade',
      'cha', 'h2oh', 'schweppes', 'tonica', 'kombucha',
    ],
  ],
  [
    'limpeza',
    [
      'detergente', 'sabao', 'amaciante', 'desinfetante', 'alvejante',
      'cloro', 'candida', 'multiuso', 'veja', 'esponja', 'bucha', 'vassoura',
      'rodo', 'pano', 'flanela', 'limpa vidro', 'lustra moveis', 'inseticida',
      'naftalina', 'alcool', 'papel aluminio', 'filme pvc', 'guardanapo',
      'saco lixo', 'desengordurante', 'saponaceo',
    ],
  ],
  [
    'higiene',
    [
      'sabonete', 'shampoo', 'condicionador', 'desodorante', 'absorvente',
      'fralda', 'algodao', 'cotonete', 'lenco umedecido', 'barbear',
      'gilete', 'prestobarba', 'hidratante', 'protetor solar', 'enxaguante',
      'listerine', 'escova', 'pente', 'perfume', 'talco', 'acetona',
    ],
  ],
];

const PACKAGED_PRODUCT_HINTS: readonly string[] = [
  'arroz', 'feijao', 'cafe', 'acucar', 'oleo', 'azeite', 'leite',
  'creme de leite', 'leite condensado', 'detergente', 'sabao', 'amaciante',
  'macarrao', 'farinha', 'sal', 'achocolatado', 'aveia', 'biscoito',
  'bolacha', 'papel higienico', 'creme dental', 'shampoo', 'condicionador',
  'sabonete', 'refrigerante', 'suco', 'agua', 'manteiga', 'margarina',
  'requeijao', 'iogurte', 'pao de forma', 'molho', 'extrato', 'ovos',
  'desinfetante', 'alvejante', 'agua sanitaria',
];

const WEIGHABLE_PRODUCT_HINTS: readonly string[] = [
  'patinho', 'picanha', 'alcatra', 'acem', 'musculo', 'paleta', 'coxao',
  'contrafile', 'maminha', 'fraldinha', 'costela', 'cupim', 'lagarto',
  'carne', 'bife', 'frango', 'peito de frango', 'coxa', 'sobrecoxa',
  'lombo', 'bisteca', 'pernil', 'linguica', 'bacon', 'peixe', 'tilapia',
  'salmao', 'mussarela', 'presunto', 'mortadela', 'peito de peru', 'queijo',
  'tomate', 'batata', 'cebola', 'alho', 'cenoura', 'banana', 'maca',
  'laranja', 'limao', 'mamao', 'uva', 'abobora', 'mandioca', 'beterraba',
  'pimentao', 'pepino', 'chuchu', 'churrasco',
];

const PACKAGE_NOUN_REGEX =
  /\b(pacotes?|pcts?|caixas?|cx|latas?|fardos?|garrafas?|potes?|frascos?|sacos?|bandejas?|d[uú]zias?|dz|unid(?:ades?)?|un\.?)\b/i;

export function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function normalizeItemName(text: string): string {
  return stripAccents(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function capitalizeFirst(text: string): string {
  if (!text) return '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function applyTypoFixes(text: string): string {
  let result = text;
  for (const [pattern, replacement] of TYPO_REPLACEMENTS) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

function detectSectionHeader(line: string): CategoryId | null {
  const cleaned = line.replace(/^[\p{Emoji}\s*#_-]+/u, '').trim();
  for (const [pattern, catId] of SECTION_HEADER_MAP) {
    if (pattern.test(cleaned)) return catId;
  }
  return null;
}

function detectEmojiHint(line: string): CategoryId | null {
  for (const [pattern, catId] of EMOJI_CATEGORY_HINTS) {
    if (pattern.test(line)) return catId;
  }
  return null;
}

function splitSegmentSafely(line: string): string[] {
  // Protege vírgula decimal ("3,40", "1,5kg"), mas separa após preço com 2 decimais ("4,89, 2x café")
  return line
    .split(/\s*;\s*|(?<!\d),\s*|\s*,(?!\d)|(?<=\d,\d{2}),\s*/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function classifyItem(
  normalizedName: string,
  userHistoryCategories?: Readonly<Record<string, CategoryId>>,
  hintCategory?: CategoryId | null,
): { categoryId: CategoryId; confidence: 'high' | 'medium' | 'low' } {
  // 1. Expressões compostas
  for (const [phrase, catId] of COMPOUND_CATEGORY_RULES) {
    if (normalizedName.includes(phrase)) {
      return { categoryId: catId, confidence: 'high' };
    }
  }

  // 2. Palavras-chave / radicais
  const tokens = normalizedName.split(' ');
  for (const [catId, keywords] of KEYWORD_CATEGORY_RULES) {
    for (const kw of keywords) {
      if (kw.includes(' ')) {
        if (normalizedName.includes(kw)) {
          return { categoryId: catId, confidence: 'high' };
        }
      } else if (tokens.includes(kw) || tokens.some((t) => t.startsWith(kw) && t.length <= kw.length + 2)) {
        return { categoryId: catId, confidence: 'high' };
      }
    }
  }

  // 3. Histórico local do usuário
  if (userHistoryCategories && userHistoryCategories[normalizedName]) {
    return { categoryId: userHistoryCategories[normalizedName], confidence: 'medium' };
  }

  // 4. Hint de seção ou emoji
  if (hintCategory) {
    return { categoryId: hintCategory, confidence: 'medium' };
  }

  // 5. Fallback
  return { categoryId: 'outros', confidence: 'low' };
}

function parseWeightToGrams(numStr: string, unit: string): Grams | null {
  const normalizedNum = numStr.replace(',', '.');
  const match = /^(\d+)(?:\.(\d{1,3}))?$/.exec(normalizedNum);
  if (!match) return null;
  const intPart = Number.parseInt(match[1] ?? '0', 10);
  const decPart = match[2] ?? '';

  if (unit.toLowerCase() === 'kg' || unit.toLowerCase() === 'k' || unit.toLowerCase() === 'quilo' || unit.toLowerCase() === 'quilos') {
    const padded = decPart.padEnd(3, '0');
    const grams = intPart * 1000 + Number.parseInt(padded, 10);
    return grams > 0 && grams <= 100_000 ? grams : null;
  }
  // gramas
  if (decPart.length > 0) return null;
  return intPart > 0 && intPart <= 100_000 ? intPart : null;
}

function isPackagedProduct(normalized: string, rawSegment: string): boolean {
  if (PACKAGE_NOUN_REGEX.test(rawSegment)) return true;
  for (const hint of PACKAGED_PRODUCT_HINTS) {
    if (normalized.includes(hint)) return true;
  }
  return false;
}

function isWeighableProduct(normalized: string, categoryId: CategoryId): boolean {
  if (categoryId === 'acougue' || categoryId === 'hortifruti') {
    // Ovos são vendidos por unidade/dúzia, não por peso
    if (normalized.includes('ovo')) return false;
    return true;
  }
  for (const hint of WEIGHABLE_PRODUCT_HINTS) {
    if (normalized.includes(hint)) return true;
  }
  return false;
}

export interface ParseListOptions {
  readonly existingDedupeKeys?: ReadonlySet<string>;
  readonly userHistoryCategories?: Readonly<Record<string, CategoryId>>;
}

/**
 * Parser determinístico de 7 estágios para listas coladas do WhatsApp (100% offline).
 */
export function parseWhatsAppList(
  rawText: string,
  options?: ParseListOptions,
): ParseListResult {
  const existingKeys = options?.existingDedupeKeys ?? new Set<string>();
  const seenBatchKeys = new Set<string>();
  const items: ParsedListItem[] = [];
  const ignoredLines: string[] = [];

  // Estágio 1: Normalização Unicode e limpeza de invisíveis
  const normalizedText = rawText
    .normalize('NFC')
    .replace(/[\u200B-\u200F\uFEFF]/g, '');

  const rawLines = normalizedText.split(/\r?\n/);
  let currentSectionHint: CategoryId | null = null;

  for (const rawLine of rawLines) {
    // Remove prefixo de encaminhamento do WhatsApp: "[09:15, 04/04/2026] Mãe: " ou "04/04/2026 09:15 - Mãe: "
    const withoutWaPrefix = rawLine
      .replace(/^\[?\d{1,2}[:/]\d{2}(?:,\s*\d{1,2}\/\d{1,2}\/\d{2,4})?\]?\s*[^:]{1,40}:\s*/i, '')
      .replace(/^\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}\s*-\s*[^:]{1,40}:\s*/i, '')
      .trim();

    if (!withoutWaPrefix) continue;

    // Cabeçalho de seção?
    const headerCat = detectSectionHeader(withoutWaPrefix);
    if (headerCat) {
      currentSectionHint = headerCat;
      continue;
    }

    const segments = splitSegmentSafely(withoutWaPrefix);
    for (const segment of segments) {
      const emojiHint = detectEmojiHint(segment);

      // Estágio 2: Limpeza de bullets, checkboxes, emojis e ruído
      let working = segment
        .replace(/^[\s\-*•●◦▪▫▸▹➤►✔✓☑☐]+/u, '')
        .replace(/^\[\s*[xX ]?\s*\]\s*/, '')
        .replace(/^\d{1,2}[.)]\s+/, '')
        .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (!working || working.length < 2) {
        ignoredLines.push(segment);
        continue;
      }

      if (GREETING_NOISE_PATTERNS.some((rx) => rx.test(working))) {
        ignoredLines.push(segment);
        continue;
      }

      // Estágio 3: Extração de preço (zero float)
      let unitPriceCentavos: Centavos | null = null;
      let pricePerKgExplicit = false;

      // 3a) "R$ 79,90/kg" ou "R$ 3,40" ou "a 3,40" ou "@ 4,50"
      const explicitPriceRx =
        /(?:(?:R\$|@|\ba)\s*)(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}|\d+\.\d{2})(\s*\/\s*kg|\s+o\s+kg|\s+por\s+kg)?/i;
      const explicitMatch = explicitPriceRx.exec(working);
      if (explicitMatch && explicitMatch[1]) {
        try {
          unitPriceCentavos = parseBRLToCentavos(explicitMatch[1]);
          pricePerKgExplicit = Boolean(explicitMatch[2]);
          working = (
            working.slice(0, explicitMatch.index) +
            ' ' +
            working.slice(explicitMatch.index + explicitMatch[0].length)
          )
            .replace(/\s+/g, ' ')
            .trim();
        } catch {
          unitPriceCentavos = null;
        }
      } else {
        // 3b) Preço solto no fim da linha: "creme de leite 3,40"
        const trailingPriceRx = /\s+(\d{1,4},\d{2})(\s*\/\s*kg)?$/i;
        const trailingMatch = trailingPriceRx.exec(working);
        if (trailingMatch && trailingMatch[1]) {
          try {
            unitPriceCentavos = parseBRLToCentavos(trailingMatch[1]);
            pricePerKgExplicit = Boolean(trailingMatch[2]);
            working = working.slice(0, trailingMatch.index).trim();
          } catch {
            unitPriceCentavos = null;
          }
        }
      }

      // Estágio 4: Extração de quantidade e peso/embalagem
      let quantity = 1;
      let extractedMeasure: { raw: string; grams: Grams; label: string } | null = null;

      // 4a) Quantidade entre parênteses no final: "arroz 5kg (2)" ou "(2x)"
      const parenQtyRx = /\(\s*(\d{1,3})\s*x?\s*\)\s*$/i;
      const parenQtyMatch = parenQtyRx.exec(working);
      if (parenQtyMatch && parenQtyMatch[1]) {
        const parsedQ = Number.parseInt(parenQtyMatch[1], 10);
        if (parsedQ >= 1 && parsedQ <= 999) {
          quantity = parsedQ;
          working = working.slice(0, parenQtyMatch.index).trim();
        }
      }

      // 4b) Quantidade no início: "2x creme de leite", "2 x leite", "3 detegente"
      const leadQtyRx = /^(\d{1,3})\s*(?:x\s+|\s+(?!kg\b|g\b|gr\b|ml\b|l\b|lt\b))/i;
      const leadQtyMatch = leadQtyRx.exec(working);
      if (leadQtyMatch && leadQtyMatch[1]) {
        const parsedQ = Number.parseInt(leadQtyMatch[1], 10);
        if (parsedQ >= 1 && parsedQ <= 999) {
          quantity = parsedQ;
          working = working.slice(leadQtyMatch[0].length).trim();
        }
      }

      // 4c) Peso/volume em qualquer posição: "1,5kg", "500g", "5kg", "1,2 kg", "200g", "2L", "900ml"
      const weightRx = /(?:^|\s)(\d+(?:[.,]\d{1,3})?)\s*(kg|g|gr)\b/i;
      const weightMatch = weightRx.exec(working);
      if (weightMatch && weightMatch[1] && weightMatch[2]) {
        const unitRaw = weightMatch[2].toLowerCase() === 'gr' ? 'g' : weightMatch[2].toLowerCase();
        const grams = parseWeightToGrams(weightMatch[1], unitRaw);
        if (grams !== null) {
          extractedMeasure = {
            raw: weightMatch[0].trim(),
            grams,
            label: `${weightMatch[1].replace('.', ',')}${unitRaw}`,
          };
          working = (
            working.slice(0, weightMatch.index) +
            ' ' +
            working.slice(weightMatch.index + weightMatch[0].length)
          )
            .replace(/\s+/g, ' ')
            .trim();
        }
      }

      // Volume (L / ml) mantido como packageLabel quando presente
      let volumeLabel: string | null = null;
      const volRx = /(?:^|\s)(\d+(?:[.,]\d{1,2})?)\s*(ml|l|lt|litros?)\b/i;
      const volMatch = volRx.exec(working);
      if (volMatch && volMatch[1] && volMatch[2]) {
        const u = volMatch[2].toLowerCase().startsWith('ml') ? 'ml' : 'L';
        volumeLabel = `${volMatch[1].replace('.', ',')}${u}`;
        working = (
          working.slice(0, volMatch.index) +
          ' ' +
          working.slice(volMatch.index + volMatch[0].length)
        )
          .replace(/\s+/g, ' ')
          .trim();
      }

      // Remove preposições soltas nas bordas ("de patinho" -> "patinho")
      working = working
        .replace(/^(de|da|do|das|dos|uns|umas|um|uma)\s+/i, '')
        .replace(/\s+(de|da|do|a|por)$/i, '')
        .replace(/[-–—,:;]+$/g, '')
        .trim();

      if (!working) {
        ignoredLines.push(segment);
        continue;
      }

      // Estágio 5: Normalização e correção de typos
      const fixedName = capitalizeFirst(applyTypoFixes(working));
      const normalizedName = normalizeItemName(fixedName);

      if (!normalizedName) {
        ignoredLines.push(segment);
        continue;
      }

      // Estágio 6: Auto-categorização
      const { categoryId, confidence } = classifyItem(
        normalizedName,
        options?.userHistoryCategories,
        emojiHint ?? currentSectionHint,
      );

      // Desambiguação final Embalagem (unit + packageLabel) vs. Granel (weight + weightGrams)
      let pricingType: 'unit' | 'weight' = 'unit';
      let weightGrams: Grams | null = null;
      let packageLabel: string | null = volumeLabel;

      if (extractedMeasure) {
        const packaged = isPackagedProduct(normalizedName, segment);
        const weighable = isWeighableProduct(normalizedName, categoryId);

        if (weighable && !packaged && quantity === 1) {
          pricingType = 'weight';
          weightGrams = extractedMeasure.grams;
        } else {
          pricingType = 'unit';
          packageLabel = extractedMeasure.label;
        }
      }

      // Calcula total estimado se preço foi informado
      let estimatedTotalCentavos: Centavos | null = null;
      if (unitPriceCentavos !== null) {
        if (pricingType === 'weight' && weightGrams !== null) {
          estimatedTotalCentavos = calculateItemTotalCentavos({
            pricingType: 'weight',
            weightGrams,
            unitPriceCentavos,
          });
        } else {
          estimatedTotalCentavos = calculateItemTotalCentavos({
            pricingType: 'unit',
            quantity,
            unitPriceCentavos,
          });
        }
      }

      const priceNeedsConfirmation =
        pricingType === 'weight' &&
        unitPriceCentavos !== null &&
        !pricePerKgExplicit;

      // Estágio 7: Deduplicação
      const dedupeKey = `${normalizedName}::${packageLabel ?? ''}`;
      let isDuplicate = false;
      let duplicateSource: 'batch' | 'session' | null = null;

      if (existingKeys.has(dedupeKey)) {
        isDuplicate = true;
        duplicateSource = 'session';
      } else if (seenBatchKeys.has(dedupeKey)) {
        isDuplicate = true;
        duplicateSource = 'batch';
      } else {
        seenBatchKeys.add(dedupeKey);
      }

      items.push({
        rawInput: segment,
        name: fixedName,
        normalizedName,
        packageLabel,
        categoryId,
        confidence,
        pricingType,
        quantity: pricingType === 'weight' ? 1 : quantity,
        weightGrams,
        unitPriceCentavos,
        estimatedTotalCentavos,
        priceNeedsConfirmation,
        dedupeKey,
        isDuplicate,
        duplicateSource,
      });
    }
  }

  return { items, ignoredLines };
}
