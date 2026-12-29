import { invoke } from "@tauri-apps/api/core";
export const basisCommands = {
  /**
   * Fetch About markdown content from GitHub
   * @param language - Language code: "zh" or "en"
   * @returns Markdown content as string
   */
  fetchAboutMarkdown: async (language: "zh" | "en"): Promise<string> => {
    return await invoke("cmd_fetch_about_markdown", { language });
  },
};
