# Diagnostico de impostos do CoreFlow PDV

Data: 2026-09-30. Analise do codigo local e das fontes oficiais abaixo; nenhuma regra fiscal, nota ou credencial real foi alterada. Este documento organiza trabalho de produto e engenharia, nao define enquadramento tributario da empresa.

## O que existe

- `Configuracoes Fiscais > Tributacao de saida` guarda NCM, CEST, CFOP interno, origem, CST/CSOSN, unidade, aliquota ICMS de referencia e CST/aliquota PIS/COFINS por produto, com auditoria.
- `Perfis e regras` tem versao, vigencia, prioridade, filtros por regime/UF/NCM/CEST, excecao por produto e simulador. O resultado ainda e consultivo: nao preenche automaticamente a venda nem o payload da Focus.
- A venda guarda snapshot fiscal por item; uma venda pendente ou rejeitada admite correcao auditada, mas uma nota autorizada nao pode ser reescrita.
- O adaptador Focus esta limitado a NFC-e modelo 65, venda interna presencial, em homologacao. Ele mapeia os codigos basicos de ICMS, PIS e COFINS. CST PIS/COFINS 01/02/03 e bloqueado porque faltam base e valor calculados; aliquotas cadastradas de ICMS/PIS/COFINS nao constituem calculo fiscal completo nem sao simplesmente transmitidas como imposto calculado.

## Prioridade 1: venda de balcao homologada

1. Confirmar por empresa os dados do emitente, regime efetivo, IE/credenciamento estadual, configuracao Focus de homologacao, A1 e CSC/ID sob custodia do provedor, serie/numero e permissao de acesso. Nao habilitar producao so porque os campos foram preenchidos.
2. Obter com a contabilidade uma matriz pequena de casos reais de venda interna NFC-e: produtos da empresa, NCM/origem/CEST quando aplicavel, CFOP, CSOSN ou CST ICMS, CST PIS/COFINS, bases, aliquotas e beneficios/excecoes. NCM sozinho nao decide os demais codigos. A regra tem de indicar regime, tipo de operacao, UF, vigencia, fonte e responsavel pela aprovacao.
3. Implementar calculadora decimal e testes de centavos para os CSTs efetivamente aprovados: base, aliquota, valor, descontos e totalizacao de ICMS/PIS/COFINS. Emitir somente cenarios calculados e validados; manter o bloqueio de CSTs tributados enquanto nao houver motor correspondente.
4. Ligar uma regra aprovada a venda antes da finalizacao, mostrar previa e gravar no snapshot a versao/fonte da regra e valores calculados. A emissao deve consumir esse snapshot imutavel, nao recalcular sobre o cadastro atual nem escolher regra silenciosamente.
5. Testar uma venda consentida em homologacao com retorno real da Focus/SEFAZ e conferir XML, DANFE, tributos, descontos, pagamento, rejeicao, consulta e cancelamento. Tratar retorno incerto por consulta/reconciliacao antes de qualquer reenvio; validar isolamento entre empresas.

## Depois da primeira NFC-e

- Ampliar a matriz apenas conforme produtos e operacoes reais: ICMS-ST, FCP, beneficios, monofasico, substituicao, isencao e outras excecoes quando aplicaveis. CEST e apenas um indicador de referencia, nao prova incidenca de ST. Configurar excecao especifica para produto/UF/operacao em vez de preencher valores padrao indiscriminadamente.
- NF-e modelo 55, devolucao, transferencia e outras saidas precisam de fluxos proprios; nao sao apenas novos codigos no mesmo formulario de NFC-e. IPI e ISS nao devem ser colocados em toda venda de varejo sem escopo tributario que os exija.
- Planejar IBS/CBS e classificacao tributaria conforme leiaute e cronograma oficiais vigentes na implantacao. Em 30/09/2026, a orientacao publicada pela Receita lista 01/01/2027 para os documentos de contribuintes do Simples Nacional, mas prazos e validacoes tecnicas devem ser reconferidos antes do deploy. Nao presumir codigo, aliquota ou obrigatoriedade a partir de uma tela de outro PDV.

## Referencia de outros PDVs

- O guia oficial do Omie organiza a NFC-e por cenario fiscal, NCM, CFOP, ICMS, PIS/COFINS, IBS/CBS e excecao por produto; recomenda acompanhamento da contabilidade.
- O guia oficial do Bling usa natureza de operacao com regras gerais e especificas por produto/UF e calculo automatico na nota, tambem com revisao do contador.
- Inferencia de produto para o CoreFlow: manter perfis/regras versionados por empresa, acrescentar aprovacao e calculo verificavel, aplicar somente ao escopo de venda suportado e oferecer explicacao da regra escolhida. Nao copiar codigos internos nem exemplos fiscais desses fornecedores como padrao legal.

## Fontes consultadas

- Focus NFe, emitir NFC-e: https://doc.focusnfe.com.br/reference/emitir_nfce
- Focus NFe, pre-requisitos do emissor: https://doc.focusnfe.com.br/reference/comunicador
- Omie, configuracao CF-e SAT/NFC-e: https://ajuda.omie.com.br/pt-BR/articles/1742156-configurando-o-cf-e-sat-e-nfc-e
- Bling, natureza de operacao e regras tributarias: https://ajuda.bling.com.br/hc/pt-br/articles/360034982693-Como-cadastrar-tributa%C3%A7%C3%B5es-para-o-c%C3%A1lculo-autom%C3%A1tico-na-nota-Natureza-de-Opera%C3%A7%C3%A3o
- Receita Federal, cronograma da Reforma Tributaria: https://www.gov.br/receitafederal/pt-br/acesso-a-informacao/acoes-e-programas/programas-e-atividades/reforma-tributaria-do-consumo/orientacoes-da-reforma-tributaria
