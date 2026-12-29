export interface Translations {
  [key: string]: any;
}
export interface UploadFile {
  id: string;
  file: File;
  name: string;
  size: number;
  type: string;
  content?: string;
  preview?: string;
  status: "uploading" | "success" | "error";
  progress?: number;
  path?: string;
}
export type Theme = "dark" | "light";
export type Language = "zh" | "en";
export enum SystemEvent {
  NewSession = "new-session",
  OpenSkillsMarket = "open-skills-market",
  OpenHistory = "open-history",
  OpenFavorites = "open-favorites",
  OpenScheduledTasks = "open-scheduled-tasks",
  OpenSettings = "open-settings",
  OpenLlmConfig = "open-llm-config",
  CheckUpdates = "check-updates",
  ShowAbout = "show-about",
  ShowNotification = "show-notification",
  OpenHistoryDir = "open-history-dir",
  OpenNotificationDir = "open-notification-dir",
  OpenWorkspaceDir = "open-workspace-dir",
}
