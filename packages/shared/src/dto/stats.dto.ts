export interface OverviewStats {
  deviceTotal: number;
  deviceOnline: number;
  deviceOffline: number;
  samples24h: number;
  alerts: { open: number; today: number; total: number };
  averages: Record<"temp" | "humidity" | "co2" | "pm25", number | null>;
  generatedAt: string;
}

export interface TrendSeries {
  deviceId: string;
  points: { ts: string; value: number }[];
}

export interface DailyReport {
  id: string;
  date: string;
  markdown: string;
  model: string;
  generatedBy: "llm" | "template";
  promptTokens?: number;
  completionTokens?: number;
  createdAt: string;
}
