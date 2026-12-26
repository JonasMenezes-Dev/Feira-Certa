<div align="center">
  <img src="public/logo.png" alt="Feira Certa" width="96" />

  <h1>Feira Certa</h1>

  <p>
    <strong>Seu assistente de feira offline-first para fazer compras com calma, clareza e sem susto no caixa.</strong>
  </p>

  <p>
    <a href="https://jonasmenezes-dev.github.io/Feira-Certa/">
      <strong>Acessar o App no Ar &rarr;</strong>
    </a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/PWA-Offline--First-7C4D2B?style=flat-square&logo=pwa&logoColor=white" alt="PWA Offline-First" />
    <img src="https://img.shields.io/badge/Deploy-GitHub_Pages-181717?style=flat-square&logo=github&logoColor=white" alt="GitHub Pages" />
  </p>
</div>

---

## Sobre o Projeto

Fazer compras no supermercado com a calculadora do celular aberta raramente termina bem: você perde a conta no meio do corredor, não sabe em qual categoria o dinheiro está indo embora e só descobre que estourou o orçamento na hora de passar o cartão.

O **Feira Certa** nasceu para resolver essa dor real do dia a dia das famílias brasileiras. Ele transforma o planejamento da feira e o momento no corredor em uma experiência leve, acolhedora e objetiva — ajudando você a manter o foco do mês sem estourar o orçamento, **funcionando 100% offline no iPhone e no Android, sem cadastro, sem servidor pago e com custo zero**.

---

## Principais Funcionalidades

- **Planejamento Mensal Realista:** configure o orçamento total, o **número de pessoas na casa** e escolha entre **6 modos de Foco do Mês**, com pisos viáveis calibrados para a realidade de preços no Brasil (2025/2026).
- **Modo Mercado:** interface pensada para usar com uma mão só no corredor, com **Barra de Orçamento Viva**, checklist na paleta Empório (marrom & dourado), **teclado numérico próprio** (preço unitário, peso/kg, etiqueta de balança e promoções de atacarejo), alertas semânticos e **rebalanceamento soma-zero** entre categorias.
- **Lista do WhatsApp &rarr; Checklist:** cole a lista enviada no WhatsApp e transforme tudo em checklist em segundos, com **auto-categorização 100% offline** em 9 categorias e memória local de aprendizado conforme você ajusta seus produtos.
- **Raio-X de Gastos:** visualize de forma clara a média por produto, o custo por pessoa, o peso do foco escolhido, a previsão no caixa, o ranking das categorias e o Top 5 itens mais caros da compra.
- **Histórico Multi-Mês & Inflação Pessoal:** acompanhe suas compras anteriores e compare a variação real de preço produto a produto ao longo dos meses.
- **Compartilhamento Mãe&harr;Filho sem Servidor:** envie o resumo formatado direto no WhatsApp, compartilhe uma compra inteira via **link compacto LZ-String (`#/importar`)** ou salve/restaure um backup em `.json`.
- **Superpoderes IA (100% opcional):** integração direta com o **Gemini 2.5 Flash** gratuito para ler foto da lista ou etiqueta de gôndola, interpretar pedidos soltos e gerar insights no Raio-X — com sua chave de API salva exclusivamente no seu aparelho.

---

## Como Usar no Dia a Dia

1. **Planejar:** informe o valor disponível para a feira, quantas pessoas moram na casa e o foco do mês.
2. **Colar ou Montar a Lista:** cole uma lista do WhatsApp ou adicione os itens manualmente; o app já organiza tudo nas categorias certas.
3. **Usar no Corredor:** marque os itens no carrinho, digite o preço no teclado próprio e acompanhe a Barra de Orçamento Viva em tempo real.
4. **Conferir Raio-X & Histórico:** ao finalizar, veja para onde foi o dinheiro, compartilhe com a família e acompanhe sua inflação pessoal nos próximos meses.

### Como Instalar no Celular (PWA)

O Feira Certa funciona como um aplicativo nativo direto do navegador e continua operando mesmo sem sinal de internet no mercado:

- **iPhone (Safari):** abra [jonasmenezes-dev.github.io/Feira-Certa](https://jonasmenezes-dev.github.io/Feira-Certa/) no Safari &rarr; toque em **Compartilhar** (ícone com seta para cima) &rarr; **Adicionar à Tela de Início**.
- **Android (Chrome):** abra o link no Chrome &rarr; toque no banner **Instalar app** (ou no menu `⋮` &rarr; **Adicionar à tela inicial**).

---

## Como Funciona por Baixo dos Panos

| Camada | Tecnologia |
| :--- | :--- |
| **Interface & Estado** | React 19 + TypeScript (`strict`) + Tailwind CSS v4 + Framer Motion + Lucide Icons |
| **Persistência Local** | Dexie.js sobre IndexedDB (armazenamento 100% offline-first no dispositivo) |
| **Validação & Compartilhamento** | Zod + LZ-String (links compactos sem backend) |
| **Build, PWA & Deploy** | Vite 6 + `vite-plugin-pwa` (Workbox) + GitHub Actions &rarr; GitHub Pages |
| **Testes** | Vitest + `fake-indexeddb` |

### Integridade Financeira

Todo cálculo monetário e percentual do Feira Certa é executado **100% em inteiros** — **centavos** para valores financeiros e **pontos-base (bps)** para percentuais — eliminando qualquer erro de ponto flutuante (`float`) em somas, divisões por pessoa, regras de atacarejo e rebalanceamentos soma-zero.

Para detalhes completos de arquitetura, regras de negócio e decisões técnicas, consulte o [Documento de Apoio](docs/DOCUMENTO_DE_APOIO.md).

---

## Rodando Localmente & Testes

Pré-requisitos: **Node.js 20+** e **npm**.

```bash
# 1. Instalar dependências
npm install

# 2. Subir o servidor de desenvolvimento
npm run dev

# 3. Verificar tipagem TypeScript
npm run typecheck

# 4. Rodar a suíte de testes
npm test

# 5. Gerar o build de produção
npm run build
```

---

<div align="center">
  <sub>Feito com carinho para tornar a ida ao mercado mais leve, consciente e previsível.</sub>
</div>
