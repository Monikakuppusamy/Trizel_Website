'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle,
  Package,
  MapPin,
  DollarSign,
  Calendar,
  TrendingUp,
  AlertTriangle,
  Upload,
  Truck,
  Clock,
  XCircle,
  ShieldAlert,
  ArrowRightLeft,
  Info,
  Loader2,
  Percent,
  X,
} from 'lucide-react';

import { useChargeCodes, type ChargeCode } from '~/lib/hooks/use-charge-codes';
import { ChargeCodeSelect } from './charge-code-select';
import type { ChargeCode as RateCardChargeCode } from '../_lib/types';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Input } from '@kit/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { ScrollArea } from '@kit/ui/scroll-area';
import { Checkbox } from '@kit/ui/checkbox';
import { Label } from '@kit/ui/label';

import { ValidationResult, ValidationError } from '../_lib/rate-card-validation';

interface ParsedCharge {
  name: string;
  amount: number;
  type: 'origin' | 'ptp' | 'destination' | 'management';
  chargeCode?: string;
  vendorChargeName?: string;
  currency?: string;
  uom?: string;
  // For percentage UoM charges: Trizel charge code UUIDs this % applies to.
  // Populated by the PCT applies-to selector in this preview component.
  baseChargeCodeIds?: string[];
}

interface ParsedLanePair {
  originCountry: string;
  originLocation: string;
  originPort: string;
  destinationCountry: string;
  destinationLocation: string;
  destinationPort: string;
  serviceType: string;
  containerType: string;
  incoterm: string;
  currency: string;
  transitTime: number;
  charges: ParsedCharge[];
  serviceScope?: string;
  shippingLine?: string;
  laneValidFrom?: string;
  laneValidTo?: string;
  dndOrigin?: number;
  dndDestination?: number;
}

interface ParsedRateCard {
  rateCardName: string;
  supplierCode: string;
  forwarderName: string;
  effectiveFrom: string;
  effectiveTo: string;
  lanes: ParsedLanePair[];
}

interface ValidationWarning {
  type: 'warning' | 'error' | 'info';
  message: string;
  count?: number;
}

// Interface for tracking charge details with currency
interface ChargeDetail {
  identifier: string;
  name: string;
  currencies: Set<string>;
  uoms: Set<string>;
  totalByCurrency: Record<string, number>;
  count: number;
}

interface RateCardPreviewProps {
  parsedData: ParsedRateCard[];
  onConfirm: (options?: {
    needsReview?: boolean;
    validationWarnings?: ValidationError[];
    // Map from unique-pct-charge key → Trizel charge code UUIDs selected
    // as the base for that percentage charge. Key shape is
    // `${chargeCode}|${uom}|${currency}`. Applied to every ParsedCharge
    // matching that key across all lanes before the upload action runs.
    pctSelections?: Record<string, string[]>;
  }) => void;
  onCancel: () => void;
  onParsedDataChange?: (data: ParsedRateCard[]) => void;
  isSubmitting?: boolean;
  vendorName?: string;
  validationResult?: ValidationResult;
  baseCurrency?: string;
}

// Unique percentage charge key — groups all same (chargeCode, uom, currency)
// percentage charges across lanes so the vendor makes one applies-to
// selection per vendor charge code instead of per-lane (62 picks for a
// 62-lane Lovisa upload).
function pctKey(charge: Pick<ParsedCharge, 'chargeCode' | 'uom' | 'currency'>): string {
  return `${charge.chargeCode ?? ''}|${charge.uom ?? ''}|${charge.currency ?? ''}`;
}

export function RateCardPreview({
  parsedData,
  onConfirm,
  onCancel,
  onParsedDataChange,
  isSubmitting = false,
  vendorName = 'Vendor',
  validationResult,
  baseCurrency,
}: RateCardPreviewProps) {
  const [activeTab, setActiveTab] = useState('summary');
  const [acknowledgeWarnings, setAcknowledgeWarnings] = useState(false);
  const [liveRates, setLiveRates] = useState<Record<string, number> | null>(null);
  const [ratesLoading, setRatesLoading] = useState(false);
  const [ratesFetchFailed, setRatesFetchFailed] = useState(false);

  // PCT applies-to state — keyed by `${chargeCode}|${uom}|${currency}`,
  // value is the list of selected Trizel charge code UUIDs the percentage
  // should apply to. One selection covers every lane that carries this
  // same percentage charge (see pctKey + uniquePctCharges below).
  const [pctSelections, setPctSelections] = useState<Record<string, string[]>>({});

  // Load all active Trizel charge codes for the applies-to dropdown.
  // useChargeCodes is cached via react-query and shared across the page.
  const { data: chargeCodesData, isLoading: chargeCodesLoading } = useChargeCodes();
  const chargeCodes = useMemo<ChargeCode[]>(() => chargeCodesData ?? [], [chargeCodesData]);

  // Adapt the ChargeCode shape to the RateCardChargeCode shape expected by
  // the reusable <ChargeCodeSelect> component.
  const chargeCodesForSelect = useMemo<RateCardChargeCode[]>(() => {
    return chargeCodes.map((cc) => ({
      id: cc.id,
      charge_code: cc.charge_code,
      charge_name: cc.charge_name,
      charge_display_name: cc.charge_display_name,
      segment: cc.segment,
    } as unknown as RateCardChargeCode));
  }, [chargeCodes]);

  // Derive the unique set of percentage charges across all lanes. Same
  // (chargeCode, uom, currency) tuple collapses to ONE row in the UI so
  // the vendor picks applies-to once per vendor percentage code instead
  // of once per lane.
  const uniquePctCharges = useMemo(() => {
    const map = new Map<string, {
      key: string;
      chargeCode: string;
      chargeName: string;
      uom: string;
      currency: string;
      amount: number;
      laneCount: number;
    }>();
    for (const rc of parsedData) {
      for (const lane of rc.lanes) {
        for (const charge of lane.charges) {
          if (charge.uom === 'PCT') {
            const key = pctKey(charge);
            const existing = map.get(key);
            if (existing) {
              existing.laneCount += 1;
            } else {
              map.set(key, {
                key,
                chargeCode: charge.chargeCode ?? '',
                chargeName: charge.vendorChargeName || charge.name,
                uom: charge.uom ?? 'PCT',
                currency: charge.currency ?? '',
                amount: charge.amount,
                laneCount: 1,
              });
            }
          }
        }
      }
    }
    return Array.from(map.values());
  }, [parsedData]);

  const hasPctCharges = uniquePctCharges.length > 0;

  // Hard-block gate: every unique percentage charge must have at least one
  // base charge code selected. Combined with the existing canProceed gate
  // below to keep the confirm button disabled until this is satisfied.
  const allPctHaveBases = useMemo(() => {
    if (!hasPctCharges) return true;
    return uniquePctCharges.every((c) => {
      const selected = pctSelections[c.key];
      return Array.isArray(selected) && selected.length > 0;
    });
  }, [uniquePctCharges, hasPctCharges, pctSelections]);

  // Calculate statistics
  const totalLanes = parsedData.reduce((sum, rc) => sum + rc.lanes.length, 0);
  const uniqueCharges = new Set<string>();
  const chargesBySegment = {
    origin: new Set<string>(),
    ptp: new Set<string>(),
    destination: new Set<string>(),
    management: new Set<string>()
  };

  // Track detailed charge information including currencies
  const chargeDetailsBySegment: Record<string, Map<string, ChargeDetail>> = {
    origin: new Map(),
    ptp: new Map(),
    destination: new Map(),
    management: new Map()
  };

  parsedData.forEach(rc => {
    rc.lanes.forEach(lane => {
      lane.charges.forEach(charge => {
        const chargeIdentifier = charge.chargeCode || charge.name;
        const chargeName = charge.vendorChargeName || charge.name;
        const currency = charge.currency || 'USD';

        uniqueCharges.add(chargeIdentifier);
        chargesBySegment[charge.type].add(chargeIdentifier);

        // Track detailed information
        const segmentMap = chargeDetailsBySegment[charge.type]!;
        if (!segmentMap.has(chargeIdentifier)) {
          segmentMap.set(chargeIdentifier, {
            identifier: chargeIdentifier,
            name: chargeName,
            currencies: new Set([currency]),
            uoms: new Set([charge.uom || '']),
            totalByCurrency: { [currency]: charge.amount },
            count: 1
          });
        } else {
          const detail = segmentMap.get(chargeIdentifier)!;
          detail.currencies.add(currency);
          if (charge.uom) detail.uoms.add(charge.uom);
          detail.totalByCurrency[currency] = (detail.totalByCurrency[currency] || 0) + charge.amount;
          detail.count++;
        }
      });
    });
  });

  // Get unique currencies used across all charges
  const allCurrencies = new Set<string>();
  parsedData.forEach(rc => {
    rc.lanes.forEach(lane => {
      lane.charges.forEach(charge => {
        allCurrencies.add(charge.currency || 'USD');
      });
    });
  });
  const isMultiCurrency = allCurrencies.size > 1;

  // Determine the effective base currency (from prop, or from the first rate card's lane currency, or USD)
  const effectiveBaseCurrency = baseCurrency || parsedData[0]?.lanes[0]?.currency || 'USD';

  // Fetch live exchange rates when multi-currency is detected
  useEffect(() => {
    if (!isMultiCurrency) return;

    const nonBaseCurrencies = Array.from(allCurrencies).filter(
      (c) => c !== effectiveBaseCurrency,
    );

    if (nonBaseCurrencies.length === 0) return;

    const fetchRates = async () => {
      setRatesLoading(true);
      setRatesFetchFailed(false);

      try {
        const response = await fetch(
          `/api/exchange-rates?base=${effectiveBaseCurrency}&currencies=${nonBaseCurrencies.join(',')}`,
        );

        if (!response.ok) {
          throw new Error(`Failed to fetch rates: ${response.status}`);
        }

        const data = await response.json();
        setLiveRates(data.rates);
      } catch {
        setRatesFetchFailed(true);
        setLiveRates(null);
      } finally {
        setRatesLoading(false);
      }
    };

    fetchRates();
  }, [isMultiCurrency, effectiveBaseCurrency]);

  // Validation warnings (legacy - for non-validation checks)
  const warnings: ValidationWarning[] = [];

  // Check for missing transit times
  const missingTransitTime = parsedData.reduce((count, rc) =>
    count + rc.lanes.filter(l => !l.transitTime || l.transitTime === 0).length, 0
  );

  if (missingTransitTime > 0) {
    warnings.push({
      type: 'warning',
      message: `${missingTransitTime} lane(s) missing transit time`,
      count: missingTransitTime
    });
  }

  // Check for unmapped charge codes
  const unmappedCharges = Array.from(uniqueCharges).filter(code =>
    code.includes('9999') || code.toLowerCase().includes('other')
  );

  if (unmappedCharges.length > 0) {
    warnings.push({
      type: 'info',
      message: `${unmappedCharges.length} charge code(s) will be saved as "Other"`,
      count: unmappedCharges.length
    });
  }

  // Add info about multi-currency if applicable
  if (isMultiCurrency) {
    warnings.push({
      type: 'info',
      message: `Multi-currency rate card: ${Array.from(allCurrencies).join(', ')}`,
      count: allCurrencies.size
    });
  }

  // Check date validity
  const today = new Date();
  parsedData.forEach(rc => {
    const effectiveFrom = new Date(rc.effectiveFrom);
    const effectiveTo = new Date(rc.effectiveTo);

    if (effectiveFrom > effectiveTo) {
      warnings.push({
        type: 'error',
        message: `Invalid date range for ${rc.rateCardName}`,
      });
    }

    if (effectiveTo < today) {
      warnings.push({
        type: 'warning',
        message: `Rate card ${rc.rateCardName} has already expired`,
      });
    }
  });

  // Sample lanes for preview
  const sampleLanes = parsedData[0]?.lanes.slice(0, 10) || [];

  // Format currency amounts
  const formatAmount = (amount: number, currency: string) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    }).format(amount);
  };

  // Calculate total charges for a lane (with optional base currency conversion)
  const calculateTotalCharges = (charges: ParsedCharge[]) => {
    const chargesByCurrency = charges.reduce((acc, charge) => {
      const currency = charge.currency || 'USD';
      acc[currency] = (acc[currency] || 0) + charge.amount;
      return acc;
    }, {} as Record<string, number>);

    return Object.entries(chargesByCurrency)
      .map(([currency, amount]) => formatAmount(amount, currency))
      .join(' + ');
  };

  // Calculate estimated base currency total when live rates are available
  const calculateEstimatedBaseCurrencyTotal = (): number | null => {
    if (!isMultiCurrency || !liveRates) return null;

    let total = 0;
    parsedData.forEach((rc) => {
      rc.lanes.forEach((lane) => {
        lane.charges.forEach((charge) => {
          const chargeCurrency = charge.currency || 'USD';
          if (chargeCurrency === effectiveBaseCurrency) {
            total += charge.amount;
          } else {
            // liveRates maps FROM base currency TO target. We need the inverse
            // since the charge is in chargeCurrency and we want effectiveBaseCurrency.
            // The API returns rates from effectiveBaseCurrency to other currencies.
            // So rate = how many chargeCurrency per 1 effectiveBaseCurrency.
            // To convert chargeCurrency to baseCurrency: amount / rate.
            const rate = liveRates[chargeCurrency];
            if (rate && rate > 0) {
              total += charge.amount / rate;
            } else {
              // Fallback: add raw amount (conversion unavailable)
              total += charge.amount;
            }
          }
        });
      });
    });

    return total;
  };

  const estimatedBaseCurrencyTotal = calculateEstimatedBaseCurrencyTotal();

  // Determine blocking status based on validation result.
  // IMPORTANT: missing PCT applies-to selections are surfaced as validation
  // errors with field='baseChargeCodeIds' from validateRateCardFormats. We
  // filter them out of the blocking check here because this component
  // provides the selector UI that resolves them — the derived
  // `allPctHaveBases` gate is the source of truth for whether confirm
  // should be enabled for PCT specifically.
  const nonPctBlockingErrors = useMemo(() => {
    return (validationResult?.errors ?? []).filter(
      (e) => e.field !== 'baseChargeCodeIds' && e.severity === 'error',
    );
  }, [validationResult?.errors]);

  const hasBlockingErrors =
    (validationResult?.hasBlockingErrors ?? false) && nonPctBlockingErrors.length > 0;
  const hasValidationErrors = (validationResult?.errors?.length || 0) > 0;
  const hasValidationWarnings = (validationResult?.warnings?.length || 0) > 0;
  const hasLegacyErrors = warnings.filter(w => w.type === 'error').length > 0;

  // Can proceed if:
  // 1. No blocking format errors (excluding PCT which is handled by the selector) AND
  // 2. No legacy errors AND
  // 3. Either no warnings OR user acknowledged warnings AND
  // 4. Every percentage charge has at least one base charge code selected
  const canProceed = !hasBlockingErrors && !hasLegacyErrors &&
    (!hasValidationWarnings || acknowledgeWarnings) &&
    allPctHaveBases;

  // Will need review if there are warnings that were acknowledged
  const willNeedReview = hasValidationWarnings && acknowledgeWarnings;

  // Handle confirm with needsReview option and pass validation warnings
  const handleConfirm = () => {
    onConfirm({
      needsReview: willNeedReview,
      validationWarnings: willNeedReview ? validationResult?.warnings : undefined,
      // Pass PCT applies-to selections back to the parent so it can enrich
      // every matching ParsedCharge before calling startRateCardUploadAction.
      pctSelections: hasPctCharges ? pctSelections : undefined,
    });
  };

  // Handlers for the PCT applies-to multi-select tag UI.
  const addPctBase = (pctChargeKey: string, chargeCodeId: string) => {
    setPctSelections((prev) => {
      const current = prev[pctChargeKey] ?? [];
      if (current.includes(chargeCodeId)) return prev;
      return { ...prev, [pctChargeKey]: [...current, chargeCodeId] };
    });
  };

  const removePctBase = (pctChargeKey: string, chargeCodeId: string) => {
    setPctSelections((prev) => {
      const current = prev[pctChargeKey] ?? [];
      return { ...prev, [pctChargeKey]: current.filter((id) => id !== chargeCodeId) };
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Rate Card Upload Preview</h2>
          <p className="text-muted-foreground">
            Review the parsed data before confirming the upload
          </p>
        </div>
      </div>

      {/* Multi-Currency Estimated Totals */}
      {isMultiCurrency && (
        <Card className="border-blue-200 bg-blue-50/50 dark:border-blue-800 dark:bg-blue-950/20">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <ArrowRightLeft className="h-4 w-4 text-blue-600" />
                Estimated Base Currency Total
              </CardTitle>
              <Badge
                variant="secondary"
                className="bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300"
                data-test="exchange-rate-lock-badge"
              >
                <Info className="mr-1 h-3 w-3" />
                Exchange rates will be locked at time of upload
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            {ratesLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Fetching live exchange rates...
              </div>
            ) : ratesFetchFailed ? (
              <div className="text-sm text-muted-foreground">
                <p>
                  Unable to fetch live exchange rates. Totals shown in mixed
                  currencies:
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {Array.from(allCurrencies).map((currency) => {
                    const currencyTotal = parsedData.reduce(
                      (sum, rc) =>
                        sum +
                        rc.lanes.reduce(
                          (laneSum, lane) =>
                            laneSum +
                            lane.charges
                              .filter(
                                (c) => (c.currency || 'USD') === currency,
                              )
                              .reduce((cSum, c) => cSum + c.amount, 0),
                          0,
                        ),
                      0,
                    );
                    return (
                      <Badge key={currency} variant="outline">
                        {formatAmount(currencyTotal, currency)}
                      </Badge>
                    );
                  })}
                </div>
              </div>
            ) : estimatedBaseCurrencyTotal !== null ? (
              <div>
                <div className="text-2xl font-bold text-blue-700 dark:text-blue-300">
                  {formatAmount(
                    estimatedBaseCurrencyTotal,
                    effectiveBaseCurrency,
                  )}{' '}
                  <span className="text-sm font-normal text-muted-foreground">
                    (estimated)
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2 text-sm text-muted-foreground">
                  {Array.from(allCurrencies)
                    .filter((c) => c !== effectiveBaseCurrency)
                    .map((currency) => {
                      const rate = liveRates?.[currency];
                      return (
                        <span key={currency} className="font-mono text-xs">
                          1 {effectiveBaseCurrency} = {rate?.toFixed(4) ?? '?'}{' '}
                          {currency}
                        </span>
                      );
                    })}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      )}

      {/* Summary Statistics */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Rate Cards</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <span className="text-2xl font-bold">{parsedData.length}</span>
              <Package className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Lane Pairs</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <span className="text-2xl font-bold">{totalLanes}</span>
              <MapPin className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Charge Types</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <span className="text-2xl font-bold">{uniqueCharges.size}</span>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Date Range</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div className="text-sm">
                <div>{parsedData[0]?.effectiveFrom || 'N/A'}</div>
                <div className="text-muted-foreground">to {parsedData[0]?.effectiveTo || 'N/A'}</div>
              </div>
              <Calendar className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Legacy Validation Warnings */}
      {warnings.length > 0 && (
        <div className="space-y-2">
          {warnings.map((warning, index) => (
            <Alert key={index} variant={warning.type === 'error' ? 'destructive' : 'default'}>
              {warning.type === 'error' ? (
                <AlertCircle className="h-4 w-4" />
              ) : warning.type === 'warning' ? (
                <AlertTriangle className="h-4 w-4" />
              ) : (
                <AlertCircle className="h-4 w-4" />
              )}
              <AlertTitle>
                {warning.type === 'error' ? 'Error' : warning.type === 'warning' ? 'Warning' : 'Info'}
              </AlertTitle>
              <AlertDescription>{warning.message}</AlertDescription>
            </Alert>
          ))}
        </div>
      )}

      {/* PCT Applies-To Selector
          Shown when the parsed data contains any percentage charges. The
          vendor picks which Trizel charge code(s) each percentage applies
          to. One selection covers every lane that carries the same
          (chargeCode, uom, currency) percentage charge. Hard-blocks
          confirm until every row has at least one base selected. */}
      {hasPctCharges && (
        <Card className="border-amber-300 bg-amber-50/50 dark:border-amber-700 dark:bg-amber-950/20">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-sm font-medium text-amber-900 dark:text-amber-200">
                  <Percent className="h-4 w-4" />
                  Percentage charges — select what each % applies to
                </CardTitle>
                <CardDescription className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                  Vendors can&apos;t create charge templates, so we collect
                  the &ldquo;applies to&rdquo; selection here. Pick one or
                  more base charge codes for each percentage charge. One
                  selection covers every lane that uses the same percentage
                  charge.
                </CardDescription>
              </div>
              <Badge
                variant={allPctHaveBases ? 'secondary' : 'destructive'}
                className="whitespace-nowrap"
                data-test="pct-applies-to-status-badge"
              >
                {allPctHaveBases
                  ? `${uniquePctCharges.length} selected`
                  : `${uniquePctCharges.filter((c) => !(pctSelections[c.key]?.length)).length} pending`}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            {chargeCodesLoading ? (
              <div className="flex items-center gap-2 text-sm text-amber-800 dark:text-amber-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading charge codes...
              </div>
            ) : chargeCodes.length === 0 ? (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No charge codes available</AlertTitle>
                <AlertDescription>
                  The charge codes catalog returned empty. Percentage
                  charges can&apos;t be resolved without at least one base
                  code. Contact your admin before proceeding.
                </AlertDescription>
              </Alert>
            ) : (
              <div className="space-y-4">
                {uniquePctCharges.map((pct) => {
                  const selectedIds = pctSelections[pct.key] ?? [];
                  const needsSelection = selectedIds.length === 0;
                  return (
                    <div
                      key={pct.key}
                      className={
                        needsSelection
                          ? 'rounded-md border border-destructive/40 bg-background p-3'
                          : 'rounded-md border border-amber-300/60 bg-background p-3 dark:border-amber-700/60'
                      }
                      data-test={`pct-applies-to-row-${pct.chargeCode}`}
                    >
                      <div className="mb-2 flex items-start justify-between gap-2">
                        <div className="min-w-0 text-sm">
                          <div className="font-medium">
                            {pct.chargeCode ? (
                              <span>
                                <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
                                  {pct.chargeCode}
                                </code>{' '}
                                {pct.chargeName}
                              </span>
                            ) : (
                              pct.chargeName
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            {pct.amount}% {pct.currency ? `(${pct.currency})` : ''}
                            {' · '}
                            Applies on{' '}
                            <strong>
                              {pct.laneCount} lane{pct.laneCount !== 1 ? 's' : ''}
                            </strong>
                          </div>
                        </div>
                        {needsSelection ? (
                          <Badge variant="destructive" className="whitespace-nowrap text-xs">
                            Required
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="whitespace-nowrap text-xs">
                            {selectedIds.length} selected
                          </Badge>
                        )}
                      </div>

                      {/* Selected base charges as removable badges */}
                      {selectedIds.length > 0 && (
                        <div className="mb-2 flex flex-wrap gap-1.5">
                          {selectedIds.map((id) => {
                            const cc = chargeCodes.find((c) => c.id === id);
                            return (
                              <span
                                key={id}
                                className="inline-flex items-center gap-1 rounded-md border bg-accent px-2 py-1 text-xs"
                                data-test={`pct-applies-to-selected-${id}`}
                              >
                                <code className="font-mono">{cc?.charge_code ?? '?'}</code>
                                <span className="max-w-[12rem] truncate">
                                  {cc?.charge_name ?? 'Unknown'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => removePctBase(pct.key, id)}
                                  className="ml-1 rounded-sm hover:bg-muted"
                                  aria-label={`Remove ${cc?.charge_name ?? 'base charge'}`}
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      )}

                      {/* Charge code picker — constrained to form-field
                          width so it doesn't stretch the full card width.
                          ChargeCodeSelect's trigger uses w-full internally,
                          so we cap the wrapper to cap the trigger. */}
                      <div className="max-w-sm">
                        <label
                          className="mb-1 block text-xs font-medium text-muted-foreground"
                          htmlFor={`pct-base-select-${pct.chargeCode}`}
                        >
                          {selectedIds.length > 0 ? 'Add another base charge' : 'Base charge'}
                        </label>
                        <ChargeCodeSelect
                          chargeCodes={chargeCodesForSelect}
                          selectedChargeCodeId=""
                          existingCharges={[]}
                          onSelect={(cc) => {
                            if (cc?.id) addPctBase(pct.key, cc.id);
                          }}
                          placeholder="Search charge code..."
                        />
                      </div>
                    </div>
                  );
                })}

                {!allPctHaveBases && (
                  <Alert variant="destructive" className="mt-2">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Selection required</AlertTitle>
                    <AlertDescription>
                      Every percentage charge above must have at least one
                      base charge code selected before you can confirm the
                      upload.
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Detailed Preview Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="summary">Summary</TabsTrigger>
          <TabsTrigger value="lanes">Lane Pairs</TabsTrigger>
          <TabsTrigger value="charges">Charges</TabsTrigger>
          <TabsTrigger value="validation" className="relative">
            Validation
            {(hasValidationErrors || hasValidationWarnings) && (
              <Badge
                variant={hasValidationErrors ? "destructive" : "secondary"}
                className="ml-1 h-5 min-w-5 px-1"
              >
                {(validationResult?.errors?.length || 0) + (validationResult?.warnings?.length || 0)}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="summary">
          <Card>
            <CardHeader>
              <CardTitle>Rate Card Information</CardTitle>
              <CardDescription>Basic details of the uploaded rate card</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {parsedData.map((rc, index) => (
                  <div key={index} className="border rounded-lg p-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-sm text-muted-foreground">Rate Card Name</p>
                        {onParsedDataChange ? (
                          <Input
                            value={rc.rateCardName}
                            onChange={(e) => {
                              const updated = [...parsedData];
                              updated[index] = { ...rc, rateCardName: e.target.value };
                              onParsedDataChange(updated);
                            }}
                            className="h-8 font-medium"
                          />
                        ) : (
                          <p className="font-medium">{rc.rateCardName}</p>
                        )}
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Forwarder</p>
                        <p className="font-medium">{rc.forwarderName}</p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Supplier Code</p>
                        <p className="font-medium">{rc.supplierCode}</p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Total Lanes</p>
                        <p className="font-medium">{rc.lanes.length}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="lanes">
          <Card>
            <CardHeader>
              <CardTitle>Sample Lane Pairs</CardTitle>
              <CardDescription>Showing first 10 lanes from the uploaded data</CardDescription>
            </CardHeader>
            <CardContent>
              <ScrollArea className="h-[400px]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Origin</TableHead>
                      <TableHead>Destination</TableHead>
                      <TableHead>Carrier</TableHead>
                      <TableHead>Container</TableHead>
                      <TableHead>Transit</TableHead>
                      <TableHead>Incoterm</TableHead>
                      <TableHead>Validity</TableHead>
                      <TableHead>Charges</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sampleLanes.map((lane, index) => (
                      <TableRow key={index}>
                        <TableCell>
                          <div className="text-xs">
                            <p className="font-medium">{lane.originPort || 'UNECE'}</p>
                            <p className="text-muted-foreground">{lane.originLocation || 'Port'}</p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs">
                            <p className="font-medium">{lane.destinationPort || 'UNECE'}</p>
                            <p className="text-muted-foreground">{lane.destinationLocation || 'Port'}</p>
                          </div>
                        </TableCell>
                        <TableCell>
                          {lane.shippingLine ? (
                            <div className="flex flex-wrap gap-1">
                              {lane.shippingLine.split('/').map((carrier, idx) => (
                                <Badge key={idx} variant="secondary" className="text-xs">
                                  {carrier.trim()}
                                </Badge>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">{lane.containerType}</TableCell>
                        <TableCell className="text-xs">
                          {lane.transitTime > 0 ? (
                            <div className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              <span>{lane.transitTime}d</span>
                            </div>
                          ) : '-'}
                        </TableCell>
                        <TableCell className="text-xs">
                          <Badge variant="outline" className="text-xs">
                            {lane.incoterm || 'N/A'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          {lane.laneValidFrom || lane.laneValidTo ? (
                            <div className="text-xs">
                              <div>{lane.laneValidFrom ? new Date(lane.laneValidFrom).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'N/A'}</div>
                              <div className="text-muted-foreground">to {lane.laneValidTo ? new Date(lane.laneValidTo).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'N/A'}</div>
                            </div>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell className="font-medium text-xs">
                          {calculateTotalCharges(lane.charges)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="charges">
          <Card>
            <CardHeader>
              <CardTitle>Detected Charges</CardTitle>
              <CardDescription>
                All unique charge types found in the rate card
                {isMultiCurrency && (
                  <span className="ml-2 text-primary">
                    (Multi-currency: {Array.from(allCurrencies).join(', ')})
                  </span>
                )}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                {['origin', 'ptp', 'destination', 'management'].map(segment => {
                  const segmentDetails = Array.from(chargeDetailsBySegment[segment]!.values());
                  if (segmentDetails.length === 0) return null;

                  return (
                    <div key={segment}>
                      <h4 className="font-medium capitalize mb-3">
                        {segment === 'ptp' ? 'Port-to-Port' : segment} Charges
                        <Badge variant="secondary" className="ml-2">
                          {chargesBySegment[segment as keyof typeof chargesBySegment].size}
                        </Badge>
                      </h4>
                      <div className="border rounded-lg overflow-hidden">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Code</TableHead>
                              <TableHead>Name</TableHead>
                              <TableHead>UOM</TableHead>
                              <TableHead>Currency</TableHead>
                              <TableHead className="text-right">Occurrences</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {segmentDetails.map((detail) => (
                              <TableRow key={detail.identifier}>
                                <TableCell className="font-mono text-sm">
                                  {detail.identifier}
                                </TableCell>
                                <TableCell className="text-sm">
                                  {detail.name}
                                </TableCell>
                                <TableCell>
                                  <div className="flex flex-wrap gap-1">
                                    {Array.from(detail.uoms).filter(Boolean).map(uom => (
                                      <Badge
                                        key={uom}
                                        variant="outline"
                                        className="font-mono text-xs"
                                      >
                                        {uom}
                                      </Badge>
                                    ))}
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <div className="flex flex-wrap gap-1">
                                    {Array.from(detail.currencies).map(currency => (
                                      <Badge
                                        key={currency}
                                        variant={detail.currencies.size > 1 ? 'default' : 'secondary'}
                                        className="text-xs"
                                      >
                                        {currency}
                                      </Badge>
                                    ))}
                                  </div>
                                </TableCell>
                                <TableCell className="text-right text-sm text-muted-foreground">
                                  {detail.count}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* New Validation Tab */}
        <TabsContent value="validation">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5" />
                Data Validation Results
              </CardTitle>
              <CardDescription>
                Validation checks for ports, carriers, currencies, and incoterms
              </CardDescription>
            </CardHeader>
            <CardContent>
              {validationResult ? (
                <div className="space-y-6">
                  {/* Validation Status */}
                  <div className="flex items-center gap-4 p-4 bg-muted rounded-lg">
                    {validationResult.isValid ? (
                      <>
                        <CheckCircle className="h-8 w-8 text-green-500" />
                        <div>
                          <p className="font-medium text-green-700">All validations passed</p>
                          <p className="text-sm text-muted-foreground">
                            No issues found with port codes, carriers, currencies, or incoterms
                          </p>
                        </div>
                      </>
                    ) : hasBlockingErrors ? (
                      <>
                        <XCircle className="h-8 w-8 text-destructive" />
                        <div>
                          <p className="font-medium text-destructive">Validation errors found</p>
                          <p className="text-sm text-muted-foreground">
                            {validationResult.errors.length} error(s) must be fixed before upload
                          </p>
                        </div>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="h-8 w-8 text-yellow-500" />
                        <div>
                          <p className="font-medium text-yellow-700">Validation warnings</p>
                          <p className="text-sm text-muted-foreground">
                            {validationResult.warnings.length} warning(s) - can proceed with review flag
                          </p>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Errors Table */}
                  {validationResult.errors.length > 0 && (
                    <div>
                      <h4 className="font-medium mb-3 flex items-center gap-2 text-destructive">
                        <XCircle className="h-4 w-4" />
                        Errors ({validationResult.errors.length})
                      </h4>
                      <div className="border rounded-lg border-destructive/30">
                        <div className="max-h-[300px] overflow-auto">
                          <Table>
                            <TableHeader className="sticky top-0 bg-background z-10">
                              <TableRow>
                                <TableHead className="w-20">Row</TableHead>
                                <TableHead className="w-32">Field</TableHead>
                                <TableHead className="w-32">Value</TableHead>
                                <TableHead>Message</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {validationResult.errors.map((error, idx) => (
                                <TableRow key={idx} className="bg-destructive/5">
                                  <TableCell className="font-mono text-sm">
                                    {error.rowIndex}
                                  </TableCell>
                                  <TableCell className="capitalize text-sm">
                                    {error.field}
                                  </TableCell>
                                  <TableCell className="font-mono text-sm text-destructive max-w-[150px] truncate" title={error.value}>
                                    {error.value}
                                  </TableCell>
                                  <TableCell className="text-sm">
                                    {error.message}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Warnings Table */}
                  {validationResult.warnings.length > 0 && (
                    <div>
                      <h4 className="font-medium mb-3 flex items-center gap-2 text-yellow-600">
                        <AlertTriangle className="h-4 w-4" />
                        Warnings ({validationResult.warnings.length})
                      </h4>
                      <div className="border rounded-lg border-yellow-500/30">
                        <div className="max-h-[300px] overflow-auto">
                          <Table>
                            <TableHeader className="sticky top-0 bg-background z-10">
                              <TableRow>
                                <TableHead className="w-20">Row</TableHead>
                                <TableHead className="w-32">Field</TableHead>
                                <TableHead className="w-32">Value</TableHead>
                                <TableHead>Message</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {validationResult.warnings.map((warning, idx) => (
                                <TableRow key={idx} className="bg-yellow-500/5">
                                  <TableCell className="font-mono text-sm">
                                    {warning.rowIndex}
                                  </TableCell>
                                  <TableCell className="capitalize text-sm">
                                    {warning.field}
                                  </TableCell>
                                  <TableCell className="font-mono text-sm text-yellow-600 max-w-[150px] truncate" title={warning.value}>
                                    {warning.value}
                                  </TableCell>
                                  <TableCell className="text-sm">
                                    {warning.message}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </div>

                      {/* Acknowledge checkbox for warnings */}
                      {!hasBlockingErrors && (
                        <div className="flex items-center space-x-2 mt-4 p-3 bg-yellow-50 dark:bg-yellow-950/20 rounded-lg border border-yellow-200 dark:border-yellow-800">
                          <Checkbox
                            id="acknowledge-warnings"
                            checked={acknowledgeWarnings}
                            onCheckedChange={(checked) => setAcknowledgeWarnings(checked as boolean)}
                            data-test="acknowledge-warnings-checkbox"
                          />
                          <Label
                            htmlFor="acknowledge-warnings"
                            className="text-sm text-yellow-700 dark:text-yellow-400 cursor-pointer"
                          >
                            I acknowledge these warnings. Upload with &quot;Needs Review&quot; flag.
                          </Label>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Error Summary by Type */}
                  {validationResult.summary.errorsByType && Object.keys(validationResult.summary.errorsByType).length > 0 && (
                    <div>
                      <h4 className="font-medium mb-3">Summary by Issue Type</h4>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {Object.entries(validationResult.summary.errorsByType).map(([type, count]) => (
                          <div key={type} className="border rounded-lg p-3">
                            <p className="text-xs text-muted-foreground capitalize">
                              {type.replace(/_/g, ' ')}
                            </p>
                            <p className="text-lg font-semibold">{count}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <ShieldAlert className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>Validation not yet performed</p>
                  <p className="text-sm">Validation runs automatically when data is parsed</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Action Buttons */}
      <div className="flex justify-between items-center pt-6 border-t">
        <div className="text-sm text-muted-foreground">
          {hasBlockingErrors ? (
            <span className="text-destructive flex items-center gap-2">
              <XCircle className="h-4 w-4" />
              Fix validation errors before proceeding
            </span>
          ) : hasLegacyErrors ? (
            <span className="text-destructive">Please fix errors before proceeding</span>
          ) : hasValidationWarnings && !acknowledgeWarnings ? (
            <span className="text-yellow-600 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              Acknowledge warnings to proceed with &quot;Needs Review&quot; flag
            </span>
          ) : willNeedReview ? (
            <span className="text-yellow-600 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4" />
              Rate card will be flagged as &quot;Needs Review&quot;
            </span>
          ) : (
            <span>Review the data above and confirm when ready</span>
          )}
        </div>
        <div className="flex gap-3">
          <Button
            variant="outline"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={isSubmitting || !canProceed}
            variant={willNeedReview ? "secondary" : "default"}
            data-test="confirm-upload-button"
          >
            {isSubmitting ? (
              <>
                <Upload className="h-4 w-4 mr-2 animate-spin" />
                Uploading...
              </>
            ) : willNeedReview ? (
              <>
                <ShieldAlert className="h-4 w-4 mr-2" />
                Upload with Review Flag
              </>
            ) : (
              <>
                <CheckCircle className="h-4 w-4 mr-2" />
                Confirm & Upload
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
