# Verificacao das tabelas fiscais recebidas

Data da verificacao: 2026-09-25. Escopo: conversao fiel dos tres primeiros PDFs
e verificacao de atualidade dos arquivos adicionais. Nenhuma regra tributaria,
produto, venda, banco remoto ou configuracao do app foi alterado.

## CST-CSOSN.pdf

- Uma pagina; metadado de criacao: 2013-07-31.
- O PDF apresenta origens de 0 a 7 e uma descricao antiga da origem 3.
- A tabela oficial contempla origem 8 desde 2013-08-01 e delimita a origem 3
  pelo intervalo de conteudo de importacao superior a 40% e ate 70%.
- A lista de 11 CST do PDF tambem nao contempla os codigos de tributacao
  monofasica de combustiveis 02, 15, 53 e 61 presentes na tabela oficial.
- Conclusao: arquivo incompleto/desatualizado como catalogo atual. A existencia
  de codigos ainda utilizados nao torna a tabela completa nem valida o uso por produto.

Fonte primaria: [CONFAZ, Convenio SINIEF s/n de 1970, Anexo I](https://www.confaz.fazenda.gov.br/legislacao/ajustes/sinief/cvsn_70).

## Novo PDF de CFOP da CEFIS

Arquivo: `Baixe a tabela CFOP atualizada - Conteudo Contabil, Fiscal e Trabalhista.pdf`
(nome original possui acentos e travessao).

- Impressao de 87 paginas do blog CEFIS; metadado de criacao e rodape indicam
  2026-09-25, que e a data de geracao/impressao, nao a revisao legal da tabela.
- Na pagina 3, o CFOP 1.101 tem descricao restrita a industrializacao.
  A redacao oficial consultada inclui tambem producao rural.
- Na pagina 5, o 1.126 nao distingue servicos sujeitos ao ICMS e o proximo
  cabecalho e 1.150. Nao ha ocorrencia de 1.128 no texto das 87 paginas.
  A tabela oficial contem 1.128 para servicos sujeitos ao ISSQN.
- Conclusao: o PDF usa conteudo anterior; nao deve ser tratado como tabela
  atualizada apenas pelo titulo ou pela data de impressao.
- O Portal Nacional da NF-e publicou atualizacao da tabela CFOP em 2026-09-04,
  divulgada pelo Informe Tecnico 2023.002 v.2.10. Usar a tabela oficial e seus
  indicadores na futura integracao, respeitando vigencias e modelo documental.

Fontes primarias:
- [CONFAZ, Anexo II CFOP, redacao com efeitos a partir de 2024-06-01](https://www.confaz.fazenda.gov.br/legislacao/ajustes/sinief/cfop_cvsn_1-6.24).
- [Portal Nacional da NF-e, aviso de 2026-09-04](https://www.nfe.fazenda.gov.br/pOrtal/informe.aspx?AspxAutoDetectCookieSupport=1&Informe=nCdXYyjCKQg%3D&ehCTG=false).

## correlaocstxcrtcsosn_para_LR.pdf

- Quatro paginas; metadado de criacao: 2011-03-28.
- Documento interpretativo para empresa RPA que compra de empresa do Simples
  Nacional, incluindo ressalvas especificas de SP e consulta a outras UFs.
- Apresenta varias possibilidades de CST para o mesmo CSOSN. Na pagina 4,
  exige expressamente analise caso a caso. Nao e um mapeamento universal.
- A linha com titulo CSOSN 500 na pagina 4 inicia a explicacao com 400;
  divergencia presente no original, nao corrigida nem utilizada como regra.
- Nao ha evidencia de revisao contemporanea. Nao contempla as alteracoes
  posteriores para CRT 4 (MEI) e nao substitui os leiautes/regras atuais.
- Conclusao: referencia historica/contextual, inadequada para conversao
  automatica CST/CSOSN no CoreFlow sem revisao especifica.

Fonte primaria para mudancas posteriores:
[Portal Nacional da NF-e, NT 2024.001 sobre CRT MEI](https://www.nfe.fazenda.gov.br/portal/informe.aspx?Informe=jdud5BY4gT4%3D&ehCTG=false).

## TABELA_CEST.pdf e CFOP original

- `TABELA_CEST.pdf`: 49 paginas; criado em 2017-11-13. Alem da idade, ha
  inconsistencias textuais: na pagina 16, CEST 17.016.00 esta associado ao
  NCM `4011.01.0` para leite. A referencia oficial consultada relaciona
  `0401.10.10` e `0401.20.10` a esse CEST. Nao basta acrescentar um zero:
  preservar a transcricao e reconciliar com a fonte oficial.
- A tabela usa 59 valores inteiros incomuns na coluna ITEM e deixa 362
  unidades tributaveis em branco; a conversao os preserva com alertas.
- `tabela_cfop.pdf`: 14 paginas, metadado de 2011-03-09. Convertido como
  referencia historica, sem declaracao de vigencia ou auditoria legal completa.

Fonte primaria: [CONFAZ, Convenio ICMS 142/18 e anexos consolidados](https://www.confaz.fazenda.gov.br/legislacao/convenios/2018/CV142_18).

## PDF CFOP com nome terminado em 17122015162234

- Recebido `tabela-de-cfop-atualizada-17122015162234.pdf` para verificar atualidade.
- E identico byte a byte ao `tabela_cfop.pdf` convertido anteriormente: ambos
  possuem 108.254 bytes, 14 paginas e SHA-256
  `16dd551076b3fc194088c6539ba061f469d131eed794402a55c663649389b134`.
- Metadado de criacao: 2011-03-09. A sequencia 2015 no nome nao comprova
  atualizacao do conteudo.
- Este PDF possui 1.128 (ao contrario do PDF CEFIS), mas nao possui 1.131,
  previsto na tabela oficial consultada. A descricao de 5.202 na pagina 7
  tambem nao inclui o tratamento posterior das devolucoes efetuadas por MEI.
- Conclusao: nao e uma nova versao atualizada. O JSON historico `cfop.json`
  ja representa esse mesmo documento; nao foi duplicado nem aplicado ao app.

Fonte primaria: [CONFAZ, tabela CFOP com efeitos a partir de 2024-06-01](https://www.confaz.fazenda.gov.br/legislacao/ajustes/sinief/cfop_cvsn_1-6.24).

## Entregas e proximos passos

- JSONs em `output/fiscal/cst_csosn.json`, `cfop.json` e `cest.json`.
- Fonte, SHA-256, paginas e advertencia `NAO_VALIDADA` incluidos nos arquivos.
- Script de conversao e testes de regressao adicionados em `scripts/`.
- Nenhum PDF original foi modificado. Os dois novos PDFs nao foram convertidos
  ou misturados aos catalogos anteriores.
- Proximo passo recomendado: criar uma base separada de referencias oficiais
  atualizadas, com versao, vigencia e regras por empresa revisadas. Manter os
  JSONs extraidos como arquivo de origem, nao como motor de tributacao.
