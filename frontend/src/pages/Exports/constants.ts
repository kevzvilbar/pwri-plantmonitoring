import type { ReportId } from './fields';

export interface ExportTable {
  id: ReportId;
  label: string;
  description: string;
  dateCol?: string;
  noPlantFilter?: boolean;
}

export interface ExportCategory {
  label: string;
  tables: ExportTable[];
}

export const EXPORT_CATEGORIES: ExportCategory[] = [
  {
    label: 'Plant Overview',
    tables: [
      {
        id: 'daily_plant_summary',
        label: 'Daily Plant Summary',
        description: 'Aggregated daily production, NRW and consumption totals',
        dateCol: 'summary_date',
      },
      {
        id: 'production_costs',
        label: 'Production Costs',
        description: 'Per-m³ cost records: energy, chemical, labour, other',
        dateCol: 'cost_date',
      },
    ],
  },
  {
    label: 'Operations',
    tables: [
      {
        id: 'locator_readings',
        label: 'Locator Readings',
        description: 'Water supply locator / meter daily cumulative readings',
        dateCol: 'reading_datetime',
      },
      {
        id: 'well_readings',
        label: 'Well Readings',
        description: 'Groundwater well meter readings with power/solar data',
        dateCol: 'reading_datetime',
      },
      {
        id: 'product_meter_readings',
        label: 'Product Meter Readings',
        description: 'Distribution output meter readings per product meter',
        dateCol: 'reading_datetime',
      },
      {
        id: 'blending_events',
        label: 'Blending Events',
        description: 'Well blending volume events and audit records',
        dateCol: 'event_date',
      },
    ],
  },
  {
    label: 'RO Trains',
    tables: [
      {
        id: 'ro_train_readings',
        label: 'RO Train Readings',
        description: 'TDS, pH, flow, pressure and quality readings per train',
        dateCol: 'reading_datetime',
      },
      {
        id: 'ro_pretreatment_readings',
        label: 'Pre-Treatment Readings',
        description: 'AFM/MMF pre-treatment sensor and flow data',
        dateCol: 'reading_datetime',
      },
      {
        id: 'pump_readings',
        label: 'Pump Readings',
        description: 'HPP / booster pump amps, voltage and pressure',
        dateCol: 'reading_datetime',
      },
      {
        id: 'afm_readings',
        label: 'AFM / MMF Readings',
        description: 'Backwash meter, ΔP and inlet/outlet pressure per unit',
        dateCol: 'reading_datetime',
      },
      {
        id: 'cip_logs',
        label: 'CIP Logs',
        description: 'Clean-in-place run records per train',
        dateCol: 'start_datetime',
      },
      {
        id: 'train_status_log',
        label: 'RO Train Status & Downtime Log',
        description: 'Offline, maintenance and running status transitions with reasons',
        dateCol: 'confirmed_at',
      },
      {
        id: 'ro_train_data_gaps',
        label: 'RO Train Missing-Hour Reasons',
        description: 'Logged operator reasons for missing hourly RO/pre-treatment readings',
        dateCol: 'gap_start_at',
      },
    ],
  },
  {
    label: 'Chemical',
    tables: [
      {
        id: 'chemical_dosing_logs',
        label: 'Chemical Dosing Logs',
        description: 'Chlorine, SMBS, anti-scalant, soda ash daily dosing',
        dateCol: 'log_datetime',
      },
      {
        id: 'chemical_deliveries',
        label: 'Chemical Deliveries',
        description: 'Bulk delivery records with supplier, quantity and cost',
        dateCol: 'delivery_date',
      },
      {
        id: 'chemical_prices',
        label: 'Chemical Prices',
        description: 'Unit price history per chemical type',
        dateCol: 'effective_date',
        noPlantFilter: true,
      },
      {
        id: 'chemical_inventory',
        label: 'Chemical Inventory',
        description: 'Current stock levels and low-stock thresholds',
        dateCol: undefined,
      },
      {
        id: 'chemical_residual_samples',
        label: 'Chemical Residual Samples',
        description: 'Free chlorine and residual sample readings',
        dateCol: 'tested_at',
      },
    ],
  },
  {
    label: 'Power',
    tables: [
      {
        id: 'power_readings',
        label: 'Power Readings',
        description: 'kWh meter readings and daily consumption logs',
        dateCol: 'reading_datetime',
      },
      {
        id: 'electric_bills',
        label: 'Electric Bills',
        description: 'Monthly electricity billing records',
        dateCol: 'billing_month',
      },
      {
        id: 'power_tariffs',
        label: 'Power Tariffs',
        description: 'Tariff rate history with effective dates',
        dateCol: 'effective_date',
      },
    ],
  },
  {
    label: 'Maintenance',
    tables: [
      {
        id: 'incidents',
        label: 'Incidents',
        description: 'Incident reports with severity, status and resolution',
        dateCol: 'when_datetime',
      },
      {
        id: 'checklist_executions',
        label: 'PM Checklist Executions',
        description: 'Preventive maintenance checklist run records',
        dateCol: 'execution_date',
      },
      {
        id: 'well_pms_records',
        label: 'Well PM Records',
        description: 'Well preventive maintenance inspection data',
        dateCol: 'date_gathered',
      },
    ],
  },
  {
    label: 'Analysis & Audit',
    tables: [
      {
        id: 'reading_normalizations',
        label: 'Reading Normalizations',
        description: 'Anomaly flags, corrections and retraction audit log',
        dateCol: 'performed_at',
        noPlantFilter: true,
      },
      {
        id: 'regression_results',
        label: 'Regression Results',
        description: 'AI/ML regression model outputs per reading table',
        dateCol: 'created_at',
      },
    ],
  },
];

export const ALL_TABLES = EXPORT_CATEGORIES.flatMap((c) => c.tables);

export const PRESETS = [
  { label: '7D', days: 7 },
  { label: '30D', days: 30 },
  { label: '90D', days: 90 },
  { label: '1Y', days: 365 },
] as const;
