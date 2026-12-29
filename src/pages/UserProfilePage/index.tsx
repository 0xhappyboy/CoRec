// index.tsx
import React, { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { profileCommands } from "../../command/Profile";
import type { UserProfile as UserProfileType } from "../../command/Profile";
import { UserProfileProps, UserStats } from "./types";
import { UserIcon, MessageIcon, FileTextIcon, CrystalIcon, SettingsIcon, FireIcon, TrophyIcon, ChartIcon, BarChart3Icon, ClockIcon, LoadingSpinnerIcon, RefreshCwIcon, LayersIcon, SubsystemImageIcon, MusicIcon, VideoIcon } from "./icons";
import { formatNumber, formatLocalDate } from "./utils";
import { osCommands } from "../../command/os";
import Heatmap from "../../components/Heatmap";
import { showToast, ToastType } from "../../components/Toast";
import { showTooltip } from "../../components/Tooltip";
import { X } from "lucide-react";
import { SubSytemSwitch } from "../../config";
import { UserProfileHeader } from "./UserProfileHeader";
/** Root structure of one chat subsystem's statistics.json. */
interface ChatStatistics {
  version: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_task_count: number;
}
/** Canonical subsystem keys, mirroring the backend SubSystemEnum. */
type SubsystemKey =
  | "general"
  | "finance"
  | "map"
  | "code_editor"
  | "video"
  | "audio"
  | "sandbox3d"
  | "block_chain"
  // New subsystems
  | "image_editor"
  | "pixel_editor"
  | "database_client"
  | "docker_client"
  | "api_client"
  | "infinite_canvas";
/** Map of subsystem key -> that subsystem's chat statistics ledger. */
type SubsystemStatisticsMap = Partial<Record<SubsystemKey, ChatStatistics>>;
/**
 * Whether a given subsystem is currently enabled via its feature switch.
 */
const isSubsystemEnabled = (key: SubsystemKey): boolean => {
  switch (key) {
    case "general":
      return SubSytemSwitch.generalChat;
    case "finance":
      return SubSytemSwitch.chartChat;
    case "map":
      return SubSytemSwitch.mapChat;
    case "code_editor":
      return SubSytemSwitch.codeEditorChat;
    case "video":
      return SubSytemSwitch.videoEditor;
    case "audio":
      return SubSytemSwitch.audioEditor;
    case "sandbox3d":
      return SubSytemSwitch.sandbox3d;
    case "block_chain":
      return SubSytemSwitch.blockchain;
    // New subsystems
    case "image_editor":
      return SubSytemSwitch.imageEditor;
    case "pixel_editor":
      return SubSytemSwitch.pixelEditor;
    case "database_client":
      return SubSytemSwitch.databaseClient;
    case "docker_client":
      return SubSytemSwitch.dockerClient;
    case "api_client":
      return SubSytemSwitch.apiClient;
    case "infinite_canvas":
      return true;
    default:
      return false;
  }
};
/**
 * One record inside a media generation statistics.json.
 */
interface MediaTaskRecord {
  task_id: string;
  session_id: string;
  provider: string;
  model?: string | null;
  prompt: string;
  /** Token output reported by the provider (0 if not reported). */
  output_tokens?: number;
  usage?: any;
  /** image only: number of produced images for this task. */
  file_count?: number;
  /** image only: local paths of the produced images. */
  file_paths?: string[];
  /** audio / video only: produced media duration in seconds. */
  duration_seconds?: number | null;
  /** audio / video only: local path of the produced media. */
  file_path?: string | null;
  resolution?: string | null;
  format?: string | null;
  created_at: number;
  completed_at: number;
}
/** Root structure of a media generation statistics.json. */
interface MediaStatistics {
  version: number;
  modality: string;
  total_output_tokens: number;
  total_task_count: number;
  records: MediaTaskRecord[];
}
/** Metadata for each chat subsystem card: key, fallback label, accent color. */
const getSubsystemMeta = (isZh: boolean): { key: SubsystemKey; label: string; color: string }[] => [
  { key: "general", label: isZh ? "通用" : "General", color: "#818cf8" },
  { key: "finance", label: isZh ? "金融" : "Finance", color: "#10b981" },
  { key: "map", label: isZh ? "地图" : "Map", color: "#f59e0b" },
  { key: "code_editor", label: isZh ? "代码编辑器" : "CodeEditor", color: "#8b5cf6" },
  { key: "video", label: isZh ? "视频" : "Video", color: "#ec4899" },
  { key: "audio", label: isZh ? "音频" : "Audio", color: "#14b8a6" },
  { key: "sandbox3d", label: isZh ? "3D沙盒" : "SandBox3D", color: "#06b6d4" },
  { key: "block_chain", label: isZh ? "区块链" : "BlockChain", color: "#f43f5e" },
  { key: "image_editor", label: isZh ? "图像编辑器" : "ImageEditor", color: "#22c55e" },
  { key: "pixel_editor", label: isZh ? "像素编辑器" : "PixelEditor", color: "#eab308" },
  { key: "database_client", label: isZh ? "数据库客户端" : "DataBaseClient", color: "#0ea5e9" },
  { key: "docker_client", label: isZh ? "Docker客户端" : "DockerClient", color: "#3b82f6" },
  { key: "api_client", label: isZh ? "API客户端" : "ApiClient", color: "#a855f7" },
  { key: "infinite_canvas", label: isZh ? "无限画布" : "InfiniteCanvas", color: "#f97316" },
];
/**
 * Canonical subsystem keys, mirroring the backend SubSystemEnum.
 */
const SUBSYSTEM_KEYS: SubsystemKey[] = (
  [
    "general",
    "finance",
    "map",
    "code_editor",
    "video",
    "audio",
    "sandbox3d",
    "block_chain",
    // New subsystems
    "image_editor",
    "pixel_editor",
    "database_client",
    "docker_client",
    "api_client",
    "infinite_canvas",
  ] as SubsystemKey[]
).filter(isSubsystemEnabled);
/** Max height (px) of a per-model breakdown panel before it scrolls. */
const MODEL_BREAKDOWN_MAX_HEIGHT = 250;
const UserProfile: React.FC<UserProfileProps> = ({ t, onClose, currentSessionId }) => {
  const isZh = t("i18n") === "zh";
  const [userData, setUserData] = useState<UserStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [activityData, setActivityData] = useState<any[]>([]);
  const [tokenData, setTokenData] = useState<any[]>([]);
  const [categoryData, setCategoryData] = useState<any[]>([]);
  const [totalTokens, setTotalTokens] = useState(0);
  const [dateRange, setDateRange] = useState<"week" | "month" | "year">("month");
  const [dialogData, setDialogData] = useState<any[]>([]);
  const [hourlyData, setHourlyData] = useState<any[]>([]);
  const heatmapContainerRef = useRef<HTMLDivElement>(null);
  const [heatmapKey, setHeatmapKey] = useState(0);
  const [profileTokens, setProfileTokens] = useState<{ input: number; output: number }>({ input: 0, output: 0 });
  const [totalTaskCount, setTotalTaskCount] = useState<number>(0);
  const [sessionStats, setSessionStats] = useState<{
    totalSessions: number;
    totalMessages: number;
    sessionChatMap: Map<string, number>;
  }>({ totalSessions: 0, totalMessages: 0, sessionChatMap: new Map() });
  // init
  useEffect(() => {
    loadRealUserData();
  }, []);
  const loadRealUserData = async () => {
    setLoading(true);
    try {
      let profile: UserProfileType | null = null;
      try {
        profile = await profileCommands.getProfile();
      } catch (e) {
        console.warn("Failed to load profile, using defaults:", e);
      }
      const activityByDate: Map<string, number> = new Map();
      const dailyDialogCount: Map<string, number> = new Map();
      const hourlyCount: Map<number, number> = new Map();
      for (let i = 0; i < 24; i++) hourlyCount.set(i, 0);
      let aggregateInputTokens = 0;
      let aggregateOutputTokens = 0;
      let aggregateTaskCount = 0;
      let totalMessages = 0;
      const sessionChatMap = new Map<string, number>();
      const sessionSeen = new Set<string>();
      const totalSessions = sessionSeen.size;
      const totalTokensUsed = aggregateInputTokens + aggregateOutputTokens;
      setProfileTokens({ input: aggregateInputTokens, output: aggregateOutputTokens });
      setTotalTokens(totalTokensUsed);
      setTotalTaskCount(aggregateTaskCount);
      setSessionStats({ totalSessions, totalMessages, sessionChatMap });
      // Build per-record activity maps for the heatmap / dialog / hourly charts.
      // Build heatmap data
      const today = new Date();
      const startDate = new Date(new Date().getFullYear(), 0, 1);
      const endDate = new Date(new Date().getFullYear(), 11, 31);
      const heatmapData: any[] = [];
      let currentDate = new Date(startDate);
      while (currentDate <= endDate) {
        const dateStr = formatLocalDate(currentDate);
        const count = activityByDate.get(dateStr) || 0;
        heatmapData.push({ date: dateStr, count });
        currentDate.setDate(currentDate.getDate() + 1);
      }
      setActivityData(heatmapData);
      setHeatmapKey((prev) => prev + 1);
      // Set category data for pie chart using aggregate values
      setCategoryData([
        {
          name: isZh ? "输入" : "Input",
          value: aggregateInputTokens,
          color: "#818cf8",
        },
        {
          name: isZh ? "输出" : "Output",
          value: aggregateOutputTokens,
          color: "#10b981",
        },
      ]);
      // Build dialog data (last 7 days) from the aggregated records
      const last7Days: any[] = [];
      for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(today.getDate() - i);
        const dateStr = `${date.getMonth() + 1}/${date.getDate()}`;
        const key = formatLocalDate(date);
        last7Days.push({
          label: dateStr,
          count: dailyDialogCount.get(key) || 0,
        });
      }
      setDialogData(last7Days);
      // Build hourly data from the aggregated records
      const hourlyDataArray: any[] = [];
      for (let i = 0; i < 24; i++) {
        hourlyDataArray.push({
          hour: `${i}${isZh ? "时" : "h"}`,
          count: hourlyCount.get(i) || 0,
        });
      }
      setHourlyData(hourlyDataArray);
      // Calculate streak from activity data
      let streak = 0;
      const checkDate = new Date();
      for (let i = 0; i < 365; i++) {
        const dateStr = formatLocalDate(checkDate);
        if (activityByDate.has(dateStr)) {
          streak++;
          checkDate.setDate(checkDate.getDate() - 1);
        } else {
          break;
        }
      }
      // Get username
      let username = profile?.name || (isZh ? "用户" : "User");
      let email = profile?.email || `${username}@hippox.local`;
      if (!profile) {
        try {
          const systemUsername = await osCommands.getSystemUsername();
          if (systemUsername && systemUsername !== "用户") {
            username = systemUsername;
            email = `${systemUsername}@hippox.local`;
          }
        } catch (e) {
          console.error("Failed to get system username:", e);
        }
      }
      // Set user data. All aggregate numbers come from the statistics files.
      setUserData({
        username,
        email,
        joinDate: profile ? new Date(profile.created_at) : new Date(),
        totalSessions,
        totalMessages,
        totalTokensUsed,
        favoriteSkills: [],
        streakDays: streak,
        longestStreak: 0,
        achievements: [],
      });
    } catch (error) {
      console.error("Failed to load user data:", error);
      showToast(ToastType.ERROR, isZh ? "加载失败" : "Failed to load");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    const generateTokenDataFromStatistics = async () => {
      try {
        const totalInput = profileTokens.input;
        const totalOutput = profileTokens.output;
        // Generate chart data based on date range
        const days = dateRange === "year" ? 12 : dateRange === "month" ? 30 : 7;
        const result: any[] = [];
        const now = new Date();
        // Distribute tokens evenly across the period for visualization
        // TODO: For daily breakdown, consider storing daily token usage in each statistics file
        for (let i = days - 1; i >= 0; i--) {
          let label: string;
          if (dateRange === "year") {
            const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
            label = `${date.getMonth() + 1}${isZh ? "月" : "M"}`;
          } else {
            const date = new Date();
            date.setDate(now.getDate() - i);
            label = `${date.getMonth() + 1}/${date.getDate()}`;
          }
          const avgInput = Math.round(totalInput / Math.max(days, 1));
          const avgOutput = Math.round(totalOutput / Math.max(days, 1));
          result.push({
            label,
            inputTokens: avgInput,
            outputTokens: avgOutput,
            total: avgInput + avgOutput,
          });
        }
        setTokenData(result);
        // Update pie chart data
        setCategoryData([
          {
            name: isZh ? "输入" : "Input",
            value: totalInput,
            color: "#818cf8",
          },
          {
            name: isZh ? "输出" : "Output",
            value: totalOutput,
            color: "#10b981",
          },
        ]);
      } catch (error) {
        console.error("Failed to generate token data from statistics:", error);
      }
    };
    generateTokenDataFromStatistics();
  }, [dateRange, profileTokens, isZh]);
  // Fix SVG size in heatmap
  useEffect(() => {
    if (!heatmapContainerRef.current) return;
    const fixSvgSize = () => {
      const svg = heatmapContainerRef.current?.querySelector("svg");
      if (svg) {
        svg.style.width = "100%";
        svg.style.height = "180px";
      }
    };
    const timer = setTimeout(fixSvgSize, 150);
    const interval = setInterval(fixSvgSize, 500);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [activityData]);
  const handleRefreshData = () => {
    loadRealUserData();
    showToast(ToastType.SUCCESS, isZh ? "数据已刷新" : "Data refreshed");
  };
  const stats = userData || {
    username: isZh ? "用户" : "User",
    email: "",
    joinDate: new Date(),
    totalSessions: 0,
    totalMessages: 0,
    totalTokensUsed: 0,
    totalTasksExecuted: 0,
    favoriteSkills: [],
    streakDays: 0,
    longestStreak: 0,
    achievements: [],
  };
  /**
   * Aggregate media records by (provider, model) for a single modality.
   */
  const buildMediaModelBreakdown = (records: MediaTaskRecord[], getUsage: (r: MediaTaskRecord) => number): { key: string; provider: string; model: string; tokens: number; usage: number; tasks: number }[] => {
    const map = new Map<string, { provider: string; model: string; tokens: number; usage: number; tasks: Set<string> }>();
    for (const r of records) {
      const provider = r.provider || (isZh ? "未知" : "unknown");
      const model = r.model || (isZh ? "未知" : "unknown");
      const key = `${provider}::${model}`;
      if (!map.has(key)) {
        map.set(key, { provider, model, tokens: 0, usage: 0, tasks: new Set() });
      }
      const entry = map.get(key)!;
      entry.tokens += r.output_tokens || 0;
      entry.usage += getUsage(r);
      entry.tasks.add(r.task_id);
    }
    return Array.from(map.entries())
      .map(([key, v]) => ({
        key,
        provider: v.provider,
        model: v.model,
        tokens: v.tokens,
        usage: v.usage,
        tasks: v.tasks.size,
      }))
      .sort((a, b) => b.tokens - a.tokens || b.usage - a.usage);
  };
  if (loading) {
    return (
      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "var(--bg-primary)",
        }}
      >
        <div className="loading-spinner">
          <LoadingSpinnerIcon />
        </div>
        <style>{`
          @keyframes spin { to { transform: rotate(360deg); } }
          .loading-spinner-svg { animation: spin 0.8s linear infinite; color: var(--accent-color); }
        `}</style>
      </div>
    );
  }
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        height: "100%",
        background: "var(--bg-secondary)",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "4px 16px",
          borderBottom: "1px solid var(--border-color)",
          background: "var(--bg-secondary)",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ fontSize: "16px", color: "var(--text-secondary)" }}>
            <UserIcon />
          </span>
          <span
            style={{
              fontSize: "14px",
              fontWeight: 600,
              color: "var(--text-primary)",
            }}
          >
            {isZh ? "个人资料" : "Profile"}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <button
            onClick={handleRefreshData}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "var(--text-secondary)",
              padding: "4px 8px",
              borderRadius: "4px",
              display: "flex",
              alignItems: "center",
              width: "32px",
              height: "32px",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "var(--hover-bg)";
              showTooltip(isZh ? "刷新" : "Refresh", e.currentTarget);
            }}
            onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
          >
            <RefreshCwIcon />
          </button>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "var(--text-secondary)",
              padding: "4px 8px",
              borderRadius: "4px",
              display: "flex",
              alignItems: "center",
              fontSize: "18px",
              width: "32px",
              height: "32px",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "var(--hover-bg)";
              showTooltip(isZh ? "关闭" : "Close", e.currentTarget);
            }}
            onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
          >
            <X />
          </button>
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto" }}>
        <UserProfileHeader t={t} stats={stats} totalTaskCount={totalTaskCount} />
      </div>
    </div>
  );
};
export default UserProfile;
