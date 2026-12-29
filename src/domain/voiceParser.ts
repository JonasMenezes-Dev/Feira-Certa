import { classifyProduct } from './categorizer';
import {
  MAX_QUANTITY,
  MAX_UNIT_PRICE_CENTAVOS,
  MAX_WEIGHT_GRAMS,
  parseBRLToCentavos,
} from './money';
import type { CategoryId, Centavos, Grams } from './types';

export interface VoiceParsedDraft {
  name: string;
  categoryId: CategoryId;
  pricingType: 'unit' | 'weight';
  quantity: number;
  weightGrams: number | null;
  unitPriceCentavos: Centavos | null;
  scaleLabelTotalCentavos: Centavos | null;
  rawTranscript: string;
}

// ---------- Utilitários de normalização ----------

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function capitalizeFirst(text: string): string {
  if (!text) return '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ---------- Conversão de números por extenso (PT-BR, inteiros puros) ----------

const UNITS_MAP: Readonly<Record<string, number>> = {
  zero: 0,
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
};

const TEENS_MAP: Readonly<Record<string, number>> = {
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  catorze: 14,
  quatorze: 14,
  quinze: 15,
  dezesseis: 16,
  dezessete: 17,
  dezoito: 18,
  dezenove: 19,
};

const TENS_MAP: Readonly<Record<string, number>> = {
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  sessenta: 60,
  setenta: 70,
  oitenta: 80,
  noventa: 90,
};

const HUNDREDS_MAP: Readonly<Record<string, number>> = {
  cem: 100,
  cento: 100,
  duzentos: 200,
  duzentas: 200,
  trezentos: 300,
  trezentas: 300,
  quatrocentos: 400,
  quatrocentas: 400,
  quinhentos: 500,
  quinhentas: 500,
  seiscentos: 600,
  seiscentas: 600,
  setecentos: 700,
  setecentas: 700,
  oitocentos: 800,
  oitocentas: 800,
  novecentos: 900,
  novecentas: 900,
};

function isNumberWord(word: string): boolean {
  const w = stripAccents(word).toLowerCase();
  return (
    w in UNITS_MAP ||
    w in TEENS_MAP ||
    w in TENS_MAP ||
    w in HUNDREDS_MAP
  );
}

/**
 * Converte uma sequência de tokens numéricos em português (dígitos ou por extenso)
 * para um inteiro seguro >= 0 (0..9999), sem usar float.
 */
function parseSpokenIntegerTokens(tokens: readonly string[]): number | null {
  if (tokens.length === 0) return null;

  if (tokens.length === 1) {
    const single = tokens[0] ?? '';
    if (/^\d+$/.test(single)) {
      const n = Number.parseInt(single, 10);
      return Number.isSafeInteger(n) ? n : null;
    }
  }

  let total = 0;
  let matchedAny = false;
  let expectingAfterE = false;

  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i] ?? '';
    const w = stripAccents(raw).toLowerCase();

    if (w === 'e') {
      if (!matchedAny || expectingAfterE || i === tokens.length - 1) return null;
      expectingAfterE = true;
      continue;
    }

    if (w in HUNDREDS_MAP) {
      if (total > 0) return null;
      total += HUNDREDS_MAP[w]!;
      matchedAny = true;
      expectingAfterE = false;
      continue;
    }

    if (w in TENS_MAP) {
      if (total % 100 !== 0) return null;
      total += TENS_MAP[w]!;
      matchedAny = true;
      expectingAfterE = false;
      continue;
    }

    if (w in TEENS_MAP) {
      if (total % 100 !== 0) return null;
      total += TEENS_MAP[w]!;
      matchedAny = true;
      expectingAfterE = false;
      continue;
    }

    if (w in UNITS_MAP) {
      if (total % 10 !== 0) return null;
      total += UNITS_MAP[w]!;
      matchedAny = true;
      expectingAfterE = false;
      continue;
    }

    return null;
  }

  return matchedAny && !expectingAfterE ? total : null;
}

/**
 * Tenta ler um número (dígito ou por extenso) começando no índice `start` dos tokens.
 * Retorna `{ value, consumed }` ou `null`.
 */
function consumeSpokenIntegerAt(
  tokens: readonly string[],
  start: number,
): { value: number; consumed: number } | null {
  const first = tokens[start];
  if (!first) return null;

  if (/^\d+$/.test(first)) {
    const val = Number.parseInt(first, 10);
    return Number.isSafeInteger(val) ? { value: val, consumed: 1 } : null;
  }

  if (!isNumberWord(first)) return null;

  let end = start + 1;
  while (end < tokens.length) {
    const curr = stripAccents(tokens[end] ?? '').toLowerCase();
    const next = tokens[end + 1];
    if (curr === 'e' && next && isNumberWord(next)) {
      // Testa se a continuação forma um inteiro válido (ex.: "vinte e cinco", mas NÃO "dois e cinquenta")
      const candidate = parseSpokenIntegerTokens(tokens.slice(start, end + 2));
      if (candidate !== null) {
        end += 2;
        continue;
      }
      break;
    }
    break;
  }

  const value = parseSpokenIntegerTokens(tokens.slice(start, end));
  if (value === null) return null;
  return { value, consumed: end - start };
}

// ---------- Dicionários de domínio (embalados vs pesáveis) ----------

const PACKAGED_PRODUCT_HINTS: readonly string[] = [
  'arroz', 'feijao', 'cafe', 'acucar', 'oleo', 'azeite', 'leite',
  'creme de leite', 'leite condensado', 'detergente', 'sabao', 'amaciante',
  'macarrao', 'farinha', 'sal', 'achocolatado', 'aveia', 'biscoito',
  'bolacha', 'papel higienico', 'creme dental', 'shampoo', 'condicionador',
  'sabonete', 'refrigerante', 'suco', 'agua', 'manteiga', 'margarina',
  'requeijao', 'iogurte', 'pao de forma', 'molho', 'extrato', 'ovo',
  'desinfetante', 'alvejante', 'agua sanitaria', 'fuba', 'polvilho',
  'milho', 'ervilha', 'atum', 'sardinha', 'maionese', 'ketchup',
  'chocolate', 'pipoca', 'carvao', 'racao', 'granola', 'tapioca',
];

const WEIGHABLE_PRODUCT_HINTS: readonly string[] = [
  'patinho', 'picanha', 'alcatra', 'acem', 'musculo', 'paleta', 'coxao',
  'contrafile', 'maminha', 'fraldinha', 'costela', 'cupim', 'lagarto',
  'carne', 'bife', 'frango', 'peito de frango', 'file de frango', 'coxa',
  'sobrecoxa', 'lombo', 'bisteca', 'pernil', 'linguica', 'bacon', 'peixe',
  'tilapia', 'salmao', 'mussarela', 'presunto', 'mortadela', 'peito de peru',
  'queijo', 'tomate', 'batata', 'cebola', 'alho', 'cenoura', 'banana',
  'maca', 'laranja', 'limao', 'mamao', 'uva', 'abobora', 'mandioca',
  'beterraba', 'pimentao', 'pepino', 'chuchu', 'pao frances',
];

const PACKAGE_NOUNS = new Set<string>([
  'pacote', 'pacotes', 'pct', 'pcts',
  'caixa', 'caixas', 'caixinha', 'caixinhas', 'cx',
  'lata', 'latas', 'latinha', 'latinhas',
  'garrafa', 'garrafas',
  'pote', 'potes',
  'frasco', 'frascos',
  'saco', 'sacos',
  'bandeja', 'bandejas',
  'fardo', 'fardos',
  'unidade', 'unidades', 'un', 'unid',
  'rolo', 'rolos',
  'barra', 'barras',
  'vidro', 'vidros',
  'sache', 'saches',
  'cartela', 'cartelas',
  'pente', 'pentes',
]);

const LEADING_FILLER_REGEX =
  /^(?:adicionar|adiciona|colocar|coloca|coloque|botar|bota|pegar|pega|peguei|comprei|quero|mais)\s+/i;

function isPackagedName(normName: string): boolean {
  for (const hint of PACKAGED_PRODUCT_HINTS) {
    if (normName.includes(hint)) return true;
  }
  return false;
}

function isWeighableName(normName: string, categoryId: CategoryId): boolean {
  if (normName.includes('ovo')) return false;
  if (isPackagedName(normName)) return false;
  if (categoryId === 'acougue' || categoryId === 'hortifruti') return true;
  for (const hint of WEIGHABLE_PRODUCT_HINTS) {
    if (normName.includes(hint)) return true;
  }
  return false;
}

// ---------- Extração de preço (sempre inteiros em centavos, zero float) ----------

interface ExtractedPrice {
  readonly centavos: Centavos;
  readonly isPerKg: boolean;
  readonly isScaleTotal: boolean;
  readonly remainingText: string;
}

function clampCentavos(value: number): Centavos | null {
  if (!Number.isSafeInteger(value) || value <= 0) return null;
  return value <= MAX_UNIT_PRICE_CENTAVOS ? value : null;
}

/**
 * Converte expressão falada de preço (no final da frase) para centavos inteiros.
 * Suporta:
 * - "R$ 12,50", "12,50", "R$ 25"
 * - "3 e 40", "48 e 90", "dois e cinquenta", "quatro e noventa e nove"
 * - "3 reais e 40 centavos", "25 reais", "dez reais", "1 real e 50"
 * - "90 centavos", "cinquenta centavos"
 */
function parseSpokenPricePhrase(phrase: string): Centavos | null {
  const cleaned = phrase
    .trim()
    .replace(/[.!?]+$/g, '')
    .trim();
  if (!cleaned) return null;

  // 1. Formato numérico explícito com R$ ou vírgula decimal: "R$ 12,50", "12,50", "R$ 25"
  const explicitBrlMatch = /^(?:r\$\s*)?(\d{1,5}(?:[.,]\d{1,2})?)$/i.exec(cleaned);
  if (explicitBrlMatch?.[1]) {
    const rawNum = explicitBrlMatch[1];
    // Só aceita número puro sem R$/vírgula se veio de um padrão que exigiu marcador (reais/por/r$)
    if (/^r\$/i.test(cleaned) || /[.,]/.test(rawNum)) {
      try {
        return clampCentavos(parseBRLToCentavos(rawNum));
      } catch {
        return null;
      }
    }
    return null;
  }

  const tokens = stripAccents(cleaned)
    .toLowerCase()
    .replace(/^r\$\s*/, '')
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) return null;

  // 2. Somente centavos: "90 centavos", "cinquenta centavos"
  const lastToken = tokens[tokens.length - 1];
  if (lastToken === 'centavo' || lastToken === 'centavos') {
    const beforeCentavos = tokens.slice(0, -1);
    const hasReais = beforeCentavos.some((t) => t === 'real' || t === 'reais');
    if (!hasReais) {
      const cents = parseSpokenIntegerTokens(beforeCentavos);
      if (cents !== null && cents > 0 && cents <= 99) {
        return clampCentavos(cents);
      }
    }
  }

  // 3. Com "real" / "reais": "3 reais e 40 centavos", "3 reais e 40", "25 reais", "dez reais", "1 real e 50"
  const reaisIdx = tokens.findIndex((t) => t === 'real' || t === 'reais');
  if (reaisIdx > 0) {
    const reaisTokens = tokens.slice(0, reaisIdx);
    const reaisVal = parseSpokenIntegerTokens(reaisTokens);
    if (reaisVal === null) return null;

    let rest = tokens.slice(reaisIdx + 1);
    if (rest.length === 0) {
      return clampCentavos(reaisVal * 100);
    }

    if (rest[0] === 'e') {
      rest = rest.slice(1);
    }
    if (
      rest.length > 0 &&
      (rest[rest.length - 1] === 'centavo' || rest[rest.length - 1] === 'centavos')
    ) {
      rest = rest.slice(0, -1);
    }
    if (rest.length === 0) return null;

    const centsVal = parseSpokenIntegerTokens(rest);
    if (centsVal === null || centsVal < 0 || centsVal > 99) return null;
    return clampCentavos(reaisVal * 100 + centsVal);
  }

  // 4. Formato falado "<reais> e <centavos>": "3 e 40", "48 e 90", "dois e cinquenta", "quatro e noventa e nove"
  // Para "quarenta e oito e noventa" ou "quatro e noventa e nove", testamos cada "e" como separador reais/centavos.
  const eIndices: number[] = [];
  for (let i = 1; i < tokens.length - 1; i++) {
    if (tokens[i] === 'e') eIndices.push(i);
  }

  for (const sepIdx of eIndices) {
    const leftTokens = tokens.slice(0, sepIdx);
    let rightTokens = tokens.slice(sepIdx + 1);
    if (
      rightTokens.length > 0 &&
      (rightTokens[rightTokens.length - 1] === 'centavo' ||
        rightTokens[rightTokens.length - 1] === 'centavos')
    ) {
      rightTokens = rightTokens.slice(0, -1);
    }
    if (leftTokens.length === 0 || rightTokens.length === 0) continue;

    // Se left+right inteiro forma um número único válido (ex.: "vinte e cinco"), NÃO dividir como reais e centavos
    if (eIndices.length === 1) {
      const wholeNumber = parseSpokenIntegerTokens(tokens);
      if (wholeNumber !== null) {
        return null;
      }
    }

    const reaisVal = parseSpokenIntegerTokens(leftTokens);
    const centsVal = parseSpokenIntegerTokens(rightTokens);
    if (reaisVal !== null && centsVal !== null && centsVal >= 0 && centsVal <= 99) {
      // Evita ambiguidade quando a direita tem apenas 1 dígito zero-padded ou natural
      const centavos = reaisVal * 100 + centsVal;
      const valid = clampCentavos(centavos);
      if (valid !== null) return valid;
    }
  }

  return null;
}

function extractTrailingPrice(text: string): ExtractedPrice | null {
  let working = text.trim().replace(/[.!?]+$/g, '').trim();
  if (!working) return null;

  // Detecta sufixo de preço por quilo no final ("o quilo", "por quilo", "por kg", "/kg", "o kg")
  let isPerKg = false;
  const perKgSuffix = /\s*(?:\/\s*kg|\b(?:o|por|ao)\s+(?:quilo|kilo|kg))\s*$/i;
  if (perKgSuffix.test(working)) {
    isPerKg = true;
    working = working.replace(perKgSuffix, '').trim();
  }

  // Caso A: Preço explícito com R$ no final (ex.: "... por R$ 12,50" ou "... R$ 12,50")
  const rDollarRegex =
    /(?:^|\s+)(?:(por|a|de|custando|saiu|foi|deu|total|etiqueta)\s+)?(r\$\s*\d{1,5}(?:[.,]\d{1,2})?)\s*$/i;
  const rDollarMatch = rDollarRegex.exec(working);
  if (rDollarMatch?.[2]) {
    const centavos = parseSpokenPricePhrase(rDollarMatch[2]);
    if (centavos !== null) {
      const connector = (rDollarMatch[1] ?? '').toLowerCase();
      const isScaleTotal =
        connector === 'deu' || connector === 'total' || connector === 'etiqueta';
      const remaining = working.slice(0, rDollarMatch.index).trim();
      return { centavos, isPerKg, isScaleTotal, remainingText: remaining };
    }
  }

  // Caso B: Decimal com vírgula no final (ex.: "... 12,50", "... por 48,90", "... deu 24,45")
  // Protege contra peso decimal seguido de unidade já removida? Não, unidade de peso fica no texto se houver.
  const decimalEndRegex =
    /(?:^|\s+)(?:(por|a|de|custando|saiu|foi|deu|total|etiqueta)\s+)?(\d{1,5},\d{1,2})\s*$/i;
  const decimalMatch = decimalEndRegex.exec(working);
  if (decimalMatch?.[2]) {
    const centavos = parseSpokenPricePhrase(decimalMatch[2]);
    if (centavos !== null) {
      const connector = (decimalMatch[1] ?? '').toLowerCase();
      const isScaleTotal =
        connector === 'deu' || connector === 'total' || connector === 'etiqueta';
      const remaining = working.slice(0, decimalMatch.index).trim();
      return { centavos, isPerKg, isScaleTotal, remainingText: remaining };
    }
  }

  // Caso C: Preço falado com tokens no final (ex.: "3 e 40", "25 reais", "dois e cinquenta", "quatro e noventa e nove", "por 25")
  const tokens = working.split(/\s+/).filter(Boolean);
  const maxTailTokens = Math.min(tokens.length, 8);

  // Testa do maior sufixo possível para o menor para capturar "quarenta e oito e noventa" antes de "oito e noventa"
  for (let len = maxTailTokens; len >= 1; len--) {
    const startIdx = tokens.length - len;
    const candidateTokens = tokens.slice(startIdx);
    const candidatePhrase = candidateTokens.join(' ');

    // Checa se há conector logo antes do candidato
    const prevToken = startIdx > 0 ? stripAccents(tokens[startIdx - 1] ?? '').toLowerCase() : '';
    const hasConnector =
      prevToken === 'por' ||
      prevToken === 'a' ||
      prevToken === 'de' ||
      prevToken === 'custando' ||
      prevToken === 'saiu' ||
      prevToken === 'foi' ||
      prevToken === 'deu' ||
      prevToken === 'total' ||
      prevToken === 'etiqueta';

    const isScaleTotal =
      prevToken === 'deu' || prevToken === 'total' || prevToken === 'etiqueta';

    // Evita consumir o texto inteiro se sobrar nada de nome
    const cutIdx = hasConnector ? startIdx - 1 : startIdx;
    if (cutIdx <= 0) continue;

    // Evita interpretar "1 quilo e meio" como preço!
    const normCandidate = stripAccents(candidatePhrase).toLowerCase();
    if (/\b(?:quilo|quilos|kilo|kilos|kg|grama|gramas|litro|litros|meio|meia)\b/.test(normCandidate)) {
      continue;
    }

    let centavos = parseSpokenPricePhrase(candidatePhrase);

    // Se houver conector explícito ("por 25", "deu 18", "por dez"), aceita inteiro puro como reais
    if (centavos === null && hasConnector && prevToken !== 'de') {
      const intVal = parseSpokenIntegerTokens(candidateTokens);
      if (intVal !== null && intVal > 0) {
        centavos = clampCentavos(intVal * 100);
      }
    }

    if (centavos !== null) {
      const remaining = tokens.slice(0, cutIdx).join(' ').trim();
      if (remaining.length > 0) {
        return { centavos, isPerKg, isScaleTotal, remainingText: remaining };
      }
    }
  }

  return null;
}

// ---------- Extração de peso (zero float) ----------

interface ExtractedWeight {
  readonly grams: Grams;
  readonly formattedPackage: string;
  readonly remainingText: string;
}

function parseDecimalKgToGrams(numStr: string): Grams | null {
  const normalized = numStr.replace(',', '.');
  const match = /^(\d+)(?:\.(\d{1,3}))?$/.exec(normalized);
  if (!match) return null;
  const intPart = Number.parseInt(match[1] ?? '0', 10);
  const decPart = (match[2] ?? '').padEnd(3, '0');
  const grams = intPart * 1000 + Number.parseInt(decPart, 10);
  return grams > 0 && grams <= MAX_WEIGHT_GRAMS ? grams : null;
}

function formatGramsPackage(grams: Grams): string {
  if (grams >= 1000 && grams % 1000 === 0) {
    return `${grams / 1000}kg`;
  }
  if (grams >= 1000 && grams % 100 === 0) {
    const whole = Math.floor(grams / 1000);
    const tenths = (grams % 1000) / 100;
    return `${whole},${tenths}kg`;
  }
  return `${grams}g`;
}

function extractWeight(text: string): ExtractedWeight | null {
  const working = text.trim();
  if (!working) return null;

  // 1. "meio quilo" / "meio kilo" / "meio kg"
  const halfKgRegex = /\bmeio\s+(?:quilo|kilo|kg)\b(?:\s+de\b)?/i;
  if (halfKgRegex.test(working)) {
    const remaining = working.replace(halfKgRegex, ' ').replace(/\s+/g, ' ').trim();
    return { grams: 500, formattedPackage: '500g', remainingText: remaining };
  }

  // 2. "<num> quilo(s) e meio": "1 quilo e meio", "um quilo e meio", "2 quilos e meio"
  const kgAndHalfRegex =
    /\b(\d+|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez)\s*(?:quilos?|kilos?|kg)\s+e\s+meio\b(?:\s+de\b)?/i;
  const kgAndHalfMatch = kgAndHalfRegex.exec(working);
  if (kgAndHalfMatch?.[1]) {
    const baseKg = parseSpokenIntegerTokens([kgAndHalfMatch[1]]);
    if (baseKg !== null && baseKg >= 1) {
      const grams = baseKg * 1000 + 500;
      if (grams <= MAX_WEIGHT_GRAMS) {
        const remaining = working.replace(kgAndHalfRegex, ' ').replace(/\s+/g, ' ').trim();
        return {
          grams,
          formattedPackage: formatGramsPackage(grams),
          remainingText: remaining,
        };
      }
    }
  }

  // 3. "<num> quilo(s) e <gramas> [gramas]": "1 quilo e 200", "1 quilo e 300 gramas"
  const kgAndGramsRegex =
    /\b(\d+|um|uma|dois|duas|tr[eê]s|quatro|cinco)\s*(?:quilos?|kilos?|kg)\s+e\s+(\d{1,3})\s*(?:gramas?|g)?\b(?:\s+de\b)?/i;
  const kgAndGramsMatch = kgAndGramsRegex.exec(working);
  if (kgAndGramsMatch?.[1] && kgAndGramsMatch[2]) {
    const baseKg = parseSpokenIntegerTokens([kgAndGramsMatch[1]]);
    const extraG = Number.parseInt(kgAndGramsMatch[2], 10);
    if (baseKg !== null && Number.isSafeInteger(extraG) && extraG > 0 && extraG < 1000) {
      const grams = baseKg * 1000 + extraG;
      if (grams <= MAX_WEIGHT_GRAMS) {
        const remaining = working.replace(kgAndGramsRegex, ' ').replace(/\s+/g, ' ').trim();
        return {
          grams,
          formattedPackage: formatGramsPackage(grams),
          remainingText: remaining,
        };
      }
    }
  }

  // 4. "<num decimal ou inteiro> kg/quilo(s)": "1,2 kg", "5 quilos", "1kg", "um quilo"
  const kgRegex =
    /\b(\d+(?:[.,]\d{1,3})?|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez)\s*(?:quilos?|kilos?|kg)\b(?:\s+de\b)?/i;
  const kgMatch = kgRegex.exec(working);
  if (kgMatch?.[1]) {
    const rawNum = kgMatch[1];
    let grams: Grams | null = null;
    if (/^\d/.test(rawNum)) {
      grams = parseDecimalKgToGrams(rawNum);
    } else {
      const spoken = parseSpokenIntegerTokens([rawNum]);
      if (spoken !== null && spoken > 0) {
        grams = spoken * 1000;
      }
    }
    if (grams !== null && grams <= MAX_WEIGHT_GRAMS) {
      const remaining = working.replace(kgRegex, ' ').replace(/\s+/g, ' ').trim();
      return {
        grams,
        formattedPackage: formatGramsPackage(grams),
        remainingText: remaining,
      };
    }
  }

  // 5. "<num> gramas / g": "500 gramas", "300g", "trezentas gramas", "quinhentas gramas"
  const gramsRegex =
    /\b(\d{1,5}|cem|duzent[ao]s|trezent[ao]s|quatrocent[ao]s|quinhent[ao]s|seiscent[ao]s|setecent[ao]s|oitocent[ao]s|novecent[ao]s)\s*(?:gramas?|gr|g)\b(?:\s+de\b)?/i;
  const gramsMatch = gramsRegex.exec(working);
  if (gramsMatch?.[1]) {
    const rawNum = gramsMatch[1];
    const grams = /^\d+$/.test(rawNum)
      ? Number.parseInt(rawNum, 10)
      : parseSpokenIntegerTokens([rawNum]);
    if (grams !== null && grams > 0 && grams <= MAX_WEIGHT_GRAMS) {
      const remaining = working.replace(gramsRegex, ' ').replace(/\s+/g, ' ').trim();
      return {
        grams,
        formattedPackage: formatGramsPackage(grams),
        remainingText: remaining,
      };
    }
  }

  return null;
}

// ---------- Normalização de medidas de embalagem no nome (L, ml, un) ----------

function normalizePackageUnitsInName(text: string): string {
  let result = text;
  // "2 litros" / "1 litro" -> "2L" / "1L"
  result = result.replace(/\b(\d+(?:[.,]\d{1,2})?)\s*litros?\b/gi, '$1L');
  result = result.replace(/\bum\s+litro\b/gi, '1L');
  // "500 ml" -> "500ml"
  result = result.replace(/\b(\d+)\s*ml\b/gi, '$1ml');
  // "30 unidades" -> "30un"
  result = result.replace(/\b(\d+)\s*unid(?:ades?)?\b/gi, '$1un');
  return result.replace(/\s+/g, ' ').trim();
}

// ---------- Extração de quantidade inicial ----------

interface ExtractedQuantity {
  readonly quantity: number;
  readonly hadExplicitQuantity: boolean;
  readonly remainingText: string;
}

function extractLeadingQuantity(text: string): ExtractedQuantity {
  const trimmed = text.trim();
  if (!trimmed) return { quantity: 1, hadExplicitQuantity: false, remainingText: '' };

  // "2x creme de leite" ou "2 x creme de leite"
  const multMatch = /^(\d{1,3})\s*x\s+(.+)$/i.exec(trimmed);
  if (multMatch?.[1] && multMatch[2]) {
    const qty = Math.min(Math.max(1, Number.parseInt(multMatch[1], 10)), MAX_QUANTITY);
    return { quantity: qty, hadExplicitQuantity: true, remainingText: multMatch[2].trim() };
  }

  // "meia dúzia de ovos"
  const halfDozenMatch = /^meia\s+d[uú]zia(?:\s+de)?\s+(.+)$/i.exec(trimmed);
  if (halfDozenMatch?.[1]) {
    return { quantity: 6, hadExplicitQuantity: true, remainingText: halfDozenMatch[1].trim() };
  }

  // "uma dúzia de ovos" / "1 dúzia de ovos"
  const dozenMatch = /^(?:1|uma?)\s+d[uú]zia(?:\s+de)?\s+(.+)$/i.exec(trimmed);
  if (dozenMatch?.[1]) {
    return { quantity: 12, hadExplicitQuantity: true, remainingText: dozenMatch[1].trim() };
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) {
    return { quantity: 1, hadExplicitQuantity: false, remainingText: trimmed };
  }

  // Não consumir se o número inicial for seguido de unidade de peso/volume (ex.: "1 litro de leite", "500 gramas de patinho")
  const consumedNum = consumeSpokenIntegerAt(tokens, 0);
  if (!consumedNum || consumedNum.consumed >= tokens.length) {
    return { quantity: 1, hadExplicitQuantity: false, remainingText: trimmed };
  }

  const nextTokenNorm = stripAccents(tokens[consumedNum.consumed] ?? '').toLowerCase();
  if (
    /^(?:quilos?|kilos?|kg|gramas?|gr|g|litros?|l|ml)$/.test(nextTokenNorm)
  ) {
    return { quantity: 1, hadExplicitQuantity: false, remainingText: trimmed };
  }

  const qty = Math.min(Math.max(1, consumedNum.value), MAX_QUANTITY);
  let idx = consumedNum.consumed;

  // Opcionalmente consome substantivo de embalagem ("pacotes de", "caixas de", "latas de")
  if (idx < tokens.length && PACKAGE_NOUNS.has(nextTokenNorm)) {
    // Só consome substantivo de embalagem se ainda sobrar nome de produto depois
    const afterPkgIdx = idx + 1;
    const afterPkgNorm = stripAccents(tokens[afterPkgIdx] ?? '').toLowerCase();
    const skipDe = afterPkgNorm === 'de' || afterPkgNorm === 'da' || afterPkgNorm === 'do';
    const nameStart = skipDe ? afterPkgIdx + 1 : afterPkgIdx;
    if (nameStart < tokens.length) {
      idx = nameStart;
    }
  } else {
    // "2 de leite" -> remove "de" solto se houver
    const maybeDe = stripAccents(tokens[idx] ?? '').toLowerCase();
    if (maybeDe === 'de' && idx + 1 < tokens.length) {
      idx += 1;
    }
  }

  const remaining = tokens.slice(idx).join(' ').trim();
  if (!remaining) {
    return { quantity: 1, hadExplicitQuantity: false, remainingText: trimmed };
  }

  return { quantity: qty, hadExplicitQuantity: true, remainingText: remaining };
}

// ---------- API Pública ----------

export function parseVoiceInput(
  transcript: string,
  learnedMap?: ReadonlyMap<string, CategoryId>,
): VoiceParsedDraft | null {
  const rawTranscript = transcript.trim();
  if (!rawTranscript) return null;

  // Remove pontuação solta nas extremidades e comandos iniciais ("adicionar ...", "colocar ...")
  let working = rawTranscript
    .normalize('NFC')
    .replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, '')
    .replace(LEADING_FILLER_REGEX, '')
    .trim();

  if (!working) return null;

  // 1. Extrai preço do final (se houver)
  let unitPriceCentavos: Centavos | null = null;
  let scaleLabelTotalCentavos: Centavos | null = null;
  let priceWasPerKg = false;

  const extractedPrice = extractTrailingPrice(working);
  if (extractedPrice) {
    priceWasPerKg = extractedPrice.isPerKg;
    if (extractedPrice.isScaleTotal) {
      scaleLabelTotalCentavos = extractedPrice.centavos;
    } else {
      unitPriceCentavos = extractedPrice.centavos;
    }
    working = extractedPrice.remainingText;
  }

  if (!working) return null;

  // 2. Extrai quantidade inicial (antes do peso, mas sem roubar "1 quilo de ...")
  const { quantity: parsedQty, hadExplicitQuantity, remainingText: afterQty } =
    extractLeadingQuantity(working);
  working = afterQty;

  // 3. Extrai peso falado (ex.: "meio quilo", "500 gramas", "1 quilo e meio", "1,2 kg", "5 quilos")
  const extractedWeight = extractWeight(working);
  const nameWithoutWeight = extractedWeight ? extractedWeight.remainingText : working;

  // Normaliza unidades de volume/embalagem restantes ("2 litros" -> "2L")
  const cleanedBaseName = normalizePackageUnitsInName(nameWithoutWeight)
    .replace(/^(?:de|da|do|dos|das)\s+/i, '')
    .replace(/\s+(?:de|da|do|por|a)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanedBaseName) return null;

  const normBaseName = stripAccents(cleanedBaseName).toLowerCase();
  const classification = classifyProduct(cleanedBaseName, learnedMap);

  // Decide se o peso extraído pertence à embalagem de um produto embalado (ex.: "Arroz 5kg")
  // ou se é um item vendido a granel por peso (ex.: "Patinho", 500g)
  const isPackaged = isPackagedName(normBaseName);
  const isWeighable = isWeighableName(normBaseName, classification.categoryId);

  let finalName = capitalizeFirst(cleanedBaseName);
  let pricingType: 'unit' | 'weight' = 'unit';
  let quantity = parsedQty;
  let weightGrams: number | null = null;

  if (extractedWeight) {
    if (isPackaged && !priceWasPerKg) {
      // Preserva embalagem no nome (ex.: "arroz 5 quilos" -> "Arroz 5kg", pricingType: 'unit')
      finalName = `${capitalizeFirst(cleanedBaseName)} ${extractedWeight.formattedPackage}`;
      pricingType = 'unit';
      weightGrams = null;
    } else {
      pricingType = 'weight';
      weightGrams = extractedWeight.grams;
      quantity = 1;
    }
  } else if (priceWasPerKg || (isWeighable && !hadExplicitQuantity)) {
    pricingType = 'weight';
    weightGrams = null;
    quantity = 1;
  }

  // Se scaleLabelTotalCentavos foi detectado em item unitário (ex.: "creme de leite deu 3 e 40"),
  // promove para unitPriceCentavos quando quantity === 1
  if (pricingType === 'unit' && scaleLabelTotalCentavos !== null && unitPriceCentavos === null) {
    if (quantity === 1) {
      unitPriceCentavos = scaleLabelTotalCentavos;
      scaleLabelTotalCentavos = null;
    }
  }

  // Reclassifica com o nome final caso a embalagem ajude ou learnedMap tenha entrada exata
  const finalCategory = classifyProduct(finalName, learnedMap).categoryId;

  return {
    name: finalName,
    categoryId: finalCategory,
    pricingType,
    quantity,
    weightGrams,
    unitPriceCentavos,
    scaleLabelTotalCentavos,
    rawTranscript,
  };
}
