export interface Notification {
  id: string;
  title: string;
  message: string | null;
  link_path: string | null;
  plant_id?: string | null;
  alert_type?: string | null;
  read: boolean;
  severity: string;
  created_at: string;
}

export type SevTier = 'critical' | 'warning' | 'info';

export const EMPTY_NOTIFICATIONS: Notification[] = [];
