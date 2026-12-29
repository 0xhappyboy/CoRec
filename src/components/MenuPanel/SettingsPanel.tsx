import React from "react";
import StorageConfig from "./SystemConfig/StorageConfig";
import UniversalSettings from "./SystemConfig/UniversalSettings";
export type SettingsSubView = "llmModel" | "drivers" | "universal" | "workspaceConfig" | "storage";
interface SettingsPanelProps {
  subView: SettingsSubView;
  t: (key: string, params?: any) => string;
  onSave?: (config: any) => void;
  theme?: "light" | "dark";
  language?: "zh" | "en";
  onThemeChange?: (theme: "light" | "dark") => void;
  onLanguageChange?: (language: "zh" | "en") => void;
  isInitializing?: boolean;
}
const SettingsPanel: React.FC<SettingsPanelProps> = ({ subView, t, onSave, theme, language, onThemeChange, onLanguageChange, isInitializing }) => {
  switch (subView) {
    case "universal":
      return <UniversalSettings t={t} theme={theme || "dark"} language={language || "en"} onThemeChange={onThemeChange || (() => {})} onLanguageChange={onLanguageChange || (() => {})} />;
    case "storage":
      return <StorageConfig t={t} onSave={onSave} />;
  }
};
export default SettingsPanel;
