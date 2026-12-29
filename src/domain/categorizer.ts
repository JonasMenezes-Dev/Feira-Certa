import { normalizeCategoryId } from './categories';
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
  [/\blisoform\b/g, 'lysoform'],
  [/\bpitaia\b/g, 'pitaya'],
  [/\bcatchup\b/g, 'ketchup'],
  [/\besfirra(s)?\b/g, 'esfiha$1'],
  [/\bpanettone(s)?\b/g, 'panetone$1'],
  [/\bchocottone(s)?\b/g, 'chocotone$1'],
  [/\bjohnsons\b/g, 'johnson'],
  [/\bjonson\b/g, 'johnson'],
  [/\bclose\s*up\b/g, 'close up'],
  [/\bpetit\s*suisse\b/g, 'petit suisse'],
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
  // Hortifruti (pegadinhas que precisam vencer compostos de mercearia, ex.: milho verde espiga vs lata)
  ['milho verde espiga', 'hortifruti'],
  ['milho verde na espiga', 'hortifruti'],
  ['espiga de milho', 'hortifruti'],
  ['milho na espiga', 'hortifruti'],
  ['milho verde bandeja', 'hortifruti'],
  ['milho verde fresco', 'hortifruti'],
  ['batata doce', 'hortifruti'],
  ['batata baroa', 'hortifruti'],
  ['couve flor', 'hortifruti'],
  ['cheiro verde', 'hortifruti'],
  ['coco verde', 'hortifruti'],
  ['alho poro', 'hortifruti'],
  ['tomate cereja', 'hortifruti'],
  ['pimenta dedo de moca', 'hortifruti'],
  ['pimenta biquinho', 'hortifruti'],
  ['pimenta cambuci', 'hortifruti'],
  ['ervilha fresca', 'hortifruti'],

  // Geral & Extras (pegadinhas que contêm palavras de hortifruti/laticínios/açougue)
  ['molho de tomate', 'outros'],
  ['extrato de tomate', 'outros'],
  ['polpa de tomate', 'outros'],
  ['passata de tomate', 'outros'],
  ['tomate pelado', 'outros'],
  ['tomate seco', 'outros'],
  ['batata palha', 'outros'],
  ['batata chips', 'outros'],
  ['milho verde', 'outros'],
  ['milho de pipoca', 'outros'],
  ['ervilha em lata', 'outros'],
  ['ervilha em conserva', 'outros'],
  ['leite condensado', 'outros'],
  ['leite em po', 'outros'],
  ['leite de coco', 'outros'],
  ['doce de leite', 'outros'],
  ['creme de cebola', 'outros'],
  ['sopa de cebola', 'outros'],
  ['uva passa', 'outros'],
  ['coco ralado', 'outros'],
  ['pimenta do reino', 'outros'],
  ['pimenta calabresa', 'outros'],
  ['molho de pimenta', 'outros'],
  ['folha de louro', 'outros'],
  ['filtro de papel', 'outros'],
  ['filtro de cafe', 'outros'],
  ['coador de papel', 'outros'],
  ['cafe pilao', 'outros'],
  ['cafe melitta', 'outros'],
  ['cafe coracoes', 'outros'],
  ['oleo de soja', 'outros'],
  ['oleo de girassol', 'outros'],
  ['oleo de canola', 'outros'],
  ['oleo de milho', 'outros'],
  ['azeite de oliva', 'outros'],
  ['lasanha congelada', 'outros'],
  ['massa de lasanha', 'outros'],
  ['massa de pastel', 'outros'],
  ['massa de pizza', 'outros'],
  ['farinha de trigo', 'outros'],
  ['farinha de mandioca', 'outros'],
  ['farinha de rosca', 'outros'],
  ['farinha panko', 'outros'],
  ['amido de milho', 'outros'],
  ['caldo knorr', 'outros'],
  ['caldo de galinha', 'outros'],
  ['caldo de carne', 'outros'],
  ['caldo de legumes', 'outros'],
  ['atum em lata', 'outros'],
  ['sardinha em lata', 'outros'],
  ['barra de cereal', 'outros'],
  ['grao de bico', 'outros'],

  // Laticínios & Frios (pegadinhas com "peito" de açougue ou "creme" de higiene)
  ['creme de leite', 'laticinios'],
  ['leite integral', 'laticinios'],
  ['leite desnatado', 'laticinios'],
  ['leite semidesnatado', 'laticinios'],
  ['leite uht', 'laticinios'],
  ['leite caixinha', 'laticinios'],
  ['leite de caixinha', 'laticinios'],
  ['leite fermentado', 'laticinios'],
  ['leite ninho', 'laticinios'],
  ['leite piracanjuba', 'laticinios'],
  ['leite italac', 'laticinios'],
  ['bebida lactea', 'laticinios'],
  ['cream cheese', 'laticinios'],
  ['petit suisse', 'laticinios'],
  ['manteiga aviacao', 'laticinios'],
  ['queijo mussarela', 'laticinios'],
  ['queijo prato', 'laticinios'],
  ['queijo parmesao', 'laticinios'],
  ['queijo minas', 'laticinios'],
  ['queijo coalho', 'laticinios'],
  ['queijo cheddar', 'laticinios'],
  ['queijo ralado', 'laticinios'],
  ['queijo brie', 'laticinios'],
  ['queijo gorgonzola', 'laticinios'],
  ['queijo provolone', 'laticinios'],
  ['queijo gouda', 'laticinios'],
  ['peito de peru', 'laticinios'],
  ['lombo canadense', 'laticinios'],

  // Açougue & Proteínas (incluindo frescos que conflitam com enlatados)
  ['sardinha fresca', 'acougue'],
  ['atum fresco', 'acougue'],
  ['bisteca suina', 'acougue'],
  ['copa lombo', 'acougue'],
  ['file mignon', 'acougue'],
  ['kani kama', 'acougue'],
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

  // Pães, matinais e padaria -> Geral & Extras (evita colisão com "queijo", "alho", "leite", "batata")
  ['pao frances', 'outros'],
  ['pao de forma', 'outros'],
  ['pao de queijo', 'outros'],
  ['pao sirio', 'outros'],
  ['pao integral', 'outros'],
  ['pao australiano', 'outros'],
  ['pao brioche', 'outros'],
  ['pao de alho', 'outros'],
  ['pao de leite', 'outros'],
  ['pao de batata', 'outros'],
  ['pao de mel', 'outros'],
  ['pao de hamburguer', 'outros'],
  ['pao de hot dog', 'outros'],
  ['pao hot dog', 'outros'],
  ['pao italiano', 'outros'],
  ['biscoito de polvilho', 'outros'],
  ['biscoito polvilho', 'outros'],
  ['tapioca pronta', 'outros'],
  ['torrada bauducco', 'outros'],
  ['cereal matinal', 'outros'],
  ['granola matinal', 'outros'],
  ['cafe soluvel', 'outros'],
  ['mistura para bolo', 'outros'],
  ['mistura de bolo', 'outros'],

  // Limpeza & Casa (pegadinhas com "agua", "papel", "manteiga", "alcool")
  ['agua sanitaria', 'limpeza'],
  ['sabao em po', 'limpeza'],
  ['sabao liquido', 'limpeza'],
  ['sabao em barra', 'limpeza'],
  ['pinho sol', 'limpeza'],
  ['pato purific', 'limpeza'],
  ['brilho aluminio', 'limpeza'],
  ['alcool em gel', 'limpeza'],
  ['alcool gel', 'limpeza'],
  ['limpa vidro', 'limpeza'],
  ['limpa aluminio', 'limpeza'],
  ['limpa piso', 'limpeza'],
  ['limpa forno', 'limpeza'],
  ['limpa banheiro', 'limpeza'],
  ['tira manchas', 'limpeza'],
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
  ['pedra sanitaria', 'limpeza'],
  ['prendedor de roupa', 'limpeza'],

  // Higiene Pessoal (pegadinhas com "papel", "creme", "escova", "manteiga", "oleo", "agua")
  ['papel higienico', 'higiene'],
  ['lenco de papel', 'higiene'],
  ['lenco umedecido', 'higiene'],
  ['pomada assadura', 'higiene'],
  ['pomada de assadura', 'higiene'],
  ['pomada para assadura', 'higiene'],
  ['close up', 'higiene'],
  ['manteiga de cacau', 'higiene'],
  ['agua micelar', 'higiene'],
  ['oleo corporal', 'higiene'],
  ['oleo de banho', 'higiene'],
  ['oleo johnson', 'higiene'],
  ['sabonete liquido', 'higiene'],
  ['sabonete intimo', 'higiene'],
  ['mascara capilar', 'higiene'],
  ['creme de pentear', 'higiene'],
  ['creme dental', 'higiene'],
  ['pasta de dente', 'higiene'],
  ['oral b', 'higiene'],
  ['escova de dente', 'higiene'],
  ['fio dental', 'higiene'],
  ['enxaguante bucal', 'higiene'],
  ['protetor diario', 'higiene'],
  ['protetor labial', 'higiene'],
  ['haste flexivel', 'higiene'],
  ['protetor solar', 'higiene'],
  ['lamina de barbear', 'higiene'],
  ['aparelho de barbear', 'higiene'],
  ['espuma de barbear', 'higiene'],
  ['band aid', 'higiene'],

  // Bebidas -> Geral & Extras (evita colisão com frutas em "suco de laranja", "agua de coco", "cha gelado")
  ['agua mineral', 'outros'],
  ['agua com gas', 'outros'],
  ['agua sem gas', 'outros'],
  ['agua de coco', 'outros'],
  ['agua tonica', 'outros'],
  ['coca cola', 'outros'],
  ['guarana antarctica', 'outros'],
  ['mate leao', 'outros'],
  ['matte leao', 'outros'],
  ['suco integral', 'outros'],
  ['suco de', 'outros'],
  ['nectar de', 'outros'],
  ['del valle', 'outros'],
  ['cha gelado', 'outros'],
  ['cha mate', 'outros'],
  ['cha matte', 'outros'],
  ['red bull', 'outros'],
];

/**
 * Prioridade 2b — Palavras-chave isoladas por categoria (todas sem acento, singular).
 */
const KEYWORD_RULES: readonly (readonly [CategoryId, readonly string[]])[] = [
  [
    'outros',
    [
      'azeite', 'oleo', 'vinagre', 'acucar', 'sal', 'arroz', 'feijao',
      'macarrao', 'espaguete', 'penne', 'fusilli', 'parafuso', 'talharim',
      'nhoque', 'ravioli', 'capeletti', 'miojo', 'lamen', 'lasanha',
      'farinha', 'farofa', 'panko', 'trigo', 'fuba', 'canjica', 'polenta',
      'polvilho', 'amido', 'maizena', 'fermento', 'bicarbonato', 'gelatina',
      'cafe', 'pilao', 'melitta', 'cha', 'tempero', 'oregano', 'paprica',
      'cominho', 'acafrao', 'curcuma', 'colorau', 'louro', 'canela', 'cravo',
      'chimichurri', 'curry', 'sazon', 'knorr', 'maggi', 'kitano', 'caldo',
      'maionese', 'hellmanns', 'ketchup', 'heinz', 'mostarda', 'barbecue',
      'shoyu', 'azeitona', 'palmito', 'picles', 'atum', 'sardinha', 'bolacha',
      'biscoito', 'salgadinho', 'doritos', 'chocolate', 'nutella', 'goiabada',
      'pacoca', 'rapadura', 'pipoca', 'amendoim', 'castanha', 'nozes',
      'amendoa', 'granola', 'chia', 'linhaca', 'quinoa', 'gergelim', 'mel',
      'geleia', 'tapioca', 'cuscuz', 'lentilha', 'milho', 'ervilha', 'molho',
      'extrato', 'passata', 'pudim', 'cacau', 'sagu', 'camil', 'yoki',
    ],
  ],
  [
    'laticinios',
    [
      'leite', 'piracanjuba', 'italac', 'parmalat', 'itambe', 'tirol',
      'queijo', 'mussarela', 'prato', 'parmesao', 'minas', 'coalho', 'brie',
      'gorgonzola', 'provolone', 'gouda', 'camembert', 'cheddar', 'requeijao',
      'catupiry', 'polenguinho', 'manteiga', 'aviacao', 'margarina', 'qualy',
      'doriana', 'becel', 'iogurte', 'danone', 'danoninho', 'chambinho',
      'activia', 'yakult', 'nata', 'chantilly', 'ricota', 'cottage', 'kefir',
      'coalhada', 'presunto', 'mortadela', 'salame', 'salaminho', 'pepperoni',
      'blanquet', 'apresuntado', 'rosbife',
    ],
  ],
  [
    'acougue',
    [
      'carne', 'patinho', 'acem', 'alcatra', 'contrafile', 'picanha',
      'maminha', 'fraldinha', 'coxao', 'musculo', 'costela', 'costelinha',
      'cupim', 'lagarto', 'bisteca', 'lombo', 'pernil', 'panceta', 'bacon',
      'linguica', 'toscana', 'calabresa', 'salsicha', 'hamburguer', 'steak',
      'frango', 'sassami', 'filezinho', 'coxa', 'sobrecoxa', 'asa', 'tulipa',
      'drumet', 'nuggets', 'empanado', 'almondega', 'espetinho', 'peixe',
      'tilapia', 'salmao', 'merluza', 'bacalhau', 'pescada', 'cacao',
      'camarao', 'kani', 'polvo', 'lula', 'ovo', 'bife', 'paleta', 'porco',
      'suino', 'figado', 'moela', 'rabada', 'ossobuco', 'chester', 'tender',
      'friboi', 'swift', 'korin',
    ],
  ],
  [
    'hortifruti',
    [
      'tomate', 'cebola', 'alho', 'batata', 'mandioca', 'aipim', 'macaxeira',
      'mandioquinha', 'cenoura', 'beterraba', 'abobora', 'moranga', 'cabotia',
      'abobrinha', 'chuchu', 'pepino', 'pimentao', 'brocolis', 'couve',
      'repolho', 'acelga', 'alface', 'rucula', 'agriao', 'espinafre',
      'escarola', 'chicoria', 'almeirao', 'salsinha', 'salsa', 'cebolinha',
      'coentro', 'hortela', 'manjericao', 'alecrim', 'gengibre', 'inhame',
      'cara', 'nabo', 'rabanete', 'quiabo', 'jilo', 'maxixe', 'berinjela',
      'vagem', 'aspargo', 'cogumelo', 'shimeji', 'shitake', 'champignon',
      'banana', 'maca', 'laranja', 'limao', 'mamao', 'melancia', 'melao',
      'abacaxi', 'uva', 'morango', 'manga', 'pera', 'pessego', 'nectarina',
      'abacate', 'maracuja', 'goiaba', 'kiwi', 'mexerica', 'tangerina',
      'bergamota', 'caqui', 'ameixa', 'pitaya', 'carambola', 'acerola',
      'caju', 'graviola', 'jabuticaba', 'amora', 'mirtilo', 'figo', 'roma',
      'coco',
    ],
  ],
  [
    'outros',
    [
      'pao', 'bisnaguinha', 'torrada', 'bolo', 'cuca', 'panetone', 'chocotone',
      'broa', 'rosca', 'croissant', 'brioche', 'baguete', 'ciabatta',
      'focaccia', 'sonho', 'salgado', 'coxinha', 'esfiha', 'empada', 'pastel',
      'waffle', 'muffin', 'donut', 'rocambole', 'sequilho', 'rap10', 'wrap',
      'aveia', 'achocolatado', 'toddy', 'nescau', 'ovomaltine', 'sucrilhos',
      'cereal', 'capuccino', 'pullman', 'wickbold', 'plusvita', 'panco',
    ],
  ],
  [
    'outros',
    [
      'agua', 'refrigerante', 'coca', 'guarana', 'fanta', 'sprite', 'pepsi',
      'sukita', 'kuat', 'dolly', 'schweppes', 'suco', 'nectar', 'tang',
      'refresco', 'matte', 'energetico', 'monster', 'isotonico', 'gatorade',
      'powerade', 'cerveja', 'heineken', 'brahma', 'skol', 'amstel',
      'budweiser', 'spaten', 'corona', 'bohemia', 'eisenbahn', 'vinho',
      'vodka', 'cachaca', 'gin', 'whisky', 'espumante', 'prosecco', 'gelo',
      'h2oh', 'tonica', 'kombucha',
    ],
  ],
  [
    'limpeza',
    [
      'candida', 'qboa', 'cloro', 'detergente', 'ype', 'limpol', 'minuano',
      'sabao', 'omo', 'ariel', 'tixan', 'brilhante', 'amaciante', 'downy',
      'comfort', 'alvejante', 'vanish', 'desinfetante', 'lysoform', 'veja',
      'ajax', 'harpic', 'multiuso', 'saponaceo', 'cif', 'esponja', 'bucha',
      'bombril', 'assolan', 'pano', 'flanela', 'rodo', 'vassoura', 'balde',
      'bacia', 'prendedor', 'mop', 'guardanapo', 'inseticida', 'sbp', 'raid',
      'baygon', 'odorizador', 'glade', 'coala', 'alcool', 'cera', 'poliflor',
      'peroba', 'naftalina', 'desengordurante', 'fosforo', 'vela',
    ],
  ],
  [
    'higiene',
    [
      'sabonete', 'shampoo', 'condicionador', 'pantene', 'elseve', 'seda',
      'tresemme', 'loreal', 'nivea', 'colgate', 'sensodyne', 'closeup',
      'sorriso', 'listerine', 'desodorante', 'rexona', 'dove', 'lux', 'protex',
      'granado', 'phebo', 'palmolive', 'johnson', 'antitranspirante',
      'absorvente', 'always', 'intimus', 'carefree', 'algodao', 'cotonete',
      'fralda', 'pampers', 'huggies', 'pompom', 'mamypoko', 'bepantol',
      'hipoglos', 'hidratante', 'locao', 'neutrogena', 'cetaphil', 'cerave',
      'prestobarba', 'gillette', 'barbear', 'curativo', 'acetona', 'esmalte',
      'enxaguante', 'talco', 'perfume', 'pente', 'neve', 'kleenex',
      'preservativo', 'camisinha', 'repelente',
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
 * Classifica automaticamente um produto brasileiro em uma das 6 categorias do Feira Certa.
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
    return { categoryId: normalizeCategoryId(learnedDirect), source: 'learned' };
  }

  const normalized = normalizeTypos(key);
  if (normalized !== key) {
    const learnedAfterTypo = learnedMap?.get(normalized);
    if (learnedAfterTypo) {
      return { categoryId: normalizeCategoryId(learnedAfterTypo), source: 'learned' };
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
