# Tributacao de saida - primeira etapa

## Escopo entregue

- A aba `Configuracoes Fiscais > Tributacao de saida` lista produtos da empresa e permite ao admin autorizado informar NCM, CEST, CFOP, origem, CST/CSOSN, unidade fiscal, CST PIS/COFINS, aliquotas de referencia e observacao.
- Codigos e aliquotas nao sao inferidos do NCM nem copiados da nota de compra. O responsavel fiscal da empresa deve defini-los ou aprova-los.
- A funcao `salvar_tributacao_saida` exige login, vinculo admin, permissoes `fiscal` e `products`, licenca operacional e `empresa_id`. O navegador nao recebe UPDATE direto da tabela de produtos.
- Toda alteracao fiscal do produto gera before/after em `produtos_fiscal_saida_auditoria`, com empresa, produto, usuario e hora. Itens de novas vendas recebem copia dos campos fiscais do produto; o adaptador Focus usa essa copia para nao alterar uma venda depois que o produto muda.
- Para CST de PIS/COFINS 01, 02 ou 03, a transmissao ainda e bloqueada: nao existe calculo aprovado de base e valor. Outros CSTs tambem dependem da revisao tributaria da empresa e de teste real em homologacao.

## Compatibilidade e implantacao

- Migrations aditivas `20260930120000_fiscal_saida_produtos.sql` e `20260930121000_fiscal_saida_rpc.sql` nao removem dados existentes.
- Vendas anteriores permanecem com PIS/COFINS nulos no snapshot. Nao fazer backfill automatico a partir do produto atual; uma correcao fiscal de venda pendente/rejeitada precisara de fluxo separado, com aprovacao e auditoria. Documentos autorizados nao podem ter snapshot reescrito.
- Ordem de deploy: migrations, versao de `emitir-nfce` que le snapshot, frontend. Reversao de interface ou function nao reverte colunas nem auditoria; qualquer rollback do banco exige migration corretiva avaliada contra dados ja gravados.
- Validacao realizada localmente: Vitest, pgTAP, build e Playwright desktop/mobile. Isso nao substitui testes autenticados em duas empresas nem emissao real em homologacao.

## Diferencas para a especificacao recebida

O PDF `Especificacao_Fiscal_App_Vendas_para_Codex.pdf` descreve um modulo muito maior. A segunda etapa implementa perfis/regras consultivos com versao, prioridade, vigencia e simulacao para venda interna NFC-e. Ainda nao implementa filiais, classificacao por tipo de destinatario, calculadora decimal, NF-e 55, IBS/CBS/IS, fila de transmissao, estados de incerteza, CNPJ alfanumerico ponta a ponta ou reconciliacao completa. O checkout continua comercial; a operacao fiscal automatizada suportada no adaptador atual e apenas a NFC-e 65 de venda interna em homologacao.

Os codigos numericos de operacao exibidos nas capturas de outro sistema sao identificadores internos daquele fornecedor, nao CFOP/CST oficiais. Nao foram copiados. Entrada de compra, transferencia, devolucao e perda de estoque exigem fluxos proprios de estoque/financeiro/fiscal antes de entrarem como operacoes configuraveis.

Proxima etapa recomendada: revisar as regras reais com o contador, criar calculadora fiscal decimal e testes homologados por regime/UF, preservar no item da venda a versao e os valores calculados, e so entao ligar regras aprovadas a emissao para CSTs tributados. As exigencias legais e o contrato do provedor devem ser verificados na data da implantacao.

## Segunda etapa: perfis e simulador consultivo

- As migrations `20260930130000_fiscal_saida_regras.sql` e `20260930131000_fiscal_regra_ativa_formato.sql` criam perfis por empresa, vinculo opcional do produto, regras com versao, prioridade, vigencia, regime, UF, prefixo NCM e CEST, e auditoria de criacao/vinculo/ativacao/aposentadoria. Regras ativas nao podem ser editadas diretamente pelo cliente; nova configuracao pede outra versao. Prioridades iguais com periodos sobrepostos no mesmo perfil sao recusadas na ativacao.
- `Configuracoes Fiscais > Perfis e regras` permite criar perfis, vincular produtos, salvar rascunhos, ativar/aposentar e simular a regra vencedora com trace das regras compativeis. RPCs exigem admin da mesma empresa, permissao individual `fiscal` e licenca operacional para escrita; vinculo de produto exige tambem `products`. RLS impede leitura cruzada.
- O resultado e apenas consultivo. Regras, inclusive as ativas, nao modificam o cadastro fiscal direto do produto, vendas, snapshots, impostos ou payload Focus. A simulacao da interface e limitada a UF da empresa. Codigos, condicoes e fontes sao preenchidos manualmente; nao existe inferencia automatica legal nem aprovacao contabil embutida.
- Validacao: pgTAP 112/112, Vitest 82/82, build, Playwright/Edge 1366px e 375px sem overflow. As duas migrations foram aplicadas no Supabase remoto e o frontend foi publicado no Cloudflare Pages em `https://d1c03744.coreflow-pdv.pages.dev` (dominio principal serviu o novo bundle). Nao foram criados perfis/regras reais, vendas ou notas nesta etapa.

## Terceira etapa: corrigir snapshot pendente

- Migration `20260930140000_corrigir_snapshot_fiscal_venda.sql`: revisao fiscal no item e auditoria before/after com empresa, venda, item, admin, justificativa e hora. RPC `corrigir_item_fiscal_venda` valida formato, permissao `fiscal` + `nfce`, licenca e empresa; bloqueia venda nao finalizada, nota em processamento/autorizada ou com chave/protocolo/arquivos, e revisao obsoleta. Atualiza exclusivamente campos fiscais do item. Nao altera preco, desconto, total, estoque ou produto.
- A tela de emissao oferece correcao por item da venda e parte do snapshot gravado naquela venda. Nao copia em silencio a tributacao atual do produto. O admin informa justificativa e revisa os campos; CST PIS/COFINS tributado pode ser registrado para analise, mas nao e emitido sem calculadora validada.
- A rotina Focus reserva documento/venda antes de reler itens. Se a validacao local falhar antes do POST, desfaz o estado de envio; se o POST falhar ou o retorno for incerto, conserva `ENVIANDO` para reconciliacao. Documento com chave/protocolo/arquivo registrado nao e reenviado automaticamente. Essa mudanca reduz a corrida entre correcao e emissao, mas ainda precisa de teste de concorrencia autenticado no ambiente remoto.
- Migrations aplicadas no Supabase remoto, funcoes `emitir-nfce` e `reenviar-nfce` republicadas e frontend em `https://fb6e9ad1.coreflow-pdv.pages.dev`. Validacao: pgTAP 125/125, Vitest 86/86, build e Playwright/Edge em 1366px e 375px. Nao houve correcao de venda real, venda de teste na empresa ou transmissao de NFC-e.

Referencia do adaptador: https://doc.focusnfe.com.br/reference/emitir_nfce

## Quarta etapa: previa fiscal da venda

- A revisao em `Emissao de Notas` agora mostra `Previa fiscal` somente de leitura para a venda selecionada: codigos gravados no snapshot por item, pendencias de campos, conferencia de bruto/desconto/liquido por item e consistencia entre subtotal, desconto global e total. Esses valores sao comerciais; ICMS, PIS e COFINS ainda nao sao calculados.
- Admin com permissao fiscal pode solicitar comparacao com a regra **atual** do produto na data escolhida. A RPC de simulacao continua exigindo admin/permissao/mesma empresa. A tela indica regra/versao/fonte e codigos divergentes do snapshot; nao substitui dados da venda, nao cria regra e nao transmite nota. A RPC avalia o cadastro atual do produto, nao reconstrui o contexto historico do momento da venda.
- O resultado em memoria desaparece ao trocar de venda ou revisar o snapshot, e fica oculto se a permissao fiscal deixar de existir durante a sessao. Sem empresa/UF/produto ou acesso fiscal, a opcao de comparacao nao aparece; a previa do snapshot continua disponivel aos perfis que ja podem consultar a venda.
- Nenhuma migration ou Edge Function mudou. Frontend publicado em `https://bb344e30.coreflow-pdv.pages.dev`; dominio principal HTTP 200 com `index-Dzmjj1Xe.js`. Testes Vitest 89/89, build, Playwright/Edge 1366px e 375px para previa, correcao e simulador, sem overflow. Fixture sintetica, nenhuma venda ou nota real criada/alterada.
- Proxima etapa: a contabilidade aprovar cenarios reais e o motor decimal calcular bases/valores tributarios por regime e CST/CSOSN aplicavel, com testes de XML homologado. Somente depois associar regra/versao aprovada ao snapshot da venda e considerar habilitar novos CSTs na emissao.

## Ajuste de usabilidade da previa

- A tela resume os itens com dados informados/pendentes, a conferencia dos valores comerciais e a ausencia de calculo de impostos. Pendencias aparecem junto ao produto; codigos e valores ficam em detalhe expansivel, aberto inicialmente quando ha pendencias.
- A comparacao com a regra usa automaticamente a data da venda e a UF da empresa. O admin autorizado ve regra/versao/fonte e cada diferenca em colunas `Na venda` e `Na regra`, inclusive no celular. A regra consulta o cadastro atual do produto e nao muda o snapshot historico nem a emissao.
- Vitest 90/90, build, Playwright/Edge 1366px/375px para previa e correcao. Frontend publicado em `https://4787c74c.coreflow-pdv.pages.dev`; o dominio principal entregou `index-BL0rNzn9.js` com HTTP 200. Nenhum backend, dado real ou nota foi alterado nesta revisao.

## Ajuste de usabilidade das configuracoes fiscais

- `Emissor e integracao` separa serie/numeracao da NFC-e do token da empresa na Focus. O resumo nao presume que A1/CSC estejam corretos: eles precisam ser conferidos no painel Focus. Diagnosticos de cofre, provedor e host ficam em detalhes expansivos.
- `Tributacao de saida` lista produtos com situacao de preenchimento, filtro de pendencias, formulario do produto selecionado e itens a revisar antes de salvar. `Preenchido` nao significa classificacao fiscal validada. A confirmacao local de salvamento desaparece quando o formulario volta a ser editado.
- `Perfis e regras` apresenta perfil do produto, regras existentes e simulacao em sequencia. A criacao de rascunho so abre por comando, com campos agrupados; o resultado informa se encontrou regra, mostra codigos com nomes legiveis e deixa o trace tecnico recolhido. Ativar uma regra continua afetando apenas a simulacao, nao a emissao.
- Validacao: Vitest 90/90, build e Playwright/Edge 1366px/375px nas tres abas. Frontend em `https://12a09aed.coreflow-pdv.pages.dev`; dominio principal HTTP 200 com `index-BCHf0-We.js`. Nenhuma migration, Edge Function, credencial real, regra real, venda ou nota foi modificada. Falta confirmar o fluxo com admin autenticado de uma empresa.
