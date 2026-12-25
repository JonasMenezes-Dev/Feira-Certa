import type { CategoryId } from './types';

export type ClassificationSource = 'learned' | 'rule' | 'fallback';

export interface ClassificationResult {
  readonly categoryId: CategoryId;
  readonly source: ClassificationSource;
}

/**
 * Remove diacríticos/acentos preservando letras ASCII.
 */
function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Normaliza o nome de um produto para uma chave canônica estável:
 * - lowercase
 * - sem acentos
 * - sem preços, quantidades soltas (ex.: "2x", "(3)", "500g", "1,5kg", "2L", "350ml")
 * - sem pontuação
 * - espaços normalizados
 */
export function normalizeProductKey(rawName: string): string {
  if (!rawName) return '';

  let working = stripAccents(rawName).toLowerCase();

  // Remove preços explícitos (ex.: "r$ 12,50", "12,50/kg")
  working = working.replace(/\br\$\s*\d+(?:[.,]\d{1,2})?(?:\s*\/\s*kg)?/g, ' ');
  working = working.replace(/\b\d+,\d{2}(?:\s*\/\s*kg)?\b/g, ' ');

  // Remove quantidades entre parênteses (ex.: "(2)", "(3x)")
  working = working.replace(/\(\s*\d+\s*x?\s*\)/g, ' ');

  // Remove medidas/pesos/volumes colados ou separados (ex.: "1,5kg", "500g", "2l", "350ml", "12un")
  working = working.replace(
    /\b\d+(?:[.,]\d{1,3})?\s*(?:kg|g|gr|mg|ml|lt|l|litros?|unid(?:ades?)?|un|pcts?|pacotes?|cx|caixas?|dz|duzias?)\b/g,
    ' ',
  );

  // Remove multiplicadores iniciais ou soltos (ex.: "2x", "3 x")
  working = working.replace(/\b\d+\s*x\b/g, ' ');
  working = working.replace(/\bx\s*\d+\b/g, ' ');

  // Remove pontuação e caracteres especiais
  working = working.replace(/[^a-z0-9\s]/g, ' ');

  // Remove números isolados (mas preserva códigos colados em letras como "rap10" ou "h2oh")
  working = working.replace(/\b\d+\b/g, ' ');

  // Normaliza espaços
  return working.replace(/\s+/g, ' ').trim();
}

/**
 * Correções de typos e variações ortográficas comuns do português brasileiro
 * aplicadas sobre texto já sem acentos e em lowercase.
 */
const TYPO_NORMALIZATIONS: readonly (readonly [RegExp, string])[] = [
  [/\bdetegente(s)?\b/g, 'detergente$1'],
  [/\bdetergenti(s)?\b/g, 'detergente$1'],
  [/\bmusarela\b/g, 'mussarela'],
  [/\bmuzarela\b/g, 'mussarela'],
  [/\bmucarela\b/g, 'mussarela'],
  [/\bmussarella\b/g, 'mussarela'],
  [/\bxampu(s)?\b/g, 'shampoo$1'],
  [/\bshampo(s)?\b/g, 'shampoo$1'],
  [/\bxampoo(s)?\b/g, 'shampoo$1'],
  [/\byogurte(s)?\b/g, 'iogurte$1'],
  [/\biogute(s)?\b/g, 'iogurte$1'],
  [/\bdownny\b/g, 'downy'],
  [/\bamacianti(s)?\b/g, 'amaciante$1'],
  [/\bsaboneti(s)?\b/g, 'sabonete$1'],
  [/\brequejao\b/g, 'requeijao'],
  [/\bliguica(s)?\b/g, 'linguica$1'],
  [/\bsalsixa(s)?\b/g, 'salsicha$1'],
  [/\bmortandela\b/g, 'mortadela'],
  [/\bgilete(s)?\b/g, 'gillette$1'],
  [/\bcontra\s+file\b/g, 'contrafile'],
  [/\bsemi\s+desnatado\b/g, 'semidesnatado'],
  [/\bcappuccino\b/g, 'capuccino'],
  [/\bbrocolis\b/g, 'brocolis'],
  [/\bsucrilho\b/g, 'sucrilhos'],
];

function normalizeTypos(key: string): string {
  let result = key;
  for (const [pattern, replacement] of TYPO_NORMALIZATIONS) {
    result = result.replace(pattern, replacement);
  }
  return result.replace(/\s+/g, ' ').trim();
}

/**
 * Gera formas singulares candidatas para um token em português.
 */
function singularizeToken(token: string): readonly string[] {
  const candidates = new Set<string>([token]);
  if (token.length <= 3) return [token];

  // pães -> pao
  if (token.endsWith('aes') && token.length >= 4) {
    candidates.add(`${token.slice(0, -3)}ao`);
  }
  // limões, feijões, pimentões, mamões, camarões -> -ao
  if (token.endsWith('oes') && token.length >= 4) {
    candidates.add(`${token.slice(0, -3)}ao`);
  }
  // papéis, pastéis -> -el
  if (token.endsWith('eis') && token.length >= 4) {
    candidates.add(`${token.slice(0, -3)}el`);
  }
  // álcoois -> -ol
  if (token.endsWith('ois') && token.length >= 4) {
    candidates.add(`${token.slice(0, -3)}ol`);
  }
  // barris, funis -> -il
  if (token.endsWith('is') && token.length >= 4) {
    candidates.add(`${token.slice(0, -2)}il`);
  }
  // açúcares, hambúrgueres, colheres -> -es após r/z/n
  if (token.endsWith('es') && token.length > 4) {
    const stem = token.slice(0, -2);
    if (/[rzn]$/.test(stem)) {
      candidates.add(stem);
    }
  }
  // Plural simples terminando em 's' (tomates -> tomate, ovos -> ovo, detergentes -> detergente)
  if (token.endsWith('s') && !token.endsWith('ss')) {
    candidates.add(token.slice(0, -1));
  }

  return Array.from(candidates);
}

/**
 * Normaliza todos os tokens de uma frase para o singular mais provável,
 * permitindo que expressões compostas no plural (ex.: "molhos de tomate",
 * "paes de queijo", "aguas sanitarias") também casem com as regras compostas.
 */
function buildNormalizedForms(text: string): readonly string[] {
  const tokens = text.split(' ').filter(Boolean);
  const singularTokens = tokens.map((t) => {
    const forms = singularizeToken(t);
    return forms[1] ?? t;
  });
  const singularPhrase = singularTokens.join(' ');
  return singularPhrase === text ? [text] : [text, singularPhrase];
}

/**
 * Prioridade 2a — Expressões compostas e pegadinhas do mercado brasileiro.
 * Avaliadas SEMPRE antes das palavras isoladas.
 */
const COMPOUND_RULES: readonly (readonly [string, CategoryId])[] = [
  // Mercearia (pegadinhas que contêm palavras de hortifruti/laticínios/padaria/açougue)
  ['molho de tomate', 'mercearia'],
  ['extrato de tomate', 'mercearia'],
  ['polpa de tomate', 'mercearia'],
  ['passata de tomate', 'mercearia'],
  ['tomate pelado', 'mercearia'],
  ['tomate seco', 'mercearia'],
  ['batata palha', 'mercearia'],
  ['batata chips', 'mercearia'],
  ['milho verde', 'mercearia'],
  ['milho de pipoca', 'mercearia'],
  ['ervilha em lata', 'mercearia'],
  ['ervilha em conserva', 'mercearia'],
  ['leite condensado', 'mercearia'],
  ['leite em po', 'mercearia'],
  ['leite de coco', 'mercearia'],
  ['oleo de soja', 'mercearia'],
  ['oleo de girassol', 'mercearia'],
  ['oleo de canola', 'mercearia'],
  ['oleo de milho', 'mercearia'],
  ['azeite de oliva', 'mercearia'],
  ['lasanha congelada', 'mercearia'],
  ['massa de lasanha', 'mercearia'],
  ['massa de pastel', 'mercearia'],
  ['massa de pizza', 'mercearia'],
  ['farinha de trigo', 'mercearia'],
  ['farinha de mandioca', 'mercearia'],
  ['farinha de rosca', 'mercearia'],
  ['amido de milho', 'mercearia'],
  ['caldo knorr', 'mercearia'],
  ['caldo de galinha', 'mercearia'],
  ['caldo de carne', 'mercearia'],
  ['atum em lata', 'mercearia'],
  ['sardinha em lata', 'mercearia'],
  ['barra de cereal', 'mercearia'],
  ['grao de bico', 'mercearia'],

  // Laticínios & Frios (pegadinhas com "peito" de açougue ou "creme" de higiene)
  ['creme de leite', 'laticinios'],
  ['leite integral', 'laticinios'],
  ['leite desnatado', 'laticinios'],
  ['leite semidesnatado', 'laticinios'],
  ['leite uht', 'laticinios'],
  ['leite caixinha', 'laticinios'],
  ['leite de caixinha', 'laticinios'],
  ['leite fermentado', 'laticinios'],
  ['bebida lactea', 'laticinios'],
  ['cream cheese', 'laticinios'],
  ['queijo mussarela', 'laticinios'],
  ['queijo prato', 'laticinios'],
  ['queijo parmesao', 'laticinios'],
  ['queijo minas', 'laticinios'],
  ['queijo coalho', 'laticinios'],
  ['queijo cheddar', 'laticinios'],
  ['queijo ralado', 'laticinios'],
  ['peito de peru', 'laticinios'],

  // Açougue & Proteínas
  ['carne moida', 'acougue'],
  ['carne seca', 'acougue'],
  ['carne de sol', 'acougue'],
  ['coxao mole', 'acougue'],
  ['coxao duro', 'acougue'],
  ['peito de frango', 'acougue'],
  ['file de frango', 'acougue'],
  ['coxa de frango', 'acougue'],
  ['coracao de frango', 'acougue'],
  ['asa de frango', 'acougue'],
  ['cartela de ovo', 'acougue'],

  // Hortifruti (compostos)
  ['batata doce', 'hortifruti'],
  ['couve flor', 'hortifruti'],
  ['cheiro verde', 'hortifruti'],
  ['coco verde', 'hortifruti'],

  // Padaria & Matinais (pegadinhas com "queijo", "cafe", "granola", "alho")
  ['pao frances', 'padaria'],
  ['pao de forma', 'padaria'],
  ['pao de queijo', 'padaria'],
  ['pao sirio', 'padaria'],
  ['pao integral', 'padaria'],
  ['pao de alho', 'padaria'],
  ['cereal matinal', 'padaria'],
  ['granola matinal', 'padaria'],
  ['cafe soluvel', 'padaria'],
  ['mistura para bolo', 'padaria'],
  ['mistura de bolo', 'padaria'],

  // Limpeza & Casa (pegadinhas com "agua", "papel", "manteiga", "alcool")
  ['agua sanitaria', 'limpeza'],
  ['sabao em po', 'limpeza'],
  ['sabao liquido', 'limpeza'],
  ['sabao em barra', 'limpeza'],
  ['pinho sol', 'limpeza'],
  ['limpa vidro', 'limpeza'],
  ['limpa aluminio', 'limpeza'],
  ['palha de aco', 'limpeza'],
  ['esponja de aco', 'limpeza'],
  ['pano de chao', 'limpeza'],
  ['saco de lixo', 'limpeza'],
  ['saco lixo', 'limpeza'],
  ['papel toalha', 'limpeza'],
  ['papel aluminio', 'limpeza'],
  ['filme pvc', 'limpeza'],
  ['papel manteiga', 'limpeza'],
  ['alcool limpeza', 'limpeza'],
  ['lustre moveis', 'limpeza'],
  ['lustra moveis', 'limpeza'],
  ['pastilha sanitaria', 'limpeza'],

  // Higiene Pessoal (pegadinhas com "papel", "creme", "escova")
  ['papel higienico', 'higiene'],
  ['mascara capilar', 'higiene'],
  ['creme de pentear', 'higiene'],
  ['creme dental', 'higiene'],
  ['pasta de dente', 'higiene'],
  ['oral b', 'higiene'],
  ['escova de dente', 'higiene'],
  ['fio dental', 'higiene'],
  ['enxaguante bucal', 'higiene'],
  ['protetor diario', 'higiene'],
  ['haste flexivel', 'higiene'],
  ['lenco umedecido', 'higiene'],
  ['protetor solar', 'higiene'],
  ['lamina de barbear', 'higiene'],
  ['espuma de barbear', 'higiene'],
  ['band aid', 'higiene'],

  // Bebidas (pegadinhas com frutas em "suco de laranja", "agua de coco", "cha gelado")
  ['agua mineral', 'bebidas'],
  ['agua com gas', 'bebidas'],
  ['agua sem gas', 'bebidas'],
  ['agua de coco', 'bebidas'],
  ['agua tonica', 'bebidas'],
  ['coca cola', 'bebidas'],
  ['suco de', 'bebidas'],
  ['nectar de', 'bebidas'],
  ['del valle', 'bebidas'],
  ['cha gelado', 'bebidas'],
  ['cha mate', 'bebidas'],
  ['cha matte', 'bebidas'],
  ['red bull', 'bebidas'],
];

/**
 * Prioridade 2b — Palavras-chave isoladas por categoria (todas sem acento, singular).
 */
const KEYWORD_RULES: readonly (readonly [CategoryId, readonly string[]])[] = [
  [
    'mercearia',
    [
      'azeite', 'oleo', 'vinagre', 'acucar', 'sal', 'arroz', 'feijao',
      'macarrao', 'espaguete', 'miojo', 'lasanha', 'farinha', 'fuba',
      'polvilho', 'amido', 'maizena', 'fermento', 'gelatina', 'cafe', 'cha',
      'tempero', 'sazon', 'knorr', 'caldo', 'maionese', 'ketchup', 'mostarda',
      'shoyu', 'azeitona', 'palmito', 'atum', 'sardinha', 'bolacha', 'biscoito',
      'salgadinho', 'doritos', 'chocolate', 'pipoca', 'amendoim', 'granola',
      'mel', 'geleia', 'tapioca', 'cuscuz', 'lentilha', 'milho', 'ervilha',
      'molho', 'extrato', 'pudim', 'cacau',
    ],
  ],
  [
    'laticinios',
    [
      'leite', 'queijo', 'mussarela', 'prato', 'parmesao', 'minas', 'coalho',
      'cheddar', 'requeijao', 'manteiga', 'margarina', 'iogurte', 'danone',
      'yakult', 'nata', 'chantilly', 'ricota', 'cottage', 'presunto',
      'mortadela', 'salame', 'blanquet', 'apresuntado', 'coalhada',
    ],
  ],
  [
    'acougue',
    [
      'carne', 'patinho', 'acem', 'alcatra', 'contrafile', 'picanha',
      'maminha', 'fraldinha', 'coxao', 'musculo', 'costela', 'cupim',
      'lagarto', 'bisteca', 'lombo', 'pernil', 'panceta', 'bacon', 'linguica',
      'toscana', 'calabresa', 'salsicha', 'hamburguer', 'frango', 'sassami',
      'coxa', 'sobrecoxa', 'asa', 'tulipa', 'nuggets', 'empanado', 'peixe',
      'tilapia', 'salmao', 'merluza', 'bacalhau', 'camarao', 'ovo', 'bife',
      'paleta', 'porco', 'suino',
    ],
  ],
  [
    'hortifruti',
    [
      'tomate', 'cebola', 'alho', 'batata', 'mandioca', 'aipim', 'macaxeira',
      'cenoura', 'beterraba', 'abobora', 'abobrinha', 'chuchu', 'pepino',
      'pimentao', 'brocolis', 'couve', 'repolho', 'alface', 'rucula', 'agriao',
      'espinafre', 'salsinha', 'cebolinha', 'coentro', 'gengibre', 'inhame',
      'quiabo', 'berinjela', 'vagem', 'banana', 'maca', 'laranja', 'limao',
      'mamao', 'melancia', 'melao', 'abacaxi', 'uva', 'morango', 'manga',
      'pera', 'pessego', 'abacate', 'maracuja', 'goiaba', 'kiwi', 'mexerica',
      'tangerina', 'bergamota', 'caqui', 'ameixa', 'coco',
    ],
  ],
  [
    'padaria',
    [
      'pao', 'bisnaguinha', 'torrada', 'bolo', 'broa', 'rosca', 'croissant',
      'sonho', 'salgado', 'rap10', 'wrap', 'aveia', 'achocolatado', 'toddy',
      'nescau', 'ovomaltine', 'sucrilhos', 'cereal', 'capuccino', 'brioche',
    ],
  ],
  [
    'bebidas',
    [
      'agua', 'refrigerante', 'coca', 'guarana', 'fanta', 'sprite', 'pepsi',
      'schweppes', 'suco', 'nectar', 'tang', 'refresco', 'matte', 'energetico',
      'monster', 'isotonico', 'gatorade', 'cerveja', 'vinho', 'vodka',
      'cachaca', 'gin', 'whisky', 'espumante', 'gelo', 'h2oh', 'tonica',
      'kombucha',
    ],
  ],
  [
    'limpeza',
    [
      'candida', 'qboa', 'cloro', 'detergente', 'sabao', 'omo', 'ariel',
      'tixan', 'amaciante', 'downy', 'comfort', 'alvejante', 'vanish',
      'desinfetante', 'veja', 'multiuso', 'saponaceo', 'cif', 'esponja',
      'bucha', 'bombril', 'pano', 'flanela', 'rodo', 'vassoura', 'guardanapo',
      'inseticida', 'sbp', 'odorizador', 'glade', 'alcool', 'cera',
      'naftalina', 'desengordurante',
    ],
  ],
  [
    'higiene',
    [
      'sabonete', 'shampoo', 'condicionador', 'colgate', 'listerine',
      'desodorante', 'rexona', 'dove', 'antitranspirante', 'absorvente',
      'algodao', 'cotonete', 'fralda', 'hidratante', 'locao', 'prestobarba',
      'gillette', 'barbear', 'curativo', 'acetona', 'esmalte', 'enxaguante',
      'talco', 'perfume', 'pente',
    ],
  ],
];

// Pré-indexa o mapa de palavra-chave -> CategoryId para busca O(1)
const KEYWORD_LOOKUP: ReadonlyMap<string, CategoryId> = (() => {
  const map = new Map<string, CategoryId>();
  for (const [catId, keywords] of KEYWORD_RULES) {
    for (const kw of keywords) {
      if (!map.has(kw)) {
        map.set(kw, catId);
      }
    }
  }
  return map;
})();

function containsWholePhrase(haystack: string, phrase: string): boolean {
  const idx = haystack.indexOf(phrase);
  if (idx === -1) return false;
  const beforeOk = idx === 0 || haystack[idx - 1] === ' ';
  const afterIdx = idx + phrase.length;
  const afterOk = afterIdx === haystack.length || haystack[afterIdx] === ' ';
  return beforeOk && afterOk;
}

/**
 * Classifica automaticamente um produto brasileiro em uma das 9 categorias do Feira Certa.
 *
 * Precedência:
 * 1. `learned`: memória local do usuário (chave exata normalizada)
 * 2. `rule`: expressões compostas/pegadinhas -> palavras-chave com suporte a plurais e typos
 * 3. `fallback`: 'outros'
 */
export function classifyProduct(
  rawName: string,
  learnedMap?: ReadonlyMap<string, CategoryId>,
): ClassificationResult {
  const key = normalizeProductKey(rawName);
  if (!key) {
    return { categoryId: 'outros', source: 'fallback' };
  }

  // Prioridade 1: Memória aprendida do usuário
  const learnedDirect = learnedMap?.get(key);
  if (learnedDirect) {
    return { categoryId: learnedDirect, source: 'learned' };
  }

  const normalized = normalizeTypos(key);
  if (normalized !== key) {
    const learnedAfterTypo = learnedMap?.get(normalized);
    if (learnedAfterTypo) {
      return { categoryId: learnedAfterTypo, source: 'learned' };
    }
  }

  // Prioridade 2a: Expressões compostas / pegadinhas
  const candidateForms = buildNormalizedForms(normalized);
  for (const [phrase, categoryId] of COMPOUND_RULES) {
    for (const form of candidateForms) {
      if (containsWholePhrase(form, phrase)) {
        return { categoryId, source: 'rule' };
      }
    }
  }

  // Prioridade 2b: Palavras-chave (com singularização simples PT-BR)
  const tokens = normalized.split(' ').filter(Boolean);
  for (const token of tokens) {
    for (const candidate of singularizeToken(token)) {
      const matched = KEYWORD_LOOKUP.get(candidate);
      if (matched) {
        return { categoryId: matched, source: 'rule' };
      }
    }
  }

  // Prioridade 3: Fallback
  return { categoryId: 'outros', source: 'fallback' };
}
