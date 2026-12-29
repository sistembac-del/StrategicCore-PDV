# CoreFlow PDV: preparacao local para producao

Atualizado em 29/09/2026. Este documento descreve codigo LOCAL. Nenhuma parte desta rodada foi publicada no Cloudflare ou no Supabase remoto.

## Entregue nesta rodada

- Finalizacao de venda com `operacao_id` por empresa e usuario: repeticoes da mesma solicitacao retornam a mesma venda, sem nova baixa de estoque. A chave nao aceita outro carrinho nem outro usuario. O frontend reaproveita a chave ate receber confirmacao.
- Validacao no banco para quantidade positiva com tres casas, descontos nao negativos com duas casas, itens nao repetidos, estoque, empresa ativa, licenca, cargo e CPF obrigatorio por valor.
- Operador consulta somente as proprias vendas, itens, documentos e arquivos vinculados. Estoquista nao ve historico de vendas. Saldo de produtos nao pode ser alterado diretamente pelo navegador.
- Toda criacao de produto com estoque inicial positivo agora gera movimento de entrada. Historicos anteriores nao foram reconstruidos.
- Logout limpa carrinho, recibo e dados carregados; respostas antigas de consultas nao repovoam a tela depois de sair.
- Configuracoes Fiscais recebeu envio de arquivo A1 `.pfx`/`.p12` por administrador. `fiscal-certificate-upload` armazena o PFX em bucket privado e a senha cifrada por AES-GCM com chave do servidor. O formulario nao exibe a senha novamente. Certificado enviado fica PENDENTE DE VALIDACAO e nao autoriza NFC-e.
- `fiscal-settings` nao aceita mais um caminho digitado para marcar um certificado como configurado. A migration desmarca referencias antigas sem comprovacao de upload.

## Verificacao

- `npm test`: 57 testes passando.
- `supabase test db`: 76 testes pgTAP passando no Docker local.
- `npm run build`: TypeScript e Vite passando; permanece aviso de bundle acima de 500 kB.
- `tests/fiscal-settings.browser.cjs`: Edge/Playwright em 1366 px e 375 px, com PFX e senha FICTICIOS. Testou estado, upload simulado, limpeza da senha e ausencia de rolagem horizontal.
- Nenhum arquivo da pasta `Downloads/certificado mara` foi lido, copiado ou enviado. O `.txt` nao foi aberto.

## Publicacao coordenada

1. Entrar com uma conta que veja o projeto Supabase `mubggmlkvbucneqtwvsw` e renovar o login do Wrangler na conta Cloudflare do projeto `coreflow-pdv`. Na verificacao desta rodada nao havia acesso de publicacao em nenhuma das duas CLIs.
2. Fazer backup e testar as tres migrations em um ambiente de homologacao com as funcoes e frontend correspondentes: `20260928160000_operational_safety.sql`, `20260929090000_fiscal_certificate_upload.sql`, `20260929110000_initial_stock_history.sql`. Conferir tambem se `20260828120000_production_rls_hardening.sql` ja esta no remoto.
3. Programar uma janela curta de manutencao. A nova migration exige `operacao_id` no checkout; a versao antiga do frontend nao consegue fechar vendas apos essa migration. Publicar schema, Edge Functions dependentes e o build do frontend como uma unica liberacao coordenada.
4. Criar no Supabase Secrets `FISCAL_ENCRYPTION_KEY` com 32 bytes aleatorios codificados em base64. Nao usar `.env.local`, Git, logs ou esta documentacao para guardar seu valor. Publicar `fiscal-certificate-upload`, `fiscal-settings`, `fiscal-provider-status`, `fiscal-document-files`, `emitir-nfce`, `reenviar-nfce`, `consultar-nfce`, `cancelar-nfce` e as demais funcoes que usam `_shared/supabase.ts`.
5. Publicar o build no Cloudflare Pages. Entrar como admin, selecionar o `.pfx` em Configuracoes Fiscais e digitar a senha na interface segura. Nao enviar o `.txt` nem a senha por chat. Confirmar o estado `Enviado, validacao pendente` e acesso negado a outros revendedores.
6. Em homologacao, exercitar onboarding, venda repetida apos timeout, cancelamento, estoque, impressao e isolamento multiempresa. Testar backup e restauracao.

## Ainda bloqueia emissao fiscal real

- Verificar senha, prazo de validade, cadeia ICP-Brasil e CNPJ do A1 e definir quando `certificado_configurado` pode passar a verdadeiro. Hoje o arquivo apenas e enviado com seguranca e o status fica pendente.
- Obter CSC/ID da NFC-e e definir o contrato de um provedor fiscal externo ou desenvolver conector direto com a SEFAZ, conforme o modelo escolhido. O adaptador atual e generico, sem provedor real configurado. Sem retorno autorizado da SEFAZ nao ha cupom fiscal valido.
- Revisar dados tributarios por empresa/produto, reconciliar timeout/consulta/cancelamento e homologar o fluxo fiscal completo antes de producao.
- Configurar monitoramento, alerta e rotina testada de backup/restauracao. Revogar quaisquer credenciais de administracao compartilhadas anteriormente em conversas.
