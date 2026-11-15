import React, { useState } from 'react';
import { useConfigStore } from '../stores';

export const OverlayEditor: React.FC = () => {
  const { getActiveOverlay, updateTheme, updateVisibility } = useConfigStore();
  const overlay = getActiveOverlay();

  const [previewType, setPreviewType] = useState<'champselect' | 'ingame'>('champselect');
  const [activeTab, setActiveTab] = useState<'theme' | 'visibility'>('theme');

  if (!overlay) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-400">
        Nenhum overlay ativo selecionado.
      </div>
    );
  }

  const { theme, visibility } = overlay;

  return (
    <div className="flex flex-col h-[calc(100vh-120px)] gap-6">
      {/* Top Bar Controls */}
      <div className="flex items-center justify-between p-4 bg-gray-900/80 border border-gray-800 rounded-xl">
        <div className="flex items-center gap-4">
          <span className="text-sm font-semibold text-gray-400">Visualizar Overlay:</span>
          <div className="flex bg-gray-800 p-1 rounded-lg">
            <button
              onClick={() => setPreviewType('champselect')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                previewType === 'champselect' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              Seleção de Campeões
            </button>
            <button
              onClick={() => setPreviewType('ingame')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                previewType === 'ingame' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              In-Game HUD
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-500">Preview 1920x1080 (Escala Automática)</span>
        </div>
      </div>

      {/* Main Grid: Preview on Left/Top, Controls on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1 min-h-0">
        {/* Preview Frame */}
        <div className="lg:col-span-2 flex flex-col bg-gray-950/80 border border-gray-800 rounded-2xl overflow-hidden p-4 relative">
          <div className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2 flex justify-between">
            <span>Pré-visualização em Tempo Real</span>
            <span className="text-emerald-400">● Conectado ao OBS</span>
          </div>

          <div className="relative flex-1 bg-[radial-gradient(#1f2937_1px,transparent_1px)] [background-size:16px_16px] rounded-xl overflow-hidden flex items-center justify-center border border-gray-800">
            {/* 16:9 Aspect Ratio Container */}
            <div className="w-full aspect-video max-h-full relative overflow-hidden bg-black/60 shadow-2xl rounded-lg">
              <iframe
                title="Overlay Preview"
                src={`http://localhost:3030/overlay/${previewType}`}
                className="w-[1920px] h-[1080px] origin-top-left transform scale-[0.45] xl:scale-[0.55] border-0 pointer-events-none"
              />
            </div>
          </div>
        </div>

        {/* Customization Controls Sidebar */}
        <div className="bg-gray-900/80 border border-gray-800 rounded-2xl p-5 flex flex-col overflow-y-auto">
          {/* Tabs */}
          <div className="flex border-b border-gray-800 pb-3 mb-4 gap-2">
            <button
              onClick={() => setActiveTab('theme')}
              className={`pb-1 text-sm font-semibold transition-colors border-b-2 ${
                activeTab === 'theme' ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              Cores & Tipografia
            </button>
            <button
              onClick={() => setActiveTab('visibility')}
              className={`pb-1 text-sm font-semibold transition-colors border-b-2 ${
                activeTab === 'visibility' ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              Visibilidade & Elementos
            </button>
          </div>

          {activeTab === 'theme' && (
            <div className="space-y-5">
              {/* Colors */}
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-gray-400 block mb-2">
                  Cores do Tema
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-xs text-gray-400 block mb-1">Cor Primária</span>
                    <div className="flex items-center gap-2 bg-gray-800 p-2 rounded-lg border border-gray-700">
                      <input
                        type="color"
                        value={theme.primaryColor}
                        onChange={(e) => updateTheme({ primaryColor: e.target.value })}
                        className="w-7 h-7 rounded border-0 cursor-pointer bg-transparent"
                      />
                      <input
                        type="text"
                        value={theme.primaryColor}
                        onChange={(e) => updateTheme({ primaryColor: e.target.value })}
                        className="w-full bg-transparent text-xs text-white uppercase focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <span className="text-xs text-gray-400 block mb-1">Destaque (Accent)</span>
                    <div className="flex items-center gap-2 bg-gray-800 p-2 rounded-lg border border-gray-700">
                      <input
                        type="color"
                        value={theme.accentColor}
                        onChange={(e) => updateTheme({ accentColor: e.target.value })}
                        className="w-7 h-7 rounded border-0 cursor-pointer bg-transparent"
                      />
                      <input
                        type="text"
                        value={theme.accentColor}
                        onChange={(e) => updateTheme({ accentColor: e.target.value })}
                        className="w-full bg-transparent text-xs text-white uppercase focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Typography */}
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-gray-400 block mb-2">
                  Tipografia
                </label>
                <div className="space-y-3">
                  <div>
                    <span className="text-xs text-gray-400 block mb-1">Família da Fonte</span>
                    <select
                      value={theme.fontFamily}
                      onChange={(e) => updateTheme({ fontFamily: e.target.value })}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg p-2 text-xs text-white focus:outline-none"
                    >
                      <option value="Inter, sans-serif">Inter (Padrão Esports)</option>
                      <option value="'Montserrat', sans-serif">Montserrat</option>
                      <option value="'Rajdhani', sans-serif">Rajdhani (Estilo Sci-Fi / Cyber)</option>
                      <option value="'Oswald', sans-serif">Oswald (Impactante)</option>
                      <option value="'Cinzel', serif">Cinzel (Fantasia / Épico)</option>
                      <option value="'Roboto', sans-serif">Roboto</option>
                      <option value="Arial, sans-serif">Arial</option>
                    </select>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-gray-400 mb-1">
                      <span>Tamanho da Fonte dos Times</span>
                      <span>{theme.fontSize.teamName}px</span>
                    </div>
                    <input
                      type="range"
                      min={14}
                      max={32}
                      value={theme.fontSize.teamName}
                      onChange={(e) =>
                        updateTheme({
                          fontSize: { ...theme.fontSize, teamName: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-indigo-500"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-gray-400 mb-1">
                      <span>Tamanho da Fonte dos Jogadores</span>
                      <span>{theme.fontSize.playerName}px</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={20}
                      value={theme.fontSize.playerName}
                      onChange={(e) =>
                        updateTheme({
                          fontSize: { ...theme.fontSize, playerName: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* Layout / Border Radius */}
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-gray-400 block mb-2">
                  Aparência
                </label>
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-xs text-gray-400 mb-1">
                      <span>Bordas Arredondadas</span>
                      <span>{theme.borderRadius}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={16}
                      value={theme.borderRadius}
                      onChange={(e) => updateTheme({ borderRadius: Number(e.target.value) })}
                      className="w-full accent-indigo-500"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-gray-400 mb-1">
                      <span>Opacidade do Overlay</span>
                      <span>{Math.round(theme.opacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={1}
                      step={0.05}
                      value={theme.opacity}
                      onChange={(e) => updateTheme({ opacity: Number(e.target.value) })}
                      className="w-full accent-indigo-500"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'visibility' && (
            <div className="space-y-4">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-400 block">
                Alternar Exibição de Elementos
              </label>

              <div className="space-y-2">
                {[
                  { key: 'showPatchVersion', label: 'Versão do Patch (ex: Patch 26.20)' },
                  { key: 'showTournamentLogo', label: 'Logo da Competição' },
                  { key: 'showCoachName', label: 'Nome do Coach' },
                  { key: 'showGoldDifference', label: 'Indicador de Diferença de Ouro (+0.4K)' },
                  { key: 'showItemsInScoreboard', label: 'Ícones de Itens no Scoreboard' },
                  { key: 'showCSInScoreboard', label: 'Contagem de Creeps (CS)' },
                  { key: 'showKDAInScoreboard', label: 'K/D/A dos Jogadores' },
                ].map(({ key, label }) => {
                  const isChecked = visibility[key as keyof typeof visibility];
                  return (
                    <label
                      key={key}
                      className="flex items-center justify-between p-3 rounded-xl bg-gray-800/60 border border-gray-700/50 cursor-pointer hover:bg-gray-800 transition-colors"
                    >
                      <span className="text-xs text-gray-200">{label}</span>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => updateVisibility({ [key]: e.target.checked })}
                        className="w-4 h-4 rounded text-indigo-600 focus:ring-0 accent-indigo-500"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
