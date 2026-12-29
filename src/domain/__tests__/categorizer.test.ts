import { describe, expect, it } from 'vitest';
import { classifyProduct, normalizeProductKey } from '../categorizer';
import type { CategoryId } from '../types';

describe('categorizer.ts — Motor de Auto-Categorização Brasileira (6 Categorias)', () => {
  it('normaliza chaves de produto removendo acentos, pontuação e quantidades soltas', () => {
    expect(normalizeProductKey('  2x Creme de Leite 200g  ')).toBe('creme de leite');
    expect(normalizeProductKey('Arroz Tipo 1 - 5kg (2)')).toBe('arroz tipo');
    expect(normalizeProductKey('Água Sanitária 2L')).toBe('agua sanitaria');
    expect(normalizeProductKey('Pão de Queijo R$ 14,90')).toBe('pao de queijo');
    expect(normalizeProductKey('Rap10 Integral')).toBe('rap10 integral');
    expect(normalizeProductKey('   ')).toBe('');
  });

  it('acerta todas as pegadinhas compostas do mercado brasileiro', () => {
    const trickyCases: readonly (readonly [string, CategoryId])[] = [
      ['Molho de tomate', 'outros'],
      ['Extrato de tomate', 'outros'],
      ['Polpa de tomate', 'outros'],
      ['Batata palha', 'outros'],
      ['Milho verde', 'outros'],
      ['Ervilha em lata', 'outros'],
      ['Leite condensado', 'outros'],
      ['Leite em pó', 'outros'],
      ['Leite de coco', 'outros'],
      ['Creme de leite', 'laticinios'],
      ['Peito de peru', 'laticinios'],
      ['Peito de frango', 'acougue'],
      ['Pão de queijo', 'outros'],
      ['Café solúvel', 'outros'],
      ['Granola matinal', 'outros'],
      ['Mistura para bolo', 'outros'],
      ['Água sanitária', 'limpeza'],
      ['Papel toalha', 'limpeza'],
      ['Papel alumínio', 'limpeza'],
      ['Papel manteiga', 'limpeza'],
      ['Papel higiênico', 'higiene'],
      ['Creme dental', 'higiene'],
      ['Creme de pentear', 'higiene'],
      ['Suco de laranja', 'outros'],
      ['Água de coco', 'outros'],
      ['Chá gelado', 'outros'],
      ['Coco verde', 'hortifruti'],
      ['Batata doce', 'hortifruti'],
    ];

    for (const [product, expected] of trickyCases) {
      const result = classifyProduct(product);
      expect(result, `Falhou para "${product}"`).toEqual({
        categoryId: expected,
        source: 'rule',
      });
    }
  });

  it('classifica corretamente 35+ produtos reais brasileiros nas 6 categorias', () => {
    const realProducts: readonly (readonly [string, CategoryId])[] = [
      // Geral & Extras (despensa, padaria, bebidas)
      ['Arroz 5kg', 'outros'],
      ['Feijão carioca 1kg', 'outros'],
      ['Azeite de oliva', 'outros'],
      ['Óleo de soja 900ml', 'outros'],
      ['Macarrão espaguete', 'outros'],
      ['Café tradicional 500g', 'outros'],
      ['Maionese Hellmanns', 'outros'],
      ['Bolacha recheada', 'outros'],
      ['Grão de bico', 'outros'],
      ['Tapioca hidratada', 'outros'],
      ['Pão francês', 'outros'],
      ['Pão de forma integral', 'outros'],
      ['Bisnaguinha', 'outros'],
      ['Aveia em flocos', 'outros'],
      ['Nescau 400g', 'outros'],
      ['Sucrilhos Kellogg', 'outros'],
      ['Água mineral sem gás', 'outros'],
      ['Coca-Cola 2L', 'outros'],
      ['Guaraná Antarctica', 'outros'],
      ['Cerveja lata', 'outros'],
      ['Gatorade limão', 'outros'],
      ['Red Bull', 'outros'],

      // Laticínios & Queijos
      ['Leite integral 1L', 'laticinios'],
      ['Queijo mussarela fatiado', 'laticinios'],
      ['Requeijão cremoso', 'laticinios'],
      ['Manteiga com sal', 'laticinios'],
      ['Iogurte natural', 'laticinios'],
      ['Presunto cozido', 'laticinios'],

      // Açougue & Proteínas
      ['Carne moída patinho', 'acougue'],
      ['Filé de frango 1kg', 'acougue'],
      ['Linguiça toscana', 'acougue'],
      ['Tilápia fresca', 'acougue'],
      ['Cartela de ovos', 'acougue'],
      ['Bacon em cubos', 'acougue'],

      // Hortifruti
      ['Tomate italiano', 'hortifruti'],
      ['Cebola roxa', 'hortifruti'],
      ['Banana prata', 'hortifruti'],
      ['Alface crespa', 'hortifruti'],
      ['Cheiro verde', 'hortifruti'],
      ['Mexerica ponkan', 'hortifruti'],

      // Limpeza & Casa
      ['Detergente neutro', 'limpeza'],
      ['Sabão em pó Omo', 'limpeza'],
      ['Amaciante Downy', 'limpeza'],
      ['Desinfetante Pinho Sol', 'limpeza'],
      ['Esponja de aço Bombril', 'limpeza'],
      ['Saco de lixo 50L', 'limpeza'],
      ['Álcool 70 limpeza', 'limpeza'],

      // Higiene Pessoal
      ['Sabonete Dove', 'higiene'],
      ['Shampoo anticaspa', 'higiene'],
      ['Desodorante Rexona', 'higiene'],
      ['Fio dental', 'higiene'],
      ['Fralda descartável', 'higiene'],
      ['Protetor solar FPS 50', 'higiene'],
      ['Band-aid', 'higiene'],
    ];

    for (const [product, expected] of realProducts) {
      const result = classifyProduct(product);
      expect(result, `Falhou para "${product}"`).toEqual({
        categoryId: expected,
        source: 'rule',
      });
    }
  });

  it('suporta plurais simples em português e typos comuns', () => {
    expect(classifyProduct('Tomates')).toEqual({ categoryId: 'hortifruti', source: 'rule' });
    expect(classifyProduct('Detergentes')).toEqual({ categoryId: 'limpeza', source: 'rule' });
    expect(classifyProduct('Ovos caipiras')).toEqual({ categoryId: 'acougue', source: 'rule' });
    expect(classifyProduct('Pães franceses')).toEqual({ categoryId: 'outros', source: 'rule' });
    expect(classifyProduct('Limões tahiti')).toEqual({ categoryId: 'hortifruti', source: 'rule' });
    expect(classifyProduct('Pães de queijo')).toEqual({ categoryId: 'outros', source: 'rule' });
    expect(classifyProduct('Molhos de tomate')).toEqual({ categoryId: 'outros', source: 'rule' });

    // Typos comuns
    expect(classifyProduct('detegente ype')).toEqual({ categoryId: 'limpeza', source: 'rule' });
    expect(classifyProduct('musarela 300g')).toEqual({ categoryId: 'laticinios', source: 'rule' });
    expect(classifyProduct('requeijao light')).toEqual({ categoryId: 'laticinios', source: 'rule' });
    expect(classifyProduct('xampu infantil')).toEqual({ categoryId: 'higiene', source: 'rule' });
    expect(classifyProduct('yogurte grego')).toEqual({ categoryId: 'laticinios', source: 'rule' });
    expect(classifyProduct('amacianti downny')).toEqual({ categoryId: 'limpeza', source: 'rule' });
    expect(classifyProduct('linguica calabresa')).toEqual({ categoryId: 'acougue', source: 'rule' });
    expect(classifyProduct('acucar refinado')).toEqual({ categoryId: 'outros', source: 'rule' });
  });

  it('respeita precedência absoluta do learnedMap e fallback para outros', () => {
    const learned = new Map<string, CategoryId>([
      ['creme de leite', 'outros'],
      ['produto artesanal da esquina', 'laticinios'],
    ]);

    expect(classifyProduct('2x Creme de Leite 200g', learned)).toEqual({
      categoryId: 'outros',
      source: 'learned',
    });

    expect(classifyProduct('Produto Artesanal da Esquina', learned)).toEqual({
      categoryId: 'laticinios',
      source: 'learned',
    });

    expect(classifyProduct('Item Misterioso XYZ', learned)).toEqual({
      categoryId: 'outros',
      source: 'fallback',
    });
  });

  it('cobre ampla gama de alimentos, marcas brasileiras e pegadinhas regionais offline', () => {
    const expandedCases: readonly (readonly [string, CategoryId])[] = [
      // Hortifruti regional & milho espiga vs lata
      ['Jiló fresco', 'hortifruti'],
      ['Maxixe', 'hortifruti'],
      ['Abacate manteiga', 'hortifruti'],
      ['Pitaya rosa', 'hortifruti'],
      ['Tangerina murcote', 'hortifruti'],
      ['Cheiro-verde', 'hortifruti'],
      ['Milho verde espiga', 'hortifruti'],
      ['Milho verde em lata', 'outros'],

      // Açougue, peixaria e congelados
      ['Filezinho sassami', 'acougue'],
      ['Bisteca suína', 'acougue'],
      ['Costelinha suína', 'acougue'],
      ['Copa lombo', 'acougue'],
      ['Salmão fresco', 'acougue'],
      ['Filé de merluza', 'acougue'],
      ['Sardinha fresca', 'acougue'],
      ['Sardinha em lata', 'outros'],
      ['Kani kama', 'acougue'],
      ['Steak de frango', 'acougue'],

      // Geral & Extras (temperos, padaria, bebidas)
      ['Orégano 20g', 'outros'],
      ['Páprica defumada', 'outros'],
      ['Passata de tomate', 'outros'],
      ['Café Pilão 500g', 'outros'],
      ['Pão australiano', 'outros'],
      ['Pão de alho', 'outros'],
      ['Mate Leão 1,5L', 'outros'],
      ['Suco integral de uva', 'outros'],

      // Laticínios
      ['Leite Ninho', 'laticinios'],
      ['Leite Piracanjuba', 'laticinios'],
      ['Queijo minas frescal', 'laticinios'],
      ['Queijo coalho espeto', 'laticinios'],
      ['Queijo brie', 'laticinios'],
      ['Coalhada integral', 'laticinios'],
      ['Manteiga Aviação', 'laticinios'],

      // Limpeza
      ['Lysoform spray', 'limpeza'],
      ['Pato Purific', 'limpeza'],
      ['Álcool em gel 70%', 'limpeza'],
      ['Prendedor de roupa', 'limpeza'],

      // Higiene
      ['Hidratante Nivea', 'higiene'],
      ['Shampoo Pantene', 'higiene'],
      ['Creme dental Sensodyne', 'higiene'],
      ['Close Up menta', 'higiene'],
      ['Pomada assadura', 'higiene'],
      ['Lenço de papel', 'higiene'],
      ['Manteiga de cacau', 'higiene'],
    ];

    for (const [product, expected] of expandedCases) {
      const result = classifyProduct(product);
      expect(result, `Falhou para "${product}"`).toEqual({
        categoryId: expected,
        source: 'rule',
      });
    }
  });
});
