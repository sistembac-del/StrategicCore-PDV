# Fontes fiscais oficiais - consulta em 25/09/2026

Etapa posterior: os arquivos disponiveis foram normalizados e uma consulta foi integrada LOCALMENTE ao cadastro de novo produto. Ver `docs/catalogos-fiscais-implementacao-2026-09-25.md`. Os limites de CFOP/CEST abaixo continuam aplicaveis; a pesquisa original nao constitui aprovacao do enquadramento tributario.

## Resultado

Localizadas as fontes oficiais de NCM, CFOP, CST/ICMS, CSOSN, origem e CRT, alem da base legal de CEST e uma alteracao com efeitos futuros. Nenhuma regra foi aplicada aos produtos ou a emissao do CoreFlow.

Os arquivos originais obtidos estao em `output/fiscal/fontes-oficiais-2026-09-25/`. O manifesto nessa pasta registra URLs, SHA-256 e limites da verificacao. As paginas HTML sao copias documentais, nao catalogos normalizados: incluem redacoes antigas, notas, menus e eventualmente links externos.

## NCM

- [Receita Federal: orientacoes de download](https://www.gov.br/receitafederal/pt-br/assuntos/aduana-e-comercio-exterior/classificacao-fiscal-de-mercadorias/download-ncm-nomenclatura-comum-do-mercosul).
- [JSON oficial do Classif/Siscomex](https://portalunico.siscomex.gov.br/classif/api/publico/nomenclatura/download/json?perfil=PUBLICO).
- Baixado como `ncm.json`, sem modificar o conteudo recebido.
- Cabecalho: `Vigente em 25/09/2026`; ato: Resolucao Gecex 926/2026.
- Validacao estrutural: 15.156 registros hierarquicos; 10.515 codigos completos de oito digitos, distintos e com descricao.

O endpoint e dinamico: uma consulta futura pode entregar outra versao. Segundo a Receita, esse download contem a nomenclatura vigente, nao o historico completo nem mudancas futuras. Preservar hierarquia, datas e fonte; tratar marcacoes HTML nas descricoes como texto seguro na futura integracao. A existencia do codigo nao comprova sua adequacao a um produto.

## CFOP

- [Portal da NF-e: anuncio de 04/09/2026, IT 2023.002 v.2.10](https://www.nfe.fazenda.gov.br/portal/informe.aspx?Informe=nCdXYyjCKQg%3D&ehCTG=false).
- [Portal da NF-e: tabelas diversas](https://www.nfe.fazenda.gov.br/portal/listaConteudo.aspx?tipoConteudo=%2FNJarYc9nus%3D).
- [CONFAZ: Anexo II, redacao com efeitos a partir de 01/06/2024](https://www.confaz.fazenda.gov.br/legislacao/ajustes/sinief/cfop_cvsn_1-6.24).

A publicacao da tabela de setembro de 2026 foi localizada nos resultados indexados do portal oficial. O download do Portal da NF-e retornou redirecionamento HTTP 302 em ciclo; portanto, o arquivo tecnico dessa versao nao foi baixado nem validado integralmente.

Foi possivel baixar o Anexo II do CONFAZ como `cfop-anexo-ii-confaz.html`. Ele e referencia normativa, nao substituto declarado para a planilha tecnica de setembro de 2026, que pode conter indicadores de validacao adicionais. Antes de converter para uso no app, obter e conferir essa planilha e suas datas de aplicacao.

## CST, CSOSN, Origem e CRT

[CONFAZ: Convenio SINIEF s/n de 1970, texto com alteracoes](https://www.confaz.fazenda.gov.br/legislacao/ajustes/sinief/cvsn_70), baixado como `cst-csosn-origem-crt-sinief.html`.

| Tabela | Local no texto |
| --- | --- |
| Origem da mercadoria | Anexo I, Tabela A; codigos 0 a 8 |
| CST do ICMS | Anexo I, Tabela B |
| Regime tributario (CRT) | Anexo III; codigos 1 a 4 |
| CSOSN | Anexo III-A; dez codigos |

A pagina inclui alteracoes ate o Ajuste SINIEF 39/25 na lista inicial. O ano 1970 identifica o convenio original, nao a data da ultima atualizacao.

Na extracao, excluir redacoes anteriores e itens revogados/sem efeitos. Por exemplo, a Tabela B mostra 12, 13, 52, 72 e 74 como revogados; nao importar apenas todos os numeros encontrados. Os CST 02, 15, 53 e 61 de combustiveis aparecem no texto atual. Nao criar uma conversao universal CST/CSOSN nem pressupor que todas as combinacoes sejam permitidas em NFC-e; conferir tambem o leiaute e as regras tecnicas aplicaveis.

## CEST

- [CONFAZ: Convenio ICMS 142/18 e anexos](https://www.confaz.fazenda.gov.br/legislacao/convenios/2018/CV142_18), baixado como `cest-convenio-142-18.html`.
- [CONFAZ: Convenio ICMS 107/26](https://www.confaz.fazenda.gov.br/legislacao/convenios/2026/convenio-icms-107-26), baixado separadamente como `cest-alteracao-107-26-efeitos-futuros.html`.

O 107/26 foi publicado em 09/09/2026. A clausula quarta determina efeitos no primeiro dia do segundo mes seguinte a publicacao, portanto **01/11/2026**, e a clausula terceira exclui Sao Paulo. Ele altera itens do Anexo XX e acrescenta os CEST 21.046.01, 21.047.01 e 21.051.01. Esses efeitos ainda sao futuros na data desta consulta.

A lista de alteracoes no cabecalho da pagina-base consultada termina em 180/24 e nao inclui 107/26. Assim, nao foi certificado que um simples download dessa pagina represente sozinho uma consolidacao completa ate hoje. Conferir atos posteriores e datas antes de gerar o catalogo de producao. CEST requer descricao/segmento e a aplicacao do regime depende tambem da legislacao estadual; nao basta cruzar somente o NCM.

## O Que Falta

1. Obter e validar a tabela tecnica CFOP de setembro de 2026 quando o download oficial responder normalmente.
2. Converter os textos oficiais de CST/CSOSN/origem/CRT/CFOP/CEST com controle de redacoes, revogacoes e efeitos, sem misturar dados historicos ou futuros aos vigentes.
3. Completar a verificacao de alteracoes do CEST posteriores a lista da pagina-base e das regras por UF.
4. Integrar a pesquisa NCM ao CoreFlow; as demais sugestoes precisam de regras revisadas por empresa, regime, UF e operacao.
5. Submeter o enquadramento de cada empresa a revisao contabil antes de usar em emissao real.

Os JSONs antigos em `output/fiscal/cst_csosn.json`, `cfop.json` e `cest.json` continuam sendo transcricoes dos PDFs fornecidos e permanecem `NAO_VALIDADA`. Nao foram sobrescritos. Nenhum deploy ou alteracao de banco foi realizado nesta pesquisa.
