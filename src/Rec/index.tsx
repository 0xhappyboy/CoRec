import React, { useState } from "react";
import { History } from "lucide-react";
import ScreenRecordTab from "./ScreenRecordTab";
import AudioRecordTab from "./AudioRecordTab";
import RecHistoryPanel from "./components/RecHistoryPanel";
interface RecProps {
  t: (key: string, params?: any) => string;
  sessionId?: string;
  language?: string;
  togglePanel?: () => void;
}
type RecTab = "screen" | "audio";
export const Rec: React.FC<RecProps> = ({ t, sessionId, language = "zh", togglePanel }) => {
  const isZh = t("i18n") === "zh";
  const [activeTab, setActiveTab] = useState<RecTab>("screen");
  const [historyPanelOpen, setHistoryPanelOpen] = useState(false);
  const tabs: { key: RecTab; label: string }[] = [
    { key: "screen", label: isZh ? "录屏" : "Screen" },
    { key: "audio", label: isZh ? "录音" : "Audio" },
  ];
  return (
    <div style={{ display: "flex", flex: 1, minHeight: 0, flexDirection: "column", background: "var(--bg-secondary)", overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "2px", padding: "6px 10px 0 10px", paddingTop: "0px", borderBottom: "1px solid var(--border-color)", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: "2px", flex: 1 }}>
          {tabs.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                style={{
                  padding: "9px 14px",
                  fontSize: "12px",
                  fontWeight: isActive ? 600 : 400,
                  color: isActive ? "var(--text-primary)" : "var(--text-tertiary)",
                  background: "transparent",
                  border: "none",
                  borderBottom: isActive ? "2px solid var(--accent-color, #4a9eff)" : "2px solid transparent",
                  cursor: "pointer",
                  transition: "color 0.15s, border-color 0.15s",
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <div
          style={{
            padding: "3px 0px",
          }}
        >
          <button
            type="button"
            onClick={() => setHistoryPanelOpen(true)}
            title={isZh ? "历史记录" : "History"}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: "28px",
              height: "28px",
              padding: "0",
              background: "transparent",
              border: "none",
              borderRadius: "5px",
              cursor: "pointer",
              color: "var(--text-secondary)",
              transition: "all 0.15s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "var(--hover-bg)";
              e.currentTarget.style.color = "var(--text-primary)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
              e.currentTarget.style.color = "var(--text-secondary)";
            }}
          >
            <History size={16} />
          </button>
        </div>
      </div>
      {/* Content area with relative positioning for overlay panel */}
      <div style={{ display: "flex", flex: 1, minHeight: 0, flexDirection: "column", overflow: "hidden", position: "relative" }}>
        {activeTab === "screen" ? <ScreenRecordTab t={t} sessionId={sessionId} language={language} togglePanel={togglePanel} /> : <AudioRecordTab t={t} sessionId={sessionId} language={language} togglePanel={togglePanel} />}
        {/* History panel - absolute positioned overlay, height matches content area */}
        {historyPanelOpen && (
          <div style={{ position: "absolute", top: 0, right: 0, bottom: 0, width: "480px", zIndex: 100 }}>
            <RecHistoryPanel isOpen={historyPanelOpen} onClose={() => setHistoryPanelOpen(false)} activeTab={activeTab} onTabChange={(tab) => setActiveTab(tab)} t={t} />
          </div>
        )}
      </div>
    </div>
  );
};
export default Rec;
