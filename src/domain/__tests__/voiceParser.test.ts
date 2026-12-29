import { describe, expect, it } from 'vitest';
import type { CategoryId } from '../types';
import { parseVoiceInput } from '../voiceParser';

describe('voiceParser.ts — Parser de Voz Natural PT-BR (zero float)', () => {
  it('retorna null para entrada vazia ou apenas pontuação', () => {
    expect(parseVoiceInput('')).toBeNull();
    expect(parseVoiceInput('   ')).toBeNull();
    expect(parseVoiceInput('...')).toBeNull();
  });

  it('interpreta quantidade numérica + nome + preço falado "3 e 40"', () => {
    const draft = parseVoiceInput('2 creme de leite 3 e 40');
    expect(draft).toEqual({
      name: 'Creme de leite',
      categoryId: 'laticinios',
      pricingType: 'unit',
      quantity: 2,
      weightGrams: null,
      unitPriceCentavos: 340,
      scaleLabelTotalCentavos: null,
      rawTranscript: '2 creme de leite 3 e 40',
    });
  });

  it('interpreta quantidade por extenso + preço completo "3 reais e 40 centavos"', () => {
    const draft = parseVoiceInput('três creme de leite por 3 reais e 40 centavos');
    expect(draft).toMatchObject({
      name: 'Creme de leite',
      categoryId: 'laticinios',
      pricingType: 'unit',
      quantity: 3,
      unitPriceCentavos: 340,
    });
  });

  it('interpreta "2x" e "3 pacotes de" e "2 caixas de"', () => {
    expect(parseVoiceInput('2x detergente 2 e 50')).toMatchObject({
      name: 'Detergente',
      categoryId: 'limpeza',
      quantity: 2,
      unitPriceCentavos: 250,
    });

    expect(parseVoiceInput('3 pacotes de macarrão 4 e 99')).toMatchObject({
      name: 'Macarrão',
      categoryId: 'outros',
      quantity: 3,
      unitPriceCentavos: 499,
    });

    expect(parseVoiceInput('2 caixas de leite integral 5 reais')).toMatchObject({
      name: 'Leite integral',
      categoryId: 'laticinios',
      quantity: 2,
      unitPriceCentavos: 500,
    });
  });

  it('interpreta quantidades por extenso de um/uma até dez', () => {
    expect(parseVoiceInput('um sabonete 3 reais')).toMatchObject({
      name: 'Sabonete',
      categoryId: 'higiene',
      quantity: 1,
      unitPriceCentavos: 300,
    });
    expect(parseVoiceInput('uma manteiga 12 e 50')).toMatchObject({
      name: 'Manteiga',
      categoryId: 'laticinios',
      quantity: 1,
      unitPriceCentavos: 1250,
    });
    expect(parseVoiceInput('duas latas de milho verde')).toMatchObject({
      name: 'Milho verde',
      categoryId: 'outros',
      quantity: 2,
      unitPriceCentavos: null,
    });
    expect(parseVoiceInput('quatro sabonetes')).toMatchObject({
      quantity: 4,
      categoryId: 'higiene',
    });
    expect(parseVoiceInput('cinco detergentes')).toMatchObject({
      quantity: 5,
      categoryId: 'limpeza',
    });
    expect(parseVoiceInput('seis iogurtes')).toMatchObject({
      quantity: 6,
      categoryId: 'laticinios',
    });
    expect(parseVoiceInput('sete pães')).toMatchObject({
      quantity: 7,
      categoryId: 'outros',
    });
    expect(parseVoiceInput('oito cervejas')).toMatchObject({
      quantity: 8,
      categoryId: 'outros',
    });
    expect(parseVoiceInput('nove refrigerantes')).toMatchObject({
      quantity: 9,
      categoryId: 'outros',
    });
    expect(parseVoiceInput('dez pães franceses')).toMatchObject({
      quantity: 10,
      categoryId: 'outros',
    });
  });

  it('interpreta preços por extenso simples e compostos', () => {
    expect(parseVoiceInput('detergente dois e cinquenta')).toMatchObject({
      name: 'Detergente',
      unitPriceCentavos: 250,
    });

    expect(parseVoiceInput('molho de tomate quatro e noventa e nove')).toMatchObject({
      name: 'Molho de tomate',
      categoryId: 'outros',
      unitPriceCentavos: 499,
    });

    expect(parseVoiceInput('café dez reais')).toMatchObject({
      name: 'Café',
      categoryId: 'outros',
      unitPriceCentavos: 1000,
    });

    expect(parseVoiceInput('arroz vinte e cinco reais')).toMatchObject({
      name: 'Arroz',
      categoryId: 'outros',
      unitPriceCentavos: 2500,
    });

    expect(parseVoiceInput('queijo trinta e dois e cinquenta')).toMatchObject({
      name: 'Queijo',
      categoryId: 'laticinios',
      unitPriceCentavos: 3250,
    });

    expect(parseVoiceInput('patinho quarenta e oito e noventa')).toMatchObject({
      name: 'Patinho',
      categoryId: 'acougue',
      unitPriceCentavos: 4890,
    });

    expect(parseVoiceInput('picanha cento e vinte reais')).toMatchObject({
      name: 'Picanha',
      categoryId: 'acougue',
      unitPriceCentavos: 12000,
    });

    expect(parseVoiceInput('detergente dois e noventa e nove')).toMatchObject({
      name: 'Detergente',
      categoryId: 'limpeza',
      unitPriceCentavos: 299,
    });

    expect(parseVoiceInput('café dez e cinquenta')).toMatchObject({
      name: 'Café',
      categoryId: 'outros',
      unitPriceCentavos: 1050,
    });

    expect(parseVoiceInput('leite cinco reais e vinte centavos')).toMatchObject({
      name: 'Leite',
      categoryId: 'laticinios',
      unitPriceCentavos: 520,
    });

    expect(parseVoiceInput('pão francês cinquenta centavos')).toMatchObject({
      name: 'Pão francês',
      categoryId: 'outros',
      unitPriceCentavos: 50,
    });

    expect(parseVoiceInput('queijo minas vinte e cinco e noventa')).toMatchObject({
      name: 'Queijo minas',
      categoryId: 'laticinios',
      unitPriceCentavos: 2590,
    });
  });

  it('interpreta formato de hora do Google/Apple STT ("3:40", "42:90", "5:00")', () => {
    expect(parseVoiceInput('creme de leite 3:40')).toMatchObject({
      name: 'Creme de leite',
      categoryId: 'laticinios',
      quantity: 1,
      unitPriceCentavos: 340,
    });

    expect(parseVoiceInput('queijo 42:90')).toMatchObject({
      name: 'Queijo',
      categoryId: 'laticinios',
      unitPriceCentavos: 4290,
    });

    expect(parseVoiceInput('leite 5:00')).toMatchObject({
      name: 'Leite',
      categoryId: 'laticinios',
      unitPriceCentavos: 500,
    });

    expect(parseVoiceInput('2 creme de leite 3:40')).toMatchObject({
      name: 'Creme de leite',
      categoryId: 'laticinios',
      quantity: 2,
      unitPriceCentavos: 340,
    });
  });

  it('interpreta espaço sem "e", ponto decimal e 1 dígito após vírgula/ponto ("3 40", "2.49", "48,9")', () => {
    expect(parseVoiceInput('creme de leite 3 40')).toMatchObject({
      name: 'Creme de leite',
      categoryId: 'laticinios',
      unitPriceCentavos: 340,
    });

    expect(parseVoiceInput('2 creme de leite 3 40')).toMatchObject({
      name: 'Creme de leite',
      categoryId: 'laticinios',
      quantity: 2,
      unitPriceCentavos: 340,
    });

    expect(parseVoiceInput('detergente 2.49')).toMatchObject({
      name: 'Detergente',
      categoryId: 'limpeza',
      unitPriceCentavos: 249,
    });

    expect(parseVoiceInput('patinho 48,9')).toMatchObject({
      name: 'Patinho',
      categoryId: 'acougue',
      unitPriceCentavos: 4890,
    });

    expect(parseVoiceInput('patinho 48.9')).toMatchObject({
      name: 'Patinho',
      categoryId: 'acougue',
      unitPriceCentavos: 4890,
    });
  });

  it('interpreta conectores falados reais ("por", "custou", "tá", "a", "de", "valor", "preço")', () => {
    expect(parseVoiceInput('creme de leite por 3 e 40')).toMatchObject({
      name: 'Creme de leite',
      categoryId: 'laticinios',
      unitPriceCentavos: 340,
    });

    expect(parseVoiceInput('manteiga custou 12,50')).toMatchObject({
      name: 'Manteiga',
      categoryId: 'laticinios',
      unitPriceCentavos: 1250,
    });

    expect(parseVoiceInput('requeijão tá 8 e 90')).toMatchObject({
      name: 'Requeijão',
      categoryId: 'laticinios',
      unitPriceCentavos: 890,
    });

    expect(parseVoiceInput('leite a 4 reais')).toMatchObject({
      name: 'Leite',
      categoryId: 'laticinios',
      unitPriceCentavos: 400,
    });

    expect(parseVoiceInput('queijo de 15 e 50')).toMatchObject({
      name: 'Queijo',
      categoryId: 'laticinios',
      unitPriceCentavos: 1550,
    });

    expect(parseVoiceInput('azeite valor 22 reais')).toMatchObject({
      name: 'Azeite',
      categoryId: 'outros',
      unitPriceCentavos: 2200,
    });

    expect(parseVoiceInput('sabonete preço 9,99')).toMatchObject({
      name: 'Sabonete',
      categoryId: 'higiene',
      unitPriceCentavos: 999,
    });

    expect(parseVoiceInput('detergente tá por 2,49')).toMatchObject({
      name: 'Detergente',
      categoryId: 'limpeza',
      unitPriceCentavos: 249,
    });
  });

  it('interpreta preço no INÍCIO da frase sem confundir com peso ou quantidade', () => {
    expect(parseVoiceInput('3 e 40 creme de leite')).toMatchObject({
      name: 'Creme de leite',
      categoryId: 'laticinios',
      quantity: 1,
      unitPriceCentavos: 340,
    });

    expect(parseVoiceInput('R$ 3,40 creme de leite')).toMatchObject({
      name: 'Creme de leite',
      categoryId: 'laticinios',
      quantity: 1,
      unitPriceCentavos: 340,
    });

    expect(parseVoiceInput('3:40 creme de leite')).toMatchObject({
      name: 'Creme de leite',
      categoryId: 'laticinios',
      unitPriceCentavos: 340,
    });

    expect(parseVoiceInput('25 reais arroz 5 kg')).toMatchObject({
      name: 'Arroz 5kg',
      categoryId: 'outros',
      pricingType: 'unit',
      unitPriceCentavos: 2500,
    });

    expect(parseVoiceInput('R$ 3,40 2 creme de leite')).toMatchObject({
      name: 'Creme de leite',
      categoryId: 'laticinios',
      quantity: 2,
      unitPriceCentavos: 340,
    });

    // Proteção: "1,5 kg patinho" NÃO pode virar preço!
    expect(parseVoiceInput('1,5 kg patinho')).toMatchObject({
      name: 'Patinho',
      categoryId: 'acougue',
      pricingType: 'weight',
      weightGrams: 1500,
      unitPriceCentavos: null,
    });
  });

  it('protege embalagens contra confusão com preço ("arroz 5 kg 25 reais", "leite 1 litro 4 e 80")', () => {
    expect(parseVoiceInput('arroz 5 kg 25 reais')).toMatchObject({
      name: 'Arroz 5kg',
      categoryId: 'outros',
      pricingType: 'unit',
      quantity: 1,
      weightGrams: null,
      unitPriceCentavos: 2500,
    });

    expect(parseVoiceInput('leite 1 litro 4 e 80')).toMatchObject({
      name: 'Leite 1L',
      categoryId: 'laticinios',
      pricingType: 'unit',
      quantity: 1,
      weightGrams: null,
      unitPriceCentavos: 480,
    });

    expect(parseVoiceInput('arroz 5 kg')).toMatchObject({
      name: 'Arroz 5kg',
      categoryId: 'outros',
      pricingType: 'unit',
      unitPriceCentavos: null,
    });
  });

  it('interpreta preço formatado pelo Web Speech com R$ e vírgula ("R$ 12,50")', () => {
    const draft = parseVoiceInput('manteiga R$ 12,50');
    expect(draft).toMatchObject({
      name: 'Manteiga',
      categoryId: 'laticinios',
      pricingType: 'unit',
      quantity: 1,
      unitPriceCentavos: 1250,
    });
  });

  it('interpreta preço por quilo com conector "a"', () => {
    expect(parseVoiceInput('tomate a 6 e 50 o quilo')).toMatchObject({
      name: 'Tomate',
      categoryId: 'hortifruti',
      pricingType: 'weight',
      unitPriceCentavos: 650,
    });

    expect(parseVoiceInput('papel higiênico de 24 reais')).toMatchObject({
      name: 'Papel higiênico',
      categoryId: 'higiene',
      unitPriceCentavos: 2400,
    });
  });

  it('retorna unitPriceCentavos null quando usuário não fala preço (pronto para teclado numérico)', () => {
    expect(parseVoiceInput('2 creme de leite')).toEqual({
      name: 'Creme de leite',
      categoryId: 'laticinios',
      pricingType: 'unit',
      quantity: 2,
      weightGrams: null,
      unitPriceCentavos: null,
      scaleLabelTotalCentavos: null,
      rawTranscript: '2 creme de leite',
    });

    expect(parseVoiceInput('patinho')).toEqual({
      name: 'Patinho',
      categoryId: 'acougue',
      pricingType: 'weight',
      quantity: 1,
      weightGrams: null,
      unitPriceCentavos: null,
      scaleLabelTotalCentavos: null,
      rawTranscript: 'patinho',
    });
  });

  it('preserva embalagem no nome para produtos embalados ("arroz 5 quilos 25 reais")', () => {
    const draft = parseVoiceInput('arroz 5 quilos 25 reais');
    expect(draft).toEqual({
      name: 'Arroz 5kg',
      categoryId: 'outros',
      pricingType: 'unit',
      quantity: 1,
      weightGrams: null,
      unitPriceCentavos: 2500,
      scaleLabelTotalCentavos: null,
      rawTranscript: 'arroz 5 quilos 25 reais',
    });
  });

  it('preserva embalagem com quantidade ("2 pacotes de arroz 5 quilos 25 reais")', () => {
    const draft = parseVoiceInput('2 pacotes de arroz 5 quilos 25 reais');
    expect(draft).toMatchObject({
      name: 'Arroz 5kg',
      categoryId: 'outros',
      pricingType: 'unit',
      quantity: 2,
      weightGrams: null,
      unitPriceCentavos: 2500,
    });
  });

  it('interpreta pesos falados para carnes, frios e hortifruti ("meio quilo", "500 gramas", "1 quilo e meio", "1,2 kg", "300g")', () => {
    expect(parseVoiceInput('meio quilo de queijo mussarela 48 e 90')).toMatchObject({
      name: 'Queijo mussarela',
      categoryId: 'laticinios',
      pricingType: 'weight',
      quantity: 1,
      weightGrams: 500,
      unitPriceCentavos: 4890,
    });

    expect(parseVoiceInput('500 gramas de patinho 42 reais')).toMatchObject({
      name: 'Patinho',
      categoryId: 'acougue',
      pricingType: 'weight',
      weightGrams: 500,
      unitPriceCentavos: 4200,
    });

    expect(parseVoiceInput('acém 1 quilo e meio 38 e 90')).toMatchObject({
      name: 'Acém',
      categoryId: 'acougue',
      pricingType: 'weight',
      weightGrams: 1500,
      unitPriceCentavos: 3890,
    });

    expect(parseVoiceInput('peito de frango 1,2 kg 22 e 50')).toMatchObject({
      name: 'Peito de frango',
      categoryId: 'acougue',
      pricingType: 'weight',
      weightGrams: 1200,
      unitPriceCentavos: 2250,
    });

    expect(parseVoiceInput('300g de presunto')).toMatchObject({
      name: 'Presunto',
      categoryId: 'laticinios',
      pricingType: 'weight',
      weightGrams: 300,
      unitPriceCentavos: null,
    });
  });

  it('suporta etiqueta da balança ("deu" / "total" / "etiqueta") em itens pesáveis', () => {
    const draft = parseVoiceInput('meio quilo de patinho deu 24 e 45');
    expect(draft).toMatchObject({
      name: 'Patinho',
      categoryId: 'acougue',
      pricingType: 'weight',
      weightGrams: 500,
      unitPriceCentavos: null,
      scaleLabelTotalCentavos: 2445,
    });
  });

  it('normaliza volumes e unidades no nome ("refrigerante 2 litros 8 e 50", "ovos 30 unidades 19 e 90")', () => {
    expect(parseVoiceInput('refrigerante 2 litros 8 e 50')).toMatchObject({
      name: 'Refrigerante 2L',
      categoryId: 'outros',
      pricingType: 'unit',
      quantity: 1,
      unitPriceCentavos: 850,
    });

    expect(parseVoiceInput('ovos 30 unidades 19 e 90')).toMatchObject({
      name: 'Ovos 30un',
      categoryId: 'acougue',
      pricingType: 'unit',
      quantity: 1,
      unitPriceCentavos: 1990,
    });
  });

  it('remove verbos de comando iniciais ("adicionar", "colocar")', () => {
    expect(parseVoiceInput('adicionar 2 sabão em pó 18 e 90')).toMatchObject({
      name: 'Sabão em pó',
      categoryId: 'limpeza',
      quantity: 2,
      unitPriceCentavos: 1890,
    });
  });

  it('respeita learnedMap na classificação automática', () => {
    const learned = new Map<string, CategoryId>([['creme de leite', 'outros']]);
    const draft = parseVoiceInput('2 creme de leite 3 e 40', learned);
    expect(draft?.categoryId).toBe('outros');
  });

  it('interpreta valores só em centavos ("90 centavos") e preserva inteiros seguros', () => {
    const draft = parseVoiceInput('pão francês 90 centavos');
    expect(draft).toMatchObject({
      name: 'Pão francês',
      categoryId: 'outros',
      unitPriceCentavos: 90,
    });
    expect(Number.isSafeInteger(draft?.unitPriceCentavos)).toBe(true);
  });
});
