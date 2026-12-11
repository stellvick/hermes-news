# Hermes News

Dashboard de inteligência global em tempo real — conflitos, geopolítica, choke points marítimos, mercados e risco-país — com API REST e servidor MCP.

Este repositório é um **fork do World Monitor** (`koala73/worldmonitor`, AGPL-3.0) mantido para uso próprio, sem o gate de assinatura do projeto original. O README original foi preservado em `README.upstream.md`.

## O que muda em relação ao upstream

| Área | Upstream | Aqui |
|---|---|---|
| Painéis premium | travados por entitlement (Convex/desktop key) | liberados: rodam 100% locais |
| Rotas premium (`analyze-stock`, `backtest`, `briefs`, `resilience`, `supply-chain`…) | encaminhadas para a nuvem com chave paga | servidas pelos handlers locais do próprio repo |
| Marca | World Monitor | Hermes News |
| Billing / Convex / Clerk | ativos | ignorados (flags de acesso local) |

Os pontos de corte são explícitos e ficam em quatro arquivos:

- `src/services/panel-gating.ts` → `readPremiumAccessGrant()` concede acesso local
- `src/services/widget-store.ts` → `isProUser()` responde `true`
- `api/_api-key.js` → `HERMES_NEWS_LOCAL_ACCESS=1` dispensa chave no navegador local (chave explícita continua valendo)
- `server/_shared/entitlement-check.ts` → `checkEntitlementDetailed()` resolve tier-gated como permitido, sem consultar a nuvem
- `server/gateway.ts` → a cota de LLM direto (metering por conta) é dispensada; sem isso toda rota premium respondia `401 Pro authentication required`

## Remoções deste fork

- **WM Analyst** (`chat-analyst`): painel, HUD flutuante, modal e slot mobile removidos — `src/config/panels.ts` (entrada apagada) e `src/app/panel-layout.ts` (`HERMES_NEWS_NO_ANALYST`).

## Dados de mercado

- Histórico de candles: Yahoo (`query1.finance.yahoo.com`) com **reserva automática na API pública da NASDAQ** (`api.nasdaq.com`). O Yahoo aplica 429 por IP quando os seeds pedem centenas de séries, o que deixava análise/backtest em `available:false`; a NASDAQ responde sem chave e sem cota por IP (`server/worldmonitor/market/v1/analyze-stock.ts`).
- Novas fontes exigem entrada em `shared/source-attribution-manifest.json` **e** um país de origem em `scripts/source-origin.mjs` (`PROVIDER_ORIGINS`), senão `npm run build:crawlable-corpus` falha o build.

## Variantes (seletor do cabeçalho)

O seletor de variante não deve nunca mandar o visitante para `*.worldmonitor.app`. Este fork resolve os destinos por `VITE_SELFHOST_VARIANT_URLS` (JSON de variante → URL própria, injetado no build) e, na ausência de irmão publicado, o link fica inerte. `isVendorHost()` no `panel-layout.ts` garante que qualquer host que não seja do fornecedor é tratado como instalação própria.

Variantes publicadas hoje: `full` (`worldmonitor.stellvick.fun`, `hermes-news.stellvick.fun`) e `finance` (`finance.stellvick.fun`). Nova variante = novo serviço no compose com `build.args.VITE_VARIANT` + entrada em `docker_compose_domains`.

## Como subir

```bash
cp .env.example .env
echo "RELAY_SHARED_SECRET=$(openssl rand -hex 32)" >> .env
echo "REDIS_PASSWORD=$(openssl rand -hex 32)"      >> .env
echo "REDIS_TOKEN=$(openssl rand -hex 32)"         >> .env
echo "WM_SESSION_SECRET=$(openssl rand -hex 32)"   >> .env
echo "HERMES_NEWS_LOCAL_ACCESS=1"                  >> .env
docker compose up -d --build
./scripts/run-seeders.sh
```

O `docker-compose.yml` ainda aponta para as imagens do upstream; após o primeiro build local, ajuste os nomes para as imagens deste fork.

## Chaves de dados

O dashboard funciona sem chaves; painéis adicionais usam tiers gratuitos: Finnhub, Alpha Vantage, FRED, EIA, NASA FIRMS, AISStream, Cloudflare Radar, UCDP, ACLED. LLM (country brief, chat analyst, classificador) usa `OPENROUTER_API_KEY` ou qualquer endpoint OpenAI-compatível (`LLM_API_URL`/`LLM_MODEL`).

## Licença e marca

Código sob **AGPL-3.0** (ver `LICENSE`). O fork mantém os avisos de copyright do upstream e publica suas modificações neste repositório, conforme §13 da AGPL.

"World Monitor" e sua identidade visual são marcas do projeto original e **não** são licenciadas junto com o código — este fork usa nome e marca próprios. Ver `NOTICE.md` e o `TRADEMARK.md` do upstream.
