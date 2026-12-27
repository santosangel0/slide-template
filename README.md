# Apresentação com controle pelo celular

Slides em Quarto (revealjs) e uma página estática que transforma o celular em controle: avança slides, mostra o roteiro e o cronômetro, aponta com um laser e grava ensaios. Tudo fica no GitHub Pages, sem servidor próprio. Feito para Chrome no notebook e Chrome para Android.

## Usar

1. Abra a apresentação no notebook. O QR code e o código da sessão aparecem no canto da tela.
2. Leia o QR code com a câmera do celular; ele conecta sozinho. Outra opção é abrir `controle.html` no mesmo endereço e digitar o código.
3. O painel some da tela quando o celular conecta. A tecla **C** mostra ou esconde.

Pareie antes de projetar: enquanto nenhum celular conectou, qualquer pessoa que leia o QR code pode assumir o controle.

O laser tem dois modos, escolhidos em dois botões acima da área de toque:

- **Apontar:** arraste o dedo para mover o ponto. Ele some quando você solta.
- **Mouse:** o ponto interage com o slide, como o mouse do notebook. Arraste sobre um gráfico para ver as informações; ao soltar, o ponto fica no lugar. Um toque rápido clica onde o ponto está, por exemplo na legenda. Para esconder o ponto, volte para **Apontar** ou mude de slide. Arrastar para dar zoom em um gráfico continua só pelo mouse do notebook.

## Editar

- **Slides:** `index.qmd`.
- **Roteiro:** `roteiro/slide-NN.md`, em texto simples. O slide de título conta como 1, e a numeração segue a ordem dos slides. Se você inserir ou mover um slide, renomeie os arquivos.

- **Gráficos:** os blocos de R em `index.qmd` rodam só no seu computador (pacotes `highcharter`, `knitr` e `rmarkdown`). O resultado fica em `_freeze/`, e o GitHub publica a partir dele, sem precisar de R. Depois de **qualquer** mudança em `index.qmd`, rode `quarto render` e inclua `_freeze/` no commit; senão, a publicação falha.

O Highcharts é gratuito para uso pessoal e não comercial. Para uso comercial, confira a [licença](https://www.highcharts.com/license).

Para ver no computador (Node 20+ e Quarto 1.8):

```powershell
node scripts/gerar-roteiro.mjs
```

```powershell
quarto preview
```

## Configurar (uma vez)

Os passos 1 e 2 bastam para apresentar. Os demais servem ao modo ensaio.

### 1. Criar o repositório e publicar

Crie um repositório vazio no GitHub. O GitHub Pages gratuito exige repositório **público**, então slides e roteiros aprovados ficam visíveis para qualquer pessoa. Nesta pasta:

```powershell
git init -b main
```

```powershell
git add -A
```

```powershell
git commit -m "Primeira versão"
```

```powershell
git remote add origin https://github.com/USUARIO/REPOSITORIO.git
```

```powershell
git push -u origin main
```

O workflow **Publicar** roda a cada push na `main` e cria a branch `gh-pages`. Acompanhe na aba **Actions**.

### 2. Ativar o GitHub Pages

Depois que o workflow terminar pela primeira vez: **Settings → Pages → Source: Deploy from a branch → `gh-pages` / `(root)`**. O endereço será `https://USUARIO.github.io/REPOSITORIO/`.

### 3. Ativar a Google Drive API e criar o cliente OAuth

No [Google Cloud Console](https://console.cloud.google.com/):

1. Crie um projeto e ative a **Google Drive API**.
2. Configure a tela de consentimento OAuth. Enquanto o app estiver em teste, adicione sua conta como usuário de teste.
3. Crie uma credencial **ID do cliente OAuth**, do tipo **Aplicativo da Web**.
4. Em **Origens JavaScript autorizadas**, coloque `https://USUARIO.github.io`, sem o caminho do repositório e sem barra no fim.
5. Copie o ID do cliente. Ele não é secreto. A chave secreta do cliente não é usada.

### 4. Criar o token do GitHub

Em **Settings → Developer settings → Fine-grained tokens**:

- **Repository access:** só este repositório
- **Permissions → Contents:** Read and write
- Defina uma validade curta

### 5. Obter a chave da Groq

Crie em [console.groq.com/keys](https://console.groq.com/keys).

### 6. Preencher no celular

Em `controle.html`, toque em **Configurar chaves do ensaio** e cole o ID do cliente, a chave da Groq e o token. O repositório já vem preenchido.

### 7. Testar o fluxo completo

Com a apresentação aberta no notebook e o Chrome para Android no celular:

- [ ] Parear pelo QR code, avançar, voltar e conferir o número do slide
- [ ] Iniciar e pausar o cronômetro; os dois mostram o mesmo tempo
- [ ] Arrastar no touchpad; o ponto acompanha o dedo
- [ ] No modo **Mouse**, arrastar sobre um gráfico e tocar na legenda
- [ ] Deixar o celular parado por alguns minutos; a tela continua acesa
- [ ] Em **Ensaiar**, entrar no Google, gravar e parar
- [ ] Conferir `slide-NN.webm` e `slide-NN.txt` no Drive, em `apresentacao-ensaios/AAAA-MM-DD/`
- [ ] Corrigir a transcrição e aprovar; o commit aparece no repositório
- [ ] Quando o workflow terminar, tocar em **Recarregar roteiro**

## Como o ensaio funciona

- Mudar de slide encerra a gravação em curso e a guarda no slide em que começou.
- Se o Drive ou a Groq falhar, **Tentar de novo** repete só o que falta. O áudio fica na memória da página até lá: não feche a aba.
- Regravar um slide no mesmo dia substitui os arquivos no Drive, que guarda a versão anterior por um tempo.
- `slide-NN.txt` é a transcrição original. O texto corrigido vai para `roteiro/slide-NN.md` ao aprovar.
- O login do Google dura cerca de 1 hora.

## Limites

- **Groq:** usa `whisper-large-v3`, com até 25 MB por arquivo no plano gratuito (mais de 1 hora e meia no formato gravado aqui). As cotas da sua conta estão em [console.groq.com/settings/limits](https://console.groq.com/settings/limits).
- **Rede:** o pareamento depende do broker público do PeerJS. Redes corporativas ou de eventos podem bloquear a conexão entre os aparelhos; teste no local ou use o celular como roteador.

## Segurança

- Chaves e tokens ficam só no `localStorage` do celular. O áudio nunca entra no repositório.
- O `localStorage` vale para todo o domínio `USUARIO.github.io`: qualquer outro site seu publicado ali consegue ler essas chaves. Não publique código de terceiros no mesmo usuário.
- Se perder o celular, revogue o token do GitHub e a chave da Groq.
