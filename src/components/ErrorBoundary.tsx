import React from 'react';

interface State { error: Error | null }

/** Prevents a render error from blanking the whole window. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[UI] render error', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="p-8 text-gray-200">
        <h2 className="text-lg font-bold text-red-400 mb-2">Erro ao exibir esta tela</h2>
        <pre className="text-xs text-gray-400 whitespace-pre-wrap mb-4">{this.state.error.message}</pre>
        <button
          onClick={() => this.setState({ error: null })}
          className="px-4 py-2 bg-indigo-600 rounded-lg text-sm font-semibold"
        >
          Tentar novamente
        </button>
      </div>
    );
  }
}
