import React, { useState, useEffect, useRef } from 'react';
import { useConfigStore, useGameStore } from './stores';
import { Dashboard } from './components/Dashboard';
import { OverlayEditor } from './components/OverlayEditor';
import { ConfigPanel } from './components/ConfigPanel';
import { OverlaysList } from './components/OverlaysList';

type Tab = 'dashboard' | 'editor' | 'config' | 'overlays';

const navItems: { id: Tab; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Painel Geral', icon: '📊' },
  { id: 'editor', label: 'Editor Visual', icon: '🎨' },
  { id: 'config', label: 'Times & Série', icon: '⚙️' },
  { id: 'overlays', label: 'Links OBS Studio', icon: '🖥️' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [wsConnected, setWsConnected] = useState<boolean>(false);

  const { getActiveOverlay, createOverlay, overlays } = useConfigStore();
  const { updateConnection, updateInGame, updateChampSelect } = useGameStore();
  const wsRef = useRef<WebSocket | null>(null);

  // Initialize a default overlay if none exists
  useEffect(() => {
    if (overlays.length === 0) {
      createOverlay({
        name: 'Overlay Padrão LCK / Worlds',
        teams: {
          blue: {
            name: 'Gen.G',
            abbreviation: 'GEN',
            logoPath: 'https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-clash/global/default/assets/images/team-icons/1.png',
            primaryColor: '#005a9c',
            secondaryColor: '#003366',
            coach: 'RYU',
            players: [],
          },
          red: {
            name: 'Bilibili Gaming',
            abbreviation: 'BLG',
            logoPath: 'https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-clash/global/default/assets/images/team-icons/2.png',
            primaryColor: '#e94560',
            secondaryColor: '#991b1b',
            coach: 'DAENY',
            players: [],
          },
        },
        match: {
          format: 'bo5',
          blueScore: 0,
          redScore: 0,
          blueSide: 'blue',
        },
        tournament: {
          name: 'WORLDS 2026',
          logoPath: 'https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-clash/global/default/assets/images/rewards/trophy_tier1.png',
          showLogo: true,
        },
      });
    }
  }, [overlays, createOverlay]);

  // Connect to local WebSocket Server (port 8080)
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimeout: ReturnType<typeof setTimeout>;

    function connect() {
      try {
        ws = new WebSocket('ws://localhost:8080');
        wsRef.current = ws;

        ws.onopen = () => {
          setWsConnected(true);
          updateConnection({ lcuConnected: false, liveClientConnected: false });

          // Send current active config on connect
          const active = getActiveOverlay();
          if (active) {
            ws?.send(JSON.stringify({ type: 'config_update', payload: active }));
          }
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'game_state_update') {
              // Ignore malformed payloads: rendering them used to crash the whole UI
              if (data.payload?.blueTeam && data.payload?.redTeam) updateInGame(data.payload);
            } else if (data.type === 'champ_select_update') {
              updateChampSelect(data.payload);
            } else if (data.type === 'simulation_status') {
              setIsSimulating(data.payload.isSimulating);
            } else if (data.type === 'connection_status') {
              updateConnection(data.payload);
            }
          } catch (e) {}
        };

        ws.onclose = () => {
          setWsConnected(false);
          reconnectTimeout = setTimeout(connect, 3000);
        };

        ws.onerror = () => {
          ws?.close();
        };
      } catch (e) {
        reconnectTimeout = setTimeout(connect, 3000);
      }
    }

    connect();

    return () => {
      clearTimeout(reconnectTimeout);
      if (ws) ws.close();
    };
  }, [getActiveOverlay, updateConnection, updateInGame, updateChampSelect]);

  // Sync config updates over WebSocket to OBS whenever the store updates
  const activeOverlay = getActiveOverlay();
  useEffect(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && activeOverlay) {
      wsRef.current.send(JSON.stringify({ type: 'config_update', payload: activeOverlay }));
    }
  }, [activeOverlay]);

  const toggleSimulation = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'toggle_simulation' }));
    } else {
      setIsSimulating(!isSimulating);
    }
  };

  return (
    <div className="flex h-screen bg-[#0a0c16] text-gray-100 font-sans select-none overflow-hidden">
      {/* ── Sidebar ── */}
      <aside className="flex flex-col w-64 bg-gray-950/90 border-r border-gray-800/80">
        {/* Brand Header */}
        <div className="px-6 py-6 border-b border-gray-800/80 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-pink-500 flex items-center justify-center shadow-lg shadow-indigo-600/30">
            <span className="text-lg">🎮</span>
          </div>
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-white leading-none">
              League Overlay
            </h1>
            <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider">
              Broadcast Manager
            </span>
          </div>
        </div>

        {/* Status Indicators */}
        <div className="px-5 py-4 border-b border-gray-800/80 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-gray-400">Servidor Local (OBS)</span>
            <div className="flex items-center gap-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  wsConnected ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-red-400'
                }`}
              />
              <span className={wsConnected ? 'text-emerald-400 font-semibold' : 'text-gray-400'}>
                {wsConnected ? 'Ativo' : 'Offline'}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-gray-400">Modo Simulação</span>
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                isSimulating ? 'bg-amber-500/20 text-amber-300' : 'bg-gray-800 text-gray-500'
              }`}
            >
              {isSimulating ? 'Ligado' : 'Desligado'}
            </span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex-1 px-3 py-4 space-y-1.5">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center gap-3.5 px-4 py-3 rounded-xl text-xs font-bold uppercase tracking-wider transition-all ${
                activeTab === item.id
                  ? 'bg-gradient-to-r from-indigo-600 to-indigo-700 text-white shadow-md shadow-indigo-600/20'
                  : 'text-gray-400 hover:text-white hover:bg-gray-900/60'
              }`}
            >
              <span className="text-base">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-800/80 text-[11px] text-gray-500 flex justify-between items-center">
          <span>Versão 1.0.0</span>
          <span className="text-gray-400 font-semibold">1080p Ready</span>
        </div>
      </aside>

      {/* ── Main Content Area ── */}
      <main className="flex-1 overflow-y-auto p-8 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(120,119,198,0.08),rgba(255,255,255,0))]">
        {activeTab === 'dashboard' && (
          <Dashboard
            onNavigate={setActiveTab}
            isSimulating={isSimulating}
            onToggleSimulation={toggleSimulation}
          />
        )}
        {activeTab === 'editor' && <OverlayEditor />}
        {activeTab === 'config' && <ConfigPanel />}
        {activeTab === 'overlays' && <OverlaysList />}
      </main>
    </div>
  );
}
