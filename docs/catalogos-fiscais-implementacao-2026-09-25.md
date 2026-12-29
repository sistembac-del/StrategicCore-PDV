# Catalogos fiscais: implementacao local

Data: 25/09/2026. Nenhum deploy, migration ou emissao fiscal real nesta etapa.

Registro atualizado em 28/09/2026; data-base das fontes permanece 25/09/2026.

## Entrega

| JSON publicado no build | Registros | Uso |
| --- | ---: | --- |
| `public/fiscal/2026-09-25/ncm.json` | 10.515 | Busca por codigo completo e descricao hierarquica |
| `public/fiscal/2026-09-25/cfop.json` | 651 | Referencia normativa CONFAZ; tabela tecnica NF-e pendente |
| `public/fiscal/2026-09-25/situacoes.json` | 15 CST, 10 CSOSN, 9 origens, 4 CRT | Referencias normativas, nao enquadramento automatico |
| `public/fiscal/2026-09-25/cest.json` | 1.033 | Referencias com confirmacao explicita; consolidacao ainda nao certificada |

Gerador: `scripts/build_fiscal_catalogs.py`, Python com lxml. Confere o SHA-256 de todas as fontes contra o manifesto antes de converter. Os arquivos originais e os JSONs historicos dos PDFs nao foram alterados.

Cada catalogo identifica fonte, SHA-256, data-base, versao de esquema e limite de validacao. NCM preserva datas de inicio/fim, zeros iniciais, apenas codigos completos de oito digitos, descricao e contexto dos niveis superiores, sem HTML executavel. Os arquivos sao carregados sob demanda e nao embutidos no JavaScript principal.

Auditoria: `output/fiscal/catalogos-2026-09-25/auditoria.json`. Inclui registros excluidos e cinco alteracoes CEST do 107/26 com efeitos futuros e exclusao de SP; essas alteracoes nao sao publicadas no catalogo selecionavel. Registros ambiguos de CEST 17.002.01, 17.002.03, 17.011.00 e 17.024.00 foram separados em vez de escolher uma redacao por suposicao. Na tabela CST foram excluidos os revogados 12, 13, 52, 72 e 74. Cabecalhos CFOP nao sao opcoes de produto.

## No CoreFlow

Entrada de notas > Novo produto ganhou campos fiscais com consulta de NCM/CFOP/CEST, origem e selecao de CST/CSOSN. Pesquisas aceitam codigo com pontuacao e descricao sem acentos. Resultados exibem fonte e data. Erros de carregamento permitem nova tentativa. Os campos aceitam ausencia de enquadramento no cadastro comercial, sem declarar o produto apto a emissao.

Alterar o NCM limpa o CEST anterior; alterar somente a formatacao do mesmo NCM nao limpa. Nenhuma aliquota, CFOP, origem ou situacao tributaria e inferida. A selecao explicita de CST limpa CSOSN e vice-versa.

Ao completar oito digitos do NCM, a consulta CEST abre automaticamente sem tirar o foco da digitacao. Lista apenas candidatos relacionados por prefixo, com descricao e segmento, pesquisa adicional e paginacao. Selecionar um resultado abre confirmacao; somente "Confirmar referencia" preenche o CEST, ainda pendente de revisao. Mesmo um candidato unico nao e preenchido automaticamente. NCM incompleto nao lista CEST e ausencia de resultados nao comprova dispensa. Digitacao manual permanece possivel, sujeita a revisao.

O gerador preserva tambem referencias explicitas a capitulos NCM de dois digitos, acrescentando dez registros do segmento de venda porta a porta. Essa correspondencia nao torna o CEST aplicavel a qualquer varejo: descricao e segmento precisam ser conferidos. A consolidacao continua pendente e `taxAssignmentValidated` permanece `false`.

Foram removidos os defaults presumidos `5102`, `0` e `102` do formulario e da importacao de novos produtos. Na importacao de XML/PDF, conserva-se o NCM informado; o CFOP do fornecedor nao vira CFOP de saida do revendedor. Produtos ja existentes mantem os dados fiscais cadastrados; esta etapa nao altera vendas historicas ou estoque alem do fluxo de entrada que ja existia.

## Verificacao

- `npm test`: 41 testes Vitest.
- `python -m unittest discover -s scripts -p "test_*fiscal*.py" -v`: 19 testes, incluindo dez do novo gerador e nove da conversao anterior.
- `npm run build`: TypeScript e Vite aprovados antes do ultimo ajuste de prefixos/capitulos; repetir antes de publicar. Permanece o aviso de chunks acima de 500 kB.
- `tests/fiscal-catalog.browser.cjs`: Playwright com Edge, desktop 1366 px e celular 375 px, sem overflow horizontal; busca automatica CEST, foco preservado, confirmacao obrigatoria, limpeza ao trocar NCM, preservacao por formatacao, nenhum resultado para NCM incompleto, teclado, exclusao de codigos futuros/revogados e falha/retry de carregamento.
- Imagens de verificacao: `output/fiscal/catalogos-2026-09-25/qa/`.

Para reproduzir o teste de navegador, disponibilizar Playwright por `NODE_PATH` se usar o runtime compartilhado, `PLAYWRIGHT_CHANNEL=msedge` e `PREVIEW_URL=http://127.0.0.1:5178`. O teste usa uma fixture isolada, sem acesso a banco, autenticacao ou emissao.

Previa local: http://127.0.0.1:5178 . Fixture: http://127.0.0.1:5178/tests/fixtures/catalog-preview.html . A porta 5177 estava ocupada e nao foi encerrada. O servidor desta etapa foi iniciado oculto na 5178 (PID inicial 39324).

## Pendencias Reais

1. Download e comparacao da tabela tecnica CFOP de setembro/2026; o portal continuou retornando ciclo HTTP 302 nesta etapa. O JSON atual e uma referencia do Anexo II do CONFAZ, nao uma certificacao dos indicadores tecnicos de autorizacao da NF-e/NFC-e.
2. Auditoria completa dos atos CEST posteriores ao cabecalho da pagina-base, redacoes ambiguas e regras estaduais. Nao habilitar selecao automatica nem considerar a lista exaustiva antes disso.
3. Revisao contabil por empresa (UF, regime e operacoes) e implementacao de regras aprovadas e auditadas. Nao existe conversao universal NCM -> tributacao.
4. Tela de revisao/edicao fiscal dos produtos ja existentes e tratamento explicito de snapshots fiscais de vendas rejeitadas. O cadastro assistido entregue aqui e para Novo produto.
5. Atualizacao versionada das bases quando as fontes oficiais mudarem; o gerador e intencionalmente fixado a este snapshot e falha se as fontes forem alteradas sem revisao.
6. Integracao fiscal real e deploy dependem dos acessos/provedor ja registrados no PROJECT_STATUS.md. Esta etapa nao certifica conformidade tributaria de producao.
