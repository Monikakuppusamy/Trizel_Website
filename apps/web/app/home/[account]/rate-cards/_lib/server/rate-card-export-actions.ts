'use server';

import { getRateCardById } from './rate-card-actions';
import type {
  RateCard,
  RateCardChargeMapping,
  RateCardLanePair,
} from '../types';
import {
  exportRateCardToStandardCSV,
  buildStandardExportRows,
} from './rate-card-export-standard-format';

interface ExportData {
  rate_card: RateCard;
  lane_pairs: RateCardLanePair[];
  charge_mappings: RateCardChargeMapping[];
}

// ===== CSV EXPORT =====

export async function exportRateCardToCSV(
  rateCardId: string,
  accountSlug: string,
): Promise<string> {
  // Use the standard format for CSV export
  return exportRateCardToStandardCSV(rateCardId, accountSlug);
}

// ===== EXCEL EXPORT DATA =====

/**
 * Returns the rate card in the same row layout as the upload template, so
 * the XLSX export matches the upload format (mirrors exportRateCardToCSV).
 */
export async function exportRateCardToExcel(
  rateCardId: string,
  accountSlug: string,
): Promise<{ rows: string[][] }> {
  const rows = await buildStandardExportRows(rateCardId, accountSlug);
  return { rows };
}

// ===== PDF EXPORT DATA =====

export async function exportRateCardToPDF(
  rateCardId: string,
  accountSlug: string,
): Promise<ExportData> {
  const rateCardData = await getRateCardById(rateCardId, accountSlug);
  if (!rateCardData) {
    throw new Error('Rate card not found');
  }

  const { rate_card } = rateCardData;
  const lane_pairs = rate_card.lane_pairs || [];
  const charge_mappings =
    lane_pairs.flatMap(
      (lp) => lp.charges?.map((c) => ({ ...c, lane_pair_id: lp.id })) || [],
    ) || [];

  return {
    rate_card: rateCardData.rate_card,
    lane_pairs: lane_pairs,
    charge_mappings: charge_mappings,
  };
}
