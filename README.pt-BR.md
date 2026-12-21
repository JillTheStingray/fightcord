# Fightcord

[Site](https://fightcord.pages.dev/pt/) · [English](README.md) · **Português (Brasil)** · [Español](README.es.md)

**O Fightcade com a cara e o jeito do Discord**, mais um monte de ferramentas para quem joga
competitivo. Um instalador, nenhum outro download, tudo rodando dentro do app do Fightcade no seu PC.

![Um canal do Fightcade com o Fightcord: barra de canais, chat e lista de membros estilo Discord](docs/screenshots/channel.png)

> O Fightcord é um mod feito por fãs, que roda só no seu computador. Ele **não** é feito pelo
> Fightcade nem pelo Discord, nem tem ligação ou aval deles.

> **🤖 Vibe-coded.** Tudo aqui (o mod, o instalador, o site, este README) é feito descrevendo o que
> deve fazer para um assistente de programação com IA (Claude Code), que escreve o código. Tudo é
> conferido com testes automáticos e usado no Fightcade antes de cada versão, e o código é aberto,
> então você pode ler cada linha.

## Download

Baixe o **`FightcordSetup.exe`** na [versão mais recente](https://github.com/JillTheStingray/fightcord/releases/latest),
feche o Fightcade, rode o instalador e clique em **Instalar**. Pronto: abra o Fightcade e uma tela
de boas-vindas curta te guia pelo resto.

<img src="docs/screenshots/welcome.png" alt="A tela de boas-vindas: escolha um tema e uma cor de destaque" width="720">

- Windows 10 / 11, o app normal do Fightcade 2. Não precisa de administrador.
- O instalador encontra o Fightcade sozinho (Documentos, OneDrive, `C:\Fightcade`, ou um Fightcade
  aberto); se não, clique em Procurar.
- Ainda não tem o Fightcade? Clique em **Baixar Fightcade**: o instalador baixa o instalador do
  próprio Fightcade do fightcade.com, abre, e encontra o Fightcade quando ele fechar.
- **"O Windows protegeu o computador"?** O instalador não tem assinatura digital (certificados
  custam caro), então o SmartScreen avisa na primeira vez: **Mais informações → Executar assim mesmo**.
  Alguns antivírus também desconfiam de instaladores novos sem assinatura: o Malwarebytes, por
  exemplo, pode colocá-lo em quarentena como "MachineLearning/Anomalous", que é um palpite de IA e
  não uma ameaça conhecida. Se confiar, restaure-o da quarentena, ou compile você mesmo a partir
  deste repositório (veja abaixo).
- **As atualizações** acontecem dentro do Fightcade: quando você abre, o Fightcord confere as versões
  deste repositório e instala a nova antes de carregar (conferida por checksum). Você nunca precisa
  voltar aqui nem rodar o instalador de novo. Se o Fightcade fica aberto por dias, um botão verde na
  barra da esquerda oferece reiniciar quando a atualização está pronta, e Configurações → Atualizações
  mostra as novidades.
- **Desinstalar:** rode o instalador de novo → Desinstalar. Suas configurações ficam guardadas numa
  pasta de backup.

### Linux (beta)

O Fightcade para Linux (o tarball oficial) roda o mesmo app Electron, então o Fightcord funciona lá
também. O suporte a Linux foi contribuído por [lordra9-svg](https://github.com/lordra9-svg) e é novo:
se algo não funcionar, [abra uma issue](https://github.com/JillTheStingray/fightcord/issues). Baixe
**`fightcord-<versão>-linux.tar.gz`** da [última versão](https://github.com/JillTheStingray/fightcord/releases/latest), feche o Fightcade e rode:

```sh
tar xzf fightcord-<versão>-linux.tar.gz
cd fightcord-<versão>-linux
./install.sh --install
```

Desinstalar: `./install.sh --uninstall`. O Flatpak ainda não aceita mods, e as metas de 3rd Strike e
os nomes na imagem do jogo só funcionam no Windows por enquanto. Detalhes em [docs/LINUX.md](docs/LINUX.md).

## O que você ganha

**O visual**
- **Novo na 4.0: um painel da partida ao lado do chat.** Você e os sets da noite, Encontrar partida, suas metas,
  as partidas ao vivo e um card de scout à direita de cada canal de jogo; depois de um set, o resultado com
  Revanche em cima. Ctrl+K acha qualquer jogo, jogador, mensagem, lobby ou configuração, e Ctrl+/ lista os atalhos.
  Um visual próprio mais marcado, com o novo visual Arena. Configurações → Aparência → Layout ainda tem 3.0 e Clássico.
- **Novo na 4.0: trials de combo para o 3rd Strike.** Na aba Trials do hub do jogo: monte um combo com os golpes do
  seu personagem ou grave-o, treine no modo de treino do Fightcade com os passos na tela (os dois personagens são
  escolhidos para você) e veja por que uma tentativa caiu (cedo, tarde, errou, outro golpe). “Mostrar” faz o combo
  uma vez antes. Compartilhe os seus na lista da Comunidade.
- **Novo na 3.0: um layout como o Discord de hoje.** Uma barra de título que mostra onde você está, seu
  próprio painel no canto inferior esquerdo (chat de voz, música, configurações), um chat mais espaçoso,
  três densidades e animações mais suaves (Completo / Sutil / Desligado). Configurações → Aparência →
  Layout traz o Clássico de volta.
- Um tema estilo Discord: Escuro, Ash, Onyx, Cinza clássico ou FightCord Neon, qualquer cor de destaque,
  sua própria imagem ou GIF atrás da janela inteira (o texto continua legível), ou suas próprias cores no editor de tema.
- Barra de canais, lista de membros (agrupada por rank, com ping, avisos de Wi-Fi/VPN e posição no
  ranking), cartões ao passar o mouse, painel de perfil e menu do botão direito, tudo estilo Discord.
- A aba de busca vira uma página Descobrir feita para você: seus jogos com seu rank e ELO, amigos
  jogando agora, rivais livres para jogar, partidas ao vivo, os eventos da semana, categorias, busca
  instantânea e páginas de jogo.
- Uma nova tela de login: arte dos jogos atrás de um cartão elegante, o mascote do FightCord e um
  bem-vindo de volta com seu rank e sua última sessão.
- Seu estilo no emulador: a barra com os nomes e o placar nas suas partidas na cor do seu tema, e doze
  fontes para escolher (pixel, fliperama, esports, ...), cada uma com prévia.
- Um visualizador de música atrás do chat: barras, uma onda ou um anel pulsante que se movem com a sua
  música de fundo e batem forte a cada bumbo.
- Um lobby mais calmo: a lista de membros à esquerda, uma linha por jogador, um só botão de Filtro, e o
  retrospecto da noite com suas metas numa faixa na barra de cima.
- O ranking do jogo, replays para assistir, eventos e perfis de jogadores dentro do Fightcade, além de uma
  tela de VS com a arte do jogo, personagens no seu status do Discord e notas de confronto por personagem.
- Um guia de confrontos (3rd Strike, Vampire Savior, Alpha 3, Super Turbo, Garou): como vencer o personagem
  do seu oponente na tela de VS, e os pontos fortes, pontos fracos e confrontos difíceis de cada personagem
  nas suas notas de confronto, com o ícone dele. Baseado na SuperCombo Wiki.
- Amigos e DMs (3.6): pedidos de amizade entre jogadores do Fightcord e, depois, DMs que guardam o histórico
  (com imagens e GIFs), chamadas de voz e Desafiar direto da DM. Solicitações de mensagem para todo o resto.
  Use o mesmo Fightcord em vários PCs com um código de vínculo (seus amigos não precisam te adicionar de novo).
- Visuais num clique: CRT de fliperama, 3rd Strike e Neon Tokyo mudam juntos as cores, a fonte, o fundo e
  a fonte do emulador.
- Chat: menções, horários, prévias de links, ir para o presente, atalhos `:emoji:`, estilos de fonte
  e tradução automática das mensagens recebidas.

| | |
|---|---|
| ![A página Descobrir: seus jogos e partidas ao vivo para assistir](docs/screenshots/discover.png) | ![Configurações: perfis e todos os módulos numa tela](docs/screenshots/settings.png) |
| ![Descobrir feito para você: amigos jogando, rivais online, partidas ao vivo](docs/screenshots/discover-foryou.png) | ![A tela de login: o mascote e um bem-vindo de volta](docs/screenshots/login.png) |

**Para quem joga competitivo**
- **Ficha do oponente:** rank, ELO, chances de vitória e o confronto direto de vocês, assim que ele
  te desafia. O ELO é exato para apoiadores do Fightcade no Patreon (o Fightcade só manda para eles)
  e estimado pelo rank e pela posição no ranking para todo o resto. Ela também avisa quando alguém
  costuma abandonar sets ranked.
- **Filtros de desafio:** avisam ou recusam desafios automaticamente por ping, Wi-Fi / VPN, país,
  formato do set, rank, jogadores que você nunca enfrentou, ou uma lista de bloqueio.
- **Achar partida:** um botão mostra quem está livre agora perto do seu rank, com ping bom, novo
  para você ou equilibrado no confronto direto, com suas chances e um botão Desafiar.
- **Telas de partida, estilo arcade (3.1):** uma tela de VS com os dois personagens, seus mais usados e um comparativo de rank, ELO, confronto direto e suas chances; VOCÊ VENCEU! / VOCÊ PERDEU! com o set jogo a jogo e seu ELO e barra de rank se mexendo; o placar da noite no topo do canal.
- **Estatísticas:** seu histórico, confrontos diretos, sequências e um cartão para compartilhar.
- **Histórico de rank e ELO:** um gráfico do seu rank ao longo do tempo em cada jogo, com
  comemoração quando você sobe.
- **Metas de treino:** "vencer 5 sets", "derrotar 3 rank A", "jogar uma hora"… acompanhadas ao vivo,
  com resumo da sessão.
- **Análise de partidas:** taxa de vitória por rank do oponente, ping, hora do dia e formato do set,
  mais um alerta de tilt.

| | |
|---|---|
| ![Um desafio recebido com a ficha do oponente: ELO, chances, confronto direto](docs/screenshots/scout.png) | ![Metas de treino ao lado do placar da noite](docs/screenshots/goals.png) |
| ![Histórico de rank e ELO](docs/screenshots/progress.png) | ![Análise de partidas](docs/screenshots/analytics.png) |

**Lobbies privados** (novo na 2.14, turbinado na 3.0)
- Seu próprio **lobby só com convite, como um servidor do Discord**: o **+** embaixo dos seus canais
  de jogo cria um ou entra em um com um código de convite. Só entra quem tem o código e o Fightcord.
- Um **chat que guarda o histórico**, uma **lista de membros** (online, ausente, numa partida, na voz)
  com **Desafiar** (o Fightcord leva vocês dois para o canal do jogo do lobby) e uma **sala de voz** para até 8.
- O dono pode renomear o lobby, trocar o jogo, criar um código de convite novo ou remover alguém (todos
  os outros recebem uma chave nova, então essa pessoa não consegue ler nada novo).
- **Novo na 3.0:**
  - **O visual do seu lobby:** uma imagem ou emoji, um banner e uma cor, uma descrição e uma mensagem de
    boas-vindas que os novos membros veem uma vez.
  - **Moderadores** que podem remover, silenciar e renomear membros, fixar mensagens e marcar eventos.
  - **Reações, respostas e mensagens fixadas**: passe o mouse numa mensagem para ver a barra.
  - **Eventos** com Vou / Não vou poder e um lembrete antes de começar.
  - **Um ranking:** sets entre membros no jogo do lobby contam sozinhos, e o primeiro vira o Rei do lobby.

![Um lobby privado: canais e a sala de voz à esquerda, o chat e a lista de membros](docs/screenshots/lobby.png)

**Social**
- **Lista de amigos** com avisos de online / partida e botão Assistir, mais **notas e etiquetas de
  jogadores**.
- **Feed do lobby:** entradas, partidas para assistir, zebras e sequências de vitórias em cada canal.
- **Lembretes de eventos:** um aviso antes dos torneios do Fightcade dos seus jogos começarem (ou de
  qualquer evento em que você tocar o sininho), com um botão para abrir o canal.
- **Status no Discord:** mostra seu jogo, oponente e o tempo de partida no seu perfil do Discord.
- **Lobbies privados**, como um servidor do Discord: só com convite, com um chat que guarda o histórico, lista de membros com Desafiar, uma sala de voz para até 8 e, desde a 3.0, imagem e banner, moderadores, reações, respostas, mensagens fixadas, eventos e um ranking.
- **Imagens, GIFs, clipes e áudios no chat** para quem usa o Fightcord: cole, solte ou clique no +, e eles esperam como blocos na caixa de mensagem, como no Discord (marcar como spoiler, renomear, remover; Enter envia). Favorite GIFs e envie de novo pelo botão GIF.
- **Mensagens com várias linhas:** Shift+Enter abre uma caixa de mensagem maior, enviada como uma só mensagem que todo mundo vê.
- **Boas-vindas a novos jogadores com Fightcord:** uma linha no seu chat quando alguém no seu canal acabou de instalar.

> **No Fightcord 2.18 ou anterior?** As atualizações automáticas pararam no fim de outubro de 2026 (uma mudança do lado do GitHub). Baixe e rode o [FightcordSetup.exe](https://github.com/JillTheStingray/fightcord/releases/latest/download/FightcordSetup.exe) uma vez; a partir da 2.19 as atualizações voltam a chegar sozinhas.
- **Perfis** para quem usa o Fightcord (status, Sobre mim, banner, emblemas) em cartões de perfil no estilo do Discord (3.2: banner com a arte do jogo, status num balão, caixa Mensagem para @nome), uma lista de membros com o status de cada jogador abaixo do nome, busca, grupos que recolhem e desafio com um clique, e códigos para compartilhar sua configuração.
- **Música** no lobby (traga sua própria faixa; nenhuma vem incluída).

**Para streamers**
- **Modo streamer:** Ctrl+Shift+H borra nomes, avatares e o chat dos outros jogadores na tela,
  coloca os desafios numa fila (um por vez, nenhum durante a partida) e silencia avisos com nomes.
- **Overlay do OBS:** um placar (você vs seu oponente, ranks, o placar e o saldo da noite) para
  adicionar no OBS como fonte de Navegador.

| | |
|---|---|
| ![Achar partida: jogadores livres perto do seu rank, com chances e um botão Desafiar](docs/screenshots/findmatch.png) | ![Modo streamer: outros jogadores borrados, desafios numa fila](docs/screenshots/streamer.png) |

<img src="docs/screenshots/feed.png" alt="O feed do lobby: zebras, sequências e partidas para assistir" width="720">

<sub>As capturas usam jogadores e conversas inventados (e mostram a versão em inglês).</sub>

O Fightcord (e o instalador) fala **inglês, português do Brasil e espanhol**. Ele segue o idioma do
Windows, ou escolha um em Configurações → Meu Fightcord → Idioma.

Tudo pode ser ligado ou desligado: **Ctrl+,** abre a janela de configurações (na 3.3, uma janela flutuante sobre o Fightcade; ou digite `/fightcord`, e
`/help` lista todos os comandos do chat). Os perfis **Leve / Completo / Competitivo** trocam grupos
inteiros de uma vez.

## Privacidade

O Fightcord não tem servidor nem coleta de dados. Ele só conversa com:

| O quê | Onde | Quando |
|---|---|---|
| Dados de jogadores, resultados, rankings | A própria API do Fightcade (`web.fightcade.com`) | fichas, estatísticas, o feed, histórico de rank; os mesmos pedidos que o Fightcade faz |
| Tradução do chat | Google Tradutor (`translate.googleapis.com`) | mensagens recebidas que não estão no seu idioma, enquanto o tradutor está ligado (Configurações → Chat) |
| Prévias de links | YouTube / X / Streamable / Twitch | quando um link deles aparece no chat |
| Avatares, uma fonte | Gravatar, Google Fonts | como o Fightcade faz |
| Atualizações | este repositório no GitHub | uma vez por dia |
| Status no Discord | o app do Discord no seu PC | enquanto o status no Discord está ligado |
| Overlay do OBS | uma página em `127.0.0.1` que só este PC abre | enquanto o overlay está ligado (Configurações → Modo streamer) |
| "Quem tem o Fightcord" | relays Nostr públicos e gratuitos (`relay.damus.io`, `nos.lol`, `relay.primal.net`) | enquanto o Fightcade está aberto, a menos que você desligue "Mostrar que eu uso o Fightcord": seu nome no Fightcade, com hash, e se o chat de voz está ligado, a cada poucos minutos; os relays repassam ao vivo e não guardam; com "Compartilhar meu perfil" ligado (o padrão), também seu status, Sobre mim, jogo do banner e emblemas quando outro jogador com Fightcord pedir; na primeira semana depois de instalar, também que você é novo no Fightcord ("Contar aos jogadores com Fightcord que sou novo" desliga isso) |
| Chat de voz | os mesmos relays para o aperto de mão criptografado, depois direto o PC do seu oponente (STUN: Google / Cloudflare para achar o caminho) | só durante um set, só quando os dois entraram |
| Contagem de jogadores | relays Nostr públicos e gratuitos (`relay.primal.net`, `nostr.mom`, `offchain.pub`, `nos.lol`, `relay.damus.io`) | a cada poucos dias enquanto o Fightcade está aberto, a menos que você desligue "Me contar" ou "Mostrar que uso o Fightcord": uma marca anônima que os relays guardam (uma chave feita só para isso, que não pode ser ligada ao seu nome nem ao seu ID do Fightcord, e a hora); uma nova substitui a antiga. Ler a contagem baixa as marcas de todos |
| Trials de combo da comunidade | relays Nostr públicos e gratuitos (`relay.primal.net`, `nostr.mom`, `offchain.pub`, `nos.lol`, `relay.damus.io`) | quando você abre a aba Trials: a lista é baixada. Quando você compartilha um trial: o trial e seu nome no Fightcade, assinados com uma chave feita a partir do segredo do seu ID do Fightcord (não o próprio ID), guardados pelos relays até você tirá-lo. Quando você completa o trial de alguém com "Mostrar que uso o Fightcord" ligado: uma marca anônima, com o mesmo tipo de chave da contagem de jogadores |
| Lobbies privados | relays Nostr públicos e gratuitos (`nos.lol`, `relay.primal.net`, `nostr.mom`, `offchain.pub`, `relay.damus.io`) | para os lobbies em que você está, enquanto o Fightcade está aberto: mensagens, entradas, sinais de "online", as imagens e configurações do lobby e os resultados de sets entre membros (para o ranking), tudo criptografado com uma chave que só existe no código de convite. Os relays guardam as mensagens criptografadas para você ver o que perdeu, mas não conseguem lê-las. A sala de voz vai direto entre os PCs dos jogadores, como o chat de voz |
| Imagens no chat | envio: servidores de imagens gratuitos do Nostr (Blossom: `blossom.primal.net`, `nostr.download`, `cdn.nostrcheck.me`, `blossom.yakihonne.com`, `blossom.band`), cada envio assinado com uma chave descartável nova e copiado para um segundo servidor; `catbox.moe`, ou `uguu.se` (lá os arquivos são apagados depois de 3 horas), só quando nenhum deles aceita; exibição: esses servidores, catbox, uguu, imgur, KLIPY, Tenor, Giphy, Discord; busca de GIFs: `api.klipy.com` (`tenor.com` se o KLIPY não responder) | o que você digita na busca do botão GIF vai para o KLIPY (ou o Tenor) quando você para de digitar, com um id aleatório desta instalação que o KLIPY pede; uma imagem só é enviada quando você aperta Enter para mandá-la (pública para quem tiver o link); imagens desses sites carregam quando aparecem no chat (ou quando você clica nelas, com "Desfocar até clicar") |
| Ícones dos personagens | a SuperCombo Wiki (`wiki.supercombo.gg`) | quando a tela de VS, uma nota de confronto ou a Análise mostra um personagem (as imagens são carregadas, nada é enviado) |
| Amigos e DMs | os mesmos relays públicos e gratuitos do Nostr dos lobbies privados | enquanto o Fightcade roda: pedidos de amizade, DMs e sinais de chamada com os amigos e jogadores com quem você fala, criptografados para que só vocês dois possam ler (os relays guardam as DMs criptografadas para você ver o que perdeu). Seu ID do Fightcord (uma chave criada no seu PC) vai junto com "Mostrar que uso o Fightcord", para outros poderem te mandar um pedido. As chamadas vão direto entre os dois PCs |

Configurações, notas, amigos e histórico de partidas ficam na pasta do Fightcord no seu PC
(`<Fightcade>\fc2-electron\resources\app\inject\fightcord\`). Configurações → Backup e restauração
salva tudo num arquivo.

## Jogo limpo

O Fightcord só muda o que você vê e clica no app do Fightcade. Ele nunca mexe no emulador, na
memória do jogo, nos comandos ou no netcode, e nunca joga partidas nem envia, aceita ou recusa
desafios sozinho: os filtros de desafio só recusam os desafios que você mandou recusar.

## Perguntas frequentes

**Algo quebrou depois de uma atualização do Fightcade.** Segure **Shift** enquanto o Fightcade abre
para iniciá-lo sem o Fightcord (modo seguro), depois veja Configurações → Diagnóstico, ou abra uma
issue com o texto de "Copiar informações de depuração".

**Posso usar só uma parte?** Sim: Configurações → Meu Fightcord liga e desliga módulos individuais,
ou escolha o perfil Leve.

**Achei um erro de tradução.** As traduções são novas — abra uma issue ou um pull request em
`src/i18n-pt.js` (o app) ou `installer/i18n.json` (o instalador).

## Compilar você mesmo

Veja a seção [Building it yourself](README.md#building-it-yourself) no README em inglês: Windows,
Node.js 18+ e PowerShell, depois `powershell -ExecutionPolicy Bypass -File build.ps1`.

## Licença

[MIT](LICENSE). Fightcade, Discord e os jogos mostrados no Fightcade pertencem aos seus donos.

As telas de partida usam a fonte Anton (SIL Open Font License 1.1, [licenses/OFL-Anton.txt](licenses/OFL-Anton.txt)).
