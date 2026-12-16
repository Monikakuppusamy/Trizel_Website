import React from 'react';
import { render, RenderOptions } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { createInstance } from 'i18next';
// Mock SupabaseProvider for testing
const SupabaseProvider = ({ children, client }: any) => children;
import { createMockSupabaseClient } from './supabase-mock';

interface TestProviderProps {
  children: React.ReactNode;
  supabaseClient?: ReturnType<typeof createMockSupabaseClient>;
  queryClient?: QueryClient;
  i18n?: any;
}

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

function createTestI18n() {
  const instance = createInstance();
  
  instance.init({
    lng: 'en',
    fallbackLng: 'en',
    ns: ['common', 'auth', 'account', 'teams'],
    defaultNS: 'common',
    interpolation: {
      escapeValue: false,
    },
    resources: {
      en: {
        common: {
          routes: {
            home: 'Home',
            dashboard: 'Dashboard',
          },
        },
        auth: {},
        account: {},
        teams: {},
      },
    },
  });

  return instance;
}

export function TestProviders({
  children,
  supabaseClient = createMockSupabaseClient(),
  queryClient = createTestQueryClient(),
  i18n = createTestI18n(),
}: TestProviderProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <SupabaseProvider client={supabaseClient}>
          {children}
        </SupabaseProvider>
      </I18nextProvider>
    </QueryClientProvider>
  );
}

const customRender = (
  ui: React.ReactElement,
  options?: Omit<RenderOptions, 'wrapper'> & {
    supabaseClient?: ReturnType<typeof createMockSupabaseClient>;
    queryClient?: QueryClient;
    i18n?: any;
  },
) => {
  const { supabaseClient, queryClient, i18n, ...renderOptions } = options || {};

  return render(ui, {
    wrapper: ({ children }) => (
      <TestProviders
        supabaseClient={supabaseClient}
        queryClient={queryClient}
        i18n={i18n}
      >
        {children}
      </TestProviders>
    ),
    ...renderOptions,
  });
};

// Re-export everything from testing library
export * from '@testing-library/react';
export { customRender as render };