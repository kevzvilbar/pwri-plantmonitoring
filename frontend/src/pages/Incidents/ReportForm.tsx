import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

import { useDraft } from '@/hooks/useDraft';
import { DraftBanner } from '@/components/DraftBanner';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { incidentTimestamp } from './incidentTime';
import { useIncidentScope } from './useIncidentsData';

import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getCurrentPosition } from '@/lib/calculations';
import { toast } from 'sonner';
import { friendlyError } from '@/lib/supabaseErrors';
import { MapPin } from 'lucide-react';
import { cn } from '@/lib/utils';

import { REPORT_INITIAL } from './reportInitial';

const TYPES = [
  'Equipment failure',
  'Chemical spill',
  'Power outage',
  'Safety incident',
  'Quality deviation',
  'Other',
];
const WEATHER = ['Clear', 'Partly cloudy', 'Cloudy', 'Rain', 'Heavy rain'];
const SEVERITIES = ['Low', 'Medium', 'High', 'Critical'] as const;

export function ReportForm({ initial }: { initial: typeof REPORT_INITIAL }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { plants, selectedPlantId } = useIncidentScope();
  const [saving, setSaving] = useState(false);

  const {
    draft: v,
    setDraft: setV,
    hasDraft,
    clearDraft,
    discardDraft,
  } = useDraft(`incident-report:${user?.id ?? 'anon'}:${selectedPlantId ?? 'all'}`, initial);

  const captureGPS = async () => {
    try {
      const pos = await getCurrentPosition();
      setV((s) => ({ ...s, gps_lat: pos.coords.latitude, gps_lng: pos.coords.longitude }));
      toast.success('GPS coordinates captured');
    } catch {
      toast.error('Could not capture GPS');
    }
  };

  const submit = async () => {
    if (saving) return;
    const timestamp = incidentTimestamp(v.when_datetime);
    if (!timestamp) {
      toast.error('Enter the incident date and time in Manila time.');
      return;
    }
    if (!plants.some((p) => p.id === v.plant_id) || !v.what_description.trim()) {
      toast.error('Plant and description required');
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from('incidents').insert({
        plant_id: v.plant_id,
        incident_type: v.incident_type || null,
        severity: v.severity,
        what_description: v.what_description,
        where_location: v.where_location || null,
        gps_lat: v.gps_lat,
        gps_lng: v.gps_lng,
        when_datetime: timestamp,
        who_reporter: user?.id,
        witness: v.witness || null,
        weather: v.weather,
        temperature_c: v.temperature_c ? +v.temperature_c : null,
        immediate_action: v.immediate_action || null,
      });
      if (error) {
        toast.error(friendlyError(error));
        return;
      }
      toast.success('Incident logged successfully');
      clearDraft({ plant_id: v.plant_id });
      qc.invalidateQueries();
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-4 space-y-4 rounded-xl print-page">
      {hasDraft && <DraftBanner onDiscard={discardDraft} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Label htmlFor="incidents-plant" className="text-xs font-semibold">
            Plant Facility *
          </Label>
          <Select value={v.plant_id} onValueChange={(x) => setV({ ...v, plant_id: x })}>
            <SelectTrigger id="incidents-plant">
              <SelectValue placeholder="Select facility" />
            </SelectTrigger>
            <SelectContent>
              {plants?.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor="incidents-type" className="text-xs font-semibold">
            Incident Classification
          </Label>
          <Select value={v.incident_type} onValueChange={(x) => setV({ ...v, incident_type: x })}>
            <SelectTrigger id="incidents-type">
              <SelectValue placeholder="Classification" />
            </SelectTrigger>
            <SelectContent>
              {TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div role="group" aria-labelledby="incidents-severity-label">
        <div id="incidents-severity-label" className="text-xs font-semibold leading-none">
          Severity Rating
        </div>
        <div className="grid grid-cols-4 gap-2 mt-1.5">
          {SEVERITIES.map((s) => {
            const isSelected = v.severity === s;
            return (
              <Button
                key={s}
                size="sm"
                type="button"
                variant={isSelected ? 'default' : 'outline'}
                className={cn('font-bold text-xs', isSelected ? 'shadow-xs' : '')}
                onClick={() => setV({ ...v, severity: s })}
              >
                {s}
              </Button>
            );
          })}
        </div>
      </div>

      <section>
        <Label htmlFor="incidents-what" className="text-xs font-semibold">
          What Happened? (Detailed Description) *
        </Label>
        <Textarea
          value={v.what_description}
          onChange={(e) => setV({ ...v, what_description: e.target.value })}
          rows={3}
          placeholder="Describe the sequence of events, equipment affected, or safety deviation…"
          id="incidents-what"
          className="text-base mt-1"
        />
      </section>

      <section>
        <Label htmlFor="incidents-where" className="text-xs font-semibold">
          Where (Specific Location / Area)
        </Label>
        <div className="flex gap-2 mt-1">
          <Input
            value={v.where_location}
            onChange={(e) => setV({ ...v, where_location: e.target.value })}
            placeholder="e.g. RO Train 2 HP Pump Skid"
            id="incidents-where"
            className="text-xs flex-1"
          />
          <Button size="sm" variant="outline" className="text-xs shrink-0" onClick={captureGPS}>
            <MapPin className="h-3.5 w-3.5 mr-1 text-primary" />
            Capture GPS
          </Button>
        </div>
        {v.gps_lat && (
          <div className="text-2xs text-accent mt-1 font-mono">
            GPS: {v.gps_lat.toFixed(5)}, {v.gps_lng?.toFixed(5)}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="incidents-when" className="text-xs font-semibold">
            Incident time (PHT)
          </Label>
          <Input
            type="datetime-local"
            id="incidents-when"
            className="h-11"
            value={v.when_datetime.replace(' ', 'T')}
            onChange={(e) => setV({ ...v, when_datetime: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="incidents-who" className="text-xs font-semibold">
            Witnesses / Personnel Present
          </Label>
          <Input
            placeholder="Personnel names or roles"
            value={v.witness}
            onChange={(e) => setV({ ...v, witness: e.target.value })}
            id="incidents-who"
            className="text-base mt-1"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="incidents-weather" className="text-xs font-semibold">
            Weather Conditions
          </Label>
          <Select value={v.weather} onValueChange={(x) => setV({ ...v, weather: x })}>
            <SelectTrigger id="incidents-weather" className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WEATHER.map((w) => (
                <SelectItem key={w} value={w}>
                  {w}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor="incidents-temp-c" className="text-xs font-semibold">
            Ambient Temp (°C)
          </Label>
          <Input
            type="number"
            step="any"
            placeholder="e.g. 32"
            value={v.temperature_c}
            onChange={(e) => setV({ ...v, temperature_c: e.target.value })}
            id="incidents-temp-c"
            className="text-base mt-1"
          />
        </div>
      </div>

      <div>
        <Label htmlFor="incidents-immediate-action-taken" className="text-xs font-semibold">
          Immediate Containment Action Taken
        </Label>
        <Textarea
          rows={2}
          value={v.immediate_action}
          onChange={(e) => setV({ ...v, immediate_action: e.target.value })}
          placeholder="Emergency shutdown, spill barrier deployed, bypass opened…"
          id="incidents-immediate-action-taken"
          className="text-base mt-1"
        />
      </div>

      <div className="flex flex-wrap gap-2 no-print pt-1">
        <Button disabled={saving} onClick={submit} className="flex-1 font-bold">
          {saving ? 'Saving…' : 'Submit report'}
        </Button>
        <Button variant="outline" onClick={() => window.print()} className="shrink-0">
          Print
        </Button>
      </div>
    </Card>
  );
}
