import { useState, useEffect } from "react";
import { configCommands } from "../../command/config";
export function useConfigLoader() {
  const [isConfigLoaded, setIsConfigLoaded] = useState(false);
  const [initialTheme, setInitialTheme] = useState<string>("dark");
  const [initialLanguage, setInitialLanguage] = useState<string>("en");
  useEffect(() => {
    const loadConfig = async () => {
      try {
        const savedTheme = await configCommands.getSettingsTheme();
        const savedLanguage = await configCommands.getSettingsLanguage();
        const fullConfig = await configCommands.getConfig();
        setInitialTheme(savedTheme);
        setInitialLanguage(savedLanguage);
      } catch (error) {
        console.error("Failed to load config:", error);
      } finally {
        setIsConfigLoaded(true);
      }
    };
    loadConfig();
  }, []);
  return {
    isConfigLoaded,
    initialTheme,
    initialLanguage,
  };
}
