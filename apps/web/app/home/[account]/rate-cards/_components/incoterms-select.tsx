import { useEffect, useState } from 'react';

import { Label } from '@kit/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';

import { getIncoterms } from '../_lib/server/rate-card-actions';
import type { Incoterm } from '../_lib/types';

interface IncotermsSelectProps {
  value?: string;
  onChange: (value: string) => void;
}

export function IncotermsSelect({ value, onChange }: IncotermsSelectProps) {
  const [incoterms, setIncoterms] = useState<Incoterm[]>([]);

  useEffect(() => {
    const loadIncoterms = async () => {
      try {
        const data = await getIncoterms();
        setIncoterms(data);
      } catch (error) {
        console.error('Error loading Incoterms:', error);
      }
    };

    loadIncoterms();
  }, []);

  return (
    <div>
      <Label>Incoterms</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger>
          <SelectValue placeholder="Select Incoterms" />
        </SelectTrigger>
        <SelectContent>
          {incoterms.map((incoterm) => (
            <SelectItem key={incoterm.id} value={incoterm.id}>
              {incoterm.incoterm_code} - {incoterm.description}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
} 