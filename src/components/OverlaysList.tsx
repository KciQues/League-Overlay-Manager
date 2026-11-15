import React from 'react';

export const OverlaysList: React.FC = () => {
  const overlays = [
    {
      id: 'champselect',
      title: 'Seleção de Campeões (Pick & Ban)',
      url: 'http://localhost:3030/overlay/champselect',
      description:
        'Exibe a tela completa de picks e bans da série, splash arts dinâmicas, bans no topo, nomes dos jogadores da API, coaches e placar MD1/MD3/MD5.',
      resolution: '1920 x 1080',
    },
    {
      id: 'ingame',
      title: 'In-Game HUD (Placar, Ouro & KDA)',
      url: 'http://localhost:3030/overlay/ingame',
      description:
        'Barra superior com ouro total, abates, dragões e placar BoX, além de scoreboard inferior com status dos 10 jogadores, itens e respawn timer.',
      resolution: '1920 x 1080',
    },
  ];

  const copyUrl = (url: string) => {
    navigator.clipboard.writeText(url);
    alert('URL copiada!');
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto pb-12">
      <div>
        <h2 className="text-2xl font-bold text-white tracking-wide">
          Integração com OBS Studio & Softwares de Transmissão
        </h2>
        <p className="text-sm text-gray-400 mt-1">
          Utilize as URLs abaixo como <strong>Navegador (Browser Source)</strong> na sua cena do OBS.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6">
        {overlays.map((item) => (
          <div
            key={item.id}
            className="p-6 rounded-2xl bg-gray-900/80 border border-gray-800 space-y-4"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-white">{item.title}</h3>
                <p className="text-xs text-gray-400 mt-1">{item.description}</p>
              </div>
              <button
                onClick={() => copyUrl(item.url)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl transition-colors shadow-md shadow-indigo-600/20 whitespace-nowrap self-start md:self-center"
              >
                Copiar URL do OBS
              </button>
            </div>

            <div className="p-3 bg-gray-950 rounded-xl border border-gray-800 flex items-center justify-between">
              <code className="text-xs text-blue-400 font-mono select-all">{item.url}</code>
              <span className="text-[11px] text-gray-500 bg-gray-800 px-2 py-0.5 rounded">
                {item.resolution}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* OBS Step by Step Tutorial */}
      <div className="p-6 rounded-2xl bg-gray-900/50 border border-gray-800 space-y-4">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <span>📖</span> Como configurar no OBS Studio (Passo a Passo)
        </h3>

        <ol className="list-decimal list-inside space-y-2 text-xs text-gray-300 leading-relaxed">
          <li>
            Abra o <strong>OBS Studio</strong> e selecione a sua cena de transmissão (ex: <em>Draft</em> ou <em>Partida</em>).
          </li>
          <li>
            No painel <strong>Fontes (Sources)</strong>, clique no botão <strong>+</strong> e selecione <strong>Navegador (Browser)</strong>.
          </li>
          <li>
            Dê um nome para a fonte (ex: <em>Overlay Seleção</em> ou <em>Overlay In-Game</em>).
          </li>
          <li>
            Cole a URL correspondente (copiada acima) no campo <strong>URL</strong>.
          </li>
          <li>
            Defina a <strong>Largura (Width)</strong> como <code className="text-indigo-400">1920</code> e a <strong>Altura (Height)</strong> como <code className="text-indigo-400">1080</code>.
          </li>
          <li>
            Marque a opção <strong>Desativar fonte quando não visível</strong> (opcional) e clique em <strong>OK</strong>.
          </li>
          <li>
            Posicione a fonte do overlay <strong>acima</strong> da captura de tela do jogo League of Legends. Como os overlays têm fundo transparente, eles se encaixarão perfeitamente sobre a transmissão!
          </li>
        </ol>
      </div>
    </div>
  );
};
