import React, { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AppContent } from "./components/AppContent";
import { useConfigLoader } from "./hooks/useConfigLoader";
import { useDragAndDrop } from "./hooks/useDragAndDrop";
import { useLanguage } from "./hooks/useLanguage";
import { useSystemEvents, useDirectoryEvents } from "./hooks/useSystemEvents";
import { useTheme } from "./hooks/useTheme";
import { useMenuPanel } from "./hooks/useMenuPanel";
import { APP_WINDOW_EVENTS, dispatchOpenSubsystem, getSubsystemEventInfo } from "./AppWindowEventManager";
import { videoEditorStateManager } from "../Rec/global";
import { listen } from "@tauri-apps/api/event";
function App() {
  const { isConfigLoaded, initialTheme, initialLanguage } = useConfigLoader();
  const { theme, handleToggleTheme } = useTheme(initialTheme);
  const { language, handleToggleLanguage, t } = useLanguage(initialLanguage);
  const { menuPanelView, settingsSubView, engineSubView, menuPanelWidth, setMenuPanelWidth, currentContentPanel, closeContentPanel, resetToChat, switchMenuPanel, closeMenuPanel, switchContentArea } = useMenuPanel();
  const { isGlobalDragging, isDraggingOverInput, setIsDraggingOverInput, showDragCursor } = useDragAndDrop();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const handleNewSessionWithClose = () => {
    resetToChat();
  };
  useSystemEvents(
    handleNewSessionWithClose,
    () => switchMenuPanel("skillMarket"),
    () => switchMenuPanel("history"),
    () => switchMenuPanel("favorites"),
    () => switchContentArea("scheduledTasks"),
    (subView) => switchMenuPanel("settings", subView),
  );
  useDirectoryEvents();
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    (async () => {
      try {
        const un = await listen<{ window_label: string; session_id: string | null }>("media:window-closed", (event) => {
          console.debug("[App] media:window-closed received:", event.payload);
          videoEditorStateManager.clear();
        });
        if (disposed) {
          un();
        } else {
          unlisten = un;
        }
      } catch (err) {
        console.error("[App] failed to listen for media:window-closed:", err);
      }
    })();
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
  /**
   * Listen for search new session event using APP_WINDOW_EVENTS
   */
  useEffect(() => {
    const handleSearchNewSession = () => {
      handleNewSessionWithClose();
    };
    window.addEventListener(APP_WINDOW_EVENTS.SEARCH_NEW_SESSION, handleSearchNewSession);
    return () => {
      window.removeEventListener(APP_WINDOW_EVENTS.SEARCH_NEW_SESSION, handleSearchNewSession);
    };
  }, [handleNewSessionWithClose]);
  useEffect(() => {
    const handleSearchSwitchSession = (e: CustomEvent) => {
      const { sessionId, title, highlightMessageId, subsystem } = e.detail;
      if (!sessionId) return;
      // Use the subsystem map from AppWindowEventManager
      const target = getSubsystemEventInfo(subsystem || "general");
      if (!target) {
        return;
      }
      closeMenuPanel();
      switchContentArea(target.panel as any);
      setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent(target.event, {
            detail: { sessionId, title, highlightMessageId },
          }),
        );
      }, 150);
    };
    window.addEventListener(APP_WINDOW_EVENTS.SEARCH_SWITCH_SESSION, handleSearchSwitchSession as EventListener);
    return () => {
      window.removeEventListener(APP_WINDOW_EVENTS.SEARCH_SWITCH_SESSION, handleSearchSwitchSession as EventListener);
    };
  }, [closeMenuPanel, switchContentArea]);
  const handleSaveConfig = async (config: any) => {};
  const handleSidebarClick = async (view: string, subView?: string) => {
    if (view === "tasks_group") {
      switchContentArea("scheduledTasks");
      return;
    }
    // Added "blockchain" and new subsystem pages to the content panel whitelist
    if (view === "skillsManager" || view === "scheduledTasks" || view === "userProfile" || view === "codeEditorChat" || view === "chartChat" || view === "mapChat" || view === "videoEditor" || view === "audioEditor" || view === "sandbox3d" || view === "blockchain" || view === "imageEditor" || view === "pixelEditor" || view === "databaseClient" || view === "dockerClient" || view === "apiClient" || view === "infiniteCanvas" || view === "office") {
      switchContentArea(view);
      return;
    }
    switchMenuPanel(view, subView);
  };
  if (!isConfigLoaded) {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          height: "100vh",
          backgroundColor: initialTheme === "dark" ? "#1a1a1a" : "#f5f5f5",
        }}
      >
        <div>Loading...</div>
      </div>
    );
  }
  return <AppContent theme={theme} onToggleTheme={handleToggleTheme} language={language} onToggleLanguage={handleToggleLanguage} t={t} currentSessionId={""} onNewSession={handleNewSessionWithClose} menuPanelView={menuPanelView} settingsSubView={settingsSubView} engineSubView={engineSubView} menuPanelWidth={menuPanelWidth} setMenuPanelWidth={setMenuPanelWidth} currentContentPanel={currentContentPanel} onMenuClick={handleSidebarClick} onCloseMenuPanel={closeMenuPanel} onCloseContentPanel={closeContentPanel} onSaveConfig={handleSaveConfig} isGlobalDragging={isGlobalDragging} isDraggingOverInput={isDraggingOverInput} setIsDraggingOverInput={setIsDraggingOverInput} showDragCursor={showDragCursor} />;
}
export default App;
