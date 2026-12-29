import React, { useState, useEffect, useRef } from "react";
import { showToast, ToastType } from "../Toast";
import SystemResourceMonitor from "./SystemResourceMonitor";
import { Bell, BellDot, Clock, Settings, User } from "lucide-react";
import systemUpdateCommands from "../../command/SystemUpdate";
interface BottomBarProps {
  t: (key: string, params?: Record<string, any>) => string;
  onMenuClick: (view: string, subView?: string) => void;
  onCloseContentPanel: () => void;
}
type StatusDotState = "online" | "offline" | "checking";
type SelectorTab = "chat" | "image" | "video" | "audio";
const bottomBarStyles = `
  .bottom-bar {
    height: 30px;
    background: var(--bg-secondary);
    border-top: 1px solid var(--border-color);
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 16px;
    flex-shrink: 0;
  }
  .bottom-bar-left {
    display: flex;
    align-items: center;
    gap: 0px;
  }
  .bottom-bar-right {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .bottom-bar-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 24px;
    padding: 0 8px;
    background: transparent;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-size: 12px;
    font-weight: 450;
    color: var(--text-secondary);
    transition: all 0.15s ease;
    position: relative;
  }
  .bottom-bar-btn svg {
    width: 14px;
    height: 14px;
    stroke: currentColor;
    stroke-width: 1.75;
    fill: none;
  }
  .bottom-bar-btn:hover {
    background: var(--hover-bg);
    color: var(--text-primary);
  }
  .bottom-bar-active {
    background: var(--hover-bg);
    color: var(--text-primary);
  }
  .status-dot {
    position: absolute;
    bottom: -1px;
    right: -1px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1.5px solid var(--bg-secondary);
    transition: background-color 0.3s ease;
  }
  .status-dot.online {
    background: #22c55e;
    animation: pulse-dot 2s infinite;
  }
  .status-dot.offline {
    background: #ef4444;
    animation: none;
  }
  .status-dot.checking {
    background: #f59e0b;
    animation: pulse-dot 0.8s infinite;
  }
  @keyframes pulse-dot {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.4; }
  }
  .version-info {
    font-size: 11px;
    color: var(--text-tertiary);
    margin-right: 4px;
  }
  .version-divider {
    font-size: 11px;
    color: var(--text-tertiary);
    margin: 0 4px;
    user-select: none;
  }
  .notification-badge {
    position: absolute;
    top: -2px;
    right: -2px;
    min-width: 14px;
    height: 14px;
    padding: 0 3px;
    background: #ef4444;
    color: white;
    font-size: 9px;
    font-weight: 600;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  @keyframes slideUp {
    from {
      opacity: 0;
      transform: translateY(10px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  /* Compact, refined settings popup animation. */
  @keyframes settingsPopupIn {
    from {
      opacity: 0;
      transform: translateY(4px) scale(0.985);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
`;
if (typeof document !== "undefined") {
  const styleId = "bottom-bar-styles";
  if (!document.getElementById(styleId)) {
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = bottomBarStyles;
    document.head.appendChild(style);
  }
}
/**
 * Settings category entries, mirroring the sidebar's settings_group children.
 */
const SETTINGS_CATEGORIES: { id: string; subView: string; labelZh: string; labelEn: string }[] = [
  { id: "settings", subView: "universal", labelZh: "通用设置", labelEn: "General" },
  { id: "settings", subView: "storage", labelZh: "存储", labelEn: "Storage" },
];
const BottomBar: React.FC<BottomBarProps> = ({ t, onMenuClick, onCloseContentPanel }) => {
  const isZh = t("i18n") === "zh";
  const [appVersion, setAppVersion] = useState<string>("");
  const [modelPopupVisible, setModelPopupVisible] = useState(false);
  const [notificationCenterVisible, setNotificationCenterVisible] = useState(false);
  const [scheduledTasksVisible, setScheduledTasksVisible] = useState(false);
  const [settingsPopupVisible, setSettingsPopupVisible] = useState(false);
  const [settingsPopupPosition, setSettingsPopupPosition] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const modelButtonRef = useRef<HTMLButtonElement>(null);
  const notificationButtonRef = useRef<HTMLButtonElement>(null);
  const scheduledTasksButtonRef = useRef<HTMLButtonElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);
  const modelPopupRef = useRef<HTMLDivElement>(null);
  const notificationPopupRef = useRef<HTMLDivElement>(null);
  const scheduledTasksPopupRef = useRef<HTMLDivElement>(null);
  const settingsPopupRef = useRef<HTMLDivElement>(null);
  const closeOtherPopups = (keep: "settings" | "model" | "none") => {
    if (keep !== "settings") {
      setSettingsPopupVisible(false);
    }
    if (keep !== "model") {
      setModelPopupVisible(false);
    }
    setNotificationCenterVisible(false);
    setScheduledTasksVisible(false);
  };
  // Load application version (from the backend crate's cargo.toml) on mount.
  useEffect(() => {
    const loadAppVersion = async () => {
      try {
        const version = await systemUpdateCommands.getAppVersion();
        if (version) {
          setAppVersion(`CoRec v${version}`);
        }
      } catch (error) {
        console.error("Failed to fetch application version:", error);
      }
    };
    loadAppVersion();
  }, []);
  // Handle click outside to close popups
  useEffect(() => {
    const handleGlobalClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      const isModelButton = modelButtonRef.current?.contains(target);
      const isNotificationButton = notificationButtonRef.current?.contains(target);
      const isScheduledTasksButton = scheduledTasksButtonRef.current?.contains(target);
      const isSettingsButton = settingsButtonRef.current?.contains(target);
      const isProfileButton = profileButtonRef.current?.contains(target);
      if (isModelButton || isNotificationButton || isScheduledTasksButton || isSettingsButton || isProfileButton) {
        return;
      }
      const isModelPopup = modelPopupRef.current?.contains(target);
      const isNotificationPopup = notificationPopupRef.current?.contains(target);
      const isScheduledTasksPopup = scheduledTasksPopupRef.current?.contains(target);
      const isSettingsPopup = settingsPopupRef.current?.contains(target);
      if (!isModelPopup && modelPopupVisible) {
        setModelPopupVisible(false);
      }
      if (!isNotificationPopup && notificationCenterVisible) {
        setNotificationCenterVisible(false);
      }
      if (!isScheduledTasksPopup && scheduledTasksVisible) {
        setScheduledTasksVisible(false);
      }
      if (!isSettingsPopup && settingsPopupVisible) {
        setSettingsPopupVisible(false);
      }
    };
    document.addEventListener("mousedown", handleGlobalClick);
    return () => document.removeEventListener("mousedown", handleGlobalClick);
  }, [modelPopupVisible, notificationCenterVisible, scheduledTasksVisible, settingsPopupVisible]);
  /**
   * Open the settings category popup, positioned relative to the settings button.
   */
  const handleOpenSettingsPopup = () => {
    if (settingsPopupVisible) {
      setSettingsPopupVisible(false);
      return;
    }
    // Hide the model popup and other panels before opening the settings menu.
    closeOtherPopups("settings");
    const el = settingsButtonRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    // Compact popup width so the menu hugs the icon more closely.
    const popupWidth = 200;
    const gap = 8;
    const viewportWidth = window.innerWidth;
    let left = rect.right + gap;
    if (left + popupWidth > viewportWidth - gap) {
      left = rect.left - popupWidth - gap;
    }
    if (left < gap) {
      left = gap;
    }
    const measuredHeight = settingsPopupRef.current?.getBoundingClientRect().height;
    const popupHeight = measuredHeight && measuredHeight > 0 ? measuredHeight : 150;
    let top = rect.top - popupHeight - gap + 80;
    if (top < gap) {
      top = gap;
    }
    let finalLeft = left - 36;
    if (finalLeft < gap) {
      finalLeft = gap;
    }
    setSettingsPopupPosition({ top, left: finalLeft });
    setSettingsPopupVisible(true);
  };
  /**
   * Handle a settings category selection. Delegates to the parent router so the menu panel is opened with the correct view/sub-view.
   */
  const handleSettingsCategoryClick = (id: string, subView: string) => {
    setSettingsPopupVisible(false);
    onMenuClick(id, subView);
  };
  /**
   * Handle the profile button click.
   */
  const handleOpenProfile = () => {
    closeOtherPopups("none");
    onCloseContentPanel();
    onMenuClick("userProfile");
  };
  return (
    <>
      <div className="bottom-bar">
        <div className="bottom-bar-left">
          <button ref={settingsButtonRef} className={`bottom-bar-btn ${settingsPopupVisible ? "bottom-bar-active" : ""}`} onClick={handleOpenSettingsPopup} title={t("menu.settings") || "Settings"}>
            <Settings size={14} />
          </button>
          {/* <button ref={profileButtonRef} className="bottom-bar-btn" onClick={handleOpenProfile} title={t("menu.userProfile") || "Profile"}>
            <User size={14} />
          </button> */}
        </div>
        <div className="bottom-bar-right">
          <SystemResourceMonitor t={t} />
          <span className="version-info">{appVersion && <>{appVersion}</>}</span>
        </div>
      </div>
      {settingsPopupVisible && (
        <div
          ref={settingsPopupRef}
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            top: settingsPopupPosition.top,
            left: settingsPopupPosition.left,
            width: "218px",
            background: "var(--bg-secondary)",
            border: "1px solid var(--border-color)",
            borderRadius: "5px",
            boxShadow: "0 6px 20px rgba(0, 0, 0, 0.22), 0 2px 6px rgba(0, 0, 0, 0.12)",
            zIndex: 1000,
            userSelect: "none",
            animation: "settingsPopupIn 0.14s cubic-bezier(0.16, 1, 0.3, 1)",
            overflow: "hidden",
          }}
        >
          {SETTINGS_CATEGORIES.map((cat, idx) => (
            <div
              key={cat.subView}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "var(--hover-bg)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "transparent";
              }}
              onClick={() => handleSettingsCategoryClick(cat.id, cat.subView)}
              style={{
                display: "flex",
                alignItems: "center",
                padding: "5px 12px",
                cursor: "pointer",
                color: "var(--text-primary)",
                fontSize: "12px",
                fontWeight: 450,
                lineHeight: "35px",
                background: "transparent",
                height: "35px",
                borderBottom: idx === SETTINGS_CATEGORIES.length - 1 ? "none" : "1px solid var(--border-color)",
              }}
            >
              <span
                style={{
                  flex: 1,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {isZh ? cat.labelZh : cat.labelEn}
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
};
export default BottomBar;
