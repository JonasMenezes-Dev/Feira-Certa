import { describe, expect, it } from 'vitest';
import { classifyProduct, normalizeProductKey } from '../categorizer';
import type { CategoryId } from '../types';

describe('categorizer.ts — Motor de Auto-Categorização Brasileira', () => {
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
      ['Molho de tomate', 'mercearia'],
      ['Extrato de tomate', 'mercearia'],
      ['Polpa de tomate', 'mercearia'],
      ['Batata palha', 'mercearia'],
      ['Milho verde', 'mercearia'],
      ['Ervilha em lata', 'mercearia'],
      ['Leite condensado', 'mercearia'],
      ['Leite em pó', 'mercearia'],
      ['Leite de coco', 'mercearia'],
      ['Creme de leite', 'laticinios'],
      ['Peito de peru', 'laticinios'],
      ['Peito de frango', 'acougue'],
      ['Pão de queijo', 'padaria'],
      ['Café solúvel', 'padaria'],
      ['Granola matinal', 'padaria'],
      ['Mistura para bolo', 'padaria'],
      ['Água sanitária', 'limpeza'],
      ['Papel toalha', 'limpeza'],
      ['Papel alumínio', 'limpeza'],
      ['Papel manteiga', 'limpeza'],
      ['Papel higiênico', 'higiene'],
      ['Creme dental', 'higiene'],
      ['Creme de pentear', 'higiene'],
      ['Suco de laranja', 'bebidas'],
      ['Água de coco', 'bebidas'],
      ['Chá gelado', 'bebidas'],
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

  it('classifica corretamente 35+ produtos reais brasileiros em todas as categorias', () => {
    const realProducts: readonly (readonly [string, CategoryId])[] = [
      // Mercearia
      ['Arroz 5kg', 'mercearia'],
      ['Feijão carioca 1kg', 'mercearia'],
      ['Azeite de oliva', 'mercearia'],
      ['Óleo de soja 900ml', 'mercearia'],
      ['Macarrão espaguete', 'mercearia'],
      ['Café tradicional 500g', 'mercearia'],
      ['Maionese Hellmanns', 'mercearia'],
      ['Bolacha recheada', 'mercearia'],
      ['Grão de bico', 'mercearia'],
      ['Tapioca hidratada', 'mercearia'],

      // Laticínios
      ['Leite integral 1L', 'laticinios'],
      ['Queijo mussarela fatiado', 'laticinios'],
      ['Requeijão cremoso', 'laticinios'],
      ['Manteiga com sal', 'laticinios'],
      ['Iogurte natural', 'laticinios'],
      ['Presunto cozido', 'laticinios'],

      // Açougue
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

      // Padaria
      ['Pão francês', 'padaria'],
      ['Pão de forma integral', 'padaria'],
      ['Bisnaguinha', 'padaria'],
      ['Aveia em flocos', 'padaria'],
      ['Nescau 400g', 'padaria'],
      ['Sucrilhos Kellogg', 'padaria'],

      // Bebidas
      ['Água mineral sem gás', 'bebidas'],
      ['Coca-Cola 2L', 'bebidas'],
      ['Guaraná Antarctica', 'bebidas'],
      ['Cerveja lata', 'bebidas'],
      ['Gatorade limão', 'bebidas'],
      ['Red Bull', 'bebidas'],

      // Limpeza
      ['Detergente neutro', 'limpeza'],
      ['Sabão em pó Omo', 'limpeza'],
      ['Amaciante Downy', 'limpeza'],
      ['Desinfetante Pinho Sol', 'limpeza'],
      ['Esponja de aço Bombril', 'limpeza'],
      ['Saco de lixo 50L', 'limpeza'],
      ['Álcool 70 limpeza', 'limpeza'],

      // Higiene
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
    expect(classifyProduct('Pães franceses')).toEqual({ categoryId: 'padaria', source: 'rule' });
    expect(classifyProduct('Limões tahiti')).toEqual({ categoryId: 'hortifruti', source: 'rule' });
    expect(classifyProduct('Pães de queijo')).toEqual({ categoryId: 'padaria', source: 'rule' });
    expect(classifyProduct('Molhos de tomate')).toEqual({ categoryId: 'mercearia', source: 'rule' });

    // Typos comuns
    expect(classifyProduct('detegente ype')).toEqual({ categoryId: 'limpeza', source: 'rule' });
    expect(classifyProduct('musarela 300g')).toEqual({ categoryId: 'laticinios', source: 'rule' });
    expect(classifyProduct('requeijao light')).toEqual({ categoryId: 'laticinios', source: 'rule' });
    expect(classifyProduct('xampu infantil')).toEqual({ categoryId: 'higiene', source: 'rule' });
    expect(classifyProduct('yogurte grego')).toEqual({ categoryId: 'laticinios', source: 'rule' });
    expect(classifyProduct('amacianti downny')).toEqual({ categoryId: 'limpeza', source: 'rule' });
    expect(classifyProduct('linguica calabresa')).toEqual({ categoryId: 'acougue', source: 'rule' });
    expect(classifyProduct('acucar refinado')).toEqual({ categoryId: 'mercearia', source: 'rule' });
  });

  it('respeita precedência absoluta do learnedMap e fallback para outros', () => {
    const learned = new Map<string, CategoryId>([
      ['creme de leite', 'mercearia'],
      ['produto artesanal da esquina', 'padaria'],
    ]);

    // Override de uma regra existente
    expect(classifyProduct('2x Creme de Leite 200g', learned)).toEqual({
      categoryId: 'mercearia',
      source: 'learned',
    });

    // Item desconhecido mas aprendido
    expect(classifyProduct('Produto Artesanal da Esquina', learned)).toEqual({
      categoryId: 'padaria',
      source: 'learned',
    });

    // Item desconhecido sem aprendizado -> fallback outros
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
      ['Milho verde em lata', 'mercearia'],

      // Açougue, peixaria e congelados
      ['Filezinho sassami', 'acougue'],
      ['Bisteca suína', 'acougue'],
      ['Costelinha suína', 'acougue'],
      ['Copa lombo', 'acougue'],
      ['Salmão fresco', 'acougue'],
      ['Filé de merluza', 'acougue'],
      ['Sardinha fresca', 'acougue'],
      ['Sardinha em lata', 'mercearia'],
      ['Kani kama', 'acougue'],
      ['Steak de frango', 'acougue'],

      // Mercearia & temperos
      ['Orégano 20g', 'mercearia'],
      ['Páprica defumada', 'mercearia'],
      ['Cominho em pó', 'mercearia'],
      ['Açafrão da terra', 'mercearia'],
      ['Pimenta do reino', 'mercearia'],
      ['Colorau', 'mercearia'],
      ['Folha de louro', 'mercearia'],
      ['Passata de tomate', 'mercearia'],
      ['Farofa pronta Yoki', 'mercearia'],
      ['Farinha panko', 'mercearia'],
      ['Farinha de trigo', 'mercearia'],
      ['Fubá mimoso', 'mercearia'],
      ['Canjica branca', 'mercearia'],
      ['Creme de cebola', 'mercearia'],
      ['Caldo de carne', 'mercearia'],
      ['Goiabada cascão', 'mercearia'],
      ['Doce de leite', 'mercearia'],
      ['Paçoca rolha', 'mercearia'],
      ['Café Pilão 500g', 'mercearia'],
      ['Café Melitta', 'mercearia'],
      ['Café 3 Corações', 'mercearia'],
      ['Filtro de papel 103', 'mercearia'],

      // Laticínios
      ['Leite Ninho', 'laticinios'],
      ['Leite Piracanjuba', 'laticinios'],
      ['Leite Italac', 'laticinios'],
      ['Queijo minas frescal', 'laticinios'],
      ['Queijo coalho espeto', 'laticinios'],
      ['Queijo brie', 'laticinios'],
      ['Queijo gorgonzola', 'laticinios'],
      ['Coalhada integral', 'laticinios'],
      ['Kefir natural', 'laticinios'],
      ['Petit suisse Chambinho', 'laticinios'],
      ['Manteiga Aviação', 'laticinios'],

      // Padaria
      ['Pão australiano', 'padaria'],
      ['Pão brioche', 'padaria'],
      ['Biscoito de polvilho', 'padaria'],
      ['Cuca alemã', 'padaria'],
      ['Panetone Bauducco', 'padaria'],
      ['Tapioca pronta', 'padaria'],
      ['Torrada Bauducco', 'padaria'],
      ['Pão de alho', 'padaria'],

      // Bebidas
      ['Mate Leão 1,5L', 'bebidas'],
      ['H2OH limão', 'bebidas'],
      ['Sukita laranja 2L', 'bebidas'],
      ['Água tônica', 'bebidas'],
      ['Kombucha gengibre', 'bebidas'],
      ['Suco integral de uva', 'bebidas'],

      // Limpeza
      ['Lysoform spray', 'limpeza'],
      ['Pato Purific', 'limpeza'],
      ['Brilho alumínio', 'limpeza'],
      ['Álcool em gel 70%', 'limpeza'],
      ['Fósforo Paraná', 'limpeza'],
      ['Vela branca', 'limpeza'],
      ['Prendedor de roupa', 'limpeza'],
      ['Balde 15L', 'limpeza'],

      // Higiene
      ['Hidratante Nivea', 'higiene'],
      ['Shampoo Pantene', 'higiene'],
      ['Condicionador Elseve', 'higiene'],
      ['Creme dental Sensodyne', 'higiene'],
      ['Close Up menta', 'higiene'],
      ['Sabonete líquido Johnson', 'higiene'],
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
