# Seção 03 — Arquitetura PWA Offline-First, Modelo de Dados e Parser de Listas

> **Escopo:** Arquitetura técnica completa para um aplicativo de compras de supermercado **100% gratuito no GitHub Pages**, com experiência nativa em **iPhone (iOS Safari)** e **Android (Chrome)**, operação **Offline-First** dentro do mercado, integridade financeira estrita em **centavos inteiros**, compartilhamento sem servidor pago (mãe ↔ filho) e **Parser Inteligente de Listas Coladas** do WhatsApp/Notas.

---

## 1. Stack Tecnológica & Hospedagem 100% Gratuita no GitHub Pages

### 1.1 Stack Recomendada e Justificativa Objetiva

A arquitetura adota o modelo **Static-First PWA + Banco Local (Local-First)**: todo o processamento (cálculos financeiros, motor de orçamento, parser de listas e persistência) acontece no próprio celular, eliminando custos de servidor, banco em nuvem, autenticação obrigatória e latência de rede.

| Camada | Tecnologia Recomendada | Justificativa Técnica e Prática |
| :--- | :--- | :--- |
| **UI & Framework** | **React 19 + TypeScript 5.x (`strict`)** | Ecossistema maduro, excelente performance mobile, tipagem estrita que impede erros silenciosos de cálculo ou categoria. |
| **Build Tool** | **Vite 6** | Empacotamento ultrarrápido, *tree-shaking* agressivo (bundle inicial enxuto para 4G fraco) e suporte direto ao `base` path do GitHub Pages. |
| **Estilização** | **Tailwind CSS v4** | CSS final mínimo, suporte nativo a tokens semânticos (CSS Variables), responsividade *mobile-first* e utilitários para `safe-area` do iOS. |
| **PWA & Offline** | **`vite-plugin-pwa` + Workbox** | Gera automaticamente o `manifest.webmanifest` e o Service Worker com *precache* versionado de todos os assets do app. |
| **Persistência Local** | **IndexedDB via Dexie.js v4** (+ `dexie-react-hooks`) | Diferente do `localStorage` (síncrono, limitado a ~5 MB e sem transações), o IndexedDB suporta centenas de MB, índices compostos, histórico mensal de anos e **transações atômicas ACID**. |
| **Validação de Fronteiras** | **Zod** | Valida em tempo de execução todo dado externo (backup JSON importado, links compartilhados, entradas de formulário e registros deserializados), sem `any` nem casts inseguros. |
| **Compartilhamento sem Backend** | **`lz-string`** | Comprime listas inteiras em strings URL-safe compactas para envio pelo WhatsApp via link do próprio GitHub Pages, com custo zero. |
| **Ícones & Fontes Offline** | **`lucide-react` + `@fontsource/*`** | Ícones leves *tree-shakable* e fontes auto-hospedadas no bundle/precache (garante tipografia premium 100% disponível mesmo em Modo Avião). |
| **Testes & Qualidade** | **Vitest + Testing Library + `fake-indexeddb` + Playwright** | Cobertura completa: unitários do motor financeiro e parser, integração transacional no IndexedDB e testes E2E reais de modo offline e instalação PWA. |

### 1.2 Hospedagem Gratuita no GitHub Pages & Pipeline Automático (GitHub Actions)

O **GitHub Pages** oferece hospedagem estática 100% gratuita para repositórios públicos com **HTTPS automático (TLS)** — requisito obrigatório dos navegadores para registrar Service Workers e habilitar instalação PWA —, limite de até 1 GB por site publicado e 100 GB/mês de transferência (mais do que suficiente para uso familiar e compartilhamento).

#### Cuidados Críticos para PWA no GitHub Pages

1. **Subpath (`base`) no Vite:** projetos publicados em `https://<usuario>.github.io/feira-certa/` não rodam na raiz `/`. Todos os caminhos de assets, ícones e Service Worker devem respeitar `base`:
   ```ts
   // vite.config.ts (trecho essencial)
   import { defineConfig } from 'vite';
   import react from '@vitejs/plugin-react';
   import { VitePWA } from 'vite-plugin-pwa';

   const base = process.env.VITE_BASE_PATH ?? '/feira-certa/';

   export default defineConfig({
     base,
     plugins: [
       react(),
       VitePWA({
         registerType: 'prompt', // Evita reload abrupto no meio do corredor do mercado
         includeAssets: ['icons/apple-touch-icon-180.png', 'icons/favicon.svg'],
         manifest: {
           name: 'Feira Certa — Compras Inteligentes',
           short_name: 'Feira Certa',
           description: 'Lista inteligente, orçamento por foco mensal e controle real de gastos no supermercado.',
           lang: 'pt-BR',
           start_url: base,
           scope: base,
           display: 'standalone',
           orientation: 'portrait',
           background_color: '#F5F7F6',
           theme_color: '#0F4C3A',
           icons: [
             { src: 'icons/pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
             { src: 'icons/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
             { src: 'icons/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
           ]
         },
         workbox: {
           globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
           cleanupOutdatedCaches: true,
           navigateFallback: 'index.html'
         }
       })
     ]
   });
   ```

2. **Roteamento SPA sem Erro 404 (Hash Routing):**
   - No GitHub Pages, recarregar uma URL de `BrowserRouter` como `/feira-certa/sessao/123` retorna **404 Not Found** do servidor estático antes do React carregar.
   - **Decisão Arquitetural:** usar **Hash Routing** (`#/` — ex.: `#/compra`, `#/checklist`, `#/raio-x`, `#/importar?v=1&d=...`).
   - **Por que é superior para este app:**
     1. Zero risco de 404 em atualização de página ou abertura a partir do ícone da tela inicial no iOS/Android.
     2. Links compartilhados com listas comprimidas (`#/importar?v=1&d=<lz-string>`) mantêm o payload no **fragmento de URL (`#`)**, que nunca é enviado a servidores nem registrado em logs HTTP (mais privacidade para a família!).
     3. Como defesa em profundidade, ainda podemos copiar `dist/index.html` para `dist/404.html` no build para capturar acessos acidentais sem `#`.

#### Pipeline de Deploy Automático (`.github/workflows/deploy.yml`)

```yaml
name: CI & Deploy GitHub Pages

on:
  push:
    branches: ['main']
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: 'pages-deploy'
  cancel-in-progress: true

jobs:
  quality-and-build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout do repositório
        uses: actions/checkout@v4

      - name: Configurar Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: '22'
          cache: 'npm'

      - name: Instalar dependências
        run: npm ci

      - name: Checagem estrita de tipos TypeScript
        run: npm run typecheck

      - name: Lint
        run: npm run lint

      - name: Testes unitários e de integração (Financeiro + Parser + DB)
        run: npm test -- --run

      - name: Build de produção PWA
        env:
          VITE_BASE_PATH: /${{ github.event.repository.name }}/
        run: npm run build

      - name: Garantir fallback 404.html e .nojekyll
        run: |
          cp dist/index.html dist/404.html
          touch dist/.nojekyll

      - name: Configurar GitHub Pages
        uses: actions/configure-pages@v5

      - name: Empacotar artefato Pages
        uses: actions/upload-pages-artifact@v3
        with:
          path: './dist'

  deploy:
    needs: quality-and-build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - name: Publicar no GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
```

#### Passo Rápido de Publicação (após o desenvolvimento local)
Como o repositório no GitHub será criado pelo usuário após validarmos o app localmente:
1. Criar o repositório público **`feira-certa`** no GitHub (vazio, sem README inicial).
2. Conectar e enviar o projeto local:
   ```bash
   git init -b main
   git add .
   git commit -m "feat: lancamento v1.0 Feira Certa PWA"
   git remote add origin https://github.com/<usuario>/feira-certa.git
   git push -u origin main
   ```
3. No GitHub, acessar **Settings → Pages → Build and deployment → Source** e selecionar **GitHub Actions**. Em ~1–2 minutos, o app estará publicado com HTTPS em `https://<usuario>.github.io/feira-certa/` pronto para instalar no iPhone e Android.

### 1.3 Estrutura de Pastas Proposta

Separação estrita entre **domínio puro** (regras financeiras, orçamento e parser 100% testáveis sem DOM/browser), **camada de dados** (IndexedDB/Dexie + repositórios) e **interface mobile-first**.

```text
feira-certa/
├── .github/
│   └── workflows/
│       └── deploy.yml                 # CI + Build + Deploy automático no GitHub Pages
├── public/
│   └── icons/
│       ├── apple-touch-icon-180.png   # Ícone iOS (opaco, sem transparência)
│       ├── pwa-192.png                # Ícone padrão Android/PWA
│       ├── pwa-512.png                # Ícone alta resolução
│       ├── pwa-maskable-512.png       # Ícone adaptativo Android (safe zone 80%)
│       └── favicon.svg
├── src/
│   ├── domain/                        # Regras puras (zero dependência de React ou DOM)
│   │   ├── constants/
│   │   │   ├── categories.ts          # 9 CategoryId canônicos + labels/ordem/ícones
│   │   │   └── focusModes.ts          # 6 FocusModeId canônicos + presets em basis points
│   │   ├── finance/
│   │   │   ├── money.ts               # Tipo Centavos, formatação R$ X,XX, parse seguro de string
│   │   │   ├── itemCalculator.ts      # Cálculo unitário, peso (g -> kg) e promoções atacarejo
│   │   │   └── budgetAllocator.ts     # Alocação por foco, piso viável e maior resto (0 erro)
│   │   ├── parser/
│   │   │   ├── listParser.ts          # Orquestrador dos 7 estágios do parser
│   │   │   ├── sanitizer.ts           # Limpeza WhatsApp, emojis, bullets e split seguro
│   │   │   ├── quantityExtractor.ts   # Extração qtd/peso + desambiguação embalagem vs granel
│   │   │   ├── priceExtractor.ts      # Extração de preço em centavos sem float
│   │   │   ├── categoryDictionary.ts  # Dicionário PT-BR das 9 categorias (multi-word first)
│   │   │   └── deduplicator.ts        # Detecção de duplicidades intra-lista e na sessão
│   │   └── schemas/
│   │       ├── entities.schema.ts     # Schemas Zod de todas as entidades
│   │       └── sharePayload.schema.ts # Schema Zod do link LZ-String e backup JSON
│   ├── data/                          # Persistência Local-First (IndexedDB)
│   │   ├── db.ts                      # Instância Dexie, tabelas, índices e migrações
│   │   ├── storagePersistence.ts      # navigator.storage.persist() + monitoramento de cota
│   │   └── repositories/
│   │       ├── sessionRepository.ts   # CRUD transacional de compras e CategoryBudget
│   │       ├── itemRepository.ts      # Operações atômicas + idempotência + PriceHistory
│   │       └── backupRepository.ts    # Export/Import JSON e codec LZ-String para URL
│   ├── features/                      # Telas e fluxos funcionais
│   │   ├── setup/                     # Setup do orçamento + Foco do Mês
│   │   ├── import-list/               # Colar lista + revisão interativa + import via link
│   │   ├── market-mode/               # Checklist + Bottom-Sheet de preço rápido
│   │   ├── analytics/                 # Raio-X de gastos por categoria e rebalanceamento
│   │   └── share/                     # Compartilhar WhatsApp, link compacto e backup
│   ├── shared/
│   │   ├── ui/                        # Design System (botões >= 48px, inputs 16px+, sheets)
│   │   ├── hooks/                     # useWakeLock, useOnlineStatus, useInstallPrompt
│   │   └── pwa/                       # Registro do SW + banner de atualização controlada
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── tests/
│   ├── unit/                          # Vitest: finance/, parser/, shareCodec/
│   ├── integration/                   # Vitest + fake-indexeddb: transações e rollback
│   └── e2e/                           # Playwright: offline, viewport iOS/Android, fluxos
├── index.html                         # Meta tags obrigatórias iOS Safari + Android
├── tsconfig.json                      # strict: true, noUncheckedIndexedAccess, etc.
├── vite.config.ts
└── package.json
```

---

## 2. Compatibilidade Real iPhone (iOS) & Android (PWA Offline-First)

Um dos maiores erros em projetos PWA é testar apenas no Chrome desktop e descobrir tarde demais que o **iPhone (iOS Safari)** tem comportamentos próprios de tela, teclado, instalação e armazenamento. Esta arquitetura trata iOS e Android como cidadãos de primeira classe desde o dia 1.

### 2.1 Requisitos Obrigatórios no `index.html` e CSS para iPhone (iOS) & Android

```html
<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <!-- viewport-fit=cover é obrigatório para o app ocupar a tela inteira no iPhone com Notch/Dynamic Island -->
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />

    <title>Feira Certa</title>

    <!-- Compatibilidade Nativa iOS Safari (Tela de Início) -->
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="Feira Certa" />
    <link rel="apple-touch-icon" sizes="180x180" href="icons/apple-touch-icon-180.png" />

    <!-- Cor da barra de status (iOS 15+ e Android Chrome) — token oficial Seção 01 -->
    <meta name="theme-color" content="#0F4C3A" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#0B3529" media="(prefers-color-scheme: dark)" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

#### Checklist de Detalhes Críticos iOS vs. Android

| Requisito | iPhone (iOS Safari) | Android (Chrome / Edge) | Solução na Arquitetura |
| :--- | :--- | :--- | :--- |
| **Ícone na Tela Inicial** | Exige `apple-touch-icon` 180×180 PNG **opaco** (fundo transparente vira preto!). | Usa `manifest.webmanifest` (`192`, `512` e `maskable` com margem segura de 20%). | Gerar os 4 arquivos PNG dedicados em `public/icons/`. |
| **Notch / Barra Inferior** | Dynamic Island no topo e *Home Indicator* embaixo podem cobrir botões fixos. | Barras de navegação gestuais ou 3 botões. | Aplicar `padding-top: env(safe-area-inset-top)` no header e `padding-bottom: max(12px, env(safe-area-inset-bottom))` na barra inferior fixa (*thumb-zone*). |
| **Prompt de Instalação** | Safari **não** suporta `beforeinstallprompt`. | Suporta `beforeinstallprompt` nativo. | Detectar `isIOS && !isStandalone` e mostrar cartão discreto de 2 passos ("Toque em Compartilhar ↑ → Adicionar à Tela de Início"). No Android, exibir botão "Instalar App". |
| **Zoom Indesejado em Inputs** | Safari dá zoom automático na tela se um `<input>` tiver `font-size < 16px`. | Não força zoom. | Regra global: todo `<input>` e `<textarea>` usa `font-size >= 16px` (`text-base` ou maior — ótimo também para a leitura da mãe!). |
| **Teclado Numérico de Preço** | `type="number"` dificulta vírgula no iOS e aceita caracteres estranhos (`e`, `+`). | `inputmode="decimal"` abre teclado numérico com vírgula. | Usar `<input type="text" inputMode="decimal" />` com máscara monetária controlada em centavos (digitar `340` → `R$ 3,40`, estilo maquininha/app bancário, ou aceitar `3,40` direto!). |
| **Tela Apagando no Mercado** | Suporte à Screen Wake Lock API a partir do iOS 16.4+. | Suporte nativo no Chrome Android. | Botão opcional *"Manter tela acesa"* no Modo Mercado usando `navigator.wakeLock.request('screen')` com *fallback* silencioso se indisponível. |
| **Persistência de Dados (7 dias)** | Safari pode limpar dados de sites **não instalados** após 7 dias sem acesso. PWAs instalados na Tela de Início têm armazenamento isolado muito mais estável. | Armazenamento persistente robusto após `navigator.storage.persist()`. | Solicitar `navigator.storage.persist()` + incentivar instalação na Tela de Início + oferecer backup JSON em 1 toque. |

### 2.2 Estratégia Offline-First (Confiável no Fundo do Supermercado)

Dentro de hipermercados e atacarejos, estruturas metálicas derrubam o sinal 4G/5G com frequência. O app é projetado para operar **100% offline após o primeiro carregamento**:

1. **Precache Total do App Shell (Cache-First):**
   - O Workbox baixa e armazena em cache todos os arquivos `.html`, `.js`, `.css`, `.svg`, `.png` e fontes `.woff2` (`@fontsource`) na primeira visita.
   - Qualquer abertura subsequente — mesmo em **Modo Avião** — carrega instantaneamente do cache local.
2. **Atualização Controlada (`registerType: 'prompt'`):**
   - Nunca forçar `window.location.reload()` automático quando uma nova versão é publicada no GitHub Pages.
   - Em vez disso, exibir um aviso não-intrusivo: *"Nova versão pronta — Atualizar quando terminar"*, garantindo que ninguém perca o foco durante a compra.
3. **Escrita Imediata e Transacional no IndexedDB:**
   - Toda ação (marcar item no carrinho, alterar preço, importar lista, rebalancear categoria) grava imediatamente em transação atômica do Dexie.
   - Se o celular acabar a bateria ou o navegador for fechado no meio do corredor, ao reabrir o app tudo está exatamente no último centavo registrado.
4. **Proteção de Armazenamento Persistente:**
   ```ts
   // src/data/storagePersistence.ts
   export async function ensurePersistentStorage(): Promise<{
     persisted: boolean;
     usageBytes: number;
     quotaBytes: number;
   }> {
     const persisted =
       'storage' in navigator && 'persist' in navigator.storage
         ? await navigator.storage.persist()
         : false;

     const estimate =
       'storage' in navigator && 'estimate' in navigator.storage
         ? await navigator.storage.estimate()
         : { usage: 0, quota: 0 };

     return {
       persisted,
       usageBytes: estimate.usage ?? 0,
       quotaBytes: estimate.quota ?? 0
     };
   }
   ```

```mermaid
flowchart TD
    U["Usuario (iPhone / Android no Mercado)"] --> UI["React 19 App Shell (Precache Workbox)"]
    UI -->|"Leitura reativa (useLiveQuery)"| DB["IndexedDB via Dexie.js (ACID)"]
    UI -->|"Calculos em centavos inteiros"| FIN["Dominio Financeiro & Motor de Foco"]
    UI -->|"Texto colado do WhatsApp"| PAR["Parser Inteligente (7 Estagios)"]
    PAR -->|"Itens estruturados + validados (Zod)"| DB
    FIN -->|"Alocacao exata + totais"| DB
    DB -->|"Exportacao sem servidor"| SH["Compartilhamento: WhatsApp / Link LZ-String / Backup JSON"]
    SW["Service Worker (Cache-First)"] -.->|"Serve offline instantaneo"| UI
    GHP["GitHub Pages (HTTPS Gratuito)"] -.->|"Atualizacao em segundo plano quando online"| SW
```

### 2.3 Compartilhamento & Backup Sem Servidor Pago (Mãe ↔ Filho)

Como o app roda 100% no GitHub Pages (custo zero, sem backend nem banco em nuvem), resolvemos a colaboração entre mãe e filho por **3 canais nativos e complementares**:

#### Canal A — Envio de Lista Pronta via Link Compacto (LZ-String na URL)
Ideal para quando a mãe monta a lista em casa e quer mandar pronta para o celular do filho (ou vice-versa), **sem precisar de login nem servidor**:
1. O app extrai um DTO minimalista e versionado da compra:
   ```json
   {
     "v": 1,
     "t": "Mercado Abril/2026",
     "h": 2,
     "b": 120000,
     "f": "carnes",
     "i": [
       ["Arroz 5kg", "mercearia", "u", 2, null, 2500],
       ["Patinho", "acougue", "w", 1500, null, 5400],
       ["Creme de leite", "laticinios", "u", 4, null, 340]
     ]
   }
   ```
   *(Campos: `h` = `householdSize` (pessoas na casa), `b` = orçamento em centavos, `f` = `focusMode`; tupla compacta `i`: `[nome, categoria, tipo 'u'|'w', qtdOuGramas, embalagem, precoUnitCentavos]` — validado com Zod, incluindo `h` inteiro `>= 1`)*
2. Comprime o JSON com `LZString.compressToEncodedURIComponent(...)`.
   - **Tamanho real:** uma lista de **40 itens** gera ~1,4 KB em JSON → **~550 a 850 caracteres** após compressão, bem abaixo do limite prático de URLs no WhatsApp, iOS Safari e Chrome (2.000+ caracteres).
   - Se a URL ultrapassar **1.800 caracteres** (ex.: lista com 120+ itens), o app automaticamente troca para o **Canal C** (envio de arquivo `.json` pelo menu Compartilhar do WhatsApp).
3. Gera a URL: `https://<usuario>.github.io/feira-certa/#/importar?v=1&d=<payload>` e dispara `navigator.share({ title, text, url })`.
4. Quando o filho toca no link pelo WhatsApp:
   - O app abre direto na tela de prévia, valida 100% do payload com **Zod** e pergunta: **"Criar nova compra"** ou **"Mesclar na compra atual (sem duplicar)"**.

#### Canal B — Resumo & Checklist Formatado no WhatsApp (Web Share API)
- Usa `navigator.share({ title, text })` (com fallback automático para copiar para a área de transferência + link `https://wa.me/?text=...`).
- Dois templates úteis com um toque:
  1. **Lista de Compras** agrupada por categoria (fácil de ler e até de colar de volta no parser!).
  2. **Resumo Pós-Compra ("Onde gastamos mais")**:
     ```text
     🛒 Resumo Feira Certa — Abril/2026 (Foco: Carnes)
     Total gasto: R$ 1.164,80 / R$ 1.200,00 (sobrou R$ 35,20)
     • Açougue & Proteínas: R$ 418,50 (35,9%)
     • Mercearia & Despensa: R$ 241,20 (20,7%)
     • Hortifruti: R$ 154,30 (13,2%)
     ...
     ```

#### Canal C — Backup & Restauração Integral (`.json`)
- Exporta todo o banco local (sessões incluindo `householdSize`, itens, orçamentos e histórico de preços) em um arquivo `feira-certa-backup-2026-04-05.json` com `schemaVersion` e `exportedAt`.
- A importação valida tudo com **Zod** e executa em uma única transação Dexie (com opção de **Mesclar por `idempotencyKey`** ou **Substituir tudo**), protegendo contra perda de celular ou troca de aparelho.

#### Caminho de Evolução Futura (Sync em Tempo Real Opcional)
Caso mãe e filho decidam no futuro fazer compras **simultaneamente em corredores diferentes** com o carrinho sincronizando em tempo real:
- Como a camada `src/data/repositories/` isola a persistência e todas as entidades já nascem com `id` (UUID v7/v4), `updatedAt` (ISO/epoch ms), `deletedAt` (soft-delete) e `idempotencyKey`, será possível acoplar **sem reescrever UI nem domínio**:
  - **Opção 1 (Mais simples):** Supabase Free Tier (Postgres + Realtime + código de família compartilhado).
  - **Opção 2 (Zero servidor central):** Sync Peer-to-Peer efêmero via WebRTC + CRDT (`Yjs`) conectado por QR Code dentro do próprio mercado.

---

## 3. Modelo de Dados (Schema TypeScript Estrito + IndexedDB)

O modelo segue estritamente o **Contrato Compartilhado**, a skill `typescript-quality` (zero `any`, uniões discriminadas, `readonly`, validação Zod) e a skill `financial-integrity` (**todos os valores monetários em inteiros de centavos** e pesos percentuais em **basis points inteiros** `0..10000`, onde `10000 = 100,00%`, eliminando *float* inclusive na matemática de percentuais).

### 3.1 Tipos Base e Contrato Compartilhado

```ts
// src/domain/types.ts

/** Valor monetário SEMPRE armazenado como inteiro seguro em centavos (ex.: R$ 3,40 -> 340). */
export type Centavos = number;

/** Percentual armazenado em basis points inteiros (0 a 10_000, onde 10_000 = 100,00%). */
export type BasisPoints = number;

/** Gramas inteiras (ex.: 1,5 kg -> 1500; 500 g -> 500). */
export type Grams = number;

/** Identificadores canônicos das 9 categorias (Contrato Compartilhado). */
export const CATEGORY_IDS = [
  'acougue',
  'mercearia',
  'hortifruti',
  'laticinios',
  'padaria',
  'bebidas',
  'limpeza',
  'higiene',
  'outros'
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

/** Identificadores canônicos dos 6 modos de foco (Contrato Compartilhado). */
export const FOCUS_MODE_IDS = [
  'equilibrado',
  'carnes',
  'saudavel',
  'despensa',
  'economia',
  'personalizado'
] as const;

export type FocusModeId = (typeof FOCUS_MODE_IDS)[number];

export type SessionStatus = 'planning' | 'shopping' | 'completed' | 'archived';
export type ItemStatus = 'pending' | 'in_cart' | 'skipped';
export type PricingType = 'unit' | 'weight';
```

### 3.2 Entidades do Domínio

```ts
// src/domain/entities.ts
import type {
  BasisPoints,
  CategoryId,
  Centavos,
  FocusModeId,
  Grams,
  ItemStatus,
  SessionStatus
} from './types';

/** Compra do mês (ou ida específica ao mercado). */
export interface ShoppingSession {
  readonly id: string;                        // UUID
  readonly title: string;                     // Ex.: "Compra do Mês — Abril/2026"
  readonly monthKey: string;                  // Formato "YYYY-MM" (ex.: "2026-04")
  readonly status: SessionStatus;
  readonly householdSize: number;             // Inteiro >= 1 (ex.: 1..8+, padrão sugerido 2; parametriza Pisos Viáveis)
  readonly totalBudgetCentavos: Centavos;     // Ex.: 120000 (R$ 1.200,00)
  readonly focusMode: FocusModeId;
  readonly storeName: string | null;          // Opcional: "Atacadão", "Assaí", "Carrefour"
  readonly schemaVersion: number;             // Versão do contrato de dados (ex.: 1)
  readonly createdAt: number;                 // Epoch ms
  readonly updatedAt: number;                 // Epoch ms
  readonly completedAt: number | null;
  readonly deletedAt: number | null;          // Soft-delete para auditoria/desfazer
}

/** Orçamento alocado para cada uma das 9 categorias dentro de uma sessão. */
export interface CategoryBudget {
  readonly id: string;                        // `${sessionId}:${categoryId}`
  readonly sessionId: string;
  readonly categoryId: CategoryId;
  readonly weightBps: BasisPoints;            // Ex.: 2600 (= 26,00%); soma das 9 === 10000
  readonly allocatedCentavos: Centavos;       // Soma das 9 === session.totalBudgetCentavos (exato!)
  readonly rebalancedDeltaCentavos: Centavos; // Ajuste manual/sugerido (+/- centavos)
  readonly isLocked: boolean;                 // Se usuário travou manualmente o valor desta categoria
  readonly updatedAt: number;
}

/** Regra opcional de atacarejo/promoção ("Leve 3 pague 2", atacado por quantidade ou desconto %). */
export type PromoRule =
  | {
      readonly kind: 'buy_x_pay_y';
      readonly buyQty: number;                // Inteiro >= 2 (ex.: 3)
      readonly payQty: number;                // Inteiro >= 1 e < buyQty (ex.: 2)
    }
  | {
      readonly kind: 'wholesale_threshold';
      readonly minQty: number;                // Ex.: a partir de 6 unidades
      readonly wholesaleUnitPriceCentavos: Centavos;
    }
  | {
      readonly kind: 'percent_off';
      readonly discountBps: BasisPoints;      // Ex.: 1500 = 15,00% de desconto (0..10_000)
    };

/** Campos comuns a todos os itens da lista/carrinho. */
interface ShoppingItemBase {
  readonly id: string;                        // UUID
  readonly sessionId: string;
  readonly name: string;                      // Nome limpo exibido (ex.: "Creme de leite")
  readonly normalizedName: string;            // Chave normalizada (ex.: "creme de leite")
  readonly packageLabel: string | null;       // Ex.: "5kg", "200g", "1L" quando embalagem fechada
  readonly categoryId: CategoryId;
  readonly status: ItemStatus;                // 'pending' | 'in_cart' | 'skipped'
  readonly estimatedPriceCentavos: Centavos | null; // Estimativa (histórico ou pré-anotação)
  readonly totalCentavos: Centavos;           // Sempre inteiro >= 0 (0 quando sem preço confirmado)
  readonly promoRule: PromoRule | null;
  readonly isFreebie?: boolean;               // Item brinde/cortesia (permite 0 centavos sem alerta de preço faltante)
  readonly rawInput: string | null;           // Linha original colada (auditoria/rastreabilidade)
  readonly sortOrder: number;
  readonly idempotencyKey: string;            // Evita duplicidade em importação/duplo toque
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly checkedAt: number | null;          // Momento em que entrou no carrinho
  readonly deletedAt: number | null;          // Soft-delete (preserva trilha e permite "Desfazer")
}

/** Item vendido por unidade/embalagem (ex.: 2x creme de leite a R$ 3,40 = 680 centavos). */
export interface UnitShoppingItem extends ShoppingItemBase {
  readonly pricingType: 'unit';
  readonly unitPriceCentavos: Centavos | null; // Preço por unidade; obrigatório (>= 0) se status === 'in_cart'
  readonly quantity: number;                   // Inteiro >= 1
  readonly weightGrams: null;
}

/** Item vendido por peso/balança (ex.: 1,5kg de patinho a R$ 54,00/kg -> Math.round(1500 * 5400 / 1000) = 8100). */
export interface WeightShoppingItem extends ShoppingItemBase {
  readonly pricingType: 'weight';
  readonly unitPriceCentavos: Centavos | null;       // Preço por 1 kg (1000g) em centavos
  readonly scaleLabelTotalCentavos: Centavos | null; // Valor total direto da etiqueta da balança (tem precedência se preenchido)
  readonly quantity: 1;
  readonly weightGrams: Grams;                       // Inteiro > 0 (ex.: 1500 para 1,5 kg)
}

/** União discriminada: torna impossível criar estados inválidos (ex.: item unitário com gramas). */
export type ShoppingItem = UnitShoppingItem | WeightShoppingItem;

/** Histórico de preços pagos para sugerir estimativas e alertar aumentos entre meses. */
export interface PriceHistoryEntry {
  readonly id: string;
  readonly normalizedName: string;            // Ex.: "creme de leite"
  readonly displayName: string;               // Ex.: "Creme de leite"
  readonly packageLabel: string | null;       // Ex.: "200g" ou "5kg"
  readonly categoryId: CategoryId;
  readonly pricingType: 'unit' | 'weight';
  readonly unitPriceCentavos: Centavos;       // Preço unitário ou por kg registrado no carrinho
  readonly storeName: string | null;
  readonly sessionId: string;
  readonly recordedAt: number;
  readonly idempotencyKey: string;            // `${sessionId}:${itemId}:${unitPriceCentavos}`
}

/** Preset de distribuição por Foco do Mês (pesos canônicos definidos na Seção 02). */
export interface FocusPreset {
  readonly id: FocusModeId;
  readonly label: string;                     // Ex.: "Foco em Carnes"
  readonly description: string;
  readonly weightsBps: Readonly<Record<CategoryId, BasisPoints>>; // Soma obrigatória === 10_000
  readonly isCustom: boolean;
  readonly updatedAt: number;
}
```

> **Invariantes Financeiras Garantidas pelo Modelo:**
> 1. **Zero `float` e fronteira Zod rigorosa:** todo campo monetário termina com `Centavos` e é validado na fronteira via `Zod` (`z.number().int().min(0).max(100_000_000)` — rejeitando `NaN`, `Infinity`, decimais e negativos); `householdSize` é validado como inteiro `>= 1` (`z.number().int().min(1).max(20)`) tanto na sessão quanto no payload de compartilhamento/backup.
> 2. **Cálculo determinístico de `totalCentavos`:**
>    - `pricingType === 'unit'` (sem promoção): `unitPriceCentavos * quantity` (ou aplicando `PromoRule`: `buy_x_pay_y`, `wholesale_threshold` ou `percent_off` via `Math.round(subtotal * (10_000 - discountBps) / 10_000)`).
>    - `pricingType === 'weight'`: se `scaleLabelTotalCentavos !== null`, usa diretamente o valor exato da etiqueta da balança; caso contrário, `Math.round((weightGrams * unitPriceCentavos) / 1000)` (operações em inteiros seguros com arredondamento único no final).
>    - Quando `isFreebie === true`, `totalCentavos` é `0` mesmo com `status === 'in_cart'`. Quando `status === 'pending'` e `unitPriceCentavos === null`, `totalCentavos` é `0` (o valor estimado nunca se mistura ao **gasto real no carrinho**; a UI separa claramente *"No carrinho"* vs. *"Estimativa do que falta"*).
> 3. **Fechamento exato do orçamento:** a soma de `allocatedCentavos` das 9 `CategoryBudget` de uma sessão é **sempre igual** a `session.totalBudgetCentavos` (centavo residual distribuído pelo método do maior resto, conforme Seção 02).
> 4. **Matriz canônica de `weightsBps` para o modo `equilibrado` (alinhada à Seção 02, somando exatamente `10_000` = 100,00%):**
>    `{ acougue: 2600, mercearia: 2400, hortifruti: 1200, laticinios: 1000, padaria: 600, bebidas: 500, limpeza: 800, higiene: 600, outros: 300 }` → soma = `10_000` bps exatos *(os demais modos seguem a matriz canônica da Seção 02)*.

### 3.3 Schema do IndexedDB (Dexie.js v4) e Transações Atômicas

```ts
// src/data/db.ts
import Dexie, { type EntityTable } from 'dexie';
import type {
  CategoryBudget,
  FocusPreset,
  PriceHistoryEntry,
  ShoppingItem,
  ShoppingSession
} from '../domain/entities';

export class FeiraCertaDatabase extends Dexie {
  sessions!: EntityTable<ShoppingSession, 'id'>;
  categoryBudgets!: EntityTable<CategoryBudget, 'id'>;
  items!: EntityTable<ShoppingItem, 'id'>;
  priceHistory!: EntityTable<PriceHistoryEntry, 'id'>;
  focusPresets!: EntityTable<FocusPreset, 'id'>;

  constructor() {
    super('feiracerta-db');

    this.version(1).stores({
      // Chave primária seguida dos campos indexados para consultas rápidas offline
      sessions: 'id, monthKey, status, updatedAt, deletedAt',
      categoryBudgets: 'id, sessionId, [sessionId+categoryId]',
      items: 'id, sessionId, [sessionId+status], [sessionId+categoryId], normalizedName, &idempotencyKey, deletedAt',
      priceHistory: 'id, [normalizedName+recordedAt], categoryId, sessionId, &idempotencyKey',
      focusPresets: 'id, isCustom'
    });
  }
}

export const db = new FeiraCertaDatabase();
```

#### Garantias Transacionais e de Idempotência

- **Índice único `&idempotencyKey`** em `items` e `priceHistory`: impede que um duplo toque no celular, reenvio de formulário ou reimportação da mesma lista crie itens duplicados.
- **Transação Atômica ACID (`db.transaction('rw', ...)`):**
  - Ao **criar uma sessão**, o registro em `sessions` e os 9 registros em `categoryBudgets` são gravados na mesma transação; se qualquer validação falhar, ocorre *rollback* total.
  - Ao **confirmar um item no carrinho com preço**, a atualização em `items`, o timestamp em `sessions` e o registro em `priceHistory` ocorrem atomicamente.
  - Ao **rebalancear categorias**, o débito da categoria de origem (`-delta`) e o crédito na categoria de destino (`+delta`) acontecem juntos na mesma transação, garantindo soma algébrica de rebalanceamento igual a `0` e soma final das 9 categorias sempre igual a `totalBudgetCentavos`.

---

## 4. Especificação do Parser Inteligente de Listas Coladas

No uso real, as pessoas mandam listas despadronizadas pelo WhatsApp ou escrevem rápido no bloco de notas. O parser roda **100% local e offline em < 10 ms** (sem depender de API externa ou IA paga) por meio de um pipeline determinístico de **7 estágios**.

### 4.1 Pipeline de 7 Estágios

```text
Texto bruto colado
  │
  ├─► [1] Pré-processamento & Segmentação Segura
  │       • Normalização Unicode (NFC) e remoção de caracteres invisíveis do WhatsApp (\u200B, \u200E, \uFEFF)
  │       • Remoção de cabeçalhos de encaminhamento ("[09:15, 04/04/2026] Mãe:")
  │       • Detecção de cabeçalhos de seção ("AÇOUGUE:", "Limpeza:") -> define categoryHint temporário
  │       • Split por quebra de linha (\r?\n), ponto-e-vírgula (;) e vírgula NÃO-decimal
  │         (protege decimais PT-BR como "3,40" e "1,5kg" via regex /(?<!\d),(?!\d)/)
  │
  ├─► [2] Limpeza de Ruído & Extração de Dicas
  │       • Extrai dica opcional de emojis (🥩 -> acougue, 🍅 -> hortifruti, 🧼 -> limpeza) antes de removê-los
  │       • Remove marcadores de lista (-, *, •, ▪, ✓, ☑, [ ], [x], "1.", "2)")
  │       • Ignora linhas vazias, saudações ("bom dia", "lista do mercado:") e divisores ("---")
  │
  ├─► [3] Extração de Preço Pré-Anotado (Zero Float!)
  │       • Reconhece padrões: "R$ 3,40", "r$12", "R$ 79,90/kg", "a 3,40", "@ 4,50", ou valor monetário no fim da linha ("creme de leite 3,40")
  │       • Conversão direta por string: "3,40" -> inteiro(3) * 100 + inteiro(40) = 340 centavos
  │       • Se houver "/kg" explícito -> sinaliza preço por kg; se houver peso + preço sem "/kg", marca flag para conferência na prévia
  │
  ├─► [4] Extração de Quantidade / Peso & Desambiguação (Embalagem vs. Granel)
  │       • Prefixos: "2x ", "2 x ", "x2 ", "3 ", "2 pacotes de ", "1 dúzia de "
  │       • Sufixos: "(2)", "(2 un)", "x2", "2 un", "2 pct"
  │       • Medidas de massa/volume: "1,5kg", "1.5 kg", "500g", "5kg", "1L", "900ml"
  │       • Aplica regra de desambiguação (detalhada em 4.2) para decidir:
  │           - pricingType = 'unit' + packageLabel (ex.: "arroz 5kg (2)" -> unit, qty=2, pkg="5kg")
  │           - pricingType = 'weight' + weightGrams (ex.: "1,5kg patinho" -> weight, weightGrams=1500)
  │
  ├─► [5] Normalização de Nome & Correção de Typos Comuns
  │       • Remove preposições soltas nas bordas ("de ", "do ", "da ") após extrair qtd/unidade
  │       • Aplica dicionário enxuto de correções PT-BR ("detegente" -> "Detergente", "musarela" -> "Mussarela", "acucar" -> "Açúcar", "feijao" -> "Feijão", "brocolis" -> "Brócolis")
  │       • Gera displayName (capitalização limpa) e normalizedName (minúsculas, sem acentos NFD)
  │
  ├─► [6] Auto-Categorização Local (9 Categorias Canônicas)
  │       • Ordem de precedência:
  │           1. Expressões compostas (longest-match: "creme de leite", "leite de coco", "pão de queijo", "peito de peru", "água sanitária")
  │           2. Palavras-chave simples / radicais PT-BR nas 9 categorias
  │           3. Histórico de preços local do próprio usuário (aprende onde o usuário categorizou antes!)
  │           4. Hint de cabeçalho de seção ou emoji extraído nos estágios 1–2
  │           5. Fallback seguro: 'outros' com confidence: 'low' (destacado na revisão)
  │
  └─► [7] Detecção de Duplicidades & Preview Interativo
          • Chave de comparação: `${normalizedName}::${packageLabel ?? ''}`
          • Detecta duplicatas dentro do texto colado (ex.: "leite" na linha 2 e "2x leite" na linha 14)
          • Detecta duplicatas contra itens já existentes na sessão atual no IndexedDB
          • Retorna ParseResult estruturado para revisão de 1 toque antes de gravar no banco
```

### 4.2 Regra Crítica de Desambiguação: Embalagem Fechada vs. Produto a Granel

Um erro clássico de parsers ingênuos é transformar `"arroz 5kg"` em 5 kg a granel (balança) ou transformar `"500g queijo mussarela"` em 1 unidade sem peso. A regra abaixo resolve essa ambiguidade com alta precisão:

1. **Lista de Itens de Embalagem Padrão (`PACKAGED_PRODUCT_KEYWORDS`):**
   - `arroz`, `feijao`, `acucar`, `farinha`, `sal`, `cafe`, `macarrao`, `aveia`, `fuba`, `tapioca`, `oleo`, `azeite`, `vinagre`, `leite`, `creme de leite`, `leite condensado`, `molho de tomate`, `extrato de tomate`, `achocolatado`, `biscoito`, `bolacha`, `sabao em po`, `amaciante`, `detergente`, `desinfetante`, `agua sanitaria`, `shampoo`, `condicionador`, `racao`, `manteiga`, `margarina`, `requeijao`, `iogurte`.
   - **Regra:** se o produto casa com embalagem padrão (ou a unidade for líquida `ml`/`l` ou pacote fechado padrão como `5kg` de arroz), a medida extraída vai para **`packageLabel`** (ex.: `"5kg"`, `"500g"`, `"900ml"`) e o item é classificado como **`pricingType: 'unit'`** com `quantity` vindo de outro multiplicador (`2x`, `(2)`) ou padrão `1`.
2. **Lista de Itens Pesáveis/Balança (`WEIGHABLE_PRODUCT_KEYWORDS`):**
   - Cortes de `acougue` (`patinho`, `acem`, `alcatra`, `picanha`, `contrafile`, `coxao mole`, `coxao duro`, `musculo`, `carne moida`, `peito de frango`, `coxa`, `sobrecoxa`, `file de frango`, `bisteca`, `lombo`, `linguica`, `costela`, `peixe`, `tilapia`, `salmao`).
   - Itens de `hortifruti` (`tomate`, `batata`, `cebola`, `cenoura`, `banana`, `maca`, `laranja`, `mamao`, `uva`, `abobora`, `mandioca`, `chuchu`, `beterraba`, `pimentao`, `alho`).
   - Frios fatiados de `laticinios` (`mussarela`, `queijo mussarela`, `queijo prato`, `presunto`, `peito de peru`, `mortadela`, `salame`).
   - **Regra:** se houver medida em `kg` ou `g` associada a um item pesável — especialmente quando a medida precede o nome (`"1,5kg patinho"`, `"500g queijo mussarela"`) —, o item é classificado como **`pricingType: 'weight'`** com `weightGrams` convertido em inteiro (`kg * 1000` ou `g`).
3. **Caso Limite (ex.: `"500g café"` vs. `"500g queijo"` vs. `"2 pacotes de carne moída 500g"`):**
   - Se houver substantivo de embalagem explícito (`pacote`, `pct`, `caixa`, `cx`, `bandeja`, `bdj`, `pote`, `lata`, `garrafa`, `fardo`), prevalece `pricingType: 'unit'` + `packageLabel`.
   - Em qualquer caso, a tela de revisão de importação exibe um *chip* tocável `Unidade` / `Peso (g/kg)` para ajuste em 1 segundo.

### 4.3 Exemplos Reais: Entrada Colada → Saída Estruturada

| # | Entrada Bruta Colada | `name` | `packageLabel` | `categoryId` | `pricingType` | `quantity` / `weightGrams` | `unitPriceCentavos` | `totalCentavos` (se confirmado) |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- | :-: | :-: |
| 1 | `"2x creme de leite"` | `Creme de leite` | `null` | `laticinios` | `unit` | `qty: 2` | `null` | `0` *(pendente)* |
| 2 | `"creme de leite 3,40"` | `Creme de leite` | `null` | `laticinios` | `unit` | `qty: 1` | `340` | `340` (`R$ 3,40`) |
| 3 | `"1,5kg patinho"` | `Patinho` | `null` | `acougue` | `weight` | `1500 g` | `null` | `0` *(pendente)* |
| 4 | `"500g queijo mussarela"` | `Queijo mussarela` | `null` | `laticinios` | `weight` | `500 g` | `null` | `0` *(pendente)* |
| 5 | `"- arroz 5kg (2)"` | `Arroz` | `"5kg"` | `mercearia` | `unit` | `qty: 2` | `null` | `0` *(pendente)* |
| 6 | `"• 3 detegente"` | `Detergente` | `null` | `limpeza` | `unit` | `qty: 3` | `null` | `0` *(pendente)* |
| 7 | `"🥩 picanha 1,2kg R$ 79,90/kg"` | `Picanha` | `null` | `acougue` | `weight` | `1200 g` | `7990` | `9588` (`R$ 95,88`) |
| 8 | `"leite integral 4,89, 2x café 500g"` | *(2 itens separados!)*<br>1. `Leite integral`<br>2. `Café` | 1. `null`<br>2. `"500g"` | 1. `laticinios`<br>2. `mercearia` | 1. `unit`<br>2. `unit` | 1. `qty: 1`<br>2. `qty: 2` | 1. `489`<br>2. `null` | 1. `489` (`R$ 4,89`)<br>2. `0` *(pendente)* |
| 9 | `"[09:15, 04/04/2026] Mãe: 2 pacotes de feijão 1kg"` | `Feijão` | `"1kg"` | `mercearia` | `unit` | `qty: 2` | `null` | `0` *(pendente)* |
| 10 | `"banana, tomate, alface, cebola"` | *(4 itens separados)* | `null` | `hortifruti` | `unit` / `weight`* | padrão `1` | `null` | `0` *(pendente)* |

*\*Itens de hortifruti colados sem peso especificado entram como `pending` com tipo sugerido (`weight` para banana/tomate/cebola, `unit` para alface) e peso preenchido no momento da balança/caixa.*

### 4.4 Dicionário Local de Auto-Categorização (9 Categorias Canônicas PT-BR)

Regra de ouro: **termos compostos são avaliados antes de palavras simples** para evitar falsos positivos (ex.: `"leite de coco"` → `mercearia`, não `laticinios`; `"peito de peru"` → `laticinios`, não `acougue`; `"água sanitária"` → `limpeza`, não `bebidas`; `"pão de queijo"` → `padaria`, não `laticinios`).

| `CategoryId` | Exemplos de Palavras-Chave & Expressões Compostas (PT-BR) |
| :--- | :--- |
| `acougue` | `patinho`, `acem`, `alcatra`, `picanha`, `contrafile`, `coxao mole`, `coxao duro`, `carne moida`, `musculo`, `costela`, `peito de frango`, `file de frango`, `coxa`, `sobrecoxa`, `frango`, `linguica`, `bisteca`, `lombo`, `pernil`, `bacon`, `salsicha`, `peixe`, `tilapia`, `salmao`, `sardinha`, `ovo`, `ovos` |
| `mercearia` | `arroz`, `feijao`, `macarrao`, `espaguete`, `acucar`, `sal`, `oleo`, `azeite`, `vinagre`, `cafe`, `farinha`, `fuba`, `tapioca`, `molho de tomate`, `extrato de tomate`, `milho verde`, `ervilha`, `atum`, `leite condensado`, `leite de coco`, `maionese`, `ketchup`, `mostarda`, `tempero`, `caldo`, `fermento`, `gelatina`, `pipoca` |
| `hortifruti` | `banana`, `maca`, `laranja`, `limao`, `mamao`, `melancia`, `uva`, `abacaxi`, `manga`, `morango`, `pera`, `abacate`, `tomate`, `cebola`, `alho`, `batata`, `batata doce`, `cenoura`, `alface`, `rucula`, `couve`, `brocolis`, `pepino`, `pimentao`, `abobrinha`, `chuchu`, `beterraba`, `mandioca`, `cheiro verde`, `coentro`, `salsinha`, `cebolinha` |
| `laticinios` | `creme de leite`, `leite`, `leite integral`, `leite desnatado`, `leite sem lactose`, `manteiga`, `margarina`, `queijo`, `mussarela`, `queijo prato`, `parmesao`, `requeijao`, `iogurte`, `danone`, `yakult`, `presunto`, `peito de peru`, `mortadela`, `salame`, `nata`, `ricota`, `cottage` |
| `padaria` | `pao`, `pao frances`, `pao de forma`, `pao integral`, `pao de queijo`, `bisnaguinha`, `torrada`, `bolo`, `bolacha`, `biscoito`, `cream cracker`, `wafer`, `rosca`, `croissant`, `cereal`, `granola`, `aveia`, `achocolatado`, `toddy`, `nescau`, `geleia`, `mel`, `recheado` |
| `bebidas` | `agua mineral`, `agua com gas`, `agua de coco`, `refrigerante`, `coca`, `guarana`, `fanta`, `sprite`, `suco`, `cha`, `cha mate`, `cerveja`, `vinho`, `energetico`, `isotonico`, `polpa` |
| `limpeza` | `detergente`, `sabao em po`, `sabao liquido`, `sabao em barra`, `amaciante`, `agua sanitaria`, `candida`, `qboa`, `desinfetante`, `multiuso`, `veja`, `limpa vidro`, `alcool`, `esponja`, `bombril`, `palha de aco`, `saco de lixo`, `papel toalha`, `guardanapo`, `papel aluminio`, `filme pvc`, `inseticida`, `lustra moveis`, `cloro` |
| `higiene` | `papel higienico`, `sabonete`, `shampoo`, `xampu`, `condicionador`, `creme dental`, `pasta de dente`, `escova de dente`, `fio dental`, `enxaguante bucal`, `desodorante`, `absorvente`, `fralda`, `lenco umedecido`, `algodao`, `cotonete`, `aparelho de barbear`, `gilete`, `hidratante`, `protetor solar`, `creme de pentear` |
| `outros` | `pilha`, `lampada`, `fosforo`, `isqueiro`, `vela`, `racao`, `areia de gato`, `carvao`, `gelo`, `pano de prato` + *fallback* para itens não reconhecidos |

### 4.5 Especificação / Pseudocódigo do Núcleo do Parser

```ts
// src/domain/parser/listParser.ts (especificação de referência)
export interface ParsedDraftItem {
  readonly rawInput: string;
  readonly name: string;
  readonly normalizedName: string;
  readonly packageLabel: string | null;
  readonly categoryId: CategoryId;
  readonly categoryConfidence: 'high' | 'medium' | 'low';
  readonly pricingType: 'unit' | 'weight';
  readonly quantity: number;
  readonly weightGrams: Grams | null;
  readonly unitPriceCentavos: Centavos | null;
  readonly priceNeedsConfirmation: boolean; // Ex.: peso + preço sem "/kg"
  readonly duplicateOf: 'in_batch' | 'in_session' | null;
}

/** Converte "3,40" ou "1.250,90" para centavos inteiros SEM usar parseFloat. */
export function parsePtBrMoneyToCentavos(raw: string): Centavos | null {
  const cleaned = raw.trim().replace(/^r\$\s*/i, '').replace(/\./g, '');
  const match = /^(\d+)(?:,(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;

  const reais = Number.parseInt(match[1]!, 10);
  const centavosPart = (match[2] ?? '00').padEnd(2, '0');
  const centavos = Number.parseInt(centavosPart, 10);
  const total = reais * 100 + centavos;

  return Number.isSafeInteger(total) && total >= 0 ? total : null;
}

/** Divide texto bruto em linhas/itens preservando vírgulas decimais brasileiras (ex.: 3,40 / 1,5kg). */
export function segmentRawList(rawText: string): readonly string[] {
  const withoutInvisible = rawText.normalize('NFC').replace(/[\u200B-\u200F\uFEFF]/g, '');
  const lines = withoutInvisible.split(/\r?\n/);
  const tokens: string[] = [];

  for (const rawLine of lines) {
    // Remove prefixo de mensagem encaminhada do WhatsApp: "[09:15, 04/04/2026] Mãe: "
    const line = rawLine.replace(/^\[?\d{1,2}:\d{2}(?:,\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)?\]?\s*[^:]{1,40}:\s*/u, '').trim();
    if (!line) continue;

    // Divide por ';' ou por ',' que NÃO esteja entre dígitos decimais (protege "3,40" e "1,5kg")
    // Nota: lookbehind suportado nativamente em iOS Safari 16.4+ e Chrome/Android modernos
    const parts = line.split(/\s*;\s*|(?<!\d),\s*|\s*,(?!\d)|(?<=\d,\d{2}),/);
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed.length > 0) tokens.push(trimmed);
    }
  }
  return tokens;
}
```

### 4.6 Matriz de Casos Extremos Cobertos

| Caso Extremo | Exemplo | Comportamento Esperado |
| :--- | :--- | :--- |
| **Vírgula decimal + vírgula separadora na mesma linha** | `"leite 4,89, creme de leite 3,40"` | Gera 2 itens: `Leite` (`489` centavos) e `Creme de leite` (`340` centavos). |
| **Embalagem + quantidade explícita** | `"- arroz 5kg (2)"` ou `"2x arroz 5kg"` | `pricingType: 'unit'`, `quantity: 2`, `packageLabel: '5kg'`, `name: 'Arroz'`. |
| **Peso decimal com vírgula ou ponto** | `"1,5kg patinho"` ou `"1.5 kg patinho"` | `pricingType: 'weight'`, `weightGrams: 1500`, `name: 'Patinho'`. |
| **Gramas com espaço ou abreviação** | `"500 gr mussarela"`, `"300g presunto"` | `pricingType: 'weight'`, `weightGrams: 500` / `300`. |
| **Preço em item pesável sem `/kg`** | `"picanha 1,2kg R$ 79,90"` | Extrai `7990` e seta `priceNeedsConfirmation: true` (na revisão, o usuário escolhe se `R$ 79,90` é preço/kg ou total do pacote). |
| **Typo comum + bullet Unicode** | `"• 3 detegente"`, `"* 2 musarela 500g"` | Corrige para `Detergente` (`limpeza`, `qty: 3`) e `Mussarela` (`laticinios`, `weightGrams` ou `2x 500g` com alerta de revisão). |
| **Cabeçalho de seção do WhatsApp** | `"AÇOUGUE:\npatinho 1kg\nfrango 2kg"` | Não cria item `"AÇOUGUE"`; usa `acougue` como dica para os itens seguintes. |
| **Item repetido na mesma colagem** | `"2 leite\npão\nleite"` | Detecta duplicata de `"leite"`, destaca na revisão e oferece botão *"Somar quantidades (3)"*. |
| **Reimportação acidental (duplo clique)** | Usuário toca 2× em "Importar" | Chave `idempotencyKey` impede duplicação no IndexedDB. |

---

## 5. Roadmap de Lançamento (v1.0 Completa + v1.1) & Plano de Testes

### 5.1 Escopo de Lançamento Aprovado

#### v1.0 — MVP Funcional Completo (1º Lançamento no Ar)
Unifica a operação de corredor, o Motor de Foco Mensal e o compartilhamento mãe ↔ filho já no primeiro lançamento, entregando valor completo na primeira ida ao mercado:
- **Setup da Compra Mensal:** seleção de nº de pessoas na casa (`householdSize`, padrão sugerido `2`), orçamento total em reais/centavos e escolha entre os **6 Modos de Foco** (`equilibrado`, `carnes`, `saudavel`, `despensa`, `economia`, `personalizado`) com **Pisos Viáveis dinâmicos por `householdSize`**, tradução física da cesta e fechamento exato pelo Método do Maior Resto (0 centavos de erro).
- **Parser Inteligente de Listas Coladas (7 estágios offline):** colagem direta do WhatsApp/Notas com desambiguação embalagem vs. granel, auto-categorização PT-BR nas 9 categorias, deduplicação e tela de revisão em 1 toque.
- **Modo Mercado (Checklist & Entrada Ultrarrápida):** status `pending | in_cart | skipped`, teclado numérico em centavos (`inputMode="decimal"`), suporte a item unitário, peso (g/kg) e valor direto da etiqueta da balança (`scaleLabelTotalCentavos`).
- **Guardrails, Rebalanceamento & Raio-X de Gastos:** barras semânticas por categoria (`<75%`, `75–94,99%`, `95–100%`, `>100%`), previsão de caixa (no carrinho vs. estimativa dos pendentes), rebalanceamento atômico *zero-sum* entre categorias e tela **Raio-X Pós-Compra** ("Onde gastei mais").
- **Compartilhamento & Backup Sem Servidor:** envio de lista pronta por link compacto (`lz-string` em `#/importar`), resumo formatado para WhatsApp via Web Share API e exportar/importar backup `.json` validado com Zod.
- **PWA Offline-First & Publicação Gratuita:** instalável em iPhone (Safari + `safe-area` + guia visual) e Android (Chrome), 100% funcional em Modo Avião, com pipeline GitHub Actions pronto para publicar no GitHub Pages assim que o usuário criar o repositório `feira-certa`.
- **Critério de Aceite da v1.0:**
  - Instalar o **Feira Certa** no iPhone e Android, ativar Modo Avião, configurar uma compra (ex.: 2 pessoas, R$ 1.200,00 em `carnes` — e validar também 4 pessoas), colar lista de 25 itens do WhatsApp, lançar preços unitários e de balança, testar um rebalanceamento entre categorias, conferir o Raio-X fechando no centavo exato, fechar/reabrir o app sem perda de dados e compartilhar a lista via link/WhatsApp entre dois celulares sem duplicar itens.

#### v1.1 — Polimento & Evolução Pós-Uso Real
Focada em inteligência acumulada mês a mês e refinamentos colhidos após as primeiras compras reais no mercado:
- **Histórico de Preços Multi-Mês (`PriceHistoryEntry`):** comparativo de inflação pessoal por produto ("+8% vs. mês passado"), evolução por supermercado (`storeName`) e pré-preenchimento automático de estimativas baseado nas compras anteriores.
- **Regras Avançadas de Atacarejo/Promoção:** interface dedicada para `buy_x_pay_y` ("Leve 3 pague 2"), `wholesale_threshold` (preço atacado a partir de N unidades) e `percent_off` (`discountBps`).
- **Polimento de Campo:** *Screen Wake Lock* ("Manter tela acesa"), desfazer exclusão via soft-delete com *toast*, auditoria Lighthouse PWA/Acessibilidade e ajustes ergonômicos baseados no feedback real da mãe e do filho.
- **Critério de Aceite da v1.1:**
  - Registrar 2 compras em meses distintos, validar cálculo automático de variação percentual por item, aplicar promoções de atacarejo com precisão exata em centavos e atingir pontuação >= 95 em PWA e Acessibilidade no Lighthouse.

### 5.2 Plano de Testes Automatizados e Garantia de Qualidade

Todas as suítes abaixo rodam automaticamente no **GitHub Actions** antes de cada deploy no GitHub Pages (o deploy é bloqueado se qualquer teste ou checagem estrita de tipos falhar).

| Camada de Teste | Ferramenta | O que Valida (Cenários Obrigatórios) |
| :--- | :--- | :--- |
| **1. Checagem Estática** | `tsc --noEmit` + ESLint | `strict: true`, `noUncheckedIndexedAccess`, zero `any`, conformidade total com os 9 `CategoryId`, 6 `FocusModeId` e `householdSize`. |
| **2. Unitários — Motor Financeiro** | **Vitest** | • Zero float: `parsePtBrMoneyToCentavos("19,99") === 1999` (nunca `1998.9999999999998`).<br>• Peso e balança: `1500 g × 5400 centavos/kg = 8100`; `333 g × 2999 = 999`; precedência de `scaleLabelTotalCentavos`.<br>• Promoções: `buy_x_pay_y`, `wholesale_threshold` e `percent_off` (`discountBps`).<br>• Alocação & `householdSize`: propriedade `sum(allocatedCentavos) === totalBudgetCentavos` testada para 100 valores variados (incluindo ímpares como `R$ 500,01` e `R$ 833,33`) e múltiplos `householdSize` (`1`, `2`, `3`, `4`, `6`).<br>• Entradas inválidas: rejeita `NaN`, `Infinity`, negativos, `householdSize < 1` e valores acima do teto seguro. |
| **3. Unitários — Parser de Listas** | **Vitest** | • Corpus de **40+ exemplos reais brasileiros** (todos os 10 casos da tabela 4.3 + variações de WhatsApp, emojis, typos, vírgulas mistas, cabeçalhos de seção).<br>• Desambiguação embalagem vs. granel (`arroz 5kg` = `unit`, `1,5kg patinho` = `weight`, `500g queijo mussarela` = `weight`, `café 500g` = `unit`).<br>• Precedência de expressões compostas (`creme de leite`, `leite de coco`, `peito de peru`, `água sanitária`, `pão de queijo`).<br>• Deduplicação intra-lista e geração determinística de `idempotencyKey`. |
| **4. Unitários — Codec de Compartilhamento** | **Vitest** | • *Round-trip* completo `encode -> lz-string -> decode -> Zod` preservando `householdSize`, centavos exatos e caracteres acentuados.<br>• Rejeição segura de URLs corrompidas, truncadas ou com schema malicioso (`householdSize: 0`, centavos negativos/float). |
| **5. Integração — Persistência ACID** | **Vitest + `fake-indexeddb`** | • Criação atômica de sessão + 9 `CategoryBudget`.<br>• Simulação de erro no meio da transação de rebalanceamento comprovando **rollback total**.<br>• Bloqueio de duplicidade por `idempotencyKey` em chamadas concorrentes.<br>• Restauração de backup JSON mantendo integridade de totais e histórico de preços. |
| **6. E2E — PWA, Offline & Mobile** | **Playwright** | • Registro bem-sucedido do Service Worker e carregamento completo com `context.setOffline(true)` após reload.<br>• Fluxo completo em viewports móveis (**iPhone SE 375×667**, **iPhone 15 390×844** e **Android Pixel 412×915**): setup → colar lista → marcar itens com preço → conferir Raio-X.<br>• Validação automática de acessibilidade básica: inputs com `font-size >= 16px` (anti-zoom iOS) e botões interativos com área de toque `>= 48×48px`. |

> **Observação de Privacidade em Testes:** todos os cenários de teste utilizam exclusivamente dados sintéticos (listas fictícias e valores simulados), nunca dados bancários ou pessoais reais.
