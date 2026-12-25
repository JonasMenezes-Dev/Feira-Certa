# Seção 01 — Produto, UX e Design System (Feira Certa)

> **Escopo desta seção:** Visão de produto, identidade e racional do nome oficial **Feira Certa**, personas e contexto real de uso dentro do supermercado, jornadas completas de ponta a ponta (incluindo dimensionamento por número de pessoas na casa), direção visual autoral e Design System mobile-first com wireframes ASCII das 4 telas centrais.
>
> **Contrato compartilhado:** Todos os fluxos e componentes respeitam exatamente as **9 categorias canônicas** (`acougue`, `mercearia`, `hortifruti`, `laticinios`, `padaria`, `bebidas`, `limpeza`, `higiene`, `outros`), os **6 modos de foco** (`equilibrado`, `carnes`, `saudavel`, `despensa`, `economia`, `personalizado`) e a regra de **integridade monetária** (exibição em `R$ X,XX` pt-BR; domínio técnico sempre em inteiros de centavos).

---

## 1. Visão do Produto e Identidade (Feira Certa)

### 1.1 Visão e Promessa Central
Ir ao supermercado todo mês em família não deveria exigir equilibrar o carrinho em uma mão e a calculadora do celular na outra — muito menos chegar ao caixa sem saber por que a conta passou do esperado.

O **Feira Certa** (PWA mobile-first hospedado gratuitamente no GitHub Pages, compatível com iPhone e Android) substitui a calculadora solta e as listas estáticas de WhatsApp por um **companheiro de corredor**:

1. **Planejamento guiado por objetivo e tamanho da casa:** Antes de sair, o usuário informa **quantas pessoas moram na casa**, define o orçamento mensal e escolhe o **Foco do Mês** (como priorizar carnes ou reabastecer a despensa). O app divide o orçamento de forma realista entre as 9 categorias e traduz números em referências práticas proporcionais à família.
2. **Da lista no WhatsApp ao checklist em segundos:** Basta colar a lista enviada pela mãe ou escrita nas notas; o app reconhece itens, quantidades, pesos e categorias automaticamente.
3. **Lançamento de preço em 3 segundos no corredor:** Com uma única mão, o usuário marca cada item, informa o valor (por unidade, por peso na balança ou em oferta de atacarejo) e vê imediatamente quanto já gastou, quanto ainda pode gastar e como cada categoria está em relação ao foco.
4. **Clareza absoluta de onde o dinheiro foi:** No caixa e no pós-compra, um raio-x limpo mostra exatamente quais categorias e produtos mais pesaram no total — sem jargão bancário nem gráficos confusos.

### 1.2 Nome Oficial Validado e Racional de Marca

> **Nome oficial definido:** **Feira Certa** *(uso no dia a dia: "Coloca no Feira Certa", "Planejei no Feira Certa")*

- **Racional do nome oficial:** Une o vocabulário afetivo e cotidiano brasileiro de abastecimento doméstico (**"feira"** — amplamente usado para a compra do mês e reposição da casa) à promessa direta de foco, precisão e tranquilidade financeira (**"certa"**). É natural para todas as gerações (especialmente acolhedor para a mãe), fácil de pronunciar, livre de estrangeirismos e sem a frieza de aplicativos bancários corporativos.
- **Alinhamento com a identidade visual:** O nome **Feira Certa** reforça diretamente a paleta de verde-mercado profundo (`#0F4C3A`, `--brand-feira`) e a estética de cupom limpo + frescor de mercado.
- **Alternativas exploradas na etapa de ideação (descartadas após validação):** *CestaCerta*, *NaPonta*, *NoCarrinho* e *FeiraFirme* — avaliadas e preteridas em favor da fluidez e calor humano de **Feira Certa**.

---

## 2. Personas e Contexto Real de Uso no Mercado

### 2.1 Personas Principais

#### Persona A — O Filho (Operador no Corredor e Organizador)
- **Perfil:** 24 a 38 anos, usuário habitual de smartphone (iPhone ou Android), costuma conduzir o carrinho e centralizar o controle de gastos durante a compra mensal com a mãe.
- **Dores atuais:** Soma valores na calculadora nativa; se erra um número ou devolve um produto na prateleira, perde a conta inteira; ao chegar em casa, sabe apenas o valor da nota fiscal, mas não sabe se o estouro veio da carne, dos frios ou da limpeza.
- **O que valoriza:** Velocidade de lançamento com um polegar, colar a lista que recebeu no WhatsApp sem redigitar tudo, feedback instantâneo do saldo restante e resumo pronto para compartilhar com a família.

#### Persona B — A Mãe (Decisora da Casa e Co-leitora)
- **Perfil:** 52 a 68 anos, conhece a rotina alimentar da casa, avalia qualidade de cortes de carne, marcas e custo-benefício nas prateleiras. Envia a lista pelo WhatsApp ou acompanha os valores direto na tela do filho (e ocasionalmente usa o app no próprio celular).
- **Dores atuais:** Letras pequenas, cinza apagado e botões minúsculos cansam a vista (presbiopia leve); menus cheios de termos técnicos ("alocação percentual", "ticket médio") geram insegurança; medo de apertar algo errado e apagar a compra.
- **O que valoriza:** Números grandes e nítidos, linguagem cotidiana ("Quanto ainda posso gastar", "Açougue", "No carrinho"), confirmação clara e botão de desfazer caso toque por engano.

### 2.2 Restrições Reais do Ambiente de Supermercado

O design não é feito para alguém sentado no sofá com Wi-Fi rápido — é projetado para o ambiente hostil de um hipermercado ou atacarejo:

| Condição real no mercado | Impacto direto nas decisões de UX e UI |
| :--- | :--- |
| **Uso com uma única mão** (outra mão empurrando o carrinho ou segurando bandeja de carne) | Todas as ações frequentes (marcar item, abrir teclado de preço, adicionar item avulso, trocar aba) ficam na **zona do polegar** (terço inferior da tela). Nada crítico no canto superior esquerdo. |
| **Iluminação fluorescente forte e reflexos** | Interface **clara por padrão** em fundo papel-mineral anti-reflexo (`#F5F7F6`) com tinta grafite profunda (`#18201E`) e contraste WCAG AA+/AAA. Modo escuro sob luz forte de gôndola transforma a tela em espelho e reduz a legibilidade. |
| **Sinal 4G/5G fraco ou inexistente** (galpões metálicos de atacarejo) | Experiência **100% offline-first**: cada toque salva localmente na hora, sem telas de carregamento, sem exigir login e sem mensagens alarmistas de "sem internet". |
| **Interrupções e mudanças de ideia constantes** (fila do açougue, troca de marca, devolução de item) | Estado persistido em tempo real (se a tela apagar no bolso, volta exatamente onde estava); ação `Desfazer` visível por 5 segundos ao pular ou remover item; edição de preço/quantidade em 1 toque. |
| **Leitura compartilhada a 50 cm de distância** (filho mostra a tela para a mãe) | Saldo restante e gasto por categoria com tipografia robusta e `tabular-nums`, sem abreviações enigmáticas, permitindo que duas pessoas leiam juntas rapidamente no corredor. |
| **Sem servidor pago / sem cadastro obrigatório** | Compartilhamento da lista pronta ou do resumo pós-compra via WhatsApp (texto estruturado ou link compacto), mantendo a colaboração entre mãe e filho simples e gratuita. |

---

## 3. Jornadas Principais (Fluxos Completos)

### Jornada 1 — Setup da Compra Mensal (Pessoas na Casa + Orçamento + Foco do Mês)

**Objetivo:** Em menos de 45 segundos, calibrar o tamanho da casa, definir o teto da compra do mês e alinhar as prioridades da família antes de entrar no mercado.

1. **Início da compra e tamanho da casa (campo obrigatório):** Na tela inicial vazia ou ao iniciar novo mês, o usuário toca em `Nova compra do mês`. O app pré-preenche o título com o mês corrente (ex.: *"Compra de Maio"*, editável) e apresenta lado a lado/em sequência imediata:
   - **Quantas pessoas moram na casa?** (`householdSize`, obrigatório): seletor rápido de 1 toque na zona do polegar com opções `[ 1 ]`, `[ 2 ]` *(sugerido por padrão)*, `[ 3 ]`, `[ 4 ]` e `[ 5+ ]` (que abre controle `[-] 5 [+]` para casas maiores). Texto de apoio direto: *"Usamos esse número para calcular valores mínimos realistas e mostrar o que cabe no orçamento."*
   - **Orçamento total do mês:** campo em destaque central (ex.: `R$ 1.200,00`), com atalhos rápidos baseados no histórico anterior (ex.: *"Repetir R$ 1.200,00"*).
2. **Escolha do Foco do Mês:** O usuário seleciona um dos **6 modos de foco oficiais**, apresentados em cartões claros com descrição prática em linguagem cotidiana:
   - `equilibrado` — **Equilibrado:** Distribuição balanceada para manter a casa abastecida em todas as frentes.
   - `carnes` — **Foco em Carnes:** Reserva fatia maior para `acougue` (cortes bovinos, frango, peixes e ovos), ajustando extras com equilíbrio.
   - `saudavel` — **Mais Saudável:** Prioriza `hortifruti`, proteínas magras e básicos integrais, contendo supérfluos e bebidas.
   - `despensa` — **Reabastecer Despensa:** Reforça `mercearia`, `limpeza` e `higiene` para meses de reposição pesada (arroz, feijão, óleo, sabão).
   - `economia` — **Economia Máxima:** Protege os itens essenciais de alimentação básica e corta ao mínimo `bebidas`, `padaria` e `outros`.
   - `personalizado` — **Personalizado:** Permite ajustar manualmente o valor em reais de cada categoria (com soma travada ao orçamento total).
3. **Prévia realista por categoria (calibrada por `householdSize`):** Imediatamente abaixo, o app exibe a divisão sugerida para as **9 categorias canônicas** (`acougue`, `mercearia`, `hortifruti`, `laticinios`, `padaria`, `bebidas`, `limpeza`, `higiene`, `outros`), recalculando dinamicamente os pisos viáveis e o **indicador de realidade** conforme o número de pessoas escolhido (ex.: para **2 pessoas** com `R$ 1.200,00` em `carnes`: *"Com R$ 456,00 em Açougue, você cobre cerca de 5 kg de carne bovina + 6 kg de frango + 2 kg de suíno + 1 cartela de 30 ovos"*; ao alternar para **4 pessoas**, o app ajusta os pisos e sinaliza com transparência se o orçamento exige foco em itens básicos ou compra parcial).
4. **Ajuste fino sem fricção:** Se o usuário quiser mudar apenas uma categoria (ex.: subir `higiene` em R$ 20,00), o app permite editar o valor direto na linha e redistribui a diferença automaticamente entre as categorias destravadas — ou ativa o modo `personalizado` sem perder o restante do plano.
5. **Conclusão:** Toque em `Salvar plano do mês` -> redireciona para o **Painel da Compra**, já pronto para importar a lista ou ir direto às compras.

---

### Jornada 2 — Colar / Importar Lista de Compras e Revisar Itens

**Objetivo:** Transformar a lista informal que a mãe mandou no WhatsApp em um checklist categorizado sem trabalho manual repetitivo.

1. **Entrada da lista:** No Painel da Compra ou no Modo Mercado, o usuário toca em `Colar lista`. Abre-se uma folha limpa com área de texto grande e botão de 1 toque `Colar da área de transferência` (também suporta abrir um link de lista compartilhado pelo WhatsApp).
2. **Exemplo real colado pelo usuário:**
   ```text
   2x creme de leite 3,40
   1,5kg patinho
   - arroz 5kg (2)
   500g queijo mussarela
   banana prata
   3 detergente
   ```
3. **Tela de revisão inteligente:** Em menos de 1 segundo (processamento 100% local), o app exibe a prévia estruturada antes de confirmar:
   - Cada linha mostra **nome normalizado**, **quantidade/peso detectado**, **preço pré-anotado** (se houver, como `R$ 3,40` no creme de leite — já marcável como referência ou direto no carrinho) e **pílula da categoria sugerida** entre as 9 oficiais.
   - **Tratamento transparente de ambiguidades:**
     - Itens não reconhecidos caem em `outros` com destaque sutil *"Escolher categoria"* (1 toque abre seletor horizontal das 9 categorias).
     - **Duplicidades:** Se *"Arroz 5kg"* já existir na lista da compra atual, o app sinaliza inline: *"Já está na lista — Somar quantidade / Ignorar"*.
     - O usuário pode excluir uma linha mal colada (ex.: um *"Bom dia filho"* que veio junto do WhatsApp) com 1 toque no `×`.
4. **Confirmação:** Toque em `Adicionar 6 itens à lista` -> todos entram com status `pending` no **Modo Mercado**, agrupados por categoria.

---

### Jornada 3 — Modo Mercado (Checklist + Lançamento Rápido + Controle de Foco)

**Objetivo:** Registrar cada produto colocado no carrinho em até 3 segundos, mantendo visibilidade constante do saldo mensal e do teto de cada categoria.

1. **Topo fixo de orientação (Barra de Orçamento Viva):**
   - Sempre visível durante a rolagem: exibe **No carrinho** (`R$ 553,20`), **Restante** (`R$ 646,80`), barra de progresso com cor semântica e indicador discreto de itens pendentes (`14 de 28 itens`).
   - Um toque no topo expande a **estimativa combinada** (o que já está no carrinho + estimativa dos itens ainda pendentes com base no histórico de preços).
2. **Navegação pelo corredor:**
   - **Filtros rápidos horizontais** por categoria (mostrando contador de pendentes, ex.: `Açougue (3)`, `Laticínios (2)`), permitindo focar no corredor em que a pessoa está parada agora.
   - **Busca instantânea** por nome (útil em listas longas de 40+ itens).
   - Três estados claros de item (alinhados ao modelo de dados):
     - `pending` (**Falta pegar**) — no topo da lista, com botão de ação imediata `Anotar R$`.
     - `in_cart` (**No carrinho**) — seção recolhível logo abaixo, exibindo quantidade/peso, preço unitário e subtotal exato; 1 toque permite corrigir valor ou devolver à prateleira.
     - `skipped` (**Deixei pra depois**) — acessível por gesto ou botão *"Não achei / pular"* dentro da folha do item, sem apagar o histórico da lista e com aviso `Desfazer` por 5 segundos.
3. **Lançamento Ultrarrápido de Preço (Bottom-Sheet na zona do polegar):**
   - **Item da lista:** Um toque em *"Creme de leite 200g"* abre a folha inferior com o **teclado numérico integrado do app** (botões grandes de 52px, sem pulo do teclado nativo do iOS). O usuário digita `3`, `4`, `0` -> o campo formata ao vivo para `R$ 3,40`.
   - **Três abas simples de precificação:**
     - **Unidade (`unit`):** Preço unitário + controle `[-] 2 [+]` -> calcula `2 × R$ 3,40 = R$ 6,80`.
     - **Peso / kg (`weight`):** Peso em `kg` ou `g` (ex.: `1,500 kg` ou `500 g`) + preço por kg (ex.: `R$ 54,00/kg`) — ou digitação direta do valor da etiqueta da balança.
     - **Atacarejo / Promo:** Atalhos reais de supermercado brasileiro (*"Leve X, pague Y"* ou *"Preço atacado a partir de N un."*).
   - **Prévia de impacto antes de confirmar:** Logo acima do botão principal, uma linha calma informa o efeito na categoria: *"Laticínios irá de R$ 53,20 para R$ 60,00 (63% de R$ 96,00)"*.
   - **Item avulso (fora da lista):** Botão fixo `+ Novo item` no canto inferior direito. Aceita entrada em linha única (ex.: digitar `"achocolatado 9,90"` já separa nome, sugere categoria `padaria` e preenche o preço) ou preenchimento passo a passo.
4. **Guardrails de Foco e Rebalanceamento Inteligente:**
   - Limiares visuais consistentes com o Motor de Orçamento (sem sobreposição de faixas):
     - `< 75%`: **Saudável** (verde + rótulo *"Dentro do plano"*).
     - `75% a 94,99%`: **Atenção** (âmbar + rótulo *"Perto do limite"*).
     - `95% a 100%`: **Alerta / no limite** (vermelho suave + *"No limite do teto"*).
     - `> 100%`: **Estouro** (vermelho sólido + ícone de alerta + valor excedido explícito, ex.: *"+R$ 14,90 acima"*).
   - Quando uma categoria estoura o teto planejado, o app **nunca bloqueia** o lançamento; em vez disso, exibe um cartão discreto e acionável no topo daquela categoria: *"Mercearia passou R$ 14,90. Puxar da sobra de Bebidas ou manter no total?"* com dois botões claros (`Rebalancear` / `Manter assim`).

---

### Jornada 4 — Conferência no Caixa e Resumo Pós-Compra ("Onde Gastei Mais")

**Objetivo:** Evitar surpresas na boca do caixa e fechar o mês com uma visão cristalina de onde o dinheiro rendeu ou vazou.

1. **Modo Conferência no Caixa:**
   - Ao tocar em `Ir para o caixa`, a interface simplifica para foco total na conferência: mostra o **Total esperado no caixa** em fonte grande (`R$ 1.165,80`), contagem de itens no carrinho (`34 itens`) e um alerta suave se ainda houver itens `pending` na lista (*"Faltam 2 itens da lista — ver antes de passar no caixa"*).
   - Se o caixa registrar preço divergente da prateleira ou a família desistir de 1 produto na fila, o ajuste ou remoção é feito em 2 toques direto dessa tela.
2. **Encerramento da Compra:**
   - Toque em `Encerrar compra` salva um registro imutável da sessão no IndexedDB e atualiza o histórico local de preços por produto (sem sobrescrever compras passadas).
3. **Raio-X de Gastos ("Onde Gastei Mais"):**
   - **Resumo de cabeça:** Total gasto (`R$ 1.165,80`), economia ou estouro frente ao orçamento (`Economizou R$ 34,20`), e selo de resultado do Foco do Mês (*"Foco Carnes cumprido: 38,4% do total em Açougue"*).
   - **Ranking de categorias (maior para menor):** Todas as categorias ordenadas por gasto real, com barra horizontal comparando **Realizado vs. Meta**, valor em `R$ X,XX`, participação percentual no total e destaque claro para qualquer categoria que estourou.
   - **Top 5 produtos que mais pesaram:** Mostra os itens de maior impacto financeiro no carrinho (ex.: *"1. Patinho bovino — R$ 172,80"*, *"2. Peito de frango — R$ 75,60"*), revelando vilões invisíveis do carrinho.
   - **Ações pós-compra:**
     - `Compartilhar resumo no WhatsApp` (gera texto formatado limpo — cabeçalho *"Feira Certa: Compra de Maio"* — para a mãe guardar no grupo da família).
     - `Salvar itens fixos para o próximo mês` (reaproveita a base da lista sem precisar começar do zero).

---

## 4. Direção Visual e Design System Premium

### 4.1 Processo de Design em Dois Passos (Decisão Autoral e Revisão Anti-Clichê)

**Passo 1 — Conceito visual enraizado no assunto:**
A identidade parte do universo tátil e legível do mercado brasileiro bem cuidado: a clareza vertical de um **cupom fiscal bem diagramado**, o frescor confiável de um **toldo de feira/hortifruti** e a precisão de uma **etiqueta de preço limpa**. Em vez de parecer um dashboard corporativo de banco ou um app de finanças intimidador, o app transmite **calma de utilitário premium**: fundo claro anti-reflexo, divisórias estruturais finas, zero ruído decorativo e uma única área de ousadia visual — a **Barra de Orçamento Viva** acoplada a números tabulares de alta legibilidade.

**Passo 2 — Revisão crítica anti-clichê (o que descartamos deliberadamente e por quê):**
- *Descartado:* Fundo bege-creme quente (`#F4F1EA`) com serifada editorial e acento terracota — clichê genérico de interfaces geradas por IA que não conversa com a luminosidade fria nem com a praticidade de supermercado. **Escolha adotada:** Papel mineral frio anti-reflexo (`#F5F7F6`) + verde-mercado profundo (`#0F4C3A`).
- *Descartado:* Modo escuro como padrão com verde ácido/neon — péssimo sob lâmpadas fluorescentes de hipermercado (reflexo intenso na tela) e cansativo para a mãe ler preços. **Escolha adotada:** Light-first de alto contraste WCAG AA+/AAA.
- *Descartado:* "Kit de cards SaaS" com sombras cinzas difusas iguais em todos os blocos, gradientes decorativos e rótulos `EM CAIXA ALTA COM ESPAÇAMENTO` acima de cada título. **Escolha adotada:** Hierarquia de **lista-cupom estruturada** com bordas finas de `1px` (`#D8E0DC`), elevação reservada apenas ao cabeçalho fixo e às folhas inferiores (bottom-sheets), e rótulos sempre em **sentence case** natural em português.
- *Descartado:* Fonte monospace para rótulos pequenos ou setas `→` penduradas em botões. **Escolha adotada:** `IBM Plex Sans` com `tabular-nums` para máxima distinção entre dígitos (`3`, `8`, `6`, `0`) sem sacrificar naturalidade de leitura.

---

### 4.2 Paleta de Cores (6 Tokens Principais + Neutros Estruturais)

Todos os tokens de texto e estado foram calibrados para cumprir **WCAG AA (≥ 4,5:1)** ou **AAA (≥ 7:1)** tanto sobre branco puro (`#FFFFFF`) quanto sobre o fundo mineral (`#F5F7F6`).

#### Núcleo da Paleta (6 Tokens Hex Nomeados)

| Token CSS | Nome | Hex | Papel exato na interface | Contraste (sobre `#FFFFFF` / `#F5F7F6`) |
| :--- | :--- | :--- | :--- | :--- |
| `--bg-gondola` | Papel Gôndola | `#F5F7F6` | Fundo principal das telas (reduz ofuscamento sob luz forte de mercado) | Base de superfície |
| `--ink-cupom` | Grafite Cupom | `#18201E` | Textos principais, nomes de itens, totais e preços em destaque | **16,6:1** / **15,4:1** (AAA) |
| `--brand-feira` | Verde Feira Profundo | `#0F4C3A` | Identidade da marca, botão primário, foco ativo, aba selecionada, anel de foco | **9,9:1** / **9,2:1** (AAA) |
| `--status-saudavel` | Verde Folha | `#157A4B` | Orçamento saudável (`< 75%`), item confirmado no carrinho, economia no mês | **5,4:1** / **5,0:1** (AA) |
| `--status-atencao` | Âmbar Limite | `#B45309` | Zona de atenção (`75% a 94,99%`), alerta de proximidade do teto da categoria | **5,0:1** / **4,7:1** (AA) |
| `--status-estouro` | Vermelho Estouro | `#B91C1C` | Zona de alerta (`95% a 100%`, com fundo suave) e estouro (`> 100%`, destaque sólido), erro de entrada | **6,5:1** / **6,0:1** (AA+) |

#### Neutros Estruturais de Apoio (Derivados)
- `--surface-folha`: `#FFFFFF` — Superfície de linhas ativas da lista, bottom-sheet de preço e barra superior fixa.
- `--ink-apoio`: `#4B5B56` — Metadados secundários (unidade, categoria, quantidade pendente). Contraste **7,2:1** em `#FFFFFF` e **6,6:1** em `#F5F7F6`.
- `--border-etiqueta`: `#D8E0DC` — Divisórias de `1px` entre itens da lista e contornos de campos/chips.
- Fundos tintados de status (apenas para badges/banners suaves, sempre com o respectivo token de texto acima): Verde suave `#E8F5EE`, Âmbar suave `#FEF3E2`, Vermelho suave `#FDECEC`.

> **Regra inegociável de acessibilidade cromática:** A cor **nunca** é o único sinal de estado do orçamento. Cada faixa combina cor + texto direto + ícone/marcador:
> - `< 75%`: Verde + ícone `✓` + *"Dentro do plano"*
> - `75% a 94,99%`: Âmbar + ícone `!` + *"Perto do limite"*
> - `95% a 100%`: Vermelho suave (`#FDECEC` / `#B91C1C`) + ícone `!` + *"No limite do teto"*
> - `> 100%`: Vermelho sólido (`#B91C1C`) + ícone `▲` + *"+R$ X,XX acima"*

---

### 4.3 Tipografia e Escala Tipográfica

Duas famílias reais do **Google Fonts**, ambas com suporte completo aos acentos do português brasileiro (`á, ã, ç, é, ê, í, ó, õ, ú`):

1. **Display e Títulos — `Bricolage Grotesque` (pesos `600`, `700`):** Personalidade calorosa e contemporânea para o nome da compra, cabeçalhos de tela e o valor principal do orçamento/saldo. Quebra a frieza de apps puramente bancários sem comprometer a legibilidade.
2. **Interface, Listas e Preços — `IBM Plex Sans` (pesos `400`, `500`, `600`, `700`):** Aberturas amplas, altura-x generosa e diferenciação cirúrgica entre algarismos semelhantes (`0/8`, `3/8`, `1/7`, `6/9`). Obrigatório aplicar `font-variant-numeric: tabular-nums lining-nums;` em **todos** os valores monetários, pesos, quantidades e percentuais para alinhamento vertical perfeito e atualização sem "tremor" visual durante a digitação.

#### Escala Tipográfica Mobile-First

| Papel | Família | Tamanho | Peso | Line-height | Uso específico |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Display Saldo** | `Bricolage Grotesque` | `32px` (`2rem`) | `700` | `1.10` | Saldo restante no Painel, total no Caixa e valor digitado no teclado de preço |
| **Título de Tela** | `Bricolage Grotesque` | `22px` (`1.375rem`) | `700` | `1.20` | Nome da compra (*"Compra de Maio"*), cabeçalhos de seção principal |
| **Subtítulo / Categoria** | `Bricolage Grotesque` | `17px` (`1.0625rem`) | `600` | `1.25` | Cabeçalho de categoria no checklist e título do bottom-sheet |
| **Item / Input / CTA** | `IBM Plex Sans` | `16px` (`1rem`) | `500`–`600` | `1.35` | Nome do produto na lista, inputs de texto (16px evita zoom automático no iOS Safari) e botões principais |
| **Preço na Linha** | `IBM Plex Sans` | `16px` (`1rem`) | `700` | `1.20` | Valores `R$ X,XX` alinhados à direita em coluna tabular |
| **Metadado / Apoio** | `IBM Plex Sans` | `14px` (`0.875rem`) | `400`–`500` | `1.35` | Quantidade, unidade (`2 un`, `1,5 kg`), nome da categoria, textos de ajuda (**piso mínimo legível — nada abaixo de 14px para leitura essencial**) |
| **Tecla do Teclado** | `IBM Plex Sans` | `22px` (`1.375rem`) | `600` | `1.00` | Dígitos `0–9` no teclado numérico próprio do lançamento rápido |

---

### 4.4 Arquitetura de Layout Mobile-First e Zona do Polegar (Thumb-Zone)

- **Estrutura em 3 zonas verticais:**
  1. **Zona Superior (leitura passiva, fixa):** Título da compra + **Barra de Orçamento Viva** (gasto atual, restante e progresso). Respeita `env(safe-area-inset-top)` no iPhone (notch/Dynamic Island).
  2. **Zona Central (conteúdo rolável):** Filtros por categoria, lista de itens ou ranking de gastos.
  3. **Zona Inferior (thumb-zone — ação ativa):** Barra de navegação principal com 3 destinos diretos (`Plano`, `Mercado`, `Raio-X`), botão de ação rápida `+ Novo item` e **Bottom-Sheets** para lançamento de preço e colagem de lista. Respeita `env(safe-area-inset-bottom)` acima da barra de gestos do iOS/Android.
- **Alinhamento rigoroso:**
  - Textos, nomes de produtos e descrições sempre **alinhados à esquerda**.
  - Valores em `R$ X,XX` e percentuais sempre **alinhados à direita** em coluna tabular — o olho percorre os preços na vertical como em um cupom fiscal limpo.
- **Raio de borda por hierarquia (sem uniformidade artificial):**
  - Bottom-sheets: `20px` apenas no topo.
  - Botões primários e cartões de foco: `12px`.
  - Pílulas de filtro e badges de status: `999px` (pill).
  - Linhas de lista dentro de grupos: planas com divisória de `1px`, sem cards empilhados desperdiçando área útil em telas de 375px.

---

### 4.5 Wireframes ASCII das 4 Telas Centrais

> **Cenário coerente ilustrado nas 4 telas:** **Feira Certa** | *Compra de Maio* | Casa: `2 pessoas` (`householdSize: 2`) | Orçamento Total: `R$ 1.200,00` (`120000` centavos) | Foco: `carnes` (**Foco em Carnes**), seguindo exatamente a matriz canônica da Seção 02: `acougue` R$ 456,00 (38%), `mercearia` R$ 240,00 (20%), `hortifruti` R$ 108,00 (9%), `laticinios` R$ 96,00 (8%), `padaria` R$ 60,00 (5%), `bebidas` R$ 60,00 (5%), `limpeza` R$ 84,00 (7%), `higiene` R$ 72,00 (6%) e `outros` R$ 24,00 (2%) — soma exata de `R$ 1.200,00`, com preços de referência 2025/2026 da Seção 02.

#### Tela (a) — Painel da Compra / Orçamento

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
*Conferência matemática da tela (a):* `253,80 + 186,90 + 53,20 + 32,40 + 26,90 = R$ 553,20` no carrinho; `553,20 + 646,80 = R$ 1.200,00` (`46,1%` usado). Metas das 9 categorias: `456 + 240 + 108 + 96 + 60 + 60 + 84 + 72 + 24 = R$ 1.200,00`.

---

#### Tela (b) — Checklist / Modo Mercado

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
*Conferência matemática da tela (b):* `2 × R$ 25,00 = R$ 50,00` (compõe `R$ 186,90` de Mercearia); `2,0 kg × R$ 18,90/kg = R$ 37,80` (compõe `R$ 253,80` de Açougue).

---

#### Tela (c) — Bottom-Sheet de Lançamento Rápido de Preço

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
*Conferência matemática da tela (c):* `2 × R$ 3,40 = R$ 6,80`; `R$ 53,20 + R$ 6,80 = R$ 60,00` (`60,00 / 96,00 = 62,5%`, exibido como `63%`).

---

#### Tela (d) — Raio-X de Gastos por Categoria (Pós-Compra)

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
*Conferência matemática da tela (d):*
- Soma das 9 categorias: `448,10 + 254,90 + 102,40 + 91,80 + 80,20 + 68,50 + 55,10 + 46,90 + 17,90 = R$ 1.165,80`.
- Diferença para o orçamento: `1.200,00 - 1.165,80 = R$ 34,20` de economia.
- Participações no total: `38,4% + 21,9% + 8,8% + 7,9% + 6,9% + 5,9% + 4,7% + 4,0% + 1,5% = 100,0%`.
- Top itens (preços Seção 02): `3,2 kg × R$ 54,00/kg = R$ 172,80`; `4,0 kg × R$ 18,90/kg = R$ 75,60`; `2 un × R$ 25,00 = R$ 50,00`.

---

### 4.6 Microinterações Úteis e Diretrizes de Acessibilidade

#### Microinterações Funcionais (Zero Poluição Visual)
Toda animação existe apenas para responder a uma ação da pessoa e confirmar o que mudou:
1. **Confirmação de item no carrinho:** Ao tocar em `Colocar no carrinho`, o bottom-sheet fecha suavemente (`180ms ease-out`), o valor de `No carrinho` atualiza imediatamente e a barra de orçamento desliza sua largura (`240ms`) até o novo percentual; vibração tátil leve (`navigator.vibrate(12)`, quando suportada no Android).
2. **Formatação centavo-a-centavo no teclado:** Digitar `3`, `4`, `0` exibe `R$ 0,03` -> `R$ 0,34` -> `R$ 3,40` sem exigir digitar vírgula — reduz drasticamente erros de digitação andando com o carrinho.
3. **Desfazer seguro (Undo Toast):** Pular ou remover um item exibe uma faixa limpa acima da barra inferior por **5 segundos** (*"Item removido — Desfazer"*), eliminando o medo de tocar errado.
4. **Respeito a `prefers-reduced-motion`:** Quando ativado no sistema operacional do celular, todas as transições de deslocamento são substituídas por atualização instantânea de opacidade/estado.
5. **Nada de animações de entrada em cascata** ao abrir telas ou trocar abas — no mercado, velocidade percebida vale mais do que efeitos decorativos.

#### Checklist de Acessibilidade, Legibilidade e Copywriting
- **Alvos de toque generosos:** Mínimo absoluto de **48×48px** para todos os botões, checkboxes e chips; **52px** de altura para teclas do teclado numérico e CTAs principais; altura mínima de **56px** por linha de item no checklist.
- **Tipografia amigável à presbiopia:** Base mínima de `16px` (`1rem`) para itens e campos de entrada (evitando também o zoom indesejado do Safari no iOS), piso de `14px` para metadados e opção de **Texto Grande** nas preferências (escala fluida baseada em `rem`, com quebra limpa do nome do produto em até 2 linhas sem esmagar o preço à direita).
- **Navegação assistiva e teclado:** Rótulos claros (`aria-label` nos botões de `+`/`-` e excluir), região `aria-live="polite"` anunciando atualização de saldo e estouro de categoria, e anel de foco visível (`2px solid #0F4C3A`, `outline-offset: 2px`).
- **Linguagem clara e ativa (UX Writing):**
  - Verbos diretos que nomeiam exatamente a ação: `Colar lista`, `Colocar no carrinho`, `Encerrar compra`, `Rebalancear` (nunca *"Enviar"* ou *"Submeter"*).
  - Mesma palavra do botão na confirmação: botão `Encerrar compra` -> confirmação *"Compra encerrada"*.
  - Estados vazios e erros sempre orientam o próximo passo sem culpar o usuário (ex.: se o valor digitado for `R$ 0,00`: *"Informe o preço do produto para somar no carrinho"*).
