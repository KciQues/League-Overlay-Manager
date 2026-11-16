# 🎮 League Overlay Manager

Aplicação para criação, personalização e transmissão de overlays profissionais para partidas de **League of Legends** no modo espectador, integrada em tempo real com as APIs locais da Riot Games e compatível com **OBS Studio**.

---

## 🚀 Como Executar

### Pré-requisitos
- **Node.js LTS** instalado no sistema.
- **League of Legends** (opcional para testes, pois a aplicação inclui **Modo de Simulação** completo).

### Passo a Passo
1. Clone o repositório, acesse a pasta raiz do projeto (onde fica o `package.json`) e instale as dependências:
   ```bash
   git clone https://github.com/KciQues/League-Overlay-Manager.git
   cd League-Overlay-Manager
   npm install
   ```

2. Inicie o servidor e a interface web:
   ```bash
   npm run dev
   ```
   * Isso inicializa o servidor de overlays em `http://localhost:3030`, o servidor de dados WebSocket em `ws://localhost:8080`, e a interface de gerenciamento em `http://localhost:5173`.

3. Ou, para rodar diretamente como aplicativo Desktop via Electron:
   ```bash
   npm run dev:electron
   ```

---

## 🖥️ URLs para o OBS Studio (Browser Sources)

Adicione uma fonte do tipo **Navegador (Browser Source)** na sua cena no OBS com resolução **1920x1080**:

| Overlay | URL | Descrição |
|---|---|---|
| **Seleção de Campeões (Pick & Ban)** | `http://localhost:3030/overlay/champselect` | Splash arts, bans no topo, nomes dos jogadores da API, coaches, placar da série |
| **In-Game HUD (Placar & Ouro)** | `http://localhost:3030/overlay/ingame` | Barra de topo com ouro total, abates, dragões e placar BoX + scoreboard inferior com 10 jogadores, itens e CS |

> **Dica OBS:** O fundo dos overlays é totalmente transparente. Posicione a camada do overlay acima da captura do jogo.

---

## 🎨 Funcionalidades de Personalização

- **Formato da Partida:** Configure se a série é **MD1 (Bo1)**, **MD3 (Bo3)** ou **MD5 (Bo5)**, além de atualizar o placar de vitórias em tempo real.
- **Times Personalizáveis:** Altere nome completo, abreviação/sigla (ex: GEN, BLG), cor primária do time, logo (URL ou SVG/PNG) e nome do coach.
- **Cores & Tipografia:** Seletor de cores para o tema (fundo, bordas, destaques) e escolha entre diversas famílias de fontes (Inter, Montserrat, Rajdhani, Oswald, Cinzel, Roboto).
- **Visibilidade de Elementos:** Ative ou desative elementos como a versão do patch, logo do torneio, nome dos coaches, indicador de vantagem de ouro (+0.4K), etc.
- **Modo Simulação:** Permite testar todo o fluxo de transmissão no OBS com dados em movimento mesmo sem estar em uma partida do LoL.
- **Dados Oficiais Riot + LiveEvents:** Nomes de invocador, campeões, itens, abates, dragões, CS unitário em tempo real (sem o arredondamento de 10 em 10 da API padrão) e eventos de tropas/barricadas são puxados localmente pelas APIs do cliente (`LCU`, `Live Client Data` e `LiveEvents` na porta `34243`).

---

## 💰 Diretivas de Funcionamento do Ouro, CS e Gold Diff por Rota

O cálculo de ouro em tempo real, CS e diferença de ouro por rota opera em camadas integradas definidas em [`gold-data.json`](gold-data.json), [`gold-economy.js`](gold-economy.js), [`live-events.js`](live-events.js), [`live-transform.js`](live-transform.js) e no leitor OCR ([`spectator-ocr.js`](spectator-ocr.js) / [`spectator-ocr.ps1`](spectator-ocr.ps1)):

### 1. Economia Base (`gold-data.json` + `/allgamedata` + `LiveEvents`)
- **Ouro inicial e passivo:** `500g` iniciais em Summoner's Rift (`CLASSIC`) com ouro ambiente de `2.04 g/s` a partir de `65s` (ou `1400g` + `5.5 g/s` a partir de `60s` no `ARAM`).
- **Tropas, monstros e sentinelas por timestamp (`x = gameTime`):**
  - Quando o socket `LiveEvents` (`127.0.0.1:34243`) está conectado, cada evento `OnKill` consulta `gold-data.json`: Melee (`20g`), Ranged (`14g`), Siege/Super (`50 + Math.floor((x - 30) / 90)`), monstros da selva (incluindo splits de Krugs/Raptors/Wolves e Aronguejo escalando de `55g` a `121g` pelo nível médio), sentinelas (`10g`–`30g` + assist de revelação `100%`) e invocações (`2g`–`50g`).
  - Sem `LiveEvents` ativo, o servidor estima o ouro de CS de forma ponderada pelas fases de wave configuradas em `gold-data.json`.
- **Estruturas, objetivos épicos e recompensas (Season 2026):**
  - Barricadas permanentes em torres Outer (`120g`, decaindo `-10g/min` a partir de `11:00` até `80g`), Inner e Inibidor (`120g` fixos), ouro global de torres (`50/25/25/50g`) e bônus de First Turret (`+300g`).
  - Dragão Elemental (`25g`), Dragão Ancião (`100g + 150g/jogador`), Vastilarvas (`20g + 10g/jogador`), Arauto (`100g`), Barão (`100g + 150g/jogador`), First Blood (`+100g`), nível da vítima no abate (`300g`–`420g`) com acúmulo/desvalorização dinâmica de bounty.
  - Quest de Suporte (`400 + 800 = 1200g` + GP10 de `0.3 / 0.5 / 0.9 g/s`) e Bot Role Quest (7º slot com `+300g`, `+2g` por tropa e `+40g` por takedown).

### 2. Leitura OCR do Placar do Espectador (Prioridade quando visível)
- No Windows, o `SpectatorOcrReader` lê a região central do placar inferior do cliente do League of Legends usando `Windows.Media.Ocr` quando o placar está aberto na aba **Gold** (tecla padrão `X`):
  - **Ouro individual e diferença por rota:** extrai o valor total ganho **entre parênteses** `atual(total)` de cada campeão nas duas equipes e calcula a diferença da mesma rota sempre como **`maior - menor`** (`Math.max(blueGold, redGold) - Math.min(blueGold, redGold)`), definindo o líder (`blue`, `red` ou `even`), atualizando `goldSource = 'ocr'`, os totais de equipe e `laneDiffs`.
  - **Contagem de CS:** extrai os valores individuais de CS das 10 linhas e aplica sobre `player.creepScore` (`csSource = 'ocr'`).
  - **Proteção contra ruído e fallback automático:** picos/quedas isolados de um único frame são filtrados (mudanças de replay são aceitas após duas leituras consecutivas coerentes). Se o painel de Gold ficar oculto por mais de `10s`, o servidor retorna automaticamente aos valores do `LiveEvents` + `gold-data.json` / estimativa (`goldSource = 'live_events' | 'estimated'`).

---

## ⚙️ Configuração do LiveEvents (Porta 34243)

Para que o servidor receba os abates exatos de tropas, monstros da selva, sentinelas e barricadas em tempo real:

1. Abra a pasta de configuração do League of Legends (geralmente `C:\Riot Games\League of Legends\Config\`).
2. Edite o arquivo `game.cfg` e adicione ao final:
   ```ini
   [LiveEvents]
   Enable=1
   Port=34243
   ```
3. Copie o arquivo `LiveEvents.ini` da raiz deste projeto para a mesma pasta `Config\` do League of Legends.
4. No modo espectador, para usar também a leitura via OCR de CS e ouro entre parênteses, mantenha o placar inferior visível na aba **Gold** (tecla `X`); caso esteja oculto, o servidor continua calculando o ouro pelos eventos do `LiveEvents` e da API `/liveclientdata/allgamedata`.
