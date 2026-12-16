import { NextRequest, NextResponse } from 'next/server';
import { 
  exportRateCardToCSV, 
  exportRateCardToExcel, 
  exportRateCardToPDF
} from '../../../home/[account]/rate-cards/_lib/server/rate-card-export-actions';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rateCardId = searchParams.get('rateCardId');
    const accountSlug = searchParams.get('accountSlug');
    const format = searchParams.get('format');

    if (!rateCardId || !accountSlug || !format) {
      return NextResponse.json(
        { error: 'Missing required parameters' },
        { status: 400 }
      );
    }

    let data;
    let contentType: string;
    let filename: string;

    switch (format) {
      case 'csv':
        data = await exportRateCardToCSV(rateCardId, accountSlug);
        contentType = 'text/csv';
        filename = `rate-card-${rateCardId}.csv`;
        break;
      case 'excel':
        data = await exportRateCardToExcel(rateCardId, accountSlug);
        contentType = 'application/json';
        filename = `rate-card-${rateCardId}.json`;
        break;
      case 'pdf':
        data = await exportRateCardToPDF(rateCardId, accountSlug);
        contentType = 'application/json';
        filename = `rate-card-${rateCardId}.json`;
        break;
      default:
        return NextResponse.json(
          { error: 'Invalid format' },
          { status: 400 }
        );
    }

    if (format === 'csv') {
      return new NextResponse(data as string, {
        headers: {
          'Content-Type': contentType,
          'Content-Disposition': `attachment; filename="${filename}"`,
        },
      });
    } else {
      return NextResponse.json(data);
    }
  } catch (error) {
    console.error('Export API error:', error);
    return NextResponse.json(
      { error: 'Export failed' },
      { status: 500 }
    );
  }
}
