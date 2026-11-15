import React from 'react';
import { useConfigStore } from '../stores';

export const ConfigPanel: React.FC = () => {
  const {
    getActiveOverlay,
    updateTeamConfig,
    updateMatchConfig,
    updateTournament,
  } = useConfigStore();

  const overlay = getActiveOverlay();

  if (!overlay) {
    return <div className="p-8 text-gray-400">Nenhum overlay ativo selecionado.</div>;
  }

  const { teams, match, tournament } = overlay;

  return (
    <div className="space-y-8 max-w-5xl mx-auto pb-12">
      {/* Title */}
      <div>
        <h2 className="text-2xl font-bold text-white tracking-wide">
          Configuração de Times & Competição
        </h2>
        <p className="text-sm text-gray-400 mt-1">
          Ajuste logos, nomes, cores dos times e formato da série (MD1, MD3, MD5).
        </p>
      </div>

      {/* Match & Tournament Settings */}
      <div className="p-6 rounded-2xl bg-gray-900/80 border border-gray-800 space-y-6">
        <h3 className="text-lg font-bold text-white border-b border-gray-800 pb-3">
          🏆 Formato da Série & Competição
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Format */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-gray-400 block mb-2">
              Formato da Partida
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['bo1', 'bo3', 'bo5'] as const).map((fmt) => (
                <button
                  key={fmt}
                  onClick={() => updateMatchConfig({ format: fmt })}
                  className={`py-2 px-3 rounded-xl text-xs font-bold uppercase transition-all ${
                    match.format === fmt
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                      : 'bg-gray-800 text-gray-400 hover:text-white'
                  }`}
                >
                  {fmt === 'bo1' ? 'MD1' : fmt === 'bo3' ? 'MD3' : 'MD5'}
                </button>
              ))}
            </div>
          </div>

          {/* Current Score */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-gray-400 block mb-2">
              Placar da Série
            </label>
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <span className="text-[11px] text-blue-400 block mb-1">
                  {teams.blue.abbreviation || 'Azul'}
                </span>
                <input
                  type="number"
                  min={0}
                  max={match.format === 'bo5' ? 3 : match.format === 'bo3' ? 2 : 1}
                  value={match.blueScore}
                  onChange={(e) => updateMatchConfig({ blueScore: Number(e.target.value) })}
                  className="w-full bg-gray-800 border border-gray-700 rounded-xl p-2 text-center text-sm font-bold text-white focus:outline-none"
                />
              </div>
              <span className="text-gray-500 font-bold mt-4">x</span>
              <div className="flex-1">
                <span className="text-[11px] text-red-400 block mb-1">
                  {teams.red.abbreviation || 'Vermelho'}
                </span>
                <input
                  type="number"
                  min={0}
                  max={match.format === 'bo5' ? 3 : match.format === 'bo3' ? 2 : 1}
                  value={match.redScore}
                  onChange={(e) => updateMatchConfig({ redScore: Number(e.target.value) })}
                  className="w-full bg-gray-800 border border-gray-700 rounded-xl p-2 text-center text-sm font-bold text-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Tournament Name */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-gray-400 block mb-2">
              Nome do Torneio
            </label>
            <input
              type="text"
              placeholder="ex: Worlds 2026 / CBLOL"
              value={tournament.name}
              onChange={(e) => updateTournament({ name: e.target.value })}
              className="w-full bg-gray-800 border border-gray-700 rounded-xl p-2 text-sm text-white focus:outline-none"
            />
          </div>
        </div>

        {/* Tournament Logo URL */}
        <div>
          <label className="text-xs font-bold uppercase tracking-wider text-gray-400 block mb-2">
            URL da Logo da Competição (PNG ou SVG Transparente)
          </label>
          <div className="flex gap-3 items-center">
            <input
              type="text"
              placeholder="https://... ou caminho local"
              value={tournament.logoPath || ''}
              onChange={(e) => updateTournament({ logoPath: e.target.value || null })}
              className="flex-1 bg-gray-800 border border-gray-700 rounded-xl p-2.5 text-xs text-white focus:outline-none"
            />
            {tournament.logoPath && (
              <img
                src={tournament.logoPath}
                alt="Logo Competição"
                className="h-9 w-9 object-contain bg-gray-800 rounded-lg p-1 border border-gray-700"
              />
            )}
          </div>
        </div>
      </div>

      {/* Teams Settings Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Blue Team */}
        <div className="p-6 rounded-2xl bg-blue-950/20 border border-blue-900/40 space-y-4">
          <div className="flex items-center justify-between border-b border-blue-900/30 pb-3">
            <h4 className="text-base font-bold text-blue-400">Time Azul (Blue Side)</h4>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={teams.blue.primaryColor}
                onChange={(e) => updateTeamConfig('blue', { primaryColor: e.target.value })}
                className="w-6 h-6 rounded border-0 cursor-pointer bg-transparent"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="text-xs text-gray-400 block mb-1">Nome Completo</span>
              <input
                type="text"
                placeholder="Gen.G"
                value={teams.blue.name}
                onChange={(e) => updateTeamConfig('blue', { name: e.target.value })}
                className="w-full bg-gray-800 border border-gray-700 rounded-xl p-2 text-xs text-white focus:outline-none"
              />
            </div>
            <div>
              <span className="text-xs text-gray-400 block mb-1">Abreviação / Sigla</span>
              <input
                type="text"
                placeholder="GEN"
                value={teams.blue.abbreviation}
                onChange={(e) => updateTeamConfig('blue', { abbreviation: e.target.value })}
                className="w-full bg-gray-800 border border-gray-700 rounded-xl p-2 text-xs text-white uppercase focus:outline-none"
              />
            </div>
          </div>

          <div>
            <span className="text-xs text-gray-400 block mb-1">Nome do Coach</span>
            <input
              type="text"
              placeholder="ex: RYU"
              value={teams.blue.coach}
              onChange={(e) => updateTeamConfig('blue', { coach: e.target.value })}
              className="w-full bg-gray-800 border border-gray-700 rounded-xl p-2 text-xs text-white focus:outline-none"
            />
          </div>

          <div>
            <span className="text-xs text-gray-400 block mb-1">URL da Logo do Time</span>
            <div className="flex gap-2 items-center">
              <input
                type="text"
                placeholder="https://... logo.png"
                value={teams.blue.logoPath || ''}
                onChange={(e) => updateTeamConfig('blue', { logoPath: e.target.value || null })}
                className="flex-1 bg-gray-800 border border-gray-700 rounded-xl p-2 text-xs text-white focus:outline-none"
              />
              {teams.blue.logoPath && (
                <img
                  src={teams.blue.logoPath}
                  alt="Logo"
                  className="h-8 w-8 object-contain bg-gray-800 rounded-lg p-1 border border-gray-700"
                />
              )}
            </div>
          </div>
        </div>

        {/* Red Team */}
        <div className="p-6 rounded-2xl bg-red-950/20 border border-red-900/40 space-y-4">
          <div className="flex items-center justify-between border-b border-red-900/30 pb-3">
            <h4 className="text-base font-bold text-red-400">Time Vermelho (Red Side)</h4>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={teams.red.primaryColor}
                onChange={(e) => updateTeamConfig('red', { primaryColor: e.target.value })}
                className="w-6 h-6 rounded border-0 cursor-pointer bg-transparent"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="text-xs text-gray-400 block mb-1">Nome Completo</span>
              <input
                type="text"
                placeholder="Bilibili Gaming"
                value={teams.red.name}
                onChange={(e) => updateTeamConfig('red', { name: e.target.value })}
                className="w-full bg-gray-800 border border-gray-700 rounded-xl p-2 text-xs text-white focus:outline-none"
              />
            </div>
            <div>
              <span className="text-xs text-gray-400 block mb-1">Abreviação / Sigla</span>
              <input
                type="text"
                placeholder="BLG"
                value={teams.red.abbreviation}
                onChange={(e) => updateTeamConfig('red', { abbreviation: e.target.value })}
                className="w-full bg-gray-800 border border-gray-700 rounded-xl p-2 text-xs text-white uppercase focus:outline-none"
              />
            </div>
          </div>

          <div>
            <span className="text-xs text-gray-400 block mb-1">Nome do Coach</span>
            <input
              type="text"
              placeholder="ex: DAENY"
              value={teams.red.coach}
              onChange={(e) => updateTeamConfig('red', { coach: e.target.value })}
              className="w-full bg-gray-800 border border-gray-700 rounded-xl p-2 text-xs text-white focus:outline-none"
            />
          </div>

          <div>
            <span className="text-xs text-gray-400 block mb-1">URL da Logo do Time</span>
            <div className="flex gap-2 items-center">
              <input
                type="text"
                placeholder="https://... logo.png"
                value={teams.red.logoPath || ''}
                onChange={(e) => updateTeamConfig('red', { logoPath: e.target.value || null })}
                className="flex-1 bg-gray-800 border border-gray-700 rounded-xl p-2 text-xs text-white focus:outline-none"
              />
              {teams.red.logoPath && (
                <img
                  src={teams.red.logoPath}
                  alt="Logo"
                  className="h-8 w-8 object-contain bg-gray-800 rounded-lg p-1 border border-gray-700"
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
