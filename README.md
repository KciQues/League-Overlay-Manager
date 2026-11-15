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
- **Dados Oficiais Riot:** Nomes de invocador, campeões, ouro, abates, dragões e itens são puxados diretamente das APIs locais do jogo (`LCU` e `Live Client Data`).
