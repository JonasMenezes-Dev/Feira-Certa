import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : 'Erro inesperado ao carregar o app.';
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[Feira Certa] Erro capturado pela ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100dvh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            backgroundColor: '#F7F1E8',
            color: '#1E130C',
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          <div
            style={{
              maxWidth: '420px',
              width: '100%',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E4D5C3',
              borderRadius: '24px',
              padding: '24px',
              boxShadow: '0 8px 24px rgba(36,21,13,0.08)',
            }}
          >
            <h1 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '8px' }}>
              Ops! Algo travou ao abrir o Feira Certa
            </h1>
            <p style={{ fontSize: '14px', color: '#6B5140', marginBottom: '16px', lineHeight: 1.5 }}>
              Seus dados continuam salvos no aparelho. Tente recarregar a página abaixo.
            </p>
            {this.state.message && (
              <pre
                style={{
                  fontSize: '12px',
                  backgroundColor: '#F7F1E8',
                  padding: '10px 12px',
                  borderRadius: '12px',
                  overflowX: 'auto',
                  marginBottom: '16px',
                  color: '#A82E26',
                }}
              >
                {this.state.message}
              </pre>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                width: '100%',
                minHeight: '48px',
                borderRadius: '16px',
                backgroundColor: '#24150D',
                color: '#FAF3E8',
                fontWeight: 600,
                fontSize: '15px',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Recarregar Feira Certa
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Elemento #root não encontrado no DOM.');
}

createRoot(rootEl).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
