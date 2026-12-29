# Analise do Extrato de NCMs

Data da analise: 2026-09-24.
Arquivo: `C:/Users/Galileu Neto/Downloads/relatorio-extrato-ncms-24-09-2026.pdf`.
Origem impressa: RetaguardaGB 8.0.66788, gerado em 24/09/2026 as 15:06.
Filtros impressos: Status [VALIDADO], Situacao [ATIVO], Grupos [TODOS], Quebra [SEM QUEBRA].

## Resultado

- 11 paginas, com 171 registros e 171 NCM distintos.
- Texto extraivel, sem necessidade de OCR. Leitura das 11 paginas e conferencia visual do cabecalho, exemplos, quebras e ultima pagina.
- Cada NCM extraido tem oito digitos, apos reconstruir um codigo dividido entre paginas. Isso verifica o formato, nao a validade na tabela oficial atual.
- O arquivo e um extrato de configuracoes do sistema de origem. O rotulo VALIDADO e um filtro daquele sistema, nao uma validacao independente da tributacao no CoreFlow.
- Nenhuma regra foi aplicada ao banco, aos produtos ou as vendas. Nenhuma alteracao de codigo do app ou deploy foi realizada nesta etapa.

## Campos encontrados

| Campo do relatorio | Conteudo | Possivel uso |
| --- | --- | --- |
| NCM | 171 codigos | Chave de consulta para sugestoes |
| Qtd. Prod. | Contagem por NCM | Referencia do cadastro de origem; nao representa saldo de estoque |
| Sit. Fiscal - Cod./Descricao | Codigo interno e texto contendo CST | Manter como referencia separada da situacao de saida |
| Sit. Fiscal Saida - Cod./Descricao | Codigo interno e texto contendo CST | Sugestao sujeita a revisao por empresa e operacao |
| PIS - Cod. | Codigos do cadastro de origem | Nao confundir com os campos CST adjacentes |
| PIS - CST Saida L. | 01, 04 ou 06 | Preservar cabecalho e contexto, sem assumir que se aplica ao Simples |
| COFINS - Cod. | Codigos do cadastro de origem | Nao confundir com os campos CST adjacentes |
| COFINS - CST Ent. L. | 70 | Campo de entrada, nao aplicar como CST de saida |
| COFINS - CST Saida L. | 01, 04 ou 06 | Preservar cabecalho e contexto |

Os cabecalhos de algumas colunas aparecem abreviados como "L." no proprio PDF. Confirmar a denominacao completa no sistema de origem antes de mapear para um regime especifico.

As colunas de grupo, natureza e os campos identificados como Simples estao vazios na extracao das 171 linhas. Outros campos CST de PIS/COFINS tambem estao vazios.

## Contagem da situacao fiscal de saida

| Texto no relatorio | Quantidade de NCM |
| --- | ---: |
| CST 00 - TRIBUTADO - 22% | 110 |
| CST 60 - SUBSTITUICAO TRIBUTARIA | 59 |
| CST 40 - ISENTO | 1 |
| CST 41 - NAO TRIBUTADA | 1 |
| Total | 171 |

O percentual 22% esta escrito na descricao da situacao fiscal. Nao e uma aliquota validada por esta analise para qualquer empresa ou produto.

## Exemplos e detalhes de extracao

- NCM 61091000 e 61099000, pagina 6: situacao fiscal e situacao de saida com texto "CST 00 - TRIBUTADO - 22%". PIS/COFINS de saida na coluna "L." aparecem como 01. Nao ha CFOP, CEST ou CSOSN nesses registros.
- NCM 48194000, pagina 5: Sit. Fiscal mostra CST 40, mas Sit. Fiscal Saida mostra CST 60. Preservar os dois valores; sao campos distintos, nao corrigir um pelo outro automaticamente.
- NCM 49089000 esta dividido: "4908900" no final da pagina 5 e "0" no inicio da pagina 6. A reconstrucao deve usar continuidade da mesma coluna, nao preencher zeros por suposicao.
- Algumas descricoes continuam nas paginas 2, 5, 6, 8 e 10. Remover cabecalhos e rodapes sem perder essas continuacoes.
- Registros por pagina de inicio: 16, 15, 16, 16, 16, 15, 16, 15, 16, 15, 15.

## Informacoes ausentes

- CEST e CFOP.
- CSOSN de ICMS.
- Descricao comercial dos produtos e descricao oficial de cada NCM.
- Origem da mercadoria.
- Aliquotas de PIS/COFINS e detalhamento das bases de calculo.
- UF, regime tributario/CRT, vigencia das regras e contexto completo da operacao.

## Proximo uso no CoreFlow

1. O usuario confirmou que o PDF veio de outro app utilizado pela empresa. UF e regime tributario ainda nao foram informados; confirmar a empresa de destino antes de aplicar regras.
2. Preparar uma importacao de referencias com previa e origem rastreavel. Dados devem ser vinculados a empresa, sem adicionar regras universais ao frontend ou aplicar o percentual do relatorio a todos os revendedores.
3. Complementar CFOP, CEST quando aplicavel e CST/CSOSN conforme regras revisadas para a empresa e operacao. Nao converter CST para CSOSN automaticamente sem regra aprovada.
4. Integrar a sugestao ao fluxo "Preencher pelo NCM", mantendo ambiguidades e campos faltantes como pendencias, sem alterar notas autorizadas nem estoque.

A analise nao reexportou o PDF e nao criou um catalogo fiscal ativo. A implementacao do importador e do preenchimento automatico continua pendente.

## Fonte oficial alternativa

O usuario perguntou se os NCM podem vir de outro lugar. Em 2026-09-24 foi confirmada a documentacao da Receita Federal e a resposta JSON do link oficial do Classif/Siscomex:

- Documentacao: https://www.gov.br/receitafederal/pt-br/assuntos/aduana-e-comercio-exterior/classificacao-fiscal-de-mercadorias/download-ncm-nomenclatura-comum-do-mercosul
- Dados: https://portalunico.siscomex.gov.br/classif/api/publico/nomenclatura/download/json
- O download abrange a tabela vigente. Para codigos passados ou futuros, a Receita orienta utilizar o Historico do Classif.
- Pode servir a consulta de codigo/descricao e verificacao de presenca na tabela atual. Nao substitui a definicao de CST/CSOSN, CFOP, CEST e tributacao de cada empresa/operacao.
- A integracao ainda nao foi implementada, e os 171 codigos do PDF ainda nao foram comparados individualmente com a tabela oficial.
