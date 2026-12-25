# Seção 02 — Motor de Orçamento Realista, Foco Mensal e Integridade Financeira (Feira Certa)

> **Responsabilidade:** Especificar a inteligência econômica do **Feira Certa**, os parâmetros reais de mercado no Brasil (2025/2026), o algoritmo de distribuição por **Foco do Mês** parametrizado pelo número de pessoas na casa (`householdSize`), os guardrails/rebalanceamentos em tempo real e as regras inegociáveis de integridade matemática em centavos inteiros.

---

## Contrato Canônico Utilizado Nesta Seção

Todos os cálculos, tabelas e estruturas abaixo respeitam estritamente os identificadores compartilhados do projeto:

- **9 Categorias Canônicas (`CategoryId`):**
  1. `acougue` — Açougue & Proteínas *(inclui carnes bovina, frango, suína, peixes, linguiças e ovos)*
  2. `mercearia` — Mercearia & Despensa *(arroz, feijão, café, óleo, açúcar, massas, molhos, enlatados, temperos)*
  3. `hortifruti` — Hortifruti *(frutas, legumes, verduras, temperos frescos)*
  4. `laticinios` — Laticínios & Frios *(leite, creme de leite, queijos, manteiga/margarina, iogurte, requeijão, presunto/frios)*
  5. `padaria` — Padaria & Matinais *(pão de forma, pão francês, bolos, biscoitos matinais, aveia, achocolatado)*
  6. `bebidas` — Bebidas *(água, sucos, refrigerantes, chás prontos)*
  7. `limpeza` — Limpeza & Casa *(sabão em pó/líquido, detergente, amaciante, água sanitária, desinfetante, esponjas, sacos de lixo)*
  8. `higiene` — Higiene Pessoal *(papel higiênico, sabonete, creme dental, shampoo, condicionador, desodorante)*
  9. `outros` — Outros & Extras *(utilidades pontuais, pilhas, descartáveis, petisco/reserva para imprevistos)*

- **6 Modos de Foco (`FocusModeId`):**
  - `equilibrado`, `carnes`, `saudavel`, `despensa`, `economia`, `personalizado`

- **Unidade Monetária Interna:** Todo valor monetário é armazenado e operado exclusivamente como **inteiro em centavos** (`valorCentavos: number`, validado por `Number.isSafeInteger`). Exemplo: `R$ 3,40` $\rightarrow$ `340`. **Zero uso de ponto flutuante (`float`) para cálculos acumulados ou persistência.**

---

## 1. Referência de Preços Reais no Brasil (Tabela Base 2025/2026)

### 1.1 Panorama Macroeconômico da Cesta Básica (Contexto Brasil)
De acordo com a **Pesquisa Nacional da Cesta Básica de Alimentos (DIEESE / Conab)** — ampliada para 27 capitais a partir de agosto de 2025 — e monitoramentos de varejo/atacarejo (Procons regionais, IBGE/IPCA, InfoPrice e redes de atacarejo em 2025–2026):
- **Capitais de maior custo** (ex.: São Paulo, Rio de Janeiro, Cuiabá, Florianópolis): a cesta básica individual (1 adulto) oscilou na faixa de **R$ 850 a R$ 950/mês**.
- **Capitais de menor custo** (ex.: Aracaju, Maceió, Recife, Porto Velho): a cesta básica individual variou entre **R$ 560 e R$ 680/mês**.
- **Dinâmica de preços 2025–2026:**
  - **Carne bovina:** patamar estrutural elevado devido à virada do ciclo pecuário e fortes exportações; o consumidor brasileiro migrou parcialmente para frango, carne suína e ovos.
  - **Café:** após picos históricos em 2025 (chegando perto de R$ 29/500g em algumas praças), passou por acomodação gradual em 2026 para a faixa de R$ 17–25/500g.
  - **Hortifruti (especialmente tomate e batata):** alta volatilidade climática sazonal.
  - **Limpeza & Higiene:** forte dispersão entre marcas líderes (*high tier*) e linhas econômicas de atacarejo (*low tier*).

> **Regra de Design do Motor:** Essa tabela serve como **referência inicial embutida (offline)** para estimar *"o que cabe no orçamento"* e preencher preços sugeridos antes do usuário digitar o valor da gôndola. À medida que o usuário e sua mãe registram compras reais, o histórico local (`PriceHistoryEntry`) substitui progressivamente a média nacional pelo **preço real do mercado da região deles**.

### 1.2 Tabela Base de Preços de Referência (Varejo & Atacarejo Brasil — 2025/2026)

| Categoria (`CategoryId`) | Produto de Referência | Unidade Padrão | Faixa Realista (R$) | Preço Mediano Base (R$) | Valor Interno (Centavos) | Contexto / Fonte de Mercado |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| `acougue` | Carne bovina 1ª (Patinho / Coxão Mole) | 1 kg | R$ 48,00 – R$ 60,00 | R$ 54,00 | `5400` | DIEESE / varejo capitais 2025–2026 (mediana ~R$ 55,90 em SP) |
| `acougue` | Carne bovina 2ª (Acém / Paleta / Músculo) | 1 kg | R$ 34,00 – R$ 46,00 | R$ 39,90 | `3990` | Varejo e atacarejos (ofertas pontuais a partir de R$ 28–32) |
| `acougue` | Peito de frango (filé / bandeja ou congelado) | 1 kg | R$ 15,00 – R$ 22,00 | R$ 18,90 | `1890` | Principal proteína de substituição; com osso ~R$ 14–16 |
| `acougue` | Lombo / Bisteca suína | 1 kg | R$ 19,90 – R$ 26,00 | R$ 22,90 | `2290` | Oferta elevada em 2026 segurou preços; pernil ~R$ 16–19 |
| `acougue` | Ovos brancos/vermelhos (dúzia) | 12 un. | R$ 6,50 – R$ 10,00 | R$ 8,50 | `850` | Pressionado por demanda proteica; cartela 30 un. ~R$ 18–24 |
| `mercearia` | Arroz Tipo 1 | Pacote 5 kg | R$ 22,00 – R$ 28,00 | R$ 25,00 | `2500` | DIEESE/Conab; marcas econômicas ~R$ 19–21, líderes ~R$ 30+ |
| `mercearia` | Feijão Carioca ou Preto | Pacote 1 kg | R$ 6,50 – R$ 9,50 | R$ 8,00 | `800` | Volátil por safra/entressafra; atacarejo ocasionalmente < R$ 6 |
| `mercearia` | Café torrado e moído | Pacote 500 g | R$ 17,00 – R$ 25,00 | R$ 21,00 | `2100` | Recuo parcial em 2026 após picos de R$ 28–30 em 2025 |
| `mercearia` | Óleo de soja | Garrafa 900 ml | R$ 7,50 – R$ 9,00 | R$ 8,20 | `820` | Estável com leve pressão de biocombustíveis |
| `mercearia` | Açúcar cristal / refinado | Pacote 1 kg | R$ 3,50 – R$ 4,50 | R$ 4,00 | `400` | Estabilidade/leve deflação com boas safras de cana |
| `mercearia` | Macarrão espaguete / com ovos | Pacote 500 g | R$ 4,50 – R$ 6,50 | R$ 5,20 | `520` | Carboidrato acessível; grano duro acima de R$ 8 |
| `hortifruti` | Tomate | 1 kg | R$ 7,00 – R$ 14,00 | R$ 9,50 | `950` | Alta volatilidade climática; picos acima de R$ 14 na entressafra |
| `hortifruti` | Batata inglesa lavada | 1 kg | R$ 6,00 – R$ 10,50 | R$ 7,90 | `790` | Oscilação sazonal relevante em 2025–2026 |
| `hortifruti` | Banana (Prata / Nanica) | 1 kg | R$ 4,50 – R$ 8,00 | R$ 6,20 | `620` | Fruta básica diária; mais barata em feiras/sacolões |
| `laticinios` | Leite integral UHT | Caixa 1 L | R$ 5,00 – R$ 6,20 | R$ 5,50 | `550` | Oscila entre safra e entressafra leiteira |
| `laticinios` | Creme de leite | Caixinha 200 g | R$ 2,50 – R$ 3,80 | R$ 3,40 | `340` | Atacarejo ~R$ 2,20–2,60; marcas líderes ~R$ 3,40–3,90 |
| `laticinios` | Queijo Mussarela | 1 kg | R$ 38,00 – R$ 60,00 | R$ 48,00 | `4800` | Peça atacarejo ~R$ 32–40/kg; fatiado varejo ~R$ 52–65/kg |
| `laticinios` | Manteiga com sal | Pote 200 g | R$ 9,80 – R$ 15,00 | R$ 12,00 | `1200` | Marcas regionais ~R$ 8–9; marcas líderes ~R$ 13–16,50 |
| `laticinios` | Margarina | Pote 500 g | R$ 6,00 – R$ 9,50 | R$ 7,80 | `780` | Alternativa econômica à manteiga |
| `padaria` | Pão de forma tradicional | Pacote 400–500 g | R$ 7,00 – R$ 12,00 | R$ 8,90 | `890` | Integrais/especiais entre R$ 12 e R$ 15 |
| `bebidas` | Refrigerante (grandes marcas) | Garrafa 2 L | R$ 7,50 – R$ 10,50 | R$ 9,00 | `900` | Promoções de atacarejo em fardos puxam para ~R$ 7,50 |
| `limpeza` | Sabão em pó | Caixa/Pac. 800 g–1 kg | R$ 8,00 – R$ 18,00 | R$ 12,50 | `1250` | Econômicos R$ 5–9; marcas líderes (ex.: Omo) R$ 15–18+ |
| `limpeza` | Detergente líquido | Frasco 500 ml | R$ 2,20 – R$ 4,00 | R$ 2,80 | `280` | Alto giro; promoções de atacarejo ~R$ 2,19–2,50 |
| `higiene` | Papel higiênico folha dupla | Pacote 12 rolos | R$ 15,00 – R$ 30,00 | R$ 21,00 | `2100` | Pacote 4 rolos: R$ 6,00–9,50; linhas premium até R$ 32+ |
| `higiene` | Creme dental | Tubo 90 g | R$ 3,50 – R$ 7,00 | R$ 4,90 | `490` | Marcas básicas vs. ação total/clareador |
| `higiene` | Sabonete em barra | Unidade 85–90 g | R$ 2,00 – R$ 4,50 | R$ 3,00 | `300` | Multipacks reduzem custo unitário em 15–25% |

> **Nota sobre Regionalização:** O app não precisa de API paga de preços. Com essa base mediana nacional + o histórico dos próprios lançamentos do usuário, após a 2ª ida ao mercado o motor já reflete fielmente o custo de vida da cidade da família (seja São Paulo ou Aracaju).

---

## 2. Arquitetura do Motor de Alocação por Foco Mensal

### 2.1 Matriz de Pesos Percentuais dos 5 Modos Pré-Definidos

Os pesos são armazenados internamente em **pontos-base inteiros (`bps`)**, onde `100% = 10.000 bps` (permitindo subdivisões de `0,01%` no modo `personalizado` sem usar ponto flutuante). Nos 5 modos pré-definidos, cada coluna soma **exatamente 100% (`10.000 bps`)**:

| Categoria (`CategoryId`) | `equilibrado` | `carnes` | `saudavel` | `despensa` | `economia` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `acougue` (Açougue & Proteínas) | **26%** (`2600`) | **38%** (`3800`) | **27%** (`2700`) | **18%** (`1800`) | **24%** (`2400`) |
| `mercearia` (Mercearia & Despensa) | **24%** (`2400`) | **20%** (`2000`) | **18%** (`1800`) | **34%** (`3400`) | **32%** (`3200`) |
| `hortifruti` (Hortifruti) | **12%** (`1200`) | **9%** (`900`) | **22%** (`2200`) | **7%** (`700`) | **12%** (`1200`) |
| `laticinios` (Laticínios & Frios) | **10%** (`1000`) | **8%** (`800`) | **11%** (`1100`) | **9%** (`900`) | **9%** (`900`) |
| `padaria` (Padaria & Matinais) | **6%** (`600`) | **5%** (`500`) | **5%** (`500`) | **5%** (`500`) | **5%** (`500`) |
| `bebidas` (Bebidas) | **5%** (`500`) | **5%** (`500`) | **2%** (`200`) | **4%** (`400`) | **1%** (`100`) |
| `limpeza` (Limpeza & Casa) | **8%** (`800`) | **7%** (`700`) | **7%** (`700`) | **12%** (`1200`) | **9%** (`900`) |
| `higiene` (Higiene Pessoal) | **6%** (`600`) | **6%** (`600`) | **6%** (`600`) | **9%** (`900`) | **7%** (`700`) |
| `outros` (Outros & Extras) | **3%** (`300`) | **2%** (`200`) | **2%** (`200`) | **2%** (`200`) | **1%** (`100`) |
| **TOTAL (Invariante Obrigatória)** | **100%** (`10000`) | **100%** (`10000`) | **100%** (`10000`) | **100%** (`10000`) | **100%** (`10000`) |

#### Justificativa Econômica de Cada Modo
1. **`equilibrado`:** Espelha a estrutura de consumo mensal de uma casa brasileira de 2 pessoas (mãe e filho), onde proteínas (`26%`) + mercearia (`24%`) respondem por metade do orçamento, deixando espaço saudável para feira/hortifruti (`12%`), laticínios (`10%`) e manutenção doméstica (`14%` somando limpeza e higiene).
2. **`carnes`:** Eleva `acougue` em +12 pontos percentuais (de `26%` para `38%`) para abastecer o freezer com carnes bovina, frango e suíno sem estourar o mês. A diferença é financiada por redução moderada e segura em `mercearia` (-4 p.p.), `hortifruti` (-3 p.p.), `laticinios` (-2 p.p.), `padaria` (-1 p.p.), `limpeza` (-1 p.p.) e `outros` (-1 p.p.), sem zerar nenhum essencial.
3. **`saudavel`:** Quase dobra `hortifruti` (`22%`), reforça proteínas magras (`27%`) e laticínios leves (`11%`), cortando `bebidas` (`2%`) e reduzindo itens processados de `mercearia` (`18%`).
4. **`despensa`:** Voltado para o mês de ida ao atacarejo para repor estoque seco (`mercearia` em `34%`, fardos de arroz/feijão/café/óleo) e embalagens econômicas de casa (`limpeza` `12%`, `higiene` `9%`), reduzindo `acougue` (`18%`) e `hortifruti` (`7%`) para compras pontuais da semana.
5. **`economia`:** Maximiza custo-benefício nutricional por real gasto: `mercearia` sobe para `32%` (base energética), `acougue` em `24%` (foco em frango, ovos, suíno e cortes de 2ª), mantendo limpeza (`9%`) e higiene (`7%`) protegidos e comprimindo `bebidas` (`1%`) e `outros` (`1%`) ao mínimo.

#### Regras do Modo `personalizado`
- **Ponto de partida amigável:** O usuário escolhe um dos 5 modos acima como molde inicial (ou parte do último mês salvo) para não começar do zero.
- **Duas formas de edição (sempre sincronizadas em centavos):**
  1. **Por Percentual (`bps`):** soma estritamente validada para `10.000 bps` (`100%`). Inclui cadeado por categoria (*trava*) e botão **"Auto-ajustar livres"** que redistribui a diferença proporcionalmente nas categorias destravadas.
  2. **Por Valor Fixo em Reais (`centavos`):** ex.: *"Quero travar exatamente R$ 500,00 em Açougue e R$ 100,00 em Hortifruti"*. O motor subtrai a soma dos valores travados do orçamento total e distribui o saldo remanescente entre as categorias livres usando os pesos relativos do molde + Método do Maior Resto.
- **Travas de Validação:**
  - Não permite salvar se `sum(alocacoesCentavos) !== totalBudgetCentavos`.
  - Se houver sobra não alocada, oferece 1 clique para: *(a) enviar para `outros`*, ou *(b) redistribuir proporcionalmente*.
  - Permite zerar uma categoria explicitamente (ex.: `limpeza = R$ 0,00` porque já tem estoque em casa), exibindo selo `"Zerada por escolha"` para não disparar falso alerta de piso viável.

---

### 2.2 Lógica de Realismo por Faixa de Orçamento e Tamanho da Casa (`householdSize`)

Uma multiplicação linear simples (`total × percentual`) gera alocações **absurdas** nos extremos de orçamento e ignora o tamanho da família:
- Num orçamento baixo para 2 pessoas (ex.: R$ 500), aplicar 5% em `bebidas` (R$ 25) e 3% em `outros` (R$ 15) deixa apenas R$ 120 em `mercearia` e R$ 30 em `higiene` — insuficiente para cobrir o básico do mês.
- Já **R$ 900,00** é um orçamento médio confortável para **2 pessoas**, mas é um orçamento **enxuto** para uma casa de **4 pessoas**.
- No outro extremo, num orçamento alto para 2 pessoas (ex.: R$ 2.400), 8% em `limpeza` destinaria R$ 192/mês em sabão e detergente todo mês, desperdiçando orçamento que renderia muito melhor em carnes, queijos ou hortifruti.

#### Escala Sublinear por Número de Pessoas (`householdSize`)
No setup da compra mensal do **Feira Certa**, o usuário informa **`householdSize`** (inteiro $\ge 1$, padrão sugerido `2` no seletor rápido `1`, `2`, `3`, `4`, `5+`). Porque uma casa com 4 pessoas dilui custos fixos domésticos (óleo, temperos, produtos de limpeza, embalagens maiores), o consumo **não dobra linearmente** — ele segue uma **escala sublinear de economia doméstica**, expressa em **pontos-base inteiros (`scaleBps`, base 2 pessoas = `10.000 bps` = `1,00×`)**:

| Pessoas (`householdSize`) | Fator Multiplicador | `scaleBps` (Inteiro) | Compra Parcial (`<`) | Faixa Enxuta (`<=`) | Faixa Ampla (`>`) | Soma Pisos Essenciais | Soft Cap Limpeza / Higiene |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1 pessoa** | `0,60×` | `6000` | `< R$ 240,00` | `<= R$ 390,00` | `> R$ 1.080,00` | R$ 291,00 (`29100`) | R$ 96,00 / R$ 78,00 |
| **2 pessoas (base)** | **`1,00×`** | **`10000`** | **`< R$ 400,00`** | **`<= R$ 650,00`** | **`> R$ 1.800,00`** | **R$ 485,00 (`48500`)** | **R$ 160,00 / R$ 130,00** |
| **3 pessoas** | `1,35×` | `13500` | `< R$ 540,00` | `<= R$ 877,50` | `> R$ 2.430,00` | R$ 654,75 (`65475`) | R$ 216,00 / R$ 175,50 |
| **4 pessoas** | `1,70×` | `17000` | `< R$ 680,00` | `<= R$ 1.105,00` | `> R$ 3.060,00` | R$ 824,50 (`82450`) | R$ 272,00 / R$ 221,00 |
| **5 pessoas** | `2,02×` | `20200` | `< R$ 808,00` | `<= R$ 1.313,00` | `> R$ 3.636,00` | R$ 979,70 (`97970`) | R$ 323,20 / R$ 262,60 |
| **$n \ge 5$ pessoas** | `1,70 + (n - 4) × 0,32` | `17000 + (n - 4) * 3200` | Escala inteira | Escala inteira | Escala inteira | Escala inteira | Escala inteira |

**Fórmula inteira pura (zero float) para escalar qualquer parâmetro base de 2 pessoas (`base2pCentavos`):**
```ts
function getHouseholdScaleBps(householdSize: number): number {
  if (!Number.isSafeInteger(householdSize) || householdSize < 1 || householdSize > 20) {
    throw new Error('householdSize deve ser inteiro entre 1 e 20');
  }
  if (householdSize === 1) return 6000;
  if (householdSize === 2) return 10000;
  if (householdSize === 3) return 13500;
  if (householdSize === 4) return 17000;
  return 17000 + (householdSize - 4) * 3200;
}

function scaleByHousehold(base2pCentavos: number, householdSize: number): number {
  const scaleBps = getHouseholdScaleBps(householdSize);
  return Math.floor((base2pCentavos * scaleBps + 5000) / 10000); // Half-Up inteiro
}
```

Com os limites escalados por `householdSize`, o motor classifica a compra em **3 faixas dinâmicas**:

#### Faixa 1 — Orçamento Enxuto (`<= scaleByHousehold(65000, householdSize)`)
- **Subfaixa 1A — Compra Mensal Enxuta (`scaleByHousehold(40000, n)` a `scaleByHousehold(65000, n)` — ex.: `R$ 400–650` para 2p; `R$ 680–1.105` para 4p):**
  - O motor aplica **Pisos Viáveis Mensais escalados** (`piso[cat] = scaleByHousehold(pisoBase2p[cat], householdSize)`) nas categorias essenciais e **comprime categorias discricionárias** (`bebidas` e `outros` até o piso de reserva mínima de `500` centavos = R$ 5,00 cada) para financiar o déficit dos essenciais.
  - **Pisos Viáveis Base (referência `householdSize = 2`, multiplicados por `scaleBps` para qualquer $n$):**
    - `acougue`: `13.000` (R$ 130,00 para 2p | R$ 221,00 para 4p)
    - `mercearia`: `14.000` (R$ 140,00 para 2p | R$ 238,00 para 4p)
    - `hortifruti`: `6.000` (R$ 60,00 para 2p | R$ 102,00 para 4p)
    - `laticinios`: `5.000` (R$ 50,00 para 2p | R$ 85,00 para 4p)
    - `padaria`: `2.500` (R$ 25,00 para 2p | R$ 42,50 para 4p)
    - `limpeza`: `4.000` (R$ 40,00 para 2p | R$ 68,00 para 4p)
    - `higiene`: `4.000` (R$ 40,00 para 2p | R$ 68,00 para 4p)
    - `bebidas`: `0` (discricionário)
    - `outros`: `0` (discricionário)
    - *Soma dos pisos essenciais:* `48.500` centavos (**R$ 485,00** para 2p | **R$ 824,50** para 4p). Quando o orçamento está abaixo de `somaPisos + 1000` (pisos + reservas mínimas), os pisos escalam proporcionalmente via Método do Maior Resto.
  - **Proteção contra alocação irreal de carne:** Se após a divisão `acougue` ficar abaixo de `scaleByHousehold(6000, householdSize)` (R$ 60,00 para 2p | R$ 102,00 para 4p) — sem o usuário ter travado manualmente — o app exibe aviso transparente recomendando priorizar ovos e frango ou reduzir Bebidas/Outros.
- **Subfaixa 1B — Compra Parcial / Reposição (`< scaleByHousehold(40000, householdSize)`):**
  - Quando o orçamento é inferior ao mínimo de uma compra mensal completa para o `householdSize` informado, o motor **detecta automaticamente o perfil "Compra Parcial / Semanal"** (desliga pisos mensais fixos para não distorcer a conta), aplica os pesos do foco escolhido e avisa com clareza: *"Este valor parece ser de uma compra semanal ou de reposição para X pessoas. Os pisos mensais foram desativados para manter a proporção limpa."*

#### Faixa 2 — Orçamento Médio (`scaleByHousehold(65000, n) + 1` até `scaleByHousehold(180000, n)`)
- Ex.: `R$ 650,01` a `R$ 1.800,00` para 2 pessoas; `R$ 1.105,01` a `R$ 3.060,00` para 4 pessoas.
- Os pesos da tabela do Foco escolhido são aplicados de forma **direta (1:1)**, pois todas as categorias superam os pisos viáveis e permanecem abaixo da saturação.
- Ativa em destaque o **Tradutor de Cesta Física ("Na prática, isso compra...")**, ajustado por `householdSize`: divide o orçamento de proteínas e cesta básica pelo número de pessoas (ex.: mostrando quantos kg de carne e ovos cabem no total **e por pessoa/mês**), trocando automaticamente a mix de cortes sugerida (bovina 1ª vs. frango/ovos/suíno) conforme o gasto disponível por pessoa (`Math.floor(alocacaoAcougue / householdSize)`).

#### Faixa 3 — Orçamento Amplo (`> scaleByHousehold(180000, householdSize)`)
- Para evitar inflar categorias de consumo doméstico inelástico, o motor aplica **Saturação Suave (*Soft Cap*) escalada por `householdSize`** (ativada por padrão, desligável com 1 toque para meses de estoque):
  - `limpeza`: teto suave `scaleByHousehold(16000, householdSize)` (**R$ 160,00** para 2p | **R$ 272,00** para 4p) — *exceto no modo `despensa`*.
  - `higiene`: teto suave `scaleByHousehold(13000, householdSize)` (**R$ 130,00** para 2p | **R$ 221,00** para 4p) — *exceto no modo `despensa`*.
- **Destino do excedente:** Todo centavo acima do *soft cap* é redistribuído proporcionalmente entre as categorias de alimentação prioritárias do foco ativo (`acougue`, `mercearia`, `hortifruti`, `laticinios`, `padaria`), usando o Método do Maior Resto.
- **Exemplo rápido de Soft Cap (`R$ 2.400,00` em `equilibrado`, 2 pessoas):**
  - Linear: `limpeza` (8%) = R$ 192,00 (excedente R$ 32,00) e `higiene` (6%) = R$ 144,00 (excedente R$ 14,00).
  - Os **R$ 46,00** excedentes são redirecionados automaticamente para melhorar a qualidade das carnes, hortifruti e frios, com aviso explicativo: *"Limitamos Limpeza (R$ 160) e Higiene (R$ 130) ao teto prático mensal para 2 pessoas e reforçamos alimentação com os R$ 46,00 extras."*

#### Algoritmo Determinístico de Não-Linearidade (Pipeline em 4 Etapas)
1. **Alocação Base:** Calcular `alocacao[cat]` via Método do Maior Resto (Seção 4.3) usando `totalCentavos` e os pesos `bps` do foco.
2. **Passagem de Piso Viável (se `scaleByHousehold(40000, n) <= totalCentavos <= scaleByHousehold(65000, n)` e modo != `personalizado`):**
   - Calcular pisos escalados `piso[cat] = scaleByHousehold(pisoBase2p[cat], householdSize)` e o déficit total (`deficit = sum(max(0, piso[cat] - alocacao[cat]))`).
   - Se `deficit > 0`: drenar primeiramente de categorias discricionárias (ordem: `outros`, depois `bebidas`), respeitando reserva mínima de `500` centavos (R$ 5,00) cada; se ainda faltar, drenar proporcionalmente apenas das categorias que estiverem *acima* do seu próprio piso escalado.
   - Aplicar o valor drenado exatamente nas categorias deficitárias (soma líquida das transferências = `0`).
3. **Passagem de Saturação Suave (se `totalCentavos > scaleByHousehold(180000, n)`, `softCapAtivo = true` e modo $\notin$ `{despensa, personalizado}`):**
   - Calcular excedente acima do *soft cap* escalado em `limpeza` e `higiene`; travar no teto e redistribuir o excedente entre `{acougue, mercearia, hortifruti, laticinios, padaria}` proporcionalmente aos seus pesos via Método do Maior Resto.
4. **Verificação de Invariante Final (Asserção Obrigatória):**
   - `assert(sum(Object.values(alocacao)) === totalCentavos)` e `assert(todos valores são inteiros >= 0)`. Se falhar em qualquer hipótese, abortar operação e lançar erro de integridade.

#### Comparativo Prático por `householdSize`: 2 Pessoas vs. 4 Pessoas (Mesmo Orçamento de `R$ 900,00` | Modo `equilibrado`)
*Mostra na prática por que perguntar o tamanho da casa no setup muda o realismo da recomendação:*
- **2 pessoas (`scaleBps = 10000`):** R$ 900,00 cai na **Faixa Média** (`R$ 650,01–1.800,00`) $\rightarrow$ pesos puros aplicados sem compressão. Em `acougue` (R$ 234,00 = **R$ 117,00/pessoa**), a tradução sugere mix completo (~2 kg bovina + 3 kg frango + 1,5 kg suíno + 2 dz ovos).
- **4 pessoas (`scaleBps = 17000`):** R$ 900,00 cai na **Faixa Enxuta** (`R$ 680,00–1.105,00`) $\rightarrow$ os pisos escalados (`1,70×`) detectam déficit em `mercearia` (`21600 < 23800`, faltam `2200`) e `higiene` (`5400 < 6800`, faltam `1400`), totalizando `3600` (R$ 36,00), drenados de `outros` (`-2200`) e `bebidas` (`-1400`). Em `acougue` (R$ 234,00 = **R$ 58,50/pessoa**), a tradução adapta automaticamente para proteínas de alto rendimento (~5 kg frango + 2 kg acém + 2 kg suíno + 60 ovos).

| Categoria (`CategoryId`) | 2 Pessoas (Faixa Média) | 4 Pessoas (Faixa Enxuta — Ajustado) | Diferença (Centavos) |
| :--- | :---: | :---: | :---: |
| `acougue` | R$ 234,00 (`23400`) | R$ 234,00 (`23400`) | `0` |
| `mercearia` | R$ 216,00 (`21600`) | **R$ 238,00 (`23800`)** *(piso 4p)* | `+2200` |
| `hortifruti` | R$ 108,00 (`10800`) | R$ 108,00 (`10800`) | `0` |
| `laticinios` | R$ 90,00 (`9000`) | R$ 90,00 (`9000`) | `0` |
| `padaria` | R$ 54,00 (`5400`) | R$ 54,00 (`5400`) | `0` |
| `bebidas` | R$ 45,00 (`4500`) | **R$ 31,00 (`3100`)** *(comprimido)* | `-1400` |
| `limpeza` | R$ 72,00 (`7200`) | R$ 72,00 (`7200`) | `0` |
| `higiene` | R$ 54,00 (`5400`) | **R$ 68,00 (`6800`)** *(piso 4p)* | `+1400` |
| `outros` | R$ 27,00 (`2700`) | **R$ 5,00 (`500`)** *(reserva mín.)* | `-2200` |
| **TOTAL** | **R$ 900,00 (`90000`)** | **R$ 900,00 (`90000`)** | **Soma líquida = `0`** |

---

### 2.3 Simulações Práticas Completas (Fechando no Centavo Exato)

#### Simulação 1 — Orçamento Enxuto: `R$ 600,00` (`60.000` centavos) | Modo `economia`
*Faixa Enxuta (`<= R$ 650`). Todos os pisos essenciais são naturalmente atendidos pelos pesos do modo `economia` — nenhum corte extra foi necessário.*

| Categoria (`CategoryId`) | Peso | Valor (Centavos) | Valor (R$) | Tradução Realista ("O que cabe na prática") |
| :--- | :---: | :---: | :---: | :--- |
| `acougue` | 24% | `14400` | R$ 144,00 | ~3 kg frango (~R$ 51) + 1,5 kg acém (~R$ 54) + 1 kg suíno (~R$ 20) + 2 dz ovos (~R$ 19) |
| `mercearia` | 32% | `19200` | R$ 192,00 | 1 arroz 5kg (R$ 25), 2 feijão (R$ 16), 2 café 500g (R$ 42), 2 óleo (R$ 16), 2 açúcar (R$ 8), 3 macarrão (R$ 15), molhos/temperos/farinha/biscoito (~R$ 70,00) |
| `hortifruti` | 12% | `7200` | R$ 72,00 | Batata, cebola, alho, tomate, banana e legumes/folhas da estação |
| `laticinios` | 9% | `5400` | R$ 54,00 | 5L leite integral (~R$ 27,50) + 1 margarina 500g (~R$ 7,80) + 2 creme de leite 200g (R$ 6,80) + ~250 g mussarela (~R$ 11,90) |
| `padaria` | 5% | `3000` | R$ 30,00 | 2 pacotes pão de forma (~R$ 16) + pão francês / biscoito (~R$ 14) |
| `bebidas` | 1% | `600` | R$ 6,00 | Suco concentrado ou água/item promocional |
| `limpeza` | 9% | `5400` | R$ 54,00 | Sabão em pó econômico (~R$ 16) + 3 detergentes (~R$ 8,50) + água sanitária + desinfetante + amaciante (~R$ 29,50) |
| `higiene` | 7% | `4200` | R$ 42,00 | Papel higiênico 12 rolos (~R$ 18) + 4 sabonetes (~R$ 10) + 2 cremes dentais (~R$ 8) + item básico (~R$ 6) |
| `outros` | 1% | `600` | R$ 6,00 | Reserva mínima para imprevistos (saco de lixo / fósforo) |
| **TOTAL** | **100%** | **`60000`** | **R$ 600,00** | **Diferença: `0` centavos** |

---

#### Simulação 2 — Orçamento Médio com Foco Proteico: `R$ 1.200,00` (`120.000` centavos) | Modo `carnes`
*Faixa Média (`R$ 650,01–R$ 1.800`). Cenário citado pelo usuário: "este mês quero comprar mais carne".*

| Categoria (`CategoryId`) | Peso | Valor (Centavos) | Valor (R$) | Tradução Realista ("O que cabe na prática") |
| :--- | :---: | :---: | :---: | :--- |
| `acougue` | 38% | `45600` | R$ 456,00 | ~3 kg patinho/coxão mole (R$ 162) + 2,5 kg acém (R$ 100) + 4 kg filé de frango (R$ 80) + 2,5 kg lombo suíno (R$ 60) + 1 kg linguiça (R$ 24) + 3 dz ovos (R$ 30) — **~13 kg de carnes + 36 ovos** |
| `mercearia` | 20% | `24000` | R$ 240,00 | Arroz 5kg, feijão, café, óleo, açúcar, massas, molhos e temperos para carnes |
| `hortifruti` | 9% | `10800` | R$ 108,00 | Acompanhamentos essenciais: tomate, batata, cebola, alho, saladas e frutas básicas |
| `laticinios` | 8% | `9600` | R$ 96,00 | 9L leite (~R$ 49,50) + ~500 g queijo mussarela (~R$ 24,00) + manteiga 200g (~R$ 12,30) + 3 creme de leite 200g (R$ 10,20) |
| `padaria` | 5% | `6000` | R$ 60,00 | Pão de forma, pão francês da semana e biscoitos matinais |
| `bebidas` | 5% | `6000` | R$ 60,00 | Sucos, água mineral e refrigerantes para o mês |
| `limpeza` | 7% | `8400` | R$ 84,00 | Sabão em pó/líquido, detergentes, amaciante, desinfetante e água sanitária |
| `higiene` | 6% | `7200` | R$ 72,00 | Papel higiênico 12 rolos, sabonetes, creme dental, shampoo e desodorante |
| `outros` | 2% | `2400` | R$ 24,00 | Folga para itens avulsos / papel alumínio / filme PVC para congelar carnes |
| **TOTAL** | **100%** | **`120000`** | **R$ 1.200,00** | **Diferença: `0` centavos** |

---

#### Simulação 3 — Orçamento Médio Confortável: `R$ 1.500,00` (`150.000` centavos) | Modo `equilibrado`
*Faixa Média (`R$ 650,01–R$ 1.800`). Divisão padrão completa e equilibrada para 2 pessoas.*

| Categoria (`CategoryId`) | Peso | Valor (Centavos) | Valor (R$) | Tradução Realista ("O que cabe na prática") |
| :--- | :---: | :---: | :---: | :--- |
| `acougue` | 26% | `39000` | R$ 390,00 | ~2,5 kg carne bovina 1ª (R$ 135) + 2 kg bovina 2ª (R$ 80) + 4 kg frango (R$ 76) + 2 kg suíno (R$ 46) + 3 dz ovos (R$ 26) + linguiça/peixe (~R$ 27) |
| `mercearia` | 24% | `36000` | R$ 360,00 | Despensa completa com margem para marcas preferidas, azeite, biscoitos, conservas e molhos |
| `hortifruti` | 12% | `18000` | R$ 180,00 | Boa variedade de frutas, legumes e folhas durante todo o mês |
| `laticinios` | 10% | `15000` | R$ 150,00 | 12L leite (~R$ 66) + queijo mussarela (~R$ 38) + manteiga (~R$ 12) + 4 creme de leite (R$ 13,60) + iogurte, requeijão e frios (~R$ 20,40) |
| `padaria` | 6% | `9000` | R$ 90,00 | Pão de forma integral/tradicional, pão francês, bolos e matinais |
| `bebidas` | 5% | `7500` | R$ 75,00 | Sucos integrais/néctar, água e refrigerantes |
| `limpeza` | 8% | `12000` | R$ 120,00 | Produtos de marcas tradicionais (sabão líquido/pó, amaciante, desinfetante, detergentes, multiuso) |
| `higiene` | 6% | `9000` | R$ 90,00 | Papel higiênico 12–16 rolos folha dupla, shampoo/condicionador, sabonetes, higiene bucal e desodorante |
| `outros` | 3% | `4500` | R$ 45,00 | Reserva confortável para extras ou imprevistos no corredor |
| **TOTAL** | **100%** | **`150000`** | **R$ 1.500,00** | **Diferença: `0` centavos** |

---

#### Simulação 4 — Prova de Não-Linearidade (Piso Viável em Ação): `R$ 500,00` (`50.000` centavos) | Modo `equilibrado`
*Demonstra o motor protegendo um orçamento enxuto quando o usuário escolhe `equilibrado` em vez de `economia`: `mercearia` (R$ 120 < piso R$ 140) e `higiene` (R$ 30 < piso R$ 40) apresentam déficit de R$ 30,00, coberto pela compressão de `bebidas` (R$ 25 $\rightarrow$ R$ 5) e `outros` (R$ 15 $\rightarrow$ R$ 5).*

| Categoria (`CategoryId`) | Linear Puro (R$) | Ajuste Não-Linear | Final (Centavos) | Final (R$) |
| :--- | :---: | :---: | :---: | :---: |
| `acougue` | R$ 130,00 | `0` | `13000` | R$ 130,00 |
| `mercearia` | R$ 120,00 | `+2000` (+R$ 20,00) | `14000` | R$ 140,00 |
| `hortifruti` | R$ 60,00 | `0` | `6000` | R$ 60,00 |
| `laticinios` | R$ 50,00 | `0` | `5000` | R$ 50,00 |
| `padaria` | R$ 30,00 | `0` | `3000` | R$ 30,00 |
| `bebidas` | R$ 25,00 | `-2000` (-R$ 20,00) | `500` | R$ 5,00 |
| `limpeza` | R$ 40,00 | `0` | `4000` | R$ 40,00 |
| `higiene` | R$ 30,00 | `+1000` (+R$ 10,00) | `4000` | R$ 40,00 |
| `outros` | R$ 15,00 | `-1000` (-R$ 10,00) | `500` | R$ 5,00 |
| **TOTAL** | **R$ 500,00** | **Soma líquida = `0`** | **`50000`** | **R$ 500,00** |

---

#### Simulação 5 — Teste de Estresse de Centavo Residual (Método do Maior Resto): `R$ 833,33` (`83.333` centavos) | Modo `equilibrado`
*Prova matemática de que valores quebrados jamais perdem ou criam centavos.*

| Categoria (`CategoryId`) | Peso | `83333 × peso` | Quociente (`floor`) | Resto (`% 100`) | Rank Resto | Centavo Residual | Final (Centavos) | Final (R$) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `acougue` | 26% | `2.166.658` | `21666` | `58` | 8º | `+0` | `21666` | R$ 216,66 |
| `mercearia` | 24% | `1.999.992` | `19999` | `92` | 5º | `+1` | `20000` | R$ 200,00 |
| `hortifruti` | 12% | `999.996` | `9999` | `96` | 4º | `+1` | `10000` | R$ 100,00 |
| `laticinios` | 10% | `833.330` | `8333` | `30` | 9º | `+0` | `8333` | R$ 83,33 |
| `padaria` | 6% | `499.998` | `4999` | `98` | 2º* | `+1` | `5000` | R$ 50,00 |
| `bebidas` | 5% | `416.665` | `4166` | `65` | 6º | `+1` | `4167` | R$ 41,67 |
| `limpeza` | 8% | `666.664` | `6666` | `64` | 7º | `+1` | `6667` | R$ 66,67 |
| `higiene` | 6% | `499.998` | `4999` | `98` | 3º* | `+1` | `5000` | R$ 50,00 |
| `outros` | 3% | `249.999` | `2499` | `99` | 1º | `+1` | `2500` | R$ 25,00 |
| **TOTAL** | **100%** | — | **`83326`** | **Faltam `7`¢** | — | **`+7`¢** | **`83333`** | **R$ 833,33** |

*\*Desempate determinístico quando `resto` é igual (98 em `padaria` e `higiene`): primeiro maior peso `bps`; persistindo empate, ordem canônica da lista de categorias.*

---

## 3. Sistema de Guardrails, Alertas e Rebalanceamento Inteligente

O objetivo no corredor do supermercado não é dar bronca no usuário, e sim **dar clareza imediata** para mãe e filho decidirem juntos antes de chegar ao caixa.

### 3.1 Limiares Visuais (Por Categoria e no Orçamento Total)

O cálculo do percentual consumido é sempre feito em inteiros (`percentualBps = Math.floor((gastoCentavos * 10000) / tetoCentavos)` quando `tetoCentavos > 0`):

| Faixa de Consumo | Status (`BudgetStatus`) | Token Semântico (WCAG AA+) | Comportamento na Interface |
| :--- | :--- | :---: | :--- |
| `< 75,00%` (`< 7500 bps`) | `ok` (Confortável) | **Verde Folha (`#157A4B`)** | Barra calma, sem interrupção; mostra saldo restante em R$. |
| `75,00%` a `94,99%` (`7500–9499 bps`) | `warning` (Atenção) | **Âmbar Limite (`#B45309`)** | Badge discreto *"Reta final da categoria — restam R$ X,XX"*. |
| `95,00%` a `100,00%` (`9500–10000 bps`) | `critical` (No Limite) | **Vermelho Estouro (`#B91C1C`, fundo suave)** | Destaque visual forte + texto *"No limite — cuidado com o próximo item"*. |
| `> 100,00%` (`> 10000 bps`) | `exceeded` (Estourou) | **Vermelho Estouro (`#B91C1C`, destaque sólido)** | Mostra exatamente quanto passou (`+R$ 25,00`) + botão de ação rápida **"Rebalancear agora"**. |
| `teto === 0` e `gasto > 0` | `exceeded` (Fora do Plano) | **Vermelho Estouro (`#B91C1C`, destaque sólido)** | Categoria estava zerada e recebeu compra; oferece puxar saldo de outra categoria. |

> **Regra de Calma Cognitiva:** Nunca bloquear a adição de um item no carrinho porque o orçamento estourou! No mercado real, a pessoa pode decidir pagar a diferença. O guardrail **alerta e oferece solução**, nunca trava o registro.

---

### 3.2 Motor de Rebalanceamento Inteligente (Transferência Zero-Sum)

Quando uma categoria estoura em `excessoCentavos = gastoCat - tetoCat` (ex.: `acougue` passou **R$ 25,00** = `2500` centavos), o motor calcula automaticamente **sugestões de cobertura sem estourar o orçamento total do mês**:

#### Ordem de Prioridade de Doadores (Categorias com Sobra Disponível)
Para cada categoria candidata $d \neq \text{estourada}$, a **sobra livre real** é:
$$\text{sobraLivre}[d] = \max\Big(0,\; \text{teto}[d] - \max(\text{gastoNoCarrinho}[d],\; \text{gastoNoCarrinho}[d] + \text{estimativaPendentes}[d])\Big)$$

Ou seja, o motor **protege os itens que ainda estão na lista pendente** antes de sugerir tirar dinheiro de outra categoria!

A ordem de sugestão de doadores segue a prioridade:
1. **`outros`** (reserva natural de imprevistos).
2. **`bebidas`** (categoria mais discricionária).
3. Categorias já **100% concluídas** na lista de compras (nenhum item `pending` restante) e que ficaram abaixo do teto — ex.: *"Você já terminou Limpeza e sobraram R$ 18,40"*.
4. Demais categorias com maior `sobraLivre`, respeitando a prioridade inversa do Foco do Mês (ex.: no modo `saudavel`, nunca sugerir tirar de `hortifruti` primeiro).

#### Opções Apresentadas ao Usuário (Microcopy Prático)
> *"Açougue passou **R$ 25,00** do previsto, mas seu total do mês ainda está sob controle."*
> 1. **Puxar da sobra (Recomendado):** Transferir R$ 15,00 de `outros` + R$ 10,00 de `bebidas` para `acougue` *(Total do mês continua R$ 1.200,00)*.
> 2. **Apenas absorver no total:** Manter o teto de `acougue` visível como estourado, sem mexer nas outras categorias.
> 3. **Aumentar orçamento do mês:** Subir o orçamento total em +R$ 25,00 (registra evento explícito de ajuste de meta).

**Invariante Contábil da Transferência:** Toda execução da opção 1 ocorre em **transação atômica única**, registrando lançamentos cuja soma algébrica é **exatamente zero** (`-1500 + -1000 + 2500 = 0`), preservando o teto global da compra.

---

### 3.3 Previsão de Gasto em Tempo Real (No Carrinho vs. Ainda na Lista)

Uma dor clássica de quem usa calculadora comum no supermercado é ver *"R$ 420 gastos"* e achar que tem muita folga — esquecendo que ainda faltam 12 itens na lista (incluindo o arroz, o café e a carne)!

O motor mantém **três medidores simultâneos** (para cada categoria e para o total):

1. **Confirmado no Carrinho (`inCartCentavos`):** soma exata dos itens com status `in_cart` (com preço real digitado na gôndola/balança).
2. **Estimativa dos Pendentes (`pendingEstimatedCentavos`):** soma dos itens com status `pending`, precificados na seguinte cascata de precisão:
   - **Nível 1 (Preço pré-anotado na lista):** se o usuário colou `"creme de leite 3,40"`, usa `340`.
   - **Nível 2 (Último preço real do histórico local):** último `PriceHistoryEntry` do produto normalizado comprado anteriormente pelo usuário.
   - **Nível 3 (Tabela Base Brasil 2025/2026):** mediana da tabela da Seção 1.2 se houver correspondência no dicionário local.
   - **Nível 4 (Sem estimativa conhecida):** conta como `0` no valor e incrementa o contador `itensSemPrecoEstimado`, exibindo aviso transparente (`"+ 3 itens sem preço estimado"`).
3. **Projeção de Fechamento no Caixa (`projectedTotalCentavos`):**
   $$\text{projectedTotalCentavos} = \text{inCartCentavos} + \text{pendingEstimatedCentavos}$$
   - Se `inCartCentavos <= totalBudgetCentavos` **mas** `projectedTotalCentavos > totalBudgetCentavos`, o app dispara um **Alerta Preditivo Antecipado**:
     > *"No carrinho: R$ 780,00. Somando os 9 itens que ainda faltam na lista (~R$ 490,00), a compra deve fechar em **~R$ 1.270,00** (R$ 70,00 acima da meta de R$ 1.200,00)."*
   - Itens marcados como `skipped` (pulados / desistidos na gôndola) saem imediatamente tanto de `pendingEstimatedCentavos` quanto de `projectedTotalCentavos`, mostrando em tempo real quanto o usuário economizou ao deixar um item para trás.

---

## 4. Regras de Integridade Financeira & Cálculo de Itens

Em conformidade estrita com a política de **Integridade Financeira**, nenhuma operação monetária deste app pode sofrer erro de arredondamento IEEE 754 (`0.1 + 0.2 === 0.30000000000000004`), perda de centavos, duplicidade por toque repetido ou corrupção de histórico.

### 4.1 Representação Numérica e Conversão Segura (Zero Float)

- **Armazenamento e Cálculo:** Todos os valores monetários são `number` inteiros em centavos (`valorCentavos`), sempre dentro do intervalo seguro `0 <= v <= 100_000_000` (R$ 0,00 a R$ 1.000.000,00 — ordens de grandeza abaixo de `Number.MAX_SAFE_INTEGER = 9_007_199_254_740_991`).
- **Entrada do Usuário (Parser de String, NUNCA `parseFloat(str) * 100`):**
  - Bug clássico evitado: `parseFloat("19.99") * 100` resulta em `1998.9999999999998`.
  - Regra obrigatória: sanitizar a string de entrada (aceitando formatos brasileiros `"3,40"`, `"R$ 1.250,90"`, `"3,4"`, `"34"`, `"3.40"`), separar a parte inteira da parte fracionária por regex, exigir no máximo 2 casas decimais (rejeitando frações indivisíveis como `"3,405"` ou sinalizando erro de validação) e compor `reais * 100 + centavos`.
- **Formatação Visual (Camada Isolada de UI):**
  - Somente na renderização usar `formatCentavosBRL(centavos)`: divide inteiramente `reais = Math.trunc(abs / 100)` e `frac = abs % 100` (ou `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })` sobre `centavos / 100` exclusivamente como string de exibição — jamais reutilizar o valor formatado em cálculos).

### 4.2 Fórmulas Exatas de Cálculo de Itens (Aritmética Inteira Pura)

#### A) Item Unitário (`pricingType: 'unit'`)
- Entradas: `quantity` (inteiro $\ge 1$) e `unitPriceCentavos` (inteiro $\ge 0$).
- Fórmula:
  ```ts
  const totalCentavos = quantity * unitPriceCentavos;
  ```
- Exemplo: `3` caixinhas de creme de leite a `340` centavos (R$ 3,40) $\rightarrow$ `3 * 340 = 1020` centavos (**R$ 10,20**).

#### B) Item a Granel / Peso (`pricingType: 'weight'`)
- Entradas: `weightGrams` (inteiro em gramas, ex.: `1340` para 1,340 kg) e `pricePerKgCentavos` (inteiro em centavos/kg, ex.: `5490` para R$ 54,90/kg).
- Fórmula com arredondamento comercial **Half-Up em inteiros puros** (equivalente exato a `Math.round(weightGrams * pricePerKgCentavos / 1000)`, porém sem divisão em ponto flutuante):
  ```ts
  const totalCentavos = Math.floor((weightGrams * pricePerKgCentavos + 500) / 1000);
  ```
- Exemplos verificados:
  - `1340 g` de patinho a `R$ 54,90/kg` (`5490`): `Math.floor((1340 * 5490 + 500) / 1000) = Math.floor(7357100 / 1000) = 7357` (**R$ 73,57**).
  - `350 g` de mussarela a `R$ 49,90/kg` (`4990`): `Math.floor((350 * 4990 + 500) / 1000) = Math.floor(1747000 / 1000) = 1747` (**R$ 17,47**).
- **Regra Prática da Etiqueta da Balança:** No açougue e hortifruti brasileiro, a balança já imprime o preço final da etiqueta (que pode variar $\pm 1$ centavo conforme o truncamento da balança). O app suporta o campo opcional `scaleLabelTotalCentavos`: quando informado diretamente pelo usuário, ele prevalece como `totalCentavos` oficial do item para que o total do carrinho bata **no centavo exato com o cupom fiscal do caixa**.

#### C) Promoções de Atacarejo e Clube de Desconto
1. **Preço Atacado a partir de $N$ unidades (`promoType: 'wholesale'`):**
   - Parâmetros: `retailPriceCentavos`, `wholesalePriceCentavos` (`< retailPriceCentavos`), `minWholesaleQty` ($\ge 2$).
   - Fórmula:
     ```ts
     const appliedUnitPrice = quantity >= minWholesaleQty
       ? wholesalePriceCentavos
       : retailPriceCentavos;
     const totalCentavos = quantity * appliedUnitPrice;
     const savingsCentavos = (quantity * retailPriceCentavos) - totalCentavos;
     ```
   - Exemplo: Creme de leite R$ 3,40 (`340`) no varejo ou R$ 2,99 (`299`) levando 6+. Com `quantity = 6`: `totalCentavos = 1794` (R$ 17,94); `savingsCentavos = 2040 - 1794 = 246` (economia de R$ 2,46).

2. **Leve $X$ Pague $Y$ (`promoType: 'buy_x_pay_y'`):**
   - Parâmetros: `unitPriceCentavos`, `buyX` (inteiro $\ge 2$), `payY` (inteiro, $1 \le \text{payY} < \text{buyX}$).
   - Fórmula:
     ```ts
     const completeBundles = Math.floor(quantity / buyX);
     const remainderUnits = quantity % buyX;
     const paidUnits = (completeBundles * payY) + remainderUnits;
     const totalCentavos = paidUnits * unitPriceCentavos;
     const savingsCentavos = (quantity - paidUnits) * unitPriceCentavos;
     ```
   - Exemplo: "Leve 3 Pague 2" em detergente de R$ 2,89 (`289`), levando `4` unidades:
     - `completeBundles = 1`, `remainderUnits = 1`, `paidUnits = (1 * 2) + 1 = 3`.
     - `totalCentavos = 3 * 289 = 867` (**R$ 8,67**); `savingsCentavos = 289` (R$ 2,89 economizados).

3. **Desconto Percentual / Clube do Mercado (`promoType: 'percent_off'`):**
   - Parâmetros: `subtotalCentavos`, `discountBps` (inteiro `1..9999`, ex.: `1500` para 15% OFF).
   - Fórmula (Half-Up inteiro):
     ```ts
     const savingsCentavos = Math.floor((subtotalCentavos * discountBps + 5000) / 10000);
     const totalCentavos = subtotalCentavos - savingsCentavos;
     ```

---

### 4.3 Divisão de Orçamento Sem Perda de Centavos (Método do Maior Resto / Hamilton)

Para dividir qualquer `totalCentavos` entre as 9 categorias cujos pesos `weightBps[i]` somam exatamente `10.000`:

```ts
function allocateBudgetExact(
  totalCentavos: number,
  weightsBps: Array<{ categoryId: CategoryId; bps: number; canonicalOrder: number }>
): Record<CategoryId, number> {
  // 1. Validações de integridade
  if (!Number.isSafeInteger(totalCentavos) || totalCentavos < 0) {
    throw new Error('totalCentavos deve ser inteiro não-negativo seguro');
  }
  const sumBps = weightsBps.reduce((acc, w) => acc + w.bps, 0);
  if (sumBps !== 10_000) {
    throw new Error(`Soma dos pesos deve ser 10000 bps; recebido ${sumBps}`);
  }

  // 2. Quociente inteiro e resto exato (sem float)
  const parts = weightsBps.map((w) => {
    const numerator = totalCentavos * w.bps;
    return {
      categoryId: w.categoryId,
      bps: w.bps,
      canonicalOrder: w.canonicalOrder,
      allocated: Math.floor(numerator / 10_000),
      remainder: numerator % 10_000,
    };
  });

  // 3. Centavos residuais a distribuir (sempre entre 0 e N-1)
  const allocatedSum = parts.reduce((acc, p) => acc + p.allocated, 0);
  let residualCentavos = totalCentavos - allocatedSum;

  // 4. Ordenação determinística: maior resto -> maior peso -> ordem canônica
  const ranked = [...parts].sort((a, b) =>
    (b.remainder - a.remainder) ||
    (b.bps - a.bps) ||
    (a.canonicalOrder - b.canonicalOrder)
  );

  for (let i = 0; i < residualCentavos; i++) {
    ranked[i].allocated += 1;
  }

  // 5. Asserção de fechamento exato
  const result = {} as Record<CategoryId, number>;
  let finalCheck = 0;
  for (const p of ranked) {
    result[p.categoryId] = p.allocated;
    finalCheck += p.allocated;
  }
  if (finalCheck !== totalCentavos) {
    throw new Error('Violação de invariante: soma alocada difere do orçamento total');
  }
  return result;
}
```

---

### 4.4 Validação de Entradas, Atomicidade, Idempotência e Preservação de Histórico

1. **Matriz de Validação Rígida de Entrada (Fail-Fast):**
   - **Rejeitar imediatamente:** `NaN`, `Infinity`, `-Infinity`, strings vazias ou com 3+ casas decimais, valores negativos (`< 0`), não-inteiros (`!Number.isSafeInteger`).
   - **Limites de sanidade contra erro de digitação no mercado:**
     - `householdSize`: inteiro `1..20` (padrão sugerido `2`; seletor rápido `1, 2, 3, 4, 5+`).
     - `totalBudgetCentavos`: mínimo `100` (R$ 1,00), máximo `100_000_000` (R$ 1.000.000,00).
     - `unitPriceCentavos` / `pricePerKgCentavos`: mínimo `0` (sendo `0` permitido apenas enquanto `pending` ou com flag explícita `isFreebie: true`); máximo `5_000_000` (R$ 50.000,00 por item — acima disso bloqueia para evitar digitação acidental de código de barras no campo de preço!).
     - `quantity`: inteiro `1..999`.
     - `weightGrams`: inteiro `1..100_000` (1 g a 100 kg por lançamento).
     - `buyX` / `payY`: `buyX >= 2`, `1 <= payY < buyX`.

2. **Atomicidade (ACID Local em IndexedDB):**
   - Toda mutação composta — adicionar/editar/excluir item com recálculo de totais da sessão, ou rebalanceamento entre categorias — ocorre dentro de **uma única transação de leitura/escrita** (`db.transaction('rw', ...)`).
   - Em falha intermediária, ocorre `rollback` integral automático; o saldo exibido na barra de categoria nunca fica dessincronizado do somatório real dos itens `in_cart`.
   - Em transferências de rebalanceamento, valida-se explicitamente `sum(deltas) === 0` antes do commit.

3. **Idempotência e Prevenção de Duplicidade:**
   - Todo item criado ou importado do parser recebe uma chave de idempotência (`idempotencyKey`), evitando que um toque duplo no botão "Adicionar" (comum andando no mercado) ou a re-importação acidental do mesmo texto do WhatsApp crie registros duplicados e dobre o valor da compra.
   - Reexecutar a mesma operação com a mesma `idempotencyKey` retorna o registro já persistido sem alterar totais.

4. **Preservação de Histórico de Preços e Auditoria:**
   - **Histórico Imutável (`PriceHistoryEntry`):** Ao concluir uma ida ao mercado (ou ao confirmar um preço real na gôndola), o app grava uma entrada append-only com `{ productKey, displayName, categoryId, pricingType, unitPriceCentavos, recordedAt, storeName? }`. Alterar ou excluir um item em um mês futuro **nunca apaga nem sobrescreve** preços pagos em meses anteriores — permitindo mostrar tendências reais (ex.: *"Creme de leite subiu de R$ 3,20 para R$ 3,40 em relação ao mês passado"*).
   - **Sessões Concluídas:** Compras mensais já finalizadas são marcadas como `completed` (somente leitura por padrão). Caso o usuário precise corrigir um valor após fechar a compra, a ação exige confirmação explícita (*"Reabrir para ajuste"*) e registra o motivo/timestamp da revisão, preservando a integridade contábil do histórico mensal.

5. **Critérios Obrigatórios de Teste Automatizado (Dados Sintéticos):**
   - Todos os testes unitários e de integração do motor financeiro devem utilizar **exclusivamente dados sintéticos** (nunca dados reais de usuários) e validar obrigatoriamente:
     - Fechamento exato (`sum === totalBudgetCentavos`) para orçamentos de `R$ 0,01`, `R$ 1,00`, `R$ 500,00`, `R$ 600,00`, `R$ 833,33`, `R$ 900,00`, `R$ 1.200,00`, `R$ 1.500,00` e `R$ 2.400,00` em todos os 5 modos pré-definidos e com `householdSize` em `{1, 2, 3, 4, 5, 8}`.
     - Soma exata `10.000 bps` de cada preset.
     - Arredondamento half-up em peso (`1g`, `333g`, `350g`, `1340g`), atacarejo (abaixo, exatamente igual e acima de `minWholesaleQty`) e "Leve 3 Pague 2" (`qtd = 1, 2, 3, 4, 6, 7`).
     - Rejeição de `NaN`, `Infinity`, negativos, strings com 3 casas decimais (`"3,405"`) e valores absurdos (código de barras digitado no preço).
     - Rollback atômico em falha simulada durante rebalanceamento entre categorias e idempotência em submissão duplicada simultânea.
