export function calculateUsagePercentage(current: number, limit: number): number {
  if (limit <= 0) return 0;
  return Math.round((current / limit) * 100);
}

export function calculateOverageCharges(
  usage: Record<string, number>,
  limits: Record<string, number>,
  rates: Record<string, number>
): Record<string, number> {
  const charges: Record<string, number> = {};
  let total = 0;

  for (const key in usage) {
    const overage = Math.max(0, usage[key]! - (limits[key] || 0));
    const charge = overage * (rates[key] || 0);
    charges[key] = charge;
    total += charge;
  }

  charges.total = total;
  return charges;
}

export function getUsageAlertThreshold(percentage: number): string[] {
  const thresholds = [75, 80, 90, 100];
  return thresholds.filter(t => percentage >= t).map(t => `${t}%`);
}

export function aggregateUsageByPeriod(
  data: any[],
  period: 'day' | 'month' | 'year'
): any[] {
  const grouped: Record<string, any> = {};

  data.forEach(item => {
    let key = item.date;
    if (period === 'month') {
      key = item.date.substring(0, 7); // YYYY-MM
    } else if (period === 'year') {
      key = item.date.substring(0, 4); // YYYY
    }

    if (!grouped[key]) {
      grouped[key] = { date: key };
    }

    for (const prop in item) {
      if (prop !== 'date') {
        grouped[key][prop] = (grouped[key][prop] || 0) + item[prop];
      }
    }
  });

  return Object.values(grouped);
}