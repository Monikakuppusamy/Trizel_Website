'use client';

import { useState, useTransition } from 'react';

import { Coins } from 'lucide-react';

import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Label } from '@kit/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';

import { setBaseCurrencyAction } from '~/home/[account]/settings/_lib/server/base-currency-actions';

/**
 * Sentinel for the "no explicit choice" option. Radix Select cannot hold an
 * empty-string value, and `null` is not a valid SelectItem value, so the
 * inherit case needs a stand-in that is mapped back to null on save.
 */
const INHERIT = '__inherit__';

export interface CurrencyOption {
  code: string;
  description: string | null;
}

interface BaseCurrencyCardProps {
  /** The account row to write to — a team account, or the user's personal account. */
  accountId: string;
  /** Explicit value stored on that row. null means it is inheriting. */
  currentValue: string | null;
  /**
   * The effective value *for this scope* once inheritance is applied — for
   * 'team' that is `team ?? app default`, deliberately ignoring the viewer's
   * own override, since this card speaks for the whole organisation.
   */
  resolvedValue: string;
  currencies: CurrencyOption[];
  /**
   * 'team' writes the organisation default; 'personal' writes a per-user
   * override that wins over it. Only the copy differs.
   */
  scope: 'team' | 'personal';
  /** Render the control read-only — used when the viewer lacks settings.manage. */
  disabled?: boolean;
}

export function BaseCurrencyCard({
  accountId,
  currentValue,
  resolvedValue,
  currencies,
  scope,
  disabled = false,
}: BaseCurrencyCardProps) {
  const [selected, setSelected] = useState(currentValue ?? INHERIT);
  const [saved, setSaved] = useState(currentValue ?? INHERIT);
  const [isPending, startTransition] = useTransition();

  const isPersonal = scope === 'personal';
  const hasChanges = selected !== saved;

  const handleSave = () => {
    startTransition(async () => {
      try {
        await setBaseCurrencyAction({
          accountId,
          baseCurrency: selected === INHERIT ? null : selected,
        });

        setSaved(selected);
        toast.success('Base currency updated');
      } catch (error) {
        console.error('[base-currency] update failed:', error);
        toast.error('Failed to update the base currency');
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Coins className="h-5 w-5" />
          <CardTitle>Base Currency</CardTitle>
        </div>
        <CardDescription>
          {isPersonal
            ? 'Your reporting currency. This overrides your organisation’s setting wherever amounts are shown to you.'
            : 'The default reporting currency for everyone in this organisation. Individual members can override it in their own settings.'}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="base-currency">Currency</Label>

          <Select
            value={selected}
            onValueChange={setSelected}
            disabled={disabled || isPending}
          >
            <SelectTrigger
              id="base-currency"
              className="w-[320px] max-w-full"
              data-test="base-currency-select"
            >
              <SelectValue />
            </SelectTrigger>

            <SelectContent className="max-h-[300px]">
              <SelectItem value={INHERIT}>
                {isPersonal
                  ? `Use each organisation's setting`
                  : `Use application default (${resolvedValue})`}
              </SelectItem>

              {currencies.map((currency) => (
                <SelectItem key={currency.code} value={currency.code}>
                  {currency.code}
                  {currency.description ? ` — ${currency.description}` : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <p className="text-muted-foreground text-sm" data-test="base-currency-resolved">
          {isPersonal ? (
            currentValue === null ? (
              <>
                Amounts follow each organisation&apos;s own base currency, falling
                back to <strong>{resolvedValue}</strong> where none is set.
              </>
            ) : (
              <>
                Amounts are shown to you in <strong>{resolvedValue}</strong> in every
                workspace.
              </>
            )
          ) : (
            <>
              Members without their own override see amounts in{' '}
              <strong>{resolvedValue}</strong>
              {currentValue === null ? ', the application default.' : '.'}
            </>
          )}
        </p>

        {currencies.length === 0 && (
          <p className="text-muted-foreground text-sm">
            No currencies are configured yet. A super admin can add them under
            Admin → Currencies.
          </p>
        )}
      </CardContent>

      <CardFooter>
        <Button
          onClick={handleSave}
          disabled={disabled || isPending || !hasChanges}
          data-test="base-currency-save"
        >
          {isPending ? (
            <>
              <Spinner className="mr-2 h-4 w-4" />
              Saving...
            </>
          ) : (
            'Save'
          )}
        </Button>
      </CardFooter>
    </Card>
  );
}
