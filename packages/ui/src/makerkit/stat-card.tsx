import type { ReactNode } from 'react';

import { cn } from '../lib/utils';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../shadcn/card';
import { Trans } from './trans';

interface StatCardProps {
  titleI18nKey: string;
  value: string | number;
  valueClassName?: string;
  icon: ReactNode;
  descriptionI18nKey: string;
  dataTest?: string;
}

export function StatCard({
  titleI18nKey,
  value,
  valueClassName,
  icon,
  descriptionI18nKey,
  dataTest,
}: StatCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">
          <Trans i18nKey={titleI18nKey} />
        </CardTitle>
        {icon}
      </CardHeader>
      <CardContent>
        <div
          className={cn('text-2xl font-bold', valueClassName)}
          data-test={dataTest}
        >
          {value}
        </div>
        <p className="text-muted-foreground text-xs">
          <Trans i18nKey={descriptionI18nKey} />
        </p>
      </CardContent>
    </Card>
  );
}
