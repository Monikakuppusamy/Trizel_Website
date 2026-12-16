'use client';

import { useEffect, useState } from 'react';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Label } from '@kit/ui/label';
import { Spinner } from '@kit/ui/spinner';
import { Switch } from '@kit/ui/switch';
import { toast } from '@kit/ui/sonner';

import { updatePlatformSettingsAction } from '../_lib/server/platform-settings-actions';

interface Settings {
  poAutoAccept: boolean;
  shipmentAutoGenerate: boolean;
}

export function PlatformSettingsForm() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [saving, setSaving] = useState<keyof Settings | null>(null);

  useEffect(() => {
    fetch('/api/admin/platform-settings')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('load'))))
      .then((data: Settings) => setSettings(data))
      .catch(() => toast.error('Failed to load platform settings'));
  }, []);

  const update = async (key: keyof Settings, value: boolean) => {
    if (!settings) return;
    const prev = settings;
    setSettings({ ...settings, [key]: value });
    setSaving(key);

    try {
      const res = await updatePlatformSettingsAction({ [key]: value });
      if (!res.success) throw new Error(res.error ?? 'save');
      toast.success('Setting updated');
    } catch {
      setSettings(prev); // revert on failure
      toast.error('Failed to update setting');
    } finally {
      setSaving(null);
    }
  };

  if (!settings) {
    return (
      <div className="text-muted-foreground flex items-center gap-2 text-sm">
        <Spinner className="h-4 w-4" /> Loading…
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Purchase Order module</CardTitle>
          <CardDescription>
            Controls how a PO assigned to an LSP is handled.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SettingRow
            id="po-auto-accept"
            label="Auto-accept PO assignments"
            description="When on, a PO assigned to an LSP is accepted automatically — the LSP does not need to accept it. No shipment is auto-created in this path."
            checked={settings.poAutoAccept}
            disabled={saving === 'poAutoAccept'}
            onChange={(v) => update('poAutoAccept', v)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Shipment module</CardTitle>
          <CardDescription>
            Controls shipment creation when a PO is accepted.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SettingRow
            id="shipment-auto-generate"
            label="Auto-generate shipment on accept"
            description="When on, accepting a PO auto-creates a draft shipment. Turn off to stop shipments being generated automatically."
            checked={settings.shipmentAutoGenerate}
            disabled={saving === 'shipmentAutoGenerate'}
            onChange={(v) => update('shipmentAutoGenerate', v)}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function SettingRow({
  id,
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-1">
        <Label htmlFor={id} className="text-sm font-medium">
          {label}
        </Label>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        data-test={id}
      />
    </div>
  );
}
