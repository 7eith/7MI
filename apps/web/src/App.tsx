import { useQuery } from '@tanstack/react-query';

import { HomeView } from './components/HomeView';
import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { api } from './lib/api';

export function App() {
  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: api.health,
    refetchInterval: 15_000,
  });

  const configQuery = useQuery({
    queryKey: ['config'],
    queryFn: api.config,
    staleTime: Number.POSITIVE_INFINITY,
  });

  const loading = healthQuery.isFetching || configQuery.isFetching;
  const error = healthQuery.isError;

  return (
    <div className="flex h-full min-h-screen bg-bg text-text">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          healthOk={healthQuery.data?.status === 'ok'}
          loading={loading}
          error={error}
          onRefresh={() => {
            void healthQuery.refetch();
            void configQuery.refetch();
          }}
        />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8">
          <HomeView
            health={healthQuery.data}
            config={configQuery.data}
            error={error}
            loading={loading}
          />

          <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-5 pb-2 text-[11px] text-faint">
            <span>7MI · Phase 0 · Socle technique</span>
            <span className="font-mono">ARCHITECTURE.md · moonrepo</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
