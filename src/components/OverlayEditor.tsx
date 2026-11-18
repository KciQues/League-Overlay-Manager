import React, { useState, useEffect, useRef } from 'react';
import { useConfigStore, useGameStore } from '../stores';
import { DEFAULT_HUD_LAYOUT } from '../stores/configStore';
import type { HudElementKey } from '../types';

interface HudElementMeta {
  key: HudElementKey;
  label: string;
  section: 'header' | 'champions';
  sizeLabel?: string;
  minFont: number;
  maxFont: number;
  mirrored: boolean;
}

const HUD_ELEMENT_DEFS: HudElementMeta[] = [
  // Placar Superior
  { key: 'teamAbbr', label: 'Sigla do Time', section: 'header', minFont: 14, maxFont: 44, mirrored: true },
  { key: 'teamSub', label: 'Subtítulo / Liga / Coach', section: 'header', minFont: 8, maxFont: 22, mirrored: true },
  { key: 'kills', label: 'Abates (Kills)', section: 'header', minFont: 18, maxFont: 56, mirrored: true },
  { key: 'teamGold', label: 'Ouro Total da Equipe', section: 'header', minFont: 14, maxFont: 40, mirrored: true },
  { key: 'teamGoldDiff', label: 'Diferença de Ouro (+K)', section: 'header', minFont: 8, maxFont: 22, mirrored: true },
  { key: 'towers', label: 'Torres', section: 'header', minFont: 12, maxFont: 36, mirrored: true },
  { key: 'barons', label: 'Barões', section: 'header', minFont: 10, maxFont: 30, mirrored: true },
  { key: 'timer', label: 'Cronômetro', section: 'header', minFont: 12, maxFont: 36, mirrored: false },
  // Informações dos Campeões
  { key: 'playerName', label: 'Nome do Jogador', section: 'champions', minFont: 9, maxFont: 24, mirrored: true },
  { key: 'level', label: 'Nível do Campeão', section: 'champions', minFont: 8, maxFont: 18, mirrored: true },
  { key: 'cs', label: 'Contagem de CS', section: 'champions', minFont: 10, maxFont: 28, mirrored: true },
  { key: 'kda', label: 'K / D / A', section: 'champions', minFont: 9, maxFont: 24, mirrored: true },
  { key: 'laneDiff', label: 'Gold Diff por Rota', section: 'champions', minFont: 10, maxFont: 28, mirrored: false },
];

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}

const ColorField: React.FC<ColorFieldProps> = ({ label, value, onChange }) => (
  <div>
    <span className="text-[11px] text-gray-400 block mb-1">{label}</span>
    <div className="flex items-center gap-2 bg-gray-800/90 px-2 py-1.5 rounded-lg border border-gray-700">
      <input
        type="color"
        value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#070910'}
        onChange={(e) => onChange(e.target.value)}
        className="w-6 h-6 rounded border-0 cursor-pointer bg-transparent shrink-0"
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-transparent text-xs text-white uppercase focus:outline-none font-mono"
      />
    </div>
  </div>
);

interface SliderControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  displayValue?: string;
  onChange: (val: number) => void;
  onReset?: () => void;
}

const SliderControl: React.FC<SliderControlProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  unit = 'px',
  displayValue,
  onChange,
  onReset,
}) => (
  <div>
    <div className="flex justify-between items-center text-xs text-gray-400 mb-1">
      <span>{label}</span>
      <div className="flex items-center gap-1.5">
        <span className="text-gray-200 font-semibold tabular-nums">
          {displayValue ?? `${value}${unit}`}
        </span>
        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="text-[11px] leading-none px-1.5 py-0.5 rounded bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white"
            title="Resetar"
          >
            ↺
          </button>
        )}
      </div>
    </div>
    <div className="flex items-center gap-1.5 min-w-0">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="min-w-0 flex-1 accent-indigo-500 cursor-pointer"
      />
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (Number.isFinite(parsed)) {
            onChange(Math.max(min, Math.min(max, parsed)));
          }
        }}
        className="w-12 shrink-0 bg-gray-800 border border-gray-700 rounded px-1 py-0.5 text-[11px] text-center text-white tabular-nums focus:outline-none"
      />
    </div>
  </div>
);

export const OverlayEditor: React.FC = () => {
  const {
    getActiveOverlay,
    updateTheme,
    resetTheme,
    updateHudPanel,
    updateHudElement,
    resetHudLayout,
    updateVisibility,
  } = useConfigStore();
  const inGame = useGameStore((s) => s.inGame);
  const overlay = getActiveOverlay();

  const [previewType, setPreviewType] = useState<'champselect' | 'ingame'>('ingame');
  const [activeTab, setActiveTab] = useState<'theme' | 'layout' | 'visibility'>('theme');
  const [elementFilter, setElementFilter] = useState<'all' | 'header' | 'champions'>('all');
  const [selectedElement, setSelectedElement] = useState<HudElementKey>('teamAbbr');
  const [previewScale, setPreviewScale] = useState<number>(0.45);
  const [showDragonPreview, setShowDragonPreview] = useState<boolean>(true);

  const previewWrapperRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  // Fit 1920x1080 preview iframe dynamically inside container
  useEffect(() => {
    const el = previewWrapperRef.current;
    if (!el) return;
    const updateScale = () => {
      if (!el.clientWidth) return;
      setPreviewScale(el.clientWidth / 1920);
    };
    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Push config instantaneously to preview iframe via postMessage in addition to WebSocket
  useEffect(() => {
    if (!overlay || !iframeRef.current?.contentWindow) return;
    iframeRef.current.contentWindow.postMessage(
      { type: 'config_update', payload: overlay },
      '*',
    );
  }, [overlay, previewType]);

  // Show sample dragon icons ONLY inside the Editor preview iframe while adjusting layout without an active match
  useEffect(() => {
    if (!iframeRef.current?.contentWindow || previewType !== 'ingame') return;
    const enabled = !inGame && activeTab === 'layout' && showDragonPreview;
    iframeRef.current.contentWindow.postMessage(
      { type: 'editor_preview_dragons', payload: { enabled } },
      '*',
    );
  }, [showDragonPreview, activeTab, previewType, inGame]);

  if (!overlay) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-400">
        Nenhum overlay ativo selecionado.
      </div>
    );
  }

  const { theme, visibility } = overlay;
  const hudLayout = overlay.hudLayout ?? DEFAULT_HUD_LAYOUT;
  const dragonsCfg = hudLayout.elements.dragons ?? DEFAULT_HUD_LAYOUT.elements.dragons;
  const bgOpacity = theme.backgroundOpacity ?? 0.99;

  const filteredElements = HUD_ELEMENT_DEFS.filter(
    (item) => elementFilter === 'all' || item.section === elementFilter,
  );

  return (
    <div className="flex flex-col h-[calc(100vh-120px)] gap-5">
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

        <div className="flex items-center gap-3">
          <span className="text-xs text-gray-500">
            Preview 1920x1080 ({Math.round(previewScale * 100)}%)
          </span>
        </div>
      </div>

      {/* Main Grid: Preview on Left, Controls on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1 min-h-0">
        {/* Preview Frame */}
        <div className="lg:col-span-7 xl:col-span-8 flex flex-col bg-gray-950/80 border border-gray-800 rounded-2xl overflow-hidden p-4 relative">
          <div className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2 flex justify-between">
            <span>Pré-visualização em Tempo Real</span>
            <span className="text-emerald-400">● Conectado ao OBS</span>
          </div>

          <div className="relative flex-1 bg-[radial-gradient(#1f2937_1px,transparent_1px)] [background-size:16px_16px] rounded-xl overflow-hidden flex items-center justify-center border border-gray-800 p-2">
            {/* 16:9 Aspect Ratio Container */}
            <div
              ref={previewWrapperRef}
              className="w-full aspect-video max-h-full relative overflow-hidden bg-[linear-gradient(135deg,#13261d_0%,#0f1c24_50%,#181b2a_100%)] shadow-2xl rounded-lg border border-gray-800/80"
            >
              <iframe
                ref={iframeRef}
                title="Overlay Preview"
                src={`http://localhost:3030/overlay/${previewType}`}
                style={{ transform: `scale(${previewScale})`, backgroundColor: 'transparent' }}
                onLoad={() => {
                  iframeRef.current?.contentWindow?.postMessage(
                    { type: 'config_update', payload: overlay },
                    '*',
                  );
                  if (previewType === 'ingame') {
                    iframeRef.current?.contentWindow?.postMessage(
                      {
                        type: 'editor_preview_dragons',
                        payload: { enabled: !inGame && activeTab === 'layout' && showDragonPreview },
                      },
                      '*',
                    );
                  }
                }}
                className="w-[1920px] h-[1080px] origin-top-left border-0 pointer-events-none bg-transparent"
              />
            </div>
          </div>
        </div>

        {/* Customization Controls Sidebar */}
        <div className="lg:col-span-5 xl:col-span-4 bg-gray-900/80 border border-gray-800 rounded-2xl p-5 flex flex-col overflow-y-auto">
          {/* Tabs */}
          <div className="flex border-b border-gray-800 pb-3 mb-4 gap-4 shrink-0">
            <button
              onClick={() => setActiveTab('theme')}
              className={`pb-1 text-xs font-bold uppercase tracking-wider transition-colors border-b-2 ${
                activeTab === 'theme'
                  ? 'border-indigo-500 text-indigo-400'
                  : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              Cores & Fundo
            </button>
            <button
              onClick={() => {
                setActiveTab('layout');
                setPreviewType('ingame');
              }}
              className={`pb-1 text-xs font-bold uppercase tracking-wider transition-colors border-b-2 ${
                activeTab === 'layout'
                  ? 'border-indigo-500 text-indigo-400'
                  : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              Tamanhos & Posições
            </button>
            <button
              onClick={() => setActiveTab('visibility')}
              className={`pb-1 text-xs font-bold uppercase tracking-wider transition-colors border-b-2 ${
                activeTab === 'visibility'
                  ? 'border-indigo-500 text-indigo-400'
                  : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              Visibilidade
            </button>
          </div>

          {activeTab === 'theme' && (
            <div className="space-y-5">
              {/* HUD Colors */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-gray-400">
                    Cores do HUD In-Game
                  </label>
                  <button
                    type="button"
                    onClick={resetTheme}
                    className="text-[11px] px-2 py-0.5 rounded bg-gray-800 hover:bg-gray-700 text-gray-300 transition-colors"
                  >
                    Restaurar Cores
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <ColorField
                    label="Fundo Base (Placar / Linhas)"
                    value={theme.backgroundColor}
                    onChange={(backgroundColor) => updateTheme({ backgroundColor })}
                  />
                  <ColorField
                    label="Fundo Topo (Gradiente)"
                    value={theme.primaryColor}
                    onChange={(primaryColor) => updateTheme({ primaryColor })}
                  />
                  <ColorField
                    label="Sub-barra & Centro Diff"
                    value={theme.secondaryColor}
                    onChange={(secondaryColor) => updateTheme({ secondaryColor })}
                  />
                  <ColorField
                    label="Texto Principal"
                    value={theme.textColor}
                    onChange={(textColor) => updateTheme({ textColor })}
                  />
                  <ColorField
                    label="Texto Secundário (KDA / Sub)"
                    value={theme.mutedTextColor ?? '#cbd5e1'}
                    onChange={(mutedTextColor) => updateTheme({ mutedTextColor })}
                  />
                  <ColorField
                    label="Cor do CS / Ouro"
                    value={theme.goldColor ?? '#e8a838'}
                    onChange={(goldColor) => updateTheme({ goldColor })}
                  />
                  <ColorField
                    label="Bordas & Linhas"
                    value={theme.borderColor ?? '#ffffff'}
                    onChange={(borderColor) => updateTheme({ borderColor })}
                  />
                  <ColorField
                    label="Destaque (Emblema)"
                    value={theme.accentColor}
                    onChange={(accentColor) => updateTheme({ accentColor })}
                  />
                </div>
              </div>

              {/* Background Opacity & Overlay Opacity */}
              <div className="space-y-3 pt-2 border-t border-gray-800">
                <label className="text-xs font-bold uppercase tracking-wider text-gray-400 block">
                  Opacidade & Aparência
                </label>

                <SliderControl
                  label="Opacidade do Background"
                  value={Math.round(bgOpacity * 100)}
                  min={0}
                  max={100}
                  step={1}
                  unit="%"
                  onChange={(pct) => updateTheme({ backgroundOpacity: pct / 100 })}
                />

                <SliderControl
                  label="Opacidade Geral do Overlay"
                  value={Math.round(theme.opacity * 100)}
                  min={20}
                  max={100}
                  step={5}
                  unit="%"
                  onChange={(pct) => updateTheme({ opacity: pct / 100 })}
                />

                <SliderControl
                  label="Bordas Arredondadas"
                  value={theme.borderRadius}
                  min={0}
                  max={16}
                  step={1}
                  unit="px"
                  onChange={(borderRadius) => updateTheme({ borderRadius })}
                />
              </div>

              {/* Typography Family */}
              <div className="pt-2 border-t border-gray-800">
                <label className="text-xs font-bold uppercase tracking-wider text-gray-400 block mb-2">
                  Família da Fonte
                </label>
                <select
                  value={theme.fontFamily}
                  onChange={(e) => updateTheme({ fontFamily: e.target.value })}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg p-2 text-xs text-white focus:outline-none"
                >
                  <option value="Inter, sans-serif">Inter / Barlow Condensed (Padrão EWC)</option>
                  <option value="'Barlow Condensed', sans-serif">Barlow Condensed</option>
                  <option value="'Montserrat', sans-serif">Montserrat</option>
                  <option value="'Rajdhani', sans-serif">Rajdhani (Estilo Sci-Fi / Cyber)</option>
                  <option value="'Oswald', sans-serif">Oswald (Impactante)</option>
                  <option value="'Cinzel', serif">Cinzel (Fantasia / Épico)</option>
                  <option value="'Roboto', sans-serif">Roboto</option>
                  <option value="Arial, sans-serif">Arial</option>
                </select>
              </div>
            </div>
          )}

          {activeTab === 'layout' && (
            <div className="space-y-5">
              {/* Top Action */}
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-400">
                  Escala dos Painéis HUD
                </span>
                <button
                  type="button"
                  onClick={resetHudLayout}
                  className="text-[11px] px-2.5 py-1 rounded bg-gray-800 hover:bg-gray-700 text-gray-300 transition-colors"
                >
                  Resetar Tudo
                </button>
              </div>

              {/* Panel 1: Top Scoreboard Header */}
              <div className="p-3.5 rounded-xl bg-gray-800/50 border border-gray-700/60 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-300">
                    HUD de Placar (Superior)
                  </span>
                  <button
                    type="button"
                    onClick={() => updateHudPanel('scoreboardHeader', { scale: 1, offsetX: 0, offsetY: 0 })}
                    className="text-[10px] px-2 py-0.5 rounded bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white"
                  >
                    Resetar Painel
                  </button>
                </div>
                <SliderControl
                  label="Tamanho do Placar"
                  value={Math.round(hudLayout.scoreboardHeader.scale * 100)}
                  min={60}
                  max={150}
                  step={1}
                  unit="%"
                  onChange={(pct) => updateHudPanel('scoreboardHeader', { scale: pct / 100 })}
                />
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <SliderControl
                    label="Posição X"
                    value={hudLayout.scoreboardHeader.offsetX}
                    min={-400}
                    max={400}
                    step={1}
                    onChange={(offsetX) => updateHudPanel('scoreboardHeader', { offsetX })}
                    onReset={() => updateHudPanel('scoreboardHeader', { offsetX: 0 })}
                  />
                  <SliderControl
                    label="Posição Y"
                    value={hudLayout.scoreboardHeader.offsetY}
                    min={-80}
                    max={400}
                    step={1}
                    onChange={(offsetY) => updateHudPanel('scoreboardHeader', { offsetY })}
                    onReset={() => updateHudPanel('scoreboardHeader', { offsetY: 0 })}
                  />
                </div>
              </div>

              {/* Panel 2: Bottom Champions Info Scoreboard */}
              <div className="p-3.5 rounded-xl bg-gray-800/50 border border-gray-700/60 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-300">
                    HUD dos Campeões (Inferior)
                  </span>
                  <button
                    type="button"
                    onClick={() => updateHudPanel('championsPanel', { scale: 1, offsetX: 0, offsetY: 0 })}
                    className="text-[10px] px-2 py-0.5 rounded bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white"
                  >
                    Resetar Painel
                  </button>
                </div>
                <SliderControl
                  label="Tamanho do HUD Campeões"
                  value={Math.round(hudLayout.championsPanel.scale * 100)}
                  min={60}
                  max={150}
                  step={1}
                  unit="%"
                  onChange={(pct) => updateHudPanel('championsPanel', { scale: pct / 100 })}
                />
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <SliderControl
                    label="Posição X"
                    value={hudLayout.championsPanel.offsetX}
                    min={-400}
                    max={400}
                    step={1}
                    onChange={(offsetX) => updateHudPanel('championsPanel', { offsetX })}
                    onReset={() => updateHudPanel('championsPanel', { offsetX: 0 })}
                  />
                  <SliderControl
                    label="Posição Y"
                    value={hudLayout.championsPanel.offsetY}
                    min={-400}
                    max={100}
                    step={1}
                    onChange={(offsetY) => updateHudPanel('championsPanel', { offsetY })}
                    onReset={() => updateHudPanel('championsPanel', { offsetY: 0 })}
                  />
                </div>
              </div>

              {/* Panel 3: Dragon Icons Size & Position */}
              <div className="p-3.5 rounded-xl bg-gray-800/50 border border-amber-500/30 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-300">
                    Ícones de Dragão
                  </span>
                  <div className="flex items-center gap-1.5">
                    {!inGame && (
                      <button
                        type="button"
                        onClick={() => setShowDragonPreview((v) => !v)}
                        className={`text-[10px] px-2 py-0.5 rounded transition-colors ${
                          showDragonPreview
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : 'bg-gray-800 text-gray-400 hover:text-white'
                        }`}
                        title="Exibe ícones de exemplo apenas na pré-visualização do editor (não aparece no OBS)"
                      >
                        {showDragonPreview ? 'Prévia: Ativa' : 'Prévia: Oculta'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        updateHudElement('dragons', {
                          ...DEFAULT_HUD_LAYOUT.elements.dragons,
                        })
                      }
                      className="text-[10px] px-2 py-0.5 rounded bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white"
                    >
                      Resetar Dragões
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <SliderControl
                    label="Tamanho"
                    value={dragonsCfg.fontSize}
                    min={10}
                    max={40}
                    step={1}
                    onChange={(fontSize) => updateHudElement('dragons', { fontSize })}
                    onReset={() =>
                      updateHudElement('dragons', {
                        fontSize: DEFAULT_HUD_LAYOUT.elements.dragons.fontSize,
                      })
                    }
                  />
                  <SliderControl
                    label="Espaçamento"
                    value={dragonsCfg.gap ?? 6}
                    min={0}
                    max={24}
                    step={1}
                    onChange={(gap) => updateHudElement('dragons', { gap })}
                    onReset={() =>
                      updateHudElement('dragons', {
                        gap: DEFAULT_HUD_LAYOUT.elements.dragons.gap ?? 6,
                      })
                    }
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <SliderControl
                    label="Posição X"
                    value={dragonsCfg.offsetX}
                    min={-420}
                    max={420}
                    step={1}
                    onChange={(offsetX) => updateHudElement('dragons', { offsetX })}
                    onReset={() => updateHudElement('dragons', { offsetX: 0 })}
                  />
                  <SliderControl
                    label="Posição Y"
                    value={dragonsCfg.offsetY}
                    min={-100}
                    max={120}
                    step={1}
                    onChange={(offsetY) => updateHudElement('dragons', { offsetY })}
                    onReset={() => updateHudElement('dragons', { offsetY: 0 })}
                  />
                </div>
                <p className="text-[10px] text-gray-500">
                  Posição X é espelhada simetricamente entre o time esquerdo e o direito.
                </p>
              </div>

              {/* Individual Elements: Font Sizes & Positions */}
              <div className="space-y-3 pt-2 border-t border-gray-800">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-gray-400">
                    Fontes & Posições Individuais
                  </label>
                </div>

                <div className="flex bg-gray-800 p-1 rounded-lg gap-1">
                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: 'header', label: 'Placar Superior' },
                      { id: 'champions', label: 'Campeões' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setElementFilter(f.id);
                        const matching = HUD_ELEMENT_DEFS.filter(
                          (item) => f.id === 'all' || item.section === f.id,
                        );
                        if (matching.length > 0 && !matching.some((m) => m.key === selectedElement)) {
                          setSelectedElement(matching[0].key);
                        }
                      }}
                      className={`flex-1 py-1 rounded text-[11px] font-semibold transition-colors ${
                        elementFilter === f.id
                          ? 'bg-indigo-600 text-white'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  {filteredElements.map((item) => {
                    const current = hudLayout.elements[item.key] ?? DEFAULT_HUD_LAYOUT.elements[item.key];
                    const isOpen = selectedElement === item.key;

                    return (
                      <div
                        key={item.key}
                        className={`rounded-xl border transition-colors ${
                          isOpen
                            ? 'bg-gray-800/80 border-indigo-500/60'
                            : 'bg-gray-800/40 border-gray-700/50 hover:border-gray-600'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedElement(item.key)}
                          className="w-full flex items-center justify-between px-3 py-2 text-left"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                item.section === 'header' ? 'bg-indigo-400' : 'bg-emerald-400'
                              }`}
                            />
                            <span className="text-xs font-semibold text-gray-100 truncate">
                              {item.label}
                            </span>
                          </div>
                          <span className="text-[11px] text-gray-400 tabular-nums shrink-0 ml-2">
                            {current.fontSize}px • X:{current.offsetX} Y:{current.offsetY}
                          </span>
                        </button>

                        {isOpen && (
                          <div className="px-3 pb-3 pt-1 border-t border-gray-700/60 space-y-2.5">
                            <SliderControl
                              label={item.sizeLabel ?? 'Tamanho da Fonte'}
                              value={current.fontSize}
                              min={item.minFont}
                              max={item.maxFont}
                              step={1}
                              onChange={(fontSize) =>
                                updateHudElement(item.key, { fontSize })
                              }
                              onReset={() =>
                                updateHudElement(item.key, {
                                  fontSize: DEFAULT_HUD_LAYOUT.elements[item.key].fontSize,
                                })
                              }
                            />
                            <div className="grid grid-cols-2 gap-3">
                              <SliderControl
                                label={item.mirrored ? 'Posição X (Simétrica)' : 'Posição X'}
                                value={current.offsetX}
                                min={-120}
                                max={120}
                                step={1}
                                onChange={(offsetX) =>
                                  updateHudElement(item.key, { offsetX })
                                }
                                onReset={() => updateHudElement(item.key, { offsetX: 0 })}
                              />
                              <SliderControl
                                label="Posição Y"
                                value={current.offsetY}
                                min={-60}
                                max={60}
                                step={1}
                                onChange={(offsetY) =>
                                  updateHudElement(item.key, { offsetY })
                                }
                                onReset={() => updateHudElement(item.key, { offsetY: 0 })}
                              />
                            </div>
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() =>
                                  updateHudElement(item.key, {
                                    ...DEFAULT_HUD_LAYOUT.elements[item.key],
                                  })
                                }
                                className="text-[10px] px-2 py-0.5 rounded bg-gray-700/80 hover:bg-gray-700 text-gray-300"
                              >
                                Restaurar {item.label}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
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
