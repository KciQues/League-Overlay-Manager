import React from 'react';
import { useGameStore, useConfigStore } from '../stores';

interface DashboardProps {
  onNavigate: (tab: 'dashboard' | 'editor' | 'config' | 'overlays') => void;
  isSimulating: boolean;
  onToggleSimulation: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  onNavigate,
  isSimulating,
  onToggleSimulation,
}) => {
  const { phase, connection, inGame, champSelect } = useGameStore();
  const { getActiveOverlay } = useConfigStore();
  const activeOverlay = getActiveOverlay();

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    alert('URL copiada para a área de transferência!');
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-6 bg-gradient-to-r from-blue-900/30 via-purple-900/20 to-pink-900/20 border border-gray-700/50 rounded-2xl">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-wide">
            League Spectator Overlay Hub
          </h2>
          <p className="text-sm text-gray-400 mt-1">
            Conectado às APIs locais da Riot Games e pronto para transmitir no OBS Studio.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={onToggleSimulation}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all shadow-md ${
              isSimulating
                ? 'bg-amber-500 hover:bg-amber-600 text-black shadow-amber-500/20'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/20'
            }`}
          >
            {isSimulating ? '⏹ Parar Simulação' : '▶ Modo Simulação (Sem Jogo)'}
          </button>
          <button
            onClick={() => onNavigate('editor')}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-semibold transition-all shadow-md shadow-indigo-600/20"
          >
            🎨 Personalizar Overlays
          </button>
        </div>
      </div>

      {/* Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-gray-900/60 border border-gray-800">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">Status LCU (Draft)</p>
          <div className="flex items-center gap-2 mt-2">
            <span
              className={`h-3 w-3 rounded-full ${
                connection.lcuConnected || isSimulating ? 'bg-green-400 shadow-[0_0_8px_#4ade80]' : 'bg-red-500'
              }`}
            />
            <span className="text-lg font-bold text-white">
              {isSimulating ? 'Simulado' : connection.lcuConnected ? 'Conectado' : 'Aguardando LoL'}
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">Champion Select & Bans</p>
        </div>

        <div className="p-5 rounded-2xl bg-gray-900/60 border border-gray-800">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">Live Client Data</p>
          <div className="flex items-center gap-2 mt-2">
            <span
              className={`h-3 w-3 rounded-full ${
                connection.liveClientConnected || isSimulating ? 'bg-green-400 shadow-[0_0_8px_#4ade80]' : 'bg-red-500'
              }`}
            />
            <span className="text-lg font-bold text-white">
              {isSimulating ? 'Simulado' : connection.liveClientConnected ? 'Conectado' : 'Aguardando Partida'}
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">Ouro, KDA, CS, Dragões</p>
        </div>

        <div className="p-5 rounded-2xl bg-gray-900/60 border border-gray-800">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">Fase Atual</p>
          <p className="text-lg font-bold text-indigo-400 mt-2 uppercase">
            {isSimulating ? 'In-Game (Simulado)' : phase}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {inGame ? `Tempo: ${Math.floor(inGame.gameTime / 60)}m` : 'Nenhuma partida ativa'}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-gray-900/60 border border-gray-800">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">Overlay Ativo</p>
          <p className="text-lg font-bold text-white mt-2 truncate">
            {activeOverlay?.name || 'Padrão'}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {activeOverlay?.match.format.toUpperCase()} • {activeOverlay?.teams.blue.abbreviation} vs {activeOverlay?.teams.red.abbreviation}
          </p>
        </div>
      </div>

      {/* Quick OBS Sources */}
      <div className="p-6 rounded-2xl bg-gray-900/70 border border-gray-800 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-white">Fontes Rápidas para o OBS Studio</h3>
            <p className="text-sm text-gray-400">Adicione como Navegador (Browser Source) no OBS com resolução 1920x1080.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-gray-800/50 border border-gray-700/50 flex items-center justify-between">
            <div>
              <p className="font-semibold text-white">Champion Select (Pick & Ban)</p>
              <code className="text-xs text-blue-400">http://localhost:3030/overlay/champselect</code>
            </div>
            <button
              onClick={() => copyToClipboard('http://localhost:3030/overlay/champselect')}
              className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-xs font-medium text-white rounded-lg transition-colors"
            >
              Copiar URL
            </button>
          </div>

          <div className="p-4 rounded-xl bg-gray-800/50 border border-gray-700/50 flex items-center justify-between">
            <div>
              <p className="font-semibold text-white">In-Game HUD (Placar & Ouro)</p>
              <code className="text-xs text-blue-400">http://localhost:3030/overlay/ingame</code>
            </div>
            <button
              onClick={() => copyToClipboard('http://localhost:3030/overlay/ingame')}
              className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-xs font-medium text-white rounded-lg transition-colors"
            >
              Copiar URL
            </button>
          </div>
        </div>
      </div>

      {/* Match Snapshot / Live preview */}
      {inGame && (
        <div className="p-6 rounded-2xl bg-gray-900/60 border border-gray-800">
          <h3 className="text-lg font-bold text-white mb-4">Dados em Tempo Real da Partida</h3>
          <div className="grid grid-cols-2 gap-6">
            <div className="p-4 rounded-xl bg-blue-950/30 border border-blue-800/40">
              <div className="flex justify-between items-center mb-2">
                <span className="font-bold text-blue-400 text-lg">
                  {activeOverlay?.teams.blue.name || 'Blue Team'}
                </span>
                <span className="font-bold text-amber-400 text-base">
                  {(inGame.blueTeam.totalGold / 1000).toFixed(1)}k Ouro
                </span>
              </div>
              <p className="text-sm text-gray-300">Kills: {inGame.blueTeam.totalKills} | Torres: {inGame.blueTeam.towers}</p>
            </div>

            <div className="p-4 rounded-xl bg-red-950/30 border border-red-800/40">
              <div className="flex justify-between items-center mb-2">
                <span className="font-bold text-red-400 text-lg">
                  {activeOverlay?.teams.red.name || 'Red Team'}
                </span>
                <span className="font-bold text-amber-400 text-base">
                  {(inGame.redTeam.totalGold / 1000).toFixed(1)}k Ouro
                </span>
              </div>
              <p className="text-sm text-gray-300">Kills: {inGame.redTeam.totalKills} | Torres: {inGame.redTeam.towers}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
