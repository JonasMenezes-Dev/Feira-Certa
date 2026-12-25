# Documento de Apoio — Feira Certa (App de Compras de Supermercado PWA)

> **Status:** Especificação Final Consolidada, Auditada e Validada — **Pronta para Desenvolvimento da v1.0**  
> **Nome Oficial:** **Feira Certa** *(repositório sugerido: `feira-certa` · banco local: `feiracerta-db`)*  
> **Público-alvo:** Uso mensal em família (dinâmico por nº de pessoas na casa, padrão sugerido: 2 pessoas — mãe e filho)  
> **Plataformas:** iPhone (iOS Safari PWA) e Android (Chrome PWA) — **100% Offline-First**  
> **Hospedagem & Custo:** GitHub Pages (HTTPS gratuito, custo R$ 0,00, sem backend pago)

---

## Sumário

1. [Visão Executiva & Contrato Canônico do Projeto](#1-visão-executiva--contrato-canônico-do-projeto)
2. [Nome Oficial & Identidade de Marca (Feira Certa)](#2-nome-oficial--identidade-de-marca-feira-certa)
3. [Personas, Contexto Real no Mercado & Jornadas de Uso](#3-personas-contexto-real-no-mercado--jornadas-de-uso)
4. [Design System Premium & Wireframes das 4 Telas Centrais](#4-design-system-premium--wireframes-das-4-telas-centrais)
5. [Motor de Orçamento Realista, Escala por Casa (`householdSize`), Foco Mensal & Integridade Financeira](#5-motor-de-orçamento-realista-escala-por-casa-householdsize-foco-mensal--integridade-financeira)
6. [Parser Inteligente de Listas Coladas & Checklist de Mercado](#6-parser-inteligente-de-listas-coladas--checklist-de-mercado)
7. [Arquitetura Técnica PWA Offline-First, Modelo de Dados & Deploy Gratuito](#7-arquitetura-técnica-pwa-offline-first-modelo-de-dados--deploy-gratuito)
8. [Diagrama de Arquitetura & Fluxo Principal](#8-diagrama-de-arquitetura--fluxo-principal)
9. [Roadmap de Lançamento (v1.0 Completa + v1.1) & Plano de Testes](#9-roadmap-de-lançamento-v10-completa--v11--plano-de-testes)
10. [Registro de Decisões Validadas (Pronto para Codar)](#10-registro-de-decisões-validadas-pronto-para-codar)

---

## 1. Visão Executiva & Contrato Canônico do Projeto

### 1.1 O Problema Real e a Solução Proposta
Ir ao supermercado todo mês em família usando a calculadora do celular e listas soltas no WhatsApp gera três frustrações recorrentes: perder a conta quando alguém devolve ou troca um produto, chegar ao caixa sem saber se vai estourar o orçamento e terminar a compra sem enxergar **onde o dinheiro realmente foi**.

O **Feira Certa** substitui a calculadora e o bloco de notas por um **companheiro de corredor mobile-first**:
1. **Planejamento realista pelo tamanho da casa e Foco do Mês:** pergunta **quantas pessoas moram na casa** (`householdSize`), o orçamento total e o foco do mês (ex.: *"comprar mais carne"* ou *"reabastecer a despensa"*), calculando uma divisão equilibrada baseada nos **preços reais do Brasil (2025/2026)** e pisos viáveis dinâmicos.
2. **Registro item a item em 3 segundos:** anota produto, quantidade, peso ou etiqueta da balança com uma mão só (ex.: `2x creme de leite 3,40 = R$ 6,80`), organizando tudo automaticamente nas 9 categorias canônicas.
3. **Da lista colada do WhatsApp ao checklist interativo:** cola listas informais e transforma em checklist categorizado, pronto para marcar dentro do supermercado mesmo sem sinal 4G.
4. **Raio-X de onde gastou mais:** mostra no caixa e no pós-compra o ranking exato por categoria e os produtos que mais pesaram no carrinho, com resumo e lista prontos para compartilhar no WhatsApp.
5. **iPhone + Android, custo zero no Git:** PWA instalável na tela inicial de ambos os sistemas, hospedado gratuitamente no **GitHub Pages**, com dados salvos localmente (IndexedDB) e compartilhamento mãe ↔ filho sem servidor pago.

### 1.2 Contrato Canônico (Única Fonte de Verdade entre UX, Motor Financeiro e Dados)

| Dimensão | Valores Canônicos Obrigatórios |
| :--- | :--- |
| **9 Categorias (`CategoryId`)** | `acougue` (Açougue & Proteínas), `mercearia` (Mercearia & Despensa), `hortifruti` (Hortifruti), `laticinios` (Laticínios & Frios — inclui *creme de leite*), `padaria` (Padaria & Matinais — inclui *aveia* e *achocolatado*), `bebidas` (Bebidas), `limpeza` (Limpeza & Casa), `higiene` (Higiene Pessoal), `outros` (Outros & Extras). |
| **6 Modos de Foco (`FocusModeId`)** | `equilibrado`, `carnes`, `saudavel`, `despensa`, `economia`, `personalizado`. |
| **Tamanho da Casa (`householdSize`)** | Inteiro obrigatório `>= 1` (`1..20`, padrão sugerido `2` no seletor `1`, `2`, `3`, `4`, `5+`), usado para escalar pisos viáveis, faixas de orçamento, *soft caps* e tradução física da cesta. |
| **Integridade Monetária** | Exibição sempre em `R$ X,XX` (pt-BR); armazenamento e cálculos **100% em inteiros de centavos** (`valorCentavos: number`, ex.: `R$ 3,40` → `340`) e percentuais/escalas em **pontos-base inteiros** (`10.000 bps = 100,00%`). **Zero `float`.** |
| **Limiares Semânticos (Sem Sobreposição)** | `< 75%` Saudável (`#157A4B`) · `75% a 94,99%` Atenção (`#B45309`) · `95% a 100%` Alerta / No limite (`#B91C1C` em fundo suave `#FDECEC`) · `> 100%` Estouro (`#B91C1C` destaque sólido). |

---

## 2. Nome Oficial & Identidade de Marca (Feira Certa)

> **Nome oficial validado:** **Feira Certa** *(uso cotidiano: "Coloca no Feira Certa", "Planejei no Feira Certa")*

- **Racional do nome:** Une o vocabulário afetivo e brasileiro de abastecimento doméstico (**"feira"** — amplamente usado para a compra do mês e reposição da casa) à promessa direta de foco, precisão e tranquilidade financeira (**"certa"**). É natural para todas as gerações (acolhedor para a mãe), fácil de pronunciar, livre de estrangeirismos e sem a frieza de apps bancários corporativos.
- **Direção de Identidade:** Utilitário doméstico premium inspirado na legibilidade de um **cupom fiscal bem diagramado**, no frescor confiável de um **toldo de hortifruti** (`#0F4C3A`) e na clareza de uma **etiqueta de preço** sobre papel mineral anti-reflexo (`#F5F7F6`).
- **Alternativas exploradas e descartadas na ideação:** *CestaCerta*, *NaPonta*, *NoCarrinho* e *FeiraFirme*.

---

## 3. Personas, Contexto Real no Mercado & Jornadas de Uso

### 3.1 Personas Principais

- **Persona A — O Filho (Operador no Corredor e Organizador, 24–38 anos):** Conduz o carrinho e centraliza o controle de valores no celular (iPhone ou Android). Busca velocidade com uma mão só, colar a lista que a mãe mandou no WhatsApp sem redigitar, corrigir itens devolvidos na prateleira sem perder a soma e ver na hora quanto ainda pode gastar.
- **Persona B — A Mãe (Decisora da Casa e Co-leitora, 52–68 anos):** Avalia qualidade dos cortes, marcas e custo-benefício nas prateleiras; envia a lista pelo WhatsApp e acompanha a tela ao lado do filho (ou usa no próprio celular). Precisa de letras grandes e contrastadas (presbiopia leve), linguagem cotidiana sem jargões bancários e segurança contra toques acidentais (`Desfazer`).

### 3.2 Restrições Reais do Supermercado → Decisões de Produto

| Condição Real no Mercado | Decisão Concreta de UX / Engenharia |
| :--- | :--- |
| **Uma mão ocupada** (empurrando carrinho ou segurando bandeja) | Todas as ações frequentes (marcar item, teclado de preço, `+ Novo item`, abas) vivem na **zona do polegar** (terço inferior). |
| **Luz fluorescente forte e reflexos** | Interface **clara por padrão** (`#F5F7F6` anti-reflexo + `#18201E` contraste AAA). Modo escuro sob luz de gôndola vira espelho. |
| **Sinal 4G/5G fraco em galpões metálicos** | **100% Offline-First**: app inteiro em precache + gravação instantânea local no IndexedDB, sem login nem spinners. |
| **Interrupções e trocas de produto** | Estado salvo a cada toque; toast `Desfazer` por 5 s ao pular/excluir; edição de valor em 1 toque; opção *"Manter tela acesa"* (Wake Lock na v1.1). |
| **Leitura compartilhada a 50 cm** | Números grandes (`32px` no saldo, `16px+` nos itens) com `tabular-nums`, alinhados à direita em coluna limpa. |

### 3.3 Jornadas Completas (Ponta a Ponta)

#### Jornada 1 — Setup da Compra Mensal (Pessoas na Casa + Orçamento + Foco do Mês)
1. Toque em `Nova compra do mês` (título sugerido com o mês atual + atalho *"Repetir orçamento anterior"*).
2. **Quantas pessoas moram na casa? (`householdSize`, obrigatório):** seletor rápido de 1 toque na zona do polegar com opções `[ 1 ]`, `[ 2 ]` *(padrão sugerido)*, `[ 3 ]`, `[ 4 ]` e `[ 5+ ]` (abre `[-] 5 [+]`), com microcopy direto: *"Usamos esse número para calcular valores mínimos realistas e mostrar o que cabe no orçamento."*
3. Informar o **orçamento total** (ex.: `R$ 1.200,00`) e escolher 1 dos **6 modos de foco** (`equilibrado`, `carnes`, `saudavel`, `despensa`, `economia`, `personalizado`).
4. Conferir a prévia realista das 9 categorias com pisos e tradução física calibrados para `householdSize` (ex.: 2 pessoas com `R$ 1.200,00` em `carnes` → *"Com R$ 456,00 em Açougue, você cobre ~3 kg bovina 1ª + 2,5 kg bovina 2ª + 4 kg frango + 2,5 kg suíno + 1 kg linguiça + 3 dz ovos"*).
5. Opcionalmente travar ou ajustar valores individuais em reais (com redistribuição automática nas categorias livres) e tocar em `Salvar plano do mês`.

#### Jornada 2 — Colar / Importar Lista e Revisar Itens
1. Toque em `Colar lista` → botão de 1 toque `Colar da área de transferência` (ou abrir link compacto enviado pela mãe no WhatsApp).
2. O parser local (< 10 ms, offline) separa itens, extrai quantidades/pesos/preços pré-anotados, corrige erros comuns (*"detegente"* → *"Detergente"*) e sugere a categoria entre as 9 canônicas.
3. Na prévia: itens desconhecidos caem em `outros` com chip *"Escolher categoria"*; duplicidades exibem *"Já está na lista — Somar / Ignorar"*; mensagens soltas de WhatsApp (*"Bom dia filho"*) são filtradas ou removíveis em 1 toque.
4. `Adicionar itens à lista` envia todos como `pending` para o **Modo Mercado**.

#### Jornada 3 — Modo Mercado (Checklist + Lançamento Rápido + Controle de Foco)
1. **Barra de Orçamento Viva** fixa no topo: `No carrinho`, `Restante`, progresso semântico e contagem `14/28 un.` (toque expande a projeção `no carrinho + estimativa dos pendentes`).
2. **Filtros horizontais por categoria** com contador de pendentes + busca instantânea + separação clara entre `Falta pegar` (`pending`), `No carrinho` (`in_cart`, recolhível) e `Deixei pra depois` (`skipped`).
3. **Lançamento em 3 segundos (Bottom-Sheet):** toque no item abre o teclado numérico próprio (teclas `52px`, sem pulo do teclado do iOS) com digitação centavo-a-centavo (`3`→`4`→`0` = `R$ 3,40`), abas `Unidade`, `Peso/kg` (com suporte a etiqueta da balança) e `Atacarejo/Promo`, além de **prévia de impacto na categoria** antes de confirmar.
4. **Guardrails sem bloqueio:** ao estourar uma categoria, o app nunca impede o registro — oferece rebalancear puxando de categorias com sobra livre (`outros`, `bebidas`, categorias já concluídas) ou manter no total.

#### Jornada 4 — Conferência no Caixa e Raio-X Pós-Compra ("Onde Gastei Mais")
1. `Ir para o caixa` abre a visão limpa de conferência (total esperado em destaque + aviso se sobraram itens `pending` + ajuste rápido na fila).
2. `Encerrar compra` marca a sessão como `completed` (somente leitura por padrão, com opção explícita *"Reabrir para ajuste"*) e alimenta o histórico local imutável de preços (`PriceHistoryEntry`).
3. **Raio-X:** mostra economia/estouro frente à meta, selo de cumprimento do Foco do Mês, **ranking completo das 9 categorias** (maior para menor, Realizado vs. Meta) e **Top 5 itens que mais pesaram**.
4. Ações de 1 toque: `Compartilhar resumo no WhatsApp` e `Reaproveitar lista para o próximo mês`.

---

## 4. Design System Premium & Wireframes das 4 Telas Centrais

### 4.1 Decisões Estéticas Anti-Clichê
- **Adotado:** Papel mineral anti-reflexo (`#F5F7F6`) + verde-feira profundo (`#0F4C3A`), estrutura limpa de lista-cupom com divisórias de `1px`, rótulos naturais em *sentence case* e destaque concentrado na Barra de Orçamento Viva.
- **Descartado deliberadamente:** Bege editorial genérico com terracota, modo escuro como padrão, cards SaaS com sombras pesadas repetidas, cabeçalhos `EM CAIXA ALTA COM TRACKING` e animações de entrada em cascata que atrasam o uso no corredor.

### 4.2 Paleta de Cores (6 Tokens Principais WCAG AA+ + Neutros)

| Token CSS | Nome | Hex | Papel na Interface | Contraste (`#FFFFFF` / `#F5F7F6`) |
| :--- | :--- | :---: | :--- | :---: |
| `--bg-gondola` | Papel Gôndola | `#F5F7F6` | Fundo principal anti-reflexo sob luz de supermercado | Base |
| `--ink-cupom` | Grafite Cupom | `#18201E` | Textos principais, produtos, totais e preços | **16,6:1** / **15,4:1** (AAA) |
| `--brand-feira` | Verde Feira Profundo | `#0F4C3A` | Identidade da marca, CTA primário, aba ativa, `theme-color` | **9,9:1** / **9,2:1** (AAA) |
| `--status-saudavel` | Verde Folha | `#157A4B` | Saudável (`< 75%`), item confirmado no carrinho, economia | **5,4:1** / **5,0:1** (AA) |
| `--status-atencao` | Âmbar Limite | `#B45309` | Atenção (`75% a 94,99%`), aproximação do teto | **5,0:1** / **4,7:1** (AA) |
| `--status-estouro` | Vermelho Estouro | `#B91C1C` | Alerta (`95% a 100%`, fundo `#FDECEC`) e estouro (`> 100%`, sólido) | **6,5:1** / **6,0:1** (AA+) |

- **Neutros de apoio:** `--surface-folha: #FFFFFF`, `--ink-apoio: #4B5B56` (contraste 7,2:1 / 6,6:1), `--border-etiqueta: #D8E0DC`, fundos suaves de badge `#E8F5EE` (verde), `#FEF3E2` (âmbar) e `#FDECEC` (vermelho).
- **Redundância acessível:** cor nunca é o único indicador — sempre acompanhada de ícone (`✓`, `!`, `▲`) e texto direto (*"Dentro do plano"*, *"Perto do limite"*, *"No limite do teto"*, *"+R$ X,XX acima"*).

### 4.3 Tipografia (Auto-Hospedada Offline via `@fontsource`) & Acessibilidade
- **Display & Títulos:** `Bricolage Grotesque` (`600`, `700`) — calorosa e legível para saldo (`32px`), título de tela (`22px`) e categorias (`17px`).
- **Interface, Listas & Preços:** `IBM Plex Sans` (`400`, `500`, `600`, `700`) com `font-variant-numeric: tabular-nums lining-nums;` obrigatório em todo preço, peso e percentual — máxima diferenciação entre dígitos (`0/8`, `3/8`, `1/7`).
- **Pisos de legibilidade e toque:**
  - Itens, inputs e CTAs: **`16px` mínimo** (previne zoom automático no iOS Safari e facilita leitura para a mãe).
  - Metadados: **`14px` mínimo** + preferência opcional de **Texto Grande**.
  - Alvos de toque: **`>= 48×48px`** em todos os botões/chips; **`52px`** no teclado numérico; **`>= 56px`** por linha de item.
  - Microinterações funcionais: atualização fluida da barra (`240ms`), vibração leve no Android (`navigator.vibrate(12)`), toast `Desfazer` por 5 s, respeito integral a `prefers-reduced-motion` e regiões `aria-live="polite"`.

### 4.4 Wireframes ASCII das 4 Telas Centrais

> **Cenário unificado e auditado no centavo:** **Feira Certa** | *Compra de Maio* | Casa: `2 pessoas` (`householdSize: 2`) | Orçamento: `R$ 1.200,00` (`120.000` centavos) | Foco: `carnes` (matriz canônica Seção 5.2: `acougue` R$ 456, `mercearia` R$ 240, `hortifruti` R$ 108, `laticinios` R$ 96, `padaria` R$ 60, `bebidas` R$ 60, `limpeza` R$ 84, `higiene` R$ 72, `outros` R$ 24).

#### (a) Painel da Compra / Orçamento
```text
+------------------------------------------+
| Feira Certa               [Foco: Carnes] |
| Compra de Maio (2 pessoas)               |
|                                          |
| Restante para gastar                     |
| R$ 646,80                                |
| [============--------------]  46% usado  |
| No carrinho: R$ 553,20   Meta: R$ 1.200  |
+------------------------------------------+
| [ Colar lista ]       [ Ajustar foco ]   |
+------------------------------------------+
| Orçamento por categoria (9)              |
|                                          |
| Açougue & Proteínas             56%  [✓] |
| R$ 253,80 de R$ 456,00                   |
| [==============------------]             |
|------------------------------------------|
| Mercearia & Despensa            78%  [!] |
| R$ 186,90 de R$ 240,00   Perto do limite |
| [====================------]             |
|------------------------------------------|
| Laticínios & Frios              55%  [✓] |
| R$ 53,20 de R$ 96,00                     |
| [==============------------]             |
|------------------------------------------|
| Hortifruti                      30%  [✓] |
| R$ 32,40 de R$ 108,00                    |
| [========------------------]             |
|------------------------------------------|
| Limpeza & Casa                  32%  [✓] |
| R$ 26,90 de R$ 84,00                     |
| [========------------------]             |
|------------------------------------------|
| Outras 4 categorias (R$ 0,00)     [Ver]  |
| Padaria, Bebidas, Higiene, Outros        |
+------------------------------------------+
|  [ Plano* ]    [ Mercado ]    [ Raio-X ] |
+------------------------------------------+
```
*Conferência:* `253,80 + 186,90 + 53,20 + 32,40 + 26,90 = R$ 553,20`; `553,20 + 646,80 = R$ 1.200,00`.

#### (b) Checklist / Modo Mercado
```text
+------------------------------------------+
| Carrinho: R$ 553,20   Falta: R$ 646,80   |
| [============--------------]  14/28 un.  |
+------------------------------------------+
| [ Buscar item na lista...              ] |
| (Todas 28) (Açougue 3) (Laticínios 2) >  |
+------------------------------------------+
| Falta pegar (14)                         |
|                                          |
| [ ] Creme de leite 200g                  |
|     2 un   Laticínios       [Anotar R$]  |
|------------------------------------------|
| [ ] Patinho bovino                       |
|     1,5 kg   Açougue        [Anotar R$]  |
|------------------------------------------|
| [ ] Banana prata                         |
|     1 kg   Hortifruti       [Anotar R$]  |
|------------------------------------------|
|                                          |
| No carrinho (14)               [Recolher]|
|                                          |
| [x] Arroz tipo 1 5kg           R$ 50,00  |
|     2 un x R$ 25,00   Mercearia          |
|------------------------------------------|
| [x] Peito de frango            R$ 37,80  |
|     2,0 kg x R$ 18,90/kg   Açougue       |
|                                          |
|            [ Ir p/ caixa ] [+ Novo item] |
+------------------------------------------+
|  [ Plano ]    [ Mercado* ]    [ Raio-X ] |
+------------------------------------------+
```

#### (c) Bottom-Sheet de Lançamento Rápido de Preço
```text
+------------------------------------------+
|  (fundo levemente escurecido do Mercado) |
|==========================================|
|  ========                                |
|  Creme de leite 200g               [ x ] |
|  Categoria: [ Laticínios & Frios v ]     |
|                                          |
|  [ Unidade* ]  [ Peso/kg ]  [ Atacarejo ]|
|                                          |
|  Preço unitário              Quantidade  |
|  +-----------------+       +-----------+ |
|  | R$ 3,40         |       | [-] 2 [+] | |
|  +-----------------+       +-----------+ |
|                                          |
|  Impacto em Laticínios:                  |
|  R$ 53,20 -> R$ 60,00 (63% de R$ 96,00)  |
|------------------------------------------|
|  [   1   ]     [   2   ]     [   3   ]   |
|  [   4   ]     [   5   ]     [   6   ]   |
|  [   7   ]     [   8   ]     [   9   ]   |
|  [  00   ]     [   0   ]     [  Apag ]   |
|                                          |
|  [ Pular item ]  [ Colocar no carrinho ] |
|                    (total: R$ 6,80)      |
+------------------------------------------+
```
*Conferência:* `2 × R$ 3,40 = R$ 6,80`; `R$ 53,20 + R$ 6,80 = R$ 60,00` (`62,5%` de `R$ 96,00`, exibido `63%`).

#### (d) Raio-X de Gastos por Categoria (Pós-Compra)
```text
+------------------------------------------+
| Feira Certa               Raio-X de Maio |
| 2 pessoas   Foco: Carnes                 |
|                                          |
| Total gasto no mercado                   |
| R$ 1.165,80                              |
| [✓] Economizou R$ 34,20 (meta R$ 1.200)  |
| Foco Carnes: cumprido (38,4% em Açougue) |
+------------------------------------------+
| Onde você gastou mais                    |
|                                          |
| 1. Açougue & Proteínas        R$ 448,10  |
|    38,4% do total   Meta: R$ 456,00 [✓]  |
|    [========================-]           |
|------------------------------------------|
| 2. Mercearia & Despensa       R$ 254,90  |
|    21,9% do total   +R$ 14,90 acima [▲]  |
|    [=========================]           |
|------------------------------------------|
| 3. Hortifruti                 R$ 102,40  |
|    8,8% do total    Meta: R$ 108,00 [✓]  |
|    [=========----------------]           |
|------------------------------------------|
| 4. Laticínios & Frios          R$ 91,80  |
|    7,9% do total     Meta: R$ 96,00 [✓]  |
|    [========-----------------]           |
|------------------------------------------|
| 5. Limpeza & Casa              R$ 80,20  |
| 6. Higiene Pessoal             R$ 68,50  |
| 7. Padaria & Matinais          R$ 55,10  |
| 8. Bebidas                     R$ 46,90  |
| 9. Outros & Extras             R$ 17,90  |
+------------------------------------------+
| Top itens que mais pesaram               |
| 1. Patinho bovino (3,2 kg)    R$ 172,80  |
| 2. Peito de frango (4,0 kg)    R$ 75,60  |
| 3. Arroz tipo 1 5kg (2 un)     R$ 50,00  |
+------------------------------------------+
| [ Compartilhar no WhatsApp ]             |
| [ Reaproveitar lista p/ próximo mês ]    |
+------------------------------------------+
|  [ Plano ]    [ Mercado ]    [ Raio-X* ] |
+------------------------------------------+
```
*Conferência:* `448,10 + 254,90 + 102,40 + 91,80 + 80,20 + 68,50 + 55,10 + 46,90 + 17,90 = R$ 1.165,80` (`1.200,00 - 1.165,80 = R$ 34,20`); participações somam `100,0%`; top itens batem no centavo com preços 2025/2026 (`3,2 × 54,00`, `4,0 × 18,90`, `2 × 25,00`).

---

## 5. Motor de Orçamento Realista, Escala por Casa (`householdSize`), Foco Mensal & Integridade Financeira

### 5.1 Tabela Base de Preços Reais no Brasil (2025/2026)

Fundamentada na **Pesquisa Nacional da Cesta Básica (DIEESE/Conab — 27 capitais)**, IBGE/IPCA e monitoramentos de varejo/atacarejo 2025–2026 (onde a cesta individual oscila de **R$ 560–680** nas capitais de menor custo a **R$ 850–950** em SP/RJ/Florianópolis). Esta base embutida offline serve para estimativas iniciais e é substituída progressivamente pelo **histórico real do mercado da família** (`PriceHistoryEntry`).

| Categoria (`CategoryId`) | Produto de Referência | Unidade | Faixa Realista (R$) | Mediana Base | Centavos |
| :--- | :--- | :--- | :---: | :---: | :---: |
| `acougue` | Carne bovina 1ª (Patinho / Coxão Mole) | 1 kg | R$ 48,00 – R$ 60,00 | R$ 54,00 | `5400` |
| `acougue` | Carne bovina 2ª (Acém / Paleta / Músculo) | 1 kg | R$ 34,00 – R$ 46,00 | R$ 39,90 | `3990` |
| `acougue` | Peito de frango (filé / bandeja) | 1 kg | R$ 15,00 – R$ 22,00 | R$ 18,90 | `1890` |
| `acougue` | Lombo / Bisteca suína | 1 kg | R$ 19,90 – R$ 26,00 | R$ 22,90 | `2290` |
| `acougue` | Ovos brancos/vermelhos | Dúzia (12) | R$ 6,50 – R$ 10,00 | R$ 8,50 | `850` |
| `mercearia` | Arroz Tipo 1 | Pacote 5 kg | R$ 22,00 – R$ 28,00 | R$ 25,00 | `2500` |
| `mercearia` | Feijão Carioca ou Preto | Pacote 1 kg | R$ 6,50 – R$ 9,50 | R$ 8,00 | `800` |
| `mercearia` | Café torrado e moído | Pacote 500 g | R$ 17,00 – R$ 25,00 | R$ 21,00 | `2100` |
| `mercearia` | Óleo de soja | Garrafa 900 ml | R$ 7,50 – R$ 9,00 | R$ 8,20 | `820` |
| `mercearia` | Açúcar cristal / refinado | Pacote 1 kg | R$ 3,50 – R$ 4,50 | R$ 4,00 | `400` |
| `mercearia` | Macarrão espaguete / com ovos | Pacote 500 g | R$ 4,50 – R$ 6,50 | R$ 5,20 | `520` |
| `hortifruti` | Tomate | 1 kg | R$ 7,00 – R$ 14,00 | R$ 9,50 | `950` |
| `hortifruti` | Batata inglesa lavada | 1 kg | R$ 6,00 – R$ 10,50 | R$ 7,90 | `790` |
| `hortifruti` | Banana (Prata / Nanica) | 1 kg | R$ 4,50 – R$ 8,00 | R$ 6,20 | `620` |
| `laticinios` | Leite integral UHT | Caixa 1 L | R$ 5,00 – R$ 6,20 | R$ 5,50 | `550` |
| `laticinios` | **Creme de leite** | Caixinha 200 g | R$ 2,50 – R$ 3,80 | **R$ 3,40** | **`340`** |
| `laticinios` | Queijo Mussarela | 1 kg | R$ 38,00 – R$ 60,00 | R$ 48,00 | `4800` |
| `laticinios` | Manteiga com sal | Pote 200 g | R$ 9,80 – R$ 15,00 | R$ 12,00 | `1200` |
| `laticinios` | Margarina | Pote 500 g | R$ 6,00 – R$ 9,50 | R$ 7,80 | `780` |
| `padaria` | Pão de forma tradicional | 400–500 g | R$ 7,00 – R$ 12,00 | R$ 8,90 | `890` |
| `bebidas` | Refrigerante (grandes marcas) | Garrafa 2 L | R$ 7,50 – R$ 10,50 | R$ 9,00 | `900` |
| `limpeza` | Sabão em pó | 800 g – 1 kg | R$ 8,00 – R$ 18,00 | R$ 12,50 | `1250` |
| `limpeza` | Detergente líquido | Frasco 500 ml | R$ 2,20 – R$ 4,00 | R$ 2,80 | `280` |
| `higiene` | Papel higiênico folha dupla | 12 rolos | R$ 15,00 – R$ 30,00 | R$ 21,00 | `2100` |
| `higiene` | Creme dental | Tubo 90 g | R$ 3,50 – R$ 7,00 | R$ 4,90 | `490` |
| `higiene` | Sabonete em barra | 85–90 g | R$ 2,00 – R$ 4,50 | R$ 3,00 | `300` |

### 5.2 Matriz Canônica dos 6 Modos de Foco (`10.000 bps = 100%` Exatos)

| Categoria (`CategoryId`) | `equilibrado` | `carnes` | `saudavel` | `despensa` | `economia` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `acougue` | **26%** (`2600`) | **38%** (`3800`) | **27%** (`2700`) | **18%** (`1800`) | **24%** (`2400`) |
| `mercearia` | **24%** (`2400`) | **20%** (`2000`) | **18%** (`1800`) | **34%** (`3400`) | **32%** (`3200`) |
| `hortifruti` | **12%** (`1200`) | **9%** (`900`) | **22%** (`2200`) | **7%** (`700`) | **12%** (`1200`) |
| `laticinios` | **10%** (`1000`) | **8%** (`800`) | **11%** (`1100`) | **9%** (`900`) | **9%** (`900`) |
| `padaria` | **6%** (`600`) | **5%** (`500`) | **5%** (`500`) | **5%** (`500`) | **5%** (`500`) |
| `bebidas` | **5%** (`500`) | **5%** (`500`) | **2%** (`200`) | **4%** (`400`) | **1%** (`100`) |
| `limpeza` | **8%** (`800`) | **7%** (`700`) | **7%** (`700`) | **12%** (`1200`) | **9%** (`900`) |
| `higiene` | **6%** (`600`) | **6%** (`600`) | **6%** (`600`) | **9%** (`900`) | **7%** (`700`) |
| `outros` | **3%** (`300`) | **2%** (`200`) | **2%** (`200`) | **2%** (`200`) | **1%** (`100`) |
| **TOTAL** | **100%** (`10000`) | **100%** (`10000`) | **100%** (`10000`) | **100%** (`10000`) | **100%** (`10000`) |

- **Modo `personalizado` (6º modo):** parte de qualquer um dos 5 presets (ou do mês anterior), aceita edição por percentual (`bps`) ou valor travado em reais (`centavos`), oferece cadeado por categoria + botão *"Auto-ajustar livres"*, permite zerar categoria explicitamente (`"Zerada por escolha"`) e só salva quando `sum(alocacoesCentavos) === totalBudgetCentavos`.

### 5.3 Escala Sublinear Dinâmica por Tamanho da Casa (`householdSize`) & Faixas de Orçamento

Como custos fixos domésticos (óleo, temperos, produtos de limpeza, embalagens maiores) se diluem quando há mais pessoas na casa, os **Pisos Viáveis**, os **cortes de faixa** e os ***Soft Caps*** escalam de forma **sublinear** em pontos-base inteiros (`scaleBps`, base 2 pessoas = `10.000 bps`):

| Pessoas (`householdSize`) | Fator | `scaleBps` | Compra Parcial (`<`) | Faixa Enxuta (`<=`) | Faixa Ampla (`>`) | Soma Pisos Essenciais | Soft Cap Limpeza / Higiene |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1 pessoa** | `0,60×` | `6000` | `< R$ 240,00` | `<= R$ 390,00` | `> R$ 1.080,00` | R$ 291,00 (`29100`) | R$ 96,00 / R$ 78,00 |
| **2 pessoas (base)** | **`1,00×`** | **`10000`** | **`< R$ 400,00`** | **`<= R$ 650,00`** | **`> R$ 1.800,00`** | **R$ 485,00 (`48500`)** | **R$ 160,00 / R$ 130,00** |
| **3 pessoas** | `1,35×` | `13500` | `< R$ 540,00` | `<= R$ 877,50` | `> R$ 2.430,00` | R$ 654,75 (`65475`) | R$ 216,00 / R$ 175,50 |
| **4 pessoas** | `1,70×` | `17000` | `< R$ 680,00` | `<= R$ 1.105,00` | `> R$ 3.060,00` | R$ 824,50 (`82450`) | R$ 272,00 / R$ 221,00 |
| **5 pessoas** | `2,02×` | `20200` | `< R$ 808,00` | `<= R$ 1.313,00` | `> R$ 3.636,00` | R$ 979,70 (`97970`) | R$ 323,20 / R$ 262,60 |
| **$n \ge 5$ pessoas** | `1,70 + (n - 4) × 0,32` | `17000 + (n - 4) * 3200` | Escala inteira | Escala inteira | Escala inteira | Escala inteira | Escala inteira |

**Fórmula inteira pura (Half-Up sem float):** `scaleByHousehold(base2pCentavos, n) = Math.floor((base2pCentavos * getHouseholdScaleBps(n) + 5000) / 10000)`.

1. **Faixa 1 — Enxuto (`<= scaleByHousehold(65000, n)`):**
   - **Compra Mensal Enxuta (`scaleByHousehold(40000, n)` a `scaleByHousehold(65000, n)`):** aplica os **Pisos Viáveis escalados** a partir da base de 2 pessoas (`acougue` R$ 130, `mercearia` R$ 140, `hortifruti` R$ 60, `laticinios` R$ 50, `padaria` R$ 25, `limpeza` R$ 40, `higiene` R$ 40; `bebidas` e `outros` são discricionários com reserva mínima de R$ 5,00). Se alguma essencial ficar abaixo do piso, drena primeiro de `outros`, depois `bebidas`, e depois proporcionalmente das categorias acima do próprio piso (transferência soma-zero). Se `acougue < scaleByHousehold(6000, n)` sem trava manual, exibe aviso transparente sobre o preço real do kg de carne.
   - **Compra Parcial / Semanal (`< scaleByHousehold(40000, n)`):** detecta compra de reposição para `n` pessoas, desliga pisos mensais fixos para manter proporção limpa e avisa o usuário.
2. **Faixa 2 — Médio:** aplicação direta (1:1) dos pesos do foco + **Tradutor de Cesta Física** adaptado por pessoa (`Math.floor(alocacaoAcougue / householdSize)` decide mix de bovina 1ª vs. frango/ovos/suíno).
3. **Faixa 3 — Amplo (`> scaleByHousehold(180000, n)`):** aplica **Saturação Suave (*Soft Cap*) escalada** (opcional e desativada no modo `despensa`): limita `limpeza` e `higiene` aos tetos escalados e redistribui o excedente nas 5 categorias de alimentação via Método do Maior Resto.

#### Comparativo Prático por `householdSize`: 2 Pessoas vs. 4 Pessoas em `R$ 900,00` (`equilibrado`)
*Para 2 pessoas, R$ 900,00 é **Faixa Média** (pesos puros). Para 4 pessoas, R$ 900,00 cai na **Faixa Enxuta** (`R$ 680–1.105`), acionando os pisos de 4 pessoas em `mercearia` (`R$ 238,00`, `+R$ 22`) e `higiene` (`R$ 68,00`, `+R$ 14`), financiados pela compressão de `outros` (`-R$ 22`) e `bebidas` (`-R$ 14`):*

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

### 5.4 Simulações Auditadas (Base 2 Pessoas — Fechando com `0` Centavos de Diferença)

#### Comparativo das 3 Faixas Principais (`R$ 600` Economia · `R$ 1.200` Carnes · `R$ 1.500` Equilibrado)

| Categoria | `R$ 600,00` (`economia`) | `R$ 1.200,00` (`carnes`) | `R$ 1.500,00` (`equilibrado`) |
| :--- | :---: | :---: | :---: |
| `acougue` | R$ 144,00 (`14400`) | **R$ 456,00** (`45600`) | R$ 390,00 (`39000`) |
| `mercearia` | **R$ 192,00** (`19200`) | R$ 240,00 (`24000`) | R$ 360,00 (`36000`) |
| `hortifruti` | R$ 72,00 (`7200`) | R$ 108,00 (`10800`) | R$ 180,00 (`18000`) |
| `laticinios` | R$ 54,00 (`5400`) | R$ 96,00 (`9600`) | R$ 150,00 (`15000`) |
| `padaria` | R$ 30,00 (`3000`) | R$ 60,00 (`6000`) | R$ 90,00 (`9000`) |
| `bebidas` | R$ 6,00 (`600`) | R$ 60,00 (`6000`) | R$ 75,00 (`7500`) |
| `limpeza` | R$ 54,00 (`5400`) | R$ 84,00 (`8400`) | R$ 120,00 (`12000`) |
| `higiene` | R$ 42,00 (`4200`) | R$ 72,00 (`7200`) | R$ 90,00 (`9000`) |
| `outros` | R$ 6,00 (`600`) | R$ 24,00 (`2400`) | R$ 45,00 (`4500`) |
| **TOTAL (Diferença = 0¢)** | **R$ 600,00 (`60000`)** | **R$ 1.200,00 (`120000`)** | **R$ 1.500,00 (`150000`)** |

#### Provas de Borda: Piso Viável (`R$ 500,00`) e Maior Resto (`R$ 833,33`) em `equilibrado` (2 pessoas)

| Categoria | `R$ 500,00` Linear → **Com Piso Viável** | `R$ 833,33` (`83.333¢`) Quociente + Resto → **Final** |
| :--- | :--- | :--- |
| `acougue` (26%) | R$ 130,00 → **R$ 130,00** (`0`) | `21666` (resto 58, +0¢) → **R$ 216,66** |
| `mercearia` (24%) | R$ 120,00 → **R$ 140,00** (`+R$ 20,00`) | `19999` (resto 92, +1¢) → **R$ 200,00** |
| `hortifruti` (12%) | R$ 60,00 → **R$ 60,00** (`0`) | `9999` (resto 96, +1¢) → **R$ 100,00** |
| `laticinios` (10%) | R$ 50,00 → **R$ 50,00** (`0`) | `8333` (resto 30, +0¢) → **R$ 83,33** |
| `padaria` (6%) | R$ 30,00 → **R$ 30,00** (`0`) | `4999` (resto 98, +1¢) → **R$ 50,00** |
| `bebidas` (5%) | R$ 25,00 → **R$ 5,00** (`-R$ 20,00`) | `4166` (resto 65, +1¢) → **R$ 41,67** |
| `limpeza` (8%) | R$ 40,00 → **R$ 40,00** (`0`) | `6666` (resto 64, +1¢) → **R$ 66,67** |
| `higiene` (6%) | R$ 30,00 → **R$ 40,00** (`+R$ 10,00`) | `4999` (resto 98, +1¢) → **R$ 50,00** |
| `outros` (3%) | R$ 15,00 → **R$ 5,00** (`-R$ 10,00`) | `2499` (resto 99, +1¢) → **R$ 25,00** |
| **TOTAL** | **R$ 500,00** (ajuste líquido = `0`) | `83326 + 7¢` = **`83333¢` (R$ 833,33 exatos)** |

### 5.5 Rebalanceamento Zero-Sum & Projeção Preditiva de Caixa
- **Sobra livre protegida:** `sobraLivre[d] = max(0, teto[d] - (inCart[d] + pendingEstimated[d]))` — nunca sugere drenar dinheiro reservado para itens pendentes da lista.
- **Ordem de doadores sugeridos:** `outros` → `bebidas` → categorias já 100% concluídas com sobra → demais categorias com maior sobra (protegendo a categoria central do foco ativo).
- **Transferência atômica:** executada em única transação ACID com soma algébrica obrigatoriamente igual a `0` (`sum(deltas) === 0`).
- **Projeção no caixa:** `projectedTotalCentavos = inCartCentavos + pendingEstimatedCentavos` (estimativa em 4 níveis: preço pré-anotado → histórico local → tabela base Brasil → contador transparente `"+ N itens sem preço estimado"`). Dispara alerta antecipado se o carrinho ainda cabe no orçamento, mas a projeção final ultrapassa a meta.

### 5.6 Regras Inegociáveis de Integridade Financeira
- **Parser de moeda sem `float`:** nunca usar `parseFloat(str) * 100`. Extrair reais e centavos via regex (máximo 2 casas decimais) e compor `reais * 100 + centavos`.
- **Fórmulas em inteiros puros:**
  - **Unitário:** `quantity * unitPriceCentavos`
  - **Peso / granel (Half-Up inteiro):** `Math.floor((weightGrams * pricePerKgCentavos + 500) / 1000)` — ou `scaleLabelTotalCentavos` direto da etiqueta da balança (tem precedência para bater no centavo com o caixa).
  - **Atacarejo por quantidade (`wholesale_threshold`):** `quantity >= minQty ? wholesaleUnitPriceCentavos : unitPriceCentavos`.
  - **Leve X Pague Y (`buy_x_pay_y`):** `(Math.floor(qty / buyQty) * payQty + (qty % buyQty)) * unitPriceCentavos`.
  - **Desconto percentual (`percent_off`):** `subtotal - Math.floor((subtotal * discountBps + 5000) / 10000)`.
- **Alocação sem perda de centavos:** Método do Maior Resto (Hamilton) com desempate determinístico (`maior resto → maior peso bps → ordem canônica`) e asserção final `sum === totalCentavos`.
- **Fail-Fast & Sanidade:** rejeita `NaN`, `Infinity`, negativos, não-inteiros, 3+ casas decimais, `householdSize` fora de `1..20`, `unitPriceCentavos > 5_000_000` (protege contra digitar código de barras no preço), `quantity` fora de `1..999` e `weightGrams` fora de `1..100_000`.
- **Idempotência & Histórico Imutável:** `&idempotencyKey` único impede duplicação em toques duplos/reimportações; `PriceHistoryEntry` é *append-only* e nunca sobrescreve preços pagos em meses anteriores.

---

## 6. Parser Inteligente de Listas Coladas & Checklist de Mercado

Roda **100% local e offline em < 10 ms** sem depender de API externa ou IA paga, em um pipeline determinístico de **7 estágios**:

1. **Pré-processamento & Segmentação Segura:** normalização Unicode (`NFC`), remoção de caracteres invisíveis do WhatsApp (`\u200B`, `\u200E`, `\uFEFF`), remoção de prefixos de encaminhamento (`"[09:15, 04/04/2026] Mãe:"`), detecção de cabeçalhos de seção (`"AÇOUGUE:"` → hint temporário) e split por `\n`, `;` ou vírgula **não-decimal** (protegendo `"3,40"` e `"1,5kg"` via `/\s*;\s*|(?<!\d),\s*|\s*,(?!\d)|(?<=\d,\d{2}),/`).
2. **Limpeza de Ruído:** captura dica de emojis (`🥩`, `🍅`, `🧼`), remove bullets (`-`, `*`, `•`, `[ ]`, `1.`) e descarta saudações/linhas vazias.
3. **Extração de Preço (Zero Float):** reconhece `R$ 3,40`, `R$ 79,90/kg`, `a 3,40`, `@ 4,50` ou preço no fim da linha (`creme de leite 3,40`), convertendo por string direta para `Centavos`. Se houver peso + preço sem `/kg`, ativa `priceNeedsConfirmation: true`.
4. **Extração de Quantidade / Peso & Desambiguação Embalagem vs. Granel:**
   - **Embalagem padrão (`pricingType: 'unit'` + `packageLabel`):** produtos embalados (`arroz`, `feijao`, `cafe`, `acucar`, `oleo`, `leite`, `creme de leite`, `detergente`, `sabao em po`) ou presença de substantivo de embalagem (`pacote`, `pct`, `caixa`, `lata`, `fardo`) → ex.: `"- arroz 5kg (2)"` vira `unit`, `quantity: 2`, `packageLabel: "5kg"`.
   - **Pesáveis/balança (`pricingType: 'weight'` + `weightGrams`):** cortes de `acougue`, itens de `hortifruti` e frios fatiados (`mussarela`, `presunto`) com medida em `kg`/`g` → ex.: `"1,5kg patinho"` vira `weight`, `weightGrams: 1500`.
5. **Normalização & Correção de Typos Comuns:** remove preposições de borda e corrige erros recorrentes PT-BR (`detegente` → `Detergente`, `musarela` → `Mussarela`, `feijao` → `Feijão`).
6. **Auto-Categorização Local (9 Categorias Canônicas):** precedência estrita — **(1) expressões compostas primeiro** (`creme de leite` → `laticinios`; `leite de coco` → `mercearia`; `peito de peru` → `laticinios`; `água sanitária` → `limpeza`; `pão de queijo` → `padaria`), **(2) palavras-chave/radicais** (`achocolatado`/`aveia` → `padaria`), **(3) histórico local do usuário**, **(4) hint de cabeçalho/emoji**, **(5) fallback `outros` com `confidence: 'low'`**.
7. **Deduplicação & Prévia Interativa:** compara `${normalizedName}::${packageLabel ?? ''}` tanto dentro do lote colado quanto contra a sessão atual, oferecendo *"Somar quantidades"* ou *"Ignorar"* antes de persistir.

### Exemplos Reais de Entrada → Saída Estruturada

| Entrada Colada | `name` | `packageLabel` | `categoryId` | Tipo & Qtd/Peso | `unitPriceCentavos` |
| :--- | :--- | :---: | :---: | :--- | :---: |
| `"2x creme de leite"` | `Creme de leite` | `null` | `laticinios` | `unit` · `qty: 2` | `null` |
| `"creme de leite 3,40"` | `Creme de leite` | `null` | `laticinios` | `unit` · `qty: 1` | `340` (`R$ 3,40`) |
| `"1,5kg patinho"` | `Patinho` | `null` | `acougue` | `weight` · `1500 g` | `null` |
| `"500g queijo mussarela"` | `Queijo mussarela` | `null` | `laticinios` | `weight` · `500 g` | `null` |
| `"- arroz 5kg (2)"` | `Arroz` | `"5kg"` | `mercearia` | `unit` · `qty: 2` | `null` |
| `"• 3 detegente"` | `Detergente` | `null` | `limpeza` | `unit` · `qty: 3` | `null` |
| `"🥩 picanha 1,2kg R$ 79,90/kg"` | `Picanha` | `null` | `acougue` | `weight` · `1200 g` | `7990` (`total: 9588`) |
| `"leite integral 4,89, 2x café 500g"` | `Leite integral` / `Café` | `null` / `"500g"` | `laticinios` / `mercearia` | `unit(1)` / `unit(2)` | `489` / `null` |

---

## 7. Arquitetura Técnica PWA Offline-First, Modelo de Dados & Deploy Gratuito

### 7.1 Stack Tecnológica (100% Gratuita e Estática no GitHub Pages)

| Camada | Escolha | Motivo Objetivo |
| :--- | :--- | :--- |
| **UI & Linguagem** | **React 19 + TypeScript 5 (`strict`)** | Tipagem estrita (`noUncheckedIndexedAccess`, zero `any`) impede erros silenciosos de cálculo ou categoria. |
| **Build & Estilo** | **Vite 6 + Tailwind CSS v4** | Bundle enxuto para 4G fraco, tokens CSS nativos e suporte direto ao `base: '/feira-certa/'` no GitHub Pages. |
| **PWA & Offline** | **`vite-plugin-pwa` (Workbox)** | Precache versionado de HTML/JS/CSS/ícones/fontes (`@fontsource/*`); `registerType: 'prompt'` evita reload no meio da compra. |
| **Banco Local** | **IndexedDB via Dexie.js v4** | Transações atômicas ACID, índices compostos, centenas de MB para anos de histórico (`feiracerta-db`). |
| **Validação & Share** | **Zod + `lz-string`** | Validação em runtime de todo dado externo (JSON/URL/inputs) + compressão de listas em links curtos sem backend. |
| **Testes** | **Vitest + `fake-indexeddb` + Playwright** | Cobertura completa: motor financeiro, parser, rollback ACID e E2E mobile/offline. |

### 7.2 Compatibilidade Real iPhone (iOS Safari) & Android (Chrome)
- **Manifest & Meta Tags obrigatórias:** `name: 'Feira Certa'`, `short_name: 'Feira Certa'`, `viewport-fit=cover`, `apple-mobile-web-app-capable="yes"`, `apple-mobile-web-app-status-bar-style="black-translucent"`, `theme-color="#0F4C3A"`, `background_color="#F5F7F6"`, `display="standalone"`, `apple-touch-icon` **180×180 PNG opaco** (fundo transparente vira preto no iOS) + ícones Android `192`, `512` e `maskable-512`.
- **Safe Area & Ergonomia iOS:** `env(safe-area-inset-top)` no topo (Notch/Dynamic Island), `env(safe-area-inset-bottom)` na barra inferior, `font-size >= 16px` em todo input (evita zoom automático no Safari), teclado numérico integrado + `inputMode="decimal"`.
- **Instalação guiada:** Android usa `beforeinstallprompt` nativo; iOS exibe cartão discreto de 2 passos (*"Compartilhar ↑ → Adicionar à Tela de Início"*), protegendo também o armazenamento local contra a política de 7 dias do Safari.
- **Armazenamento Persistente:** chamada automática a `navigator.storage.persist()` para proteger o banco local.

### 7.3 Compartilhamento Mãe ↔ Filho Sem Servidor Pago (3 Canais)
1. **Link Compacto via WhatsApp (`lz-string` em `#/importar?v=1&d=...`):** inclui `householdSize` (`"h": 2`), orçamento, foco e itens; uma lista de 40 itens gera ~550–850 caracteres no fragmento `#` da URL (privacidade total: nunca passa por logs HTTP). Ao abrir, valida com Zod e oferece *"Criar nova compra"* ou *"Mesclar sem duplicar"*. Se passar de 1.800 caracteres, alterna automaticamente para envio de `.json`.
2. **Texto Formatado para WhatsApp (`Web Share API`):** envia lista agrupada por categoria ou resumo pós-compra (*"Onde gastamos mais"*) em 1 toque.
3. **Backup & Restauração Integral (`feira-certa-backup-YYYY-MM-DD.json`):** exportação e restauração transacional validada por Zod com deduplicação por `idempotencyKey`.
- *Evolução futura opcional (Sync em tempo real):* todas as entidades já nascem com `id` (UUID), `updatedAt`, `deletedAt` (soft-delete) e `idempotencyKey`, permitindo acoplar Supabase Free Tier ou P2P WebRTC/CRDT (`Yjs`) sem reescrever UI nem domínio.

### 7.4 Deploy Automático no GitHub Pages (Após Desenvolvimento Local)
- **Roteamento:** **Hash Routing (`#/`)** + cópia `dist/index.html → dist/404.html` e `.nojekyll`.
- **Subpath dinâmico:** `base: process.env.VITE_BASE_PATH ?? '/feira-certa/'` (no GitHub Actions: `VITE_BASE_PATH: /${{ github.event.repository.name }}/`).
- **Portão de qualidade no CI (`.github/workflows/deploy.yml`):** a cada push na `main`, executa `npm ci` → `typecheck` → `lint` → `npm test -- --run` → `npm run build` → deploy via `actions/deploy-pages@v4`.
- **Passo rápido de publicação quando o app local estiver pronto:**
  1. Criar o repositório público **`feira-certa`** no GitHub (vazio, sem README inicial).
  2. Rodar localmente `git init -b main`, `git add .`, `git commit -m "feat: lancamento v1.0 Feira Certa PWA"`, `git remote add origin https://github.com/<usuario>/feira-certa.git`, `git push -u origin main`.
  3. No GitHub: **Settings → Pages → Source → GitHub Actions**. Em ~1–2 minutos, o app estará no ar em `https://<usuario>.github.io/feira-certa/` pronto para instalar no iPhone e Android.

### 7.5 Modelo de Dados Consolidado (TypeScript Estrito + Dexie IndexedDB)

```ts
export type Centavos = number;     // Inteiro seguro >= 0 (R$ 3,40 -> 340)
export type BasisPoints = number;  // Inteiro 0..10_000 (100% -> 10_000)
export type Grams = number;        // Inteiro > 0 (1,5 kg -> 1500)

export type CategoryId =
  | 'acougue' | 'mercearia' | 'hortifruti' | 'laticinios'
  | 'padaria' | 'bebidas' | 'limpeza' | 'higiene' | 'outros';

export type FocusModeId =
  | 'equilibrado' | 'carnes' | 'saudavel'
  | 'despensa' | 'economia' | 'personalizado';

export type SessionStatus = 'planning' | 'shopping' | 'completed' | 'archived';
export type ItemStatus = 'pending' | 'in_cart' | 'skipped';

export type PromoRule =
  | { readonly kind: 'buy_x_pay_y'; readonly buyQty: number; readonly payQty: number }
  | { readonly kind: 'wholesale_threshold'; readonly minQty: number; readonly wholesaleUnitPriceCentavos: Centavos }
  | { readonly kind: 'percent_off'; readonly discountBps: BasisPoints };

export interface ShoppingSession {
  readonly id: string;
  readonly title: string;
  readonly monthKey: string;                  // "YYYY-MM"
  readonly status: SessionStatus;
  readonly householdSize: number;             // Inteiro >= 1 (1..20; padrão sugerido 2)
  readonly totalBudgetCentavos: Centavos;
  readonly focusMode: FocusModeId;
  readonly storeName: string | null;
  readonly schemaVersion: number;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly completedAt: number | null;
  readonly deletedAt: number | null;
}

export interface CategoryBudget {
  readonly id: string;                        // `${sessionId}:${categoryId}`
  readonly sessionId: string;
  readonly categoryId: CategoryId;
  readonly weightBps: BasisPoints;            // Soma das 9 === 10_000
  readonly allocatedCentavos: Centavos;       // Soma das 9 === totalBudgetCentavos
  readonly rebalancedDeltaCentavos: Centavos; // Soma dos deltas === 0
  readonly isLocked: boolean;
  readonly updatedAt: number;
}

interface ShoppingItemBase {
  readonly id: string;
  readonly sessionId: string;
  readonly name: string;
  readonly normalizedName: string;
  readonly packageLabel: string | null;
  readonly categoryId: CategoryId;
  readonly status: ItemStatus;
  readonly estimatedPriceCentavos: Centavos | null;
  readonly totalCentavos: Centavos;
  readonly promoRule: PromoRule | null;
  readonly isFreebie?: boolean;
  readonly rawInput: string | null;
  readonly sortOrder: number;
  readonly idempotencyKey: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly checkedAt: number | null;
  readonly deletedAt: number | null;
}

export interface UnitShoppingItem extends ShoppingItemBase {
  readonly pricingType: 'unit';
  readonly unitPriceCentavos: Centavos | null;
  readonly quantity: number;
  readonly weightGrams: null;
}

export interface WeightShoppingItem extends ShoppingItemBase {
  readonly pricingType: 'weight';
  readonly unitPriceCentavos: Centavos | null;       // Preço por 1 kg
  readonly scaleLabelTotalCentavos: Centavos | null; // Etiqueta da balança (tem precedência)
  readonly quantity: 1;
  readonly weightGrams: Grams;
}

export type ShoppingItem = UnitShoppingItem | WeightShoppingItem;

export interface PriceHistoryEntry {
  readonly id: string;
  readonly normalizedName: string;
  readonly displayName: string;
  readonly packageLabel: string | null;
  readonly categoryId: CategoryId;
  readonly pricingType: 'unit' | 'weight';
  readonly unitPriceCentavos: Centavos;
  readonly storeName: string | null;
  readonly sessionId: string;
  readonly recordedAt: number;
  readonly idempotencyKey: string;
}
```

- **Banco & Índices Dexie (`FeiraCertaDatabase` / `feiracerta-db`):**
  - `sessions`: `'id, monthKey, status, updatedAt, deletedAt'`
  - `categoryBudgets`: `'id, sessionId, [sessionId+categoryId]'`
  - `items`: `'id, sessionId, [sessionId+status], [sessionId+categoryId], normalizedName, &idempotencyKey, deletedAt'`
  - `priceHistory`: `'id, [normalizedName+recordedAt], categoryId, sessionId, &idempotencyKey'`
  - `focusPresets`: `'id, isCustom'`

### 7.6 Estrutura Modular de Pastas (`feira-certa/`)
- `src/domain/` — regras puras (zero dependência de React/DOM): `constants/`, `finance/` (`money.ts`, `itemCalculator.ts`, `budgetAllocator.ts`), `parser/` (7 estágios), `schemas/` (Zod).
- `src/data/` — persistência local-first (`db.ts`, `storagePersistence.ts`, `repositories/`).
- `src/features/` — `setup/`, `import-list/`, `market-mode/`, `analytics/`, `share/`.
- `src/shared/` — `ui/` (Design System), `hooks/` (`useWakeLock`, `useOnlineStatus`, `useInstallPrompt`), `pwa/`.
- `tests/` — `unit/`, `integration/` (`fake-indexeddb`), `e2e/` (Playwright).

---

## 8. Diagrama de Arquitetura & Fluxo Principal

```mermaid
flowchart TD
    U["Mae e Filho no Mercado (iPhone / Android)"] --> SHELL["Feira Certa PWA (React 19 + Precache Workbox)"]
    SW["Service Worker (Cache-First Offline)"] -.->|"Carrega instantaneo sem 4G"| SHELL
    GHP["GitHub Pages (HTTPS Gratuito + GitHub Actions)"] -.->|"Atualizacao controlada quando online"| SW

    SHELL -->|"1. Pessoas na Casa + Orcamento + Foco"| MOTOR["Motor de Orcamento (householdSize + 6 Modos + Hamilton)"]
    SHELL -->|"2. Cola Lista do WhatsApp"| PARSER["Parser Inteligente Offline (7 Estagios + 9 Categorias)"]
    SHELL -->|"3. Anota Preco / Peso / Balanca"| CALC["Motor Financeiro (Centavos Inteiros, Zero Float)"]

    MOTOR -->|"Alocacao exata (soma === total)"| DB["IndexedDB feiracerta-db (Dexie ACID + Idempotencia)"]
    PARSER -->|"Itens validados (Zod)"| DB
    CALC -->|"Carrinho + Guardrails + Historico"| DB

    DB -->|"Leitura reativa em tempo real"| SHELL
    DB -->|"4. Raio-X e Compartilhamento"| SHARE["WhatsApp / Link LZ-String (#/importar) / Backup JSON"]
```

---

## 9. Roadmap de Lançamento (v1.0 Completa + v1.1) & Plano de Testes

### 9.1 Escopo de Lançamento Aprovado

| Versão | Objetivo Principal | Entregas Essenciais | Critério de Aceite |
| :--- | :--- | :--- | :--- |
| **v1.0 — MVP Funcional Completo (1º Lançamento no Ar)** | Entregar o app completo já usável na próxima compra do mês | Setup (`householdSize` + orçamento + **6 Modos de Foco** com Pisos Viáveis dinâmicos e Hamilton); **Parser de Listas Coladas** (7 estágios) + revisão; **Modo Mercado** (checklist + teclado em centavos unitário/peso/etiqueta); **Guardrails, Projeção de Caixa & Rebalanceamento Zero-Sum**; **Raio-X Pós-Compra**; compartilhamento **WhatsApp / link LZ-String / backup JSON**; PWA Offline-First iOS & Android + pipeline GitHub Pages. | Instalar o **Feira Certa** no iPhone e Android, ligar Modo Avião, configurar compra (2p e 4p), colar lista de 25 itens, lançar preços/pesos, rebalancear categoria, conferir Raio-X fechando no centavo, reabrir sem perda e compartilhar via link/WhatsApp sem duplicar itens. |
| **v1.1 — Polimento & Evolução Pós-Uso Real** | Inteligência multi-mês e refinamentos de campo após uso real | **Histórico Multi-Mês (`PriceHistoryEntry`)** com comparativo de inflação pessoal por produto/mercado; UI dedicada de **promoções de atacarejo** (`Leve X Pague Y`, atacado por qtd, `% OFF`); *Screen Wake Lock* ("Manter tela acesa"), toast `Desfazer` em soft-delete e auditoria Lighthouse >= 95. | Registrar 2 compras em meses distintos, validar cálculo de variação de preço por item, testar promoções de atacarejo em centavos inteiros e atingir Lighthouse >= 95 em PWA e Acessibilidade. |

### 9.2 Plano de Testes Automatizados (Portão Obrigatório no CI)
*Todos os testes utilizam exclusivamente **dados sintéticos** (nunca dados pessoais ou bancários reais).*
- **Estáticos:** `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess`) + ESLint.
- **Unitários Financeiros (Vitest):** parser de moeda sem float (`"19,99" === 1999`), escala `householdSize` (`1`, `2`, `3`, `4`, `6`), arredondamento half-up por peso, precedência de `scaleLabelTotalCentavos`, promoções de atacarejo, propriedade `sum(allocated) === total` em 100+ valores (incluindo `R$ 0,01`, `R$ 500,00`, `R$ 833,33`, `R$ 900,00` 2p vs. 4p), rejeição de `NaN`/negativos/`householdSize < 1`/3 casas/código de barras.
- **Unitários Parser (Vitest):** corpus de 40+ listas reais brasileiras, desambiguação embalagem vs. granel (`arroz 5kg` vs. `1,5kg patinho`), precedência de termos compostos (`creme de leite`, `leite de coco`, `água sanitária`, `peito de peru`) e deduplicação.
- **Integração ACID (Vitest + `fake-indexeddb`):** atomicidade de criação/rebalanceamento com rollback em erro simulado, bloqueio de duplicidade por `idempotencyKey` e round-trip de backup JSON / link LZ-String preservando `householdSize` e centavos exatos.
- **E2E Mobile & Offline (Playwright):** Service Worker + `setOffline(true)`, fluxos completos em viewports iPhone SE (`375×667`), iPhone 15 (`390×844`) e Android (`412×915`), validando inputs `>= 16px` e alvos de toque `>= 48×48px`.

---

## 10. Registro de Decisões Validadas (Pronto para Codar)

Todas as decisões de produto, design e arquitetura foram confirmadas pelo usuário — **nenhum bloqueio pendente para iniciar a implementação da v1.0**:

- [x] **1. Nome oficial e repositório:** **Feira Certa** (`feira-certa`, banco `feiracerta-db`, `base: '/feira-certa/'`).
- [x] **2. Direção visual:** Tema claro anti-reflexo aprovado (**Papel Gôndola `#F5F7F6` + Verde Feira `#0F4C3A`** + tokens semânticos WCAG AA+).
- [x] **3. Tamanho da casa dinâmico:** Pergunta obrigatória de nº de pessoas (`householdSize`, seletor `1`, `2`, `3`, `4`, `5+`, padrão sugerido `2`) calibrando pisos viáveis, faixas e tradução física via escala sublinear inteira.
- [x] **4. Classificação de itens de borda:** `creme de leite` padronizado em **Laticínios & Frios** e `achocolatado`/`aveia` em **Padaria & Matinais** (sempre editáveis em 1 toque e aprendidas pelo histórico local).
- [x] **5. Escopo do 1º lançamento:** **v1.0 — MVP Funcional Completo** (Setup + Parser + Modo Mercado + Motor de Foco + Guardrails/Rebalanceamento + Raio-X + Compartilhamento WhatsApp/Link/JSON), com **v1.1** para histórico multi-mês, atacarejo avançado e polimento pós-uso.
- [x] **6. Publicação no GitHub Pages:** Desenvolvimento e validação 100% locais primeiro; repositório `feira-certa` criado pelo usuário em seguida para publicação automática via GitHub Actions.
