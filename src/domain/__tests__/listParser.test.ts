import { describe, expect, it } from 'vitest';
import { parseWhatsAppList } from '../listParser';

describe('listParser.ts — Parser Offline de Listas Coladas do WhatsApp (7 Estágios)', () => {
  it('interpreta corretamente todos os exemplos canônicos da Seção 6', () => {
    const raw = `
[09:15, 04/04/2026] Mãe: Bom dia filho
2x creme de leite
creme de leite 3,40
1,5kg patinho
500g queijo mussarela
- arroz 5kg (2)
• 3 detegente
🥩 picanha 1,2kg R$ 79,90/kg
leite integral 4,89, 2x café 500g
`;

    const result = parseWhatsAppList(raw);
    expect(result.ignoredLines.length).toBeGreaterThanOrEqual(1);

    const byRaw = (fragment: string) =>
      result.items.find((i) => i.rawInput.includes(fragment));

    // 2x creme de leite -> laticinios, unit, qty 2
    const creme1 = byRaw('2x creme de leite');
    expect(creme1).toBeDefined();
    expect(creme1?.categoryId).toBe('laticinios');
    expect(creme1?.pricingType).toBe('unit');
    expect(creme1?.quantity).toBe(2);

    // creme de leite 3,40 -> laticinios, unit, 340 centavos, duplicata no lote
    const creme2 = byRaw('creme de leite 3,40');
    expect(creme2?.categoryId).toBe('laticinios');
    expect(creme2?.unitPriceCentavos).toBe(340);
    expect(creme2?.isDuplicate).toBe(true);
    expect(creme2?.duplicateSource).toBe('batch');

    // 1,5kg patinho -> acougue, weight, 1500g
    const patinho = byRaw('1,5kg patinho');
    expect(patinho?.categoryId).toBe('acougue');
    expect(patinho?.pricingType).toBe('weight');
    expect(patinho?.weightGrams).toBe(1500);

    // 500g queijo mussarela -> laticinios, weight, 500g
    const queijo = byRaw('500g queijo mussarela');
    expect(queijo?.categoryId).toBe('laticinios');
    expect(queijo?.pricingType).toBe('weight');
    expect(queijo?.weightGrams).toBe(500);

    // - arroz 5kg (2) -> mercearia, unit, qty 2, packageLabel "5kg"
    const arroz = byRaw('arroz 5kg');
    expect(arroz?.categoryId).toBe('mercearia');
    expect(arroz?.pricingType).toBe('unit');
    expect(arroz?.quantity).toBe(2);
    expect(arroz?.packageLabel).toBe('5kg');

    // • 3 detegente -> limpeza, typo corrigido para Detergente, qty 3
    const det = byRaw('detegente');
    expect(det?.categoryId).toBe('limpeza');
    expect(det?.name).toBe('Detergente');
    expect(det?.quantity).toBe(3);

    // 🥩 picanha 1,2kg R$ 79,90/kg -> acougue, weight 1200g, 7990/kg, total 9588
    const picanha = byRaw('picanha');
    expect(picanha?.categoryId).toBe('acougue');
    expect(picanha?.pricingType).toBe('weight');
    expect(picanha?.weightGrams).toBe(1200);
    expect(picanha?.unitPriceCentavos).toBe(7990);
    expect(picanha?.estimatedTotalCentavos).toBe(9588);
    expect(picanha?.priceNeedsConfirmation).toBe(false);

    // leite integral 4,89, 2x café 500g -> vírgula após preço separa em 2 itens!
    const leite = byRaw('leite integral');
    expect(leite?.categoryId).toBe('laticinios');
    expect(leite?.unitPriceCentavos).toBe(489);

    const cafe = byRaw('café 500g');
    expect(cafe?.categoryId).toBe('mercearia');
    expect(cafe?.quantity).toBe(2);
    expect(cafe?.packageLabel).toBe('500g');
  });

  it('respeita precedência de termos compostos e itens de borda (aveia, achocolatado, leite de coco, água sanitária)', () => {
    const raw = `
aveia em flocos
achocolatado 400g
leite de coco 200ml
água sanitária 2L
peito de peru 300g
pão de queijo
item misterioso xyz
`;
    const { items } = parseWhatsAppList(raw);
    const find = (sub: string) => items.find((i) => i.normalizedName.includes(sub));

    expect(find('aveia')?.categoryId).toBe('padaria');
    expect(find('achocolatado')?.categoryId).toBe('padaria');
    expect(find('leite de coco')?.categoryId).toBe('mercearia');
    expect(find('agua sanitaria')?.categoryId).toBe('limpeza');
    expect(find('peito de peru')?.categoryId).toBe('laticinios');
    expect(find('pao de queijo')?.categoryId).toBe('padaria');

    const unknown = find('misterioso');
    expect(unknown?.categoryId).toBe('outros');
    expect(unknown?.confidence).toBe('low');
  });

  it('detecta duplicidade contra sessão existente e usa cabeçalho de seção como fallback', () => {
    const raw = `
AÇOUGUE:
corte especial da casa
2x arroz 5kg
`;
    const existingKeys = new Set<string>(['arroz::5kg']);
    const { items } = parseWhatsAppList(raw, { existingDedupeKeys: existingKeys });

    expect(items[0]?.categoryId).toBe('acougue');
    expect(items[0]?.confidence).toBe('medium');

    expect(items[1]?.isDuplicate).toBe(true);
    expect(items[1]?.duplicateSource).toBe('session');
  });
});
