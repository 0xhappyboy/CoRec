import React, { useState, useRef, useCallback, useEffect } from "react";
import CustomDragCursor from "../../components/CustomDragCursor";
import GlobalDragOverlay from "../../components/GlobalDragOverlay";
import BottomBar from "../../components/BottomBar";
import Dialog from "../../components/Dialog";
import MenuPanel from "../../components/MenuPanel";
import Toast from "../../components/Toast";
import TopBar from "../../components/TopBar";
import { Language, Theme } from "../../types/types";
import { ContentPanelView } from "../hooks/useMenuPanel";
import { SettingsSubView } from "../../components/MenuPanel/SettingsPanel";
import { MENU_PANEL_WIDTH } from "../constants";
import Rec from "../../Rec";
import UserProfile from "../../pages/UserProfilePage";
interface AppContentProps {
  theme: Theme;
  onToggleTheme: () => void;
  language: Language;
  onToggleLanguage: () => void;
  t: (key: string) => string;
  currentSessionId: string;
  onNewSession: () => void;
  menuPanelView: any;
  settingsSubView: SettingsSubView;
  engineSubView: any;
  menuPanelWidth: number;
  setMenuPanelWidth: (width: number) => void;
  currentContentPanel: ContentPanelView;
  onMenuClick: (view: string, subView?: string) => void;
  onCloseMenuPanel: () => void;
  onCloseContentPanel: () => void;
  onSaveConfig: (config: any) => void;
  isGlobalDragging: boolean;
  isDraggingOverInput: boolean;
  setIsDraggingOverInput: (value: boolean) => void;
  showDragCursor: boolean;
}
export function AppContent({ theme, onToggleTheme, language, onToggleLanguage, t, currentSessionId, onNewSession, menuPanelView, settingsSubView, engineSubView, menuPanelWidth, setMenuPanelWidth, currentContentPanel, onMenuClick, onCloseMenuPanel, onCloseContentPanel, onSaveConfig, isGlobalDragging, isDraggingOverInput, setIsDraggingOverInput, showDragCursor }: AppContentProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState<number>(menuPanelWidth);
  const drawerResizeStartX = useRef(0);
  const drawerResizeStartWidth = useRef(0);
  const isResizingDrawer = useRef(false);
  useEffect(() => {
    if (isDrawerOpen) {
      setDrawerWidth(menuPanelWidth);
    }
  }, [isDrawerOpen, menuPanelWidth]);
  useEffect(() => {
    if (menuPanelView) {
      setIsDrawerOpen(true);
    }
  }, [menuPanelView]);
  const closeDrawer = useCallback(() => {
    setIsDrawerOpen(false);
    onCloseMenuPanel();
  }, [onCloseMenuPanel]);
  const handleDrawerResizeMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      isResizingDrawer.current = true;
      drawerResizeStartX.current = e.clientX;
      drawerResizeStartWidth.current = drawerWidth;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    },
    [drawerWidth],
  );
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!isResizingDrawer.current) return;
      const delta = e.clientX - drawerResizeStartX.current;
      const newWidth = Math.min(420, Math.max(240, drawerResizeStartWidth.current + delta));
      if (newWidth !== drawerWidth) {
        setDrawerWidth(newWidth);
        setMenuPanelWidth(newWidth);
      }
    };
    const onMouseUp = () => {
      if (isResizingDrawer.current) {
        isResizingDrawer.current = false;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [drawerWidth, setMenuPanelWidth]);
  // Render content based on currentContentPanel
  const renderContent = () => {
    if (currentContentPanel === "userProfile") {
      return <UserProfile t={t} onClose={onCloseContentPanel} currentSessionId={currentSessionId} />;
    }
    return <Rec t={t} sessionId={currentSessionId} language={language} />;
  };
  return (
    <div className="App" onContextMenu={(e) => e.preventDefault()} style={{ userSelect: "none", WebkitUserSelect: "none" }}>
      <style>{`
        @keyframes drawerSlideIn {
          from { left: -100%; opacity: 0.4; }
          to { left: 0; opacity: 1; }
        }
        @keyframes backdropFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .app-drawer { animation: drawerSlideIn 0.24s cubic-bezier(0.16, 1, 0.3, 1); }
        .app-drawer-backdrop { animation: backdropFadeIn 0.18s ease-out; }
      `}</style>
      <CustomDragCursor isDragging={showDragCursor} />
      <GlobalDragOverlay isDragging={isGlobalDragging && !isDraggingOverInput} />
      <Toast />
      <Dialog />
      <TopBar onNewSession={onNewSession} currentTheme={theme} onToggleTheme={onToggleTheme} currentLanguage={language} onToggleLanguage={onToggleLanguage} t={t} currentSessionId={currentSessionId} />
      <div style={{ display: "flex", flex: 1, overflow: "hidden", position: "relative" }}>
        <div style={{ flex: 1, position: "relative", overflow: "hidden", display: "flex" }}>
          <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>{renderContent()}</div>
          {isDrawerOpen && (
            <>
              <div className="app-drawer-backdrop" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 280 }} onClick={closeDrawer} />
              <div
                className="app-drawer"
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  bottom: 0,
                  width: MENU_PANEL_WIDTH,
                  backgroundColor: "var(--bg-primary)",
                  borderRight: "1px solid var(--border-color)",
                  boxShadow: "8px 0 32px rgba(0, 0, 0, 0.32), 4px 0 12px rgba(0, 0, 0, 0.18)",
                  borderTopRightRadius: "14px",
                  borderBottomRightRadius: "14px",
                  zIndex: 290,
                  display: "flex",
                  flexDirection: "column",
                  overflow: "hidden",
                }}
              >
                <MenuPanel currentView={menuPanelView} settingsSubView={settingsSubView} engineSubView={engineSubView} onClose={closeDrawer} onSaveConfig={onSaveConfig} t={t} theme={theme} language={language} onThemeChange={onToggleTheme} onLanguageChange={onToggleLanguage} isInitializing={false} currentSessionId={currentSessionId} onCloseSkillsManager={onCloseContentPanel} />
              </div>
            </>
          )}
        </div>
      </div>
      <BottomBar t={t} onMenuClick={onMenuClick} onCloseContentPanel={onCloseContentPanel} />
    </div>
  );
}
