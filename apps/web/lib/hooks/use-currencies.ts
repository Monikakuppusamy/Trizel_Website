import { useQuery } from '@tanstack/react-query';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

export interface Currency {
  id: string;
  currency_code: string;
  description: string | null;
}

// Common currency symbols mapping
const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  CNY: '¥',
  INR: '₹',
  AUD: 'A$',
  CAD: 'C$',
  CHF: 'CHF',
  HKD: 'HK$',
  SGD: 'S$',
  KRW: '₩',
  MXN: 'MX$',
  BRL: 'R$',
  AED: 'د.إ',
  SAR: '﷼',
  THB: '฿',
  MYR: 'RM',
  PHP: '₱',
  IDR: 'Rp',
  VND: '₫',
  NZD: 'NZ$',
  ZAR: 'R',
  SEK: 'kr',
  NOK: 'kr',
  DKK: 'kr',
  PLN: 'zł',
  TRY: '₺',
  RUB: '₽',
  TWD: 'NT$',
};

/**
 * Get the currency symbol for a given currency code
 */
export function getCurrencySymbol(currencyCode: string): string {
  return CURRENCY_SYMBOLS[currencyCode.toUpperCase()] || currencyCode;
}

/**
 * Hook to fetch currencies from the database
 */
export function useCurrencies() {
  const supabase = useSupabase();

  return useQuery({
    queryKey: ['currencies'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('currencies')
        .select('*')
        .order('currency_code', { ascending: true });

      if (error) {
        console.error('Error fetching currencies:', error);
        throw error;
      }

      return data as Currency[];
    },
    staleTime: 10 * 60 * 1000, // 10 minutes - currencies rarely change
  });
}

/**
 * Hook to get currency options formatted for select components
 */
export function useCurrencyOptions() {
  const { data: currencies, isLoading, error } = useCurrencies();

  const options = currencies?.map((currency) => ({
    value: currency.currency_code,
    label: `${currency.currency_code}${currency.description ? ` - ${currency.description}` : ''}`,
    symbol: getCurrencySymbol(currency.currency_code),
  })) ?? [];

  return {
    options,
    isLoading,
    error,
    getCurrencySymbol,
  };
}
