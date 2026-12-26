import { useCallback, useEffect, useState } from 'react';

export type AppRoute = 'plano' | 'mercado' | 'raio-x' | 'historico' | 'importar';

export interface ParsedHashRoute {
  readonly route: AppRoute;
  readonly query: URLSearchParams;
}

function parseHash(rawHash: string): ParsedHashRoute {
  const cleaned = rawHash.replace(/^#/, '') || '/';
  const [pathPart = '/', queryPart = ''] = cleaned.split('?');
  const normalizedPath = pathPart.replace(/\/+$/, '') || '/';
  const query = new URLSearchParams(queryPart);

  if (normalizedPath === '/mercado') {
    return { route: 'mercado', query };
  }
  if (normalizedPath === '/raio-x') {
    return { route: 'raio-x', query };
  }
  if (normalizedPath === '/historico') {
    return { route: 'historico', query };
  }
  if (normalizedPath === '/importar') {
    return { route: 'importar', query };
  }
  return { route: 'plano', query };
}

export function useHashRoute(): {
  route: AppRoute;
  query: URLSearchParams;
  navigate: (target: AppRoute) => void;
} {
  const [parsed, setParsed] = useState<ParsedHashRoute>(() =>
    parseHash(typeof window !== 'undefined' ? window.location.hash : '#/'),
  );

  useEffect(() => {
    const onHashChange = () => {
      setParsed(parseHash(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((target: AppRoute) => {
    const nextHash =
      target === 'plano'
        ? '#/'
        : target === 'mercado'
          ? '#/mercado'
          : target === 'raio-x'
            ? '#/raio-x'
            : target === 'historico'
              ? '#/historico'
              : '#/importar';
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    } else {
      setParsed(parseHash(nextHash));
    }
  }, []);

  return { route: parsed.route, query: parsed.query, navigate };
}
