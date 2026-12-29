# CoreFlow PDV

Sistema SaaS premium para revendedores e pequenos varejos, criado para a Strategic Core Systems.

## Stack

- React + Vite para o frontend
- Supabase Auth, Postgres, Storage, RLS e Edge Functions
- Cloudflare Pages para deploy do frontend
- API fiscal externa via Edge Functions para NFC-e modelo 65

## Rodando localmente

```bash
npm install
npm run dev
```

## Programa Windows

Gere o instalador com `npm run desktop:dist`. O arquivo fica em `release/`.
O programa abre o CoreFlow publicado em `https://coreflow-pdv.pages.dev/` e requer
internet. Em **Configuracoes Gerais > Impressora deste caixa**, escolha a impressora
e a largura da bobina. O botao **Imprimir** e a opcao de imprimir apos a venda
enviam o comprovante diretamente para a impressora selecionada, sem previa do
Chrome. Sem escolha explicita, o programa procura a `MP-5100 TH` e nao envia
para outra impressora por engano. No navegador, a impressao continua usando a
janela normal do sistema.

O instalador atual nao e assinado digitalmente. A impressao confirma apenas o
envio ao driver; valide o resultado fisico na impressora. Esse comprovante nao
substitui o DANFE-NFC-e autorizado pela SEFAZ.

## Entrada de NF-e

Em **Entrada de Notas**, o operador pode escolher entre importar um XML/PDF local
ou consultar as NF-e recebidas na Focus. A consulta permite listar notas do CNPJ
da empresa e procurar uma chave de 44 digitos. Para trazer itens, a NF-e precisa
estar autorizada e com XML completo disponivel. A consulta nao registra
manifestacao do destinatario. O administrador salva o token de producao da Focus
em **Configuracoes Fiscais > Emissor e integracao**; esse token de recebimento nao
libera a emissao de NFC-e em producao. A conta Focus precisa ter o servico de
recebimento de NF-e habilitado. Antes de confirmar a entrada, confira se a nota
nao foi lancada anteriormente: o fluxo de estoque atual nao e idempotente.

Configure o arquivo `.env` com as variáveis públicas do Supabase:

```bash
VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sua-chave-publica
```

Nunca coloque `service_role`, certificado A1, senha, CSC/token NFC-e ou chave da API fiscal no frontend.

## Deploy Cloudflare Pages

Conforme a documentação atual do Cloudflare Pages para Vite, use:

- Build command: `npm run build`
- Build output directory: `dist`

## Supabase

1. Aplique a migração em `supabase/migrations/20260511120000_coreflow_schema.sql`.
2. Crie o bucket privado `documentos-fiscais` ou aplique o SQL da migração.
3. Configure secrets das Edge Functions:

```bash
supabase secrets set FISCAL_API_URL=https://api-fiscal.example.com
supabase secrets set FISCAL_API_KEY=...
supabase secrets set FISCAL_PROVIDER_NAME=generic
```

Secrets opcionais para adaptar o contrato ao provedor escolhido:

```bash
supabase secrets set FISCAL_API_AUTH_HEADER=Authorization
supabase secrets set FISCAL_API_AUTH_SCHEME=Bearer
supabase secrets set FISCAL_API_EMITIR_PATH=/nfce/emitir
supabase secrets set FISCAL_API_CANCELAR_PATH=/nfce/cancelar
supabase secrets set FISCAL_API_CONSULTAR_PATH=/nfce/consultar
supabase secrets set FISCAL_API_TIMEOUT_MS=30000
supabase secrets set FISCAL_API_HEALTH_PATH=/health
```

4. Faça deploy das funções:

```bash
supabase functions deploy emitir-nfce
supabase functions deploy cancelar-nfce
supabase functions deploy consultar-nfce
supabase functions deploy reenviar-nfce
supabase functions deploy fiscal-provider-status
supabase functions deploy fiscal-document-files
```

As funções entregues são uma base segura e idempotente para integrar a API fiscal externa real. Elas não geram cupom fiscal falso e não expõem segredos no cliente.
