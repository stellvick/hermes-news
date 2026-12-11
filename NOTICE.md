# NOTICE — Hermes News

Hermes News é um fork de World Monitor.

- Projeto original: https://github.com/koala73/worldmonitor — Copyright (c) World Monitor contributors
- Licença: GNU Affero General Public License v3.0 (AGPL-3.0). O texto integral está em LICENSE.
- Este fork é distribuído sob a mesma licença. As modificações estão neste repositório, conforme a seção 13 da AGPL.

## Escopo das modificações

1. Acesso local sem entitlement: `src/services/panel-gating.ts`, `src/services/widget-store.ts`.
2. Bypass de chave para o navegador local, controlado por env: `api/_api-key.js` (`HERMES_NEWS_LOCAL_ACCESS`).
3. Marca própria: nome do produto, título da página, metadados e este README.
4. Pipeline de dados local (seeders) reaproveitado sem alteração.

## Marcas

O nome "World Monitor", o logotipo e a identidade visual do projeto original não são licenciados com o código-fonte. Este fork não os utiliza e não se apresenta como o projeto original. Referências ao upstream aparecem apenas como atribuição e crédito, como exige a licença.

## Serviços de terceiros

Dados de terceiros (Finnhub, Alpha Vantage, FRED, EIA, NASA FIRMS, AISStream, ACLED, Cloudflare, UCDP, provedores de LLM) estão sujeitos aos termos de cada provedor. Nenhuma assinatura do projeto original é transferida por este fork.
