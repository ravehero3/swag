import OracleBeatsModal from "../components/OracleBeatsModal";
import Campaigns from "./Campaigns";
import { DESIGN_SYSTEM } from '../constants/designSystem';
import { CZECH } from '../constants/czech';
import { useState, useEffect, useRef, useMemo } from "react";
import { Music, Image as ImageIcon, Upload, Star, ChevronUp, ChevronDown, Pencil, Check, X, Clock, Plus, Menu, Mail, AlertTriangle, CheckCircle2, Folder, Copy, Trash2, ArrowLeft, Tag, Zap, Sparkles, Search, Receipt, Layers, Users, ShieldCheck, MessageSquare, Settings, BarChart3, FileText, Share2, Edit3, Bell, Monitor, Smartphone, type LucideIcon } from "lucide-react";
import { useApp } from "../App.js";
import { useLocation } from "wouter";
import { toAudioProxyUrl } from "../lib/audioProxy.js";
import { filterAndSortBeatFiles } from "../lib/beatFolderUtils.js";
import SoundWave from "../components/SoundWave.js";
// Force rebuild 1788444345
import { BeatUploadModal } from "../components/BeatUploadModal.js";
import { AdminErrorLog } from "../components/AdminErrorLog.js";
import { EmailJourneyBuilder } from "../components/EmailJourneyBuilder";
import AdminHeader from "../components/AdminHeader.js";
import JourneyFlowBuilder from "../components/JourneyFlowBuilder.js";
import JourneyList from "../components/JourneyList";
import JourneysTabLayout from "../components/JourneysTabLayout";
import JourneyContainers from "../components/JourneyContainers.js";
import { TemplateCardGrid } from "../components/TemplateCardGrid.js";
import { VisualEmailBuilder } from "../components/VisualEmailBuilder.js";
import { EmailEditorModal } from "../components/EmailEditorModal.js";
import { EmailActivityTab } from "../components/EmailActivityTab.js";
import {
  BeatArtwork,
  parseArtworkConfig,
  DEFAULT_ARTWORK_CONFIG,
  type ArtworkConfig,
  type BlendMode,
} from "../components/BeatArtwork.js";
import { SlowDripTab } from "../components/SlowDripTab";

function AdminAudioPreview({ src }: { src: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) { audio.pause(); setIsPlaying(false); }
    else { audio.play().catch(() => {}); setIsPlaying(true); }
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onEnded = () => setIsPlaying(false);
    const onPause = () => setIsPlaying(false);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("pause", onPause);
    return () => { audio.removeEventListener("ended", onEnded); audio.removeEventListener("pause", onPause); };
  }, []);

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "12px", background: DESIGN_SYSTEM.colors.elevated, borderRadius: "8px", padding: "10px 14px", border: "1px solid #1a1a1a" }}>
      <audio ref={audioRef} src={src} />
      <button
        type="button"
        onClick={toggle}
        style={{ width: "36px", height: "36px", borderRadius: "50%", background: DESIGN_SYSTEM.colors.textPrimary, border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "background 0.15s" }}
      >
        {isPlaying
          ? <svg width="11" height="11" viewBox="0 0 24 24" fill="#000"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
          : <svg width="11" height="11" viewBox="0 0 24 24" fill="#000"><path d="M5 3l14 9-14 9V3z"/></svg>
        }
      </button>
      <div style={{ flex: 1, minWidth: 0 }}>
        <SoundWave audioRef={audioRef as React.RefObject<HTMLAudioElement>} isPlaying={isPlaying} audioUrl={src} />
      </div>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

interface Beat {
  id: number;
  title: string;
  artist: string;
  bpm: number;
  key: string;
  price: number;
  preview_url: string;
  file_url: string;
  artwork_url: string;
  trackout_url?: string;
  tags: string[];
  is_published: boolean;
  is_highlighted: boolean;
  waveform_data?: number[] | null;
  order_index?: number;
}

interface StagedBeat {
  localId: string;
  file: File;
  status: "pending" | "uploading" | "done" | "error";
  progress: number;
  previewUrl: string;
  errorMsg: string;
  title: string;
  artist: string;
  bpm: string;
  key: string;
  price: string;
  isPublished: boolean;
}

interface SoundKit {
  id: number;
  title: string;
  description: string;
  type: string;
  price: number;
  is_free: boolean;
  number_of_sounds: number;
  tags: string[];
  preview_url: string;
  preview_urls: string[];
  preview_labels: string[];
  file_url: string;
  artwork_url: string;
  extra_artwork_urls?: string[];
  legal_info: string;
  author_info: string;
  is_published: boolean;
  order_index?: number;
  waveform_data?: number[] | null;
}

interface LicenseType {
  id: number;
  name: string;
  description: string;
  price: number;
  file_types: string[];
  terms_text: string;
  is_negotiable: boolean;
  is_active: boolean;
  contract_template: string | null;
  created_at: string;
}

type AdminTab = "orders" | "beats" | "kits" | "zakaznici" | "licenses" | "marketing" | "komentare" | "nastaveni" | "email-journey" | "notifikace";

const ADMIN_NAV: { id: AdminTab; label: string; icon: LucideIcon }[] = [
  { id: "orders",    label: "Objednávky", icon: Receipt        },
  { id: "beats",     label: "Beaty",      icon: Music          },
  { id: "kits",      label: "Zvuky",      icon: Layers         },
  { id: "zakaznici", label: "Zákazníci",  icon: Users          },
  { id: "licenses",  label: "Licence",    icon: ShieldCheck    },
  { id: "marketing", label: "Marketing",  icon: BarChart3      },
  { id: "komentare", label: "Komentáře",  icon: MessageSquare  },
  { id: "nastaveni", label: "Nastavení",  icon: Settings       },
  { id: "email-journey", label: "E-mailová cesta zákazníka", icon: Mail },
  { id: "notifikace", label: "Oznámení", icon: Bell },
];

const LEGACY_TAB_MAP: Record<string, AdminTab> = {
  emails: "marketing", promo: "marketing", slevy: "marketing",
  seo: "nastaveni", ig_stories: "orders", artworks: "beats", konfigurace: "nastaveni",
};


// Notifications Tab Component
function NotifikaceTab() {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "purchase" | "like" | "comment" | "system">("all");

  useEffect(() => {
    fetchNotifications();
  }, [filter]);

  const fetchNotifications = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/notifications?limit=100`, { credentials: "include" });
      if (res.ok) {
        let data = await res.json();
        if (filter !== "all") {
          data = data.filter((n: any) => n.type === filter);
        }
        setNotifications(data);
      }
    } catch (err) {
      console.error("Error fetching notifications:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await fetch(`/api/admin/notifications/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      setNotifications(notifications.filter((n) => n.id !== id));
    } catch (err) {
      console.error("Error deleting notification:", err);
    }
  };

  const getNotificationIcon = (type: string) => {
    const icons: Record<string, string> = {
      purchase: "🛒",
      like: "❤️",
      comment: "💬",
      system: "⚙️",
    };
    return icons[type] || "📬";
  };

  const getFilterLabel = (type: string) => {
    const labels: Record<string, string> = {
      all: "Všechna",
      purchase: "Nákupy",
      like: "Oblíbené",
      comment: "Komentáře",
      system: "Systém",
    };
    return labels[type] || type;
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString("cs-CZ", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div style={{ paddingBottom: "60px" }}>
      <div style={{ marginBottom: "24px" }}>
        <h1 style={{ margin: 0, fontSize: "22px", fontWeight: 700, color: DESIGN_SYSTEM.colors.textPrimary }}>Oznámení</h1>
        <p style={{ margin: "6px 0 0", fontSize: "13px", color: "#444" }}>Sledujte nákupy, oblíbené položky a komentáře</p>
      </div>

      {/* Filters */}
      <div style={{ display: "flex", gap: "8px", marginBottom: "20px", flexWrap: "wrap" }}>
        {(["all", "purchase", "like", "comment", "system"] as const).map((type) => (
          <button
            key={type}
            onClick={() => setFilter(type)}
            style={{
              background: filter === type ? "#0B99FC" : "rgba(255,255,255,0.05)",
              border: filter === type ? "1px solid #0B99FC" : "1px solid rgba(255,255,255,0.1)",
              color: filter === type ? "#fff" : "#888",
              borderRadius: "6px",
              padding: "8px 14px",
              fontSize: "11px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {getNotificationIcon(type)} {getFilterLabel(type)}
          </button>
        ))}
      </div>

      {/* Notifications Table */}
      {loading ? (
        <div style={{ padding: "20px", color: "#555" }}>Načítání…</div>
      ) : notifications.length === 0 ? (
        <div style={{ padding: "20px", color: "#555" }}>Žádná oznámení</div>
      ) : (
        <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid #222", borderRadius: "6px", overflow: "hidden" }}>
          {notifications.map((notif) => (
            <div
              key={notif.id}
              style={{
                padding: "16px",
                borderBottom: "1px solid #1a1a1a",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                background: notif.is_read ? "transparent" : "rgba(225, 29, 72, 0.08)",
              }}
            >
              <div style={{ display: "flex", gap: "12px", flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: "18px" }}>{getNotificationIcon(notif.type)}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: "12px", fontWeight: 600, marginBottom: "2px" }}>{notif.title}</div>
                  <div style={{ fontSize: "11px", color: "#999", marginBottom: "2px" }}>{notif.description}</div>
                  <div style={{ fontSize: "10px", color: "#666" }}>{formatDate(notif.created_at)}</div>
                </div>
              </div>
              <button
                onClick={() => handleDelete(notif.id)}
                style={{
                  background: "rgba(255,255,255,0.05)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  color: "#888",
                  borderRadius: "4px",
                  padding: "6px 8px",
                  fontSize: "10px",
                  cursor: "pointer",
                  marginLeft: "12px",
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Admin() {
  const { settings, refreshSettings } = useApp() as any;
  const [, navigate] = useLocation();
  const initialTab = (() => {
    const p = new URLSearchParams(window.location.search).get("tab") || "";
    const valid = ADMIN_NAV.map(n => n.id);
    if (valid.includes(p as AdminTab)) return p as AdminTab;
    if (LEGACY_TAB_MAP[p]) return LEGACY_TAB_MAP[p];
    return "orders" as AdminTab;
  })();
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [beats, setBeats] = useState<Beat[]>([]);
  const [kits, setKits] = useState<SoundKit[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [licenses, setLicenses] = useState<LicenseType[]>([]);
  const [showBeatForm, setShowBeatForm] = useState(false);
  const [showKitForm, setShowKitForm] = useState(false);
  const [editingBeat, setEditingBeat] = useState<Beat | null>(null);
  const [editingKit, setEditingKit] = useState<SoundKit | null>(null);
  const [adminChecked, setAdminChecked] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminLoading, setAdminLoading] = useState(true);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string>("");
  const [adminName, setAdminName] = useState<string>("Admin");
  const [showBeatUploadModal, setShowBeatUploadModal] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [oracleModalVisible, setOracleModalVisible] = useState(false);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 900);
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  // Fetch admin info on mount
  useEffect(() => {
    const fetchAdminInfo = async () => {
      try {
        const res = await fetch("/api/auth/me", { credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          setAdminEmail(data.email || "admin@voodoo808.com");
          setAdminName(data.name || data.email?.split("@")[0] || "Admin");
        }
      } catch (err) {
        console.error("Error fetching admin info:", err);
      }
    };
    fetchAdminInfo();
  }, []);

  useEffect(() => {
    const checkAdmin = async () => {
      try {
        const res = await fetch("/api/auth/me", { credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          if (data.user?.isAdmin) {
            setIsAdmin(true);
            setAdminChecked(true);
            await loadData();
          } else {
            navigate("/prihlasit-se");
          }
        } else {
          navigate("/prihlasit-se");
        }
      } catch (err) {
        console.error("Admin auth check failed:", err);
        navigate("/prihlasit-se");
      } finally {
        setAdminLoading(false);
      }
    };
    checkAdmin();
  }, [navigate]);

  const loadData = async () => {
    setAdminError(null);
    try {
      const [beatsRes, kitsRes, ordersRes, licensesRes] = await Promise.all([
        fetch("/api/beats/all", { credentials: "include" }),
        fetch("/api/sound-kits/all", { credentials: "include" }),
        fetch("/api/orders", { credentials: "include" }),
        fetch("/api/licenses/all", { credentials: "include" }),
      ]);

      const responses = [beatsRes, kitsRes, ordersRes, licensesRes];
      for (const res of responses) {
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            navigate("/prihlasit-se");
            return;
          }
          const errorData = await res.json().catch(() => null);
          const message = errorData?.error || `Chyba serveru (${res.status})`;
          throw new Error(message);
        }
      }

      const [beatsData, kitsData, ordersData, licensesData] = await Promise.all([
        beatsRes.json(),
        kitsRes.json(),
        ordersRes.json(),
        licensesRes.json(),
      ]);

      setBeats(Array.isArray(beatsData) ? beatsData : []);
      setKits(Array.isArray(kitsData) ? kitsData : []);
      setOrders(Array.isArray(ordersData) ? ordersData : []);
      setLicenses(Array.isArray(licensesData) ? licensesData : []);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("Failed to load admin data:", message);
      setAdminError(message);
    }
  };

  if (adminLoading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#000" }}>
        <div style={{ fontSize: "13px", color: "#444", letterSpacing: "0.05em" }}>Načítám...</div>
      </div>
    );
  }

  if (adminError) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#000", padding: "20px" }}>
        <div style={{ maxWidth: "480px", textAlign: "center" }}>
          <div style={{ fontSize: "14px", color: DESIGN_SYSTEM.colors.textPrimary, marginBottom: "20px" }}>{adminError}</div>
          <button className="btn btn-filled" onClick={loadData}>Zkusit znovu</button>
        </div>
      </div>
    );
  }

  if (!adminChecked || !isAdmin) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#000" }}>
        <div style={{ fontSize: "13px", color: "#444" }}>Přesměrovávám...</div>
      </div>
    );
  }

  const pendingBank = orders.filter((o: any) => o.status === "awaiting_payment" && o.payment_method === "bank_transfer").length;

  return (
    <>
      <AdminErrorLog />
      <AdminHeader 
        adminEmail={adminEmail}
        adminName={adminName}
        onNavigateToNotifications={() => setTab("notifikace")}
        onLogout={() => {
          fetch("/api/auth/logout", { method: "POST", credentials: "include" })
            .then(() => window.location.href = "/")
            .catch(err => console.error("Logout error:", err));
        }}
      />

      {/* Mobile sticky header */}
      {isMobile && (
        <header style={{
          position: "sticky",
          top: 0,
          zIndex: 90,
          height: "56px",
          background: "rgba(10,10,10,0.95)",
          backdropFilter: "blur(12px)",
          borderBottom: "1px solid #1a1a1a",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 16px",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <button
              onClick={() => setSidebarOpen(prev => !prev)}
              aria-label="Otevřít menu"
              style={{
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.1)",
                color: DESIGN_SYSTEM.colors.textPrimary,
                fontSize: "18px",
                cursor: "pointer",
                padding: "6px 10px",
                borderRadius: "8px",
                display: "flex",
                alignItems: "center",
                lineHeight: 1,
              }}
            >
              {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
            <a href="/" style={{ display: "flex", alignItems: "center" }}>
              <img src="/uploads/artwork/voodoo808-logo.png" alt="VOODOO808" style={{ height: "20px", width: "auto" }} />
            </a>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "11px", color: DESIGN_SYSTEM.colors.textSecondary, textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 600 }}>
              {ADMIN_NAV.find(n => n.id === tab)?.label}
            </span>
            {pendingBank > 0 && (
              <span style={{
                fontSize: "10px", fontWeight: 700,
                background: "#fbbf24", color: "#000",
                borderRadius: "10px", padding: "2px 6px",
              }}>{pendingBank}</span>
            )}
          </div>
        </header>
      )}

      {/* Mobile drawer backdrop */}
      {isMobile && sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.75)",
            backdropFilter: "blur(4px)",
            zIndex: 99,
          }}
        />
      )}

      <style>{`
        ::-webkit-scrollbar {
          width: 8px;
          height: 8px;
        }
        ::-webkit-scrollbar-track {
          background: transparent;
        }
        ::-webkit-scrollbar-thumb {
          background: #333;
          border-radius: 4px;
        }
        ::-webkit-scrollbar-thumb:hover {
          background: #555;
        }
      `}</style>

      <div style={{
        display: "flex",
        flexDirection: isMobile ? "column" : "row",
        minHeight: "100vh",
        background: "#000",
        color: DESIGN_SYSTEM.colors.textPrimary,
        paddingTop: "42px",
        paddingBottom: "32px",
        marginTop: 0,
      }}>
        {/* ── Sidebar (Drawer on mobile, Sticky on desktop) ── */}
        <aside style={{
          width: "232px",
          flexShrink: 0,
          background: "rgba(12, 12, 12, 0.92)",
          backdropFilter: "saturate(180%) blur(20px)",
          WebkitBackdropFilter: "saturate(180%) blur(20px)",
          borderRight: "1px solid rgba(255, 255, 255, 0.06)",
          display: "flex",
          flexDirection: "column",
          position: isMobile ? "fixed" : "sticky",
          top: 0,
          left: isMobile ? (sidebarOpen ? 0 : "-242px") : 0,
          zIndex: isMobile ? 100 : 1,
          height: "100vh",
          overflowY: "auto",
          scrollbarWidth: "none",
          transition: isMobile ? "left 0.3s cubic-bezier(0.32, 0.72, 0, 1)" : "none",
          boxShadow: isMobile && sidebarOpen ? "4px 0 32px rgba(0,0,0,0.7)" : "none",
        }}>
          {/* Brand */}
          <div style={{ padding: "20px 20px 16px", borderBottom: "1px solid rgba(255, 255, 255, 0.06)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <a href="/" style={{ textDecoration: "none", display: "flex", flexDirection: "column", gap: "2px" }}>
              <img src="/uploads/artwork/voodoo808-logo.png" alt="VOODOO808" style={{ height: "22px", width: "auto", opacity: 0.9 }} />
              <div style={{ fontSize: "10px", color: "rgba(255, 255, 255, 0.2)", letterSpacing: "0.12em", marginTop: "4px", textTransform: "uppercase", fontWeight: 500 }}>Studio</div>
            </a>
            {isMobile && (
              <button
                onClick={() => setSidebarOpen(false)}
                style={{
                  background: "rgba(255, 255, 255, 0.06)",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                  color: "rgba(255, 255, 255, 0.5)",
                  cursor: "pointer",
                  padding: "6px",
                  borderRadius: "8px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>

          {/* Nav */}
          <nav style={{ flex: 1, padding: "12px 12px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
            {ADMIN_NAV.map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              const badge = id === "orders" && pendingBank > 0 ? pendingBank : null;
              return (
                <button
                  key={id}
                  data-testid={`tab-${id}`}
                  onClick={() => {
                    setTab(id);
                    if (isMobile) setSidebarOpen(false);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    width: "100%",
                    padding: "8px 12px",
                    background: active ? "rgba(255, 255, 255, 0.09)" : "transparent",
                    border: "none",
                    borderRadius: "9px",
                    color: active ? "#ffffff" : "rgba(255, 255, 255, 0.45)",
                    fontSize: "13px",
                    fontFamily: "inherit",
                    fontWeight: active ? 500 : 400,
                    cursor: "pointer",
                    textAlign: "left",
                    letterSpacing: "0.005em",
                    transition: "all 180ms cubic-bezier(0.32, 0.72, 0, 1)",
                    boxSizing: "border-box",
                    boxShadow: active ? "inset 0 0.5px 0 rgba(255, 255, 255, 0.1), 0 1px 3px rgba(0, 0, 0, 0.2)" : "none",
                  }}
                  onMouseEnter={e => {
                    if (!active) {
                      (e.currentTarget as HTMLButtonElement).style.color = "rgba(255, 255, 255, 0.7)";
                      (e.currentTarget as HTMLButtonElement).style.background = "rgba(255, 255, 255, 0.04)";
                    }
                  }}
                  onMouseLeave={e => {
                    if (!active) {
                      (e.currentTarget as HTMLButtonElement).style.color = "rgba(255, 255, 255, 0.45)";
                      (e.currentTarget as HTMLButtonElement).style.background = "transparent";
                    }
                  }}
                >
                  <Icon size={16} style={{ flexShrink: 0, opacity: active ? 1 : 0.6 }} />
                  <span style={{ flex: 1 }}>{label}</span>
                  {badge && (
                    <span style={{
                      fontSize: "10px", fontWeight: 600, lineHeight: 1,
                      background: "rgba(255, 179, 64, 0.2)", color: "#ffb340",
                      borderRadius: "9999px", padding: "2px 7px",
                      border: "0.5px solid rgba(255, 179, 64, 0.25)",
                      flexShrink: 0,
                    }}>{badge}</span>
                  )}
                </button>
              );
            })}
            </div>
          </nav>

          {/* Footer */}
          <div style={{ padding: "16px 20px", borderTop: "1px solid rgba(255, 255, 255, 0.06)", display: "flex", flexDirection: "column", gap: "10px" }}>
            <button
              onClick={() => { setOracleModalVisible(true); if (isMobile) setSidebarOpen(false); }}
              style={{
                display: "flex", alignItems: "center", gap: "8px",
                width: "100%", padding: "9px 12px",
                background: "rgba(114, 46, 209, 0.2)",
                border: "1px solid rgba(114, 46, 209, 0.35)",
                borderRadius: "9px",
                color: "#c084fc",
                fontSize: "13px", fontWeight: 500, fontFamily: "inherit",
                cursor: "pointer",
                transition: "all 180ms",
                letterSpacing: "0.005em",
              }}
              onMouseEnter={e => { e.currentTarget.style.background = "rgba(114, 46, 209, 0.35)"; e.currentTarget.style.color = "#d8b4fe"; }}
              onMouseLeave={e => { e.currentTarget.style.background = "rgba(114, 46, 209, 0.2)"; e.currentTarget.style.color = "#c084fc"; }}
            >
              <Folder size={16} style={{ flexShrink: 0 }} />
              <span>ORACLE BEATS</span>
            </button>
            <a
              href="/"
              style={{ fontSize: "12px", color: "rgba(255, 255, 255, 0.25)", textDecoration: "none", letterSpacing: "0.02em", display: "inline-flex", alignItems: "center", gap: "6px", transition: "color 180ms" }}
              onMouseEnter={e => (e.currentTarget.style.color = "rgba(255, 255, 255, 0.6)")}
              onMouseLeave={e => (e.currentTarget.style.color = "rgba(255, 255, 255, 0.25)")}
            >
              <ArrowLeft size={12} />
              <span>Zpět na web</span>
            </a>
          </div>
        </aside>

        {/* ── Main content ── */}
        <main style={{
          flex: 1,
          minWidth: 0,
          padding: isMobile ? "20px 16px 60px" : "36px 44px 80px",
          overflowX: "hidden",
        }}>
        {tab === "beats" && (
          <BeatsTab
            beats={beats}
            licenses={licenses}
            showForm={showBeatForm}
            setShowForm={setShowBeatForm}
            editing={editingBeat}
            setEditing={setEditingBeat}
            onRefresh={loadData}
            loadData={loadData}
            settings={settings}
            showBeatUploadModal={showBeatUploadModal}
            setShowBeatUploadModal={setShowBeatUploadModal}
          />
        )}
        {tab === "kits" && (
          <KitsTab
            kits={kits}
            showForm={showKitForm}
            setShowForm={setShowKitForm}
            editing={editingKit}
            setEditing={setEditingKit}
            onRefresh={loadData}
          />
        )}
        {tab === "orders"    && <OrdersTab orders={orders} onRefresh={loadData} />}
        {tab === "zakaznici" && <ZakazniciTab />}
        {tab === "licenses"  && <LicensesTab licenses={licenses} onRefresh={loadData} />}
        {tab === "marketing" && <MarketingTab settings={settings} onRefresh={refreshSettings} />}
        {tab === "email-journey" && <div style={{ height: "100%", display: "flex", flexDirection: "column", background: "#000" }}><MarketingTab settings={settings} onRefresh={refreshSettings} initialSub="journeys" /></div>}
        {tab === "komentare" && <KomentareTab />}
        {tab === "notifikace" && <NotifikaceTab />}
        {tab === "nastaveni" && <NastaveniTab settings={settings} onRefresh={refreshSettings} beats={beats} />}
      </main>
      </div>

      <OracleBeatsModal visible={oracleModalVisible} onClose={() => setOracleModalVisible(false)} />
    </>
  );
}

const PRICE_TYPES_BEAT = [
  { id: "beat", label: "Beat", sublabel: "5 000 – 10 000 Kč", price: 5000 },
  { id: "promo", label: "Promo", sublabel: "Zdarma", price: 0 },
] as const;

type BeatPriceType = typeof PRICE_TYPES_BEAT[number]["id"];

async function computeWaveformInBrowser(previewUrl: string): Promise<number[] | null> {
  const BAR_COUNT = 480;
  try {
    const proxyUrl = toAudioProxyUrl(previewUrl);
    const response = await fetch(proxyUrl);
    if (!response.ok) return null;
    const arrayBuffer = await response.arrayBuffer();

    const audioCtx = new AudioContext({ sampleRate: 22050 });
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

    const numChannels = audioBuffer.numberOfChannels;
    const length = audioBuffer.length;
    const mono = new Float32Array(length);
    for (let c = 0; c < numChannels; c++) {
      const channelData = audioBuffer.getChannelData(c);
      for (let i = 0; i < length; i++) mono[i] += channelData[i] / numChannels;
    }

    const samplesPerBin = Math.floor(length / BAR_COUNT);
    if (samplesPerBin < 1) { await audioCtx.close(); return null; }

    const rawPeaks = new Float32Array(BAR_COUNT);
    const bassPeaks = new Float32Array(BAR_COUNT);
    const alpha = 1 - Math.exp(-2 * Math.PI * 100 / 22050);
    let lpState = 0;

    for (let i = 0; i < BAR_COUNT; i++) {
      const start = i * samplesPerBin;
      const end = Math.min(start + samplesPerBin, length);
      let maxRaw = 0;
      let maxBass = 0;
      for (let j = start; j < end; j++) {
        const s = Math.abs(mono[j]);
        lpState = lpState * (1 - alpha) + s * alpha;
        if (s > maxRaw) maxRaw = s;
        if (lpState > maxBass) maxBass = lpState;
      }
      rawPeaks[i] = maxRaw;
      bassPeaks[i] = maxBass;
    }

    let maxR = 0.001, maxB = 0.001;
    for (let i = 0; i < BAR_COUNT; i++) {
      if (rawPeaks[i] > maxR) maxR = rawPeaks[i];
      if (bassPeaks[i] > maxB) maxB = bassPeaks[i];
    }

    const result = Array.from({ length: BAR_COUNT }, (_, i) =>
      Math.min(1, (rawPeaks[i] / maxR) * 0.60 + (bassPeaks[i] / maxB) * 0.55)
    );

    await audioCtx.close();
    return result;
  } catch (e) {
    console.error("[Waveform] Browser computation failed:", e);
    return null;
  }
}

function getBeatWaveformQuality(data: number[]): { label: string; color: string } {
  if (!data || data.length < 10) return { label: "nízká", color: "#e53935" };
  const avg = data.reduce((a, b) => a + b, 0) / data.length;
  const max = Math.max(...data);
  const nonZero = data.filter(v => v > 0.01).length / data.length;
  if (max < 0.1 || nonZero < 0.3) return { label: "nízká", color: "#e53935" };
  if (avg > 0.35 && nonZero > 0.8 && data.length >= 100) return { label: "výborná", color: DESIGN_SYSTEM.colors.success };
  if (avg > 0.2 && nonZero > 0.6) return { label: "dobrá", color: "#7cb342" };
  return { label: "střední", color: "#f9a825" };
}

function BeatWaveformSparkline({ data, hovered }: { data: number[]; hovered?: boolean }) {
  const N = 60;
  const W = 130;
  const H = 28;
  const gap = 0.6;
  const barW = Math.max(0.5, (W - gap * (N - 1)) / N);
  const step = data.length / N;
  const bars = Array.from({ length: N }, (_, i) => {
    const start = Math.floor(i * step);
    const end = Math.min(Math.floor((i + 1) * step), data.length);
    let sum = 0;
    for (let j = start; j < end; j++) sum += data[j];
    return end > start ? sum / (end - start) : 0;
  });
  const mid = H / 2;
  const topMax = mid - 1.5;
  const botMax = mid * 0.4;
  const quality = getBeatWaveformQuality(data);
  const barFill = hovered ? quality.color : "rgba(255,255,255,0.42)";
  const barFillBot = hovered ? quality.color + "44" : "rgba(255,255,255,0.12)";
  return (
    <svg width={W} height={H} style={{ display: "block", flexShrink: 0, transition: "opacity 150ms", opacity: hovered ? 1 : 0.75 }}>
      {bars.map((v, i) => {
        const x = i * (barW + gap);
        const topH = Math.max(0.8, v * topMax);
        const botH = Math.max(0.4, v * botMax);
        return (
          <g key={i}>
            <rect x={x} y={mid - topH} width={barW} height={topH} fill={barFill} rx={0.5} style={{ transition: "fill 150ms" }} />
            <rect x={x} y={mid} width={barW} height={botH} fill={barFillBot} rx={0.5} style={{ transition: "fill 150ms" }} />
          </g>
        );
      })}
    </svg>
  );
}

function WaveformModal({ beat, onClose }: { beat: Beat; onClose: () => void }) {
  const data = beat.waveform_data!;
  const N = data.length;
  const W = 480;
  const H = 80;
  const gap = 0.8;
  const barW = Math.max(0.8, (W - gap * (N - 1)) / N);
  const mid = H / 2;
  const topMax = mid - 2;
  const botMax = mid * 0.38;
  const quality = getBeatWaveformQuality(data);
  return (
    <div
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: DESIGN_SYSTEM.zIndex.modal, display: "flex", alignItems: "center", justifyContent: "center" }}
      onClick={onClose}
    >
      <div
        style={{ background: DESIGN_SYSTEM.colors.tertiary, border: "1px solid #2a2a2a", borderRadius: "6px", padding: "24px 28px", minWidth: "540px", maxWidth: "90vw" }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
          <div>
            <div style={{ fontSize: "14px", fontWeight: 600, color: DESIGN_SYSTEM.colors.textPrimary, marginBottom: "2px" }}>{beat.title}</div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <div style={{ width: "6px", height: "6px", borderRadius: "50%", background: quality.color, boxShadow: `0 0 5px ${quality.color}` }} />
              <span style={{ fontSize: "11px", color: quality.color, fontFamily: "monospace" }}>{quality.label}</span>
              <span style={{ fontSize: "11px", color: "#444", fontFamily: "monospace" }}>· {N} bodů</span>
            </div>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: "20px", lineHeight: 1 }}>×</button>
        </div>
        <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: "block", overflow: "visible" }}>
          {data.map((v, i) => {
            const x = i * (barW + gap);
            const topH = Math.max(0.5, v * topMax);
            const botH = Math.max(0.3, v * botMax);
            return (
              <g key={i}>
                <rect x={x} y={mid - topH} width={barW} height={topH} fill={quality.color} opacity={0.75} rx={0.3} />
                <rect x={x} y={mid} width={barW} height={botH} fill={quality.color} opacity={0.22} rx={0.3} />
              </g>
            );
          })}
        </svg>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: "12px", fontSize: "10px", color: "#444" }}>
          <span>0:00</span>
          <span style={{ color: DESIGN_SYSTEM.colors.success, display: "flex", alignItems: "center", gap: "4px" }}>
            <svg width="8" height="8" viewBox="0 0 10 10" fill="none">
              <circle cx="5" cy="5" r="4" fill={DESIGN_SYSTEM.colors.success} />
              <path d="M3 5l1.5 1.5L7.5 3.5" stroke="#000" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Připraveno
          </span>
          <span>konec</span>
        </div>
      </div>
    </div>
  );
}

// Validates a Google Drive folder/file URL: shape check + reachability via server-side proxy.
// Renders a coloured badge so the admin can immediately see whether the link is set up correctly.
function GDriveLinkStatus({ url }: { url: string }) {
  const [state, setState] = useState<{ status: "idle" | "checking" | "ok" | "warn" | "bad"; message: string }>({ status: "idle", message: "" });

  const driveIdMatch = (() => {
    if (!url) return null;
    const m = url.match(/\/(?:folders|file\/d|drive\/folders|drive\/u\/\d+\/folders)\/([a-zA-Z0-9_-]{10,})/);
    if (m) return { id: m[1], kind: url.includes("/folders") ? "folder" : "file" };
    const idParam = url.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    if (idParam) return { id: idParam[1], kind: "file" };
    return null;
  })();

  const verify = async () => {
    if (!url) return;
    setState({ status: "checking", message: "Ověřuji…" });
    try {
      const res = await fetch(`/api/gdrive/check?url=${encodeURIComponent(url)}`, { credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setState({ status: "ok", message: data.message || "Odkaz je veřejně dostupný" });
      } else {
        setState({ status: "bad", message: data.error || `Nedostupné (HTTP ${res.status})` });
      }
    } catch (e: any) {
      setState({ status: "bad", message: e?.message || "Chyba při ověření" });
    }
  };

  if (!url) return null;

  // Format check first (fast, no network)
  if (!driveIdMatch) {
    return (
      <div style={{ marginTop: "6px", fontSize: "12px", color: "#ff9800", display: "flex", alignItems: "center", gap: "6px" }}>
        <AlertTriangle size={13} style={{ flexShrink: 0 }} />
        <span>Toto nevypadá jako Google Drive URL</span>
      </div>
    );
  }

  const colour = state.status === "ok" ? DESIGN_SYSTEM.colors.success : state.status === "bad" ? "#ff5252" : state.status === "checking" ? "#0B99FC" : DESIGN_SYSTEM.colors.textSecondary;
  const icon = state.status === "ok" ? "✓" : state.status === "bad" ? "✗" : state.status === "checking" ? "…" : "?";

  return (
    <div style={{ marginTop: "6px", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
      <span style={{ fontSize: "12px", color: colour, display: "inline-flex", alignItems: "center", gap: "6px" }}>
        <span style={{ width: "16px", display: "inline-block", textAlign: "center" }}>{icon}</span>
        <span>{state.status === "idle" ? `Drive ${driveIdMatch.kind} • ${driveIdMatch.id.slice(0, 10)}…` : state.message}</span>
      </span>
      <button
        type="button"
        onClick={verify}
        disabled={state.status === "checking"}
        style={{ background: "transparent", border: "1px solid #333", color: DESIGN_SYSTEM.colors.textSecondary, padding: "2px 8px", borderRadius: "3px", fontSize: "11px", cursor: state.status === "checking" ? "default" : "pointer" }}
        data-testid="button-verify-gdrive"
      >
        {state.status === "idle" ? "Ověřit dostupnost" : "Ověřit znovu"}
      </button>
    </div>
  );
}

function ArtworkPreview({ url, onDelete, testId }: { url: string; onDelete: () => void; testId: string }) {
  const [bust, setBust] = useState(0);
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");
  useEffect(() => { setStatus("loading"); }, [url, bust]);
  const cacheBustedSrc = bust > 0 ? `${url}${url.includes("?") ? "&" : "?"}_=${bust}` : url;
  return (
    <div style={{ marginTop: "8px", padding: "10px", background: "#0f0f0f", border: "1px solid #2a2a2a", borderRadius: "4px" }}>
      <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
        <img
          src={cacheBustedSrc}
          alt="artwork preview"
          referrerPolicy="no-referrer"
          decoding="async"
          loading="lazy"
          onLoad={() => setStatus("ok")}
          onError={() => setStatus("error")}
          style={{
            width: "96px", height: "96px", objectFit: "cover", borderRadius: "3px",
            background: DESIGN_SYSTEM.colors.tertiary, border: status === "error" ? "1px solid #ff5252" : "1px solid #2a2a2a",
            opacity: status === "error" ? 0.3 : 1,
          }}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          {status === "loading" && (
            <div style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary }}>Načítám náhled…</div>
          )}
          {status === "ok" && (
            <div style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.success, marginBottom: "4px" }}>✓ Obrázek načten – tak ho uvidí návštěvníci</div>
          )}
          {status === "error" && (
            <div style={{ fontSize: "12px", color: "#ff5252", marginBottom: "6px", lineHeight: 1.4, display: "flex", alignItems: "flex-start", gap: "6px" }}>
              <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: "2px" }} />
              <div>
                Náhled selhal. Soubor je nahraný, ale prohlížeč ho nedokáže načíst z této URL.<br />
                Nejčastější příčina: chybí nebo je špatně nastavená proměnná <code style={{ background: "#222", padding: "1px 4px", borderRadius: "2px" }}>R2_PUBLIC_BASE_URL</code> (Cloudflare R2 public dev URL nebo custom doména).
              </div>
            </div>
          )}
          <div style={{ fontSize: "11px", color: DESIGN_SYSTEM.colors.textSecondary, wordBreak: "break-all", marginBottom: "8px" }}>
            <a href={url} target="_blank" rel="noreferrer" style={{ color: "#0B99FC", textDecoration: "none" }}>{url}</a>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => setBust(Date.now())}
              style={{ background: "none", border: "1px solid #444", color: DESIGN_SYSTEM.colors.textSecondary, padding: "4px 10px", borderRadius: "3px", fontSize: "12px", cursor: "pointer" }}
            >Zkusit znovu</button>
            <button
              type="button"
              onClick={onDelete}
              style={{ background: "none", border: "1px solid #444", color: DESIGN_SYSTEM.colors.textSecondary, padding: "4px 10px", borderRadius: "3px", fontSize: "12px", cursor: "pointer" }}
              data-testid={testId}
            >Smazat obrázek</button>
          </div>
        </div>
      </div>
    </div>
  );
}

const MUSICAL_KEYS = [
  "C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B",
  "Cm", "C#m", "Dbm", "Dm", "D#m", "Ebm", "Em", "Fm", "F#m", "Gbm", "Gm", "G#m", "Abm", "Am", "A#m", "Bbm", "Bm",
];

function BeatsTab({ beats, showForm, setShowForm, editing, setEditing, onRefresh, loadData, settings, showBeatUploadModal, setShowBeatUploadModal }: any) {
  const [form, setForm] = useState({
    title: "",
    artist: "VOODOO808",
    bpm: 140,
    key: "Cm",
    price: 5000,
    priceType: "beat" as BeatPriceType,
    previewUrl: "",
    fileUrl: "",
    artworkUrl: "",
    trackoutUrl: "",
    tags: [] as string[],
    isPublished: true,
    isHighlighted: false,
  });
  const [tagInput, setTagInput] = useState("");
  const [selectedBeats, setSelectedBeats] = useState<number[]>([]);
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const [uploadedNames, setUploadedNames] = useState<Record<string, string>>({});
  const [uploadError, setUploadError] = useState<Record<string, string>>({});
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [uploadFileInfo, setUploadFileInfo] = useState<Record<string, { name: string; size: number; ext: string }>>({});
  const [hoveredBeatId, setHoveredBeatId] = useState<number | null>(null);
  const [inlineBpmKey, setInlineBpmKey] = useState<{ id: number; bpm: number; key: string } | null>(null);
  const [quickEditId, setQuickEditId] = useState<number | null>(null);
  const [quickEditTitle, setQuickEditTitle] = useState<string>("");
  const [previewBeatId, setPreviewBeatId] = useState<number | null>(null);
  const [recomputingIds, setRecomputingIds] = useState<Set<number>>(new Set());
  const [recomputeAllProgress, setRecomputeAllProgress] = useState<{ current: number; total: number } | null>(null);
  const [expandedWaveformBeat, setExpandedWaveformBeat] = useState<Beat | null>(null);
  const [ffmpegHealth, setFfmpegHealth] = useState<{ ok: boolean; version: string; source: string; durationMs: number } | null | "loading">("loading");
  const [pendingAutoCompute, setPendingAutoCompute] = useState(false);
  const autoTriggeredOnMountRef = useRef(false);
  const [formWaveformPreview, setFormWaveformPreview] = useState<number[] | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [stagedBeats, setStagedBeats] = useState<StagedBeat[]>([]);
  const [showBulkZone, setShowBulkZone] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [bulkCreating, setBulkCreating] = useState(false);
  const bulkFileInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const previewFileInputRef = useRef<HTMLInputElement>(null);
  const artworkFileInputRef = useRef<HTMLInputElement>(null);
  const [isDragPreview, setIsDragPreview] = useState(false);
  const [isDragArtwork, setIsDragArtwork] = useState(false);
  const [showGallery, setShowGallery] = useState(false);
  const [galleryImages, setGalleryImages] = useState<{filename: string; url: string; size: number}[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryUploading, setGalleryUploading] = useState(false);
  const [galleryUploadCount, setGalleryUploadCount] = useState(0);
  const [galleryDragging, setGalleryDragging] = useState(false);
  const [galleryDeduping, setGalleryDeduping] = useState(false);

  // ── Beat folder ("Složka s beatama") state ─────────────────────────────────
  const [showBeatFolder, setShowBeatFolder] = useState(false);
  const [beatFolderFiles, setBeatFolderFiles] = useState<{filename: string; url: string; size: number; modified: string}[]>([]);
  const [beatFolderLoading, setBeatFolderLoading] = useState(false);
  const [folderQueue, setFolderQueue] = useState<Array<{id:string;name:string;size:number;status:"queued"|"uploading"|"done"|"error";progress:number;error?:string}>>([]);
  const [beatFolderDragging, setBeatFolderDragging] = useState(false);
  // "fileUrl" → select main beat file  |  "previewUrl" → select preview audio
  const [beatFolderTarget, setBeatFolderTarget] = useState<"fileUrl" | "previewUrl">("fileUrl");
  const [beatFolderSearch, setBeatFolderSearch] = useState("");
  const [beatFolderSort, setBeatFolderSort] = useState<"name-asc" | "name-desc" | "size-asc" | "size-desc">("name-asc");

  // ── Auto BPM/Key detection state ────────────────────────────────────────────
  const [autoAnalyzing, setAutoAnalyzing] = useState(false);
  const [autoDetected, setAutoDetected] = useState<{ bpm: number | null; key: string | null } | null>(null);
  const [galleryEditBeatId, setGalleryEditBeatId] = useState<number | null>(null);

  const openGallery = (beatId?: number) => {
    setGalleryEditBeatId(beatId ?? null);
    setShowGallery(true);
    loadGallery();
  };

  const loadGallery = async () => {
    setGalleryLoading(true);
    try {
      const res = await fetch("/api/kit-artworks", { credentials: "include" });
      if (res.ok) setGalleryImages(await res.json());
    } catch {}
    setGalleryLoading(false);
  };

  const handleGalleryUpload = async (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;
    setGalleryUploading(true);
    setGalleryUploadCount(fileArr.length);
    setGalleryUploadDone(0);
    try {
      // Use batch endpoint for efficient multi-file upload
      const fd = new FormData();
      fileArr.forEach((f, i) => {
        fd.append("files", f);
        // Update progress every 2 files
        if ((i + 1) % 2 === 0) {
          setGalleryUploadDone(i + 1);
        }
      });
      const res = await fetch("/api/kit-artworks/upload-batch", { 
        method: "POST", 
        body: fd, 
        credentials: "include" 
      });
      if (res.ok) {
        setGalleryUploadDone(fileArr.length);
        await loadGallery();
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(`Chyba: ${errData.error || res.status}`);
      }
    } catch (e) { 
      console.error("Gallery upload error:", e);
      alert("Chyba při nahrávání: " + (e instanceof Error ? e.message : String(e))); 
    } finally {
      setGalleryUploading(false);
      setGalleryUploadCount(0);
      setGalleryUploadDone(0);
    }
  };

  const handleGalleryDelete = async (filename: string) => {
    if (!confirm(`Smazat ${filename}?`)) return;
    const res = await fetch(`/api/kit-artworks/${encodeURIComponent(filename)}`, { method: "DELETE", credentials: "include" });
    if (res.ok) setGalleryImages(prev => prev.filter(i => i.filename !== filename));
    else alert("Nepodařilo se smazat");
  };

  const handleGalleryDedupe = async () => {
    if (!confirm("Odstranit duplicitní obrázky? Zůstane pouze jedna kopie každého obrázku.")) return;
    setGalleryDeduping(true);
    try {
      const res = await fetch("/api/kit-artworks/dedupe", { method: "POST", credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        await loadGallery();
        alert(data.removedCount > 0 ? `Odstraněno ${data.removedCount} duplicitních obrázků.` : "Žádné duplicity nenalezeny.");
      } else {
        alert("Nepodařilo se odstranit duplicity");
      }
    } catch {
      alert("Nepodařilo se odstranit duplicity");
    } finally {
      setGalleryDeduping(false);
    }
  };

  const handleGallerySelect = (url: string) => {
    if (galleryEditBeatId != null) {
      const beat = beats.find((b: Beat) => b.id === galleryEditBeatId);
      if (beat) {
        saveInlineArtwork(beat, url);
      }
      setGalleryEditBeatId(null);
      setShowGallery(false);
      return;
    }
    setForm(f => ({ ...f, artworkUrl: url }));
    setShowGallery(false);
  };

  // ── Beat folder handlers ────────────────────────────────────────────────────
  const loadBeatFolder = async () => {
    setBeatFolderLoading(true);
    try {
      const res = await fetch("/api/beat-files", { credentials: "include" });
      if (res.ok) setBeatFolderFiles(await res.json());
    } catch {}
    setBeatFolderLoading(false);
  };

  const openBeatFolder = (target: "fileUrl" | "previewUrl" = "fileUrl") => {
    setBeatFolderTarget(target);
    setShowBeatFolder(true);
    loadBeatFolder();
  };

  const handleBeatFolderUpload = async (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;

    // Build per-file queue entries
    const newItems = fileArr.map((f, i) => ({
      id: `${Date.now()}-${i}`,
      name: f.name,
      size: f.size,
      status: "queued" as const,
      progress: 0,
    }));
    setFolderQueue(prev => [...prev, ...newItems]);

    const uploadOne = async (item: typeof newItems[0], file: File) => {
      setFolderQueue(prev => prev.map(q => q.id === item.id ? { ...q, status: "uploading" as const } : q));
      try {
        const url = await new Promise<string>((resolve, reject) => {
          const fd = new FormData();
          fd.append("file", file);
          const xhr = new XMLHttpRequest();
          xhr.open("POST", "/api/beat-files/upload", true);
          xhr.withCredentials = true;
          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) {
              const pct = Math.round((e.loaded / e.total) * 100);
              setFolderQueue(prev => prev.map(q => q.id === item.id ? { ...q, progress: pct } : q));
            }
          };
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              try { resolve(JSON.parse(xhr.responseText).url); }
              catch { reject(new Error("Invalid response")); }
            } else {
              let msg = `Server ${xhr.status}`;
              try { msg = JSON.parse(xhr.responseText)?.error || msg; } catch {}
              reject(new Error(msg));
            }
          };
          xhr.onerror = () => reject(new Error("Chyba sítě"));
          xhr.send(fd);
        });
        // Mark done + optimistically prepend to folder list
        setFolderQueue(prev => prev.map(q => q.id === item.id ? { ...q, status: "done" as const, progress: 100 } : q));
        setBeatFolderFiles(prev => [{
          filename: decodeURIComponent(url.split("/").pop() || item.name),
          url,
          size: file.size,
          modified: new Date().toISOString(),
        }, ...prev]);
      } catch (err) {
        setFolderQueue(prev => prev.map(q => q.id === item.id ? {
          ...q, status: "error" as const,
          error: err instanceof Error ? err.message : String(err),
        } : q));
      }
    };

    // Upload up to 3 files concurrently
    const CONCURRENCY = 3;
    for (let i = 0; i < fileArr.length; i += CONCURRENCY) {
      const chunk = fileArr.slice(i, i + CONCURRENCY);
      const chunkItems = newItems.slice(i, i + CONCURRENCY);
      await Promise.all(chunk.map((file, ci) => uploadOne(chunkItems[ci], file)));
    }

    // Auto-clear completed entries after 4 s; keep errors for the user to dismiss
    setTimeout(() => {
      setFolderQueue(prev => prev.filter(q => q.status !== "done"));
    }, 4000);
  };

  const handleBeatFolderSelect = async (url: string) => {
    if (beatFolderTarget === "previewUrl") {
      setForm(f => ({ ...f, previewUrl: url }));
      setShowBeatFolder(false);
      // Kick off waveform + BPM/key analysis in parallel
      setFormWaveformPreview(null);
      computeWaveformInBrowser(url).then(data => { if (data) setFormWaveformPreview(data); });
      analyzePreviewAudio(url);
    } else {
      setForm(f => ({ ...f, fileUrl: url, previewUrl: f.previewUrl || url }));
      setShowBeatFolder(false);
      // Auto-detect BPM + key from the beat file (same as preview audio path)
      analyzePreviewAudio(url);
    }
  };

  const handleBeatFolderDelete = async (filename: string) => {
    if (!confirm(`Smazat ${filename}?`)) return;
    const res = await fetch(`/api/beat-files/${encodeURIComponent(filename)}`, { method: "DELETE", credentials: "include" });
    if (res.ok) setBeatFolderFiles(prev => prev.filter(f => f.filename !== filename));
    else alert("Nepodařilo se smazat soubor");
  };

  /** Calls /api/beats/analyze-audio and auto-fills BPM + key if detected. */
  const analyzePreviewAudio = async (url: string) => {
    if (!url) return;
    setAutoAnalyzing(true);
    setAutoDetected(null);
    try {
      const res = await fetch("/api/beats/analyze-audio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ url }),
      });
      if (res.ok) {
        const data = await res.json() as { bpm: number | null; key: string | null };
        setAutoDetected({ bpm: data.bpm, key: data.key });
        if (data.bpm) setForm(f => ({ ...f, bpm: data.bpm! }));
        if (data.key) setForm(f => ({ ...f, key: data.key! }));
      }
    } catch {}
    setAutoAnalyzing(false);
  };

  const handleBeatReorder = async (beatIdx: number, direction: "up" | "down") => {
    const targetIdx = direction === "up" ? beatIdx - 1 : beatIdx + 1;
    if (targetIdx < 0 || targetIdx >= beats.length) return;
    const allSwaps: { id: number; orderIndex: number }[] = beats.map((b: Beat, i: number) => ({
      id: b.id,
      orderIndex: b.order_index ?? i * 10,
    }));
    const aOrder = allSwaps[beatIdx].orderIndex;
    const bOrder = allSwaps[targetIdx].orderIndex;
    allSwaps[beatIdx] = { ...allSwaps[beatIdx], orderIndex: bOrder };
    allSwaps[targetIdx] = { ...allSwaps[targetIdx], orderIndex: aOrder };
    const res = await fetch("/api/beats/reorder", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ swaps: allSwaps }),
    });
    if (res.ok) onRefresh();
  };

  const fileToTitle = (file: File) =>
    file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ").trim();

  const uploadStagedBeat = async (localId: string, file: File) => {
    setStagedBeats(prev => prev.map(b => b.localId === localId ? { ...b, status: "uploading", progress: 0 } : b));
    try {
      const formData = new FormData();
      formData.append("file", file);
      const publicUrl = await new Promise<string>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/upload?type=beat-preview", true);
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            const pct = Math.round((e.loaded / e.total) * 100);
            setStagedBeats(prev => prev.map(b => b.localId === localId ? { ...b, progress: pct } : b));
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const data = JSON.parse(xhr.responseText);
              resolve(data.url);
            } catch {
              reject(new Error("Invalid response"));
            }
          } else {
            reject(new Error(`Upload failed: ${xhr.status}`));
          }
        };
        xhr.onerror = () => reject(new Error("Network error"));
        xhr.send(formData);
      });
      setStagedBeats(prev => prev.map(b => b.localId === localId ? { ...b, status: "done", progress: 100, previewUrl: publicUrl } : b));
    } catch (err) {
      setStagedBeats(prev => prev.map(b => b.localId === localId ? { ...b, status: "error", errorMsg: String(err) } : b));
    }
  };

  const handleBulkFiles = (files: FileList | File[]) => {
    const audioFiles = Array.from(files).filter(f => f.type.startsWith("audio/") || /\.(mp3|wav|aiff|flac|ogg|m4a)$/i.test(f.name));
    if (audioFiles.length === 0) return;
    const newStaged: StagedBeat[] = audioFiles.map(file => ({
      localId: Math.random().toString(36).slice(2),
      file,
      status: "pending" as const,
      progress: 0,
      previewUrl: "",
      errorMsg: "",
      title: fileToTitle(file),
      artist: "VOODOO808",
      bpm: "140",
      key: "C",
      price: "5000",
      isPublished: true,
    }));
    setStagedBeats(prev => [...prev, ...newStaged]);
    newStaged.forEach(b => uploadStagedBeat(b.localId, b.file));
  };

  const handleBulkCreate = async () => {
    const ready = stagedBeats.filter(b => b.status === "done");
    if (ready.length === 0) return;
    setBulkCreating(true);
    try {
      const payload = ready.map(b => ({
        title: b.title || b.file.name,
        artist: b.artist,
        bpm: b.bpm ? parseInt(b.bpm) : null,
        key: b.key || null,
        price: b.price ? parseFloat(b.price) : 0,
        previewUrl: b.previewUrl,
        isPublished: b.isPublished,
        tags: [],
      }));
      const res = await fetch("/api/beats/bulk-create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Create failed");
      setStagedBeats(prev => prev.filter(b => b.status !== "done"));
      setPendingAutoCompute(true);
      onRefresh();
    } catch (err) {
      alert("Chyba při vytváření beatů: " + String(err));
    } finally {
      setBulkCreating(false);
    }
  };

  const checkFfmpegHealth = async () => {
    setFfmpegHealth("loading");
    try {
      const res = await fetch("/api/beats/ffmpeg-health", { credentials: "include" });
      const data = await res.json();
      setFfmpegHealth(data);
    } catch {
      setFfmpegHealth({ ok: false, version: "network error", source: "unknown", durationMs: 0 });
    }
  };

  useEffect(() => { checkFfmpegHealth(); }, []);

  // Filter and sort beat folder files
  const filteredBeatFolderFiles = useMemo(() => {
    return filterAndSortBeatFiles(beatFolderFiles, beatFolderSearch, beatFolderSort);
  }, [beatFolderFiles, beatFolderSearch, beatFolderSort]);

  const hasPendingWaveforms = beats.some((b: Beat) => b.preview_url && !b.waveform_data);

  useEffect(() => {
    if (!hasPendingWaveforms) return;
    const id = setInterval(() => { loadData(); }, 5000);
    return () => clearInterval(id);
  }, [hasPendingWaveforms, loadData]);

  useEffect(() => {
    if (pendingAutoCompute && hasPendingWaveforms && !recomputeAllProgress) {
      setPendingAutoCompute(false);
      handleRecomputeAll();
    }
  }, [pendingAutoCompute, hasPendingWaveforms, recomputeAllProgress]);

  // Auto-trigger waveform computation on initial load if there are beats missing waveforms
  useEffect(() => {
    if (!autoTriggeredOnMountRef.current && beats.length > 0 && hasPendingWaveforms && !recomputeAllProgress) {
      autoTriggeredOnMountRef.current = true;
      handleRecomputeAll();
    }
  }, [beats.length, hasPendingWaveforms]);

  const handleRecomputeWaveform = async (beat: Beat, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!beat.preview_url) return;
    setRecomputingIds(prev => new Set([...prev, beat.id]));
    try {
      const data = await computeWaveformInBrowser(beat.preview_url);
      if (data && data.length > 0) {
        await fetch(`/api/beats/${beat.id}/waveform`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data }),
        });
      } else {
        console.warn(`Waveform computation returned null for beat ${beat.id}`);
      }
      await loadData();
    } catch (e) {
      console.warn(`Waveform failed for beat ${beat.id}:`, e);
    } finally {
      setRecomputingIds(prev => { const next = new Set(prev); next.delete(beat.id); return next; });
    }
  };

  const handleRecomputeAll = async () => {
    const pending: Beat[] = beats.filter((b: Beat) => b.preview_url && !(b.waveform_data && Array.isArray(b.waveform_data)));
    if (pending.length === 0) return;
    setRecomputeAllProgress({ current: 0, total: pending.length });
    for (let i = 0; i < pending.length; i++) {
      const b = pending[i];
      setRecomputeAllProgress({ current: i + 1, total: pending.length });
      setRecomputingIds(prev => new Set([...prev, b.id]));
      try {
        const data = await computeWaveformInBrowser(b.preview_url!);
        if (data && data.length > 0) {
          await fetch(`/api/beats/${b.id}/waveform`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ data }),
          });
        } else {
          console.warn(`Beat ${b.id} waveform returned null`);
        }
        await loadData();
      } catch (e) {
        console.warn(`Beat ${b.id} waveform error:`, e);
      } finally {
        setRecomputingIds(prev => { const next = new Set(prev); next.delete(b.id); return next; });
      }
    }
    setRecomputeAllProgress(null);
  };

  const saveInlineBpmKey = async (beat: Beat, bpm: number, key: string) => {
    setInlineBpmKey(null);
    if (bpm === beat.bpm && key === beat.key) return;
    try {
      await fetch(`/api/beats/${beat.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          title: beat.title, artist: beat.artist, bpm, key, price: beat.price,
          previewUrl: beat.preview_url, fileUrl: beat.file_url, artworkUrl: beat.artwork_url,
          trackoutUrl: beat.trackout_url || null, tags: beat.tags || [],
          isPublished: beat.is_published, isHighlighted: beat.is_highlighted || false,
        }),
      });
      onRefresh();
    } catch {}
  };

  const saveInlineTitle = async (beat: Beat, title: string) => {
    setQuickEditId(null);
    const trimmed = title.trim();
    if (!trimmed || trimmed === beat.title) return;
    try {
      await fetch(`/api/beats/${beat.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          title: trimmed, artist: beat.artist, bpm: beat.bpm, key: beat.key, price: beat.price,
          previewUrl: beat.preview_url, fileUrl: beat.file_url, artworkUrl: beat.artwork_url,
          trackoutUrl: beat.trackout_url || null, tags: beat.tags || [],
          isPublished: beat.is_published, isHighlighted: beat.is_highlighted || false,
        }),
      });
      onRefresh();
    } catch {}
  };

  const saveInlineArtwork = async (beat: any, artworkUrl: string) => {
    try {
      await fetch(`/api/beats/${beat.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          title: beat.title, artist: beat.artist, bpm: beat.bpm, key: beat.key, price: beat.price,
          previewUrl: beat.preview_url, fileUrl: beat.file_url, artworkUrl,
          trackoutUrl: beat.trackout_url || null, tags: beat.tags || [],
          isPublished: beat.is_published, isHighlighted: beat.is_highlighted || false,
        }),
      });
      onRefresh();
    } catch {}
  };

  const toggleBeatPreview = (beat: Beat, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!beat.preview_url) return;
    if (previewBeatId === beat.id) {
      previewAudioRef.current?.pause();
      setPreviewBeatId(null);
    } else {
      if (previewAudioRef.current) { previewAudioRef.current.pause(); }
      const audio = new Audio(toAudioProxyUrl(beat.preview_url));
      audio.volume = 0.7;
      audio.play().catch(() => {});
      audio.onended = () => setPreviewBeatId(null);
      previewAudioRef.current = audio;
      setPreviewBeatId(beat.id);
    }
  };

  useEffect(() => {
    return () => { previewAudioRef.current?.pause(); };
  }, []);

  const handleSelectAll = () => {
    if (selectedBeats.length === beats.length) {
      setSelectedBeats([]);
    } else {
      setSelectedBeats(beats.map((b: Beat) => b.id));
    }
  };

  const handleSelectBeat = (id: number) => {
    setSelectedBeats(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleBulkDelete = async () => {
    if (selectedBeats.length === 0) return;
    if (!confirm(`Opravdu smazat ${selectedBeats.length} vybraných beatů?`)) return;
    
    const res = await fetch("/api/beats/bulk-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ ids: selectedBeats }),
    });
    
    if (res.ok) {
      setSelectedBeats([]);
      onRefresh();
    } else {
      alert("Chyba při mazání beatů");
    }
  };

  const handleBulkPublish = async () => {
    if (selectedBeats.length === 0) return;
    const res = await fetch("/api/beats/bulk-publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ ids: selectedBeats }),
    });
    if (res.ok) {
      setSelectedBeats([]);
      onRefresh();
    } else {
      alert("Chyba při zveřejňování beatů");
    }
  };

  const handlePublishAll = async () => {
    if (!confirm("Zveřejnit všechny skryté beaty?")) return;
    const res = await fetch("/api/beats/publish-all", {
      method: "POST",
      credentials: "include",
    });
    if (res.ok) {
      const data = await res.json();
      alert(data.message);
      onRefresh();
    } else {
      alert("Chyba při zveřejňování beatů");
    }
  };

  useEffect(() => {
    if (editing) {
      const priceType: BeatPriceType = editing.price === 0 ? "promo" : "beat";
      setForm({
        title: editing.title,
        artist: editing.artist,
        bpm: editing.bpm,
        key: editing.key || "Cm",
        price: editing.price,
        priceType,
        previewUrl: editing.preview_url || "",
        fileUrl: editing.file_url || "",
        artworkUrl: editing.artwork_url || "",
        trackoutUrl: editing.trackout_url || "",
        tags: editing.tags || [],
        isPublished: editing.is_published,
        isHighlighted: editing.is_highlighted || false,
      });
      const derivedNames: Record<string, string> = {};
      const extractFilename = (url: string) =>
        decodeURIComponent((url.split("/").pop() || "").split("?")[0]);
      if (editing.preview_url) derivedNames["beat-preview"] = extractFilename(editing.preview_url);
      if (editing.artwork_url) derivedNames["artwork"] = extractFilename(editing.artwork_url);
      if (editing.trackout_url) derivedNames["trackout"] = extractFilename(editing.trackout_url);
      setUploadedNames(derivedNames);
      setUploadProgress({});
      setUploadError({});
      setUploading({});
      setUploadFileInfo({});
      setShowForm(true);
    }
  }, [editing, setShowForm]);

  useEffect(() => {
    if (showForm && formRef.current) {
      setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  }, [showForm]);

  const resetForm = () => {
    setShowForm(false);
    setEditing(null);
    setForm({ title: "", artist: "VOODOO808", bpm: 140, key: "Cm", price: 5000, priceType: "beat", previewUrl: "", fileUrl: "", artworkUrl: "", trackoutUrl: "", tags: [], isPublished: true, isHighlighted: false });
    setUploadedNames({});
    setUploadProgress({});
    setUploadError({});
    setUploading({});
    setUploadFileInfo({});
    setTagInput("");
    setAutoDetected(null);
    setAutoAnalyzing(false);
    setFormWaveformPreview(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editing ? `/api/beats/${editing.id}` : "/api/beats";
    const method = editing ? "PUT" : "POST";
    const payload = { ...form, price: Number(form.price), bpm: Number(form.bpm) };

    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      const hadPreviewNoWaveform = !!form.previewUrl && (!editing || !editing.waveform_data);
      resetForm();
      loadData();
      if (hadPreviewNoWaveform) setPendingAutoCompute(true);
    } else {
      const errorData = await res.json().catch(() => ({}));
      alert(`Chyba: ${errorData.error || "Došlo k chybě při ukládání"}`);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Opravdu smazat?")) return;
    const res = await fetch(`/api/beats/${id}`, { method: "DELETE", credentials: "include" });
    if (!res.ok) {
      alert("Chyba při mazání beatu");
      return;
    }
    onRefresh();
  };

  const uploadFile = async (file: File, type: string) => {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    setUploading(prev => ({ ...prev, [type]: true }));
    setUploadError(prev => ({ ...prev, [type]: "" }));
    setUploadProgress(prev => ({ ...prev, [type]: 0 }));
    setUploadFileInfo(prev => ({ ...prev, [type]: { name: file.name, size: file.size, ext } }));

    // Beat/kit/trackout/artwork: always go through server (reliable, handles auth)
    // Preview audio: use direct B2 presign to bypass hosting body size limit
    const isLargeFile = file.size > 50 * 1024 * 1024;
    const useServerUpload = isLargeFile || type === "beat" || type === "beat-local" || type === "beat-preview" || type === "kit" || type === "trackout" || type === "artwork";

    try {
      if (useServerUpload) {
        const formData = new FormData();
        formData.append("file", file);

        const xhr = new XMLHttpRequest();
        xhr.open("POST", `/api/upload?type=${encodeURIComponent(type)}`, true);
        xhr.timeout = 10 * 60 * 1000;

        return new Promise((resolve, reject) => {
          xhr.upload.onprogress = (evt) => {
            if (!evt.lengthComputable) return;
            // Cap at 90% — the remaining 10% is server-side processing (R2/B2 upload)
            const pct = Math.max(0, Math.min(90, Math.round((evt.loaded / evt.total) * 90)));
            setUploadProgress(prev => ({ ...prev, [type]: pct }));
          };

          xhr.onerror = () => reject(new Error("Network error"));
          xhr.ontimeout = () => reject(new Error("Upload timeout"));
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              try {
                const data = JSON.parse(xhr.responseText);
                setUploadProgress(prev => ({ ...prev, [type]: 100 }));
                setUploadedNames(prev => ({ ...prev, [type]: file.name }));
                resolve(data.url);
              } catch (e) {
                reject(new Error("Invalid response"));
              }
            } else {
              let errMsg = `Server ${xhr.status}`;
              try { errMsg = JSON.parse(xhr.responseText)?.error || errMsg; } catch {}
              reject(new Error(errMsg));
            }
          };
          xhr.send(formData);
        });
      } else {
        const contentType = file.type || '';

        const presignRes = await fetch(
          `/api/upload/presign?type=${encodeURIComponent(type)}&ext=${encodeURIComponent(ext)}&contentType=${encodeURIComponent(contentType)}`,
          { credentials: 'include' }
        );

        if (!presignRes.ok) {
          const err = await presignRes.json().catch(() => ({}));
          throw new Error(err.error || `Presign failed (${presignRes.status})`);
        }

        const { presignedUrl, publicUrl } = await presignRes.json();

        const xhr = new XMLHttpRequest();
        xhr.open("PUT", presignedUrl, true);
        if (contentType) xhr.setRequestHeader("Content-Type", contentType);

        return new Promise((resolve, reject) => {
          xhr.upload.onprogress = (evt) => {
            if (!evt.lengthComputable) return;
            const pct = Math.max(0, Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
            setUploadProgress(prev => ({ ...prev, [type]: pct }));
          };

          xhr.onerror = () => reject(new Error("Upload failed (B2 CORS?)"));
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              setUploadProgress(prev => ({ ...prev, [type]: 100 }));
              setUploadedNames(prev => ({ ...prev, [type]: file.name }));
              resolve(publicUrl || '');
            } else {
              reject(new Error(`B2 failed ${xhr.status}`));
            }
          };
          xhr.send(file);
        });
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Upload failed';
      setUploadError(prev => ({ ...prev, [type]: errorMsg }));
      return '';
    } finally {
      setUploading(prev => ({ ...prev, [type]: false }));
    }
  };

  const inputStyle: React.CSSProperties = {
    width: "100%", padding: "9px 12px", background: DESIGN_SYSTEM.colors.tertiary, border: "1px solid #2a2a2a",
    color: DESIGN_SYSTEM.colors.textPrimary, borderRadius: "6px", fontSize: "13px", boxSizing: "border-box",
    outline: "none", transition: "border-color 0.15s",
  };
  const selectStyle: React.CSSProperties = { ...inputStyle, cursor: "pointer", appearance: "none" as any };
  const labelStyle: React.CSSProperties = { display: "block", marginBottom: "6px", fontSize: "11px", fontWeight: 600, color: DESIGN_SYSTEM.colors.textSecondary, textTransform: "uppercase", letterSpacing: "0.6px" };
  const sectionStyle: React.CSSProperties = { borderBottom: "1px solid #1e1e1e", paddingBottom: "20px", marginBottom: "20px" };
  const sectionHeadStyle: React.CSSProperties = { fontSize: "10px", fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: "1.2px", marginBottom: "14px" };

  const UploadStatus = ({ type, url }: { type: string; url: string }) => {
    if (uploading[type]) return <span style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary }}>Nahrávám…</span>;
    if (uploadError[type]) return <span style={{ fontSize: "12px", color: "#ff5252" }}>✗ {uploadError[type]}</span>;
    if (url) return <span style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.success }}>✓ {uploadedNames[type] || "Nahráno"}</span>;
    return null;
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const UploadProgressBar = ({ type }: { type: string }) => {
    const pct = uploadProgress[type] ?? 0;
    const isUploading = uploading[type];
    const fileInfo = uploadFileInfo[type];
    const isDone = !isUploading && pct >= 100;
    // Server-side processing phase: transfer complete (≥90%) but server hasn't responded yet
    const isProcessing = isUploading && pct >= 90;
    if (!isUploading && !isDone) return null;

    return (
      <div style={{ marginTop: "8px", background: DESIGN_SYSTEM.colors.tertiary, border: "1px solid #222", borderRadius: "8px", padding: "10px 12px" }}>
        {/* File info row */}
        {fileInfo && (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
            <span style={{ fontSize: "10px", fontWeight: 600, letterSpacing: "0.05em", color: "#555", background: DESIGN_SYSTEM.colors.inputs, border: "1px solid #2a2a2a", borderRadius: "4px", padding: "2px 5px", textTransform: "uppercase" }}>
              {fileInfo.ext || "?"}
            </span>
            <span style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
              {fileInfo.name}
            </span>
            <span style={{ fontSize: "11px", color: "#555", flexShrink: 0 }}>
              {formatBytes(fileInfo.size)}
            </span>
          </div>
        )}
        {/* Progress bar */}
        <div style={{ height: "4px", background: "#1b1b1b", borderRadius: "999px", overflow: "hidden" }}>
          {isProcessing ? (
            // Animated indeterminate bar during server-side processing
            <div style={{
              height: "100%", width: "40%",
              background: "linear-gradient(90deg,#0B99FC,#4cc3ff)",
              borderRadius: "999px",
              animation: "uploadSlide 1.2s ease-in-out infinite",
            }} />
          ) : (
            <div style={{
              height: "100%",
              width: `${isDone ? 100 : pct}%`,
              background: isDone ? "linear-gradient(90deg,#2e7d32,#4caf50)" : "linear-gradient(90deg,#0B99FC,#4cc3ff)",
              transition: "width 200ms ease, background 300ms ease",
              borderRadius: "999px",
            }} />
          )}
        </div>
        {/* Status row */}
        <div style={{ marginTop: "6px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: "11px", color: isDone ? DESIGN_SYSTEM.colors.success : isProcessing ? "#0B99FC" : DESIGN_SYSTEM.colors.textSecondary }}>
            {isDone ? "✓ Nahráno" : isProcessing ? "Zpracování na serveru…" : `Přenos dat… ${pct}%`}
          </span>
          {!isDone && !isProcessing && (
            <span style={{ fontSize: "11px", color: "#444" }}>{pct}%</span>
          )}
        </div>
      </div>
    );
  };

  const DropZone = ({
    type, accept, label, hint, icon, onFile,
    isDragging, setIsDragging, fileInputRef,
    uploadedUrl, uploadedName,
  }: {
    type: string; accept: string; label: string; hint: string; icon: React.ReactNode;
    onFile: (f: File) => void; isDragging: boolean; setIsDragging: (v: boolean) => void;
    fileInputRef: React.RefObject<HTMLInputElement>; uploadedUrl?: string; uploadedName?: string;
  }) => {
    const isUp = uploading[type];
    const hasError = !!uploadError[type];
    const isDone = !isUp && (uploadProgress[type] ?? 0) >= 100;
    const borderColor = isDragging ? "#0B99FC" : hasError ? "#ff5252" : isDone || uploadedUrl ? "#2e7d32" : DESIGN_SYSTEM.colors.border;
    return (
      <div>
        <div
          onClick={() => !isUp && fileInputRef.current?.click()}
          onDragOver={e => { e.preventDefault(); if (!isUp) setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={e => { e.preventDefault(); setIsDragging(false); if (!isUp && e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]); }}
          style={{
            border: `1.5px dashed ${borderColor}`, borderRadius: "8px", padding: "20px 16px",
            textAlign: "center", cursor: isUp ? "not-allowed" : "pointer",
            background: isDragging ? "rgba(11,153,252,0.05)" : isDone || uploadedUrl ? "rgba(46,125,50,0.04)" : DESIGN_SYSTEM.colors.elevated,
            transition: "all 0.15s ease", minHeight: "80px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "6px",
          }}
        >
          <span style={{ fontSize: "22px" }}>{icon}</span>
          <div style={{ fontSize: "12px", color: isUp ? "#555" : isDone || uploadedUrl ? DESIGN_SYSTEM.colors.success : DESIGN_SYSTEM.colors.textSecondary, lineHeight: 1.4 }}>
            {isUp ? "Nahrávám…" : uploadedUrl ? (uploadedName || label) : label}
          </div>
          <div style={{ fontSize: "11px", color: "#444" }}>{hint}</div>
        </div>
        <input ref={fileInputRef} type="file" accept={accept} style={{ display: "none" }} onChange={e => { if (e.target.files?.[0]) { onFile(e.target.files[0]); e.target.value = ""; } }} />
        <UploadProgressBar type={type} />
        {uploadError[type] && <div style={{ fontSize: "11px", color: "#ff5252", marginTop: "4px" }}>{uploadError[type]}</div>}
      </div>
    );
  };

  return (
    <div>
      {/* ── Toolbar ── */}
      <div style={{ display: "flex", gap: "10px", marginBottom: "24px", flexWrap: "wrap", alignItems: "center" }}>
        <button
          className="btn btn-filled"
          onClick={() => { if (showForm) { resetForm(); } else { setEditing(null); setShowForm(true); } }}
          data-testid="button-toggle-beat-form"
          style={{ display: "none", fontSize: "13px" }}
        >
          {"× Zavřít formulář"}
        </button>
        <button 
          onClick={() => {
            console.log('[BUTTON] Upload Beats clicked');
            setShowBeatUploadModal(true);
          }} 
          type="button"
          style={{
            background: "#ffffff",
            color: "#000000",
            border: "none",
            borderRadius: "9px",
            padding: "8px 16px",
            fontSize: "13px",
            fontWeight: 500,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            boxShadow: "0 1px 3px rgba(0, 0, 0, 0.2)",
            transition: "all 140ms ease",
          }}
          data-testid="button-open-beat-upload-modal"
        >
          <Upload size={14} /> Přidat beaty
        </button>
        {beats.some((b: any) => !b.is_published) && (
          <button
            onClick={handlePublishAll}
            style={{
              background: "rgba(36, 224, 83, 0.1)",
              border: "0.5px solid rgba(36, 224, 83, 0.3)",
              color: "#24e053",
              borderRadius: "9px",
              padding: "8px 16px",
              fontSize: "13px",
              fontWeight: 500,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              transition: "all 140ms ease",
            }}
          >
            <Check size={14} /> Publikovat skryté ({beats.filter((b: any) => !b.is_published).length})
          </button>
        )}
        <span style={{ marginLeft: "auto", fontSize: "12px", color: "rgba(255, 255, 255, 0.4)" }}>{beats.length} beatů celkem</span>
      </div>

      {/* ── Bulk upload zone ── */}
      {showBulkZone && (
        <div style={{ marginBottom: "24px", padding: "20px", background: DESIGN_SYSTEM.colors.elevated, border: "1px solid #1e1e1e", borderRadius: "10px" }}>
          <div style={{ fontSize: "11px", fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "14px" }}>Hromadný upload</div>
          <div
            onDragOver={e => { e.preventDefault(); setIsDragOver(true); }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={e => { e.preventDefault(); setIsDragOver(false); handleBulkFiles(e.dataTransfer.files); }}
            onClick={() => bulkFileInputRef.current?.click()}
            style={{ border: `1.5px dashed ${isDragOver ? "#0B99FC" : DESIGN_SYSTEM.colors.border}`, borderRadius: "8px", padding: "32px 24px", textAlign: "center", cursor: "pointer", background: isDragOver ? "rgba(11,153,252,0.05)" : "transparent", transition: "all 0.15s ease", marginBottom: stagedBeats.length > 0 ? "16px" : "0" }}
          >
            <Upload size={28} color="#444" style={{ marginBottom: "8px" }} />
            <div style={{ color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "13px" }}>Přetáhněte audio soubory nebo klikněte</div>
            <div style={{ color: "#444", fontSize: "11px", marginTop: "4px" }}>MP3, WAV, AIFF, FLAC — více souborů najednou</div>
            <input ref={bulkFileInputRef} type="file" multiple accept="audio/*,.mp3,.wav,.aiff,.flac,.ogg,.m4a" style={{ display: "none" }} onChange={e => { if (e.target.files) handleBulkFiles(e.target.files); e.target.value = ""; }} />
          </div>
          {stagedBeats.length > 0 && (
            <div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px", marginBottom: "12px" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid #1e1e1e", color: "#444", fontSize: "10px", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    <th style={{ padding: "8px 10px", textAlign: "left", fontWeight: 600 }}>Soubor / Název</th>
                    <th style={{ padding: "8px 10px", textAlign: "left", fontWeight: 600, width: "80px" }}>BPM</th>
                    <th style={{ padding: "8px 10px", textAlign: "left", fontWeight: 600, width: "80px" }}>Tónina</th>
                    <th style={{ padding: "8px 10px", textAlign: "left", fontWeight: 600, width: "90px" }}>Cena Kč</th>
                    <th style={{ padding: "8px 10px", textAlign: "center", fontWeight: 600, width: "70px" }}>Publik.</th>
                    <th style={{ padding: "8px 10px", width: "28px" }}></th>
                  </tr>
                </thead>
                <tbody>
                  {stagedBeats.map(b => (
                    <tr key={b.localId} style={{ borderBottom: "1px solid #111" }}>
                      <td style={{ padding: "8px 10px" }}>
                        {b.status === "uploading" || b.status === "pending" ? (
                          <div>
                            <div style={{ color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "11px", marginBottom: "4px" }}>{b.file.name}</div>
                            <div style={{ height: "3px", background: DESIGN_SYSTEM.colors.inputs, borderRadius: "2px", overflow: "hidden" }}>
                              <div style={{ height: "100%", width: `${b.progress}%`, background: "linear-gradient(90deg,#0B99FC,#4cc3ff)", transition: "width 200ms" }} />
                            </div>
                            <div style={{ fontSize: "10px", color: "#444", marginTop: "2px" }}>{b.progress}%</div>
                          </div>
                        ) : b.status === "error" ? (
                          <div>
                            <div style={{ color: "#ff5252", fontSize: "11px" }}>{b.file.name}</div>
                            <div style={{ color: "#ff5252", fontSize: "10px" }}>{b.errorMsg}</div>
                          </div>
                        ) : (
                          <input value={b.title} onChange={e => setStagedBeats(prev => prev.map(x => x.localId === b.localId ? { ...x, title: e.target.value } : x))} style={{ ...inputStyle, padding: "5px 8px", fontSize: "12px" }} placeholder="Název beatu" />
                        )}
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        <input value={b.bpm} onChange={e => setStagedBeats(prev => prev.map(x => x.localId === b.localId ? { ...x, bpm: e.target.value } : x))} style={{ ...inputStyle, padding: "5px 8px", fontSize: "12px" }} placeholder="BPM" type="number" disabled={b.status !== "done"} />
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        <select value={b.key} onChange={e => setStagedBeats(prev => prev.map(x => x.localId === b.localId ? { ...x, key: e.target.value } : x))} style={{ ...selectStyle, padding: "5px 8px", fontSize: "12px" }} disabled={b.status !== "done"}>
                          {MUSICAL_KEYS.map(k => <option key={k} value={k}>{k}</option>)}
                        </select>
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        <input value={b.price} onChange={e => setStagedBeats(prev => prev.map(x => x.localId === b.localId ? { ...x, price: e.target.value } : x))} style={{ ...inputStyle, padding: "5px 8px", fontSize: "12px" }} placeholder="Cena" type="number" disabled={b.status !== "done"} />
                      </td>
                      <td style={{ padding: "8px 10px", textAlign: "center" }}>
                        <input type="checkbox" checked={b.isPublished} onChange={e => setStagedBeats(prev => prev.map(x => x.localId === b.localId ? { ...x, isPublished: e.target.checked } : x))} disabled={b.status !== "done"} />
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        <button onClick={() => setStagedBeats(prev => prev.filter(x => x.localId !== b.localId))} style={{ background: "none", border: "none", color: "#444", cursor: "pointer", fontSize: "15px", lineHeight: 1 }} title="Odebrat">×</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <button className="btn btn-filled" onClick={handleBulkCreate} disabled={bulkCreating || stagedBeats.filter(b => b.status === "done").length === 0} style={{ opacity: bulkCreating || stagedBeats.filter(b => b.status === "done").length === 0 ? 0.45 : 1, fontSize: "13px" }}>
                  {bulkCreating ? "Vytváří se…" : `Vytvořit ${stagedBeats.filter(b => b.status === "done").length} beatů`}
                </button>
                <button className="btn btn-admin" onClick={() => setStagedBeats([])} style={{ color: "#555", borderColor: DESIGN_SYSTEM.colors.border, fontSize: "13px" }}>Vymazat vše</button>
                {stagedBeats.some(b => b.status === "uploading" || b.status === "pending") && (
                  <span style={{ color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "11px" }}>Nahrávám {stagedBeats.filter(b => b.status === "uploading" || b.status === "pending").length} souborů…</span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Beat form ── */}
      {showForm && (
        <div ref={formRef} style={{ marginBottom: "28px" }}>
          {/* Bento form header */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
            <div>
              <div style={{ fontSize: "16px", fontWeight: 600, color: DESIGN_SYSTEM.colors.textPrimary, letterSpacing: "-0.01em" }}>
                {editing ? "Upravit beat" : "Přidat nový beat"}
              </div>
              {editing && <div style={{ fontSize: "11px", color: DESIGN_SYSTEM.colors.border, marginTop: "2px" }}>ID #{editing.id} · {editing.title}</div>}
            </div>
            <button
              type="button"
              onClick={resetForm}
              style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", color: "#555", width: "32px", height: "32px", borderRadius: "8px", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", transition: "all 0.15s" }}
              onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.1)"; (e.currentTarget as HTMLButtonElement).style.color = DESIGN_SYSTEM.colors.textSecondary; }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.05)"; (e.currentTarget as HTMLButtonElement).style.color = "#555"; }}
            >
              <X size={15} />
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "10px" }}>

              {/* Bento card styles via shared object */}
              {(() => {
                const card: React.CSSProperties = { background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "18px", boxShadow: "0 4px 24px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.05)", padding: "18px 20px" };
                const lbl: React.CSSProperties = { fontSize: "10px", fontWeight: 700, color: "rgba(255,255,255,0.22)", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: "10px" };
                const inp: React.CSSProperties = { ...inputStyle, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "10px" };
                return (
                  <>
                    {/* Card: Název beatu — full width */}
                    <div style={{ ...card, gridColumn: "1 / -1" }}>
                      <div style={lbl}>Název beatu *</div>
                      <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} required style={{ ...inp, fontSize: "17px", padding: "10px 14px", fontWeight: 500, letterSpacing: "-0.01em" }} placeholder="Např. Midnight Rain" data-testid="input-beat-title" />
                    </div>

                    {/* Card: Umělec */}
                    <div style={card}>
                      <div style={lbl}>Umělec</div>
                      <input value={form.artist} onChange={e => setForm({ ...form, artist: e.target.value })} style={inp} placeholder="VOODOO808" data-testid="input-beat-artist" />
                    </div>

                    {/* Card: BPM */}
                    <div style={{ ...card, textAlign: "center" }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", marginBottom: "10px" }}>
                        <div style={{ ...lbl, marginBottom: 0, minWidth: "40px" }}>BPM</div>
                        {autoDetected?.bpm && (
                          <span style={{ fontSize: "9px", fontWeight: 700, color: DESIGN_SYSTEM.colors.success, background: "rgba(76,175,80,0.12)", border: "1px solid rgba(76,175,80,0.25)", borderRadius: "999px", padding: "2px 6px", letterSpacing: "0.05em" }}>AUTO</span>
                        )}
                      </div>
                      <input type="number" min={40} max={300} value={form.bpm} onChange={e => { setForm({ ...form, bpm: Number(e.target.value) }); setAutoDetected(a => a ? { ...a, bpm: null } : null); }} style={{ ...inp, fontSize: "22px", fontWeight: 700, fontFamily: "monospace", textAlign: "center", padding: "8px 10px" }} placeholder="140" data-testid="input-beat-bpm" />
                    </div>

                    {/* Card: Tónina */}
                    <div style={{ ...card, textAlign: "center" }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", marginBottom: "10px" }}>
                        <div style={{ ...lbl, marginBottom: 0 }}>Tónina</div>
                        {autoDetected?.key && (
                          <span style={{ fontSize: "9px", fontWeight: 700, color: DESIGN_SYSTEM.colors.success, background: "rgba(76,175,80,0.12)", border: "1px solid rgba(76,175,80,0.25)", borderRadius: "999px", padding: "2px 6px", letterSpacing: "0.05em" }}>AUTO</span>
                        )}
                      </div>
                      <select value={form.key} onChange={e => { setForm({ ...form, key: e.target.value }); setAutoDetected(a => a ? { ...a, key: null } : null); }} style={{ ...inp, fontSize: "15px", fontWeight: 500, textAlign: "center", padding: "8px 10px", cursor: "pointer" }} data-testid="select-beat-key">
                        {MUSICAL_KEYS.map(k => <option key={k} value={k}>{k}</option>)}
                      </select>
                    </div>                    {/* Card: Preview Audio — spans 2 cols */}
                    <div style={{ ...card, gridColumn: "span 2" }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" }}>
                        <div style={{ ...lbl, marginBottom: 0 }}>Preview Audio *</div>
                        <button
                          type="button"
                          className="btn btn-admin"
                          onClick={() => openBeatFolder("previewUrl")}
                          style={{ fontSize: "11px", padding: "4px 10px", whiteSpace: "nowrap" }}
                        >
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                            <Folder size={12} />
                            <span>Složka s beatama</span>
                          </span>
                        </button>
                      </div>
                      <DropZone
                        type="beat-preview"
                        accept="audio/*,.mp3,.wav,.aiff,.flac,.ogg,.m4a"
                        label="Přetáhněte audio nebo klikněte"
                        hint="MP3, WAV, AIFF, FLAC"
                        icon={<Music size={22} color="#555" />}
                        onFile={async (f) => {
                          // Compute waveform from local file immediately (no round-trip)
                          setFormWaveformPreview(null);
                          const objectUrl = URL.createObjectURL(f);
                          computeWaveformInBrowser(objectUrl).then(data => {
                            if (data) setFormWaveformPreview(data);
                            URL.revokeObjectURL(objectUrl);
                          });
                          const url = await uploadFile(f, "beat-preview");
                          if (url) {
                            setForm(ff => ({ ...ff, previewUrl: url as string }));
                            // Auto-detect BPM + key from the uploaded file
                            analyzePreviewAudio(url as string);
                          }
                        }}
                        isDragging={isDragPreview}
                        setIsDragging={setIsDragPreview}
                        fileInputRef={previewFileInputRef as any}
                        uploadedUrl={form.previewUrl}
                        uploadedName={uploadedNames["beat-preview"]}
                      />
                      {/* Analysis status */}
                      {autoAnalyzing && (
                        <div style={{ marginTop: "8px", display: "flex", alignItems: "center", gap: "6px" }}>
                          <div style={{ width: "10px", height: "10px", borderRadius: "50%", border: "2px solid #555", borderTopColor: DESIGN_SYSTEM.colors.textSecondary, animation: "spin 0.8s linear infinite", flexShrink: 0 }} />
                          <span style={{ fontSize: "11px", color: "#555" }}>Analyzuji BPM a tóninu…</span>
                        </div>
                      )}
                      {form.previewUrl && !uploading["beat-preview"] && (
                        <div style={{ marginTop: "8px" }}>
                          <AdminAudioPreview src={form.previewUrl} />
                          {formWaveformPreview && (
                            <div style={{ marginTop: "8px", padding: "10px 12px", background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "8px" }}>
                              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                                <div>
                                  <div style={{ fontSize: "10px", color: "#555", marginBottom: "4px", textTransform: "uppercase", letterSpacing: "0.08em" }}>Soubor</div>
                                  <div style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary, fontFamily: "monospace", wordBreak: "break-all" }}>{uploadedNames["beat-preview"] || "—"}</div>
                                </div>
                                <div>
                                  <div style={{ fontSize: "10px", color: "#555", marginBottom: "4px", textTransform: "uppercase", letterSpacing: "0.08em" }}>Náhled waveformu</div>
                                  <BeatWaveformSparkline data={formWaveformPreview} />
                                </div>
                              </div>
                            </div>
                          )}
                          <button type="button" onClick={() => { setForm(f => ({ ...f, previewUrl: "" })); setUploadProgress(p => ({ ...p, "beat-preview": 0 })); setUploadedNames(n => { const c = { ...n }; delete c["beat-preview"]; return c; }); setFormWaveformPreview(null); setAutoDetected(null); }} style={{ marginTop: "6px", background: "none", border: "none", color: "#555", fontSize: "11px", cursor: "pointer", padding: 0 }}>Odebrat</button>
                        </div>
                      )}
                    </div>

                    {/* Card: Artwork */}
                    <div style={card}>
                      <div style={lbl}>Artwork</div>
                      <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "6px" }}>
                        <button
                          type="button"
                          className="btn btn-admin"
                          onClick={() => openGallery()}
                          data-testid="button-open-artwork-gallery-beat"
                          style={{ whiteSpace: "nowrap" }}
                        >
                          Vybrat z galerie
                        </button>
                        {form.artworkUrl && (
                          <span style={{ fontSize: "11px", color: "#555", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
                            {form.artworkUrl.split("/").pop()}
                          </span>
                        )}
                      </div>
                      <p style={{ fontSize: "11px", color: "#444", margin: "0 0 6px" }}>
                        Obrázky se ukládají lokálně — bez Backblaze. Nejdřív nahraj obrázek do galerie, pak vyber.
                      </p>
                      {form.artworkUrl && !uploading["artwork"] && (
                        <ArtworkPreview url={form.artworkUrl} onDelete={() => { setForm(f => ({ ...f, artworkUrl: "" })); setUploadProgress(p => ({ ...p, artwork: 0 })); setUploadedNames(n => { const c = { ...n }; delete c["artwork"]; return c; }); }} testId="button-delete-artwork-beat" />
                      )}
                    </div>

                    {/* Card: Distribuce — full width */}
                    <div style={{ ...card, gridColumn: "1 / -1" }}>
                      <div style={lbl}>Distribuce</div>
                      <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                        <div>
                          <label style={labelStyle}>Soubor beatu ke stažení *</label>
                          <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "8px" }}>
                            <label style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", padding: "9px 14px", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "10px", cursor: uploading["beat-local"] ? "default" : "pointer", fontSize: "13px", color: uploading["beat-local"] ? "#555" : DESIGN_SYSTEM.colors.textSecondary, opacity: uploading["beat-local"] ? 0.6 : 1 }}>
                              <input type="file" accept="audio/*,.wav,.mp3,.flac,.aif,.aiff,.zip,.rar" disabled={uploading["beat-local"]} style={{ display: "none" }} data-testid="input-beat-local-file" onChange={async (e) => { if (e.target.files?.[0]) { const url = await uploadFile(e.target.files[0], "beat-local"); if (url) { setForm(f => ({ ...f, fileUrl: url as string, previewUrl: f.previewUrl || (url as string) })); analyzePreviewAudio(url as string); } } }} />
                              {uploading["beat-local"] ? "Nahrávám…" : "Nahrát soubor přímo"}
                            </label>
                            <button
                              type="button"
                              className="btn btn-admin"
                              onClick={openBeatFolder}
                              data-testid="button-open-beat-folder"
                              style={{ whiteSpace: "nowrap", flexShrink: 0 }}
                            >
                              <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                                <Folder size={12} />
                                <span>Složka s beatama</span>
                              </span>
                            </button>
                          </div>
                          <UploadProgressBar type="beat-local" />
                          {uploadError["beat-local"] && <div style={{ fontSize: "12px", color: "#ff5252", marginBottom: "6px" }}>Chyba: {uploadError["beat-local"]}</div>}
                          {form.fileUrl && (form.fileUrl.startsWith("/uploads/") || form.fileUrl.startsWith("http")) && !form.fileUrl.includes("drive.google.com") ? (
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "8px 10px", background: "#0d1a0d", border: "1px solid #1a3a1a", borderRadius: "8px", marginBottom: "6px" }}>
                              <Check size={12} color={DESIGN_SYSTEM.colors.success} style={{ flexShrink: 0 }} />
                              <span style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.success, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{decodeURIComponent(form.fileUrl.split("/").pop() || "")}</span>
                              <button type="button" onClick={() => setForm(f => ({ ...f, fileUrl: "" }))} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", padding: "0 2px", flexShrink: 0, display: "flex", alignItems: "center" }}><X size={13} /></button>
                            </div>
                          ) : (
                            <div>
                              <div style={{ display: "flex", alignItems: "center", gap: "6px", margin: "6px 0 4px" }}>
                                <div style={{ flex: 1, height: "1px", background: "rgba(255,255,255,0.06)" }} />
                                <span style={{ fontSize: "10px", color: DESIGN_SYSTEM.colors.border }}>nebo Google Drive</span>
                                <div style={{ flex: 1, height: "1px", background: "rgba(255,255,255,0.06)" }} />
                              </div>
                              <input type="url" placeholder="https://drive.google.com/drive/folders/…" value={form.fileUrl || ""} onChange={e => setForm({ ...form, fileUrl: e.target.value })} style={inp} data-testid="input-gdrive-url-beat" />
                              <p style={{ fontSize: "11px", color: "#444", marginTop: "5px", lineHeight: 1.5 }}>Nastav sdílení → Kdokoli s odkazem → Prohlížeč</p>
                              <GDriveLinkStatus url={form.fileUrl || ""} />
                            </div>
                          )}
                        </div>
                        <div>
                          <label style={labelStyle}>URL trackoutu <span style={{ color: DESIGN_SYSTEM.colors.border, fontWeight: 400 }}>(volitelné)</span></label>
                          <input type="url" placeholder="https://drive.google.com/drive/folders/…" value={form.trackoutUrl || ""} onChange={e => setForm({ ...form, trackoutUrl: e.target.value })} style={inp} data-testid="input-gdrive-url-trackout" />
                          <GDriveLinkStatus url={form.trackoutUrl || ""} />
                        </div>
                      </div>
                    </div>

                    {/* Card: Tagy — spans 2 cols */}
                    <div style={{ ...card, gridColumn: "span 2" }}>
                      <div style={lbl}>Tagy <span style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0, opacity: 0.6 }}>(max 3)</span></div>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <input value={tagInput} onChange={e => setTagInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (tagInput.trim() && form.tags.length < 3) { setForm({ ...form, tags: [...form.tags, tagInput.trim()] }); setTagInput(""); } } }} placeholder="Přidat tag… (Enter)" style={{ ...inp, flex: 1 }} disabled={form.tags.length >= 3} data-testid="input-beat-tag" />
                        <button type="button" onClick={() => { if (tagInput.trim() && form.tags.length < 3) { setForm({ ...form, tags: [...form.tags, tagInput.trim()] }); setTagInput(""); } }} style={{ padding: "0 16px", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.07)", color: DESIGN_SYSTEM.colors.textSecondary, borderRadius: "10px", cursor: "pointer", fontSize: "18px", flexShrink: 0 }}>+</button>
                      </div>
                      {form.tags.length > 0 && (
                        <div style={{ display: "flex", gap: "6px", marginTop: "10px", flexWrap: "wrap" }}>
                          {form.tags.map((tag, i) => (
                            <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "5px 12px", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "999px", fontSize: "12px", color: DESIGN_SYSTEM.colors.textPrimary }}>
                              {tag}
                              <button type="button" onClick={() => setForm({ ...form, tags: form.tags.filter((_, j) => j !== i) })} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", lineHeight: 1, padding: "0 0 0 2px", display: "flex", alignItems: "center" }}><X size={11} /></button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Card: Status */}
                    <div style={{ ...card, display: "flex", flexDirection: "column", gap: "10px", justifyContent: "center" }}>
                      <div style={lbl}>Status</div>
                      <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", padding: "10px 12px", background: "rgba(255,255,255,0.03)", border: `1px solid ${form.isPublished ? "rgba(76,175,80,0.25)" : "rgba(255,255,255,0.06)"}`, borderRadius: "12px", transition: "border-color 0.15s" }}>
                        <input type="checkbox" checked={form.isPublished} onChange={e => setForm({ ...form, isPublished: e.target.checked })} style={{ width: "16px", height: "16px", cursor: "pointer", accentColor: DESIGN_SYSTEM.colors.success }} data-testid="checkbox-beat-published" />
                        <span style={{ fontSize: "13px", color: form.isPublished ? DESIGN_SYSTEM.colors.success : "#555" }}>{form.isPublished ? "Publikováno" : "Skryto"}</span>
                      </label>
                      <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", padding: "10px 12px", background: "rgba(255,255,255,0.03)", border: `1px solid ${form.isHighlighted ? "rgba(249,168,37,0.25)" : "rgba(255,255,255,0.06)"}`, borderRadius: "12px", transition: "border-color 0.15s" }}>
                        <input type="checkbox" checked={form.isHighlighted} onChange={e => setForm({ ...form, isHighlighted: e.target.checked })} style={{ width: "16px", height: "16px", cursor: "pointer", accentColor: "#f9a825" }} data-testid="checkbox-beat-highlighted" />
                        <span style={{ fontSize: "13px", color: form.isHighlighted ? "#f9a825" : "#555", display: "flex", alignItems: "center", gap: "5px" }}>
                          {form.isHighlighted && <Star size={11} fill="#f9a825" color="#f9a825" />}
                          {form.isHighlighted ? "Featured" : "Normální"}
                        </span>
                      </label>
                    </div>
                  </>
                );
              })()}
            </div>

            {/* Submit row */}
            <div style={{ marginTop: "14px", paddingTop: "14px", borderTop: "1px solid rgba(255,255,255,0.06)", display: "flex", gap: "10px", alignItems: "center" }}>
              <button type="submit" className="btn btn-filled" disabled={Object.values(uploading).some(Boolean)} style={{ fontSize: "14px", padding: "10px 24px", opacity: Object.values(uploading).some(Boolean) ? 0.5 : 1 }} data-testid="button-submit-beat">
                {Object.values(uploading).some(Boolean) ? "Čekám na nahrání…" : editing ? "Uložit změny" : "Přidat beat"}
              </button>
              <button type="button" onClick={resetForm} style={{ background: "none", border: "1px solid rgba(255,255,255,0.08)", color: "#555", padding: "10px 20px", borderRadius: "8px", cursor: "pointer", fontSize: "13px" }}>Zrušit</button>
              {editing && (
                <button type="button" onClick={() => handleDelete(editing.id)} style={{ marginLeft: "auto", background: "none", border: "1px solid rgba(255,255,255,0.08)", color: "#555", padding: "10px 14px", borderRadius: "8px", cursor: "pointer", fontSize: "12px" }} data-testid={`button-delete-beat-${editing.id}`}>Smazat beat</button>
              )}
            </div>
          </form>

          {/* ── Live beat preview card ─────────────────────────────────────
               Shows exactly how this beat will look in the playlist on the
               home page (home-beat-row layout with active waveform). */}
          {(form.title || form.artworkUrl || form.previewUrl) && (
            <div style={{ marginTop: "24px", paddingTop: "20px", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
              <div style={{ fontSize: "10px", fontWeight: 700, color: "rgba(255,255,255,0.22)", textTransform: "uppercase", letterSpacing: "1.2px", marginBottom: "12px" }}>
                Náhled — jak beat vypadá na hlavní stránce
              </div>

              {/* Beat row replica */}
              <div
                style={{
                  display: "flex", alignItems: "center", padding: "10px 16px", gap: "16px",
                  background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.10)",
                  borderRadius: "4px", position: "relative", maxWidth: "900px",
                }}
              >
                {/* Heart icon (decorative) */}
                <div className="mobile-hide" style={{ display: "flex", alignItems: "center", marginRight: "-4px" }}>
                  <div style={{ width: "28px", height: "28px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={DESIGN_SYSTEM.colors.border} strokeWidth="1">
                      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                    </svg>
                  </div>
                </div>

                {/* Artwork */}
                <div style={{ flexShrink: 0 }}>
                  {form.artworkUrl ? (
                    <img src={form.artworkUrl} alt={form.title} style={{ width: 48, height: 48, borderRadius: 4, objectFit: "cover", display: "block" }} />
                  ) : (
                    <div style={{ width: 48, height: 48, borderRadius: 4, background: DESIGN_SYSTEM.colors.tertiary, border: "1px solid #1e1e1e", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Music size={18} color={DESIGN_SYSTEM.colors.border} />
                    </div>
                  )}
                </div>

                {/* Title + mobile BPM/Key */}
                <div style={{ width: "240px", marginRight: "12px", display: "flex", flexDirection: "column", gap: "4px" }}>
                  <div style={{ fontWeight: 500, fontSize: "15px", letterSpacing: "0.01em", color: form.title ? DESIGN_SYSTEM.colors.textPrimary : DESIGN_SYSTEM.colors.border }}>
                    {form.title || "Název beatu"}
                  </div>
                </div>

                {/* BPM */}
                <div style={{ width: "100px", fontWeight: 400, color: "#555", fontSize: "13px", textAlign: "left" }}>
                  {form.bpm || "—"}
                </div>

                {/* Key */}
                <div style={{ width: "100px", fontWeight: 400, color: "#555", fontSize: "13px", textAlign: "left" }}>
                  {form.key || "—"}
                </div>

                {/* Tags */}
                {form.tags.length > 0 && (
                  <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginLeft: "12px", alignItems: "center" }}>
                    {form.tags.map(tag => (
                      <span key={tag} style={{ padding: "3px 8px", background: "#111111", color: DESIGN_SYSTEM.colors.textSecondary, border: "1px solid #333", borderRadius: "20px", fontSize: "10px", whiteSpace: "nowrap" }}>
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {/* Buy button */}
                <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                  <button
                    type="button"
                    style={{ padding: "8px 16px", background: DESIGN_SYSTEM.colors.textPrimary, color: DESIGN_SYSTEM.colors.textSecondary, border: "none", borderRadius: "2px", fontSize: "12px", fontWeight: 600, cursor: "default", letterSpacing: "0.02em" }}
                  >
                    {Number(form.price) === 0 ? "Zdarma" : `${Number(form.price).toLocaleString("cs-CZ")} Kč`}
                  </button>
                </div>
              </div>

              {/* Waveform preview row */}
              {(formWaveformPreview || (editing && editing.waveform_data && Array.isArray(editing.waveform_data))) && (() => {
                const waveData = formWaveformPreview || (editing && editing.waveform_data);
                if (!waveData) return null;
                const N = waveData.length;
                const H = 44;
                const W = 900;
                const gap = 0.5;
                const barW = Math.max(0.6, (W - gap * (N - 1)) / N);
                const mid = H / 2;
                const topMax = mid - 2;
                const botMax = mid * 0.38;
                return (
                  <div style={{ marginTop: "6px", padding: "10px 16px", background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: "4px", maxWidth: "900px" }}>
                    <div style={{ fontSize: "9px", color: "#444", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: "6px" }}>Soundwave při přehrávání</div>
                    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: "block", overflow: "visible" }} preserveAspectRatio="none">
                      {Array.from({ length: N }, (_, i) => {
                        const v = waveData[i];
                        const x = i * (barW + gap);
                        const topH = Math.max(0.5, v * topMax);
                        const botH = Math.max(0.3, v * botMax);
                        return (
                          <g key={i}>
                            <rect x={x} y={mid - topH} width={barW} height={topH} fill="rgba(255,255,255,0.65)" rx={0.3} />
                            <rect x={x} y={mid} width={barW} height={botH} fill="rgba(255,255,255,0.18)" rx={0.3} />
                          </g>
                        );
                      })}
                    </svg>
                    <div style={{ display: "flex", justifyContent: "space-between", marginTop: "4px", fontSize: "9px", color: "#444" }}>
                      <span>0:00</span><span>konec</span>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {showGallery && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.88)", zIndex: DESIGN_SYSTEM.zIndex.modal, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}
          onClick={(e) => { if (e.target === e.currentTarget) { setShowGallery(false); setGalleryEditBeatId(null); } }}
        >
          <div style={{ background: DESIGN_SYSTEM.colors.tertiary, border: "0.4px solid #333", borderRadius: "8px", width: "min(860px, 96vw)", maxHeight: "88vh", display: "flex", flexDirection: "column", overflow: "hidden", zIndex: DESIGN_SYSTEM.zIndex.modalNested, position: "relative" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: "0.4px solid #2a2a2a", flexShrink: 0 }}>
              <div>
                <div style={{ color: DESIGN_SYSTEM.colors.textPrimary, fontSize: "14px", fontWeight: 500 }}>Galerie obrázků</div>
                <div style={{ color: "#555", fontSize: "11px", marginTop: "2px" }}>Obrázky jsou uloženy přímo v aplikaci — žádný Backblaze bandwidth</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flex: "1", minWidth: 0, position: "relative", zIndex: 1 }}>
                  <label style={{ background: "transparent", border: "0.4px solid #555", color: galleryUploading ? "#555" : DESIGN_SYSTEM.colors.textSecondary, borderRadius: "3px", padding: "6px 12px", cursor: galleryUploading ? "default" : "pointer", fontSize: "12px", display: "flex", alignItems: "center", gap: "6px", whiteSpace: "nowrap", position: "relative", zIndex: 2 }}>
                    {galleryUploading
                      ? `Nahrávám${galleryUploadCount > 1 ? ` ${galleryUploadCount} obrázků` : ""}…`
                      : "+ Nahrát obrázky"}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={galleryUploading}
                    style={{ display: "none" }}
                    onChange={(e) => { if (e.target.files && e.target.files.length > 0) handleGalleryUpload(e.target.files); }}
                    data-testid="input-gallery-upload-beat"
                  />
                  </label>
                  {galleryUploading && (
                    <div style={{ flex: "1", minWidth: "100px", height: "4px", background: "#1b1b1b", borderRadius: "999px", overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${Math.round(((galleryUploadDone || 0) / (galleryUploadCount || 1)) * 100)}%`, background: "linear-gradient(90deg,#0B99FC,#4cc3ff)", transition: "width 150ms ease" }} />
                    </div>
                  )}
                </div>
                <button
                  onClick={handleGalleryDedupe}
                  disabled={galleryDeduping || galleryUploading}
                  style={{ background: "transparent", border: "0.4px solid #555", color: galleryDeduping ? "#555" : DESIGN_SYSTEM.colors.textSecondary, borderRadius: "3px", padding: "6px 12px", cursor: galleryDeduping || galleryUploading ? "default" : "pointer", fontSize: "12px", whiteSpace: "nowrap" }}
                  data-testid="button-dedupe-gallery-beat"
                >
                  {galleryDeduping ? "Odstraňování…" : "Odstranit duplicity"}
                </button>
                <button
                  onClick={() => { setShowGallery(false); setGalleryEditBeatId(null); }}
                  style={{ background: "transparent", border: "none", color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "20px", cursor: "pointer", lineHeight: 1, padding: "0 4px" }}
                  data-testid="button-close-gallery-beat"
                >
                  ×
                </button>
              </div>
            </div>
            <div
              style={{ overflowY: "auto", padding: "20px", flex: 1, position: "relative", transition: "background 0.15s" }}
              onDragOver={(e) => { e.preventDefault(); setGalleryDragging(true); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setGalleryDragging(false); }}
              onDrop={(e) => {
                e.preventDefault();
                setGalleryDragging(false);
                const files = e.dataTransfer.files;
                if (files && files.length > 0) handleGalleryUpload(files);
              }}
            >
              {galleryDragging && (
                <div style={{ position: "absolute", inset: 0, background: "rgba(11,153,252,0.08)", border: "2px dashed #0B99FC", borderRadius: "6px", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 10, pointerEvents: "none" }}>
                  <span style={{ color: "#0B99FC", fontSize: "14px", fontWeight: 500 }}>Přetáhni obrázky sem</span>
                </div>
              )}
              {galleryLoading ? (
                <div style={{ textAlign: "center", color: "#444", padding: "48px 0", fontSize: "12px" }}>Načítám…</div>
              ) : galleryImages.length === 0 ? (
                <div style={{ textAlign: "center", padding: "48px 0" }}>
                  <div style={{ color: "#444", fontSize: "13px", marginBottom: "8px" }}>Galerie je prázdná</div>
                  <div style={{ color: DESIGN_SYSTEM.colors.border, fontSize: "11px" }}>Nahraj obrázky tlačítkem výše nebo je sem přetáhni</div>
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: "12px" }}>
                  {galleryImages.map(img => (
                    <div
                      key={img.filename}
                      style={{ position: "relative", border: "0.4px solid #2a2a2a", borderRadius: "5px", overflow: "hidden", cursor: "pointer", transition: "border-color 0.15s" }}
                      onMouseEnter={e => (e.currentTarget as HTMLElement).style.borderColor = DESIGN_SYSTEM.colors.textSecondary}
                      onMouseLeave={e => (e.currentTarget as HTMLElement).style.borderColor = DESIGN_SYSTEM.colors.border}
                    >
                      <img
                        src={img.url}
                        alt={img.filename}
                        onClick={() => handleGallerySelect(img.url)}
                        style={{ width: "100%", aspectRatio: "1", objectFit: "contain", background: "#080808", display: "block" }}
                        data-testid={`img-gallery-beat-${img.filename}`}
                      />
                      <div style={{ padding: "6px 8px 4px", background: "#0e0e0e" }}>
                        <div style={{ fontSize: "10px", color: "#555", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{img.filename}</div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "4px" }}>
                          <button
                            onClick={() => handleGallerySelect(img.url)}
                            style={{ background: "transparent", border: "0.4px solid #444", color: DESIGN_SYSTEM.colors.textSecondary, borderRadius: "3px", padding: "2px 8px", cursor: "pointer", fontSize: "11px" }}
                            data-testid={`button-select-gallery-beat-${img.filename}`}
                          >
                            Vybrat
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); handleGalleryDelete(img.filename); }}
                            style={{ background: "transparent", border: "none", color: "#444", cursor: "pointer", fontSize: "14px", padding: "0 2px", lineHeight: 1 }}
                            data-testid={`button-delete-gallery-beat-${img.filename}`}
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div style={{ padding: "10px 20px", borderTop: "0.4px solid #1a1a1a", flexShrink: 0, display: "flex", justifyContent: "flex-end" }}>
              <button onClick={() => { setShowGallery(false); setGalleryEditBeatId(null); }} className="btn btn-admin" data-testid="button-close-gallery-footer-beat">Zavřít</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Složka s beatama modal ── */}
      {showBeatFolder && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.88)", zIndex: DESIGN_SYSTEM.zIndex.modal, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowBeatFolder(false); }}
        >
          <div style={{ background: DESIGN_SYSTEM.colors.tertiary, border: "0.4px solid #333", borderRadius: "8px", width: "min(860px, 96vw)", maxHeight: "88vh", display: "flex", flexDirection: "column", overflow: "hidden" }}>
            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: "0.4px solid #2a2a2a", flexShrink: 0 }}>
              <div>
                <div style={{ color: DESIGN_SYSTEM.colors.textPrimary, fontSize: "14px", fontWeight: 500 }}>
                  {beatFolderTarget === "previewUrl" ? "Vybrat preview audio" : "Složka s beatama"}
                </div>
                <div style={{ color: "#555", fontSize: "11px", marginTop: "2px" }}>
                  {beatFolderTarget === "previewUrl"
                    ? "Vyberte soubor jako preview audio (MP3/WAV)"
                    : `Soubory uložené přímo na VPS — ${beatFolderFiles.length} souborů${beatFolderSearch ? ` (${filteredBeatFolderFiles.length} nalezeno)` : ''}`}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                {folderQueue.length > 0 && (() => {
                  const active = folderQueue.filter(q => q.status === "queued" || q.status === "uploading").length;
                  const done   = folderQueue.filter(q => q.status === "done").length;
                  const errors = folderQueue.filter(q => q.status === "error").length;
                  const total  = folderQueue.length;
                  if (active > 0) return (
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <div style={{ width: "80px", height: "3px", background: "#1b1b1b", borderRadius: "999px", overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${Math.round((done / total) * 100)}%`, background: "linear-gradient(90deg,#0B99FC,#4cc3ff)", transition: "width 150ms ease" }} />
                      </div>
                      <span style={{ fontSize: "11px", color: "#0B99FC" }}>{done}/{total}</span>
                    </div>
                  );
                  if (errors > 0) return <span style={{ fontSize: "11px", color: "#ff5252" }}>{errors} chyb</span>;
                  return null;
                })()}
                <label style={{ background: "transparent", border: "0.4px solid #555", color: DESIGN_SYSTEM.colors.textSecondary, borderRadius: "3px", padding: "6px 12px", cursor: "pointer", fontSize: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                  + Přidat soubory
                  <input
                    type="file"
                    accept="audio/*,.wav,.mp3,.flac,.aif,.aiff,.zip,.rar"
                    multiple
                    style={{ display: "none" }}
                    data-testid="input-beat-folder-upload"
                    onChange={(e) => { if (e.target.files && e.target.files.length > 0) { handleBeatFolderUpload(e.target.files); e.target.value = ""; } }}
                  />
                </label>
                {galleryUploading && (
                  <div style={{ flex: "1", minWidth: "100px", height: "4px", background: "#1b1b1b", borderRadius: "999px", overflow: "hidden" }}>
                    <div style={{ height: "100%", width: `${Math.round(((galleryUploadDone || 0) / (galleryUploadCount || 1)) * 100)}%`, background: "linear-gradient(90deg,#0B99FC,#4cc3ff)", transition: "width 150ms ease" }} />
                  </div>
                )}
                <button
                  onClick={() => setShowBeatFolder(false)}
                  style={{ background: "transparent", border: "none", color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "20px", cursor: "pointer", lineHeight: 1, padding: "0 4px" }}
                  data-testid="button-close-beat-folder"
                >×</button>
              </div>
            </div>

            {/* Search + Sort controls */}
            <div style={{ padding: "12px 20px", borderBottom: "0.4px solid #2a2a2a", display: "flex", alignItems: "center", gap: "10px", flexShrink: 0 }}>
              <input
                type="text"
                placeholder="Hledat soubor…"
                value={beatFolderSearch}
                onChange={(e) => setBeatFolderSearch(e.target.value)}
                style={{ flex: 1, background: "rgba(255,255,255,0.04)", border: "0.4px solid #333", borderRadius: "6px", padding: "8px 12px", fontSize: "13px", color: DESIGN_SYSTEM.colors.textPrimary, outline: "none" }}
              />
              <select
                value={beatFolderSort}
                onChange={(e) => setBeatFolderSort(e.target.value as any)}
                style={{ background: "rgba(255,255,255,0.04)", border: "0.4px solid #333", borderRadius: "6px", padding: "8px 12px", fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary, outline: "none", cursor: "pointer" }}
              >
                <option value="name-asc">Název A–Z</option>
                <option value="name-desc">Název Z–A</option>
                <option value="size-asc">Velikost up</option>
                <option value="size-desc">Velikost down</option>
              </select>
            </div>

            {/* Drop zone + file list */}
            <div
              style={{ overflowY: "auto", padding: "20px", flex: 1, position: "relative", transition: "background 0.15s" }}
              onDragOver={(e) => { e.preventDefault(); setBeatFolderDragging(true); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setBeatFolderDragging(false); }}
              onDrop={(e) => { e.preventDefault(); setBeatFolderDragging(false); if (e.dataTransfer.files.length > 0) handleBeatFolderUpload(e.dataTransfer.files); }}
            >
              {beatFolderDragging && (
                <div style={{ position: "absolute", inset: 0, background: "rgba(11,153,252,0.08)", border: "2px dashed #0B99FC", borderRadius: "6px", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 10, pointerEvents: "none" }}>
                  <span style={{ color: "#0B99FC", fontSize: "14px", fontWeight: 500 }}>Přetáhni soubory sem</span>
                </div>
              )}

              {/* Per-file upload queue */}
              {folderQueue.length > 0 && (
                <div style={{ marginBottom: "12px", display: "flex", flexDirection: "column", gap: "3px" }}>
                  {folderQueue.map(item => (
                    <div key={item.id} style={{
                      display: "flex", alignItems: "center", gap: "10px", padding: "7px 10px",
                      background: item.status === "error" ? "rgba(255,82,82,0.06)" : item.status === "done" ? "rgba(76,175,80,0.06)" : "rgba(11,153,252,0.05)",
                      border: `1px solid ${item.status === "error" ? "rgba(255,82,82,0.2)" : item.status === "done" ? "rgba(76,175,80,0.2)" : "rgba(11,153,252,0.15)"}`,
                      borderRadius: "6px",
                    }}>
                      {item.status === "done"      ? <span style={{ fontSize: "11px", color: DESIGN_SYSTEM.colors.success, flexShrink: 0 }}>✓</span>
                       : item.status === "error"   ? <span style={{ fontSize: "11px", color: "#ff5252", flexShrink: 0 }}>✕</span>
                       : item.status === "uploading" ? <div style={{ width: "10px", height: "10px", borderRadius: "50%", border: "2px solid #1b4a6b", borderTopColor: "#0B99FC", animation: "spin 0.8s linear infinite", flexShrink: 0 }} />
                       : <div style={{ width: "10px", height: "10px", borderRadius: "50%", background: DESIGN_SYSTEM.colors.border, flexShrink: 0 }} />}
                      <span style={{ fontSize: "12px", color: item.status === "error" ? "#ff5252" : item.status === "done" ? DESIGN_SYSTEM.colors.success : DESIGN_SYSTEM.colors.textSecondary, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {item.name}
                      </span>
                      {item.status === "uploading" && (
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                          <div style={{ width: "60px", height: "2px", background: "#1b1b1b", borderRadius: "999px", overflow: "hidden" }}>
                            <div style={{ height: "100%", width: `${item.progress}%`, background: "#0B99FC", transition: "width 100ms" }} />
                          </div>
                          <span style={{ fontSize: "10px", color: "#555", minWidth: "28px" }}>{item.progress}%</span>
                        </div>
                      )}
                      {item.status === "queued"   && <span style={{ fontSize: "10px", color: DESIGN_SYSTEM.colors.border, flexShrink: 0 }}>čeká</span>}
                      {item.status === "error"    && <span style={{ fontSize: "10px", color: "#ff5252", flexShrink: 0, maxWidth: "120px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.error}</span>}
                      {item.status === "error"    && <button onClick={() => setFolderQueue(prev => prev.filter(q => q.id !== item.id))} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: "14px", padding: "0 2px", lineHeight: 1, flexShrink: 0 }}>×</button>}
                    </div>
                  ))}
                </div>
              )}

              {beatFolderLoading ? (
                <div style={{ textAlign: "center", color: "#444", padding: "48px 0", fontSize: "12px" }}>Načítám…</div>
              ) : filteredBeatFolderFiles.length === 0 ? (
                <div style={{ textAlign: "center", padding: "48px 0" }}>
                  <div style={{ display: "flex", justifyContent: "center", marginBottom: "12px" }}>
                    <Folder size={32} color="#555" />
                  </div>
                  <div style={{ color: "#444", fontSize: "13px", marginBottom: "6px" }}>Složka je prázdná</div>
                  <div style={{ color: DESIGN_SYSTEM.colors.border, fontSize: "11px" }}>Nahraj beaty tlačítkem výše nebo je sem přetáhni</div>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                  {filteredBeatFolderFiles.map(f => {
                    const ext = f.filename.split(".").pop()?.toUpperCase() || "?";
                    const sizeMB = (f.size / (1024 * 1024)).toFixed(1);
                    const isSelected = beatFolderTarget === "previewUrl"
                      ? form.previewUrl === f.url
                      : form.fileUrl === f.url;
                    return (
                      <div
                        key={f.filename}
                        style={{ display: "flex", alignItems: "center", gap: "12px", padding: "10px 12px", background: isSelected ? "rgba(11,153,252,0.08)" : "rgba(255,255,255,0.02)", border: `1px solid ${isSelected ? "rgba(11,153,252,0.3)" : DESIGN_SYSTEM.colors.inputs}`, borderRadius: "8px", transition: "border-color 0.15s, background 0.15s" }}
                        onMouseEnter={e => { if (!isSelected) (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.04)"; }}
                        onMouseLeave={e => { if (!isSelected) (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.02)"; }}
                      >
                        <span style={{ fontSize: "10px", fontWeight: 700, letterSpacing: "0.05em", color: "#555", background: DESIGN_SYSTEM.colors.inputs, border: "1px solid #2a2a2a", borderRadius: "4px", padding: "2px 6px", textTransform: "uppercase", flexShrink: 0 }}>{ext}</span>
                        <span style={{ fontSize: "13px", color: isSelected ? "#0B99FC" : DESIGN_SYSTEM.colors.textPrimary, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{decodeURIComponent(f.filename)}</span>
                        <span style={{ fontSize: "11px", color: "#444", flexShrink: 0 }}>{sizeMB} MB</span>
                        <button
                          onClick={() => handleBeatFolderSelect(f.url)}
                          style={{ background: isSelected ? "rgba(11,153,252,0.15)" : "transparent", border: `0.4px solid ${isSelected ? "#0B99FC" : "#444"}`, color: isSelected ? "#0B99FC" : DESIGN_SYSTEM.colors.textSecondary, borderRadius: "4px", padding: "4px 12px", cursor: "pointer", fontSize: "12px", flexShrink: 0, fontWeight: isSelected ? 600 : 400 }}
                          data-testid={`button-select-beat-file-${f.filename}`}
                        >
                          {isSelected ? "✓ Vybráno" : "Vybrat"}
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleBeatFolderDelete(f.filename); }}
                          style={{ background: "transparent", border: "none", color: DESIGN_SYSTEM.colors.border, cursor: "pointer", fontSize: "16px", padding: "0 2px", lineHeight: 1, flexShrink: 0 }}
                          data-testid={`button-delete-beat-file-${f.filename}`}
                        >×</button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div style={{ padding: "10px 20px", borderTop: "0.4px solid #1a1a1a", flexShrink: 0, display: "flex", justifyContent: "flex-end" }}>
              <button onClick={() => setShowBeatFolder(false)} className="btn btn-admin" data-testid="button-close-beat-folder-footer">Zavřít</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Selection bar ── */}
      {selectedBeats.length > 0 && (
        <div style={{ marginBottom: "16px", padding: "10px 14px", background: "#0d1a0d", border: "1px solid #1a3d1a", borderRadius: "8px", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <span data-testid="text-selected-count" style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.success, fontWeight: 600 }}>{selectedBeats.length} vybráno</span>
          <button className="btn btn-admin" onClick={handleBulkPublish} style={{ color: DESIGN_SYSTEM.colors.success, borderColor: DESIGN_SYSTEM.colors.success, fontSize: "12px" }} data-testid="button-bulk-publish-beats">Zveřejnit</button>
          <button className="btn btn-admin" onClick={handleBulkDelete} style={{ color: "#ff5252", borderColor: "#ff5252", fontSize: "12px" }} data-testid="button-bulk-delete-beats">Smazat</button>
          <button className="btn btn-admin" onClick={() => setSelectedBeats([])} style={{ fontSize: "12px" }} data-testid="button-clear-selection">Zrušit výběr</button>
        </div>
      )}

      {/* ── Status bars ── */}

      {beats.length > 0 && (() => {
        const withWave = beats.filter((b: Beat) => b.waveform_data && Array.isArray(b.waveform_data)).length;
        const withPreview = beats.filter((b: Beat) => b.preview_url).length;
        const allReady = withWave >= withPreview && withPreview > 0;
        return (
          <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "6px 12px", marginBottom: "14px", background: allReady ? "rgba(255,255,255,0.01)" : "rgba(255,200,50,0.03)", border: `1px solid ${allReady ? DESIGN_SYSTEM.colors.inputs : "#2a2000"}`, borderRadius: "6px" }}>
            <div style={{ display: "flex", gap: "3px", flexShrink: 0 }}>
              {beats.filter((b: Beat) => b.preview_url).map((b: Beat) => (
                <div key={b.id} title={b.title} style={{ width: "6px", height: "6px", borderRadius: "50%", background: (b.waveform_data && Array.isArray(b.waveform_data)) ? DESIGN_SYSTEM.colors.success : DESIGN_SYSTEM.colors.border }} />
              ))}
            </div>
            <span style={{ fontSize: "11px", color: allReady ? "#444" : "#8a6e1a", flex: 1 }}>
              Waveformy: {withWave}/{withPreview} {allReady ? "vše připraveno" : "— výpočet probíhá…"}
            </span>
            {hasPendingWaveforms && (
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                {recomputeAllProgress && <span style={{ fontSize: "10px", color: "#8a6e1a" }}>{recomputeAllProgress.current}/{recomputeAllProgress.total}</span>}
                <button data-testid="button-recompute-all-waveforms" onClick={handleRecomputeAll} disabled={!!recomputeAllProgress} style={{ background: "none", border: "1px solid #2a2000", color: recomputeAllProgress ? "#444" : "#8a6e1a", fontSize: "10px", padding: "2px 8px", borderRadius: "4px", cursor: recomputeAllProgress ? "not-allowed" : "pointer", opacity: recomputeAllProgress ? 0.5 : 1 }}>
                  {recomputeAllProgress ? `${recomputeAllProgress.current}/${recomputeAllProgress.total}` : "Přepočítat vše"}
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* ── Beat list ── */}
      {(() => {
        const defaultArtworkUrl = (() => { try { return JSON.parse(settings?.artwork_config || '{}')?.defaultArtworkUrl || ''; } catch { return ''; } })();
        return beats.length === 0 ? (
          <div style={{ padding: "48px 24px", textAlign: "center", border: "1px dashed #1e1e1e", borderRadius: "10px" }}>
            <Music size={32} color={DESIGN_SYSTEM.colors.border} style={{ marginBottom: "12px" }} />
            <div style={{ color: "#444", fontSize: "14px" }}>Žádné beaty. Přidejte první beat.</div>
          </div>
        ) : (
          <div style={{
            border: "1px solid rgba(255, 255, 255, 0.06)",
            borderRadius: "14px",
            overflow: "hidden",
            background: "rgba(255, 255, 255, 0.015)",
            boxShadow: "0 4px 20px rgba(0, 0, 0, 0.2)",
          }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: "rgba(255, 255, 255, 0.025)", borderBottom: "1px solid rgba(255, 255, 255, 0.06)" }}>
                  <th style={{ padding: "12px 14px", width: "36px" }}>
                    <input type="checkbox" checked={beats.length > 0 && selectedBeats.length === beats.length} onChange={handleSelectAll} data-testid="checkbox-select-all-beats" style={{ cursor: "pointer", accentColor: "#ffffff" }} />
                  </th>
                  <th style={{ padding: "12px 8px", width: "52px" }}></th>
                  <th style={{ textAlign: "left", padding: "12px 8px", fontSize: "11px", fontWeight: 500, color: "rgba(255, 255, 255, 0.4)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Název</th>
                  <th style={{ textAlign: "center", padding: "12px 8px", fontSize: "11px", fontWeight: 500, color: "rgba(255, 255, 255, 0.4)", textTransform: "uppercase", letterSpacing: "0.06em", width: "68px" }}>BPM</th>
                  <th style={{ textAlign: "center", padding: "12px 8px", fontSize: "11px", fontWeight: 500, color: "rgba(255, 255, 255, 0.4)", textTransform: "uppercase", letterSpacing: "0.06em", width: "68px" }}>Tónina</th>
                  <th style={{ textAlign: "left", padding: "12px 8px", fontSize: "11px", fontWeight: 500, color: "rgba(255, 255, 255, 0.4)", textTransform: "uppercase", letterSpacing: "0.06em", width: "80px" }}>Cena</th>
                  <th style={{ textAlign: "left", padding: "12px 8px", fontSize: "11px", fontWeight: 500, color: "rgba(255, 255, 255, 0.4)", textTransform: "uppercase", letterSpacing: "0.06em", width: "110px" }}>Status</th>
                  <th style={{ textAlign: "left", padding: "12px 8px", fontSize: "11px", fontWeight: 500, color: "rgba(255, 255, 255, 0.4)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Waveform</th>
                  <th style={{ textAlign: "right", padding: "12px 14px", width: "148px" }}></th>
                </tr>
              </thead>
              <tbody>
                {beats.map((beat: Beat, beatIdx: number) => {
                  const isQuickEdit = quickEditId === beat.id;
                  const artworkSrc = beat.artwork_url || defaultArtworkUrl;
                  return (
                    <tr
                      key={beat.id}
                      style={{ borderBottom: "1px solid #111", background: isQuickEdit ? "#0b0b10" : hoveredBeatId === beat.id ? DESIGN_SYSTEM.colors.tertiary : "transparent", cursor: isQuickEdit ? "default" : "pointer", transition: "background 120ms" }}
                      onMouseEnter={() => setHoveredBeatId(beat.id)}
                      onMouseLeave={() => setHoveredBeatId(null)}
                      onClick={() => { if (!isQuickEdit) { setQuickEditId(beat.id); setQuickEditTitle(beat.title); setInlineBpmKey({ id: beat.id, bpm: beat.bpm, key: beat.key || "Cm" }); } }}
                      data-testid={`row-beat-${beat.id}`}
                    >
                      <td style={{ padding: "10px 14px" }} onClick={e => e.stopPropagation()}>
                        <input type="checkbox" checked={selectedBeats.includes(beat.id)} onChange={() => handleSelectBeat(beat.id)} data-testid={`checkbox-beat-${beat.id}`} style={{ cursor: "pointer", accentColor: DESIGN_SYSTEM.colors.success }} />
                      </td>
                      <td style={{ padding: "8px" }} onClick={e => { e.stopPropagation(); toggleBeatPreview(beat, e); }}>
                        <div style={{ position: "relative", width: "44px", height: "44px", cursor: beat.preview_url ? "pointer" : "default", flexShrink: 0, borderRadius: "6px", overflow: "hidden" }}>
                          {artworkSrc ? (
                            <img src={artworkSrc} alt={beat.title} style={{ width: "44px", height: "44px", objectFit: "cover", display: "block", transition: "opacity 0.15s", opacity: previewBeatId === beat.id ? 0.4 : 1 }} onError={e => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                          ) : (
                            <div style={{ width: "44px", height: "44px", background: "#161616", display: "flex", alignItems: "center", justifyContent: "center" }}>
                              <Music size={16} color={DESIGN_SYSTEM.colors.border} />
                            </div>
                          )}
                          {beat.preview_url && (
                            <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: previewBeatId === beat.id ? "rgba(0,0,0,0.5)" : hoveredBeatId === beat.id ? "rgba(0,0,0,0.25)" : "transparent", transition: "background 0.15s" }}>
                              {previewBeatId === beat.id ? (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill={DESIGN_SYSTEM.colors.textPrimary}><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
                              ) : hoveredBeatId === beat.id ? (
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="rgba(255,255,255,0.9)"><path d="M5 3l14 9-14 9V3z"/></svg>
                              ) : null}
                            </div>
                          )}
                          {hoveredBeatId === beat.id && (
                            <button
                              onClick={e => { e.stopPropagation(); openGallery(beat.id); }}
                              title="Změnit artwork"
                              data-testid={`button-edit-artwork-${beat.id}`}
                              style={{ position: "absolute", bottom: "-2px", right: "-2px", width: "18px", height: "18px", borderRadius: "50%", background: "rgba(255,255,255,0.92)", border: "1px solid rgba(0,0,0,0.4)", color: "#000", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", boxShadow: "0 1px 4px rgba(0,0,0,0.5)", transition: "transform 0.12s" }}
                              onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.transform = "scale(1.1)"; }}
                              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.transform = "scale(1)"; }}
                            >
                              <Plus size={11} />
                            </button>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: "10px 8px" }} onClick={e => { if (isQuickEdit) e.stopPropagation(); }}>
                        {isQuickEdit ? (
                          <input
                            value={quickEditTitle}
                            onChange={e => setQuickEditTitle(e.target.value)}
                            onKeyDown={e => { if (e.key === "Enter") { saveInlineTitle(beat, quickEditTitle); if (inlineBpmKey) saveInlineBpmKey(beat, inlineBpmKey.bpm, inlineBpmKey.key); } if (e.key === "Escape") { setQuickEditId(null); setInlineBpmKey(null); } }}
                            autoFocus
                            style={{ width: "100%", padding: "5px 8px", background: DESIGN_SYSTEM.colors.tertiary, border: "1px solid rgba(255,255,255,0.15)", borderRadius: "6px", color: "#e0e0e0", fontSize: "13px", fontWeight: 500, outline: "none", boxSizing: "border-box" }}
                            data-testid={`input-beat-title-inline-${beat.id}`}
                          />
                        ) : (
                          <div>
                            <div style={{ fontSize: "13px", fontWeight: 500, color: "#e0e0e0", marginBottom: "3px" }}>{beat.title}</div>
                            <div style={{ fontSize: "11px", color: "#444" }}>{beat.artist}</div>
                            {beat.tags && beat.tags.length > 0 && (
                              <div style={{ display: "flex", gap: "4px", marginTop: "5px", flexWrap: "wrap" }}>
                                {beat.tags.map((t: string, i: number) => (
                                  <span key={i} style={{ display: "inline-flex", alignItems: "center", fontSize: "10px", fontWeight: 500, color: DESIGN_SYSTEM.colors.textSecondary, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "999px", padding: "2px 8px", letterSpacing: "0.2px" }}>{t}</span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: "6px 8px", textAlign: "center" }} onClick={e => e.stopPropagation()}>
                        {isQuickEdit ? (
                          <input
                            type="number"
                            min={40} max={300}
                            value={inlineBpmKey?.bpm ?? beat.bpm}
                            onChange={e => setInlineBpmKey(v => v ? { ...v, bpm: Number(e.target.value) } : { id: beat.id, bpm: Number(e.target.value), key: beat.key || "Cm" })}
                            style={{ width: "56px", padding: "4px 5px", background: DESIGN_SYSTEM.colors.tertiary, border: "1px solid rgba(255,255,255,0.15)", borderRadius: "4px", color: DESIGN_SYSTEM.colors.textPrimary, fontSize: "12px", fontFamily: "monospace", outline: "none", textAlign: "center" }}
                          />
                        ) : (
                          <div style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textPrimary, fontFamily: "monospace" }}>{beat.bpm}</div>
                        )}
                      </td>
                      <td style={{ padding: "6px 8px", textAlign: "center" }} onClick={e => e.stopPropagation()}>
                        {isQuickEdit ? (
                          <select
                            value={inlineBpmKey?.key ?? beat.key ?? "Cm"}
                            onChange={e => setInlineBpmKey(v => v ? { ...v, key: e.target.value } : { id: beat.id, bpm: beat.bpm, key: e.target.value })}
                            style={{ width: "62px", padding: "4px 3px", background: DESIGN_SYSTEM.colors.tertiary, border: "1px solid rgba(255,255,255,0.15)", borderRadius: "4px", color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "11px", outline: "none" }}
                          >
                            {MUSICAL_KEYS.map(k => <option key={k} value={k}>{k}</option>)}
                          </select>
                        ) : (
                          <div style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textPrimary, fontFamily: "monospace" }}>{beat.key || "—"}</div>
                        )}
                      </td>
                      <td style={{ padding: "10px 8px" }}>
                        <div style={{ fontSize: "12px", color: beat.price === 0 ? "#555" : DESIGN_SYSTEM.colors.textPrimary, fontFamily: "monospace" }}>{beat.price === 0 ? "Free" : `${beat.price.toLocaleString("cs-CZ")} Kč`}</div>
                      </td>
                      <td style={{ padding: "10px 8px" }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10px", fontWeight: 600, padding: "2px 8px", borderRadius: "999px", background: beat.is_published ? "rgba(76,175,80,0.12)" : "rgba(255,255,255,0.04)", color: beat.is_published ? DESIGN_SYSTEM.colors.success : "#444", border: `1px solid ${beat.is_published ? "rgba(76,175,80,0.25)" : DESIGN_SYSTEM.colors.inputs}`, width: "fit-content" }}>
                            <span style={{ width: "5px", height: "5px", borderRadius: "50%", background: beat.is_published ? DESIGN_SYSTEM.colors.success : DESIGN_SYSTEM.colors.border, flexShrink: 0 }} />
                            {beat.is_published ? "Publik." : "Skryto"}
                          </span>
                          {beat.is_highlighted && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10px", fontWeight: 600, padding: "2px 8px", borderRadius: "999px", background: "rgba(249,168,37,0.1)", color: "#f9a825", border: "1px solid rgba(249,168,37,0.2)", width: "fit-content" }}>
                              <Star size={9} fill="#f9a825" color="#f9a825" />
                              Featured
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: "10px 8px" }} onClick={e => e.stopPropagation()}>
                        {!beat.preview_url ? (
                          <span style={{ fontSize: "11px", color: DESIGN_SYSTEM.colors.border }}>—</span>
                        ) : (beat.waveform_data && Array.isArray(beat.waveform_data)) ? (() => {
                          const quality = getBeatWaveformQuality(beat.waveform_data);
                          const isHov = hoveredBeatId === beat.id;
                          return (
                            <div data-testid={`waveform-status-${beat.id}`} style={{ display: "inline-flex", flexDirection: "column", gap: "3px", cursor: "pointer" }} title={`${beat.waveform_data.length} bodů`} onClick={e => { e.stopPropagation(); setExpandedWaveformBeat(beat); }}>
                              <BeatWaveformSparkline data={beat.waveform_data} hovered={isHov} />
                              <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                                <div style={{ width: "4px", height: "4px", borderRadius: "50%", background: quality.color, flexShrink: 0 }} />
                                <span style={{ fontSize: "9px", color: isHov ? quality.color : DESIGN_SYSTEM.colors.border, fontFamily: "monospace", letterSpacing: "0.3px", transition: "color 120ms" }}>{quality.label}</span>
                              </div>
                            </div>
                          );
                        })() : recomputingIds.has(beat.id) ? (
                          <span style={{ fontSize: "11px", color: "#555" }}>Počítám…</span>
                        ) : (
                          <button data-testid={`button-recompute-waveform-${beat.id}`} onClick={e => handleRecomputeWaveform(beat, e)} style={{ background: "none", border: "1px solid #2a2000", color: "#8a6e1a", fontSize: "10px", padding: "3px 8px", borderRadius: "4px", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                            <Clock size={9} />
                            Výpočet
                          </button>
                        )}
                      </td>
                      <td style={{ padding: "10px 14px", textAlign: "right" }} onClick={e => e.stopPropagation()}>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                          {isQuickEdit ? (
                            <button
                              onClick={() => { saveInlineTitle(beat, quickEditTitle); if (inlineBpmKey && inlineBpmKey.id === beat.id) { saveInlineBpmKey(beat, inlineBpmKey.bpm, inlineBpmKey.key); } else { setInlineBpmKey(null); } }}
                              title="Uložit"
                              data-testid={`button-save-quick-edit-${beat.id}`}
                              style={{ background: "rgba(36,224,83,0.14)", border: "1px solid rgba(36,224,83,0.4)", color: "#24e053", width: "28px", height: "28px", borderRadius: "6px", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
                            >
                              <Check size={13} />
                            </button>
                          ) : (
                            <>
                              <div style={{ display: "inline-flex", border: "1px solid #1e1e1e", borderRadius: "6px", overflow: "hidden" }}>
                                <button onClick={() => handleBeatReorder(beatIdx, "up")} disabled={beatIdx === 0} data-testid={`button-beat-up-${beat.id}`} title="Nahoru" style={{ background: "transparent", border: "none", color: beatIdx === 0 ? "#222" : "#444", cursor: beatIdx === 0 ? "default" : "pointer", padding: "5px 7px", lineHeight: 1, transition: "color 0.12s", display: "flex", alignItems: "center" }} onMouseEnter={e => { if (beatIdx > 0) (e.currentTarget as HTMLButtonElement).style.color = DESIGN_SYSTEM.colors.textSecondary; }} onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.color = beatIdx === 0 ? "#222" : "#444"; }}>
                                  <ChevronUp size={12} />
                                </button>
                                <button onClick={() => handleBeatReorder(beatIdx, "down")} disabled={beatIdx === beats.length - 1} data-testid={`button-beat-down-${beat.id}`} title="Dolů" style={{ background: "transparent", border: "none", borderLeft: "1px solid #1e1e1e", color: beatIdx === beats.length - 1 ? "#222" : "#444", cursor: beatIdx === beats.length - 1 ? "default" : "pointer", padding: "5px 7px", lineHeight: 1, transition: "color 0.12s", display: "flex", alignItems: "center" }} onMouseEnter={e => { if (beatIdx < beats.length - 1) (e.currentTarget as HTMLButtonElement).style.color = DESIGN_SYSTEM.colors.textSecondary; }} onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.color = beatIdx === beats.length - 1 ? "#222" : "#444"; }}>
                                  <ChevronDown size={12} />
                                </button>
                              </div>
                              <button
                                onClick={e => { e.stopPropagation(); setQuickEditId(beat.id); setQuickEditTitle(beat.title); setInlineBpmKey({ id: beat.id, bpm: beat.bpm, key: beat.key || "Cm" }); }}
                                title="Rychlá úprava"
                                data-testid={`button-quick-edit-${beat.id}`}
                                style={{ background: "transparent", border: "1px solid #1e1e1e", color: "#444", width: "28px", height: "28px", borderRadius: "6px", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", transition: "all 0.12s" }}
                                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.color = DESIGN_SYSTEM.colors.textSecondary; (e.currentTarget as HTMLButtonElement).style.borderColor = DESIGN_SYSTEM.colors.border; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.color = "#444"; (e.currentTarget as HTMLButtonElement).style.borderColor = DESIGN_SYSTEM.colors.inputs; }}
                              >
                                <Pencil size={11} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })()}

      <BeatUploadModal 
        isOpen={showBeatUploadModal} 
        onClose={() => setShowBeatUploadModal(false)} 
        onUploadComplete={() => loadData()}
      />

      {expandedWaveformBeat && (
        <WaveformModal beat={expandedWaveformBeat} onClose={() => setExpandedWaveformBeat(null)} />
      )}
    </div>
  );
}

const PRICE_TYPES_KIT = [
  { id: "kit", label: "Kit", sublabel: "899 Kč", price: 899, isFree: false },
  { id: "promo", label: "Promo", sublabel: "Zdarma", price: 0, isFree: true },
] as const;

type KitPriceType = typeof PRICE_TYPES_KIT[number]["id"];

function KitsTab({ kits, showForm, setShowForm, editing, setEditing, onRefresh }: any) {
  const [form, setForm] = useState({
    title: "",
    description: "",
    type: "drum_kit",
    price: 899,
    priceType: "kit" as KitPriceType,
    isFree: false,
    numberOfSounds: 0,
    tags: [] as string[],
    previewUrl: "",
    previewUrls: [] as string[],
    previewLabels: [] as string[],
    fileUrl: "",
    artworkUrl: "",
    extraArtworkUrls: [] as string[],
    legalInfo: "",
    authorInfo: "",
    isPublished: true,
  });
  const [tagInput, setTagInput] = useState("");
  const [selectedKits, setSelectedKits] = useState<number[]>([]);
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [uploadError, setUploadError] = useState<Record<string, string>>({});
  const [hoveredKitId, setHoveredKitId] = useState<number | null>(null);
  const [recomputingKitIds, setRecomputingKitIds] = useState<Set<number>>(new Set());
  const formRef = useRef<HTMLDivElement>(null);
  const [showGallery, setShowGallery] = useState(false);
  const [galleryImages, setGalleryImages] = useState<{filename: string; url: string; size: number}[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryUploading, setGalleryUploading] = useState(false);
  const [galleryUploadCount, setGalleryUploadCount] = useState(0);
  const [galleryUploadDone, setGalleryUploadDone] = useState(0);
  const [galleryDragging, setGalleryDragging] = useState(false);
  const [galleryTarget, setGalleryTarget] = useState<"main" | number>("main");
  const [galleryDeduping, setGalleryDeduping] = useState(false);

  const openGallery = (target: "main" | number) => {
    setGalleryTarget(target);
    setShowGallery(true);
    loadGallery();
  };

  const loadGallery = async () => {
    setGalleryLoading(true);
    try {
      const res = await fetch("/api/kit-artworks", { credentials: "include" });
      if (res.ok) setGalleryImages(await res.json());
    } catch {}
    setGalleryLoading(false);
  };

  const handleGalleryUpload = async (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;
    setGalleryUploading(true);
    setGalleryUploadCount(fileArr.length);
    setGalleryUploadDone(0);
    try {
      // Use batch endpoint for efficient multi-file upload
      const fd = new FormData();
      fileArr.forEach((f) => fd.append("files", f));
      const res = await fetch("/api/kit-artworks/upload-batch", { 
        method: "POST", 
        body: fd, 
        credentials: "include" 
      });
      if (res.ok) {
        setGalleryUploadDone(fileArr.length);
        await loadGallery();
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(`Chyba: ${errData.error || res.status}`);
      }
    } catch (e) { 
      console.error("Gallery upload error:", e);
      alert("Chyba při nahrávání: " + (e instanceof Error ? e.message : String(e))); 
    } finally {
      setGalleryUploading(false);
      setGalleryUploadCount(0);
      setGalleryUploadDone(0);
    }
  };

  const handleGalleryDelete = async (filename: string) => {
    if (!confirm(`Smazat ${filename}?`)) return;
    const res = await fetch(`/api/kit-artworks/${encodeURIComponent(filename)}`, { method: "DELETE", credentials: "include" });
    if (res.ok) setGalleryImages(prev => prev.filter(i => i.filename !== filename));
    else alert("Nepodařilo se smazat");
  };

  const handleGalleryDedupe = async () => {
    if (!confirm("Odstranit duplicitní obrázky? Zůstane pouze jedna kopie každého obrázku.")) return;
    setGalleryDeduping(true);
    try {
      const res = await fetch("/api/kit-artworks/dedupe", { method: "POST", credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        await loadGallery();
        alert(data.removedCount > 0 ? `Odstraněno ${data.removedCount} duplicitních obrázků.` : "Žádné duplicity nenalezeny.");
      } else {
        alert("Nepodařilo se odstranit duplicity");
      }
    } catch {
      alert("Nepodařilo se odstranit duplicity");
    } finally {
      setGalleryDeduping(false);
    }
  };

  const handleGallerySelect = (url: string) => {
    if (galleryTarget === "main") {
      setForm(f => ({ ...f, artworkUrl: url }));
    } else {
      const idx = galleryTarget as number;
      setForm(f => {
        const updated = [...(f.extraArtworkUrls || [])];
        updated[idx] = url;
        return { ...f, extraArtworkUrls: updated };
      });
    }
    setShowGallery(false);
  };

  useEffect(() => {
    if (showForm && formRef.current) {
      formRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [showForm]);

  const handleSelectAll = () => {
    if (selectedKits.length === kits.length) {
      setSelectedKits([]);
    } else {
      setSelectedKits(kits.map((k: SoundKit) => k.id));
    }
  };

  const handleSelectKit = (id: number) => {
    setSelectedKits(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleBulkDelete = async () => {
    if (selectedKits.length === 0) return;
    if (!confirm(`Opravdu smazat ${selectedKits.length} vybraných kitů?`)) return;
    
    const res = await fetch("/api/sound-kits/bulk-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ ids: selectedKits }),
    });
    
    if (res.ok) {
      setSelectedKits([]);
      onRefresh();
    } else {
      alert("Chyba při mazání kitů");
    }
  };

  useEffect(() => {
    if (editing) {
      const priceType: KitPriceType = editing.is_free ? "promo" : "kit";
      setForm({
        title: editing.title,
        description: editing.description || "",
        type: editing.type,
        price: editing.is_free ? 0 : (editing.price || 899),
        priceType,
        isFree: editing.is_free,
        numberOfSounds: editing.number_of_sounds,
        tags: editing.tags || [],
        previewUrl: editing.preview_url || "",
        previewUrls: editing.preview_urls || [],
        previewLabels: editing.preview_labels || [],
        fileUrl: editing.file_url || "",
        artworkUrl: editing.artwork_url || "",
        extraArtworkUrls: editing.extra_artwork_urls || [],
        legalInfo: editing.legal_info || "",
        authorInfo: editing.author_info || "",
        isPublished: editing.is_published,
      });
      // Clear stale progress/error from a previous upload so the green
      // "✓ Nahráno – bezpečné pokračovat" bar doesn't appear before the user
      // has uploaded anything for THIS kit.
      setUploadProgress({});
      setUploadError({});
      setUploading({});
      setShowForm(true);
    }
  }, [editing, setShowForm]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editing ? `/api/sound-kits/${editing.id}` : "/api/sound-kits";
    const method = editing ? "PUT" : "POST";
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify(form) });
    if (res.ok) {
      setShowForm(false);
      setEditing(null);
      setForm({ title: "", description: "", type: "drum_kit", price: 899, priceType: "kit", isFree: false, numberOfSounds: 0, tags: [], previewUrl: "", previewUrls: [], previewLabels: [], fileUrl: "", artworkUrl: "", extraArtworkUrls: [], legalInfo: "", authorInfo: "", isPublished: true });
      onRefresh();
    } else {
      const errorData = await res.json().catch(() => ({}));
      alert(`Chyba při ukládání: ${errorData.error || res.status}`);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Opravdu smazat?")) return;
    const res = await fetch(`/api/sound-kits/${id}`, { method: "DELETE", credentials: "include" });
    if (!res.ok) {
      alert("Chyba při mazání kitu");
      return;
    }
    onRefresh();
  };

  const handleReorderKit = async (id: number, direction: "up" | "down") => {
    const sortedKits = [...kits].sort((a: SoundKit, b: SoundKit) => (a.order_index ?? a.id) - (b.order_index ?? b.id));
    const idx = sortedKits.findIndex((k: SoundKit) => k.id === id);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sortedKits.length) return;
    const a = sortedKits[idx];
    const b = sortedKits[swapIdx];
    await fetch("/api/sound-kits/reorder", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ swaps: [{ id: a.id, orderIndex: b.order_index ?? b.id }, { id: b.id, orderIndex: a.order_index ?? a.id }] }),
    });
    onRefresh();
  };

  const uploadFile = async (file: File, type: string) => {
    setUploading(prev => ({ ...prev, [type]: true }));
    setUploadError(prev => ({ ...prev, [type]: "" }));
    setUploadProgress(prev => ({ ...prev, [type]: 0 }));

    // Beat/kit/trackout/artwork: always go through server (reliable, handles auth)
    // Preview audio: use direct B2 presign to bypass hosting body size limit
    const isLargeFile = file.size > 50 * 1024 * 1024;
    const useServerUpload = isLargeFile || type === "beat" || type === "beat-local" || type === "kit" || type === "trackout" || type === "artwork";

    try {
      if (useServerUpload) {
        const formData = new FormData();
        formData.append("file", file);

        const xhr = new XMLHttpRequest();
        xhr.open("POST", `/api/upload?type=${encodeURIComponent(type)}`, true);
        xhr.timeout = 10 * 60 * 1000; // 10min timeout

        return new Promise((resolve, reject) => {
          xhr.upload.onprogress = (evt) => {
            if (!evt.lengthComputable) return;
            const pct = Math.max(0, Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
            setUploadProgress(prev => ({ ...prev, [type]: pct }));
          };

          xhr.onerror = () => reject(new Error("Network error"));
          xhr.ontimeout = () => reject(new Error("Upload timeout"));
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              try {
                const data = JSON.parse(xhr.responseText);
                setUploadProgress(prev => ({ ...prev, [type]: 100 }));
                if (!data || typeof data.url !== "string" || !data.url) {
                  // Server claimed success but didn't return a usable URL — surface
                  // the raw response so we can see exactly what production sent back.
                  reject(new Error(`Server vrátil 2xx bez URL. Odpověď: ${xhr.responseText.slice(0, 400)}`));
                  return;
                }
                resolve(data.url);
              } catch (e) {
                reject(new Error(`Invalid response: ${xhr.responseText.slice(0, 200)}`));
              }
            } else {
              // Try to extract a structured error from the JSON body
              let detail = xhr.responseText.slice(0, 400);
              try {
                const j = JSON.parse(xhr.responseText);
                detail = j.error || j.detail || detail;
              } catch {}
              reject(new Error(`Server ${xhr.status}: ${detail}`));
            }
          };
          xhr.send(formData);
        });
      } else {
        // Preview audio + small files: direct B2 presign to avoid hosting body size limit
        const ext = file.name.split('.').pop() || 'zip';
        const contentType = file.type || '';

        const presignRes = await fetch(
          `/api/upload/presign?type=${encodeURIComponent(type)}&ext=${encodeURIComponent(ext)}&contentType=${encodeURIComponent(contentType)}`,
          { credentials: 'include' }
        );

        if (!presignRes.ok) {
          const err = await presignRes.json().catch(() => ({}));
          throw new Error(err.error || `Presign failed (${presignRes.status})`);
        }

        const { presignedUrl, publicUrl } = await presignRes.json();

        const xhr = new XMLHttpRequest();
        xhr.open("PUT", presignedUrl, true);
        if (contentType) xhr.setRequestHeader("Content-Type", contentType);

        return new Promise((resolve, reject) => {
          xhr.upload.onprogress = (evt) => {
            if (!evt.lengthComputable) return;
            const pct = Math.max(0, Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
            setUploadProgress(prev => ({ ...prev, [type]: pct }));
          };

          xhr.onerror = () => reject(new Error("Upload failed (B2 CORS?)"));
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              setUploadProgress(prev => ({ ...prev, [type]: 100 }));
              resolve(publicUrl || '');
            } else {
              reject(new Error(`B2 failed ${xhr.status}`));
            }
          };
          xhr.send(file);
        });
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Upload failed';
      setUploadError(prev => ({ ...prev, [type]: errorMsg }));
      // Reset the progress bar so the user doesn't see a green "✓ Nahráno" banner
      // while an error is also being displayed.
      setUploadProgress(prev => ({ ...prev, [type]: 0 }));
      return '';
    } finally {
      setUploading(prev => ({ ...prev, [type]: false }));
    }
  };

  const UploadProgressBar = ({ type }: { type: string }) => {
    const pct = uploadProgress[type] ?? 0;
    const isUploading = uploading[type];
    const isDone = !isUploading && pct >= 100;
    if (!isUploading && !isDone) return null;
    return (
      <div style={{ marginTop: "8px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
          {isUploading ? (
            <>
              <span style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary }}>Nahrávám…</span>
              <span style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary }}>{pct}%</span>
            </>
          ) : (
            <>
              <span style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.success }}>✓ Nahráno – bezpečné pokračovat</span>
              <span style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.success }}>100%</span>
            </>
          )}
        </div>
        <div style={{ height: "10px", background: "#1b1b1b", borderRadius: "999px", overflow: "hidden", border: "1px solid #2a2a2a" }}>
          <div
            style={{
              height: "100%",
              width: `${pct}%`,
              background: isDone
                ? "linear-gradient(90deg, #2e7d32, #4caf50)"
                : "linear-gradient(90deg, #0B99FC, #4cc3ff)",
              transition: "width 200ms ease, background 300ms ease",
            }}
          />
        </div>
        {uploadError[type] && (
          <div style={{ marginTop: "6px", color: "#ff4444", fontSize: "12px" }}>✗ {uploadError[type]}</div>
        )}
      </div>
    );
  };

  return (
    <div>
      <div style={{ display: "flex", gap: "10px", alignItems: "center", marginBottom: "16px", flexWrap: "wrap" }}>
        <button className="btn btn-admin" onClick={() => { setShowForm(!showForm); setEditing(null); }}>
          {showForm ? "Zrušit" : "Přidat zvukový kit"}
        </button>
        <button
          type="button"
          className="btn btn-admin"
          onClick={() => openGallery("main")}
          data-testid="button-open-gallery-standalone"
          style={{ borderColor: "#444" }}
        >
          Spravovat galerii artworků
        </button>
      </div>

      {showForm && (
        <div ref={formRef}>
        <form onSubmit={handleSubmit} style={{ marginBottom: "24px", padding: "16px", border: "1px solid #333", borderRadius: "3px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
            <div>
              <label style={{ display: "block", marginBottom: "8px" }}>Název</label>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required style={{ width: "100%" }} />
            </div>
            <div>
              <label style={{ display: "block", marginBottom: "8px" }}>Typ</label>
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} style={{ width: "100%", padding: "12px" }}>
                <option value="drum_kit">Drum Kit</option>
                <option value="one_shot_kit">One Shot Kit</option>
                <option value="loop_kit">Loop Kit</option>
                <option value="one_shot_bundle">One Shot Bundle</option>
                <option value="drum_kit_bundle">Drum Kit Bundle</option>
                <option value="gross_beat_bank">Gross Beat Bank</option>
                <option value="loopy">Loopy</option>
                <option value="vyhodny_bundle">Výhodný Bundle</option>
                <option value="free">FREE</option>
              </select>
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <label style={{ display: "block", marginBottom: "8px" }}>Popis</label>
              <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={7} placeholder="Každý řádek = nový odstavec na stránce produktu. Prázdný řádek = mezera mezi odstavci." style={{ width: "100%" }} />
              <p style={{ fontSize: "11px", color: "#555", marginTop: "4px" }}>Každý řádek se zobrazí jako samostatný odstavec. Pro větší mezeru stiskněte Enter dvakrát.</p>
            </div>
            <div>
              <label style={{ display: "block", marginBottom: "8px" }}>Typ / Cena</label>
              <div style={{ display: "flex", gap: "8px" }}>
                {PRICE_TYPES_KIT.map((pt) => (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() => setForm({ ...form, priceType: pt.id, price: pt.price, isFree: pt.isFree })}
                    style={{
                      flex: 1,
                      padding: "10px 8px",
                      background: form.priceType === pt.id ? DESIGN_SYSTEM.colors.textPrimary : "#000",
                      color: form.priceType === pt.id ? "#000" : DESIGN_SYSTEM.colors.textPrimary,
                      border: "1px solid #555",
                      borderRadius: "4px",
                      cursor: "pointer",
                      fontFamily: "Helvetica Neue, Helvetica, Arial, sans-serif",
                      fontSize: "13px",
                      fontWeight: form.priceType === pt.id ? 600 : 400,
                      textAlign: "center",
                      transition: "background 0.15s, color 0.15s",
                    }}
                  >
                    <div>{pt.label}</div>
                    <div style={{ fontSize: "11px", opacity: 0.7, marginTop: "2px" }}>{pt.sublabel}</div>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label style={{ display: "block", marginBottom: "8px" }}>Počet zvuků</label>
              <input type="number" value={form.numberOfSounds} onChange={(e) => setForm({ ...form, numberOfSounds: Number(e.target.value) })} style={{ width: "100%" }} />
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <label style={{ display: "block", marginBottom: "8px" }}>Tagy (max 10)</label>
              <div style={{ display: "flex", gap: "8px" }}>
                <input value={tagInput} onChange={(e) => setTagInput(e.target.value)} placeholder="Přidat tag" style={{ flex: 1 }} />
                <button type="button" className="btn" onClick={() => { if (tagInput && form.tags.length < 10) { setForm({ ...form, tags: [...form.tags, tagInput] }); setTagInput(""); } }}>+</button>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", marginTop: "8px" }}>
                {form.tags.map((tag, i) => (
                  <span key={i} style={{ padding: "4px 8px", border: "1px solid #fff", fontSize: "12px" }}>
                    {tag} <button type="button" onClick={() => setForm({ ...form, tags: form.tags.filter((_, j) => j !== i) })} style={{ background: "none", border: "none", color: DESIGN_SYSTEM.colors.textPrimary, cursor: "pointer" }}>×</button>
                  </span>
                ))}
              </div>
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <label style={{ display: "block", marginBottom: "8px" }}>Preview Audio (lze přidat více)</label>
              {form.previewUrls.map((url, idx) => (
                <div key={idx} style={{ marginBottom: "12px", background: DESIGN_SYSTEM.colors.tertiary, border: "1px solid #222", borderRadius: "6px", padding: "12px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
                    <span style={{ fontSize: "11px", color: "#555", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {url.split("/").pop() || url}
                    </span>
                    <button
                      type="button"
                      onClick={() => setForm(f => ({
                        ...f,
                        previewUrls: f.previewUrls.filter((_, i) => i !== idx),
                        previewLabels: f.previewLabels.filter((_, i) => i !== idx),
                      }))}
                      style={{ background: "none", border: "1px solid #444", color: DESIGN_SYSTEM.colors.textSecondary, padding: "2px 8px", cursor: "pointer", borderRadius: "3px", fontSize: "13px", flexShrink: 0 }}
                    >×</button>
                  </div>
                  <div style={{ marginBottom: "10px" }}>
                    <label style={{ display: "block", fontSize: "10px", color: "#555", letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: "6px" }}>Popis ukázky</label>
                    <select
                      value={form.previewLabels[idx] || ""}
                      onChange={(e) => setForm(f => {
                        const labels = [...f.previewLabels];
                        labels[idx] = e.target.value;
                        return { ...f, previewLabels: labels };
                      })}
                      style={{ width: "100%", background: DESIGN_SYSTEM.colors.tertiary, border: "1px solid #333", color: DESIGN_SYSTEM.colors.textPrimary, padding: "6px 8px", borderRadius: "3px", fontSize: "12px" }}
                    >
                      <option value="">— vyberte popis —</option>
                      <option value="Melodie tohohle beatu je ze zvuků z tohohle kitu">Melodie tohohle beatu je ze zvuků z tohohle kitu</option>
                      <option value="Drums tohohle beatu jsou ze zvuků z tohohle kitu">Drums tohohle beatu jsou ze zvuků z tohohle kitu</option>
                      <option value="Jeden ze zvuků v tomhle kitu">Jeden ze zvuků v tomhle kitu</option>
                      <option value="Další zvuk z kitu">Další zvuk z kitu</option>
                    </select>
                  </div>
                  <AdminAudioPreview src={url} />
                </div>
              ))}
              <div style={{ position: "relative" }}>
                <input
                  type="file"
                  accept="audio/*"
                  disabled={uploading["preview"]}
                  onChange={async (e) => {
                    if (e.target.files?.[0]) {
                      const url = await uploadFile(e.target.files[0], "preview");
                      if (url) setForm(f => ({ ...f, previewUrls: [...f.previewUrls, url as string], previewLabels: [...f.previewLabels, ""] }));
                    }
                  }}
                  style={{ width: "100%", opacity: uploading["preview"] ? 0.4 : 1 }}
                />
                {uploading["preview"] && (
                  <div style={{ position: "absolute", right: "10px", top: "50%", transform: "translateY(-50%)", fontSize: "12px", color: "#0B99FC", pointerEvents: "none" }}>
                    Nahrávám…
                  </div>
                )}
              </div>
              <UploadProgressBar type="preview" />
            </div>
            <div>
              <label style={{ display: "block", marginBottom: "8px" }}>Google Drive URL kitu (ke stažení po zakoupení)</label>
              <input
                type="url"
                placeholder="https://drive.google.com/drive/folders/..."
                value={form.fileUrl || ""}
                onChange={(e) => setForm({ ...form, fileUrl: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", background: DESIGN_SYSTEM.colors.tertiary, border: "1px solid #333", color: DESIGN_SYSTEM.colors.textPrimary, borderRadius: "3px", fontSize: "13px", boxSizing: "border-box" }}
                data-testid="input-gdrive-url"
              />
              <p style={{ fontSize: "11px", color: "#555", marginTop: "5px" }}>
                Nastav sdílení: Sdílet → Kdokoli s odkazem → Prohlížeč
              </p>
              <GDriveLinkStatus url={form.fileUrl || ""} />
            </div>
            <div>
              <label style={{ display: "block", marginBottom: "8px" }}>Artwork</label>
              <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "6px" }}>
                <button
                  type="button"
                  className="btn btn-admin"
                  onClick={() => openGallery("main")}
                  data-testid="button-open-artwork-gallery-kit"
                  style={{ whiteSpace: "nowrap" }}
                >
                  Vybrat z galerie
                </button>
                {form.artworkUrl && (
                  <span style={{ fontSize: "11px", color: "#555", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
                    {form.artworkUrl.split("/").pop()}
                  </span>
                )}
              </div>
              <p style={{ fontSize: "11px", color: "#444", margin: "0 0 6px" }}>
                Obrázky se ukládají lokálně — bez Backblaze. Nejdřív nahraj obrázky do galerie, pak vyber.
              </p>
              {form.artworkUrl && (
                <ArtworkPreview
                  url={form.artworkUrl}
                  onDelete={() => setForm(f => ({ ...f, artworkUrl: "" }))}
                  testId="button-delete-artwork-kit"
                />
              )}
            </div>
          </div>
          <div style={{ marginTop: "16px" }}>
            <label style={{ display: "block", marginBottom: "8px" }}>Další obrázky (galerie)</label>
            <p style={{ fontSize: "11px", color: "#555", marginTop: "0", marginBottom: "10px" }}>
              Přidej více obrázků – zobrazí se jako scrollovatelná galerie na stránce produktu.
            </p>
            {(form.extraArtworkUrls || []).map((url, idx) => (
              <div key={idx} style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                {url && <img src={url} alt="" style={{ width: "44px", height: "44px", objectFit: "cover", borderRadius: "3px", flexShrink: 0 }} onError={e => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />}
                <input
                  readOnly
                  value={url}
                  placeholder="URL obrázku"
                  style={{ flex: 1, fontSize: "11px" }}
                />
                <button
                  type="button"
                  className="btn btn-admin"
                  onClick={() => openGallery(idx)}
                  style={{ whiteSpace: "nowrap", flexShrink: 0 }}
                >
                  Galerie
                </button>
                <button
                  type="button"
                  onClick={() => setForm(f => ({ ...f, extraArtworkUrls: (f.extraArtworkUrls || []).filter((_, i) => i !== idx) }))}
                  style={{ background: "transparent", border: "0.4px solid #555", color: DESIGN_SYSTEM.colors.textSecondary, borderRadius: "3px", padding: "4px 8px", cursor: "pointer", flexShrink: 0 }}
                  data-testid={`button-delete-extra-artwork-kit-${idx}`}
                >
                  ×
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn btn-admin"
              onClick={() => setForm(f => ({ ...f, extraArtworkUrls: [...(f.extraArtworkUrls || []), ""] }))}
              data-testid="button-add-extra-artwork-kit"
              style={{ marginTop: "4px" }}
            >
              + Přidat obrázek
            </button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "16px", marginTop: "16px" }}>
            <button type="submit" className="btn btn-filled">{editing ? "Uložit změny" : "Přidat kit"}</button>
            <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}><input type="checkbox" checked={form.isPublished} onChange={(e) => setForm({ ...form, isPublished: e.target.checked })} /> <span>Publikovat</span></label>
          </div>
        </form>
        </div>
      )}

      {showGallery && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.88)", zIndex: DESIGN_SYSTEM.zIndex.modal, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowGallery(false); }}
        >
          <div style={{ background: DESIGN_SYSTEM.colors.tertiary, border: "0.4px solid #333", borderRadius: "8px", width: "min(860px, 96vw)", maxHeight: "88vh", display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: "0.4px solid #2a2a2a", flexShrink: 0 }}>
              <div>
                <div style={{ color: DESIGN_SYSTEM.colors.textPrimary, fontSize: "14px", fontWeight: 500 }}>Galerie obrázků</div>
                <div style={{ color: "#555", fontSize: "11px", marginTop: "2px" }}>Obrázky jsou uloženy přímo v aplikaci — žádný Backblaze bandwidth</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flex: "1", minWidth: 0 }}>
                  <label style={{ background: "transparent", border: "0.4px solid #555", color: galleryUploading ? "#555" : DESIGN_SYSTEM.colors.textSecondary, borderRadius: "3px", padding: "6px 12px", cursor: galleryUploading ? "default" : "pointer", fontSize: "12px", display: "flex", alignItems: "center", gap: "6px", whiteSpace: "nowrap" }}>
                    {galleryUploading
                      ? `Nahrávám${galleryUploadCount > 1 ? ` ${galleryUploadCount} obrázků` : ""}…`
                      : "+ Nahrát obrázky"}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={galleryUploading}
                    style={{ display: "none" }}
                    onChange={(e) => { if (e.target.files && e.target.files.length > 0) handleGalleryUpload(e.target.files); }}
                    data-testid="input-gallery-upload"
                  />
                  </label>
                  {galleryUploading && (
                    <div style={{ flex: "1", minWidth: "100px", height: "4px", background: "#1b1b1b", borderRadius: "999px", overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${Math.round(((galleryUploadDone || 0) / (galleryUploadCount || 1)) * 100)}%`, background: "linear-gradient(90deg,#0B99FC,#4cc3ff)", transition: "width 150ms ease" }} />
                    </div>
                  )}
                </div>
                <button
                  onClick={handleGalleryDedupe}
                  disabled={galleryDeduping || galleryUploading}
                  style={{ background: "transparent", border: "0.4px solid #555", color: galleryDeduping ? "#555" : DESIGN_SYSTEM.colors.textSecondary, borderRadius: "3px", padding: "6px 12px", cursor: galleryDeduping || galleryUploading ? "default" : "pointer", fontSize: "12px", whiteSpace: "nowrap" }}
                  data-testid="button-dedupe-gallery"
                >
                  {galleryDeduping ? "Odstraňování…" : "Odstranit duplicity"}
                </button>
                <button
                  onClick={() => setShowGallery(false)}
                  style={{ background: "transparent", border: "none", color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "20px", cursor: "pointer", lineHeight: 1, padding: "0 4px" }}
                  data-testid="button-close-gallery"
                >
                  ×
                </button>
              </div>
            </div>
            <div
              style={{ overflowY: "auto", padding: "20px", flex: 1, position: "relative", transition: "background 0.15s" }}
              onDragOver={(e) => { e.preventDefault(); setGalleryDragging(true); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setGalleryDragging(false); }}
              onDrop={(e) => {
                e.preventDefault();
                setGalleryDragging(false);
                const files = e.dataTransfer.files;
                if (files && files.length > 0) handleGalleryUpload(files);
              }}
            >
              {galleryDragging && (
                <div style={{ position: "absolute", inset: 0, background: "rgba(11,153,252,0.08)", border: "2px dashed #0B99FC", borderRadius: "6px", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 10, pointerEvents: "none" }}>
                  <span style={{ color: "#0B99FC", fontSize: "14px", fontWeight: 500 }}>Přetáhni obrázky sem</span>
                </div>
              )}
              {galleryUploading && (
                <div style={{ marginBottom: "12px", padding: "8px 12px", background: "#0a1a2a", border: "0.4px solid #1a3a5a", borderRadius: "4px", fontSize: "12px", color: "#0B99FC" }}>
                  Nahrávám {galleryUploadCount} {galleryUploadCount === 1 ? "obrázek" : galleryUploadCount < 5 ? "obrázky" : "obrázků"}…
                </div>
              )}
              {galleryLoading ? (
                <div style={{ textAlign: "center", color: "#444", padding: "48px 0", fontSize: "12px" }}>Načítám…</div>
              ) : galleryImages.length === 0 ? (
                <div style={{ textAlign: "center", padding: "48px 0" }}>
                  <div style={{ color: "#444", fontSize: "13px", marginBottom: "8px" }}>Galerie je prázdná</div>
                  <div style={{ color: DESIGN_SYSTEM.colors.border, fontSize: "11px" }}>Nahraj obrázky tlačítkem výše nebo je sem přetáhni</div>
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: "12px" }}>
                  {galleryImages.map(img => (
                    <div
                      key={img.filename}
                      style={{ position: "relative", border: "0.4px solid #2a2a2a", borderRadius: "5px", overflow: "hidden", cursor: "pointer", transition: "border-color 0.15s" }}
                      onMouseEnter={e => (e.currentTarget as HTMLElement).style.borderColor = DESIGN_SYSTEM.colors.textSecondary}
                      onMouseLeave={e => (e.currentTarget as HTMLElement).style.borderColor = DESIGN_SYSTEM.colors.border}
                    >
                      <img
                        src={img.url}
                        alt={img.filename}
                        onClick={() => handleGallerySelect(img.url)}
                        style={{ width: "100%", aspectRatio: "1", objectFit: "contain", background: "#080808", display: "block" }}
                        data-testid={`img-gallery-${img.filename}`}
                      />
                      <div style={{ padding: "6px 8px 4px", background: "#0e0e0e" }}>
                        <div style={{ fontSize: "10px", color: "#555", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{img.filename}</div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "4px" }}>
                          <button
                            onClick={() => handleGallerySelect(img.url)}
                            style={{ background: "transparent", border: "0.4px solid #444", color: DESIGN_SYSTEM.colors.textSecondary, borderRadius: "3px", padding: "2px 8px", cursor: "pointer", fontSize: "11px" }}
                            data-testid={`button-select-gallery-${img.filename}`}
                          >
                            Vybrat
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); handleGalleryDelete(img.filename); }}
                            style={{ background: "transparent", border: "none", color: "#444", cursor: "pointer", fontSize: "14px", padding: "0 2px", lineHeight: 1 }}
                            data-testid={`button-delete-gallery-${img.filename}`}
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div style={{ padding: "10px 20px", borderTop: "0.4px solid #1a1a1a", flexShrink: 0, display: "flex", justifyContent: "flex-end" }}>
              <button onClick={() => setShowGallery(false)} className="btn btn-admin" data-testid="button-close-gallery-footer">Zavřít</button>
            </div>
          </div>
        </div>
      )}

      {selectedKits.length > 0 && (
        <div style={{ marginBottom: "16px", padding: "12px", background: DESIGN_SYSTEM.colors.inputs, borderRadius: "3px", display: "flex", alignItems: "center", gap: "16px" }}>
          <span data-testid="text-selected-kits-count">{selectedKits.length} vybráno</span>
          <button 
            className="btn btn-admin" 
            onClick={handleBulkDelete} 
            style={{ color: "#ff4444", borderColor: "#ff4444" }}
            data-testid="button-bulk-delete-kits"
          >
            Smazat vybrané
          </button>
          <button 
            className="btn btn-admin" 
            onClick={() => setSelectedKits([])}
            data-testid="button-clear-kits-selection"
          >
            Zrušit výběr
          </button>
        </div>
      )}

      <div style={{
        border: "1px solid rgba(255, 255, 255, 0.06)",
        borderRadius: "14px",
        overflow: "hidden",
        background: "rgba(255, 255, 255, 0.015)",
        boxShadow: "0 4px 20px rgba(0, 0, 0, 0.2)",
      }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ background: "rgba(255, 255, 255, 0.025)", borderBottom: "1px solid rgba(255, 255, 255, 0.06)" }}>
              <th style={{ textAlign: "left", padding: "12px 14px", width: "40px" }}>
                <input 
                  type="checkbox" 
                  checked={kits.length > 0 && selectedKits.length === kits.length}
                  onChange={handleSelectAll}
                  data-testid="checkbox-select-all-kits"
                  style={{ accentColor: "#ffffff" }}
                />
              </th>
              <th style={{ padding: "12px 8px", width: "56px" }}></th>
              <th style={{ textAlign: "left", padding: "12px 10px", fontSize: "11px", fontWeight: 500, color: "rgba(255, 255, 255, 0.4)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Název</th>
              <th style={{ textAlign: "left", padding: "12px 10px", fontSize: "11px", fontWeight: 500, color: "rgba(255, 255, 255, 0.4)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Typ</th>
              <th style={{ textAlign: "left", padding: "12px 10px", fontSize: "11px", fontWeight: 500, color: "rgba(255, 255, 255, 0.4)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Cena</th>
              <th style={{ textAlign: "left", padding: "12px 10px", fontSize: "11px", fontWeight: 500, color: "rgba(255, 255, 255, 0.4)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Status</th>
              <th style={{ textAlign: "right", padding: "12px 14px", fontSize: "11px", fontWeight: 500, color: "rgba(255, 255, 255, 0.4)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Akce</th>
            </tr>
          </thead>
          <tbody>
            {[...kits].sort((a: SoundKit, b: SoundKit) => (a.order_index ?? a.id) - (b.order_index ?? b.id)).map((kit: SoundKit, rowIdx: number, sortedArr: SoundKit[]) => (
              <tr
                key={kit.id}
                style={{
                  borderBottom: "1px solid rgba(255, 255, 255, 0.04)",
                  background: hoveredKitId === kit.id ? "rgba(255, 255, 255, 0.025)" : "transparent",
                  cursor: "pointer",
                  transition: "background 140ms ease",
                }}
                onMouseEnter={() => setHoveredKitId(kit.id)}
                onMouseLeave={() => setHoveredKitId(null)}
                onClick={() => { setEditing(kit); setShowForm(true); }}
                data-testid={`row-kit-${kit.id}`}
              >
                <td style={{ padding: "12px 14px" }} onClick={(e) => e.stopPropagation()}>
                  <input 
                    type="checkbox" 
                    checked={selectedKits.includes(kit.id)}
                    onChange={() => handleSelectKit(kit.id)}
                    data-testid={`checkbox-kit-${kit.id}`}
                    style={{ accentColor: "#ffffff" }}
                  />
                </td>
                <td style={{ padding: "8px 8px" }}>
                  {kit.artwork_url ? (
                    <img
                      src={kit.artwork_url}
                      alt={kit.title}
                      style={{ width: "42px", height: "42px", objectFit: "cover", borderRadius: "8px", display: "block" }}
                      onError={(e) => { (e.currentTarget as HTMLImageElement).src = "/uploads/artwork/metallic-logo.png"; }}
                    />
                  ) : (
                    <div style={{ width: "42px", height: "42px", background: "rgba(255, 255, 255, 0.05)", borderRadius: "8px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <span style={{ fontSize: "16px", color: "rgba(255, 255, 255, 0.3)" }}>◈</span>
                    </div>
                  )}
                </td>
                <td style={{ padding: "12px 10px", fontSize: "13px", fontWeight: 500, color: "#ffffff" }}>{kit.title}</td>
                <td style={{ padding: "12px 10px", fontSize: "12px", color: "rgba(255, 255, 255, 0.5)" }}>{kit.type}</td>
                <td style={{ padding: "12px 10px", fontSize: "13px", fontWeight: 600, color: "#ffffff" }}>{kit.is_free ? "Zdarma" : `${kit.price} CZK`}</td>
                <td style={{ padding: "12px 10px" }}>
                  <span style={{
                    fontSize: "11px",
                    fontWeight: 500,
                    padding: "3px 9px",
                    borderRadius: "9999px",
                    background: kit.is_published ? "rgba(36, 224, 83, 0.12)" : "rgba(255, 255, 255, 0.05)",
                    color: kit.is_published ? "#24e053" : "rgba(255, 255, 255, 0.4)",
                    border: `0.5px solid ${kit.is_published ? "rgba(36, 224, 83, 0.28)" : "rgba(255, 255, 255, 0.08)"}`,
                  }}>
                    {kit.is_published ? "Publikováno" : "Skryto"}
                  </span>
                </td>
                <td style={{ padding: "12px 14px", textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => handleReorderKit(kit.id, "up")}
                    disabled={rowIdx === 0}
                    title="Posunout nahoru"
                    style={{ background: "rgba(255, 255, 255, 0.05)", border: "0.5px solid rgba(255, 255, 255, 0.1)", color: rowIdx === 0 ? "rgba(255, 255, 255, 0.15)" : "rgba(255, 255, 255, 0.7)", cursor: rowIdx === 0 ? "default" : "pointer", padding: "4px 8px", borderRadius: "6px", marginRight: "4px", fontSize: "11px" }}
                  >▲</button>
                  <button
                    onClick={() => handleReorderKit(kit.id, "down")}
                    disabled={rowIdx === sortedArr.length - 1}
                    title="Posunout dolů"
                    style={{ background: "rgba(255, 255, 255, 0.05)", border: "0.5px solid rgba(255, 255, 255, 0.1)", color: rowIdx === sortedArr.length - 1 ? "rgba(255, 255, 255, 0.15)" : "rgba(255, 255, 255, 0.7)", cursor: rowIdx === sortedArr.length - 1 ? "default" : "pointer", padding: "4px 8px", borderRadius: "6px", marginRight: "8px", fontSize: "11px" }}
                  >▼</button>
                  <button
                    onClick={async () => {
                      if (!kit.preview_url) { alert("Kit nemá preview URL"); return; }
                      setRecomputingKitIds(prev => new Set([...prev, kit.id]));
                      try {
                        const data = await computeWaveformInBrowser(kit.preview_url);
                        if (data && data.length > 0) {
                          await fetch(`/api/sound-kits/${kit.id}/waveform`, {
                            method: "POST", credentials: "include",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ data }),
                          });
                          onRefresh();
                        } else {
                          alert("Waveform se nepodařilo vygenerovat — zkontroluj, že je preview URL přístupné.");
                        }
                      } finally {
                        setRecomputingKitIds(prev => { const n = new Set(prev); n.delete(kit.id); return n; });
                      }
                    }}
                    disabled={recomputingKitIds.has(kit.id) || !kit.preview_url}
                    title={kit.waveform_data ? "Přegenerovat waveform" : "Vygenerovat waveform"}
                    style={{
                      marginRight: "6px",
                      background: "rgba(255, 255, 255, 0.05)",
                      border: "0.5px solid rgba(255, 255, 255, 0.12)",
                      borderRadius: "6px",
                      padding: "4px 10px",
                      fontSize: "11px",
                      fontWeight: 500,
                      color: kit.waveform_data ? "#24e053" : "#0B99FC",
                      cursor: "pointer",
                    }}
                    data-testid={`button-waveform-kit-${kit.id}`}
                  >
                    {recomputingKitIds.has(kit.id) ? "Generuji…" : (kit.waveform_data ? "♪ OK" : "♪ Generovat")}
                  </button>
                  <button onClick={() => { setEditing(kit); setShowForm(true); }} style={{
                    marginRight: "6px",
                    background: "rgba(255, 255, 255, 0.08)",
                    border: "0.5px solid rgba(255, 255, 255, 0.12)",
                    borderRadius: "6px",
                    padding: "4px 10px",
                    fontSize: "11px",
                    fontWeight: 500,
                    color: "#ffffff",
                    cursor: "pointer",
                  }} data-testid={`button-edit-kit-${kit.id}`}>Upravit</button>
                  <button onClick={() => handleDelete(kit.id)} style={{
                    background: "transparent",
                    border: "0.5px solid rgba(255, 255, 255, 0.08)",
                    borderRadius: "6px",
                    padding: "4px 10px",
                    fontSize: "11px",
                    color: "rgba(255, 255, 255, 0.4)",
                    cursor: "pointer",
                  }} data-testid={`button-delete-kit-${kit.id}`}>Smazat</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// SalesChart — real order data (day-by-day revenue), replaces the old
// RevenueChart. Only counts orders with status paid/completed AND total > 0
// as "sales" (matches the same definition already used for "Zaplaceno" above
// in OrdersTab) — pending/cancelled/free orders are excluded from revenue.
// ─────────────────────────────────────────────────────────────────────────
const SALES_VB_W = 1000;
const SALES_VB_H = 380;
const SALES_PLOT_LEFT = 64;
const SALES_PLOT_RIGHT = 992;
const SALES_PLOT_TOP = 18;
const SALES_PLOT_BOTTOM = 268;
const SALES_LABEL_Y = 300;
const SALES_PLOT_W = SALES_PLOT_RIGHT - SALES_PLOT_LEFT;
const SALES_PLOT_H = SALES_PLOT_BOTTOM - SALES_PLOT_TOP;
const SALES_LINE_DURATION = 1400;

function salesFormatCurrency(n: number): string {
  return `${Math.round(n).toLocaleString("cs-CZ", { maximumFractionDigits: 0 })} Kč`;
}
function salesFormatDateShort(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString("cs-CZ", { month: "short", day: "numeric" });
}
function salesFormatDateFull(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString("cs-CZ", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

function salesSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length < 2) return "";
  let d = `M ${points[0].x},${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x},${cp1y} ${cp2x},${cp2y} ${p2.x},${p2.y}`;
  }
  return d;
}

function salesAreaFromLine(lineD: string, points: { x: number; y: number }[]): string {
  const first = points[0];
  const last = points[points.length - 1];
  return `${lineD} L ${last.x},${SALES_PLOT_BOTTOM} L ${first.x},${SALES_PLOT_BOTTOM} Z`;
}

function SalesDrawPath({ d, replayKey, duration = 1200, delay = 0, ...rest }: any) {
  const ref = useRef<SVGPathElement>(null);
  const [length, setLength] = useState(0);
  const [go, setGo] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    const len = ref.current.getTotalLength();
    setLength(len);
    setGo(false);
    const raf1 = requestAnimationFrame(() => {
      requestAnimationFrame(() => setGo(true));
    });
    return () => cancelAnimationFrame(raf1);
  }, [d, replayKey]);

  return (
    <path
      ref={ref}
      d={d}
      style={{
        strokeDasharray: length,
        strokeDashoffset: go ? 0 : length,
        transition: `stroke-dashoffset ${duration}ms cubic-bezier(0.35,0.02,0.15,1) ${delay}ms`,
      }}
      {...rest}
    />
  );
}

function SalesChart({ orders }: { orders: any[] }) {
  const [range, setRange] = useState<"30d" | "all">("30d");
  const [hovered, setHovered] = useState<number | null>(null);
  const [chartHovered, setChartHovered] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const paidOrders = useMemo(
    () => orders.filter((o: any) => (o.status === "paid" || o.status === "completed") && Number(o.total) > 0),
    [orders]
  );

  const allTimeDays = useMemo(() => {
    if (paidOrders.length === 0) return 30;
    const earliest = Math.min(...paidOrders.map((o: any) => new Date(o.created_at).getTime()));
    const days = Math.ceil((Date.now() - earliest) / 86400000) + 1;
    return Math.min(Math.max(days, 30), 730);
  }, [paidOrders]);

  const buildDayBuckets = (days: number) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const out: { date: string; revenue: number }[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      out.push({ date: d.toISOString().slice(0, 10), revenue: 0 });
    }
    const byDate = new Map(out.map((d) => [d.date, d]));
    for (const o of paidOrders) {
      const key = new Date(o.created_at).toISOString().slice(0, 10);
      const slot = byDate.get(key);
      if (slot) slot.revenue += Number(o.total) || 0;
    }
    return out;
  };

  const data = useMemo(() => buildDayBuckets(range === "30d" ? 30 : allTimeDays), [paidOrders, range, allTimeDays]);

  const stats = useMemo(() => {
    const total = data.reduce((s, d) => s + d.revenue, 0);
    const activeDays = data.filter((d) => d.revenue > 0).length;
    const best = data.reduce((m, d) => (d.revenue > m.revenue ? d : m), data[0] || { revenue: 0, date: "" });
    return { total, activeDays, totalDays: data.length, best, avgOnActive: activeDays ? total / activeDays : 0 };
  }, [data]);

  const maxVal = useMemo(() => Math.max(1, ...data.map((d) => d.revenue)) * 1.18, [data]);

  const points = useMemo(() => {
    const n = data.length;
    const stepX = n > 1 ? SALES_PLOT_W / (n - 1) : SALES_PLOT_W;
    return data.map((d, i) => ({
      x: SALES_PLOT_LEFT + i * stepX,
      y: SALES_PLOT_TOP + SALES_PLOT_H * (1 - d.revenue / maxVal),
      ...d,
    }));
  }, [data, maxVal]);

  const lineD = useMemo(() => salesSmoothPath(points), [points]);
  const areaD = useMemo(() => salesAreaFromLine(lineD, points), [lineD, points]);

  const labelIndices = useMemo(() => {
    const n = points.length;
    const count = range === "30d" ? 6 : 8;
    if (n <= count) return points.map((_, i) => i);
    const idxs: number[] = [];
    for (let k = 0; k < count; k++) idxs.push(Math.round((k * (n - 1)) / (count - 1)));
    return Array.from(new Set(idxs));
  }, [points, range]);

  const gridFracs = [0, 0.33, 0.66, 1];
  const replayKey = range;

  function handleMove(e: React.MouseEvent<SVGSVGElement>) {
    if (!svgRef.current || points.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * SALES_VB_W;
    const stepX = points.length > 1 ? SALES_PLOT_W / (points.length - 1) : SALES_PLOT_W;
    let idx = Math.round((relX - SALES_PLOT_LEFT) / stepX);
    idx = Math.max(0, Math.min(points.length - 1, idx));
    setHovered(idx);
  }

  const hp = hovered != null ? points[hovered] : null;
  const tipW = 168;
  const tipX = hp ? Math.min(Math.max(hp.x - tipW / 2, SALES_PLOT_LEFT), SALES_PLOT_RIGHT - tipW) : 0;

  return (
    <div
      style={{
        background: "#000000",
        color: "#FAFAFA",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        border: "1px solid #1a1a1a",
        borderRadius: "10px",
        padding: "32px 28px 36px",
        boxSizing: "border-box",
        marginBottom: "24px",
      }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap');
        .sc-toggle-btn { background: transparent; border: 1px solid #262626; color: #8A8A8A; font-family: inherit; font-size: 13px; padding: 7px 16px; cursor: pointer; transition: border-color .15s, color .15s, background .15s; border-radius: 4px; }
        .sc-toggle-btn:hover { border-color: #3A3A3A; color: #FAFAFA; }
        .sc-toggle-btn.active { background: #FAFAFA; border-color: #FAFAFA; color: #000000; }
        @media (max-width: 640px) { .sc-stats { flex-wrap: wrap; gap: 20px !important; } }
        .sc-dot { transform-box: fill-box; transform-origin: center; opacity: 0; animation: scDotFade 500ms cubic-bezier(.2,.8,.2,1) forwards; }
        @keyframes scDotFade { from { opacity: 0; transform: scale(.3); } to { opacity: 1; transform: scale(1); } }
        .sc-area-fade { opacity: 0; animation: scAreaFade 900ms ease-out forwards; }
        @keyframes scAreaFade { to { opacity: 1; } }
        .sc-glow-wrap { opacity: 0; transition: opacity 380ms ease; }
        .sc-glow-wrap.active { opacity: 1; }
        .sc-glow-line { animation: scGlowPulse 2.2s ease-in-out infinite; }
        @keyframes scGlowPulse { 0%, 100% { opacity: .35; } 50% { opacity: .72; } }
      `}</style>

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 24, marginBottom: 32 }}>
        <div>
          <div style={{ color: "#8A8A8A", fontSize: 13, marginBottom: 10 }}>Tržby, den po dni</div>
          <div style={{ fontSize: 38, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1.1 }}>{salesFormatCurrency(stats.total)}</div>
          <div style={{ color: "#5C5C5C", fontSize: 13, marginTop: 8 }}>
            {range === "30d" ? "Posledních 30 dní" : `Posledních ${allTimeDays} dní`} · prodej proběhl {stats.activeDays} z {stats.totalDays} dní
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className={`sc-toggle-btn ${range === "30d" ? "active" : ""}`} onClick={() => setRange("30d")}>Posledních 30 dní</button>
          <button className={`sc-toggle-btn ${range === "all" ? "active" : ""}`} onClick={() => setRange("all")}>Za celou dobu</button>
        </div>
      </div>

      {/* Stats */}
      <div className="sc-stats" style={{ display: "flex", gap: 40, paddingBottom: 28, marginBottom: 8, borderBottom: "1px solid #1A1A1A" }}>
        <div>
          <div style={{ color: "#5C5C5C", fontSize: 12, marginBottom: 6 }}>Nejlepší den</div>
          <div style={{ fontSize: 18, fontWeight: 500 }}>{stats.best.revenue > 0 ? salesFormatCurrency(stats.best.revenue) : "—"}</div>
          <div style={{ color: "#5C5C5C", fontSize: 12, marginTop: 4 }}>{stats.best.revenue > 0 ? salesFormatDateShort(stats.best.date) : ""}</div>
        </div>
        <div>
          <div style={{ color: "#5C5C5C", fontSize: 12, marginBottom: 6 }}>Průměr za aktivní dny</div>
          <div style={{ fontSize: 18, fontWeight: 500 }}>{salesFormatCurrency(stats.avgOnActive)}</div>
          <div style={{ color: "#5C5C5C", fontSize: 12, marginTop: 4 }}>na den s prodejem</div>
        </div>
        <div>
          <div style={{ color: "#5C5C5C", fontSize: 12, marginBottom: 6 }}>Dny bez prodeje</div>
          <div style={{ fontSize: 18, fontWeight: 500 }}>{stats.totalDays - stats.activeDays}</div>
          <div style={{ color: "#5C5C5C", fontSize: 12, marginTop: 4 }}>z {stats.totalDays} celkem</div>
        </div>
      </div>

      {/* Chart */}
      <div style={{ width: "100%", aspectRatio: `${SALES_VB_W} / ${SALES_VB_H}`, marginTop: 28 }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SALES_VB_W} ${SALES_VB_H}`}
          width="100%"
          height="100%"
          onMouseMove={handleMove}
          onMouseEnter={() => setChartHovered(true)}
          onMouseLeave={() => { setHovered(null); setChartHovered(false); }}
        >
          <defs>
            <linearGradient id="scAreaGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FAFAFA" stopOpacity={0.26} />
              <stop offset="100%" stopColor="#FAFAFA" stopOpacity={0} />
            </linearGradient>
            <filter id="scBlur"><feGaussianBlur stdDeviation="5" /></filter>
          </defs>

          {gridFracs.map((f) => {
            const y = SALES_PLOT_BOTTOM - f * SALES_PLOT_H;
            return (
              <g key={f}>
                <line x1={SALES_PLOT_LEFT} y1={y} x2={SALES_PLOT_RIGHT} y2={y} stroke="#161616" strokeWidth={1} />
                <text x={SALES_PLOT_LEFT - 10} y={y + 4} textAnchor="end" fontSize={11} fill="#5C5C5C">
                  {f === 0 ? "0" : salesFormatCurrency(Math.round((maxVal / 1.18) * f))}
                </text>
              </g>
            );
          })}
          {labelIndices.map((i) => (
            <text key={i} x={points[i].x} y={SALES_LABEL_Y} textAnchor="middle" fontSize={11} fill="#5C5C5C">
              {salesFormatDateShort(points[i].date)}
            </text>
          ))}

          <g key={replayKey}>
            <path d={areaD} fill="url(#scAreaGradient)" className="sc-area-fade" style={{ animationDelay: `${SALES_LINE_DURATION - 400}ms` }} />

            <g className={`sc-glow-wrap ${chartHovered ? "active" : ""}`}>
              <path d={lineD} stroke="#FAFAFA" strokeWidth={7} fill="none" filter="url(#scBlur)" className="sc-glow-line" />
            </g>

            <SalesDrawPath d={lineD} replayKey={replayKey} duration={SALES_LINE_DURATION} stroke="#FAFAFA" strokeWidth={2} fill="none" />

            {points.map((p, i) => {
              const hasSale = p.revenue > 0;
              const frac = points.length > 1 ? i / (points.length - 1) : 0;
              return (
                <circle
                  key={p.date}
                  cx={p.x}
                  cy={p.y}
                  r={hasSale ? 3.2 : 2.4}
                  fill={hasSale ? "#FAFAFA" : "#1A1A1A"}
                  stroke={hasSale ? "none" : "#3A3A3A"}
                  strokeWidth={hasSale ? 0 : 1}
                  className="sc-dot"
                  style={{ animationDelay: `${frac * SALES_LINE_DURATION}ms` }}
                />
              );
            })}
          </g>

          {hp && (
            <g>
              <line x1={hp.x} y1={SALES_PLOT_TOP} x2={hp.x} y2={SALES_PLOT_BOTTOM} stroke="#2A2A2A" strokeWidth={1} strokeDasharray="3 3" />
              <circle cx={hp.x} cy={hp.y} r={5} fill="#FAFAFA" stroke="#000000" strokeWidth={2} />
              <g transform={`translate(${tipX}, ${SALES_PLOT_TOP + 6})`}>
                <rect width={tipW} height={52} rx={6} fill="#0D0D0D" stroke="#262626" />
                <text x={14} y={20} fontSize={11} fill="#8A8A8A">{salesFormatDateFull(hp.date)}</text>
                <text x={14} y={38} fontSize={15} fontWeight={500} fill={hp.revenue > 0 ? "#FAFAFA" : "#5C5C5C"}>
                  {hp.revenue > 0 ? salesFormatCurrency(hp.revenue) : "Žádný prodej"}
                </text>
              </g>
            </g>
          )}
        </svg>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 20, marginTop: 14, color: "#5C5C5C", fontSize: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <span style={{ display: "inline-block", width: 9, height: 9, background: "#FAFAFA", borderRadius: "50%" }} />
          Den s prodejem
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <span style={{ display: "inline-block", width: 9, height: 9, background: "#1A1A1A", border: "1px solid #3A3A3A", borderRadius: "50%" }} />
          Bez prodeje
        </div>
      </div>
    </div>
  );
}

function OrdersList({ orders, onRefresh }: { orders: any[]; onRefresh: () => void }) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [resendingId, setResendingId] = useState<number | null>(null);
  const [resendStatus, setResendStatus] = useState<Record<number, string>>({});

  const handleResendDownloads = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    setResendingId(id);
    setResendStatus(prev => ({ ...prev, [id]: "Odesílám..." }));
    try {
      const res = await fetch(`/api/orders/${id}/resend-downloads`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Chyba při odesílání");
      setResendStatus(prev => ({ ...prev, [id]: "✓ E-mail byl úspěšně znovu odeslán!" }));
      setTimeout(() => {
        setResendStatus(prev => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }, 4000);
    } catch (err: any) {
      setResendStatus(prev => ({ ...prev, [id]: `Chyba: ${err.message}` }));
    } finally {
      setResendingId(null);
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    if (!confirm(`Opravdu smazat objednávku #${id}?`)) return;
    await fetch(`/api/orders/${id}`, { method: "DELETE", credentials: "include" });
    onRefresh();
  };

  const handleMarkPaid = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    if (!confirm(`Označit objednávku #${id} jako zaplacenou? Zákazníkovi bude odeslán email s odkazem ke stažení a smlouvou.`)) return;
    await fetch(`/api/orders/${id}/status`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status: "completed" }),
    });
    onRefresh();
  };

  const handleCancel = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    if (!confirm(`Zrušit objednávku #${id}?`)) return;
    await fetch(`/api/orders/${id}/status`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status: "cancelled" }),
    });
    onRefresh();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      <div style={{
        display: "grid",
        gridTemplateColumns: "60px 1fr 110px 110px 120px 100px 190px",
        gap: "12px",
        padding: "8px 14px",
        fontSize: "11px",
        fontWeight: 500,
        color: "rgba(255, 255, 255, 0.35)",
        textTransform: "uppercase",
        letterSpacing: "0.06em",
        borderBottom: "1px solid rgba(255, 255, 255, 0.06)",
      }}>
        <div>ID</div>
        <div>Email / Kupující</div>
        <div>Celkem</div>
        <div>Platba</div>
        <div>Status</div>
        <div>Datum</div>
        <div style={{ textAlign: "right" }}>Akce</div>
      </div>
      {orders.map((order: any) => {
        const isPaid = order.status === "paid" || order.status === "completed";
        const items: any[] = Array.isArray(order.items) ? order.items : [];
        const beatItems = items.filter((i: any) => i.productType === "beat");
        const isExpanded = expandedId === order.id;
        return (
          <div
            key={order.id}
            style={{
              border: `1px solid ${isExpanded ? "rgba(255, 255, 255, 0.12)" : "rgba(255, 255, 255, 0.05)"}`,
              borderRadius: "12px",
              overflow: "hidden",
              background: isExpanded ? "rgba(255, 255, 255, 0.035)" : "rgba(255, 255, 255, 0.015)",
              boxShadow: isExpanded
                ? "inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 8px 32px rgba(0, 0, 0, 0.4)"
                : "0 2px 8px rgba(0, 0, 0, 0.15)",
              transition: "all 180ms cubic-bezier(0.32, 0.72, 0, 1)",
            }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "60px 1fr 110px 110px 120px 100px 190px",
                gap: "12px",
                padding: "12px 14px",
                alignItems: "center",
                cursor: "pointer",
                transition: "background 150ms ease",
              }}
              onClick={() => setExpandedId(isExpanded ? null : order.id)}
              onMouseEnter={e => {
                if (!isExpanded) (e.currentTarget as HTMLElement).style.background = "rgba(255, 255, 255, 0.03)";
              }}
              onMouseLeave={e => {
                if (!isExpanded) (e.currentTarget as HTMLElement).style.background = "transparent";
              }}
            >
              <div style={{ fontSize: "12px", fontWeight: 500, color: "rgba(255, 255, 255, 0.45)", fontFamily: "monospace" }}>#{order.id}</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: "13px", fontWeight: 500, color: "#ffffff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{order.email}</div>
                {order.buyer_legal_name && (
                  <div style={{ fontSize: "11px", color: "rgba(255, 255, 255, 0.4)", marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {order.buyer_legal_name}{order.buyer_artist_name ? ` · ${order.buyer_artist_name}` : ""}
                  </div>
                )}
              </div>
              <div style={{ fontSize: "13px", fontWeight: 600, color: "#ffffff", letterSpacing: "-0.01em" }}>{Number(order.total).toLocaleString("cs-CZ")} Kč</div>
              <div>
                <span style={{
                  fontSize: "11px",
                  fontWeight: 500,
                  padding: "3px 9px",
                  borderRadius: "9999px",
                  background: order.payment_method === "bank_transfer" ? "rgba(120, 170, 255, 0.12)" : "rgba(255, 255, 255, 0.05)",
                  color: order.payment_method === "bank_transfer" ? "#9bb8ff" : "rgba(255, 255, 255, 0.65)",
                  border: `0.5px solid ${order.payment_method === "bank_transfer" ? "rgba(120, 170, 255, 0.28)" : "rgba(255, 255, 255, 0.08)"}`,
                  whiteSpace: "nowrap",
                }}>
                  {order.payment_method === "bank_transfer" ? "převod" : (order.payment_method || "gopay")}
                </span>
              </div>
              <div>
                {(() => {
                  const s = order.status;
                  const isPaidS = s === "paid" || s === "completed";
                  const isFreeS = isPaidS && Number(order.total) === 0;
                  const isAwaitingS = s === "awaiting_payment";
                  const isCancelledS = s === "cancelled";
                  const bg = isFreeS ? "rgba(100, 180, 255, 0.10)" : isPaidS ? "rgba(36, 224, 83, 0.12)" : isAwaitingS ? "rgba(255, 179, 64, 0.12)" : isCancelledS ? "rgba(239, 68, 68, 0.10)" : "rgba(255, 255, 255, 0.05)";
                  const color = isFreeS ? "#64b4ff" : isPaidS ? "#24e053" : isAwaitingS ? "#ffb340" : isCancelledS ? "#ef4444" : "rgba(255, 255, 255, 0.6)";
                  const border = isFreeS ? "rgba(100, 180, 255, 0.25)" : isPaidS ? "rgba(36, 224, 83, 0.25)" : isAwaitingS ? "rgba(255, 179, 64, 0.3)" : isCancelledS ? "rgba(239, 68, 68, 0.25)" : "rgba(255, 255, 255, 0.08)";
                  const label = isFreeS ? "soubory odeslány" : isPaidS ? "zaplaceno" : isAwaitingS ? "čeká na ověření" : isCancelledS ? "zrušeno" : s;
                  return (
                    <span style={{
                      fontSize: "11px",
                      fontWeight: 500,
                      padding: "3px 9px",
                      borderRadius: "9999px",
                      background: bg,
                      color,
                      border: `0.5px solid ${border}`,
                      whiteSpace: "nowrap",
                    }}>
                      {label}
                    </span>
                  );
                })()}
              </div>
              <div style={{ fontSize: "12px", color: "rgba(255, 255, 255, 0.45)" }}>{new Date(order.created_at).toLocaleDateString("cs-CZ")}</div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", justifyContent: "flex-end" }}>
                <span style={{ fontSize: "12px", color: "rgba(255, 255, 255, 0.35)", display: "flex", alignItems: "center", marginRight: "4px" }}>
                  {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </span>
                {!isPaid && order.status !== "cancelled" && (
                  <button
                    onClick={(e) => handleMarkPaid(e, order.id)}
                    data-testid={`button-mark-paid-${order.id}`}
                    style={{
                      background: "rgba(36, 224, 83, 0.1)",
                      border: "0.5px solid rgba(36, 224, 83, 0.3)",
                      borderRadius: "8px",
                      color: "#24e053",
                      fontSize: "11px",
                      fontWeight: 500,
                      padding: "4px 9px",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      transition: "all 140ms ease",
                    }}
                    title="Označit jako zaplacené a odeslat email se soubory"
                  >
                    <CheckCircle2 size={12} /> Zaplaceno
                  </button>
                )}
                {order.status !== "cancelled" && (
                  <button
                    onClick={(e) => handleCancel(e, order.id)}
                    data-testid={`button-cancel-order-admin-${order.id}`}
                    style={{
                      background: "rgba(239, 68, 68, 0.08)",
                      border: "0.5px solid rgba(239, 68, 68, 0.25)",
                      borderRadius: "8px",
                      color: "#ef4444",
                      fontSize: "11px",
                      fontWeight: 500,
                      padding: "4px 9px",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                      transition: "all 140ms ease",
                    }}
                    title="Zrušit objednávku"
                  >
                    Zrušit
                  </button>
                )}
                <button
                  onClick={(e) => handleDelete(e, order.id)}
                  data-testid={`button-delete-order-${order.id}`}
                  style={{
                    background: "transparent",
                    border: "0.5px solid rgba(255, 255, 255, 0.08)",
                    borderRadius: "8px",
                    color: "rgba(255, 255, 255, 0.35)",
                    fontSize: "11px",
                    padding: "4px 9px",
                    cursor: "pointer",
                    transition: "all 140ms ease",
                  }}
                  onMouseEnter={e => {
                    (e.currentTarget as HTMLElement).style.color = "#ff6b6b";
                    (e.currentTarget as HTMLElement).style.borderColor = "rgba(255, 107, 107, 0.3)";
                    (e.currentTarget as HTMLElement).style.background = "rgba(255, 107, 107, 0.08)";
                  }}
                  onMouseLeave={e => {
                    (e.currentTarget as HTMLElement).style.color = "rgba(255, 255, 255, 0.35)";
                    (e.currentTarget as HTMLElement).style.borderColor = "rgba(255, 255, 255, 0.08)";
                    (e.currentTarget as HTMLElement).style.background = "transparent";
                  }}
                  title="Smazat objednávku"
                >
                  Smazat
                </button>
              </div>
            </div>
            {isExpanded && (
              <div style={{
                borderTop: "1px solid rgba(255, 255, 255, 0.06)",
                padding: "16px 20px 20px",
                background: "rgba(0, 0, 0, 0.2)",
              }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "16px", marginBottom: "16px" }}>
                  <div style={{ background: "rgba(255, 255, 255, 0.02)", padding: "12px 14px", borderRadius: "10px", border: "1px solid rgba(255, 255, 255, 0.04)" }}>
                    <div style={{ fontSize: "10px", fontWeight: 500, color: "rgba(255, 255, 255, 0.35)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "4px" }}>Právní jméno</div>
                    <div style={{ fontSize: "13px", color: "#ffffff" }}>{order.buyer_legal_name || <span style={{ color: "rgba(255, 255, 255, 0.25)" }}>—</span>}</div>
                  </div>
                  <div style={{ background: "rgba(255, 255, 255, 0.02)", padding: "12px 14px", borderRadius: "10px", border: "1px solid rgba(255, 255, 255, 0.04)" }}>
                    <div style={{ fontSize: "10px", fontWeight: 500, color: "rgba(255, 255, 255, 0.35)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "4px" }}>Umělecké jméno</div>
                    <div style={{ fontSize: "13px", color: "#ffffff" }}>{order.buyer_artist_name || <span style={{ color: "rgba(255, 255, 255, 0.25)" }}>—</span>}</div>
                  </div>
                  <div style={{ background: "rgba(255, 255, 255, 0.02)", padding: "12px 14px", borderRadius: "10px", border: "1px solid rgba(255, 255, 255, 0.04)" }}>
                    <div style={{ fontSize: "10px", fontWeight: 500, color: "rgba(255, 255, 255, 0.35)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "4px" }}>Adresa</div>
                    <div style={{ fontSize: "13px", color: "#ffffff" }}>{order.buyer_address || <span style={{ color: "rgba(255, 255, 255, 0.25)" }}>—</span>}</div>
                  </div>
                </div>
                <div style={{ marginBottom: "14px" }}>
                  <div style={{ fontSize: "11px", fontWeight: 500, color: "rgba(255, 255, 255, 0.4)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "8px" }}>Položky objednávky</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                  {items.map((item: any, idx: number) => (
                    <div key={idx} style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "8px 12px",
                      background: "rgba(255, 255, 255, 0.02)",
                      border: "1px solid rgba(255, 255, 255, 0.04)",
                      borderRadius: "8px",
                      gap: "12px",
                    }}>
                      <div>
                        <span style={{ fontSize: "13px", fontWeight: 500, color: "#ffffff" }}>{item.title}</span>
                        <span style={{ fontSize: "11px", color: "rgba(255, 255, 255, 0.4)", marginLeft: "8px" }}>{item.productType}</span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <span style={{ fontSize: "13px", fontWeight: 600, color: "#ffffff" }}>{Number(item.price).toLocaleString("cs-CZ")} Kč</span>
                        {(item.productType === "beat" || item.productType === "sound_kit" || item.productType === "kit") && (
                          <a
                            href={`/api/admin/orders/${order.id}/contract/${idx}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              fontSize: "11px",
                              fontWeight: 500,
                              color: "rgba(255, 255, 255, 0.75)",
                              border: "0.5px solid rgba(255, 255, 255, 0.12)",
                              borderRadius: "6px",
                              padding: "4px 10px",
                              textDecoration: "none",
                              background: "rgba(255, 255, 255, 0.06)",
                              transition: "all 140ms ease",
                            }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            Licence PDF
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                  </div>
                </div>
                {beatItems.length > 0 && !order.buyer_legal_name && (
                  <div style={{
                    fontSize: "12px",
                    color: "#ffb340",
                    background: "rgba(255, 179, 64, 0.08)",
                    border: "0.5px solid rgba(255, 179, 64, 0.25)",
                    borderRadius: "8px",
                    padding: "10px 14px",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                  }}>
                    <AlertTriangle size={14} color="#ffb340" /> Kupující nevyplnil právní jméno a adresu — smlouva bude obsahovat pouze email.
                  </div>
                )}
                <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "14px" }}>
                  <button
                    onClick={(e) => handleResendDownloads(e, order.id)}
                    disabled={resendingId === order.id}
                    style={{
                      background: "rgba(255, 255, 255, 0.06)",
                      border: "0.5px solid rgba(255, 255, 255, 0.12)",
                      borderRadius: "8px",
                      color: "rgba(255, 255, 255, 0.8)",
                      fontSize: "12px",
                      fontWeight: 500,
                      padding: "6px 14px",
                      cursor: resendingId === order.id ? "not-allowed" : "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      transition: "all 140ms ease",
                    }}
                  >
                    <Mail size={13} /> {resendingId === order.id ? "Odesílám..." : "Znovu odeslat soubory na e-mail"}
                  </button>
                  {resendStatus[order.id] && (
                    <span style={{ fontSize: "12px", color: resendStatus[order.id].startsWith("✓") ? "#24e053" : "#ff5252" }}>
                      {resendStatus[order.id]}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function OrdersTab({ orders, onRefresh }: any) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "awaiting_payment" | "paid" | "free" | "cancelled">("all");

  const allCompletedOrders = orders.filter((o: any) => o.status === "paid" || o.status === "completed");
  const paidOrders = allCompletedOrders.filter((o: any) => Number(o.total) > 0);
  const freeOrders = allCompletedOrders.filter((o: any) => Number(o.total) === 0);
  const totalRevenue = paidOrders.reduce((s: number, o: any) => s + (Number(o.total) || 0), 0);
  const avgOrder = paidOrders.length > 0 ? Math.round(totalRevenue / paidOrders.length) : 0;
  const pendingBankOrders = orders.filter((o: any) => o.status === "awaiting_payment" && o.payment_method === "bank_transfer");
  const cancelledOrders = orders.filter((o: any) => o.status === "cancelled");

  const filteredOrders = useMemo(() => {
    return orders.filter((o: any) => {
      if (statusFilter === "awaiting_payment" && (o.status !== "awaiting_payment" || o.payment_method !== "bank_transfer")) return false;
      if (statusFilter === "paid" && ((o.status !== "paid" && o.status !== "completed") || Number(o.total) === 0)) return false;
      if (statusFilter === "free" && ((o.status !== "paid" && o.status !== "completed") || Number(o.total) > 0)) return false;
      if (statusFilter === "cancelled" && o.status !== "cancelled") return false;

      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const idStr = String(o.id);
        const email = (o.email || "").toLowerCase();
        const legalName = (o.buyer_legal_name || "").toLowerCase();
        const artistName = (o.buyer_artist_name || "").toLowerCase();
        const items = Array.isArray(o.items) ? o.items.map((it: any) => (it.title || "").toLowerCase()).join(" ") : "";
        if (!idStr.includes(q) && !email.includes(q) && !legalName.includes(q) && !artistName.includes(q) && !items.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [orders, search, statusFilter]);

  const statCard = (label: string, value: string, sub?: string) => (
    <div style={{
      flex: 1,
      padding: "22px 24px",
      background: "linear-gradient(135deg, rgba(255, 255, 255, 0.035) 0%, rgba(255, 255, 255, 0.012) 100%)",
      border: "1px solid rgba(255, 255, 255, 0.07)",
      borderRadius: "16px",
      boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 8px 24px rgba(0, 0, 0, 0.25)",
      backdropFilter: "blur(12px)",
      WebkitBackdropFilter: "blur(12px)",
      textAlign: "left",
      minWidth: 0,
      transition: "all 180ms cubic-bezier(0.32, 0.72, 0, 1)",
    }}>
      <div style={{
        fontSize: "11px",
        fontWeight: 500,
        color: "rgba(255, 255, 255, 0.4)",
        textTransform: "uppercase",
        letterSpacing: "0.06em",
        marginBottom: "10px",
      }}>
        {label}
      </div>
      <div style={{
        fontSize: "30px",
        fontWeight: 600,
        color: "#ffffff",
        letterSpacing: "-0.03em",
        lineHeight: 1,
      }}>
        {value}
      </div>
      {sub && (
        <div style={{
          fontSize: "12px",
          color: "rgba(255, 255, 255, 0.35)",
          marginTop: "8px",
          letterSpacing: "0.01em",
        }}>
          {sub}
        </div>
      )}
    </div>
  );

  return (
    <div>
      {/* Summary stats */}
      <div style={{ display: "flex", gap: "14px", marginBottom: "28px" }}>
        {statCard("Celkové tržby", `${totalRevenue.toLocaleString("cs-CZ")} Kč`, `${orders.length} objednávek celkem`)}
        {statCard("Zaplaceno", `${paidOrders.length}`, `z ${orders.length} objednávek (bez stažení zdarma)`)}
        {statCard("Průměrná objednávka", avgOrder > 0 ? `${avgOrder.toLocaleString("cs-CZ")} Kč` : "—", "zaplacené objednávky")}
      </div>

      {/* Pending bank transfer alert */}
      {pendingBankOrders.length > 0 && (
        <div style={{
          marginBottom: "24px",
          border: "1px solid rgba(255, 179, 64, 0.25)",
          borderRadius: "14px",
          background: "rgba(255, 179, 64, 0.05)",
          boxShadow: "inset 0 1px 0 rgba(255, 179, 64, 0.12), 0 4px 20px rgba(0, 0, 0, 0.2)",
          padding: "18px 22px",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: pendingBankOrders.length > 0 ? "14px" : 0 }}>
            <Clock size={16} color="#ffb340" style={{ flexShrink: 0 }} />
            <span style={{ fontSize: "12px", fontWeight: 600, color: "#ffb340", letterSpacing: "0.04em", textTransform: "uppercase" }}>
              Čeká na ověření — {pendingBankOrders.length} {pendingBankOrders.length === 1 ? "bankovní převod" : pendingBankOrders.length < 5 ? "bankovní převody" : "bankovních převodů"}
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {pendingBankOrders.map((o: any) => (
              <div key={o.id} style={{
                display: "flex", alignItems: "center", gap: "12px",
                padding: "10px 14px",
                background: "rgba(0, 0, 0, 0.35)",
                borderRadius: "9px",
                border: "1px solid rgba(255, 179, 64, 0.12)",
              }}>
                <span style={{ fontSize: "11px", color: "rgba(255, 255, 255, 0.4)", fontFamily: "monospace", minWidth: 36 }}>#{o.id}</span>
                <span style={{ fontSize: "13px", fontWeight: 500, color: "#ffffff", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.email}</span>
                <span style={{ fontSize: "13px", fontWeight: 600, color: "#ffffff", marginRight: "4px" }}>{Number(o.total).toLocaleString("cs-CZ")} Kč</span>
                <span style={{ fontSize: "11px", color: "rgba(255, 255, 255, 0.4)" }}>
                  {o.created_at ? new Date(o.created_at).toLocaleDateString("cs-CZ", { day: "numeric", month: "short" }) : ""}
                </span>
                <span style={{
                  fontSize: "11px",
                  fontWeight: 500,
                  color: "#ffb340",
                  background: "rgba(255, 179, 64, 0.12)",
                  border: "0.5px solid rgba(255, 179, 64, 0.28)",
                  borderRadius: "9999px",
                  padding: "3px 9px",
                  whiteSpace: "nowrap",
                }}>
                  převod · čeká
                </span>
              </div>
            ))}
          </div>
          <div style={{ marginTop: "12px", fontSize: "12px", color: "rgba(255, 255, 255, 0.4)" }}>
            Ověř přijetí plateb v internetovém bankovnictví a potvrď je v seznamu objednávek níže.
          </div>
        </div>
      )}

      {/* Chart */}
      <SalesChart orders={orders} />

      {/* Search and Filters toolbar (Apple Segmented Control + Search) */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "14px", margin: "28px 0 18px", flexWrap: "wrap" }}>
        <div style={{
          display: "flex",
          gap: "2px",
          padding: "3px",
          background: "rgba(255, 255, 255, 0.05)",
          border: "1px solid rgba(255, 255, 255, 0.07)",
          borderRadius: "10px",
          boxShadow: "inset 0 1px 2px rgba(0, 0, 0, 0.3)",
          flexWrap: "wrap",
        }}>
          {[
            { id: "all", label: `Vše (${orders.length})` },
            { id: "awaiting_payment", label: `Čeká na převod (${pendingBankOrders.length})` },
            { id: "paid", label: `Zaplaceno (${paidOrders.length})` },
            { id: "free", label: `Zdarma (${freeOrders.length})` },
            { id: "cancelled", label: `Zrušeno (${cancelledOrders.length})` },
          ].map((item) => {
            const active = statusFilter === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setStatusFilter(item.id as any)}
                style={{
                  padding: "6px 14px",
                  fontSize: "12px",
                  border: "none",
                  borderRadius: "8px",
                  cursor: "pointer",
                  fontFamily: "inherit",
                  fontWeight: active ? 500 : 400,
                  background: active ? "rgba(255, 255, 255, 0.12)" : "transparent",
                  color: active ? "#ffffff" : "rgba(255, 255, 255, 0.45)",
                  boxShadow: active ? "0 1px 3px rgba(0, 0, 0, 0.3), inset 0 0.5px 0 rgba(255, 255, 255, 0.18)" : "none",
                  transition: "all 160ms cubic-bezier(0.32, 0.72, 0, 1)",
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div style={{ position: "relative", minWidth: "280px" }}>
          <Search size={14} color="rgba(255, 255, 255, 0.35)" style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Hledat e-mail, jméno, #ID..."
            style={{
              width: "100%",
              padding: "8px 12px 8px 34px",
              background: "rgba(255, 255, 255, 0.05)",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              borderRadius: "10px",
              color: "#ffffff",
              fontSize: "12px",
              outline: "none",
              boxSizing: "border-box",
              transition: "all 160ms ease",
              boxShadow: "inset 0 1px 2px rgba(0, 0, 0, 0.2)",
            }}
            onFocus={e => {
              e.currentTarget.style.background = "rgba(255, 255, 255, 0.08)";
              e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.2)";
              e.currentTarget.style.boxShadow = "0 0 0 3px rgba(255, 255, 255, 0.06), inset 0 1px 2px rgba(0, 0, 0, 0.2)";
            }}
            onBlur={e => {
              e.currentTarget.style.background = "rgba(255, 255, 255, 0.05)";
              e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.08)";
              e.currentTarget.style.boxShadow = "inset 0 1px 2px rgba(0, 0, 0, 0.2)";
            }}
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              style={{
                position: "absolute",
                right: "10px",
                top: "50%",
                transform: "translateY(-50%)",
                background: "rgba(255, 255, 255, 0.1)",
                border: "none",
                borderRadius: "9999px",
                width: "16px",
                height: "16px",
                color: "rgba(255, 255, 255, 0.6)",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: 0,
              }}
            >
              <X size={10} />
            </button>
          )}
        </div>
      </div>

      {/* Orders list */}
      {filteredOrders.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px", color: "#444", fontSize: "13px" }}>
          {search || statusFilter !== "all" ? "Žádné objednávky neodpovídají zadanému filtru." : "Žádné objednávky"}
        </div>
      ) : (
        <OrdersList orders={filteredOrders} onRefresh={onRefresh} />
      )}
    </div>
  );
}

const DEFAULT_CONTRACT_TEMPLATE = `SMLUVNÍ STRANY
Tato neexkluzivní licenční smlouva k hudebnímu dílu (dále jen „Smlouva") se uzavírá dne {{DATUM}} (dále jen „Den účinnosti") mezi těmito smluvními stranami:

Poskytovatel licence: Vojtěch Vojkovský, uměleckým jménem VOODOO808, s bydlištěm Bedovická 193, 503 46 Třebechovice pod Orebem, Česká republika, e-mail: info@voodoo808.com (dále jen „Poskytovatel").

Nabyvatel licence: {{PRAVNI_JMENO}}, uměleckým jménem {{UMELECKE_JMENO}}, kontaktní údaj/adresa: {{ADRESA}} (dále jen „Nabyvatel").

Tato Smlouva se řídí zákonem č. 89/2012 Sb., občanský zákoník (zejména § 2358 a násl. – licenční smlouva), a zákonem č. 121/2000 Sb., o právu autorském a právech souvisejících s právem autorským (autorský zákon).

1. PŘEDMĚT SMLOUVY
Poskytovatel prohlašuje a zaručuje, že je výlučným autorem a nositelem majetkových autorských práv k původnímu hudebnímu dílu a zvukovému záznamu s názvem „{{BEAT_NAZEV}}" (dále jen „Beat" nebo „Dílo"), a má plné oprávnění udělit licenci specifikovanou v této Smlouvě.

2. UDĚLENÍ NEEXKLUZIVNÍ LICENCE
Poskytovatel uděluje Nabyvateli nevýhradní (neexkluzivní), nepřevoditelnou celosvětovou licenci k zaznamenání vokálního či textového projevu synchronizovaného s Beatem za účelem vytvoření jedné (1) odvozené zvukové nahrávky (dále jen „Nová píseň"), za podmínek stanovených níže.

3. STREAMOVÁNÍ A SPOTIFY LIMIT (<100 000 POSLUCHAČŮ)
• Nabyvatel je oprávněn šířit Novou píseň prostřednictvím digitálních streamovacích služeb (zejména Spotify, Apple Music, Tidal, Amazon Music, YouTube Music, Deezer).
• Tato licence je výslovně určena a omezena pro umělecký profil s méně než 100 000 měsíčními posluchači na Spotify (Monthly Listeners) nebo do kumulativního limitu 100 000 streamů napříč všemi platformami.
• Při překročení 100 000 měsíčních posluchačů na Spotify nebo 100 000 streamů je Nabyvatel povinen kontaktovat Poskytovatele za účelem sjednání rozšířené (Unlimited) nebo exkluzivní licence. Šíření nad rámec tohoto limitu bez rozšířené licence zakládá porušení autorských práv.

4. ROZMNOŽOVÁNÍ A DISTRIBUCE FYZICKÝCH NOSIČŮ
Nabyvatel je oprávněn vyrobit a distribuovat nejvýše 3 000 kusů fyzických nosičů (CD, vinyl, kazety) a digitálních stažení (downloadů) Nové písně.

5. VIDEO A SYNCHRONIZACE
• Nabyvateli se uděluje synchronizační právo pro jedno (1) hudební video na online video platformách (YouTube, Vimeo, TikTok, Instagram) do maximálního limitu 100 000 zhlédnutí.
• Užití v televizním vysílání, celovečerním filmu nebo komerčních videohrách vyžaduje samostatnou synchronizační smlouvu.

6. ZÁKAZ REGISTRACE DO CONTENT ID A AUDIO FINGERPRINTINGU
Nabyvatel se výslovně zavazuje, že nezaregistruje ani neumožní třetím stranám (včetně digitálních distributorů jako DistroKid, TuneCore, CDBaby, Songtrust apod.) zaregistrovat Novou píseň ani Beat do systému YouTube Content ID, Meta Rights Manager ani do jiných automatizovaných systémů rozpoznávání zvuku (audio fingerprinting). Beat je poskytován neexkluzivně; registrace by způsobila neoprávněné blokování a demonetizaci Poskytovatele a ostatních držitelů licence. Porušení tohoto zákazu zakládá právo Poskytovatele na okamžité odstoupení od smlouvy a náhradu škody.

7. VEŘEJNÉ PROVOZOVÁNÍ A VYSTOUPENÍ
Nabyvatel je oprávněn veřejně provozovat Novou píseň na živých vystoupeních a koncertech s celkovým hrubým příjmem z vystoupení nepřesahujícím ekvivalent 2 000 USD.

8. AUTORSKÝ PODÍL, OSA A NAKLADATELSKÁ PRÁVA
Ohledně hudební kompozice Nové písně smluvní strany sjednávají standardní hudební dělení:
• Hudba / Beat (Poskytovatel): 50 % autorského podílu (Writer's Share) a 50 % nakladatelského podílu (Publisher's Share).
• Text / Vokál (Nabyvatel): 50 % autorského podílu (Writer's Share) a 50 % nakladatelského podílu (Publisher's Share).
• Při registraci Nové písně u organizací kolektivní správy práv (OSA, BMI, ASCAP, SOZA apod.) je Nabyvatel povinen uvést Poskytovatele (Vojtěch Vojkovský / VOODOO808) jako autora hudby s podílem 50 %.
• Příjmy z masteru (streamy a prodeje nahrávky) v povoleném limitu náleží v plné výši Nabyvateli.

9. UVEDENÍ AUTORSTVÍ
V souladu s § 11 odst. 2 autorského zákona je Nabyvatel povinen uvádět autorství Poskytovatele:
• V názvu skladby a metadatech: „[Název skladby] (Prod. VOODOO808)“ nebo „Prod. by VOODOO808“.
• V metadatech streamovacích platforem a na obalu: Producent: VOODOO808.

10. ODMĚNA ZA LICENCI A PŘEDÁNÍ DÍLA
Jako protiplnění za udělení licence se Nabyvatel zavazuje uhradit jednorázovou odměnu ve výši {{CENA}}, jejíž přijetí Poskytovatel tímto potvrzuje. Poskytovatel předá Beat v audio formátu vysoké kvality elektronicky na e-mail sdělený Nabyvatelem.

11. ZÁRUKY A PŮVODNOST
Poskytovatel zaručuje, že Beat je původním hudebním dílem vytvořeným Poskytovatelem a neporušuje autorská práva třetích osob. Nabyvatel zaručuje, že jím doplněný text, vokály a další prvky jsou původní a nezasahují do práv třetích osob.

12. NEPŘEVODITELNOST A VÝHRADA PRÁV
Tato licence je nepřevoditelná na třetí osoby bez předchozího písemného souhlasu Poskytovatele (§ 2375 občanského zákoníku). Poskytovatel si vyhrazuje veškerá práva výslovně neudělená a zůstává výlučným vlastníkem Beatu s právem pokračovat v neexkluzivním licencování Beatu dalším zájemcům.

13. ROZHODNÉ PRÁVO A ŘEŠENÍ SPORŮ
Tato Smlouva se řídí právním řádem České republiky, zejména zákonem č. 89/2012 Sb., občanský zákoník, a zákonem č. 121/2000 Sb., autorský zákon. Spory budou řešeny přednostně smírnou cestou, případně věcně a místně příslušnými soudy České republiky.

14. ELEKTRONICKÉ UZAVŘENÍ A PLATNOST SMLOUVY
Dle § 562 zákona č. 89/2012 Sb., občanský zákoník, a evropské směrnice 2000/31/ES nabývá tato Smlouva platnosti a účinnosti okamžikem uhrazení licence a jejího elektronického vystavení Poskytovatelem. K platnosti smlouvy není vyžadován vlastnoruční listinný podpis.`;

const PLACEHOLDER_GUIDE = [
  { ph: "{{DATUM}}", desc: "Datum uzavření smlouvy (automaticky)" },
  { ph: "{{PRAVNI_JMENO}}", desc: "Právní jméno kupujícího" },
  { ph: "{{UMELECKE_JMENO}}", desc: "Umělecké jméno kupujícího" },
  { ph: "{{ADRESA}}", desc: "Adresa kupujícího" },
  { ph: "{{BEAT_NAZEV}}", desc: "Název beatu nebo sound kitu z objednávky" },
  { ph: "{{CENA}}", desc: "Cena licence (automaticky)" },
];


// ─── Generate License Modal ──────────────────────────────────────────────────

interface GeneratedLicenseEntry {
  id: string;
  legalName: string;
  artistName: string;
  email: string;
  beatTitle: string;
  licenseId: number;
  licenseName: string;
  language: string;
  price: number;
  generatedAt: string;
}

interface GenerateLicenseModalProps {
  license: LicenseType;
  isOpen: boolean;
  onClose: () => void;
}

function GenerateLicenseModal({ license, isOpen, onClose }: GenerateLicenseModalProps) {
  const [form, setForm] = useState({ legalName: "", artistName: "", email: "", beatTitle: "", language: "cs" });
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<GeneratedLicenseEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const fetchHistory = async () => {
    setHistoryLoading(true);
    try {
      const res = await fetch("/api/admin/contracts/history", { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        // Filter history to this license type
        setHistory(Array.isArray(data) ? data.filter((h: GeneratedLicenseEntry) => h.licenseId === license.id) : []);
      }
    } catch { /* silent */ }
    setHistoryLoading(false);
  };

  useEffect(() => {
    if (isOpen) {
      fetchHistory();
      setError(null);
      setSuccessMsg(null);
    }
  }, [isOpen, license.id]);

  const handleGenerate = async () => {
    if (!form.legalName.trim() || !form.artistName.trim() || !form.email.trim() || !form.beatTitle.trim()) {
      setError("Vyplňte všechna povinná pole.");
      return;
    }
    setError(null);
    setGenerating(true);
    try {
      const res = await fetch("/api/admin/contracts/generate-custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          legalName: form.legalName.trim(),
          artistName: form.artistName.trim(),
          email: form.email.trim(),
          beatTitle: form.beatTitle.trim(),
          licenseId: license.id,
          language: form.language,
          fallbackTemplate: license.contract_template,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Chyba při generování licence");
      }
      // Download the PDF
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeArtist = form.artistName.replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 40);
      const safeBeat = form.beatTitle.replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 40);
      a.download = `Licence_${safeArtist}_${safeBeat}_${form.language.toUpperCase()}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setSuccessMsg(`✓ Licence vygenerována pro ${form.artistName}`);
      // Refresh history
      await fetchHistory();
    } catch (err: any) {
      setError(err.message || "Chyba při generování");
    } finally {
      setGenerating(false);
    }
  };

  if (!isOpen) return null;

  const inputStyle: React.CSSProperties = {
    width: "100%",
    background: "rgba(255,255,255,0.06)",
    border: "1px solid rgba(255,255,255,0.12)",
    borderRadius: "10px",
    color: "#ffffff",
    padding: "10px 14px",
    fontSize: "13px",
    fontFamily: "inherit",
    outline: "none",
    boxSizing: "border-box",
    transition: "border-color 150ms ease",
  };
  const labelStyle: React.CSSProperties = {
    display: "block",
    fontSize: "11px",
    fontWeight: 600,
    color: "rgba(255,255,255,0.45)",
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    marginBottom: "6px",
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString("cs-CZ", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0,
        background: "rgba(0,0,0,0.88)",
        backdropFilter: "blur(20px)",
        WebkitBackdropFilter: "blur(20px)",
        zIndex: 99999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
        animation: "genModalBgFade 0.2s ease-out",
      }}
    >
      <style>{`
        @keyframes genModalBgFade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes genModalSlideUp { from { opacity: 0; transform: translateY(20px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }
        .gen-input:focus { border-color: rgba(255,255,255,0.35) !important; background: rgba(255,255,255,0.09) !important; }
        .gen-lang-btn { transition: all 150ms ease; cursor: pointer; }
        .gen-lang-btn:hover { background: rgba(255,255,255,0.1) !important; }
        .gen-history-row:hover { background: rgba(255,255,255,0.04) !important; }
      `}</style>
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: "#0d0d0d",
          border: "1px solid rgba(255,255,255,0.1)",
          borderRadius: "20px",
          width: "min(100%, 680px)",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 32px 80px rgba(0,0,0,0.8), inset 0 1px 0 rgba(255,255,255,0.08)",
          animation: "genModalSlideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div style={{
          display: "flex", alignItems: "center", gap: "14px",
          padding: "20px 24px",
          borderBottom: "1px solid rgba(255,255,255,0.07)",
          flexShrink: 0,
        }}>
          <div style={{
            width: "36px", height: "36px", borderRadius: "10px",
            background: "linear-gradient(135deg, rgba(255,255,255,0.15), rgba(255,255,255,0.04))",
            border: "1px solid rgba(255,255,255,0.12)",
            display: "flex", alignItems: "center", justifyContent: "center",
            flexShrink: 0,
          }}>
            <FileText size={16} style={{ color: "#ffffff" }} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: "15px", fontWeight: 700, color: "#ffffff", letterSpacing: "-0.02em" }}>
              Generovat licenci
            </div>
            <div style={{ fontSize: "12px", color: "rgba(255,255,255,0.4)", marginTop: "2px" }}>
              {license.name} · {Number(license.price).toLocaleString("cs-CZ")} CZK
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: "8px", padding: "6px 10px", color: "rgba(255,255,255,0.6)",
              cursor: "pointer", fontSize: "16px", lineHeight: 1,
              transition: "all 150ms ease",
            }}
          >×</button>
        </div>

        {/* Body */}
        <div style={{ overflowY: "auto", flex: 1 }}>
          {/* Form section */}
          <div style={{ padding: "24px 24px 0" }}>
            <div style={{ fontSize: "11px", fontWeight: 600, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "16px" }}>
              Údaje zákazníka
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
              <div>
                <label style={labelStyle}>Právní jméno *</label>
                <input
                  className="gen-input"
                  style={inputStyle}
                  placeholder="Jan Novák"
                  value={form.legalName}
                  onChange={e => setForm({ ...form, legalName: e.target.value })}
                />
              </div>
              <div>
                <label style={labelStyle}>Umělecké jméno *</label>
                <input
                  className="gen-input"
                  style={inputStyle}
                  placeholder="YourArtistName"
                  value={form.artistName}
                  onChange={e => setForm({ ...form, artistName: e.target.value })}
                />
              </div>
              <div>
                <label style={labelStyle}>E-mail *</label>
                <input
                  className="gen-input"
                  type="email"
                  style={inputStyle}
                  placeholder="artist@email.com"
                  value={form.email}
                  onChange={e => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div>
                <label style={labelStyle}>Název beatu / díla *</label>
                <input
                  className="gen-input"
                  style={inputStyle}
                  placeholder="Název díla"
                  value={form.beatTitle}
                  onChange={e => setForm({ ...form, beatTitle: e.target.value })}
                />
              </div>
            </div>

            {/* Language selector */}
            <div style={{ marginTop: "16px" }}>
              <label style={labelStyle}>Jazyk smlouvy</label>
              <div style={{ display: "flex", gap: "8px" }}>
                {[
                  { value: "cs", label: "🇨🇿 Česky", sublabel: "Czech" },
                  { value: "en", label: "🇬🇧 English", sublabel: "Anglicky" },
                ].map(opt => (
                  <button
                    key={opt.value}
                    className="gen-lang-btn"
                    onClick={() => setForm({ ...form, language: opt.value })}
                    style={{
                      padding: "10px 18px",
                      borderRadius: "10px",
                      border: form.language === opt.value
                        ? "1px solid rgba(255,255,255,0.35)"
                        : "1px solid rgba(255,255,255,0.1)",
                      background: form.language === opt.value
                        ? "rgba(255,255,255,0.12)"
                        : "rgba(255,255,255,0.04)",
                      color: form.language === opt.value ? "#ffffff" : "rgba(255,255,255,0.55)",
                      fontSize: "13px",
                      fontWeight: form.language === opt.value ? 600 : 400,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: "2px",
                      minWidth: "110px",
                    }}
                  >
                    <span>{opt.label}</span>
                    <span style={{ fontSize: "10px", opacity: 0.6 }}>{opt.sublabel}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Error / Success */}
            {error && (
              <div style={{
                marginTop: "14px", padding: "10px 14px",
                background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)",
                borderRadius: "10px", color: "#ff6b6b", fontSize: "13px",
              }}>
                {error}
              </div>
            )}
            {successMsg && (
              <div style={{
                marginTop: "14px", padding: "10px 14px",
                background: "rgba(36,224,83,0.08)", border: "1px solid rgba(36,224,83,0.2)",
                borderRadius: "10px", color: "#24e053", fontSize: "13px",
              }}>
                {successMsg}
              </div>
            )}

            {/* Generate button */}
            <button
              onClick={handleGenerate}
              disabled={generating}
              style={{
                marginTop: "20px",
                width: "100%",
                padding: "13px",
                background: generating ? "rgba(255,255,255,0.08)" : "linear-gradient(135deg, #ffffff 0%, #d0d0d0 100%)",
                color: generating ? "rgba(255,255,255,0.4)" : "#000000",
                border: "none",
                borderRadius: "12px",
                fontSize: "14px",
                fontWeight: 700,
                cursor: generating ? "not-allowed" : "pointer",
                letterSpacing: "-0.01em",
                transition: "all 200ms ease",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                boxShadow: generating ? "none" : "0 4px 20px rgba(255,255,255,0.15)",
              }}
            >
              {generating ? (
                <>
                  <div style={{ width: "14px", height: "14px", borderRadius: "50%", border: "2px solid rgba(255,255,255,0.3)", borderTopColor: "#fff", animation: "spin 0.8s linear infinite" }} />
                  Generuji PDF...
                </>
              ) : (
                <>
                  <FileText size={15} />
                  Vygenerovat a stáhnout licenci ({form.language === "en" ? "EN" : "CZ"})
                </>
              )}
            </button>
          </div>

          {/* History section */}
          <div style={{ padding: "24px 24px 24px", marginTop: "8px" }}>
            <div style={{
              borderTop: "1px solid rgba(255,255,255,0.07)",
              paddingTop: "20px",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "14px" }}>
                <div style={{ fontSize: "11px", fontWeight: 600, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                  Historie vygenerovaných licencí
                </div>
                <div style={{ fontSize: "11px", color: "rgba(255,255,255,0.2)", fontWeight: 400 }}>
                  ({history.length} pro tuto licenci)
                </div>
              </div>

              {historyLoading ? (
                <div style={{ textAlign: "center", padding: "20px", color: "rgba(255,255,255,0.25)", fontSize: "12px" }}>
                  Načítám historii...
                </div>
              ) : history.length === 0 ? (
                <div style={{
                  textAlign: "center", padding: "24px",
                  background: "rgba(255,255,255,0.02)",
                  border: "1px dashed rgba(255,255,255,0.08)",
                  borderRadius: "12px",
                  color: "rgba(255,255,255,0.25)", fontSize: "13px",
                }}>
                  Zatím žádné vygenerované licence pro tento typ
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxHeight: "260px", overflowY: "auto" }}>
                  {history.map(entry => (
                    <div
                      key={entry.id}
                      className="gen-history-row"
                      style={{
                        padding: "10px 14px",
                        background: "rgba(255,255,255,0.025)",
                        border: "1px solid rgba(255,255,255,0.06)",
                        borderRadius: "10px",
                        display: "grid",
                        gridTemplateColumns: "1fr auto",
                        gap: "8px",
                        alignItems: "center",
                        transition: "background 150ms ease",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: "13px", fontWeight: 600, color: "#ffffff", marginBottom: "3px" }}>
                          {entry.artistName}
                          <span style={{ fontWeight: 400, color: "rgba(255,255,255,0.4)", marginLeft: "8px", fontSize: "12px" }}>
                            ({entry.legalName})
                          </span>
                        </div>
                        <div style={{ fontSize: "11px", color: "rgba(255,255,255,0.35)" }}>
                          {entry.beatTitle} · {entry.email}
                        </div>
                      </div>
                      <div style={{ textAlign: "right", flexShrink: 0 }}>
                        <div style={{
                          fontSize: "10px",
                          fontWeight: 600,
                          padding: "2px 8px",
                          borderRadius: "9999px",
                          background: entry.language === "en" ? "rgba(59,130,246,0.15)" : "rgba(255,255,255,0.06)",
                          color: entry.language === "en" ? "#60a5fa" : "rgba(255,255,255,0.5)",
                          border: `0.5px solid ${entry.language === "en" ? "rgba(59,130,246,0.3)" : "rgba(255,255,255,0.1)"}`,
                          marginBottom: "4px",
                          display: "inline-block",
                        }}>
                          {entry.language.toUpperCase()}
                        </div>
                        <div style={{ fontSize: "10px", color: "rgba(255,255,255,0.25)", display: "block" }}>
                          {formatDate(entry.generatedAt)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function LicensesTab({ licenses, onRefresh }: any) {
  const emptyForm = { name: "", description: "", price: 0, file_types: [] as string[], terms_text: "", is_negotiable: false, is_active: true, contract_template: DEFAULT_CONTRACT_TEMPLATE };
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState(emptyForm);
  const [editId, setEditId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<any>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [generateModalLicense, setGenerateModalLicense] = useState<LicenseType | null>(null);

  const fieldStyle: React.CSSProperties = {
    width: "100%",
    background: "rgba(255, 255, 255, 0.05)",
    border: "1px solid rgba(255, 255, 255, 0.08)",
    color: "#ffffff",
    padding: "9px 12px",
    fontSize: "13px",
    borderRadius: "10px",
    fontFamily: "inherit",
    boxSizing: "border-box",
    outline: "none",
    boxShadow: "inset 0 1px 2px rgba(0, 0, 0, 0.2)",
    transition: "all 140ms ease",
  };
  const labelStyle: React.CSSProperties = {
    display: "block",
    fontSize: "11px",
    fontWeight: 500,
    color: "rgba(255, 255, 255, 0.4)",
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    marginBottom: "6px",
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await fetch("/api/admin/licenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: createForm.name,
          description: createForm.description,
          price: createForm.price,
          fileTypes: createForm.file_types,
          termsText: createForm.terms_text,
          isNegotiable: createForm.is_negotiable,
          isActive: createForm.is_active,
          contractTemplate: createForm.contract_template,
        }),
      });
      setShowCreate(false);
      setCreateForm(emptyForm);
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (license: LicenseType) => {
    setEditId(license.id);
    setEditForm({
      name: license.name,
      description: license.description || "",
      price: license.price,
      file_types: license.file_types || [],
      terms_text: license.terms_text || "",
      is_negotiable: license.is_negotiable,
      is_active: license.is_active,
      contract_template: license.contract_template || DEFAULT_CONTRACT_TEMPLATE,
    });
  };

  const handleSaveEdit = async (id: number) => {
    setSaving(true);
    try {
      await fetch(`/api/admin/licenses/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: editForm.name,
          description: editForm.description,
          price: editForm.price,
          fileTypes: editForm.file_types,
          termsText: editForm.terms_text,
          isNegotiable: editForm.is_negotiable,
          isActive: editForm.is_active,
          contractTemplate: editForm.contract_template,
        }),
      });
      setEditId(null);
      setEditForm(null);
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Opravdu smazat tuto licenci?")) return;
    await fetch(`/api/admin/licenses/${id}`, { method: "DELETE", credentials: "include" });
    onRefresh();
  };

  const previewContract = async (template: string) => {
    try {
      const res = await fetch("/api/admin/contracts/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ template }),
      });
      const html = await res.text();
      setPreviewHtml(html);
    } catch {
      setPreviewHtml("<p style='padding:40px;color:#666'>Chyba při načítání náhledu.</p>");
    }
  };

  const renderContractForm = (form: any, setForm: (f: any) => void) => (
    <div style={{ marginTop: "24px", borderTop: "1px solid rgba(255, 255, 255, 0.06)", paddingTop: "18px" }}>
      <div style={{ fontSize: "11px", fontWeight: 500, color: "rgba(255, 255, 255, 0.4)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "10px" }}>Šablona smlouvy</div>
      <div style={{ marginBottom: "14px", padding: "14px", background: "rgba(0, 0, 0, 0.3)", border: "1px solid rgba(255, 255, 255, 0.06)", borderRadius: "10px" }}>
        <div style={{ fontSize: "11px", color: "rgba(255, 255, 255, 0.45)", marginBottom: "8px" }}>Dostupné proměnné (automaticky doplněny při nákupu):</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
          {PLACEHOLDER_GUIDE.map(({ ph, desc }) => (
            <div key={ph} style={{ fontSize: "11px", background: "rgba(255, 255, 255, 0.04)", border: "0.5px solid rgba(255, 255, 255, 0.08)", borderRadius: "6px", padding: "3px 8px" }} title={desc}>
              <span style={{ color: "#ffffff", fontFamily: "monospace" }}>{ph}</span>
              <span style={{ color: "rgba(255, 255, 255, 0.4)", marginLeft: "6px" }}>{desc}</span>
            </div>
          ))}
        </div>
      </div>
      <textarea
        value={form.contract_template || ""}
        onChange={(e) => setForm({ ...form, contract_template: e.target.value })}
        style={{ ...fieldStyle, minHeight: "320px", resize: "vertical", fontFamily: "monospace", fontSize: "12px", lineHeight: "1.6" }}
        placeholder="Vložte text smlouvy s proměnnými jako {{DATUM}}, {{PRAVNI_JMENO}} atd."
      />
      <div style={{ display: "flex", gap: "8px", marginTop: "12px" }}>
        <button type="button" style={{
          background: "rgba(255, 255, 255, 0.06)",
          border: "0.5px solid rgba(255, 255, 255, 0.12)",
          borderRadius: "8px",
          color: "rgba(255, 255, 255, 0.8)",
          fontSize: "12px",
          fontWeight: 500,
          padding: "6px 14px",
          cursor: "pointer",
          transition: "all 140ms ease",
        }}
          onClick={() => setForm({ ...form, contract_template: DEFAULT_CONTRACT_TEMPLATE })}>
          Načíst výchozí šablonu
        </button>
        <button type="button" style={{
          background: "rgba(255, 255, 255, 0.06)",
          border: "0.5px solid rgba(255, 255, 255, 0.12)",
          borderRadius: "8px",
          color: "rgba(255, 255, 255, 0.8)",
          fontSize: "12px",
          fontWeight: 500,
          padding: "6px 14px",
          cursor: "pointer",
          transition: "all 140ms ease",
        }}
          onClick={() => previewContract(form.contract_template || DEFAULT_CONTRACT_TEMPLATE)}>
          Náhled smlouvy
        </button>
      </div>
    </div>
  );

  return (
    <div>
      {previewHtml && (
        <div
          onClick={() => setPreviewHtml(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0, 0, 0, 0.82)", backdropFilter: "blur(20px)", WebkitBackdropFilter: "blur(20px)", zIndex: DESIGN_SYSTEM.zIndex.modal, display: "flex", flexDirection: "column", alignItems: "center", overflowY: "auto", padding: "24px 16px 48px" }}
        >
          {/* Toolbar */}
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", maxWidth: "794px", marginBottom: "16px", flexShrink: 0 }}
          >
            <span style={{ fontWeight: "600", color: "#ffffff", fontSize: "14px", letterSpacing: "-0.01em" }}>Náhled smlouvy (vzorová data)</span>
            <button onClick={() => setPreviewHtml(null)} style={{ background: "rgba(255, 255, 255, 0.1)", border: "0.5px solid rgba(255, 255, 255, 0.15)", borderRadius: "8px", fontSize: "12px", fontWeight: 500, cursor: "pointer", color: "#ffffff", padding: "6px 14px", transition: "all 140ms ease" }}>Zavřít ×</button>
          </div>
          {/* A4 paper */}
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "794px",
              minHeight: "1123px",
              background: "#ffffff",
              boxShadow: "0 12px 48px rgba(0, 0, 0, 0.7)",
              borderRadius: "8px",
              overflow: "hidden",
              flexShrink: 0,
            }}
          >
            <iframe
              srcDoc={previewHtml}
              style={{ width: "100%", height: "1123px", border: "none", display: "block" }}
              title="Náhled smlouvy"
            />
          </div>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
        <div style={{ fontSize: "13px", color: "rgba(255, 255, 255, 0.45)" }}>Celkem licencí: {licenses.length}</div>
        <button
          onClick={() => { setShowCreate(!showCreate); setEditId(null); }}
          data-testid="button-add-license"
          style={{
            background: showCreate ? "rgba(255, 255, 255, 0.08)" : "#ffffff",
            color: showCreate ? "#ffffff" : "#000000",
            border: showCreate ? "1px solid rgba(255, 255, 255, 0.12)" : "none",
            borderRadius: "9px",
            padding: "8px 16px",
            fontSize: "13px",
            fontWeight: 500,
            cursor: "pointer",
            boxShadow: showCreate ? "none" : "0 1px 3px rgba(0, 0, 0, 0.2)",
            transition: "all 140ms ease",
          }}
        >
          {showCreate ? "Zrušit" : "+ Přidat licenci"}
        </button>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} style={{
          marginBottom: "28px",
          padding: "20px",
          border: "1px solid rgba(255, 255, 255, 0.08)",
          borderRadius: "16px",
          background: "linear-gradient(135deg, rgba(255, 255, 255, 0.035) 0%, rgba(255, 255, 255, 0.012) 100%)",
          boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 8px 32px rgba(0, 0, 0, 0.35)",
        }}>
          <div style={{ fontSize: "14px", fontWeight: 600, color: "#ffffff", letterSpacing: "-0.01em", marginBottom: "18px" }}>Nová licence</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
            <div>
              <label style={labelStyle}>Název *</label>
              <input value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} required style={fieldStyle} placeholder="např. Exkluzivní licence" />
            </div>
            <div>
              <label style={labelStyle}>Cena (CZK) *</label>
              <input type="number" value={createForm.price} onChange={(e) => setCreateForm({ ...createForm, price: Number(e.target.value) })} style={fieldStyle} />
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <label style={labelStyle}>Popis</label>
              <textarea value={createForm.description} onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })} style={{ ...fieldStyle, minHeight: "64px" }} />
            </div>
            <div>
              <label style={labelStyle}>Typy souborů (oddělte čárkou)</label>
              <input value={(createForm.file_types || []).join(", ")} onChange={(e) => setCreateForm({ ...createForm, file_types: e.target.value.split(",").map(s => s.trim()).filter(Boolean) })} style={fieldStyle} placeholder="WAV, MP3, Stems" />
            </div>
            <div style={{ display: "flex", gap: "16px", alignItems: "center" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "rgba(255, 255, 255, 0.8)", cursor: "pointer" }}>
                <input type="checkbox" checked={createForm.is_active} onChange={(e) => setCreateForm({ ...createForm, is_active: e.target.checked })} style={{ accentColor: "#ffffff" }} /> Aktivní
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "rgba(255, 255, 255, 0.8)", cursor: "pointer" }}>
                <input type="checkbox" checked={createForm.is_negotiable} onChange={(e) => setCreateForm({ ...createForm, is_negotiable: e.target.checked })} style={{ accentColor: "#ffffff" }} /> Na vyžádání
              </label>
            </div>
          </div>
          {renderContractForm(createForm, setCreateForm)}
          <div style={{ display: "flex", gap: "10px", marginTop: "24px" }}>
            <button type="submit" disabled={saving} style={{
              background: "#ffffff",
              color: "#000000",
              border: "none",
              borderRadius: "9px",
              padding: "8px 18px",
              fontSize: "13px",
              fontWeight: 500,
              cursor: "pointer",
              boxShadow: "0 1px 3px rgba(0, 0, 0, 0.2)",
            }}>
              {saving ? "Ukládám..." : "Uložit licenci"}
            </button>
            <button type="button" onClick={() => setShowCreate(false)} style={{
              background: "rgba(255, 255, 255, 0.06)",
              border: "0.5px solid rgba(255, 255, 255, 0.12)",
              borderRadius: "9px",
              color: "rgba(255, 255, 255, 0.7)",
              padding: "8px 16px",
              fontSize: "13px",
              cursor: "pointer",
            }}>
              Zrušit
            </button>
          </div>
        </form>
      )}

      {licenses.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px", color: "rgba(255, 255, 255, 0.3)" }}>Žádné licence. Přidejte první licenci tlačítkem výše.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {licenses.map((license: LicenseType) => (
            <div key={license.id} style={{
              border: `1px solid ${expandedId === license.id ? "rgba(255, 255, 255, 0.12)" : "rgba(255, 255, 255, 0.05)"}`,
              borderRadius: "14px",
              overflow: "hidden",
              background: expandedId === license.id ? "rgba(255, 255, 255, 0.035)" : "rgba(255, 255, 255, 0.015)",
              boxShadow: expandedId === license.id ? "inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 8px 32px rgba(0, 0, 0, 0.4)" : "0 2px 8px rgba(0, 0, 0, 0.15)",
              transition: "all 180ms cubic-bezier(0.32, 0.72, 0, 1)",
            }}>
              <div
                style={{ display: "flex", alignItems: "center", gap: "14px", padding: "14px 18px", cursor: "pointer", transition: "background 140ms ease" }}
                onClick={() => setExpandedId(expandedId === license.id ? null : license.id)}
                onMouseEnter={e => {
                  if (expandedId !== license.id) (e.currentTarget as HTMLElement).style.background = "rgba(255, 255, 255, 0.025)";
                }}
                onMouseLeave={e => {
                  if (expandedId !== license.id) (e.currentTarget as HTMLElement).style.background = "transparent";
                }}
              >
                <div style={{ flex: 1 }}>
                  <span style={{ fontWeight: 600, fontSize: "14px", color: "#ffffff" }}>{license.name}</span>
                  {license.description && <span style={{ color: "rgba(255, 255, 255, 0.4)", fontSize: "12px", marginLeft: "10px" }}>{license.description}</span>}
                </div>
                <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                  <span style={{ fontSize: "13px", fontWeight: 600, color: "#ffffff" }}>{Number(license.price).toLocaleString("cs-CZ")} CZK</span>
                  {(license.file_types || []).map((ft: string) => (
                    <span key={ft} style={{
                      fontSize: "10px",
                      fontWeight: 500,
                      background: "rgba(255, 255, 255, 0.06)",
                      border: "0.5px solid rgba(255, 255, 255, 0.12)",
                      borderRadius: "9999px",
                      padding: "2px 8px",
                      color: "rgba(255, 255, 255, 0.75)",
                    }}>{ft.toUpperCase()}</span>
                  ))}
                  <span style={{
                    fontSize: "11px",
                    fontWeight: 500,
                    padding: "3px 9px",
                    borderRadius: "9999px",
                    background: license.is_active ? "rgba(36, 224, 83, 0.12)" : "rgba(255, 255, 255, 0.05)",
                    color: license.is_active ? "#24e053" : "rgba(255, 255, 255, 0.4)",
                    border: `0.5px solid ${license.is_active ? "rgba(36, 224, 83, 0.28)" : "rgba(255, 255, 255, 0.08)"}`,
                  }}>
                    {license.is_active ? "Aktivní" : "Neaktivní"}
                  </span>
                  <span style={{
                    fontSize: "11px",
                    fontWeight: 500,
                    padding: "3px 9px",
                    borderRadius: "9999px",
                    background: license.contract_template ? "rgba(36, 224, 83, 0.12)" : "rgba(239, 68, 68, 0.08)",
                    color: license.contract_template ? "#24e053" : "#ff6b6b",
                    border: `0.5px solid ${license.contract_template ? "rgba(36, 224, 83, 0.28)" : "rgba(239, 68, 68, 0.2)"}`,
                  }}>
                    {license.contract_template ? "✓ Smlouva" : "✗ Bez smlouvy"}
                  </span>
                  <span style={{ color: "rgba(255, 255, 255, 0.35)", fontSize: "14px", display: "flex", alignItems: "center" }}>
                    {expandedId === license.id ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </span>
                </div>
              </div>

              {expandedId === license.id && (
                <div style={{ borderTop: "1px solid rgba(255, 255, 255, 0.06)", padding: "20px", background: "rgba(0, 0, 0, 0.2)" }}>
                  {editId === license.id ? (
                    <div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
                        <div>
                          <label style={labelStyle}>Název *</label>
                          <input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} style={fieldStyle} />
                        </div>
                        <div>
                          <label style={labelStyle}>Cena (CZK)</label>
                          <input type="number" value={editForm.price} onChange={(e) => setEditForm({ ...editForm, price: Number(e.target.value) })} style={fieldStyle} />
                        </div>
                        <div style={{ gridColumn: "1 / -1" }}>
                          <label style={labelStyle}>Popis</label>
                          <textarea value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} style={{ ...fieldStyle, minHeight: "56px" }} />
                        </div>
                        <div>
                          <label style={labelStyle}>Typy souborů (oddělte čárkou)</label>
                          <input value={(editForm.file_types || []).join(", ")} onChange={(e) => setEditForm({ ...editForm, file_types: e.target.value.split(",").map((s: string) => s.trim()).filter(Boolean) })} style={fieldStyle} />
                        </div>
                        <div style={{ display: "flex", gap: "16px", alignItems: "center" }}>
                          <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "rgba(255, 255, 255, 0.8)", cursor: "pointer" }}>
                            <input type="checkbox" checked={editForm.is_active} onChange={(e) => setEditForm({ ...editForm, is_active: e.target.checked })} style={{ accentColor: "#ffffff" }} /> Aktivní
                          </label>
                          <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "rgba(255, 255, 255, 0.8)", cursor: "pointer" }}>
                            <input type="checkbox" checked={editForm.is_negotiable} onChange={(e) => setEditForm({ ...editForm, is_negotiable: e.target.checked })} style={{ accentColor: "#ffffff" }} /> Na vyžádání
                          </label>
                        </div>
                      </div>
                      {renderContractForm(editForm, setEditForm)}
                      <div style={{ display: "flex", gap: "10px", marginTop: "20px" }}>
                        <button style={{
                          background: "#ffffff",
                          color: "#000000",
                          border: "none",
                          borderRadius: "9px",
                          padding: "8px 18px",
                          fontSize: "13px",
                          fontWeight: 500,
                          cursor: "pointer",
                        }} onClick={() => handleSaveEdit(license.id)} disabled={saving}>{saving ? "Ukládám..." : "Uložit"}</button>
                        <button style={{
                          background: "rgba(255, 255, 255, 0.06)",
                          border: "0.5px solid rgba(255, 255, 255, 0.12)",
                          borderRadius: "9px",
                          color: "rgba(255, 255, 255, 0.7)",
                          padding: "8px 16px",
                          fontSize: "13px",
                          cursor: "pointer",
                        }} onClick={() => { setEditId(null); setEditForm(null); }}>Zrušit</button>
                        <button style={{
                          marginLeft: "auto",
                          color: "#ff6b6b",
                          border: "0.5px solid rgba(255, 107, 107, 0.25)",
                          background: "rgba(255, 107, 107, 0.08)",
                          borderRadius: "9px",
                          padding: "8px 16px",
                          fontSize: "13px",
                          cursor: "pointer",
                        }} onClick={() => handleDelete(license.id)}>Smazat</button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "16px", marginBottom: "16px" }}>
                        <div style={{ background: "rgba(255, 255, 255, 0.02)", padding: "12px 14px", borderRadius: "10px", border: "1px solid rgba(255, 255, 255, 0.04)" }}>
                          <div style={{ fontSize: "10px", fontWeight: 500, color: "rgba(255, 255, 255, 0.35)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "4px" }}>Cena</div>
                          <div style={{ fontSize: "14px", fontWeight: 600, color: "#ffffff" }}>{Number(license.price).toLocaleString("cs-CZ")} CZK</div>
                        </div>
                        <div style={{ background: "rgba(255, 255, 255, 0.02)", padding: "12px 14px", borderRadius: "10px", border: "1px solid rgba(255, 255, 255, 0.04)" }}>
                          <div style={{ fontSize: "10px", fontWeight: 500, color: "rgba(255, 255, 255, 0.35)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "4px" }}>Soubory</div>
                          <div style={{ fontSize: "13px", color: "rgba(255, 255, 255, 0.8)" }}>{(license.file_types || []).join(", ") || "—"}</div>
                        </div>
                        <div style={{ background: "rgba(255, 255, 255, 0.02)", padding: "12px 14px", borderRadius: "10px", border: "1px solid rgba(255, 255, 255, 0.04)" }}>
                          <div style={{ fontSize: "10px", fontWeight: 500, color: "rgba(255, 255, 255, 0.35)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "4px" }}>Smlouva</div>
                          <div style={{ fontSize: "13px", fontWeight: 500, color: license.contract_template ? "#24e053" : "#ff6b6b" }}>
                            {license.contract_template ? "Šablona nastavena" : "Není nastavena"}
                          </div>
                        </div>
                      </div>
                      {license.contract_template && (
                        <div style={{ marginBottom: "14px", padding: "12px 14px", background: "rgba(0, 0, 0, 0.3)", border: "1px solid rgba(255, 255, 255, 0.06)", borderRadius: "8px", fontSize: "11px", color: "rgba(255, 255, 255, 0.5)", fontFamily: "monospace", maxHeight: "80px", overflow: "hidden", whiteSpace: "pre-wrap" }}>
                          {license.contract_template.slice(0, 200)}...
                        </div>
                      )}
                      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                        <button style={{
                          background: "rgba(255, 255, 255, 0.08)",
                          border: "0.5px solid rgba(255, 255, 255, 0.15)",
                          borderRadius: "8px",
                          color: "#ffffff",
                          padding: "6px 14px",
                          fontSize: "12px",
                          fontWeight: 500,
                          cursor: "pointer",
                          transition: "all 140ms ease",
                        }} data-testid={`button-edit-license-${license.id}`} onClick={() => handleEdit(license)}>Upravit</button>
                        {license.contract_template && (
                          <button style={{
                            background: "rgba(255, 255, 255, 0.05)",
                            border: "0.5px solid rgba(255, 255, 255, 0.1)",
                            borderRadius: "8px",
                            color: "rgba(255, 255, 255, 0.75)",
                            padding: "6px 14px",
                            fontSize: "12px",
                            fontWeight: 500,
                            cursor: "pointer",
                            transition: "all 140ms ease",
                          }} onClick={() => previewContract(license.contract_template!)}>Náhled smlouvy</button>
                        )}
                        <button
                          data-testid={`button-generate-license-${license.id}`}
                          onClick={() => setGenerateModalLicense(license)}
                          style={{
                            background: "rgba(36,224,83,0.1)",
                            border: "0.5px solid rgba(36,224,83,0.3)",
                            borderRadius: "8px",
                            color: "#24e053",
                            padding: "6px 14px",
                            fontSize: "12px",
                            fontWeight: 600,
                            cursor: "pointer",
                            transition: "all 140ms ease",
                            display: "flex",
                            alignItems: "center",
                            gap: "5px",
                          }}
                        >
                          <FileText size={12} />
                          Generovat licenci pro zákazníka
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Generate License Modal */}
      {generateModalLicense && (
        <GenerateLicenseModal
          license={generateModalLicense}
          isOpen={true}
          onClose={() => setGenerateModalLicense(null)}
        />
      )}
    </div>
  );
}


function CharCounter({ value, ideal, max }: { value: string; ideal: [number, number]; max: number }) {
  const len = value.length;
  const color = len >= ideal[0] && len <= ideal[1] ? DESIGN_SYSTEM.colors.success : len > 0 && len <= max ? DESIGN_SYSTEM.colors.warning : len > max ? DESIGN_SYSTEM.colors.error : "#555";
  return (
    <span style={{ fontSize: "11px", color, marginLeft: "6px" }}>
      {len}/{max}
    </span>
  );
}

function GooglePreview({ title, description, url }: { title: string; description: string; url: string }) {
  const displayTitle = title.length > 65 ? title.slice(0, 62) + "..." : title;
  const displayDesc = description.length > 165 ? description.slice(0, 162) + "..." : description;
  return (
    <div style={{ background: DESIGN_SYSTEM.colors.textPrimary, borderRadius: "8px", padding: "16px 20px", maxWidth: "600px", fontFamily: "Arial, sans-serif" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
        <div style={{ width: "28px", height: "28px", borderRadius: "50%", background: "#222", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <span style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textPrimary, fontWeight: "bold" }}>V</span>
        </div>
        <div>
          <div style={{ fontSize: "14px", color: "#202124", fontWeight: 500 }}>VOODOO808</div>
          <div style={{ fontSize: "12px", color: "#5f6368" }}>{url}</div>
        </div>
      </div>
      <div style={{ fontSize: "20px", color: "#1a0dab", lineHeight: "1.3", marginBottom: "4px", cursor: "pointer" }}>
        {displayTitle || <span style={{ color: DESIGN_SYSTEM.colors.textPrimary }}>Nadpis stránky...</span>}
      </div>
      <div style={{ fontSize: "14px", color: "#4d5156", lineHeight: "1.5" }}>
        {displayDesc || <span style={{ color: DESIGN_SYSTEM.colors.textPrimary }}>Popis stránky...</span>}
      </div>
    </div>
  );
}

function SEOSection({
  label, url, titleKey, descKey, keywordsKey, values, onChange, onSave, saving, saved,
}: {
  label: string; url: string; titleKey: string; descKey: string; keywordsKey: string;
  values: Record<string, string>;
  onChange: (key: string, val: string) => void;
  onSave: () => void;
  saving: boolean;
  saved: boolean;
}) {
  const title = values[titleKey] || "";
  const description = values[descKey] || "";
  const keywords = values[keywordsKey] || "";
  const fieldStyle: React.CSSProperties = { width: "100%", background: "#111111", border: "1px solid #2a2a2a", color: DESIGN_SYSTEM.colors.textPrimary, padding: "8px 10px", fontSize: "13px", borderRadius: "3px", fontFamily: "inherit", boxSizing: "border-box" };
  const labelStyle: React.CSSProperties = { display: "block", fontSize: "11px", color: DESIGN_SYSTEM.colors.textSecondary, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "5px" };

  return (
    <div style={{ border: "1px solid #1f1f1f", borderRadius: "4px", padding: "20px", marginBottom: "16px" }}>
      <div style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "16px", borderBottom: "1px solid #1a1a1a", paddingBottom: "10px" }}>
        {label}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div>
            <label style={labelStyle}>
              Titulek stránky
              <CharCounter value={title} ideal={[50, 65]} max={70} />
            </label>
            <input
              value={title}
              onChange={(e) => onChange(titleKey, e.target.value)}
              placeholder="Titulek pro Google..."
              style={fieldStyle}
              data-testid={`input-seo-title-${titleKey}`}
            />
            <div style={{ fontSize: "11px", color: "#444", marginTop: "3px" }}>Ideálně 50–65 znaků</div>
          </div>

          <div>
            <label style={labelStyle}>
              Meta popis
              <CharCounter value={description} ideal={[140, 165]} max={180} />
            </label>
            <textarea
              value={description}
              onChange={(e) => onChange(descKey, e.target.value)}
              placeholder="Krátký popis stránky pro Google..."
              rows={3}
              style={{ ...fieldStyle, resize: "vertical", lineHeight: "1.5" }}
              data-testid={`textarea-seo-desc-${descKey}`}
            />
            <div style={{ fontSize: "11px", color: "#444", marginTop: "3px" }}>Ideálně 140–165 znaků</div>
          </div>

          <div>
            <label style={labelStyle}>Klíčová slova (oddělená čárkou)</label>
            <input
              value={keywords}
              onChange={(e) => onChange(keywordsKey, e.target.value)}
              placeholder="slovo, fráze, další slovo..."
              style={fieldStyle}
              data-testid={`input-seo-keywords-${keywordsKey}`}
            />
          </div>

          <button
            className="btn btn-filled"
            onClick={onSave}
            disabled={saving}
            style={{ alignSelf: "flex-start", opacity: saving ? 0.6 : 1 }}
            data-testid={`button-save-seo-${titleKey}`}
          >
            {saved ? "✓ Uloženo" : saving ? "Ukládám..." : "Uložit"}
          </button>
        </div>

        <div>
          <label style={{ ...labelStyle, marginBottom: "10px" }}>Náhled ve výsledcích Google</label>
          <GooglePreview title={title} description={description} url={url} />
        </div>
      </div>
    </div>
  );
}

function SlevyTab({ settings, onRefresh }: any) {
  const [values, setValues] = useState<Record<string, string>>({
    special_offer_enabled: settings.special_offer_enabled || "false",
    special_offer_percentage: settings.special_offer_percentage || "15",
    special_offer_duration_minutes: settings.special_offer_duration_minutes || "45",
    special_offer_text: settings.special_offer_text || "Sleva 15 % na vše pro hudební producenty",
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleChange = (key: string, val: string) => setValues(prev => ({ ...prev, [key]: val }));

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const keys = ["special_offer_enabled", "special_offer_percentage", "special_offer_duration_minutes", "special_offer_text"];
      await Promise.all(keys.map(key =>
        fetch("/api/admin/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ key, value: values[key] }),
        })
      ));
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      onRefresh();
    } catch (err) {
      console.error("Failed to save special offer settings", err);
    } finally {
      setSaving(false);
    }
  };

  const containerStyle: React.CSSProperties = {
    background: "rgba(10, 10, 10, 0.6)",
    backdropFilter: "blur(12px)",
    WebkitBackdropFilter: "blur(12px)",
    border: "1px solid rgba(255, 255, 255, 0.08)",
    borderRadius: "12px",
    padding: "20px",
    boxShadow: "0 8px 32px 0 rgba(0, 0, 0, 0.37)",
    maxWidth: "600px",
    margin: "0 auto",
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    background: "rgba(20, 20, 20, 0.8)",
    border: "1px solid rgba(255, 255, 255, 0.1)",
    color: DESIGN_SYSTEM.colors.textPrimary,
    padding: "10px 14px",
    fontSize: "14px",
    borderRadius: "6px",
    fontFamily: "inherit",
    boxSizing: "border-box",
    marginTop: "6px",
    outline: "none",
    transition: "border-color 0.2s",
  };

  const selectStyle: React.CSSProperties = {
    ...inputStyle,
    cursor: "pointer",
  };

  const labelStyle: React.CSSProperties = {
    display: "block",
    fontSize: "12px",
    color: DESIGN_SYSTEM.colors.textSecondary,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    fontWeight: 600,
  };

  const groupStyle: React.CSSProperties = {
    marginBottom: "20px",
    textAlign: "left",
  };

  return (
    <div style={{ padding: "20px 0" }} data-testid="tab-slevy">
      <h2 style={{ color: DESIGN_SYSTEM.colors.textPrimary, fontSize: "20px", marginBottom: "16px", textShadow: "0 0 10px rgba(255,0,128,0.3)" }}>
        Správa speciální časově omezené slevy
      </h2>
      <p style={{ color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "14px", marginBottom: "24px", lineHeight: "1.5" }}>
        Nastavte parametry pro slevovou akci na stránce Zvuky. Každý zákazník obdrží unikátní kód, 
        který expiruje za nastavený počet minut. Po vypršení se banner schová.
      </p>

      <form onSubmit={saveSettings} style={containerStyle}>
        <div style={groupStyle}>
          <label style={labelStyle}>Stav speciální nabídky</label>
          <select
            value={values.special_offer_enabled}
            onChange={(e) => handleChange("special_offer_enabled", e.target.value)}
            style={selectStyle}
            data-testid="special-offer-enabled-select"
          >
            <option value="false">Vypnuto (Neaktivní)</option>
            <option value="true">Zapnuto (Aktivní)</option>
          </select>
        </div>

        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
          <div style={{ ...groupStyle, flex: "1 1 200px" }}>
            <label style={labelStyle}>Výše slevy (%)</label>
            <input
              type="number"
              min="1"
              max="99"
              value={values.special_offer_percentage}
              onChange={(e) => handleChange("special_offer_percentage", e.target.value)}
              style={inputStyle}
              required
              data-testid="special-offer-percentage-input"
            />
          </div>

          <div style={{ ...groupStyle, flex: "1 1 200px" }}>
            <label style={labelStyle}>Doba platnosti kódu (minuty)</label>
            <input
              type="number"
              min="1"
              max="1440"
              value={values.special_offer_duration_minutes}
              onChange={(e) => handleChange("special_offer_duration_minutes", e.target.value)}
              style={inputStyle}
              required
              data-testid="special-offer-duration-input"
            />
          </div>
        </div>

        <div style={groupStyle}>
          <label style={labelStyle}>Text na banneru</label>
          <textarea
            rows={3}
            value={values.special_offer_text}
            onChange={(e) => handleChange("special_offer_text", e.target.value)}
            style={{ ...inputStyle, resize: "vertical" }}
            required
            data-testid="special-offer-text-textarea"
          />
          <span style={{ fontSize: "11px", color: DESIGN_SYSTEM.colors.textSecondary, marginTop: "4px", display: "block" }}>
            Za tento text se automaticky připojí vygenerovaný slevový kód a odpočet (např. VOODOO8796).
          </span>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "24px" }}>
          <button
            type="submit"
            disabled={saving}
            className="btn btn-filled"
            style={{
              padding: "10px 24px",
              boxShadow: "0 0 15px rgba(255, 0, 128, 0.4)",
              background: "linear-gradient(45deg, #ff0080, #7928ca)",
              border: "none",
              cursor: "pointer",
              transition: "transform 0.1s, opacity 0.2s",
              opacity: saving ? 0.7 : 1,
            }}
            data-testid="save-special-offer-btn"
          >
            {saving ? "Ukládám..." : saved ? "Uloženo! ✓" : "Uložit nastavení"}
          </button>
        </div>
      </form>
    </div>
  );
}

function SEOTab({ settings, onRefresh }: any) {
  const [values, setValues] = useState<Record<string, string>>({
    home_video: settings.home_video || "",
    beaty_video: settings.beaty_video || "",
    zvuky_video: settings.zvuky_video || "",
    seo_site_name: settings.seo_site_name || "VOODOO808",
    seo_og_image: settings.seo_og_image || "",
    seo_home_title: settings.seo_home_title || "",
    seo_home_description: settings.seo_home_description || "",
    seo_home_keywords: settings.seo_home_keywords || "",
    seo_beaty_title: settings.seo_beaty_title || "",
    seo_beaty_description: settings.seo_beaty_description || "",
    seo_beaty_keywords: settings.seo_beaty_keywords || "",
    seo_zvuky_title: settings.seo_zvuky_title || "",
    seo_zvuky_description: settings.seo_zvuky_description || "",
    seo_zvuky_keywords: settings.seo_zvuky_keywords || "",
  });
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [ogImageUploading, setOgImageUploading] = useState(false);
  const ogImageInputRef = useRef<HTMLInputElement>(null);
  const [videoUploading, setVideoUploading] = useState<Record<string, boolean>>({});
  const [videoUploadProgress, setVideoUploadProgress] = useState<Record<string, number>>({});
  const [videoUploadError, setVideoUploadError] = useState<Record<string, string>>({});
  const homeVideoInputRef = useRef<HTMLInputElement>(null);
  const beatyVideoInputRef = useRef<HTMLInputElement>(null);
  const zvukyVideoInputRef = useRef<HTMLInputElement>(null);

  const uploadVideo = async (file: File, field: string) => {
    setVideoUploading(prev => ({ ...prev, [field]: true }));
    setVideoUploadError(prev => ({ ...prev, [field]: "" }));
    setVideoUploadProgress(prev => ({ ...prev, [field]: 0 }));
    try {
      const formData = new FormData();
      formData.append("file", file);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/upload?type=video", true);
      xhr.timeout = 20 * 60 * 1000;
      await new Promise<void>((resolve, reject) => {
        xhr.upload.onprogress = (evt) => {
          if (!evt.lengthComputable) return;
          setVideoUploadProgress(prev => ({ ...prev, [field]: Math.round((evt.loaded / evt.total) * 100) }));
        };
        xhr.onerror = () => reject(new Error("Network error"));
        xhr.ontimeout = () => reject(new Error("Upload timeout"));
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            const data = JSON.parse(xhr.responseText);
            handleChange(field, data.url);
            setVideoUploadProgress(prev => ({ ...prev, [field]: 100 }));
            resolve();
          } else {
            reject(new Error(`Upload failed (${xhr.status})`));
          }
        };
        xhr.send(formData);
      });
    } catch (err) {
      setVideoUploadError(prev => ({ ...prev, [field]: err instanceof Error ? err.message : "Upload failed" }));
    } finally {
      setVideoUploading(prev => ({ ...prev, [field]: false }));
    }
  };

  const uploadOgImage = async (file: File) => {
    setOgImageUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload?type=artwork", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      if (!res.ok) throw new Error("Upload failed");
      const data = await res.json();
      handleChange("seo_og_image", data.url);
    } catch {
    } finally {
      setOgImageUploading(false);
    }
  };

  const handleChange = (key: string, val: string) => setValues(prev => ({ ...prev, [key]: val }));

  const saveKeys = async (sectionId: string, keys: string[]) => {
    setSaving(prev => ({ ...prev, [sectionId]: true }));
    try {
      await Promise.all(keys.map(key =>
        fetch("/api/admin/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ key, value: values[key] }),
        })
      ));
      setSaved(prev => ({ ...prev, [sectionId]: true }));
      setTimeout(() => setSaved(prev => ({ ...prev, [sectionId]: false })), 2500);
      onRefresh();
    } finally {
      setSaving(prev => ({ ...prev, [sectionId]: false }));
    }
  };

  const fieldStyle: React.CSSProperties = { width: "100%", background: "#111111", border: "1px solid #2a2a2a", color: DESIGN_SYSTEM.colors.textPrimary, padding: "8px 10px", fontSize: "13px", borderRadius: "3px", fontFamily: "inherit", boxSizing: "border-box" };
  const labelStyle: React.CSSProperties = { display: "block", fontSize: "11px", color: DESIGN_SYSTEM.colors.textSecondary, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "5px" };

  const VideoField = ({ field, label, hint, inputRef }: { field: string; label: string; hint: string; inputRef: React.RefObject<HTMLInputElement> }) => (
    <div>
      <label style={labelStyle}>{label}</label>
      <div style={{ display: "flex", gap: "6px", marginBottom: "6px" }}>
        <input
          value={values[field]}
          onChange={(e) => handleChange(field, e.target.value)}
          placeholder="https://..."
          style={{ ...fieldStyle, flex: 1 }}
          data-testid={`input-${field}`}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={videoUploading[field]}
          style={{ background: DESIGN_SYSTEM.colors.inputs, border: "1px solid #2a2a2a", color: DESIGN_SYSTEM.colors.textSecondary, padding: "0 10px", fontSize: "11px", borderRadius: "3px", cursor: "pointer", whiteSpace: "nowrap", opacity: videoUploading[field] ? 0.6 : 1 }}
          data-testid={`button-upload-${field}`}
        >
          {videoUploading[field] ? `${videoUploadProgress[field] ?? 0}%` : "Nahrát"}
        </button>
      </div>
      {videoUploading[field] && (
        <div style={{ height: "4px", background: "#1b1b1b", borderRadius: "999px", overflow: "hidden", marginBottom: "6px" }}>
          <div style={{ height: "100%", width: `${videoUploadProgress[field] ?? 0}%`, background: "linear-gradient(90deg,#0B99FC,#4cc3ff)", transition: "width 200ms ease" }} />
        </div>
      )}
      {videoUploadError[field] && <div style={{ fontSize: "11px", color: "#ff4444", marginBottom: "4px" }}>✗ {videoUploadError[field]}</div>}
      {values[field] && !videoUploading[field] && (
        <video src={values[field]} muted preload="metadata" style={{ width: "100%", maxHeight: "80px", objectFit: "cover", borderRadius: "3px", border: "1px solid #1e1e1e", display: "block", marginBottom: "4px" }} />
      )}
      <div style={{ fontSize: "11px", color: "#444" }}>{hint}</div>
      <input ref={inputRef} type="file" accept="video/*,.mp4,.mov,.webm" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) uploadVideo(f, field); e.target.value = ""; }} />
    </div>
  );

  return (
    <div>
      <div style={{ fontSize: "12px", color: "#555", lineHeight: "1.7", marginBottom: "24px", padding: "14px", border: "1px solid #1a1a1a", borderRadius: "3px", background: "#111111" }}>
        Zde nastavíš, jak se tvůj web zobrazuje ve výsledcích Google. Titulek a popis vidí zákazník dřív než klikne na stránku — dobře napsané SEO přivede víc návštěvníků.
      </div>

      <div style={{ marginBottom: "24px", padding: "16px", border: "1px solid #1f1f1f", borderRadius: "4px" }}>
        <div style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "14px", borderBottom: "1px solid #1a1a1a", paddingBottom: "10px" }}>
          Globální nastavení
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "14px" }}>
          <div>
            <label style={labelStyle}>Název webu</label>
            <input value={values.seo_site_name} onChange={(e) => handleChange("seo_site_name", e.target.value)} style={fieldStyle} data-testid="input-seo-site-name" />
          </div>
          <div>
            <label style={labelStyle}>OG obrázek (URL sdílení na sociálních sítích)</label>
            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <input value={values.seo_og_image} onChange={(e) => handleChange("seo_og_image", e.target.value)} placeholder="https://..." style={{ ...fieldStyle, flex: 1 }} data-testid="input-seo-og-image" />
              <input
                ref={ogImageInputRef}
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadOgImage(f); }}
                data-testid="input-seo-og-image-file"
              />
              <button
                onClick={() => ogImageInputRef.current?.click()}
                disabled={ogImageUploading}
                style={{ background: DESIGN_SYSTEM.colors.inputs, border: "1px solid #2a2a2a", color: DESIGN_SYSTEM.colors.textSecondary, padding: "8px 12px", fontSize: "12px", cursor: "pointer", borderRadius: "3px", whiteSpace: "nowrap", opacity: ogImageUploading ? 0.6 : 1 }}
                data-testid="button-upload-og-image"
              >
                {ogImageUploading ? "Nahrávám..." : "Nahrát"}
              </button>
            </div>
            {values.seo_og_image && (
              <img src={values.seo_og_image} alt="OG preview" style={{ marginTop: "8px", maxHeight: "60px", maxWidth: "120px", objectFit: "cover", borderRadius: "3px", border: "1px solid #2a2a2a" }} />
            )}
          </div>
        </div>
        <button
          className="btn btn-filled"
          onClick={() => saveKeys("global", ["seo_site_name", "seo_og_image"])}
          disabled={saving["global"]}
          style={{ opacity: saving["global"] ? 0.6 : 1 }}
          data-testid="button-save-seo-global"
        >
          {saved["global"] ? "✓ Uloženo" : saving["global"] ? "Ukládám..." : "Uložit"}
        </button>
      </div>

      <SEOSection
        label="Domovská stránka (voodoo808.com/)"
        url="voodoo808.com"
        titleKey="seo_home_title"
        descKey="seo_home_description"
        keywordsKey="seo_home_keywords"
        values={values}
        onChange={handleChange}
        onSave={() => saveKeys("home", ["seo_home_title", "seo_home_description", "seo_home_keywords"])}
        saving={!!saving["home"]}
        saved={!!saved["home"]}
      />

      <SEOSection
        label="Beaty (voodoo808.com/beaty)"
        url="voodoo808.com › beaty"
        titleKey="seo_beaty_title"
        descKey="seo_beaty_description"
        keywordsKey="seo_beaty_keywords"
        values={values}
        onChange={handleChange}
        onSave={() => saveKeys("beaty", ["seo_beaty_title", "seo_beaty_description", "seo_beaty_keywords"])}
        saving={!!saving["beaty"]}
        saved={!!saved["beaty"]}
      />

      <SEOSection
        label="Zvuky (voodoo808.com/zvuky)"
        url="voodoo808.com › zvuky"
        titleKey="seo_zvuky_title"
        descKey="seo_zvuky_description"
        keywordsKey="seo_zvuky_keywords"
        values={values}
        onChange={handleChange}
        onSave={() => saveKeys("zvuky", ["seo_zvuky_title", "seo_zvuky_description", "seo_zvuky_keywords"])}
        saving={!!saving["zvuky"]}
        saved={!!saved["zvuky"]}
      />

    </div>
  );
}

function downloadCsv(rows: string[][], filename: string) {
  const content = rows.map(r => r.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function ZakazniciTab() {
  const [section, setSection] = useState<"customers" | "leads" | "registered">("customers");
  const [customers, setCustomers] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [registeredUsers, setRegisteredUsers] = useState<any[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [loadingLeads, setLoadingLeads] = useState(true);
  const [loadingRegistered, setLoadingRegistered] = useState(true);

  useEffect(() => {
    fetch("/api/leads/admin/customers", { credentials: "include" })
      .then(r => r.ok ? r.json() : [])
      .then(data => { setCustomers(data); setLoadingCustomers(false); })
      .catch(() => setLoadingCustomers(false));
  }, []);

  useEffect(() => {
    fetch("/api/leads/admin", { credentials: "include" })
      .then(r => r.ok ? r.json() : [])
      .then(data => { setLeads(data); setLoadingLeads(false); })
      .catch(() => setLoadingLeads(false));
  }, []);

  useEffect(() => {
    fetch("/api/auth/admin/users", { credentials: "include" })
      .then(r => r.ok ? r.json() : [])
      .then(data => { setRegisteredUsers(data); setLoadingRegistered(false); })
      .catch(() => setLoadingRegistered(false));
  }, []);

  const exportCustomerEmails = () => {
    const rows = [["Email", "ID objednávky", "Datum"]];
    customers.forEach(c => rows.push([c.email, String(c.id), new Date(c.created_at).toLocaleDateString("cs-CZ")]));
    downloadCsv(rows, "zakaznici-emaily.csv");
  };

  const exportLeadEmails = () => {
    const rows = [["Email", "Soubory", "Datum"]];
    leads.forEach(l => {
      const items = Array.isArray(l.items) ? l.items.map((i: any) => i.title).join(", ") : "";
      rows.push([l.email, items, new Date(l.created_at).toLocaleDateString("cs-CZ")]);
    });
    downloadCsv(rows, "zdarma-emaily.csv");
  };

  const cellStyle: React.CSSProperties = { padding: "12px 14px", borderBottom: "1px solid rgba(255, 255, 255, 0.04)", verticalAlign: "middle" };
  const thStyle: React.CSSProperties = { padding: "10px 14px", borderBottom: "1px solid rgba(255, 255, 255, 0.06)", color: "rgba(255, 255, 255, 0.4)", fontSize: "11px", fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.06em", textAlign: "left" };

  return (
    <div>
      <div style={{ display: "flex", gap: "14px", marginBottom: "24px", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
        <div style={{
          display: "flex",
          gap: "2px",
          padding: "3px",
          background: "rgba(255, 255, 255, 0.05)",
          border: "1px solid rgba(255, 255, 255, 0.07)",
          borderRadius: "10px",
          boxShadow: "inset 0 1px 2px rgba(0, 0, 0, 0.3)",
          flexWrap: "wrap",
        }}>
          {[
            { id: "customers", label: `Zákazníci (${customers.length})`, testId: undefined },
            { id: "leads", label: `Zájemci o free (${leads.length})`, testId: undefined },
            { id: "registered", label: `Registrovaní uživatelé (${registeredUsers.length})`, testId: "button-tab-registered" },
          ].map(tabItem => {
            const active = section === tabItem.id;
            return (
              <button
                key={tabItem.id}
                onClick={() => setSection(tabItem.id as any)}
                data-testid={tabItem.testId}
                style={{
                  padding: "6px 14px",
                  fontSize: "12px",
                  border: "none",
                  borderRadius: "8px",
                  cursor: "pointer",
                  fontFamily: "inherit",
                  fontWeight: active ? 500 : 400,
                  background: active ? "rgba(255, 255, 255, 0.12)" : "transparent",
                  color: active ? "#ffffff" : "rgba(255, 255, 255, 0.45)",
                  boxShadow: active ? "0 1px 3px rgba(0, 0, 0, 0.3), inset 0 0.5px 0 rgba(255, 255, 255, 0.18)" : "none",
                  transition: "all 160ms cubic-bezier(0.32, 0.72, 0, 1)",
                }}
              >
                {tabItem.label}
              </button>
            );
          })}
        </div>
        <button
          onClick={section === "customers" ? exportCustomerEmails : exportLeadEmails}
          style={{
            borderRadius: "8px",
            border: "1px solid rgba(255, 255, 255, 0.1)",
            background: "rgba(255, 255, 255, 0.05)",
            color: "rgba(255, 255, 255, 0.8)",
            fontSize: "12px",
            fontWeight: 500,
            padding: "6px 14px",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            transition: "all 140ms ease",
          }}
          data-testid="button-export-csv"
        >
          ↓ Stáhnout CSV
        </button>
      </div>

      {section === "customers" && (
        <div>
          <p style={{ color: "rgba(255, 255, 255, 0.4)", fontSize: "13px", marginBottom: "16px" }}>
            Lidé, kteří úspěšně zaplatili alespoň jednu objednávku. Zobrazena poslední objednávka na email.
          </p>
          {loadingCustomers ? (
            <div style={{ color: "rgba(255, 255, 255, 0.4)", padding: "32px", textAlign: "center", fontSize: "13px" }}>Načítám...</div>
          ) : customers.length === 0 ? (
            <div style={{ color: "rgba(255, 255, 255, 0.3)", padding: "32px", textAlign: "center", fontSize: "13px" }}>Zatím žádní zákazníci.</div>
          ) : (
            <div style={{
              border: "1px solid rgba(255, 255, 255, 0.06)",
              borderRadius: "14px",
              overflow: "hidden",
              background: "rgba(255, 255, 255, 0.015)",
              boxShadow: "0 4px 20px rgba(0, 0, 0, 0.2)",
            }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "rgba(255, 255, 255, 0.025)" }}>
                    <th style={thStyle}>Email</th>
                    <th style={thStyle}>Objednávka</th>
                    <th style={thStyle}>Datum</th>
                    <th style={thStyle}>Celkem</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c, i) => (
                    <tr key={i} style={{ transition: "background 140ms ease" }} onMouseEnter={e => (e.currentTarget.style.background = "rgba(255, 255, 255, 0.025)")} onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                      <td style={{ ...cellStyle, color: "#ffffff", fontWeight: 500, fontSize: "13px" }} data-testid={`text-customer-email-${i}`}>{c.email}</td>
                      <td style={{ ...cellStyle, color: "rgba(255, 255, 255, 0.5)", fontSize: "12px", fontFamily: "monospace" }}>#{c.id}</td>
                      <td style={{ ...cellStyle, color: "rgba(255, 255, 255, 0.4)", fontSize: "12px" }}>{new Date(c.created_at).toLocaleDateString("cs-CZ")}</td>
                      <td style={{ ...cellStyle, color: "#ffffff", fontSize: "13px", fontWeight: 600 }}>{Number(c.total).toLocaleString("cs-CZ")} CZK</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {section === "leads" && (
        <div>
          <p style={{ color: "rgba(255, 255, 255, 0.4)", fontSize: "13px", marginBottom: "16px" }}>
            Lidé, kteří si stáhli soubory zdarma. Tyto záznamy se nezobrazují v objednávkách.
          </p>
          {loadingLeads ? (
            <div style={{ color: "rgba(255, 255, 255, 0.4)", padding: "32px", textAlign: "center", fontSize: "13px" }}>Načítám...</div>
          ) : leads.length === 0 ? (
            <div style={{ color: "rgba(255, 255, 255, 0.3)", padding: "32px", textAlign: "center", fontSize: "13px" }}>Zatím žádné free downloady.</div>
          ) : (
            <div style={{
              border: "1px solid rgba(255, 255, 255, 0.06)",
              borderRadius: "14px",
              overflow: "hidden",
              background: "rgba(255, 255, 255, 0.015)",
              boxShadow: "0 4px 20px rgba(0, 0, 0, 0.2)",
            }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "rgba(255, 255, 255, 0.025)" }}>
                    <th style={thStyle}>Email</th>
                    <th style={thStyle}>Soubory</th>
                    <th style={thStyle}>Datum</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map((l, i) => {
                    const items = Array.isArray(l.items) ? l.items : [];
                    return (
                      <tr key={i} style={{ transition: "background 140ms ease" }} onMouseEnter={e => (e.currentTarget.style.background = "rgba(255, 255, 255, 0.025)")} onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                        <td style={{ ...cellStyle, color: "#ffffff", fontWeight: 500, fontSize: "13px" }} data-testid={`text-lead-email-${i}`}>{l.email}</td>
                        <td style={{ ...cellStyle, color: "rgba(255, 255, 255, 0.6)", fontSize: "12px" }}>
                          {items.map((item: any) => item.title).join(", ") || "—"}
                        </td>
                        <td style={{ ...cellStyle, color: "rgba(255, 255, 255, 0.4)", fontSize: "12px" }}>{new Date(l.created_at).toLocaleDateString("cs-CZ")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {section === "registered" && (
        <div>
          <p style={{ color: "rgba(255, 255, 255, 0.4)", fontSize: "13px", marginBottom: "16px" }}>
            Všichni registrovaní uživatelé — včetně těch, kteří ještě nic nekoupili.
          </p>
          {loadingRegistered ? (
            <div style={{ color: "rgba(255, 255, 255, 0.4)", padding: "32px", textAlign: "center", fontSize: "13px" }}>Načítám...</div>
          ) : registeredUsers.length === 0 ? (
            <div style={{ color: "rgba(255, 255, 255, 0.3)", padding: "32px", textAlign: "center", fontSize: "13px" }}>Žádní registrovaní uživatelé.</div>
          ) : (
            <div style={{
              border: "1px solid rgba(255, 255, 255, 0.06)",
              borderRadius: "14px",
              overflow: "hidden",
              background: "rgba(255, 255, 255, 0.015)",
              boxShadow: "0 4px 20px rgba(0, 0, 0, 0.2)",
            }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "rgba(255, 255, 255, 0.025)" }}>
                    <th style={thStyle}>Email</th>
                    <th style={thStyle}>Uživatelské jméno</th>
                    <th style={thStyle}>Role</th>
                    <th style={thStyle}>Registrace</th>
                  </tr>
                </thead>
                <tbody>
                  {registeredUsers.map((u, i) => (
                    <tr key={i} style={{ transition: "background 140ms ease" }} onMouseEnter={e => (e.currentTarget.style.background = "rgba(255, 255, 255, 0.025)")} onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                      <td style={{ ...cellStyle, color: "#ffffff", fontWeight: 500, fontSize: "13px" }} data-testid={`text-user-email-${i}`}>{u.email}</td>
                      <td style={{ ...cellStyle, color: "rgba(255, 255, 255, 0.6)", fontSize: "13px" }}>{u.username || <span style={{ color: "rgba(255, 255, 255, 0.25)" }}>—</span>}</td>
                      <td style={{ ...cellStyle }}>
                        {u.is_admin ? (
                          <span style={{ fontSize: "10px", fontWeight: 600, color: "#ff4d6d", background: "rgba(255, 77, 109, 0.12)", padding: "2px 8px", borderRadius: "9999px", border: "0.5px solid rgba(255, 77, 109, 0.3)", textTransform: "uppercase", letterSpacing: "0.04em" }}>Admin</span>
                        ) : (
                          <span style={{ fontSize: "11px", color: "rgba(255, 255, 255, 0.4)" }}>Uživatel</span>
                        )}
                      </td>
                      <td style={{ ...cellStyle, color: "rgba(255, 255, 255, 0.4)", fontSize: "12px" }}>{new Date(u.created_at).toLocaleDateString("cs-CZ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const EMAIL_SCENARIOS: { key: string; label: string; description: string }[] = [
  { key: "beat_single", label: "Beat – 1 kus", description: "Zákazník kupuje jeden beat" },
  { key: "beats_multiple", label: "Beaty – více kusů", description: "Zákazník kupuje více beatů" },
  { key: "kit_single", label: "Sound Kit – 1 kus", description: "Zákazník kupuje jeden sound kit" },
  { key: "kits_multiple", label: "Sound Kity – více kusů", description: "Zákazník kupuje více sound kitů" },
  { key: "free_download", label: "Stažení zdarma", description: "Zákazník stahuje zdarma (cena = 0 CZK)" },
  { key: "mixed", label: "Mix (beaty + kity + zdarma)", description: "Zákazník kupuje kombinaci beatů, kitů a/nebo zdarma souborů" },
  { key: "bank_transfer_reminder", label: "Připomínka – bankovní převod", description: "Automaticky odesláno zákazníkovi, pokud platba bankovním převodem nedorazí do 3 dnů" },
];

function EmailsTab() {
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ subject: "", intro_text: "" });
  const [saving, setSaving] = useState(false);
  const [saveOk, setSaveOk] = useState(false);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const handleEmailPreview = async () => {
    if (!selectedKey) return;
    setLoadingPreview(true);
    try {
      const res = await fetch(`/api/admin/email-templates/${selectedKey}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(editForm),
      });
      const html = await res.text();
      setPreviewHtml(html);
    } catch {
      alert("Chyba při načítání náhledu.");
    } finally {
      setLoadingPreview(false);
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/email-templates", { credentials: "include" });
      if (!res.ok) throw new Error();
      setTemplates(await res.json());
    } catch {
      setError("Nepodařilo se načíst šablony.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  // Auto-load detail when journey is selected
  useEffect(() => {
    if (selectedKey && (!previewHtml)) {
      handleEmailPreview();
    }
  }, [selectedKey]);

  const selectScenario = (key: string) => {
    const tpl = templates.find(t => t.key === key);
    if (tpl) {
      setSelectedKey(key);
      setEditForm({ subject: tpl.subject, intro_text: tpl.intro_text });
      setSaveOk(false);
      setPreviewHtml(null);
    }
  };

  const handleSave = async () => {
    if (!selectedKey) return;
    setSaving(true);
    setSaveOk(false);
    try {
      const res = await fetch(`/api/admin/email-templates/${selectedKey}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(editForm),
      });
      if (!res.ok) throw new Error();
      await load();
      setSaveOk(true);
      setTimeout(() => { setSaveOk(false); }, 2000);
    } catch {
      alert("Chyba při ukládání.");
    } finally {
      setSaving(false);
    }
  };

  const tplByKey = (key: string) => templates.find(t => t.key === key);
  const scenario = EMAIL_SCENARIOS.find(s => s.key === selectedKey);
  const currentTpl = tplByKey(selectedKey || "");

  if (loading) return <div style={{ color: "#555", padding: "20px" }}>Načítám...</div>;
  if (error) return <div style={{ color: "#ff4444", padding: "20px" }}>{error}</div>;

  return (
    <div style={{ display: "flex", height: "100%", gap: "16px", background: "#000" }}>
      {/* Left: List of scenarios */}
      <div style={{ width: "350px", flexShrink: 0, overflow: "auto", borderRight: "1px solid #222", paddingRight: "16px" }}>
        <h3 style={{ fontSize: "13px", fontWeight: 600, color: "#fff", marginBottom: "12px", textTransform: "uppercase", letterSpacing: "0.05em" }}>
          Scénáře
        </h3>
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {EMAIL_SCENARIOS.map(s => {
            const tpl = tplByKey(s.key);
            const isSelected = selectedKey === s.key;
            return (
              <button
                key={s.key}
                onClick={() => selectScenario(s.key)}
                style={{
                  padding: "16px",
                  background: isSelected ? "#0B99FC20" : "#0f0f0f",
                  border: isSelected ? "1px solid #0B99FC" : "1px solid #333",
                  borderRadius: "6px",
                  textAlign: "left",
                  cursor: "pointer",
                  transition: "all 150ms ease",
                }}
                onMouseEnter={(e) => {
                  if (!isSelected) {
                    (e.currentTarget as HTMLButtonElement).style.borderColor = "#666";
                    (e.currentTarget as HTMLButtonElement).style.background = "#1a1a1a";
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) {
                    (e.currentTarget as HTMLButtonElement).style.borderColor = "#333";
                    (e.currentTarget as HTMLButtonElement).style.background = "#0f0f0f";
                  }
                }}
              >
                <div style={{ fontSize: "13px", fontWeight: 600, color: "#fff", marginBottom: "6px" }}>
                  {s.label}
                </div>
                <div style={{ fontSize: "12px", color: "#666" }}>
                  {s.description}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Email edit + preview */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, overflow: "hidden" }}>
        {selectedKey && scenario && currentTpl ? (
          <>
            {/* Header with scenario name */}
            <div style={{ marginBottom: "16px", paddingBottom: "12px", borderBottom: "1px solid #222" }}>
              <h2 style={{ fontSize: "16px", fontWeight: 600, color: "#fff", margin: 0, marginBottom: "4px" }}>
                {scenario.label}
              </h2>
              <p style={{ fontSize: "12px", color: "#666", margin: 0 }}>
                {scenario.description}
              </p>
            </div>

            {/* Main content area - split into edit form (left) and preview (right) */}
            <div style={{ display: "flex", gap: "16px", flex: 1, minHeight: 0 }}>
              {/* Edit form - left side */}
              <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, overflow: "auto", paddingRight: "8px" }}>
                <div style={{ marginBottom: "20px" }}>
                  <label style={{ display: "block", marginBottom: "8px", fontSize: "13px", color: "#999", fontWeight: 600 }}>
                    Předmět emailu
                  </label>
                  <input
                    value={editForm.subject}
                    onChange={e => setEditForm(f => ({ ...f, subject: e.target.value }))}
                    style={{ width: "100%", padding: "14px 14px", background: "#111", border: "1px solid #333", color: "#fff", borderRadius: "4px", fontSize: "15px", boxSizing: "border-box" }}
                  />
                  <p style={{ margin: "8px 0 0", fontSize: "12px", color: "#555" }}>
                    Placeholdery: {"id"} = číslo objednávky, {"datum"} = datum
                  </p>
                </div>

                <div style={{ marginBottom: "20px", flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
                  <label style={{ display: "block", marginBottom: "8px", fontSize: "13px", color: "#999", fontWeight: 600 }}>
                    Úvodní text emailu
                  </label>
                  <textarea
                    value={editForm.intro_text}
                    onChange={e => setEditForm(f => ({ ...f, intro_text: e.target.value }))}
                    style={{ flex: 1, padding: "14px 14px", background: "#111", border: "1px solid #333", color: "#fff", borderRadius: "4px", fontSize: "15px", resize: "none", minHeight: 0, boxSizing: "border-box", lineHeight: "1.8" }}
                  />
                  <p style={{ margin: "8px 0 0", fontSize: "12px", color: "#555" }}>
                    Placeholdery: {"id"}, {"datum"}
                  </p>
                </div>

                <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    style={{
                      padding: "10px 16px",
                      background: "#0B99FC",
                      color: "#000",
                      border: "none",
                      borderRadius: "4px",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: saving ? "wait" : "pointer",
                      opacity: saving ? 0.6 : 1,
                    }}
                  >
                    {saving ? "Ukládám..." : saveOk ? "Uloženo " : "Uložit šablonu"}
                  </button>
                  <button
                    onClick={handleEmailPreview}
                    disabled={loadingPreview}
                    style={{
                      padding: "10px 16px",
                      background: "#222",
                      color: "#fff",
                      border: "1px solid #444",
                      borderRadius: "4px",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: loadingPreview ? "wait" : "pointer",
                      opacity: loadingPreview ? 0.6 : 1,
                    }}
                  >
                    {loadingPreview ? "Načítám..." : "Obnovit náhled"}
                  </button>
                </div>
              </div>

              {/* Preview - right side */}
              <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 300, minHeight: 0, background: "#0a0a0a", border: "1px solid #222", borderRadius: "6px", overflow: "hidden" }}>
                <div style={{ padding: "12px", borderBottom: "1px solid #222", fontSize: "11px", color: "#666", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Náhled emailu
                </div>
                <div style={{ flex: 1, overflow: "auto", background: "#000", minHeight: "600px" }}>
                  {previewHtml ? (
                    <iframe srcDoc={previewHtml} style={{ width: "100%", height: "100%", border: "none", display: "block" }} title="Náhled emailu" />
                  ) : (
                    <div style={{ padding: "24px", textAlign: "center", color: "#555", fontSize: "12px" }}>
                      Načítání...
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        ) : (
          <div style={{ color: "#555", fontSize: "13px", textAlign: "center", padding: "40px 20px" }}>
            Vyberte scénář ze seznamu
          </div>
        )}
      </div>
    </div>
  );
}

function PromoCodesTab() {
  const [codes, setCodes] = useState<{ id: number; code: string; discount_percent: number; is_active: boolean; created_at: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ code: "", discountPercent: 10, isActive: true });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/promo-codes", { credentials: "include" });
      if (!res.ok) throw new Error();
      setCodes(await res.json());
    } catch {
      setError("Nepodařilo se načíst promo kódy.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!form.code.trim()) { setFormError("Kód je povinný."); return; }
    if (form.discountPercent < 1 || form.discountPercent > 100) { setFormError("Sleva musí být 1–100 %."); return; }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/promo-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ code: form.code.trim().toUpperCase(), discountPercent: form.discountPercent, isActive: form.isActive }),
      });
      if (!res.ok) { const d = await res.json(); setFormError(d.error || "Chyba při ukládání."); return; }
      setForm({ code: "", discountPercent: 10, isActive: true });
      await load();
    } catch {
      setFormError("Chyba při ukládání.");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (id: number, current: boolean) => {
    try {
      const res = await fetch(`/api/admin/promo-codes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ isActive: !current }),
      });
      if (!res.ok) throw new Error();
      setCodes(prev => prev.map(c => c.id === id ? { ...c, is_active: !current } : c));
    } catch {
      alert("Nepodařilo se aktualizovat stav.");
    }
  };

  const handleDelete = async (id: number, code: string) => {
    if (!confirm(`Smazat kód „${code}"?`)) return;
    try {
      await fetch(`/api/admin/promo-codes/${id}`, { method: "DELETE", credentials: "include" });
      setCodes(prev => prev.filter(c => c.id !== id));
    } catch {
      alert("Nepodařilo se smazat kód.");
    }
  };

  const cellStyle: React.CSSProperties = { padding: "10px 14px", borderBottom: "1px solid #1a1a1a", fontSize: "13px", verticalAlign: "middle" };
  const headStyle: React.CSSProperties = { ...cellStyle, color: DESIGN_SYSTEM.colors.textSecondary, fontWeight: 400, fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.05em", borderBottom: "1px solid #222" };

  return (
    <div>
      {/* Add form */}
      <form onSubmit={handleAdd} style={{ marginBottom: "28px", padding: "16px", border: "1px solid #222", borderRadius: "3px", background: "#111111" }}>
        <div style={{ fontSize: "11px", color: DESIGN_SYSTEM.colors.textSecondary, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: "14px" }}>Nový promo kód</div>
        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 160px" }}>
            <label style={{ display: "block", fontSize: "11px", color: DESIGN_SYSTEM.colors.textSecondary, marginBottom: "4px" }}>KÓD</label>
            <input
              data-testid="input-promo-code"
              value={form.code}
              onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="napr. LETO2025"
              style={{ width: "100%", background: "#161616", border: "1px solid #333", color: DESIGN_SYSTEM.colors.textPrimary, padding: "8px 10px", fontSize: "13px", borderRadius: "2px", fontFamily: "inherit", textTransform: "uppercase" }}
            />
          </div>
          <div style={{ flex: "0 0 120px" }}>
            <label style={{ display: "block", fontSize: "11px", color: DESIGN_SYSTEM.colors.textSecondary, marginBottom: "4px" }}>SLEVA (%)</label>
            <input
              data-testid="input-promo-discount"
              type="number"
              min={1}
              max={100}
              value={form.discountPercent}
              onChange={e => setForm({ ...form, discountPercent: Number(e.target.value) })}
              style={{ width: "100%", background: "#161616", border: "1px solid #333", color: DESIGN_SYSTEM.colors.textPrimary, padding: "8px 10px", fontSize: "13px", borderRadius: "2px", fontFamily: "inherit" }}
            />
          </div>
          <div style={{ flex: "0 0 auto", display: "flex", alignItems: "center", gap: "8px", paddingBottom: "2px" }}>
            <input
              data-testid="checkbox-promo-active"
              type="checkbox"
              id="promo-active"
              checked={form.isActive}
              onChange={e => setForm({ ...form, isActive: e.target.checked })}
              style={{ accentColor: DESIGN_SYSTEM.colors.textPrimary, width: "14px", height: "14px" }}
            />
            <label htmlFor="promo-active" style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary, cursor: "pointer" }}>Aktivní</label>
          </div>
          <button
            data-testid="button-add-promo"
            type="submit"
            disabled={saving}
            style={{ flex: "0 0 auto", padding: "8px 20px", background: saving ? "#222" : DESIGN_SYSTEM.colors.textPrimary, color: saving ? DESIGN_SYSTEM.colors.textSecondary : "#000", border: "none", borderRadius: "2px", fontSize: "12px", cursor: saving ? "not-allowed" : "pointer", fontFamily: "inherit", letterSpacing: "0.04em" }}
          >
            {saving ? "Ukládám…" : "Přidat kód"}
          </button>
        </div>
        {formError && <div style={{ marginTop: "8px", color: "#ff4444", fontSize: "12px" }}>{formError}</div>}
      </form>

      {/* Table */}
      {loading ? (
        <div style={{ color: "#555", fontSize: "13px" }}>Načítám…</div>
      ) : error ? (
        <div style={{ color: "#ff4444", fontSize: "13px" }}>{error}</div>
      ) : codes.length === 0 ? (
        <div style={{ color: "#555", fontSize: "13px" }}>Žádné promo kódy.</div>
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ ...headStyle, textAlign: "left" }}>Kód</th>
              <th style={{ ...headStyle, textAlign: "left" }}>Sleva</th>
              <th style={{ ...headStyle, textAlign: "left" }}>Stav</th>
              <th style={{ ...headStyle, textAlign: "left" }}>Vytvořeno</th>
              <th style={{ ...headStyle, textAlign: "right" }}>Akce</th>
            </tr>
          </thead>
          <tbody>
            {codes.map(c => (
              <tr key={c.id} style={{ background: "transparent" }}>
                <td style={{ ...cellStyle, fontFamily: "monospace", fontSize: "14px", letterSpacing: "0.06em", color: DESIGN_SYSTEM.colors.textPrimary }} data-testid={`text-promo-code-${c.id}`}>{c.code}</td>
                <td style={{ ...cellStyle, color: DESIGN_SYSTEM.colors.textPrimary }} data-testid={`text-promo-discount-${c.id}`}>{c.discount_percent} %</td>
                <td style={cellStyle}>
                  <button
                    data-testid={`button-toggle-promo-${c.id}`}
                    onClick={() => toggleActive(c.id, c.is_active)}
                    style={{
                      padding: "3px 10px",
                      fontSize: "11px",
                      border: `1px solid ${c.is_active ? "#3a3" : "#444"}`,
                      borderRadius: "2px",
                      background: c.is_active ? "rgba(50,170,50,0.12)" : "transparent",
                      color: c.is_active ? "#4d4" : DESIGN_SYSTEM.colors.textSecondary,
                      cursor: "pointer",
                      fontFamily: "inherit",
                      letterSpacing: "0.03em",
                    }}
                  >
                    {c.is_active ? "Aktivní" : "Neaktivní"}
                  </button>
                </td>
                <td style={{ ...cellStyle, color: "#555", fontSize: "12px" }}>
                  {new Date(c.created_at).toLocaleDateString("cs-CZ")}
                </td>
                <td style={{ ...cellStyle, textAlign: "right" }}>
                  <button
                    data-testid={`button-delete-promo-${c.id}`}
                    onClick={() => handleDelete(c.id, c.code)}
                    style={{ background: "transparent", border: "1px solid #333", color: DESIGN_SYSTEM.colors.textSecondary, padding: "3px 10px", fontSize: "11px", borderRadius: "2px", cursor: "pointer", fontFamily: "inherit" }}
                  >
                    Smazat
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function SlevyAKuponyTab({ settings, onRefresh }: { settings: Record<string, string>; onRefresh: () => Promise<void> }) {
  const [activeSub, setActiveSub] = useState<"promo" | "slevy">("promo");

  return (
    <div>
      <div style={{
        display: "flex",
        gap: "4px",
        padding: "4px",
        background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(255,255,255,0.07)",
        borderRadius: "8px",
        marginBottom: "24px",
        width: "fit-content",
      }}>
        <button
          onClick={() => setActiveSub("promo")}
          style={{
            padding: "6px 14px",
            fontSize: "12px",
            fontFamily: "inherit",
            border: "none",
            borderRadius: "6px",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            background: activeSub === "promo" ? "rgba(255,255,255,0.1)" : "transparent",
            color: activeSub === "promo" ? DESIGN_SYSTEM.colors.textPrimary : "#888",
            fontWeight: activeSub === "promo" ? 600 : 400,
          }}
        >
          <Tag size={13} />
          Slevové kódy (Kupóny do košíku)
        </button>
        <button
          onClick={() => setActiveSub("slevy")}
          style={{
            padding: "6px 14px",
            fontSize: "12px",
            fontFamily: "inherit",
            border: "none",
            borderRadius: "6px",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            background: activeSub === "slevy" ? "rgba(255,255,255,0.1)" : "transparent",
            color: activeSub === "slevy" ? DESIGN_SYSTEM.colors.textPrimary : "#888",
            fontWeight: activeSub === "slevy" ? 600 : 400,
          }}
        >
          <Zap size={13} />
          Plošná sleva (Banner & Odpočet na webu)
        </button>
      </div>

      {activeSub === "promo" && <PromoCodesTab />}
      {activeSub === "slevy" && <SlevyTab settings={settings} onRefresh={onRefresh} />}
    </div>
  );
}

type MktSubTab = "prehled" | "odberatele" | "journeys" | "kampane" | "sablony" | "emaily" | "analytika" | "discounts" | "email-activity" | "slow-drip";

function MarketingTab({ settings, onRefresh, initialSub }: { settings: Record<string, string>; onRefresh: () => Promise<void>; initialSub?: MktSubTab }) {
  const [sub, setSub] = useState<MktSubTab>(initialSub || "prehled");
  const [analytics, setAnalytics] = useState<any>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [marketingMode, setMarketingMode] = useState<"production" | "test">("test");
  const [marketingTestRecipient, setMarketingTestRecipient] = useState<string>("");
  const [modeChanging, setModeChanging] = useState(false);

  useEffect(() => {
    fetch("/api/marketing/settings", { credentials: "include" })
      .then(r => r.ok ? r.json() : {})
      .then(d => {
        setMarketingMode(d.marketing_email_mode === "production" ? "production" : "test");
        setMarketingTestRecipient(d.marketing_test_recipients || "");
      })
      .catch(() => {});
  }, []);

  const toggleMarketingMode = async () => {
    const nextMode = marketingMode === "production" ? "test" : "production";
    if (nextMode === "production") {
      if (!confirm("OPRAVDU přepnout na PRODUKČNÍ režim? Všechny e-maily v kampaních a journeys budou odcházet skutečným odběratelům!")) {
        return;
      }
    }
    setModeChanging(true);
    try {
      await fetch("/api/marketing/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ marketingEmailMode: nextMode, marketingTestRecipients: marketingTestRecipient }),
      });
      setMarketingMode(nextMode);
    } finally {
      setModeChanging(false);
    }
  };

  const loadAnalytics = async () => {
    setAnalyticsLoading(true);
    try {
      const res = await fetch("/api/admin/analytics", { credentials: "include" });
      if (res.ok) setAnalytics(await res.json());
    } catch {}
    setAnalyticsLoading(false);
  };

  useEffect(() => { loadAnalytics(); }, []);

  const SUB_TABS: { id: MktSubTab; label: string }[] = [
    { id: "prehled",    label: "Přehled" },
    { id: "odberatele", label: "Odběratelé" },
    { id: "journeys",   label: "Journeys" },
    { id: "kampane",    label: "Kampaně" },
    { id: "email-activity", label: "Email Aktivita" },
    { id: "sablony",    label: "Šablony" },
    { id: "emaily",     label: "E-maily" },
    { id: "slow-drip",  label: "Slow Drip" },
    { id: "analytika",  label: "Analytika" },
    { id: "discounts",  label: "Slevy & Kupóny" },
  ];

  const PAGE_LABELS: Record<string, string> = {
    "/": "Domovská stránka",
    "/beaty": "Beaty",
    "/zvuky": "Zvuky",
    "/kosik": "Košík",
    "/pokladna": "Pokladna",
    "/ucet": "Účet",
    "/ulozeno": "Uložené",
    "/prihlasit-se": "Přihlášení",
  };

  const formatPath = (path: string) => {
    if (PAGE_LABELS[path]) return PAGE_LABELS[path];
    if (path.startsWith("/produkt/")) {
      const parts = path.split("/");
      return `Produkt – ${parts[2] === "beat" ? "Beat" : "Kit"} #${parts[3] || ""}`;
    }
    return path;
  };

  const formatDate = (d: string) => {
    const date = new Date(d);
    return date.toLocaleDateString("cs-CZ", { day: "numeric", month: "short" });
  };

  const maxViews = analytics?.topPages?.length > 0
    ? Math.max(...analytics.topPages.map((p: any) => parseInt(p.views)))
    : 1;

  const maxDailyViews = analytics?.dailyTrend?.length > 0
    ? Math.max(...analytics.dailyTrend.map((d: any) => parseInt(d.views)))
    : 1;

  const card: React.CSSProperties = {
    background: "rgba(255,255,255,0.03)",
    border: "1px solid rgba(255,255,255,0.07)",
    borderRadius: "14px",
    padding: "22px 24px",
    backdropFilter: "blur(8px)",
  };

  const statLabel: React.CSSProperties = {
    fontSize: "11px",
    color: "#555",
    textTransform: "uppercase",
    letterSpacing: "0.1em",
    fontWeight: 600,
    marginBottom: "8px",
  };

  const statValue: React.CSSProperties = {
    fontSize: "34px",
    fontWeight: 700,
    color: DESIGN_SYSTEM.colors.textPrimary,
    lineHeight: 1,
    letterSpacing: "-0.02em",
  };

  return (
    <div style={{ paddingBottom: "60px" }}>
      {/* ── Page header with live visitor pill ── */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: "28px", gap: "16px", flexWrap: "wrap" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "22px", fontWeight: 700, letterSpacing: "-0.01em", color: DESIGN_SYSTEM.colors.textPrimary }}>Marketing</h1>
          <p style={{ margin: "6px 0 0", fontSize: "13px", color: "#444" }}>Analytika, slevy, SEO a e-mailové šablony</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <button
            onClick={toggleMarketingMode}
            disabled={modeChanging}
            title={marketingMode === "production" ? "Klikněte pro přepnutí do Testovacího režimu" : "Klikněte pro přepnutí do Produkčního režimu"}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              padding: "6px 14px",
              borderRadius: "999px",
              border: marketingMode === "production" ? "1px solid rgba(34,197,94,0.4)" : "1px solid rgba(234,179,8,0.4)",
              background: marketingMode === "production" ? "rgba(34,197,94,0.12)" : "rgba(234,179,8,0.12)",
              color: marketingMode === "production" ? "#4ade80" : "#facc15",
              fontSize: "12px",
              fontWeight: 600,
              cursor: modeChanging ? "wait" : "pointer",
              transition: "all 0.2s",
            }}
          >
            <span style={{
              width: "7px", height: "7px", borderRadius: "50%",
              background: marketingMode === "production" ? "#22c55e" : "#eab308",
              boxShadow: marketingMode === "production" ? "0 0 8px #22c55e" : "0 0 8px #eab308",
              flexShrink: 0,
            }} />
            <span>{modeChanging ? "Měním…" : marketingMode === "production" ? "PRODUKČNÍ REŽIM" : "TESTOVACÍ REŽIM"}</span>
            <span style={{ fontSize: "10px", opacity: 0.7, textDecoration: "underline", marginLeft: "2px" }}>
              (přepnout)
            </span>
          </button>

          {!analyticsLoading && analytics && (
            <div style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              padding: "6px 14px 6px 10px",
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: "999px",
              backdropFilter: "blur(12px)",
              fontSize: "13px",
              color: DESIGN_SYSTEM.colors.textPrimary,
              whiteSpace: "nowrap",
            }}>
              <span style={{
                width: "7px", height: "7px", borderRadius: "50%",
                background: "#22c55e",
                boxShadow: "0 0 6px #22c55e",
                flexShrink: 0,
                animation: "pulse-green 2s infinite",
              }} />
              <span style={{ fontWeight: 600, color: DESIGN_SYSTEM.colors.textPrimary }}>{analytics.uniqueSessions7d.toLocaleString("cs-CZ")}</span>
              <span style={{ color: "#555" }}>návštěvníků</span>
              <span style={{ color: DESIGN_SYSTEM.colors.border, margin: "0 2px" }}>·</span>
              <span style={{ color: DESIGN_SYSTEM.colors.textSecondary }}>7 dní</span>
            </div>
          )}
        </div>
      </div>

      {/* ── Sub-tab nav ── */}
      <div style={{
        display: "flex",
        gap: "2px",
        padding: "4px",
        background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(255,255,255,0.07)",
        borderRadius: "10px",
        marginBottom: "32px",
        width: "fit-content",
        flexWrap: "wrap",
      }}>
        {SUB_TABS.map(({ id, label }) => {
          const active = sub === id;
          return (
            <button
              key={id}
              onClick={() => setSub(id)}
              style={{
                padding: "7px 16px",
                fontSize: "13px",
                fontFamily: "inherit",
                border: "none",
                borderRadius: "7px",
                cursor: "pointer",
                transition: "all 140ms",
                background: active ? "rgba(255,255,255,0.1)" : "transparent",
                color: active ? DESIGN_SYSTEM.colors.textPrimary : "#555",
                fontWeight: active ? 600 : 400,
                letterSpacing: "0.01em",
              }}
              onMouseEnter={e => { if (!active) (e.currentTarget as HTMLButtonElement).style.color = DESIGN_SYSTEM.colors.textSecondary; }}
              onMouseLeave={e => { if (!active) (e.currentTarget as HTMLButtonElement).style.color = "#555"; }}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* ── ANALYTIKA ── */}
      {sub === "analytika" && (
        <div>
          {analyticsLoading ? (
            <div style={{ color: "#444", fontSize: "13px", padding: "40px 0", textAlign: "center" }}>Načítám data…</div>
          ) : !analytics ? (
            <div style={{ color: "#ff4444", fontSize: "13px" }}>Nepodařilo se načíst analytiku.</div>
          ) : (
            <>
              {/* Stat cards */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: "14px", marginBottom: "28px" }}>
                <div style={card}>
                  <div style={statLabel}>Dnes</div>
                  <div style={statValue}>{analytics.totalToday.toLocaleString("cs-CZ")}</div>
                  <div style={{ fontSize: "12px", color: "#555", marginTop: "6px" }}>zobrazení stránek</div>
                </div>
                <div style={card}>
                  <div style={statLabel}>7 dní – návštěvníci</div>
                  <div style={statValue}>{analytics.uniqueSessions7d.toLocaleString("cs-CZ")}</div>
                  <div style={{ fontSize: "12px", color: "#555", marginTop: "6px" }}>unikátních relací</div>
                </div>
                <div style={card}>
                  <div style={statLabel}>7 dní – zobrazení</div>
                  <div style={statValue}>{analytics.totalVisits7d.toLocaleString("cs-CZ")}</div>
                  <div style={{ fontSize: "12px", color: "#555", marginTop: "6px" }}>celkem pageviewů</div>
                </div>
                <div style={card}>
                  <div style={statLabel}>30 dní – návštěvníci</div>
                  <div style={statValue}>{analytics.uniqueSessions30d.toLocaleString("cs-CZ")}</div>
                  <div style={{ fontSize: "12px", color: "#555", marginTop: "6px" }}>unikátních relací</div>
                </div>
              </div>

              {/* Daily trend + top pages side by side */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px", marginBottom: "14px" }}>

                {/* Daily trend chart */}
                <div style={{ ...card, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
                    <div>
                      <div style={{ fontSize: "13px", fontWeight: 600, color: DESIGN_SYSTEM.colors.textPrimary }}>Denní trend</div>
                      <div style={{ fontSize: "11px", color: "#444", marginTop: "2px" }}>zobrazení za posledních 14 dní</div>
                    </div>
                    <button
                      onClick={loadAnalytics}
                      style={{ background: "none", border: "1px solid #222", color: "#555", padding: "4px 10px", borderRadius: "6px", cursor: "pointer", fontSize: "11px", fontFamily: "inherit" }}
                    >
                      Obnovit
                    </button>
                  </div>
                  {analytics.dailyTrend.length === 0 ? (
                    <div style={{ color: DESIGN_SYSTEM.colors.border, fontSize: "13px", textAlign: "center", padding: "32px 0" }}>Zatím žádná data</div>
                  ) : (
                    <div style={{ display: "flex", alignItems: "flex-end", gap: "4px", height: "90px" }}>
                      {analytics.dailyTrend.map((day: any, i: number) => {
                        const pct = maxDailyViews > 0 ? (parseInt(day.views) / maxDailyViews) * 100 : 0;
                        const isToday = i === analytics.dailyTrend.length - 1;
                        return (
                          <div
                            key={day.date}
                            title={`${formatDate(day.date)}: ${day.views} zobrazení, ${day.visitors} návštěvníků`}
                            style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", cursor: "default" }}
                          >
                            <div style={{
                              width: "100%",
                              height: `${Math.max(pct, 4)}%`,
                              minHeight: "3px",
                              background: isToday
                                ? "linear-gradient(to top, #6366f1, #818cf8)"
                                : "rgba(255,255,255,0.12)",
                              borderRadius: "3px 3px 0 0",
                              transition: "height 0.4s ease",
                            }} />
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {analytics.dailyTrend.length > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", marginTop: "8px" }}>
                      <span style={{ fontSize: "10px", color: DESIGN_SYSTEM.colors.border }}>{formatDate(analytics.dailyTrend[0].date)}</span>
                      <span style={{ fontSize: "10px", color: "#555" }}>dnes</span>
                    </div>
                  )}
                </div>

                {/* Avg pages per visitor card */}
                <div style={{ ...card, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                  <div style={{ fontSize: "13px", fontWeight: 600, color: DESIGN_SYSTEM.colors.textPrimary, marginBottom: "6px" }}>Průměrné stránky / návštěva</div>
                  <div style={{ fontSize: "52px", fontWeight: 800, color: DESIGN_SYSTEM.colors.textPrimary, letterSpacing: "-0.03em", lineHeight: 1 }}>
                    {analytics.uniqueSessions7d > 0
                      ? (analytics.totalVisits7d / analytics.uniqueSessions7d).toFixed(1)
                      : "—"}
                  </div>
                  <div style={{ fontSize: "12px", color: "#444", marginTop: "8px" }}>stránek za relaci (7 dní)</div>
                  <div style={{ marginTop: "20px", height: "2px", background: "rgba(255,255,255,0.05)", borderRadius: "1px", overflow: "hidden" }}>
                    <div style={{
                      height: "100%",
                      width: analytics.uniqueSessions7d > 0
                        ? `${Math.min((analytics.totalVisits7d / analytics.uniqueSessions7d / 10) * 100, 100)}%`
                        : "0%",
                      background: "linear-gradient(to right, #6366f1, #818cf8)",
                      borderRadius: "1px",
                    }} />
                  </div>
                </div>
              </div>

              {/* Top pages bar chart */}
              <div style={card}>
                <div style={{ marginBottom: "20px" }}>
                  <div style={{ fontSize: "13px", fontWeight: 600, color: DESIGN_SYSTEM.colors.textPrimary }}>Nejnavštěvovanější stránky</div>
                  <div style={{ fontSize: "11px", color: "#444", marginTop: "2px" }}>zobrazení za posledních 7 dní</div>
                </div>
                {analytics.topPages.length === 0 ? (
                  <div style={{ color: DESIGN_SYSTEM.colors.border, fontSize: "13px", textAlign: "center", padding: "24px 0" }}>Zatím žádná data — stránky se začnou zobrazovat po prvních návštěvách</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {analytics.topPages.map((page: any, i: number) => {
                      const pct = maxViews > 0 ? (parseInt(page.views) / maxViews) * 100 : 0;
                      const isTop = i === 0;
                      return (
                        <div key={page.path} style={{ display: "grid", gridTemplateColumns: "180px 1fr 60px 60px", alignItems: "center", gap: "12px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                            <span style={{
                              fontSize: "10px", fontWeight: 700, color: isTop ? "#818cf8" : DESIGN_SYSTEM.colors.border,
                              width: "18px", textAlign: "right", flexShrink: 0,
                            }}>#{i + 1}</span>
                            <span style={{
                              fontSize: "12px", color: DESIGN_SYSTEM.colors.textPrimary, whiteSpace: "nowrap", overflow: "hidden",
                              textOverflow: "ellipsis", fontFamily: "monospace",
                            }} title={page.path}>
                              {formatPath(page.path)}
                            </span>
                          </div>
                          <div style={{ height: "6px", background: "rgba(255,255,255,0.05)", borderRadius: "3px", overflow: "hidden" }}>
                            <div style={{
                              height: "100%",
                              width: `${pct}%`,
                              background: isTop
                                ? "linear-gradient(to right, #6366f1, #818cf8)"
                                : "rgba(255,255,255,0.18)",
                              borderRadius: "3px",
                              transition: "width 0.5s ease",
                            }} />
                          </div>
                          <div style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textPrimary, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                            {parseInt(page.views).toLocaleString("cs-CZ")}
                          </div>
                          <div style={{ fontSize: "11px", color: "#444", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                            {parseInt(page.unique_visitors).toLocaleString("cs-CZ")} uniq
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div style={{ marginTop: "16px", paddingTop: "14px", borderTop: "1px solid rgba(255,255,255,0.05)", display: "flex", gap: "24px" }}>
                  <div style={{ fontSize: "11px", color: "#444" }}>
                    <span style={{ display: "inline-block", width: "28px", height: "4px", background: "linear-gradient(to right, #6366f1, #818cf8)", borderRadius: "2px", verticalAlign: "middle", marginRight: "6px" }} />
                    Nejnavštěvovanější stránka
                  </div>
                  <div style={{ fontSize: "11px", color: "#444" }}>
                    <span style={{ display: "inline-block", width: "28px", height: "4px", background: "rgba(255,255,255,0.18)", borderRadius: "2px", verticalAlign: "middle", marginRight: "6px" }} />
                    Ostatní stránky
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {sub === "discounts"  && <SlevyAKuponyTab settings={settings} onRefresh={onRefresh} />}
      {sub === "prehled"    && <MarketingPrehledTab />}
      {sub === "odberatele" && <OdberateleTab />}
      {sub === "journeys"   && <JourneysTab />}
      {sub === "kampane"    && <Campaigns />}
      {sub === "email-activity" && <EmailActivityTab />}
      {sub === "sablony"    && <SablonyTab />}
      {sub === "emaily"     && <EmailsTab />}
      {sub === "slow-drip"  && <SlowDripTab onNavigateToCampaigns={() => setSub("kampane")} />}
    </div>
  );
}

// ── Marketing → Přehled ──────────────────────────────────────────────────────
function MarketingPrehledTab() {
  const [overview, setOverview] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [refreshing, setRefreshing] = useState(false);

  const fetchOverview = (isManual = false) => {
    if (isManual) setRefreshing(true);
    fetch("/api/marketing/overview", { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data) {
          setOverview(data);
          setLastRefreshed(new Date());
        }
        setLoading(false);
      })
      .catch(() => setLoading(false))
      .finally(() => {
        if (isManual) setRefreshing(false);
      });
  };

  useEffect(() => {
    fetchOverview();
    const interval = setInterval(() => fetchOverview(false), 15000);
    return () => clearInterval(interval);
  }, []);

  const card: React.CSSProperties = {
    background: "rgba(255,255,255,0.03)",
    border: "1px solid rgba(255,255,255,0.07)",
    borderRadius: "14px",
    padding: "22px 24px",
    position: "relative",
    overflow: "hidden",
  };
  const statLabel: React.CSSProperties = { fontSize: "11px", color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 600, marginBottom: "8px" };
  const statValue: React.CSSProperties = { fontSize: "28px", fontWeight: 700, color: DESIGN_SYSTEM.colors.textPrimary, lineHeight: 1.1, letterSpacing: "-0.02em" };

  if (loading) return <div style={{ color: "#444", fontSize: "13px", padding: "40px 0", textAlign: "center" }}>Načítám data…</div>;
  if (!overview) return <div style={{ color: "#ff4444", fontSize: "13px" }}>Nepodařilo se načíst přehled.</div>;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px", flexWrap: "wrap", gap: "10px" }}>
        <p style={{ color: "#888", fontSize: "12px", margin: 0 }}>
          Přehled marketingového systému — odběratelé, platící zákazníci, free downloaders a e-mailová aktivita.
        </p>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <span style={{ fontSize: "11px", color: "#666", display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#24e053", display: "inline-block", boxShadow: "0 0 6px rgba(36,224,83,0.6)" }} />
            Auto-obnovení (15s) • {lastRefreshed.toLocaleTimeString("cs-CZ")}
          </span>
          <button
            onClick={() => fetchOverview(true)}
            disabled={refreshing}
            style={{
              padding: "4px 10px",
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: "6px",
              color: "#ccc",
              fontSize: "11px",
              cursor: refreshing ? "default" : "pointer",
            }}
          >
            {refreshing ? "Aktualizuji…" : "↻ Obnovit"}
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "14px", marginBottom: "20px" }}>
        <div style={card}>
          <div style={statLabel}>Odběratelé celkem</div>
          <div style={statValue}>{(overview.totalSubscribers ?? 0).toLocaleString("cs-CZ")}</div>
          <div style={{ fontSize: "11px", color: "#666", marginTop: "6px" }}>Všichni v databázi</div>
        </div>

        <div style={{ ...card, borderColor: "rgba(11,153,252,0.25)", background: "rgba(11,153,252,0.04)" }}>
          <div style={{ ...statLabel, color: "#0B99FC" }}>Aktivní marketing (souhlas)</div>
          <div style={{ ...statValue, color: "#fff" }}>{(overview.marketingSubscribers ?? 0).toLocaleString("cs-CZ")}</div>
          <div style={{ fontSize: "11px", color: "#0B99FC", marginTop: "6px" }}>Příjemci kampaní</div>
        </div>

        <div style={{ ...card, borderColor: "rgba(36,224,83,0.25)", background: "rgba(36,224,83,0.04)" }}>
          <div style={{ ...statLabel, color: "#24e053" }}>Platící zákazníci</div>
          <div style={{ ...statValue, color: "#24e053" }}>{(overview.paidCustomers ?? 0).toLocaleString("cs-CZ")}</div>
          <div style={{ fontSize: "11px", color: "#888", marginTop: "6px" }}>Objednávky & kupující</div>
        </div>

        <div style={{ ...card, borderColor: "rgba(176,102,255,0.25)", background: "rgba(176,102,255,0.04)" }}>
          <div style={{ ...statLabel, color: "#b066ff" }}>Stahovatelé zdarma</div>
          <div style={{ ...statValue, color: "#d9a8ff" }}>{(overview.freeDownloaders ?? 0).toLocaleString("cs-CZ")}</div>
          <div style={{ fontSize: "11px", color: "#888", marginTop: "6px" }}>BeatStars & web freebies</div>
        </div>

        <div style={card}>
          <div style={statLabel}>Odhlášení</div>
          <div style={statValue}>{(overview.unsubscribed ?? 0).toLocaleString("cs-CZ")}</div>
          <div style={{ fontSize: "11px", color: "#666", marginTop: "6px" }}>Vyřazeni z rozesílek</div>
        </div>

        <div style={card}>
          <div style={statLabel}>Potlačeno (bounce)</div>
          <div style={statValue}>{(overview.suppressed ?? 0).toLocaleString("cs-CZ")}</div>
          <div style={{ fontSize: "11px", color: "#666", marginTop: "6px" }}>Neplatné / vrácené</div>
        </div>

        <div style={card}>
          <div style={statLabel}>Aktivní journeys</div>
          <div style={statValue}>{(overview.activeJourneys ?? 0).toLocaleString("cs-CZ")}</div>
          <div style={{ fontSize: "11px", color: "#666", marginTop: "6px" }}>Automatizace v běhu</div>
        </div>

        <div style={card}>
          <div style={statLabel}>E-maily za 7 dní</div>
          <div style={statValue}>{(overview.emailsSent7d ?? 0).toLocaleString("cs-CZ")}</div>
          <div style={{ fontSize: "11px", color: "#666", marginTop: "6px" }}>Odesláno za týden</div>
        </div>
      </div>

      <div style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "8px" }}>
          <div style={{ fontSize: "13px", fontWeight: 600, color: DESIGN_SYSTEM.colors.textPrimary }}>
            Události e-mailů (posledních 7 dní)
          </div>
          <span style={{ fontSize: "11px", color: "#666" }}>
            Aktivita rozesílek, doručení a zapojení příjemců
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "12px" }}>
          <div style={{ padding: "12px 14px", background: "rgba(11,153,252,0.05)", border: "1px solid rgba(11,153,252,0.18)", borderRadius: "8px" }}>
            <div style={{ fontSize: "11px", color: "#0B99FC", fontWeight: 600, textTransform: "uppercase" }}>Odesláno</div>
            <div style={{ fontSize: "22px", fontWeight: 700, color: "#fff", marginTop: "4px" }}>
              {(overview.eventCounts7d?.["email.sent"] ?? overview.emailsSent7d ?? 0).toLocaleString("cs-CZ")}
            </div>
            <div style={{ fontSize: "10.5px", color: "#888", marginTop: "2px" }}>E-maily opustily server</div>
          </div>

          <div style={{ padding: "12px 14px", background: "rgba(36,224,83,0.05)", border: "1px solid rgba(36,224,83,0.18)", borderRadius: "8px" }}>
            <div style={{ fontSize: "11px", color: "#24e053", fontWeight: 600, textTransform: "uppercase" }}>Doručeno</div>
            <div style={{ fontSize: "22px", fontWeight: 700, color: "#fff", marginTop: "4px" }}>
              {(overview.eventCounts7d?.["email.delivered"] ?? overview.emailsSent7d ?? 0).toLocaleString("cs-CZ")}
            </div>
            <div style={{ fontSize: "10.5px", color: "#888", marginTop: "2px" }}>Přijato schránkami</div>
          </div>

          <div style={{ padding: "12px 14px", background: "rgba(176,102,255,0.05)", border: "1px solid rgba(176,102,255,0.18)", borderRadius: "8px" }}>
            <div style={{ fontSize: "11px", color: "#d9a8ff", fontWeight: 600, textTransform: "uppercase" }}>Otevřeno</div>
            <div style={{ fontSize: "22px", fontWeight: 700, color: "#fff", marginTop: "4px" }}>
              {(overview.eventCounts7d?.["email.opened"] ?? 0).toLocaleString("cs-CZ")}
            </div>
            <div style={{ fontSize: "10.5px", color: "#888", marginTop: "2px" }}>Unikátní otevření</div>
          </div>

          <div style={{ padding: "12px 14px", background: "rgba(255,179,0,0.05)", border: "1px solid rgba(255,179,0,0.18)", borderRadius: "8px" }}>
            <div style={{ fontSize: "11px", color: "#ffb300", fontWeight: 600, textTransform: "uppercase" }}>Prokliknuto</div>
            <div style={{ fontSize: "22px", fontWeight: 700, color: "#fff", marginTop: "4px" }}>
              {(overview.eventCounts7d?.["email.clicked"] ?? 0).toLocaleString("cs-CZ")}
            </div>
            <div style={{ fontSize: "10.5px", color: "#888", marginTop: "2px" }}>Kliknutí na odkaz</div>
          </div>

          <div style={{ padding: "12px 14px", background: "rgba(255,82,82,0.05)", border: "1px solid rgba(255,82,82,0.18)", borderRadius: "8px" }}>
            <div style={{ fontSize: "11px", color: "#ff5252", fontWeight: 600, textTransform: "uppercase" }}>Chyba / Bounce</div>
            <div style={{ fontSize: "22px", fontWeight: 700, color: (overview.eventCounts7d?.["email.bounced"] ?? 0) > 0 ? "#ff5252" : "#fff", marginTop: "4px" }}>
              {(overview.eventCounts7d?.["email.bounced"] ?? 0).toLocaleString("cs-CZ")}
            </div>
            <div style={{ fontSize: "10.5px", color: "#888", marginTop: "2px" }}>Nedoručené e-maily</div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Marketing → Odběratelé ────────────────────────────────────────────────────
function OdberateleTab() {
  const [subscribers, setSubscribers] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<any>(null);
  const pageSize = 50;

  const [importPreview, setImportPreview] = useState<any>(null);
  const [importLoading, setImportLoading] = useState(false);
  const [importRunning, setImportRunning] = useState(false);
  const [importResult, setImportResult] = useState<string | null>(null);
  const [csvImportFile, setCsvImportFile] = useState<File | null>(null);
  const [csvImportStatus, setCsvImportStatus] = useState<string | null>(null);
  const [csvImportRunning, setCsvImportRunning] = useState(false);
  const [doubleOptinSending, setDoubleOptinSending] = useState<number | null>(null);

  const loadImportPreview = () => {
    setImportLoading(true);
    fetch("/api/marketing/import/preview", { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(setImportPreview)
      .catch(() => {})
      .finally(() => setImportLoading(false));
  };

  useEffect(() => { loadImportPreview(); }, []);

  const runImport = async () => {
    if (!confirm("Naimportovat všechny existující zákazníky, zájemce o free a registrované uživatele do marketingového systému?\n\nDůležité: žádný z těchto kontaktů nebude moci dostat marketingový e-mail, dokud explicitně nesouhlasí (nebo dokud mu nenastavíte souhlas ručně). Import pouze zpřístupní kontakty pro tagování a segmentaci.")) return;
    setImportRunning(true);
    setImportResult(null);
    try {
      const res = await fetch("/api/marketing/import/run", { method: "POST", credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import selhal");
      setImportResult(`Hotovo — zpracováno ${data.processed} kontaktů.`);
      loadImportPreview();
      load();
    } catch (err: any) {
      setImportResult(`Chyba: ${err.message}`);
    } finally {
      setImportRunning(false);
    }
  };

  const load = () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), filter, search });
    fetch(`/api/marketing/subscribers?${params}`, { credentials: "include" })
      .then(r => r.ok ? r.json() : { subscribers: [], total: 0 })
      .then(data => { setSubscribers(data.subscribers || []); setTotal(data.total || 0); setLoading(false); })
      .catch(() => setLoading(false));
  };

  useEffect(() => { load(); }, [filter, page]);

  const handleSearch = (e: React.FormEvent) => { e.preventDefault(); setPage(1); load(); };

  // Fetch subscriber detail
  const openSubscriberDetail = (id: number) => {
    fetch(`/api/marketing/subscribers/${id}`, { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(setSelected)
      .catch(() => {});
  };

  const cellStyle: any = { padding: "10px", borderBottom: "1px solid #1e1e1e", verticalAlign: "middle" };
  const FILTERS = [
    { id: "all", label: "Všichni" },
    { id: "subscribed", label: "Přihlášení" },
    { id: "unsubscribed", label: "Odhlášení" },
    { id: "suppressed", label: "Potlačení" },
    { id: "buyers", label: "Kupující" },
    { id: "non_buyers", label: "Nekupující" },
  ];

  return (
    <div>
      {importPreview && (
        <div style={{ background: "rgba(11,153,252,0.05)", border: "1px solid rgba(11,153,252,0.25)", borderRadius: "10px", padding: "16px 18px", marginBottom: "18px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "16px", flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: "13px", fontWeight: 600, color: DESIGN_SYSTEM.colors.textPrimary, marginBottom: "6px" }}>
                Import stávajících kontaktů
              </div>
              <div style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary, lineHeight: 1.6 }}>
                {importPreview.customers} zákazníků · {importPreview.leads} zájemců o free · {importPreview.registeredUsers} registrovaných uživatelů
                {" "}({importPreview.uniqueTotal} unikátních e-mailů, {importPreview.alreadyImported} už v systému, <strong style={{ color: DESIGN_SYSTEM.colors.textPrimary }}>{importPreview.newToImport} nových</strong>)
              </div>
              <div style={{ fontSize: "11px", color: "#f9a825", marginTop: "8px", maxWidth: "520px", lineHeight: 1.5, display: "flex", alignItems: "flex-start", gap: "6px" }}>
                <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: "2px" }} />
                <span>Import pouze zpřístupní kontakty pro tagování a segmentaci — NEPŘIDÁ souhlas s marketingem. Nikomu nic nepřijde, dokud mu ručně nenastavíte souhlas nebo nespustíte samostatnou re-engagement kampaň.</span>
              </div>
            </div>
            <button
              onClick={runImport}
              disabled={importRunning || importLoading || (importPreview.newToImport === 0)}
              className="btn btn-filled"
              style={{ borderRadius: "4px", fontSize: "12px", whiteSpace: "nowrap" }}
            >
              {importRunning ? "Importuji…" : importPreview.newToImport === 0 ? "Vše importováno" : `Importovat ${importPreview.newToImport} kontaktů`}
            </button>
          </div>
          {importResult && (
            <div style={{ marginTop: "10px", fontSize: "12px", color: importResult.startsWith("Chyba") ? "#ff5252" : "#24e053" }}>{importResult}</div>
          )}
        </div>
      )}
      <div style={{ display: "flex", gap: "8px", marginBottom: "16px", flexWrap: "wrap", alignItems: "center" }}>
        {FILTERS.map(f => (
          <button
            key={f.id}
            onClick={() => { setFilter(f.id); setPage(1); }}
            className={filter === f.id ? "btn btn-filled" : "btn"}
            style={{ borderRadius: "4px", fontSize: "12px", ...(filter !== f.id ? { borderColor: DESIGN_SYSTEM.colors.border, color: DESIGN_SYSTEM.colors.textSecondary } : {}) }}
          >
            {f.label}
          </button>
        ))}
        <form onSubmit={handleSearch} style={{ marginLeft: "auto", display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Hledat email nebo jméno…"
            style={{ padding: "7px 10px", fontSize: "12px", background: "#111", border: "1px solid #2a2a2a", borderRadius: "4px", color: "#eee" }}
          />
          <button type="submit" className="btn" style={{ borderRadius: "4px", fontSize: "12px", borderColor: "#444" }}>Hledat</button>
          {/* CSV Export */}
          <a
            href="/api/marketing/subscribers/export.csv"
            download
            className="btn"
            style={{ borderRadius: "4px", fontSize: "12px", borderColor: "#24e053", color: "#24e053", textDecoration: "none", padding: "6px 10px" }}
          >
            ↓ Export CSV
          </a>
          {/* CSV Import */}
          <label style={{ cursor: "pointer" }}>
            <span className="btn" style={{ borderRadius: "4px", fontSize: "12px", borderColor: "#0B99FC", color: "#0B99FC", display: "inline-block", padding: "6px 10px", border: "1px solid #0B99FC" }}>
              ↑ Import CSV
            </span>
            <input
              type="file"
              accept=".csv,text/csv"
              style={{ display: "none" }}
              onChange={async e => {
                const f = e.target.files?.[0];
                if (!f) return;
                setCsvImportFile(f);
                setCsvImportStatus(null);
                setCsvImportRunning(true);
                try {
                  const text = await f.text();
                  const res = await fetch("/api/marketing/subscribers/import-csv", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "include",
                    body: JSON.stringify({ csv: text }),
                  });
                  const data = await res.json();
                  if (!res.ok) throw new Error(data.error || "Import selhal");
                  setCsvImportStatus(`✅ Importováno ${data.imported} kontaktů (přeskočeno ${data.skipped}, chyby ${data.errors})`);
                  load();
                } catch (err: any) {
                  setCsvImportStatus(`❌ ${err.message}`);
                } finally {
                  setCsvImportRunning(false);
                  e.target.value = "";
                }
              }}
            />
          </label>
          {csvImportRunning && <span style={{ fontSize: "11px", color: "#0B99FC" }}>Importuji…</span>}
          {csvImportStatus && !csvImportRunning && <span style={{ fontSize: "11px", color: csvImportStatus.startsWith("❌") ? "#ff5252" : "#24e053" }}>{csvImportStatus}</span>}
        </form>
      </div>

      {loading ? (
        <div style={{ color: "#555", padding: "20px" }}>Načítám…</div>
      ) : subscribers.length === 0 ? (
        <div style={{ color: "#444", padding: "20px" }}>Žádní odběratelé neodpovídá filtru.</div>
      ) : (
        <>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ ...cellStyle, color: "#555", fontSize: "11px", fontWeight: 400, textTransform: "uppercase", textAlign: "left" }}>Email</th>
                <th style={{ ...cellStyle, color: "#555", fontSize: "11px", fontWeight: 400, textTransform: "uppercase", textAlign: "left" }}>Zdroj</th>
                <th style={{ ...cellStyle, color: "#555", fontSize: "11px", fontWeight: 400, textTransform: "uppercase", textAlign: "left" }}>Stav</th>
                <th style={{ ...cellStyle, color: "#555", fontSize: "11px", fontWeight: 400, textTransform: "uppercase", textAlign: "left" }}>Kupující</th>
                <th style={{ ...cellStyle, color: "#555", fontSize: "11px", fontWeight: 400, textTransform: "uppercase", textAlign: "left" }}>Připojen</th>
              </tr>
            </thead>
            <tbody>
              {subscribers.map(s => (
                <tr key={s.id} onClick={() => openSubscriberDetail(s.id)} style={{ cursor: "pointer" }}>
                  <td style={{ ...cellStyle, color: DESIGN_SYSTEM.colors.textPrimary, fontWeight: 500 }}>{s.email}</td>
                  <td style={{ ...cellStyle, color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "12px" }}>{s.first_source}</td>
                  <td style={{ ...cellStyle }}>
                    {s.suppressed_at ? (
                      <span style={{ fontSize: "11px", color: "#ff5252" }}>Potlačeno</span>
                    ) : s.unsubscribed_at ? (
                      <span style={{ fontSize: "11px", color: "#888" }}>Odhlášen</span>
                    ) : s.marketing_consent ? (
                      <span style={{ fontSize: "11px", color: "#24e053" }}>Přihlášen</span>
                    ) : (
                      <span style={{ fontSize: "11px", color: "#555" }}>Bez souhlasu</span>
                    )}
                  </td>
                  <td style={{ ...cellStyle, color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "12px" }}>{s.is_buyer ? "Ano" : "Ne"}</td>
                  <td style={{ ...cellStyle, color: "#555", fontSize: "12px" }}>{new Date(s.created_at).toLocaleDateString("cs-CZ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "14px" }}>
            <span style={{ fontSize: "12px", color: "#555" }}>{total} odběratelů celkem</span>
            <div style={{ display: "flex", gap: "8px" }}>
              <button className="btn" disabled={page <= 1} onClick={() => setPage(p => p - 1)} style={{ borderRadius: "4px", fontSize: "12px", borderColor: "#444" }}>Předchozí</button>
              <button className="btn" disabled={page * pageSize >= total} onClick={() => setPage(p => p + 1)} style={{ borderRadius: "4px", fontSize: "12px", borderColor: "#444" }}>Další</button>
            </div>
          </div>
        </>
      )}

      {selected && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}
          onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}
        >
          <div style={{ background: "#0a0a0a", border: "1px solid #222", borderRadius: "8px", width: "min(640px, 96vw)", maxHeight: "88vh", overflowY: "auto", padding: "20px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px" }}>
              <div>
                <div style={{ fontSize: "16px", fontWeight: 600, color: "#eee" }}>{selected.subscriber.email}</div>
                <div style={{ fontSize: "12px", color: "#555", marginTop: "4px" }}>Připojen {new Date(selected.subscriber.created_at).toLocaleDateString("cs-CZ")} · zdroj: {selected.subscriber.first_source}</div>
              </div>
              <button onClick={() => setSelected(null)} style={{ background: "none", border: "none", color: "#555", fontSize: "20px", cursor: "pointer" }}>×</button>
            </div>

            <div style={{ display: "flex", gap: "8px", marginBottom: "20px", flexWrap: "wrap" }}>
              {!selected.subscriber.marketing_consent ? (
                <button
                  className="btn btn-filled"
                  style={{ borderRadius: "4px", fontSize: "12px" }}
                  onClick={async () => { if (!confirm("Nastavit souhlas s marketingem pro tohoto odběratele ručně? Používejte pouze pokud jste s ním souhlas skutečně získali (např. telefonicky, písemně).")) return; await fetch(`/api/marketing/subscribers/${selected.subscriber.id}/resubscribe`, { method: "POST", credentials: "include" }); openSubscriberDetail(selected.subscriber.id); load(); }}
                >
                  Nastavit souhlas s marketingem
                </button>
              ) : selected.subscriber.unsubscribed_at ? (
                <button
                  className="btn"
                  style={{ borderRadius: "4px", fontSize: "12px", borderColor: "#24e053", color: "#24e053" }}
                  onClick={async () => { await fetch(`/api/marketing/subscribers/${selected.subscriber.id}/resubscribe`, { method: "POST", credentials: "include" }); openSubscriberDetail(selected.subscriber.id); load(); }}
                >
                  Znovu přihlásit
                </button>
              ) : (
                <button
                  className="btn"
                  style={{ borderRadius: "4px", fontSize: "12px", borderColor: "#ff5252", color: "#ff5252" }}
                  onClick={async () => { if (!confirm("Odhlásit tohoto odběratele z marketingu?")) return; await fetch(`/api/marketing/subscribers/${selected.subscriber.id}/unsubscribe`, { method: "POST", credentials: "include" }); openSubscriberDetail(selected.subscriber.id); load(); }}
                >
                  Odhlásit z marketingu
                </button>
              )}
              {/* Double opt-in: only show if no consent yet and not suppressed */}
              {!selected.subscriber.marketing_consent && !selected.subscriber.suppressed_at && (
                <button
                  className="btn"
                  style={{ borderRadius: "4px", fontSize: "12px", borderColor: "#a78bfa", color: "#a78bfa" }}
                  disabled={doubleOptinSending === selected.subscriber.id}
                  onClick={async () => {
                    if (!confirm(`Odeslat potvrzovací e-mail double opt-in na ${selected.subscriber.email}?`)) return;
                    setDoubleOptinSending(selected.subscriber.id);
                    try {
                      const res = await fetch(`/api/marketing/subscribers/${selected.subscriber.id}/send-double-optin`, { method: "POST", credentials: "include" });
                      const d = await res.json();
                      alert(res.ok ? "✅ Potvrzovcí e-mail odeslán." : `❌ ${d.error}`);
                    } catch { alert("❌ Chyba při odesílání"); }
                    finally { setDoubleOptinSending(null); }
                  }}
                >
                  {doubleOptinSending === selected.subscriber.id ? "Odesílám…" : "✉️ Double opt-in e-mail"}
                </button>
              )}
            </div>

            <div style={{ marginBottom: "16px" }}>
              <div style={{ fontSize: "11px", color: "#555", textTransform: "uppercase", marginBottom: "8px" }}>Tagy</div>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {(selected.tags || []).map((t: any) => (
                  <span key={t.id} style={{ fontSize: "11px", padding: "3px 10px", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "999px", color: "#ccc" }}>{t.name}</span>
                ))}
                {(selected.tags || []).length === 0 && <span style={{ fontSize: "12px", color: "#444" }}>Žádné tagy</span>}
              </div>
            </div>

            <div style={{ marginBottom: "16px" }}>
              <div style={{ fontSize: "11px", color: "#555", textTransform: "uppercase", marginBottom: "8px" }}>Objednávky ({selected.orders?.length || 0})</div>
              {(selected.orders || []).length === 0 ? (
                <div style={{ fontSize: "12px", color: "#444" }}>Žádné objednávky</div>
              ) : selected.orders.map((o: any) => (
                <div key={o.id} style={{ fontSize: "12px", color: "#aaa", padding: "4px 0" }}>#{o.id} — {o.status} — {Number(o.total).toLocaleString("cs-CZ")} Kč — {new Date(o.created_at).toLocaleDateString("cs-CZ")}</div>
              ))}
            </div>

            <div>
              <div style={{ fontSize: "11px", color: "#555", textTransform: "uppercase", marginBottom: "8px" }}>Historie e-mailů ({selected.emailSends?.length || 0})</div>
              {(selected.emailSends || []).length === 0 ? (
                <div style={{ fontSize: "12px", color: "#444" }}>Žádné e-maily zatím nebyly odeslány</div>
              ) : selected.emailSends.map((e: any) => (
                <div key={e.id} style={{ fontSize: "12px", color: "#aaa", padding: "4px 0" }}>{e.subject} — {e.status} — {new Date(e.created_at).toLocaleDateString("cs-CZ")}</div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Marketing → Journeys ──────────────────────────────────────────────────
function JourneysTab() {
  const [journeys, setJourneys] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<any>(null);
  const [testEmail, setTestEmail] = useState(() => localStorage.getItem("voodoo808_marketing_test_email") || "");
  const [testSendingStepId, setTestSendingStepId] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [previewStepId, setPreviewStepId] = useState<number | null>(null);
  const [templates, setTemplates] = useState<any[]>([]);
  const [recommendedTemplates, setRecommendedTemplates] = useState<any[]>([]);
  const [showStepForm, setShowStepForm] = useState(false);
  const [editingStep, setEditingStep] = useState<any>(null);
  const [selectedStepId, setSelectedStepId] = useState<number | null>(null);
  const [editingTemplateId, setEditingTemplateId] = useState<number | null>(null);
  const [showTemplateEditor, setShowTemplateEditor] = useState(false);
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile">("desktop");
  const [stepForm, setStepForm] = useState<any>({ stepType: "email", delayHours: 0, templateId: "", condition: "has_purchased", conditionTag: "", onTrue: "end", onFalse: "continue" });
  const [visualStep, setVisualStep] = useState<{ step: any; template: any } | null>(null);

  const [stepStats, setStepStats] = useState<Record<number, { sends: number; open_rate: number; click_rate: number }>>({})
  
  // Load recommended templates when step form opens
  const loadRecommendedTemplates = async (journeyId: number, stepType: string) => {
    try {
      const res = await fetch(`/api/marketing/templates/recommend/${journeyId}?stepType=${stepType}`, { credentials: "include" });
      if (res.ok) {
        const recommended = await res.json();
        setRecommendedTemplates(recommended);
        // Auto-select first recommended template
        if (recommended.length > 0 && !stepForm.templateId) {
          setStepForm({ ...stepForm, templateId: recommended[0].id });
        }
      }
    } catch (err) {
      console.error("Error loading recommended templates:", err);
    }
  };

  // Fetch journey detail for modal
  const openJourneyDetail = (id: number) => {
    fetch(`/api/marketing/journeys/${id}`, { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then((data) => {
        if (!data) return;
        setDetail(data);
        const emailStep = data.steps?.find((s: any) => s.step_type === "email");
        if (emailStep) {
          setSelectedStepId(prev => (prev && data.steps?.some((s: any) => s.id === prev) ? prev : emailStep.id));
        }
      })
      .catch((err) => {
        console.error("[JourneysTab] Error loading journey:", err);
      });
  };

  useEffect(() => {
    fetch("/api/marketing/templates", { credentials: "include" })
      .then(r => r.ok ? r.json() : [])
      .then(setTemplates)
      .catch(() => {});
  }, []);

  const load = () => {
    setLoading(true);
    fetch("/api/marketing/journeys", { credentials: "include" })
      .then(r => r.ok ? r.json() : [])
      .then(data => { setJourneys(data); setLoading(false); })
      .catch(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);



  const setStatus = async (id: number, status: string) => {
    await fetch(`/api/marketing/journeys/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status }),
    });
    load();
    // No longer needed for journey detail handling here
  };

  const handleSendTest = async (stepId: number) => {
    if (!testEmail || !testEmail.includes("@")) { alert("Zadejte platnou e-mailovou adresu."); return; }
    localStorage.setItem("voodoo808_marketing_test_email", testEmail);
    setTestSendingStepId(stepId);
    setTestResult(null);
    try {
      const step = detail?.steps?.find((s: any) => s.id === stepId);
      // Always call the backend — it handles steps with or without a template_id
      const url = `/api/marketing/journeys/${detail.journey.id}/steps/${stepId}/send-test`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          email: testEmail,
          to: testEmail,
          subject: step?.subject || step?.configuration?.subject || "",
          preheader: step?.preheader || step?.configuration?.preheader || "",
          blocks: step?.blocks || step?.configuration?.blocks || [],
          headerOptions: step?.header_options || step?.configuration?.headerOptions || {},
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Odeslání selhalo");
      alert(`Testovací e-mail odeslán na ${testEmail}.`);
      setTestResult(`Testovací e-mail odeslán na ${testEmail}.`);
    } catch (err: any) {
      console.error("[JOURNEYS TEST SEND] Error:", err);
      alert(`Chyba: ${err.message}`);
      setTestResult(`Chyba: ${err.message}`);
    } finally {
      setTestSendingStepId(null);
    }
  };

  const [insertStepIdx, setInsertStepIdx] = useState<number | null>(null);



  const saveStep = async () => {
    const configuration = stepForm.stepType === "condition"
      ? { condition: stepForm.condition, tag: stepForm.conditionTag || undefined, onTrue: stepForm.onTrue, onFalse: stepForm.onFalse }
      : stepForm.stepType === "tag_add" || stepForm.stepType === "tag_remove"
      ? { tag: stepForm.conditionTag }
      : {};
    const body: any = {
      stepType: stepForm.stepType,
      delayHours: Number(stepForm.delayHours) || 0,
      templateId: stepForm.stepType === "email" ? (stepForm.templateId || null) : null,
      configuration,
    };
    if (!editingStep && insertStepIdx !== null) {
      body.insertAtIdx = insertStepIdx;
    }
    if (editingStep) {
      await fetch(`/api/marketing/journeys/${detail.journey.id}/steps/${editingStep.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
    } else {
      await fetch(`/api/marketing/journeys/${detail.journey.id}/steps`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
    }
    setShowStepForm(false);
    setEditingStep(null);
    openJourneyDetail(detail.journey.id);
    load();
  };

  const deleteStep = async (stepId: number) => {
    if (!confirm("Smazat tento krok? Pokud už někteří odběratelé tento krok právě provádějí, jejich journey může skončit s chybou.")) return;
    await fetch(`/api/marketing/journeys/${detail.journey.id}/steps/${stepId}`, { method: "DELETE", credentials: "include" });
    openJourneyDetail(detail.journey.id);
    load();
  };

  const openVisualStep = (s: any) => {
    // Just select the step - don't open a separate modal
    setSelectedStepId(s.id);
  };

  const handleSaveVisualStep = async (data: { subject: string; preheader: string; blocks: any[]; headerOptions?: any; name?: string }) => {
    if (!visualStep || !detail?.journey?.id) return;
    const currentTpl = visualStep.template;
    let tplId = currentTpl?.id;
    const tplName = data.name || currentTpl?.name || `${detail.journey.name} — E-mail krok`;

    if (tplId) {
      await fetch(`/api/marketing/templates/${tplId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: tplName,
          subject: data.subject,
          preheader: data.preheader,
          blocks: data.blocks,
          headerOptions: data.headerOptions,
        }),
      });
    } else {
      const res = await fetch("/api/marketing/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: tplName,
          subject: data.subject,
          preheader: data.preheader,
          blocks: data.blocks,
          headerOptions: data.headerOptions,
        }),
      });
      if (res.ok) {
        const created = await res.json();
        tplId = created.id;
        await fetch(`/api/marketing/journeys/${detail.journey.id}/steps/${visualStep.step.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            stepType: visualStep.step.step_type,
            delayHours: visualStep.step.delay_hours,
            templateId: tplId,
            configuration: visualStep.step.configuration,
          }),
        });
      }
    }

    const tplsRes = await fetch("/api/marketing/templates", { credentials: "include" });
    if (tplsRes.ok) setTemplates(await tplsRes.json());
    openJourneyDetail(detail.journey.id);
    load();
    setVisualStep(null);
  };

  const handleTestSendVisualStep = async (email: string, subject: string, preheader: string, blocks: any[], headerOptions?: any) => {
    if (visualStep?.template?.id) {
      const res = await fetch(`/api/marketing/templates/${visualStep.template.id}/send-test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, subject, preheader, blocks, headerOptions }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Odeslání selhalo");
    } else {
      const res = await fetch("/api/marketing/test-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ to: email, subject: subject || "Test", previewText: preheader, blocks, headerOptions }),
      });
      if (!res.ok) throw new Error("Odeslání selhalo");
    }
  };

  const handleTestSendFromEditor = async (email: string, subject: string, preheader: string, blocks: any[], headerOptions?: any) => {
    if (!editingTemplateId) throw new Error("No template ID");
    const res = await fetch(`/api/marketing/templates/${editingTemplateId}/send-test`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ email, subject, preheader, blocks, headerOptions }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Odeslání selhalo");
  };

  const cellStyle: any = { padding: "10px", borderBottom: "1px solid #1e1e1e", verticalAlign: "middle" };

  const STATUS_COLORS: Record<string, string> = { active: "#24e053", paused: "#f9a825", draft: "#555" };
  const STEP_TYPE_LABELS: Record<string, string> = { email: "E-mail", wait: "Čekat", condition: "Podmínka", tag_add: "Přidat tag", tag_remove: "Odebrat tag", end: "Konec" };
  const stepInputStyle: React.CSSProperties = { width: "100%", padding: "7px 10px", background: "#111", border: "1px solid #2a2a2a", borderRadius: "4px", color: "#eee", fontSize: "12px", boxSizing: "border-box" };
  const [selectedJourneyId, setSelectedJourneyId] = useState<number | null>(null);

  // Journey categories for organization
  const JOURNEY_CATEGORIES = [
    {
      title: "Lead Magnets & Onboarding",
      description: "Instant delivery journeys triggered by free downloads",
      journeyNames: ["Free Beat Onboarding", "Free Sound Kit Onboarding"]
    },
    {
      title: "Conversion & Recovery",
      description: "Win back users who showed purchase intent but didn't convert",
      journeyNames: ["Abandoned Checkout Recovery", "Browse Abandonment Recovery"]
    },
    {
      title: "Nurture & Relationship",
      description: "Build trust and keep your brand top-of-mind with valuable content",
      journeyNames: ["Rapper Growth & Tips Series", "Producer Growth & Tutorials Series"]
    },
    {
      title: "Post-Purchase & Retention",
      description: "Maximize repeat purchases and customer lifetime value",
      journeyNames: ["Post-Beat Purchase Upsell", "Kit Cross-Sell Series"]
    }
  ];

  // Auto-select first journey on load
  useEffect(() => {
    if (journeys.length > 0 && !selectedJourneyId) {
      const firstId = journeys[0].id;
      setSelectedJourneyId(firstId);
      openJourneyDetail(firstId);
    }
  }, [journeys]);

  return (
    <div>
      <p style={{ color: "#555", fontSize: "12px", marginBottom: "24px" }}>
        Journeys se vytváří v draft stavu — aktivujte je až po zkontrolování kroků.
      </p>

      {loading ? (
        <div style={{ color: "#555", padding: "20px" }}>Načítám…</div>
      ) : journeys.length === 0 ? (
        <div style={{ color: "#444", padding: "20px" }}>Zatím žádné journeys.</div>
      ) : (
<JourneysTabLayout
          journeys={journeys}
          selectedJourneyId={selectedJourneyId}
          detail={detail}
          loading={loading}
          selectedStepId={selectedStepId}
          templates={templates}
          testSendingStepId={testSendingStepId}
          testEmail={testEmail}
          stepStats={stepStats}
          onSelectJourney={(id) => { setSelectedJourneyId(id); openJourneyDetail(id); }}
          onStatusChange={setStatus}
          onSelectStep={setSelectedStepId}
          onEditStep={(step) => { setEditingStep(step); setShowStepForm(true); setSelectedStepId(step.id); }}
          onDeleteStep={deleteStep}
          onAddStep={() => { setEditingStep(null); setShowStepForm(true); }}
          onTestEmail={handleSendTest}
          onTestEmailChange={setTestEmail}
          onOpenVisualEditor={openVisualStep}
          onRefresh={() => {
            const jId = detail?.journey?.id || selectedJourneyId || 0;
            if (jId) openJourneyDetail(jId);
            fetch("/api/marketing/templates", { credentials: "include" })
              .then(r => r.ok ? r.json() : [])
              .then(setTemplates)
              .catch(() => {});
            load();
          }}
        />
      )}



      {previewStepId && (
        <div
          onClick={() => setPreviewStepId(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.9)", zIndex: 10001, display: "flex", flexDirection: "column", alignItems: "center", overflowY: "auto", padding: "24px 16px 48px" }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", maxWidth: "900px", marginBottom: "16px", flexShrink: 0, gap: "16px" }}>
            <span style={{ fontWeight: 600, color: "#ddd", fontSize: "13px" }}>Náhled e-mailu kroku</span>
            <div style={{ display: "flex", background: "rgba(0,0,0,0.3)", borderRadius: "4px", padding: "2px", gap: "2px" }}>
              <button
                onClick={() => setPreviewMode("desktop")}
                style={{ padding: "6px 12px", background: previewMode === "desktop" ? "#fff" : "transparent", color: previewMode === "desktop" ? "#000" : "#888", borderRadius: "3px", border: "none", cursor: "pointer", fontSize: "11px", fontWeight: 600, display: "flex", alignItems: "center", gap: "4px" }}
              >
                <Monitor size={12} /> Desktop
              </button>
              <button
                onClick={() => setPreviewMode("mobile")}
                style={{ padding: "6px 12px", background: previewMode === "mobile" ? "#fff" : "transparent", color: previewMode === "mobile" ? "#000" : "#888", borderRadius: "3px", border: "none", cursor: "pointer", fontSize: "11px", fontWeight: 600, display: "flex", alignItems: "center", gap: "4px" }}
              >
                <Smartphone size={12} /> Mobile
              </button>
            </div>
            <button onClick={() => setPreviewStepId(null)} style={{ background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "4px", fontSize: "13px", cursor: "pointer", color: "#eee", padding: "6px 14px", display: "flex", alignItems: "center", gap: "4px" }}>
              <X size={14} /> Zavřít
            </button>
          </div>
          <div onClick={(e) => e.stopPropagation()} style={{ width: previewMode === "mobile" ? "400px" : "900px", maxWidth: "100%", background: "#0a0a0a", borderRadius: "8px", overflow: "hidden", border: "1px solid #222", display: "flex", flexDirection: "column" }}>
            <div style={{ flex: 1, overflow: "auto", display: "flex", justifyContent: previewMode === "mobile" ? "center" : "flex-start", alignItems: "flex-start", background: "#1a1a1a", padding: previewMode === "mobile" ? "20px" : "0" }}>
              <iframe src={`/api/marketing/journeys/${detail.journey.id}/steps/${previewStepId}/preview`} style={{ flex: previewMode === "mobile" ? "0 0 375px" : "1", width: previewMode === "mobile" ? "375px" : "100%", height: previewMode === "mobile" ? "667px" : "700px", border: previewMode === "mobile" ? "1px solid #333" : "none", display: "block", borderRadius: previewMode === "mobile" ? "12px" : "0" }} title="Náhled e-mailu" />
            </div>
          </div>
        </div>
      )}

      {showStepForm && (
        <div
          onClick={() => { setShowStepForm(false); setEditingStep(null); }}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 10002, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ background: "#0a0a0a", border: "1px solid #222", borderRadius: "8px", width: "min(1400px, 98vw)", maxHeight: "98vh", overflowY: "auto", padding: "20px" }}>
            <div style={{ fontSize: "15px", fontWeight: 600, color: "#eee", marginBottom: "16px" }}>{editingStep ? "Upravit krok" : "Nový krok"}</div>

            <div style={{ marginBottom: "12px" }}>
              <label style={{ display: "block", fontSize: "11px", color: "#888", marginBottom: "6px" }}>Typ kroku</label>
              <select value={stepForm.stepType} onChange={e => setStepForm({ ...stepForm, stepType: e.target.value })} style={stepInputStyle}>
                <option value="email">E-mail</option>
                <option value="wait">Čekat</option>
                <option value="condition">Podmínka</option>
                <option value="tag_add">Přidat tag</option>
                <option value="tag_remove">Odebrat tag</option>
                <option value="end">Konec</option>
              </select>
            </div>

            <div style={{ marginBottom: "12px" }}>
              <label style={{ display: "block", fontSize: "11px", color: "#888", marginBottom: "8px" }}>Zpoždění před tímto krokem</label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "8px" }}>
                {[
                  { label: "Okamžitě", value: 0 },
                  { label: "Po 1 dni", value: 24 },
                  { label: "Po 3 dnech", value: 72 },
                  { label: "Po týdnu", value: 168 },
                ].map(option => (
                  <button
                    key={option.value}
                    onClick={() => setStepForm({ ...stepForm, delayHours: option.value })}
                    style={{
                      padding: "10px 12px",
                      background: stepForm.delayHours === option.value ? "#0B99FC" : "rgba(255,255,255,0.05)",
                      border: stepForm.delayHours === option.value ? "1px solid #0B99FC" : "1px solid #222",
                      color: stepForm.delayHours === option.value ? "#fff" : "#bbb",
                      borderRadius: "6px",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer",
                      transition: "all 200ms",
                    }}
                    onMouseEnter={(e) => {
                      if (stepForm.delayHours !== option.value) {
                        (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.08)";
                        (e.currentTarget as HTMLElement).style.borderColor = "#444";
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (stepForm.delayHours !== option.value) {
                        (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.05)";
                        (e.currentTarget as HTMLElement).style.borderColor = "#222";
                      }
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {stepForm.stepType === "email" && (
              <div style={{ marginBottom: "12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                  <label style={{ fontSize: "11px", color: "#888" }}>Šablona</label>
                </div>
                <div style={{ maxHeight: "600px", overflowY: "auto", background: "rgba(0,0,0,0.5)", borderRadius: "6px", padding: "16px", border: "1px solid #222" }}>
                  <TemplateCardGrid
                    templates={templates}
                    recommendedTemplateIds={recommendedTemplates.map(t => t.id)}
                    selectedTemplateId={stepForm.templateId}
                    onSelectTemplate={(templateId) => {
                      setStepForm({ ...stepForm, templateId });
                    }}
                    onCreateTemplate={() => {
                      setEditingTemplateId(null);
                      setShowTemplateEditor(true);
                    }}
                  />
                </div>
              </div>
            )}

            {stepForm.stepType === "condition" && (
              <>
                <div style={{ marginBottom: "12px" }}>
                  <label style={{ display: "block", fontSize: "11px", color: "#888", marginBottom: "6px" }}>Podmínka</label>
                  <select value={stepForm.condition} onChange={e => setStepForm({ ...stepForm, condition: e.target.value })} style={stepInputStyle}>
                    <option value="has_purchased">Už něco koupil</option>
                    <option value="has_tag">Má tag</option>
                    <option value="not_has_tag">Nemá tag</option>
                    <option value="has_freebie">Stáhl freebie</option>
                  </select>
                </div>
                {(stepForm.condition === "has_tag" || stepForm.condition === "not_has_tag") && (
                  <div style={{ marginBottom: "12px" }}>
                    <label style={{ display: "block", fontSize: "11px", color: "#888", marginBottom: "6px" }}>Název tagu</label>
                    <input value={stepForm.conditionTag} onChange={e => setStepForm({ ...stepForm, conditionTag: e.target.value })} style={stepInputStyle} placeholder="např. buyer" />
                  </div>
                )}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", color: "#888", marginBottom: "6px" }}>Pokud ANO</label>
                    <select value={stepForm.onTrue} onChange={e => setStepForm({ ...stepForm, onTrue: e.target.value })} style={stepInputStyle}>
                      <option value="end">Konec journey</option>
                      <option value="continue">Pokračovat</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", color: "#888", marginBottom: "6px" }}>Pokud NE</label>
                    <select value={stepForm.onFalse} onChange={e => setStepForm({ ...stepForm, onFalse: e.target.value })} style={stepInputStyle}>
                      <option value="end">Konec journey</option>
                      <option value="continue">Pokračovat</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {(stepForm.stepType === "tag_add" || stepForm.stepType === "tag_remove") && (
              <div style={{ marginBottom: "12px" }}>
                <label style={{ display: "block", fontSize: "11px", color: "#888", marginBottom: "6px" }}>Název tagu</label>
                <input value={stepForm.conditionTag} onChange={e => setStepForm({ ...stepForm, conditionTag: e.target.value })} style={stepInputStyle} placeholder="např. buyer" />
              </div>
            )}

            <div style={{ display: "flex", gap: "8px", marginTop: "18px" }}>
              <button onClick={saveStep} className="btn btn-filled" style={{ borderRadius: "4px", fontSize: "12px" }}>Uložit krok</button>
              <button onClick={() => { setShowStepForm(false); setEditingStep(null); }} className="btn" style={{ borderRadius: "4px", fontSize: "12px", borderColor: "#444" }}>Zrušit</button>
            </div>
          </div>
        </div>
      )}

      {/* Email Editor Modal - Opens directly in journeys tab */}
      <EmailEditorModal
        isOpen={showTemplateEditor}
        templateId={editingTemplateId}
        onClose={() => {
          setShowTemplateEditor(false);
          setEditingTemplateId(null);
        }}
        onSave={() => {
          // Refresh journey detail to show updated template
          if (detail?.journey?.id) {
            openJourneyDetail(detail.journey.id);
          }
          load();
          setShowTemplateEditor(false);
          setEditingTemplateId(null);
        }}
        onTestSend={handleTestSendFromEditor}
      />
    </div>
  );
}

// ── Marketing → Kampaně ────────────────────────────────────────────────
function KampaneTab() {
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [templateId, setTemplateId] = useState<number | "">("");
  const [audienceCounts, setAudienceCounts] = useState<Record<number, number>>({});
  const [visualCampaign, setVisualCampaign] = useState<any>(null);
  const [previewCampaign, setPreviewCampaign] = useState<any>(null);
  const [previewWidth, setPreviewWidth] = useState<"desktop" | "mobile">("desktop");
  const [sendReview, setSendReview] = useState<{ campaign: any; count: number } | null>(null);
  const [isExecutingSend, setIsExecutingSend] = useState(false);
  const [statsModal, setStatsModal] = useState<any>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [scheduleAt, setScheduleAt] = useState("");
  const [segmentType, setSegmentType] = useState("all");
  const [segmentTag, setSegmentTag] = useState("");
  const [segmentDays, setSegmentDays] = useState("30");
  const [aiSuggestions, setAiSuggestions] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [resendTarget, setResendTarget] = useState<any>(null);
  const [resendSubject, setResendSubject] = useState("");
  const [resendAt, setResendAt] = useState("");
  const [resendLoading, setResendLoading] = useState(false);

  const load = () => {
    setLoading(true);
    Promise.all([
      fetch("/api/marketing/campaigns", { credentials: "include" }).then(r => r.ok ? r.json() : []),
      fetch("/api/marketing/templates", { credentials: "include" }).then(r => r.ok ? r.json() : []),
    ]).then(([c, t]) => { setCampaigns(c); setTemplates(t); setLoading(false); }).catch(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch("/api/marketing/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ name, subject, templateId: templateId || null }),
    });
    setName(""); setSubject(""); setTemplateId(""); setShowCreate(false);
    load();
  };

  const startNewVisual = () => {
    setVisualCampaign({ isNew: true, name: `Kampaň ${new Date().toLocaleDateString("cs-CZ")}`, subject: "", preheader: "", blocks: [] });
  };

  const startEditVisual = (c: any) => {
    setVisualCampaign({ ...c, isNew: false, blocks: Array.isArray(c.blocks) ? c.blocks : [] });
  };

  const handleSaveVisual = async (data: { subject: string; preheader: string; blocks: any[]; headerOptions?: any; name?: string }) => {
    const campName = data.name || visualCampaign?.name || "Nová kampaň";
    if (visualCampaign?.id) {
      await fetch(`/api/marketing/campaigns/${visualCampaign.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: campName,
          subject: data.subject,
          preheader: data.preheader,
          blocks: data.blocks,
          headerOptions: data.headerOptions,
        }),
      });
    } else {
      await fetch("/api/marketing/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: campName,
          subject: data.subject,
          preheader: data.preheader,
          blocks: data.blocks,
          headerOptions: data.headerOptions,
        }),
      });
    }
    setVisualCampaign(null);
    load();
  };

  const handleTestSendVisual = async (email: string, subject: string, preheader: string, blocks: any[], headerOptions?: any) => {
    if (visualCampaign?.id) {
      const res = await fetch(`/api/marketing/campaigns/${visualCampaign.id}/send-test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Odeslání selhalo");
    } else {
      const res = await fetch("/api/marketing/test-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ to: email, subject: subject || "Test", previewText: preheader, blocks, headerOptions }),
      });
      if (!res.ok) throw new Error("Odeslání selhalo");
    }
  };

  const fetchAudienceCount = async (id: number) => {
    const res = await fetch(`/api/marketing/campaigns/${id}/audience-count`, { credentials: "include" });
    if (res.ok) {
      const data = await res.json();
      setAudienceCounts(prev => ({ ...prev, [id]: data.count }));
      return data.count;
    }
    return 0;
  };

  const openSendReview = async (campaign: any) => {
    setScheduleAt(campaign.scheduled_at ? campaign.scheduled_at.substring(0, 16) : "");
    setSegmentType(campaign.segment_rules?.type || "all");
    setSegmentTag(campaign.segment_rules?.tag || "");
    setSegmentDays(String(campaign.segment_rules?.days || "30"));
    setAiSuggestions([]);
    const count = await fetchAudienceCount(campaign.id);
    setSendReview({ campaign, count });
  };

  const openStatsModal = async (campaign: any) => {
    setStatsModal({ campaign, data: null });
    setStatsLoading(true);
    try {
      const res = await fetch(`/api/marketing/campaigns/${campaign.id}/stats`, { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        setStatsModal({ campaign, data });
      }
    } catch { /* swallow */ } finally {
      setStatsLoading(false);
    }
  };

  const fetchAiSuggestions = async () => {
    if (!sendReview) return;
    setAiLoading(true);
    try {
      const res = await fetch("/api/marketing/ai/subject-suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          campaignName: sendReview.campaign.name,
          subject: sendReview.campaign.subject,
          preheader: sendReview.campaign.preheader,
          blocks: sendReview.campaign.blocks,
        }),
      });
      const data = await res.json();
      setAiSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
    } catch { /* swallow */ } finally {
      setAiLoading(false);
    }
  };

  const confirmAndSend = async (asScheduled = false) => {
    if (!sendReview) return;
    setIsExecutingSend(true);
    try {
      const segRules = buildSegmentRules();
      if (asScheduled && scheduleAt) {
        const res = await fetch(`/api/marketing/campaigns/${sendReview.campaign.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ scheduledAt: new Date(scheduleAt).toISOString(), segmentRules: segRules }),
        });
        if (!res.ok) { const d = await res.json(); alert(d.error || "Chyba při plánování"); return; }
        alert(`Kampaň naplánována na ${new Date(scheduleAt).toLocaleString("cs-CZ")}`);
        setSendReview(null);
        load();
        return;
      }
      await fetch(`/api/marketing/campaigns/${sendReview.campaign.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ segmentRules: segRules }),
      });
      const freshCount = await fetchAudienceCount(sendReview.campaign.id);
      const res = await fetch(`/api/marketing/campaigns/${sendReview.campaign.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ confirmedCount: freshCount }),
      });
      const data = await res.json();
      if (!res.ok) { alert(data.error || "Chyba při odesílání"); return; }
      alert(`Kampaň se odesílá ${data.recipientCount} odběratelům.`);
      setSendReview(null);
      load();
    } catch (err: any) {
      alert("Chyba při odesílání: " + err.message);
    } finally {
      setIsExecutingSend(false);
    }
  };

  const buildSegmentRules = () => {
    if (segmentType === "tag" || segmentType === "no_tag") return { type: segmentType, tag: segmentTag };
    if (segmentType === "recent") return { type: segmentType, days: parseInt(segmentDays, 10) || 30 };
    return { type: segmentType };
  };

  const handleResendNonOpeners = async () => {
    if (!resendTarget) return;
    setResendLoading(true);
    try {
      const res = await fetch(`/api/marketing/campaigns/${resendTarget.id}/resend-non-openers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          subject: resendSubject || undefined,
          scheduledAt: resendAt ? new Date(resendAt).toISOString() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) { alert(data.error || "Chyba"); return; }
      alert(`Kampaň pro neotvíralé vytvořena (${data.audienceCount} příjemců).`);
      setResendTarget(null); setResendSubject(""); setResendAt("");
      load();
    } catch (err: any) {
      alert("Chyba: " + err.message);
    } finally {
      setResendLoading(false);
    }
  };

  const handleCancel = async (id: number) => {
    if (!confirm("Zrušit tuto kampaň?")) return;
    await fetch(`/api/marketing/campaigns/${id}/cancel`, { method: "POST", credentials: "include" });
    load();
  };

  const inputSt: any = { padding: "7px 10px", background: "#111", border: "1px solid #2a2a2a", borderRadius: "4px", color: "#eee", fontSize: "12px", width: "100%" };
  const cellStyle: any = { padding: "10px", borderBottom: "1px solid #1e1e1e", verticalAlign: "middle" };
  const STATUS_COLORS: Record<string, string> = { draft: "#555", scheduled: "#0B99FC", sending: "#f9a825", sent: "#24e053", cancelled: "#ff5252" };
  const STATUS_LABELS: Record<string, string> = { draft: "Draft", scheduled: "Naplánováno", sending: "Odesílám", sent: "Odesláno", cancelled: "Zrušeno" };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
        <p style={{ color: "#555", fontSize: "12px", margin: 0 }}>
          Jednorázové e-maily odeslané všem aktivním marketingovým odběratelům (bez odhlášení/potlačení).
        </p>
        <div style={{ display: "flex", gap: "8px" }}>
          <button className="btn btn-filled" onClick={startNewVisual} style={{ borderRadius: "4px", fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <Sparkles size={13} />
            <span>+ Vizuální kampaň</span>
          </button>
          <button className="btn" onClick={() => setShowCreate(v => !v)} style={{ borderRadius: "4px", fontSize: "12px", borderColor: "#444" }}>
            {showCreate ? "Zavřít" : "+ Rychlý draft ze šablony"}
          </button>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} style={{ marginBottom: "20px", padding: "16px", background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "10px", display: "flex", flexDirection: "column", gap: "10px" }}>
          <input required value={name} onChange={e => setName(e.target.value)} placeholder="Název kampaně" style={{ padding: "8px 10px", background: "#111", border: "1px solid #2a2a2a", borderRadius: "4px", color: "#eee", fontSize: "13px" }} />
          <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="Předmět e-mailu" style={{ padding: "8px 10px", background: "#111", border: "1px solid #2a2a2a", borderRadius: "4px", color: "#eee", fontSize: "13px" }} />
          <select value={templateId} onChange={e => setTemplateId(e.target.value ? Number(e.target.value) : "")} style={{ padding: "8px 10px", background: "#111", border: "1px solid #2a2a2a", borderRadius: "4px", color: "#eee", fontSize: "13px" }}>
            <option value="">Vyberte šablonu…</option>
            {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button type="submit" className="btn btn-filled" style={{ borderRadius: "4px", fontSize: "12px", alignSelf: "flex-start" }}>Vytvořit draft</button>
        </form>
      )}

      {loading ? (
        <div style={{ color: "#555", padding: "20px" }}>Načítám…</div>
      ) : campaigns.length === 0 ? (
        <div style={{ color: "#444", padding: "20px" }}>Zatím žádné kampaně.</div>
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ ...cellStyle, color: "#555", fontSize: "11px", fontWeight: 400, textTransform: "uppercase", textAlign: "left" }}>Název</th>
              <th style={{ ...cellStyle, color: "#555", fontSize: "11px", fontWeight: 400, textTransform: "uppercase", textAlign: "left" }}>Předmět / Šablona</th>
              <th style={{ ...cellStyle, color: "#555", fontSize: "11px", fontWeight: 400, textTransform: "uppercase", textAlign: "left" }}>Stav</th>
              <th style={{ ...cellStyle, color: "#555", fontSize: "11px", fontWeight: 400, textTransform: "uppercase", textAlign: "left" }}>Příjemci</th>
              <th style={{ ...cellStyle, textAlign: "right" }}></th>
            </tr>
          </thead>
          <tbody>
            {campaigns.map(c => (
              <tr key={c.id}>
                <td style={{ ...cellStyle, color: DESIGN_SYSTEM.colors.textPrimary, fontWeight: 500 }}>
                  {c.name}
                  {c.scheduled_at && c.status === "scheduled" && (
                    <div style={{ fontSize: "10px", color: "#0B99FC", marginTop: "2px" }}>
                      🕗 {new Date(c.scheduled_at).toLocaleString("cs-CZ", { dateStyle: "short", timeStyle: "short" })}
                    </div>
                  )}
                </td>
                <td style={{ ...cellStyle, color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "12px" }}>
                  {c.subject ? c.subject : (c.template_name || "—")}
                </td>
                <td style={{ ...cellStyle }}><span style={{ fontSize: "11px", color: STATUS_COLORS[c.status] || "#555" }}>{STATUS_LABELS[c.status] || c.status}</span></td>
                <td style={{ ...cellStyle, color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "12px" }}>{c.recipient_count ?? (audienceCounts[c.id] ?? "—")}</td>
                <td style={{ ...cellStyle, textAlign: "right", display: "flex", gap: "6px", justifyContent: "flex-end" }}>
                  <button className="btn" onClick={() => setPreviewCampaign(c)} style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#444" }}>Náhled</button>
                  {(c.status === "sent" || c.status === "sending") && (
                    <button className="btn" onClick={() => openStatsModal(c)} style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#0B99FC", color: "#0B99FC" }}>Statistiky</button>
                  )}
                  {c.status === "sent" && (
                    <button className="btn" onClick={() => setResendTarget(c)} style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#f9a825", color: "#f9a825" }}>Přeposlat neotvíralým</button>
                  )}
                  {c.status === "draft" && (
                    <>
                      <button className="btn" onClick={() => startEditVisual(c)} style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#0B99FC", color: "#0B99FC" }}>Vizuální editor</button>
                      <button className="btn" onClick={() => fetchAudienceCount(c.id)} style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#444" }}>Náhled počtu</button>
                      <button className="btn btn-filled" onClick={() => openSendReview(c)} style={{ borderRadius: "4px", fontSize: "11px" }}>Odeslat…</button>
                      <button className="btn" onClick={() => handleCancel(c.id)} style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#ff5252", color: "#ff5252" }}>Zrušit</button>
                    </>
                  )}
                  {c.status === "scheduled" && (
                    <button className="btn" onClick={() => handleCancel(c.id)} style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#ff5252", color: "#ff5252" }}>Zrušit</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {visualCampaign && (
        <VisualEmailBuilder
          title={visualCampaign.name || "Nová kampaň"}
          initialSubject={visualCampaign.subject || ""}
          initialPreheader={visualCampaign.preheader || ""}
          initialBlocks={visualCampaign.blocks || []}
          initialHeaderConfig={visualCampaign.header_options || visualCampaign.headerOptions}
          onSave={handleSaveVisual}
          onClose={() => setVisualCampaign(null)}
          onTestSend={handleTestSendVisual}
        />
      )}

      {previewCampaign && (
        <div
          onClick={() => setPreviewCampaign(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.88)", zIndex: DESIGN_SYSTEM.zIndex.modal, display: "flex", flexDirection: "column", alignItems: "center", overflowY: "auto", padding: "24px 16px 48px" }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", maxWidth: "640px", marginBottom: "16px", flexShrink: 0 }}>
            <span style={{ fontWeight: 600, color: "#ddd", fontSize: "13px", letterSpacing: "0.04em" }}>Náhled kampaně — {previewCampaign.name}</span>
            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <div style={{ display: "flex", background: "rgba(255,255,255,0.06)", borderRadius: "6px", padding: "2px" }}>
                <button
                  onClick={() => setPreviewWidth("desktop")}
                  style={{ padding: "4px 10px", fontSize: "11px", border: "none", borderRadius: "4px", cursor: "pointer", background: previewWidth === "desktop" ? "rgba(255,255,255,0.12)" : "transparent", color: previewWidth === "desktop" ? "#eee" : "#666" }}
                >
                  Desktop
                </button>
                <button
                  onClick={() => setPreviewWidth("mobile")}
                  style={{ padding: "4px 10px", fontSize: "11px", border: "none", borderRadius: "4px", cursor: "pointer", background: previewWidth === "mobile" ? "rgba(255,255,255,0.12)" : "transparent", color: previewWidth === "mobile" ? "#eee" : "#666" }}
                >
                  Mobil
                </button>
              </div>
              <button onClick={() => setPreviewCampaign(null)} style={{ background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "4px", fontSize: "13px", cursor: "pointer", color: DESIGN_SYSTEM.colors.textPrimary, padding: "4px 12px" }}>Zavřít ×</button>
            </div>
          </div>
          <div onClick={(e) => e.stopPropagation()} style={{ width: previewWidth === "mobile" ? "390px" : "640px", maxWidth: "100%", background: DESIGN_SYSTEM.colors.elevated, borderRadius: "4px", overflow: "hidden", border: "1px solid #222", transition: "width 0.2s" }}>
            <iframe src={`/api/marketing/campaigns/${previewCampaign.id}/preview`} style={{ width: "100%", height: "700px", border: "none", display: "block" }} title="Náhled kampaně" />
          </div>
        </div>
      )}

      {/* ── Campaign Stats Modal ─────────────────────────────────────────── */}
      {statsModal && (
        <div onClick={() => setStatsModal(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: DESIGN_SYSTEM.zIndex.modal + 20, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "#0d0d0d", border: "1px solid #282828", borderRadius: "12px", width: "min(520px,96vw)", padding: "20px", boxShadow: "0 20px 60px rgba(0,0,0,0.9)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <div style={{ fontSize: "15px", fontWeight: 700, color: "#fff" }}>📊 {statsModal.campaign.name}</div>
              <button onClick={() => setStatsModal(null)} style={{ background: "rgba(255,255,255,0.08)", border: "1px solid #333", borderRadius: "4px", color: "#aaa", fontSize: "12px", padding: "4px 10px", cursor: "pointer" }}>Zavřít</button>
            </div>
            {statsLoading ? (
              <div style={{ color: "#555", padding: "20px", textAlign: "center" }}>Načítám statistiky…</div>
            ) : statsModal.data ? (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: "10px", marginBottom: "16px" }}>
                  {[
                    { label: "Doručeno", value: statsModal.data.delivered, color: "#0B99FC" },
                    { label: "Otevřeno", value: `${statsModal.data.openRate}%`, sub: `${statsModal.data.opened} abs.`, color: "#24e053" },
                    { label: "Kliknuto", value: `${statsModal.data.clickRate}%`, sub: `${statsModal.data.clicked} abs.`, color: "#f59e0b" },
                    { label: "CTOR", value: `${statsModal.data.clickToOpenRate}%`, sub: "klik z oteř.", color: "#a78bfa" },
                    { label: "Selhalo", value: statsModal.data.failed, color: "#ff5252" },
                    { label: "Potlačeno", value: statsModal.data.suppressed, color: "#555" },
                  ].map(s => (
                    <div key={s.label} style={{ background: "#141414", border: "1px solid #222", borderRadius: "8px", padding: "12px", textAlign: "center" }}>
                      <div style={{ fontSize: "20px", fontWeight: 800, color: s.color }}>{s.value}</div>
                      <div style={{ fontSize: "10px", color: "#666", textTransform: "uppercase", marginTop: "2px" }}>{s.label}</div>
                      {s.sub && <div style={{ fontSize: "10px", color: "#444", marginTop: "2px" }}>{s.sub}</div>}
                    </div>
                  ))}
                </div>
                {statsModal.data.sent_at && (
                  <div style={{ fontSize: "11px", color: "#555", textAlign: "right" }}>Odesláno: {new Date(statsModal.data.sent_at).toLocaleString("cs-CZ")}</div>
                )}
              </>
            ) : <div style={{ color: "#555", padding: "20px", textAlign: "center" }}>Statistiky nejsou k dispozici</div>}
          </div>
        </div>
      )}

      {/* ── Resend to Non-Openers Modal ──────────────────────────────────── */}
      {resendTarget && (
        <div onClick={() => !resendLoading && setResendTarget(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: DESIGN_SYSTEM.zIndex.modal + 15, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "#0d0d0d", border: "1px solid #282828", borderRadius: "12px", width: "min(460px,96vw)", padding: "20px", boxShadow: "0 20px 60px rgba(0,0,0,0.9)" }}>
            <div style={{ fontSize: "15px", fontWeight: 700, color: "#fff", marginBottom: "6px" }}>🔄 Přeposlat neotvíralým</div>
            <p style={{ fontSize: "12px", color: "#888", marginBottom: "16px", lineHeight: 1.5 }}>
              Vytvoří novou kampaň cílenou na příjemce, kteří <strong style={{ color: "#ddd" }}>dostali, ale neotevřeli</strong> kampaň <em>{resendTarget.name}</em>.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "16px" }}>
              <div>
                <label style={{ fontSize: "11px", color: "#666", display: "block", marginBottom: "4px" }}>Nový předmět (volitelné — jinak zůstane původní)</label>
                <input value={resendSubject} onChange={e => setResendSubject(e.target.value)} placeholder={resendTarget.subject || "(stejný jako originál)"} style={inputSt} />
              </div>
              <div>
                <label style={{ fontSize: "11px", color: "#666", display: "block", marginBottom: "4px" }}>Naplánovat odeslání (volitelné)</label>
                <input type="datetime-local" value={resendAt} onChange={e => setResendAt(e.target.value)} style={inputSt} />
              </div>
            </div>
            <div style={{ display: "flex", gap: "10px" }}>
              <button onClick={() => setResendTarget(null)} disabled={resendLoading} style={{ flex: 1, background: "transparent", border: "1px solid #333", color: "#aaa", borderRadius: "6px", padding: "10px", fontSize: "12px", cursor: "pointer" }}>Zrušit</button>
              <button onClick={handleResendNonOpeners} disabled={resendLoading} style={{ flex: 1.5, background: "#f9a825", color: "#000", border: "none", borderRadius: "6px", padding: "10px", fontSize: "12px", fontWeight: 700, cursor: resendLoading ? "not-allowed" : "pointer" }}>
                {resendLoading ? "Vytvářím…" : "Vytvořit kampaň pro neotvíralé"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Send Review Modal before dispatching campaign */}
      {sendReview && (
        <div
          onClick={() => !isExecutingSend && setSendReview(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.85)",
            zIndex: DESIGN_SYSTEM.zIndex.modal + 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
            overflowY: "auto",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#0d0d0d",
              border: "1px solid #282828",
              borderRadius: "12px",
              width: "min(520px, 96vw)",
              padding: "20px",
              boxShadow: "0 20px 60px rgba(0,0,0,0.9)",
            }}
          >
            <div style={{ fontSize: "16px", fontWeight: 700, color: "#fff", marginBottom: "8px", display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#f59e0b" }} />
              Kontrola kampaně před odesláním
            </div>
            <p style={{ fontSize: "12px", color: "#888", marginBottom: "16px", lineHeight: 1.5 }}>
              Pečlivě zkontrolujte detaily kampaně. Po stisknutí tlačítka níže dojde k okamžitému rozeslání e-mailů.
            </p>

            <div style={{ background: "#141414", border: "1px solid #222", borderRadius: "8px", padding: "14px", marginBottom: "16px", display: "flex", flexDirection: "column", gap: "10px", fontSize: "12px" }}>
              <div>
                <span style={{ color: "#666", textTransform: "uppercase", fontSize: "10px", display: "block" }}>Název kampaně</span>
                <strong style={{ color: "#fff", fontSize: "14px" }}>{sendReview.campaign.name}</strong>
              </div>
              <div>
                <span style={{ color: "#666", textTransform: "uppercase", fontSize: "10px", display: "block" }}>Předmět e-mailu</span>
                <span style={{ color: "#ddd" }}>{sendReview.campaign.subject || "(Neuveden — použije se název)"}</span>
              </div>
              <div>
                <span style={{ color: "#666", textTransform: "uppercase", fontSize: "10px", display: "block" }}>Preheader</span>
                <span style={{ color: "#888" }}>{sendReview.campaign.preheader || "(Bez preheaderu)"}</span>
              </div>
              <div style={{ paddingTop: "8px", borderTop: "1px solid #222", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#aaa" }}>Cílové publikum (aktivní odběratelé):</span>
                <span style={{ fontSize: "15px", fontWeight: 800, color: sendReview.count > 0 ? "#22c55e" : "#ef4444" }}>
                  {sendReview.count} příjemců
                </span>
              </div>
            </div>

            <div style={{ background: "rgba(239, 68, 68, 0.08)", border: "1px solid rgba(239, 68, 68, 0.25)", borderRadius: "8px", padding: "12px", marginBottom: "20px", fontSize: "12px", color: "#f87171", lineHeight: 1.5, display: "flex", alignItems: "flex-start", gap: "8px" }}>
              <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: "1px" }} />
              <div><strong>Upozornění:</strong> Tuto akci <u>nelze vzít zpět</u>. E-maily budou odeslány na skutečné adresy příjemců přes Resend API.</div>
            </div>

            <div style={{ display: "flex", gap: "10px" }}>
              <button
                onClick={() => setSendReview(null)}
                disabled={isExecutingSend}
                style={{
                  flex: 1,
                  background: "transparent",
                  border: "1px solid #333",
                  color: "#aaa",
                  borderRadius: "6px",
                  padding: "10px 16px",
                  fontSize: "12px",
                  cursor: isExecutingSend ? "not-allowed" : "pointer",
                }}
              >
                Zrušit
              </button>
              <button
                onClick={confirmAndSend}
                disabled={isExecutingSend || sendReview.count === 0}
                style={{
                  flex: 1.6,
                  background: "#ef4444",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  padding: "10px 16px",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: isExecutingSend || sendReview.count === 0 ? "not-allowed" : "pointer",
                  opacity: sendReview.count === 0 ? 0.5 : 1,
                }}
              >
                {isExecutingSend ? "Odesílám kampaň…" : "Potvrdit a odeslat kampaň"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Marketing → Šablony ─────────────────────────────────────────────────
function SablonyTab() {
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any>(null);
  const [showForm, setShowForm] = useState(false);
  const [visualTemplate, setVisualTemplate] = useState<any>(null);
  const [previewTemplate, setPreviewTemplate] = useState<any>(null);
  const [previewWidth, setPreviewWidth] = useState<"desktop" | "mobile">("desktop");
  const [testEmail, setTestEmail] = useState(() => localStorage.getItem("voodoo808_marketing_test_email") || "");
  const [testSendingId, setTestSendingId] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    fetch("/api/marketing/templates", { credentials: "include" })
      .then(r => r.ok ? r.json() : [])
      .then(data => { setTemplates(data); setLoading(false); })
      .catch(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const startNew = () => {
    setEditing({ name: "", subject: "", preheader: "", html_content: "", text_content: "" });
    setShowForm(true);
  };

  const startNewVisual = () => {
    setVisualTemplate({ isNew: true, name: "Nová šablona", subject: "", preheader: "", blocks: [] });
  };

  const startEdit = (t: any) => { setEditing({ ...t }); setShowForm(true); };

  const startEditVisual = (t: any) => {
    setVisualTemplate({ ...t, isNew: false, blocks: Array.isArray(t.blocks) ? t.blocks : [] });
  };

  const handleSaveVisual = async (data: { subject: string; preheader: string; blocks: any[]; headerOptions?: any; name?: string }) => {
    const tmplName = data.name || visualTemplate?.name || "Nová šablona";
    if (visualTemplate?.id) {
      await fetch(`/api/marketing/templates/${visualTemplate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: tmplName,
          subject: data.subject,
          preheader: data.preheader,
          blocks: data.blocks,
          headerOptions: data.headerOptions,
        }),
      });
    } else {
      await fetch("/api/marketing/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: tmplName,
          subject: data.subject,
          preheader: data.preheader,
          blocks: data.blocks,
          headerOptions: data.headerOptions,
        }),
      });
    }
    setVisualTemplate(null);
    load();
  };

  const handleTestSendVisual = async (email: string, subject: string, preheader: string, blocks: any[], headerOptions?: any) => {
    if (visualTemplate?.id) {
      const res = await fetch(`/api/marketing/templates/${visualTemplate.id}/send-test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Odeslání selhalo");
    } else {
      const res = await fetch("/api/marketing/test-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ to: email, subject: subject || "Test", previewText: preheader, blocks, headerOptions }),
      });
      if (!res.ok) throw new Error("Odeslání selhalo");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editing.id) {
      await fetch(`/api/marketing/templates/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name: editing.name, subject: editing.subject, preheader: editing.preheader, htmlContent: editing.html_content, textContent: editing.text_content }),
      });
    } else {
      await fetch("/api/marketing/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name: editing.name, subject: editing.subject, preheader: editing.preheader, htmlContent: editing.html_content, textContent: editing.text_content }),
      });
    }
    setShowForm(false);
    setEditing(null);
    load();
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Smazat tuto šablonu?")) return;
    const res = await fetch(`/api/marketing/templates/${id}`, { method: "DELETE", credentials: "include" });
    const data = await res.json();
    if (!res.ok) { alert(data.error); return; }
    load();
  };

  const handleSendTestTemplate = async (templateId: number) => {
    if (!testEmail || !testEmail.includes("@")) { alert("Zadejte platnou e-mailovou adresu."); return; }
    localStorage.setItem("voodoo808_marketing_test_email", testEmail);
    setTestSendingId(templateId);
    setTestResult(null);
    try {
      const res = await fetch(`/api/marketing/templates/${templateId}/send-test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: testEmail }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Odeslání selhalo");
      setTestResult(`Testovací e-mail odeslán na ${testEmail}.`);
    } catch (err: any) {
      setTestResult(`Chyba: ${err.message}`);
    } finally {
      setTestSendingId(null);
    }
  };

  const cellStyle: any = { padding: "10px", borderBottom: "1px solid #1e1e1e", verticalAlign: "middle" };
  const inputStyle: React.CSSProperties = { width: "100%", padding: "8px 10px", background: "#111", border: "1px solid #2a2a2a", borderRadius: "4px", color: "#eee", fontSize: "13px", boxSizing: "border-box" };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
        <p style={{ color: "#555", fontSize: "12px", margin: 0 }}>
          E-mailové šablony pro journeys a kampaně. Použijte proměnné {"{{first_name}}"}, {"{{email}}"}, {"{{unsubscribe_url}}"}, {"{{site_url}}"}.
        </p>
        <div style={{ display: "flex", gap: "8px" }}>
          <button className="btn btn-filled" onClick={startNewVisual} style={{ borderRadius: "4px", fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <Sparkles size={13} />
            <span>+ Vizuální šablona</span>
          </button>
          <button className="btn" onClick={startNew} style={{ borderRadius: "4px", fontSize: "12px", borderColor: "#444" }}>
            + HTML šablona
          </button>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px", padding: "10px 12px", background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "8px" }}>
        <span style={{ fontSize: "11px", color: "#888", whiteSpace: "nowrap" }}>Testovací e-mail:</span>
        <input
          value={testEmail}
          onChange={e => setTestEmail(e.target.value)}
          placeholder="vase@e-mailova-adresa.cz"
          style={{ ...inputStyle, maxWidth: "280px" }}
        />
        <span style={{ fontSize: "11px", color: "#444" }}>Použito u tlačítka „Odeslat test“ u každé šablony níže.</span>
      </div>
      {testResult && (
        <div style={{ fontSize: "12px", color: testResult.startsWith("Chyba") ? "#ff5252" : "#24e053", marginBottom: "12px" }}>{testResult}</div>
      )}

      {showForm && editing && (
        <form onSubmit={handleSave} style={{ marginBottom: "20px", padding: "16px", background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "10px", display: "flex", flexDirection: "column", gap: "10px" }}>
          <div style={{ fontSize: "11px", color: "#666", lineHeight: 1.6, marginBottom: "4px" }}>
            Logo, tmavé pozadí, patička a odhlášení se přidávají automaticky (stejný vzhled jako web/admin panel) — sem pište jen obsah e-mailu. Použijte hotové bloky níže nebo napište vlastní HTML.
          </div>
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "4px" }}>
            <button type="button" className="btn" style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#444" }} onClick={() => setEditing({ ...editing, html_content: (editing.html_content || "") + '\n<p style="margin:0 0 12px 0;font-size:22px;font-weight:700;color:#ffffff;">Nadpis</p>' })}>+ Nadpis</button>
            <button type="button" className="btn" style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#444" }} onClick={() => setEditing({ ...editing, html_content: (editing.html_content || "") + '\n<p style="margin:0 0 16px 0;font-size:15px;color:#aaaaaa;line-height:1.6;">Text odstavce…</p>' })}>+ Odstavec</button>
            <button type="button" className="btn" style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#444" }} onClick={() => setEditing({ ...editing, html_content: (editing.html_content || "") + '\n<table cellpadding="0" cellspacing="0" style="margin:8px 0 4px 0;"><tr><td><a href="{{site_url}}" style="display:inline-block;background:#ffffff;color:#000000;font-weight:700;font-size:13px;padding:12px 28px;border-radius:4px;text-decoration:none;letter-spacing:0.5px;">TLAČÍTKO</a></td></tr></table>' })}>+ Tlačítko</button>
            <button type="button" className="btn" style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#444" }} onClick={() => setEditing({ ...editing, html_content: (editing.html_content || "") + '\n<div style="background:#111111;border:1px solid #222222;border-radius:6px;padding:18px 22px;margin:0 0 16px 0;"><p style="margin:0 0 6px 0;font-size:13px;font-weight:700;color:#ffffff;">Název boxu</p><p style="margin:0;font-size:13px;color:#888888;line-height:1.6;">Text boxu…</p></div>' })}>+ Info box</button>
          </div>
          <input required value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} placeholder="Název šablony" style={inputStyle} />
          <input required value={editing.subject} onChange={e => setEditing({ ...editing, subject: e.target.value })} placeholder="Předmět (může obsahovat {{first_name}})" style={inputStyle} />
          <input value={editing.preheader || ""} onChange={e => setEditing({ ...editing, preheader: e.target.value })} placeholder="Preheader (nepovinné)" style={inputStyle} />
          <textarea required value={editing.html_content} onChange={e => setEditing({ ...editing, html_content: e.target.value })} placeholder="HTML obsah e-mailu…" style={{ ...inputStyle, minHeight: "160px", fontFamily: "monospace", fontSize: "12px" }} />
          <div style={{ display: "flex", gap: "8px" }}>
            <button type="submit" className="btn btn-filled" style={{ borderRadius: "4px", fontSize: "12px" }}>Uložit</button>
            {editing.html_content && (
              <button type="button" className="btn" onClick={() => setPreviewTemplate(editing)} style={{ borderRadius: "4px", fontSize: "12px", borderColor: "#444" }}>Náhled</button>
            )}
            <button type="button" className="btn" onClick={() => { setShowForm(false); setEditing(null); }} style={{ borderRadius: "4px", fontSize: "12px", borderColor: "#444" }}>Zrušit</button>
          </div>
        </form>
      )}

      {loading ? (
        <div style={{ color: "#555", padding: "20px" }}>Načítám…</div>
      ) : templates.length === 0 ? (
        <div style={{ color: "#444", padding: "20px" }}>Zatím žádné šablony.</div>
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ ...cellStyle, color: "#555", fontSize: "11px", fontWeight: 400, textTransform: "uppercase", textAlign: "left" }}>Název</th>
              <th style={{ ...cellStyle, color: "#555", fontSize: "11px", fontWeight: 400, textTransform: "uppercase", textAlign: "left" }}>Předmět</th>
              <th style={{ ...cellStyle, textAlign: "right" }}></th>
            </tr>
          </thead>
          <tbody>
            {templates.map(t => (
              <tr key={t.id}>
                <td style={{ ...cellStyle, color: DESIGN_SYSTEM.colors.textPrimary, fontWeight: 500 }}>{t.name}</td>
                <td style={{ ...cellStyle, color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "12px" }}>{t.subject}</td>
                <td style={{ ...cellStyle, textAlign: "right", display: "flex", gap: "6px", justifyContent: "flex-end" }}>
                  <button className="btn" onClick={() => setPreviewTemplate(t)} style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#444" }}>Náhled</button>
                  <button
                    className="btn"
                    onClick={() => handleSendTestTemplate(t.id)}
                    disabled={testSendingId === t.id}
                    style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#0B99FC", color: "#0B99FC" }}
                  >
                    {testSendingId === t.id ? "Odesílám…" : "Odeslat test"}
                  </button>
                  <button className="btn" onClick={() => startEditVisual(t)} style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#0B99FC", color: "#0B99FC" }}>Vizuální editor</button>
                  <button className="btn" onClick={() => startEdit(t)} style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#444" }}>HTML Upravit</button>
                  <button className="btn" onClick={() => handleDelete(t.id)} style={{ borderRadius: "4px", fontSize: "11px", borderColor: "#ff5252", color: "#ff5252" }}>Smazat</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {visualTemplate && (
        <VisualEmailBuilder
          title={visualTemplate.name || "Nová šablona"}
          initialSubject={visualTemplate.subject || ""}
          initialPreheader={visualTemplate.preheader || ""}
          initialBlocks={visualTemplate.blocks || []}
          initialHeaderConfig={visualTemplate.header_options || visualTemplate.headerOptions}
          onSave={handleSaveVisual}
          onClose={() => setVisualTemplate(null)}
          onTestSend={handleTestSendVisual}
        />
      )}

      {previewTemplate && (
        <div
          onClick={() => setPreviewTemplate(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.88)", zIndex: DESIGN_SYSTEM.zIndex.modal, display: "flex", flexDirection: "column", alignItems: "center", overflowY: "auto", padding: "24px 16px 48px" }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", maxWidth: "640px", marginBottom: "16px", flexShrink: 0 }}>
            <span style={{ fontWeight: 600, color: "#ddd", fontSize: "13px", letterSpacing: "0.04em" }}>Náhled — {previewTemplate.name}</span>
            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <div style={{ display: "flex", background: "rgba(255,255,255,0.06)", borderRadius: "6px", padding: "2px" }}>
                <button
                  onClick={() => setPreviewWidth("desktop")}
                  style={{ padding: "4px 10px", fontSize: "11px", border: "none", borderRadius: "4px", cursor: "pointer", background: previewWidth === "desktop" ? "rgba(255,255,255,0.12)" : "transparent", color: previewWidth === "desktop" ? "#eee" : "#666" }}
                >
                  Desktop
                </button>
                <button
                  onClick={() => setPreviewWidth("mobile")}
                  style={{ padding: "4px 10px", fontSize: "11px", border: "none", borderRadius: "4px", cursor: "pointer", background: previewWidth === "mobile" ? "rgba(255,255,255,0.12)" : "transparent", color: previewWidth === "mobile" ? "#eee" : "#666" }}
                >
                  Mobil
                </button>
              </div>
              <button onClick={() => setPreviewTemplate(null)} style={{ background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "4px", fontSize: "13px", cursor: "pointer", color: DESIGN_SYSTEM.colors.textPrimary, padding: "4px 12px" }}>Zavřít ×</button>
            </div>
          </div>
          <div onClick={(e) => e.stopPropagation()} style={{ width: previewWidth === "mobile" ? "390px" : "640px", maxWidth: "100%", background: DESIGN_SYSTEM.colors.elevated, borderRadius: "4px", overflow: "hidden", border: "1px solid #222", transition: "width 0.2s" }}>
            {previewTemplate.id ? (
              <iframe src={`/api/marketing/templates/${previewTemplate.id}/preview`} style={{ width: "100%", height: "700px", border: "none", display: "block" }} title="Náhled e-mailu" />
            ) : (
              <iframe srcDoc={previewTemplate.html_content} style={{ width: "100%", height: "700px", border: "none", display: "block" }} title="Náhled e-mailu" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function KomentareTab() {
  const [comments, setComments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);

  const loadComments = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/comments", { credentials: "include" });
      if (!res.ok) throw new Error("Nepodařilo se načíst komentáře");
      const data = await res.json();
      setComments(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadComments(); }, []);

  const handleDelete = async (beatId: number, commentId: number) => {
    if (!confirm("Smazat tento komentář?")) return;
    setDeleting(commentId);
    try {
      const res = await fetch(`/api/beats/${beatId}/comments/${commentId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) setComments(prev => prev.filter(c => c.id !== commentId));
    } catch (err) {
      console.error(err);
    } finally {
      setDeleting(null);
    }
  };

  const headStyle = { padding: "8px 12px", fontSize: "11px", color: "#555", fontWeight: 400 as const, borderBottom: "1px solid #222", textTransform: "uppercase" as const, letterSpacing: "0.08em" };
  const cellStyle = { padding: "8px 12px", borderBottom: "1px solid #1a1a1a", verticalAlign: "top" as const };

  return (
    <div style={{ color: DESIGN_SYSTEM.colors.textPrimary }}>
      <h2 style={{ fontSize: "18px", fontWeight: 400, marginBottom: "20px", color: DESIGN_SYSTEM.colors.textSecondary }}>Komentáře</h2>
      {loading ? (
        <div style={{ color: "#555", fontSize: "13px" }}>Načítám…</div>
      ) : error ? (
        <div style={{ color: "#ff4444", fontSize: "13px" }}>{error}</div>
      ) : comments.length === 0 ? (
        <div style={{ color: "#555", fontSize: "13px" }}>Žádné komentáře.</div>
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ ...headStyle, textAlign: "left" }}>Beat</th>
              <th style={{ ...headStyle, textAlign: "left" }}>Uživatel</th>
              <th style={{ ...headStyle, textAlign: "left" }}>Komentář</th>
              <th style={{ ...headStyle, textAlign: "left" }}>Datum</th>
              <th style={{ ...headStyle, textAlign: "right" }}>Akce</th>
            </tr>
          </thead>
          <tbody>
            {comments.map(c => (
              <tr key={c.id} data-testid={`row-comment-${c.id}`}>
                <td style={{ ...cellStyle, color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "13px" }}>{c.beat_title}</td>
                <td style={{ ...cellStyle, color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "12px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    {c.avatar_url && <img src={c.avatar_url} alt="" style={{ width: "20px", height: "20px", borderRadius: "50%", objectFit: "cover" }} />}
                    {c.email?.split("@")[0]}
                  </div>
                </td>
                <td style={{ ...cellStyle, color: DESIGN_SYSTEM.colors.textPrimary, fontSize: "13px", maxWidth: "280px", wordBreak: "break-word" }}>{c.text}</td>
                <td style={{ ...cellStyle, color: "#555", fontSize: "12px", whiteSpace: "nowrap" }}>
                  {new Date(c.created_at).toLocaleDateString("cs-CZ")}
                </td>
                <td style={{ ...cellStyle, textAlign: "right" }}>
                  <button
                    data-testid={`button-delete-comment-${c.id}`}
                    onClick={() => handleDelete(c.beat_id, c.id)}
                    disabled={deleting === c.id}
                    style={{ background: "transparent", border: "1px solid #333", color: DESIGN_SYSTEM.colors.textSecondary, padding: "3px 10px", fontSize: "11px", borderRadius: "2px", cursor: deleting === c.id ? "not-allowed" : "pointer", fontFamily: "inherit" }}
                  >
                    {deleting === c.id ? "…" : "Smazat"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ArtworksTab removed in 2026 redesign

const BLEND_MODES: { value: BlendMode; label: string; hint: string }[] = [
  { value: "normal",       label: "Normální (žádné prolnutí)", hint: "Barva jen překryje obrázek." },
  { value: "multiply",     label: "Multiply (násobit)",         hint: "Ztmavuje obrázek tónem barvy. Bílá zmizí." },
  { value: "screen",       label: "Screen (rozjasnit)",         hint: "Zesvětluje obrázek tónem barvy. Černá zmizí." },
  { value: "overlay",      label: "Overlay (překryv)",          hint: "Zesílí kontrast a podbarví obrázek." },
  { value: "darken",       label: "Darken (jen tmavší)",        hint: "Nahradí jen místa světlejší než barva." },
  { value: "lighten",      label: "Lighten (jen světlejší)",    hint: "Nahradí jen místa tmavší než barva." },
  { value: "color-dodge",  label: "Color Dodge",                hint: "Silné rozzáření barvou." },
  { value: "color-burn",   label: "Color Burn",                 hint: "Silné ztmavení barvou." },
  { value: "hard-light",   label: "Hard Light",                 hint: "Drsný kontrast jako reflektor." },
  { value: "soft-light",   label: "Soft Light",                 hint: "Jemný kontrast jako difúzní světlo." },
  { value: "difference",   label: "Difference",                 hint: "Invertuje podle vzdálenosti barev." },
  { value: "exclusion",    label: "Exclusion",                  hint: "Mírnější verze Difference." },
  { value: "hue",          label: "Hue (odstín)",               hint: "Použije odstín barvy, sytost a jas zachová." },
  { value: "saturation",   label: "Saturation",                 hint: "Použije sytost barvy, odstín a jas zachová." },
  { value: "color",        label: "Color (kolorování)",         hint: "Probarví obrázek (jako tonování fotografie)." },
  { value: "luminosity",   label: "Luminosity",                 hint: "Použije jas barvy, odstín a sytost obrázku zachová." },
];

const ARTWORK_PRESETS: { name: string; config: ArtworkConfig }[] = [
  {
    name: "Bez efektu",
    config: DEFAULT_ARTWORK_CONFIG,
  },
  {
    name: "Zoom ×1",
    config: { ...DEFAULT_ARTWORK_CONFIG, zoom: 1.15 },
  },
  {
    name: "Zoom ×2",
    config: { ...DEFAULT_ARTWORK_CONFIG, zoom: 1.35 },
  },
  {
    name: "Zoom ×3",
    config: { ...DEFAULT_ARTWORK_CONFIG, zoom: 1.7 },
  },
  {
    name: "Černobílé",
    config: {
      ...DEFAULT_ARTWORK_CONFIG,
      filter: { ...DEFAULT_ARTWORK_CONFIG.filter, grayscale: 100, contrast: 110 },
    },
  },
  {
    name: "Sépiové",
    config: {
      ...DEFAULT_ARTWORK_CONFIG,
      filter: { ...DEFAULT_ARTWORK_CONFIG.filter, sepia: 80, brightness: 95 },
    },
  },
  {
    name: "Vintage",
    config: {
      ...DEFAULT_ARTWORK_CONFIG,
      overlay: { enabled: true, color: "#704214", opacity: 25, blendMode: "soft-light" },
      filter: { ...DEFAULT_ARTWORK_CONFIG.filter, sepia: 30, contrast: 110, saturate: 80 },
    },
  },
  {
    name: "Cinematic",
    config: {
      ...DEFAULT_ARTWORK_CONFIG,
      overlay: { enabled: true, color: "#0a1a3a", opacity: 35, blendMode: "soft-light" },
      filter: { ...DEFAULT_ARTWORK_CONFIG.filter, contrast: 120, saturate: 85, brightness: 90 },
    },
  },
  {
    name: "Cyberpunk",
    config: {
      ...DEFAULT_ARTWORK_CONFIG,
      overlay: { enabled: true, color: "#ff00ff", opacity: 25, blendMode: "screen" },
      filter: { ...DEFAULT_ARTWORK_CONFIG.filter, saturate: 140, contrast: 115, hueRotate: 15 },
    },
  },
  {
    name: "Neon",
    config: {
      ...DEFAULT_ARTWORK_CONFIG,
      overlay: { enabled: true, color: "#00ffd0", opacity: 30, blendMode: "color-dodge" },
      filter: { ...DEFAULT_ARTWORK_CONFIG.filter, saturate: 150, brightness: 105 },
    },
  },
  {
    name: "Tmavý mono",
    config: {
      ...DEFAULT_ARTWORK_CONFIG,
      overlay: { enabled: true, color: DESIGN_SYSTEM.colors.background, opacity: 35, blendMode: "multiply" },
      filter: { ...DEFAULT_ARTWORK_CONFIG.filter, grayscale: 100, contrast: 120, brightness: 85 },
    },
  },
  {
    name: "Krvavý",
    config: {
      ...DEFAULT_ARTWORK_CONFIG,
      overlay: { enabled: true, color: "#a40000", opacity: 30, blendMode: "multiply" },
      filter: { ...DEFAULT_ARTWORK_CONFIG.filter, contrast: 115, saturate: 110 },
    },
  },
  {
    name: "Inverze",
    config: {
      ...DEFAULT_ARTWORK_CONFIG,
      filter: { ...DEFAULT_ARTWORK_CONFIG.filter, invert: 100 },
    },
  },
];

const ZOOM_OPTIONS = [
  { label: "Bez výřezu", value: 1,    desc: "Celý obrázek" },
  { label: "Střední",    value: 1.25, desc: "Mírný výřez" },
  { label: "Blízký",    value: 1.6,  desc: "Výrazný výřez" },
];

function ZoomThumb({ url, zoom, active, onClick }: { url: string; zoom: number; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: 0, background: "transparent", border: "none", cursor: "pointer",
        outline: "none", width: "100%", textAlign: "center",
      }}
    >
      <div style={{
        width: "100%", aspectRatio: "1 / 1", overflow: "hidden", borderRadius: "6px",
        border: active ? "2px solid #fff" : "2px solid #2a2a2a",
        boxShadow: active ? "0 0 0 1px rgba(255,255,255,0.15), 0 4px 16px rgba(255,255,255,0.08)" : "none",
        transition: "border-color 0.15s, box-shadow 0.15s",
        background: DESIGN_SYSTEM.colors.tertiary, position: "relative",
      }}>
        {url ? (
          <img
            src={url}
            alt=""
            style={{
              width: "100%", height: "100%", objectFit: "cover", display: "block",
              transform: `scale(${zoom}) translateZ(0)`,
              transformOrigin: "center center",
            }}
          />
        ) : (
          <div style={{ width: "100%", height: "100%", background: DESIGN_SYSTEM.colors.inputs }} />
        )}
        {active && (
          <div style={{
            position: "absolute", top: "6px", right: "6px",
            width: "18px", height: "18px", borderRadius: "50%",
            background: DESIGN_SYSTEM.colors.textPrimary, display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: "10px", color: "#000", fontWeight: 700, lineHeight: 1,
          }}>✓</div>
        )}
      </div>
    </button>
  );
}

function ArtworksTab({ settings, onRefresh, beats }: { settings: Record<string, string>; onRefresh: () => Promise<void>; beats: Beat[] }) {
  const initial = useMemo(() => parseArtworkConfig(settings?.artwork_config), [settings?.artwork_config]);
  const [config, setConfig] = useState<ArtworkConfig>(initial);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sampleArtworks = useMemo(() => {
    const withArt = beats.filter((b) => b.artwork_url).slice(0, 5).map((b) => ({ url: b.artwork_url, title: b.title }));
    if (withArt.length === 0) return [{ url: config.defaultArtworkUrl, title: "Výchozí" }];
    return withArt;
  }, [beats, config.defaultArtworkUrl]);

  const thumbUrl = sampleArtworks[0]?.url || config.defaultArtworkUrl;
  const isDirty = JSON.stringify(config) !== JSON.stringify(initial);

  const updateOverlay = (patch: Partial<ArtworkConfig["overlay"]>) =>
    setConfig((c: ArtworkConfig) => ({ ...c, overlay: { ...c.overlay, ...patch } }));

  const updateFilter = (patch: Partial<ArtworkConfig["filter"]>) =>
    setConfig((c: ArtworkConfig) => ({ ...c, filter: { ...c.filter, ...patch } }));

  const handleDefaultArtworkUpload = async (file: File) => {
    setUploading(true);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload?type=artwork", { method: "POST", credentials: "include", body: fd });
      const data = await res.json();
      if (!res.ok || !data.url) throw new Error(data?.error || "Nahrávání selhalo");
      setConfig((c: ArtworkConfig) => ({ ...c, defaultArtworkUrl: data.url }));
    } catch (e: any) {
      setUploadError(e?.message || String(e));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "artwork_config", value: JSON.stringify(config) }),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d?.error || `HTTP ${res.status}`); }
      await onRefresh();
      setSavedAt(Date.now());
    } catch (e: any) {
      alert("Uložení selhalo: " + (e?.message || String(e)));
    } finally {
      setSaving(false);
    }
  };

  const sec: React.CSSProperties = { padding: "20px", background: DESIGN_SYSTEM.colors.elevated, border: "1px solid #1a1a1a", borderRadius: "6px", marginBottom: "14px" };
  const secTitle: React.CSSProperties = { fontSize: "11px", fontWeight: 600, color: "#555", marginBottom: "16px", textTransform: "uppercase", letterSpacing: "0.1em" };
  const lbl: React.CSSProperties = { display: "block", fontSize: "12px", color: "#777", marginBottom: "5px" };

  const activeZoom = ZOOM_OPTIONS.find(z => Math.abs(z.value - config.zoom) < 0.01) || null;

  return (
    <div style={{ textAlign: "left" }}>

      {/* ── Header ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px", flexWrap: "wrap", gap: "10px" }}>
        <div>
          <h2 style={{ margin: 0, fontSize: "18px", color: DESIGN_SYSTEM.colors.textPrimary }}>Artworks</h2>
          <div style={{ fontSize: "12px", color: "#555", marginTop: "4px" }}>
            Výřez, překryv a filtry — projeví se na všech beatech po uložení.
          </div>
        </div>
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          {savedAt && Date.now() - savedAt < 5000 && <span style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.success }}>✓ Uloženo</span>}
          <button type="button" className="btn btn-admin" onClick={() => setConfig(initial)} disabled={!isDirty || saving} style={{ borderColor: DESIGN_SYSTEM.colors.border, color: isDirty ? DESIGN_SYSTEM.colors.textSecondary : "#444" }} data-testid="button-artworks-revert">Vrátit</button>
          <button type="button" className="btn btn-filled" onClick={handleSave} disabled={!isDirty || saving} data-testid="button-artworks-save">{saving ? "Ukládám…" : "Uložit"}</button>
        </div>
      </div>

      {/* ── Zoom / Crop ── */}
      <div style={sec}>
        <div style={secTitle}>Výřez obrazu</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px", maxWidth: "480px" }}>
          {ZOOM_OPTIONS.map((z) => (
            <div key={z.value} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px" }}>
              <ZoomThumb
                url={thumbUrl}
                zoom={z.value}
                active={Math.abs(config.zoom - z.value) < 0.01}
                onClick={() => setConfig(c => ({ ...c, zoom: z.value }))}
              />
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: "13px", color: Math.abs(config.zoom - z.value) < 0.01 ? DESIGN_SYSTEM.colors.textPrimary : DESIGN_SYSTEM.colors.textSecondary, fontWeight: Math.abs(config.zoom - z.value) < 0.01 ? 600 : 400, transition: "color 0.15s" }}>{z.label}</div>
                <div style={{ fontSize: "11px", color: "#444", marginTop: "2px" }}>{z.desc}</div>
              </div>
            </div>
          ))}
        </div>
        {!activeZoom && (
          <div style={{ marginTop: "12px", fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary }}>
            Vlastní zoom: ×{config.zoom.toFixed(2)} — výběrem jedné z možností výše ho přepíšete.
          </div>
        )}
      </div>

      {/* ── Default fallback artwork ── */}
      <div style={sec}>
        <div style={secTitle}>Výchozí artwork</div>
        <div style={{ display: "flex", gap: "16px", alignItems: "flex-start", flexWrap: "wrap" }}>
          <BeatArtwork artworkUrl={config.defaultArtworkUrl} alt="Výchozí" width={120} height={120} borderRadius={6} applyEffects={false} configOverride={config} testId="preview-default-artwork" />
          <div style={{ flex: 1, minWidth: "200px" }}>
            <label style={lbl}>Nahrát nový výchozí obrázek (PNG/JPG, min. 1500 × 1500 px)</label>
            <input ref={fileInputRef} type="file" accept="image/*" disabled={uploading} onChange={(e) => e.target.files?.[0] && handleDefaultArtworkUpload(e.target.files[0])} style={{ width: "100%", color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "12px" }} data-testid="input-default-artwork-upload" />
            {uploading && <div style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary, marginTop: "8px" }}>Nahrávám…</div>}
            {uploadError && <div style={{ fontSize: "12px", color: "#ff5252", marginTop: "8px" }}>Chyba: {uploadError}</div>}
            <div style={{ marginTop: "8px", fontSize: "11px", color: "#444", wordBreak: "break-all" }}>{config.defaultArtworkUrl}</div>
          </div>
        </div>
      </div>

      {/* ── Overlay ── */}
      <div style={sec}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
          <div style={secTitle}>Barevný překryv</div>
          <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", marginBottom: 0 }}>
            <input type="checkbox" checked={config.overlay.enabled} onChange={(e) => updateOverlay({ enabled: e.target.checked })} data-testid="input-overlay-enabled" />
            <span style={{ fontSize: "12px", color: config.overlay.enabled ? "#ddd" : "#555" }}>Zapnout</span>
          </label>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "auto 1fr 1fr", gap: "12px", alignItems: "end", opacity: config.overlay.enabled ? 1 : 0.35 }}>
          <div>
            <label style={lbl}>Barva</label>
            <input type="color" value={config.overlay.color} onChange={(e) => updateOverlay({ color: e.target.value })} disabled={!config.overlay.enabled} style={{ width: "48px", height: "36px", padding: 0, border: "1px solid #333", background: "#000", cursor: "pointer", display: "block" }} data-testid="input-overlay-color" />
          </div>
          <div>
            <label style={lbl}>Průhlednost: {config.overlay.opacity}%</label>
            <input type="range" min={0} max={100} value={config.overlay.opacity} onChange={(e) => updateOverlay({ opacity: Number(e.target.value) })} disabled={!config.overlay.enabled} style={{ width: "100%" }} data-testid="input-overlay-opacity" />
          </div>
          <div>
            <label style={lbl}>Režim</label>
            <select value={config.overlay.blendMode} onChange={(e) => updateOverlay({ blendMode: e.target.value as BlendMode })} disabled={!config.overlay.enabled} style={{ width: "100%", background: DESIGN_SYSTEM.colors.tertiary, border: "1px solid #333", color: "#ddd", padding: "7px 8px", fontSize: "12px", borderRadius: "3px" }} data-testid="input-overlay-blend">
              {BLEND_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* ── Filters ── */}
      <div style={sec}>
        <div style={secTitle}>Filtry</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "14px" }}>
          <FilterSlider label="Černobílé"  suffix="%" min={0}   max={100} value={config.filter.grayscale}  onChange={(v) => updateFilter({ grayscale: v })}  testId="input-filter-grayscale" />
          <FilterSlider label="Sytost"     suffix="%" min={0}   max={200} value={config.filter.saturate}   onChange={(v) => updateFilter({ saturate: v })}   resetTo={100} testId="input-filter-saturate" />
          <FilterSlider label="Jas"        suffix="%" min={0}   max={200} value={config.filter.brightness} onChange={(v) => updateFilter({ brightness: v })} resetTo={100} testId="input-filter-brightness" />
          <FilterSlider label="Kontrast"   suffix="%" min={0}   max={200} value={config.filter.contrast}   onChange={(v) => updateFilter({ contrast: v })}   resetTo={100} testId="input-filter-contrast" />
          <FilterSlider label="Sépie"      suffix="%" min={0}   max={100} value={config.filter.sepia}      onChange={(v) => updateFilter({ sepia: v })}      testId="input-filter-sepia" />
          <FilterSlider label="Rozmazání"  suffix="px" min={0}  max={20}  value={config.filter.blur}       onChange={(v) => updateFilter({ blur: v })}       testId="input-filter-blur" />
        </div>
      </div>

      {/* ── Live preview ── */}
      <div style={sec}>
        <div style={secTitle}>Náhled na beatech</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: "10px" }}>
          {sampleArtworks.map((s, i) => (
            <div key={i} style={{ background: "#000", borderRadius: "4px", overflow: "hidden", border: "1px solid #1a1a1a" }}>
              <BeatArtwork artworkUrl={s.url} alt={s.title} width="100%" height={120} borderRadius={0} applyEffects={true} configOverride={config} testId={`preview-artwork-${i}`} />
              <div style={{ padding: "5px 7px", fontSize: "10px", color: "#555", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.title}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Bottom bar ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "8px" }}>
        <button type="button" className="btn btn-admin" onClick={() => setConfig(DEFAULT_ARTWORK_CONFIG)} style={{ borderColor: DESIGN_SYSTEM.colors.border, color: "#555", fontSize: "12px" }} data-testid="button-artworks-reset-defaults">Reset na výchozí</button>
        <div style={{ display: "flex", gap: "8px" }}>
          <button type="button" className="btn btn-admin" onClick={() => setConfig(initial)} disabled={!isDirty || saving} style={{ borderColor: DESIGN_SYSTEM.colors.border, color: isDirty ? DESIGN_SYSTEM.colors.textSecondary : "#444" }}>Vrátit</button>
          <button type="button" className="btn btn-filled" onClick={handleSave} disabled={!isDirty || saving} data-testid="button-artworks-save-bottom">{saving ? "Ukládám…" : "Uložit"}</button>
        </div>
      </div>
    </div>
  );
}

interface GopayDiag {
  clientIdSet: boolean;
  clientSecretSet: boolean;
  goIdSet: boolean;
  isSandbox: boolean;
  apiUrl: string;
  rawAppUrl: string;
  gopayReturnDomain: string;
  domain: string;
  appUrlVar: string;
  nodeEnv: string;
  gopaySandboxEnv: string;
  tokenOk: boolean;
  tokenError: string | null;
  paymentTestOk: boolean;
  paymentTestDetail: string | null;
  paymentTestUrl?: string;
  allRejected?: boolean;
  goId?: string;
}

interface GoogleOAuthDiag {
  nodeEnv: string;
  appUrl: string;
  googleCallbackUrlEnv: string;
  clientIdSet: boolean;
  clientSecretSet: boolean;
  baseUrl: string;
  callbackUrl: string;
  authorizedJavaScriptOrigins: string[];
  authorizedRedirectUris: string[];
  consoleUrl: string;
}

function GoogleOAuthDiagPanel() {
  const [diag, setDiag] = useState<GoogleOAuthDiag | null>(null);
  const [loading, setLoading] = useState(false);
  const [ran, setRan] = useState(false);

  const run = async () => {
    setLoading(true);
    setRan(true);
    try {
      const r = await fetch("/api/admin/diag/google-oauth", { credentials: "include" });
      setDiag(await r.json());
    } catch {
      setDiag(null);
    } finally {
      setLoading(false);
    }
  };

  const mono: React.CSSProperties = { fontFamily: "monospace", fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary, wordBreak: "break-all" };
  const copy = (text: string) => navigator.clipboard.writeText(text).catch(() => {});

  return (
    <div style={{ marginBottom: "32px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
        <div style={{ fontSize: "11px", color: "#444", textTransform: "uppercase", letterSpacing: "0.1em" }}>
          Google přihlášení — OAuth redirect URI
        </div>
        <button
          className="btn btn-admin"
          onClick={run}
          disabled={loading}
          data-testid="button-test-google-oauth"
          style={{ fontSize: "12px" }}
        >
          {loading ? "Načítám…" : "▶ Zobrazit URI pro Google Console"}
        </button>
      </div>

      <div style={{ border: "1px solid #222", borderRadius: "6px", overflow: "hidden" }}>
        {!ran && (
          <div style={{ padding: "20px", color: "#444", fontSize: "13px", textAlign: "center" }}>
            Chyba „nesplňuje zásady OAuth“ znamená, že redirect URI není zaregistrované v Google Cloud Console.
            Klikni výše pro přesné URI, které musíš přidat.
          </div>
        )}
        {ran && loading && (
          <div style={{ padding: "20px", color: "#555", fontSize: "13px", textAlign: "center" }}>Načítám…</div>
        )}
        {ran && !loading && !diag && (
          <div style={{ padding: "20px", color: "#e55", fontSize: "13px" }}>Chyba — přihlas se jako admin.</div>
        )}
        {ran && !loading && diag && (
          <div style={{ padding: "16px" }}>
            <div style={{
              padding: "12px 14px", marginBottom: "14px", borderRadius: "5px",
              background: diag.clientIdSet && diag.clientSecretSet ? "#0a1f0a" : "#1f0a0a",
              border: `1px solid ${diag.clientIdSet && diag.clientSecretSet ? "#1a4d1a" : "#4d1a1a"}`,
              fontSize: "13px", lineHeight: 1.7,
            }}>
              <div style={{ fontWeight: 600, color: diag.clientIdSet && diag.clientSecretSet ? DESIGN_SYSTEM.colors.success : "#e55", marginBottom: "6px" }}>
                {diag.clientIdSet && diag.clientSecretSet
                  ? "Credentials nastaveny — přidej redirect URI do Google Console"
                  : "Chybí GOOGLE_CLIENT_ID nebo GOOGLE_CLIENT_SECRET v prostředí"}
              </div>
              <div style={{ color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "12px" }}>
                APP_URL: <span style={mono}>{diag.appUrl}</span> · NODE_ENV: <span style={mono}>{diag.nodeEnv}</span>
              </div>
            </div>

            <div style={{ fontSize: "11px", color: DESIGN_SYSTEM.colors.textSecondary, marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
              Authorized redirect URIs (zkopíruj do Google Cloud Console)
            </div>
            {diag.authorizedRedirectUris.map((uri) => (
              <div
                key={uri}
                style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px",
                  padding: "10px 12px", marginBottom: "8px", background: DESIGN_SYSTEM.colors.tertiary, borderRadius: "4px",
                  border: uri === diag.callbackUrl ? "1px solid #0B99FC" : "1px solid #222",
                }}
              >
                <span style={mono}>{uri}</span>
                <button type="button" className="btn btn-admin" style={{ fontSize: "11px", flexShrink: 0 }} onClick={() => copy(uri)}>
                  Kopírovat
                </button>
              </div>
            ))}

            <div style={{ fontSize: "11px", color: DESIGN_SYSTEM.colors.textSecondary, margin: "16px 0 8px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
              Authorized JavaScript origins
            </div>
            {diag.authorizedJavaScriptOrigins.map((origin) => (
              <div key={origin} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", padding: "8px 12px", marginBottom: "6px", background: DESIGN_SYSTEM.colors.tertiary, borderRadius: "4px" }}>
                <span style={mono}>{origin}</span>
                <button type="button" className="btn btn-admin" style={{ fontSize: "11px" }} onClick={() => copy(origin)}>Kopírovat</button>
              </div>
            ))}

            <div style={{ marginTop: "16px", padding: "12px 14px", background: DESIGN_SYSTEM.colors.tertiary, borderRadius: "5px", fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary, lineHeight: 1.9 }}>
              <div style={{ color: DESIGN_SYSTEM.colors.textPrimary, fontWeight: 600, marginBottom: "8px" }}>Postup v Google Cloud Console</div>
              <div>1. Otevři <a href={diag.consoleUrl} target="_blank" rel="noopener noreferrer" style={{ color: "#0B99FC" }}>APIs &amp; Services → Credentials</a></div>
              <div>2. Vyber OAuth 2.0 Client ID (typ Web application) — stejný jako <span style={mono}>GOOGLE_CLIENT_ID</span> v Renderu</div>
              <div>3. Přidej výše uvedené <strong style={{ color: DESIGN_SYSTEM.colors.textSecondary }}>Authorized redirect URIs</strong> a <strong style={{ color: DESIGN_SYSTEM.colors.textSecondary }}>JavaScript origins</strong></div>
              <div>4. Ulož, počkej ~5 minut, zkus přihlášení znovu</div>
              {diag.googleCallbackUrlEnv !== "(not set)" && (
                <div style={{ marginTop: "8px", color: "#f5b150" }}>
                  Používáš GOOGLE_CALLBACK_URL override: <span style={mono}>{diag.googleCallbackUrlEnv}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SaleNotificationsDiagPanel() {
  const [info, setInfo] = useState<{
    emailConfigured: boolean;
    recipients: string[];
    ntfyConfigured: boolean;
    ntfyServer: string;
    ntfyTopic: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    emailOk: boolean;
    emailError: string | null;
    ntfyOk: boolean;
    ntfyError: string | null;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/api/admin/diag/notifications", { credentials: "include" })
      .then((r) => r.json())
      .then((data) => { setInfo(data); setLoading(false); })
      .catch(() => { setInfo(null); setLoading(false); });
  }, []);

  const sendTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const r = await fetch("/api/admin/diag/notifications/test", {
        method: "POST",
        credentials: "include",
      });
      setTestResult(await r.json());
    } catch {
      setTestResult({ emailOk: false, emailError: "Chyba sítě", ntfyOk: false, ntfyError: "Chyba sítě" });
    } finally {
      setTesting(false);
    }
  };

  const copyTopic = () => {
    if (!info?.ntfyTopic) return;
    navigator.clipboard?.writeText(info.ntfyTopic).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  return (
    <div style={{ marginBottom: "32px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
        <div style={{ fontSize: "11px", color: "#444", textTransform: "uppercase", letterSpacing: "0.1em" }}>
          Notifikace prodejů (E-mail + iPhone ntfy push)
        </div>
        <button
          className="btn btn-admin"
          onClick={sendTest}
          disabled={testing || loading}
          style={{ fontSize: "12px" }}
        >
          {testing ? "Odesílám…" : "▶ Odeslat testovací notifikaci"}
        </button>
      </div>

      <div style={{ border: "1px solid #222", borderRadius: "6px", padding: "16px", fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary }}>
        {loading && <div style={{ color: "#555" }}>Načítám nastavení notifikací…</div>}
        {!loading && info && (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #1a1a1a", paddingBottom: "8px" }}>
              <span style={{ color: "#777" }}>E-mail při prodeji (Resend)</span>
              <span style={{ color: info.emailConfigured ? DESIGN_SYSTEM.colors.success : "#e55", fontFamily: "monospace" }}>
                {info.emailConfigured ? `✓ AKTIVNÍ (${info.recipients.join(", ")})` : "✗ CHYBÍ PŘÍJEMCE NEBO RESEND KEY"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #1a1a1a", paddingBottom: "8px", gap: "12px", alignItems: "center" }}>
              <span style={{ color: "#777" }}>Push na telefon (ntfy)</span>
              <span style={{ color: info.ntfyConfigured ? DESIGN_SYSTEM.colors.success : "#f5a623", fontFamily: "monospace" }}>
                {info.ntfyConfigured ? "✓ AKTIVNÍ" : "✗ NENÍ NASTAVENO (NTFY_TOPIC)"}
              </span>
            </div>
            {info.ntfyConfigured && (
              <div style={{ background: "#111", border: "1px solid #222", borderRadius: "4px", padding: "10px 12px", lineHeight: 1.7 }}>
                <div style={{ color: "#888", marginBottom: "6px" }}>
                  Pro zapnutí push notifikací na iPhone / Androidu nainstaluj bezplatnou aplikaci <strong>ntfy</strong>, klepni na <strong>+</strong> a zadej tento soukromý kanál:
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <code style={{ background: "#000", border: "1px solid #333", padding: "4px 8px", borderRadius: "4px", color: "#fff", fontSize: "12px" }}>
                    {info.ntfyTopic}
                  </code>
                  <button
                    type="button"
                    className="btn btn-admin"
                    onClick={copyTopic}
                    style={{ fontSize: "11px", padding: "4px 10px" }}
                  >
                    {copied ? "✓ Zkopírováno" : "Kopírovat"}
                  </button>
                </div>
              </div>
            )}
            {testResult && (
              <div style={{
                padding: "10px 12px",
                borderRadius: "4px",
                background: testResult.emailOk || testResult.ntfyOk ? "#0a1f0a" : "#1f0a0a",
                border: `1px solid ${testResult.emailOk || testResult.ntfyOk ? "#1a4d1a" : "#4d1a1a"}`,
                fontFamily: "monospace",
                fontSize: "12px",
              }}>
                <div>E-mail: {testResult.emailOk ? "✓ Odeslán" : `✗ ${testResult.emailError}`}</div>
                <div>ntfy Push: {testResult.ntfyOk ? "✓ Odeslán" : `✗ ${testResult.ntfyError}`}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function GopayDiagPanel() {
  const [diag, setDiag] = useState<GopayDiag | null>(null);
  const [loading, setLoading] = useState(false);
  const [ran, setRan] = useState(false);

  const run = async () => {
    setLoading(true);
    setRan(true);
    try {
      const r = await fetch("/api/admin/diag/gopay", { credentials: "include" });
      setDiag(await r.json());
    } catch {
      setDiag(null);
    } finally {
      setLoading(false);
    }
  };

  const mono: React.CSSProperties = { fontFamily: "monospace", fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary };
  const row = (label: string, value: React.ReactNode) => (
    <div style={{ display: "flex", gap: "12px", padding: "8px 0", borderBottom: "1px solid #1a1a1a", alignItems: "flex-start" }}>
      <span style={{ fontSize: "12px", color: "#555", width: "200px", flexShrink: 0 }}>{label}</span>
      <span style={mono}>{value}</span>
    </div>
  );

  return (
    <div style={{ marginBottom: "32px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
        <div style={{ fontSize: "11px", color: "#444", textTransform: "uppercase", letterSpacing: "0.1em" }}>
          GoPay — živý test připojení
        </div>
        <button
          className="btn btn-admin"
          onClick={run}
          disabled={loading}
          data-testid="button-test-gopay"
          style={{ fontSize: "12px" }}
        >
          {loading ? "Testuji…" : "▶ Spustit test"}
        </button>
      </div>

      <div style={{ border: "1px solid #222", borderRadius: "6px", overflow: "hidden" }}>
        {!ran && (
          <div style={{ padding: "20px", color: "#444", fontSize: "13px", textAlign: "center" }}>
            Klikni na „Spustit test" pro ověření GoPay připojení živě ze serveru.
          </div>
        )}

        {ran && loading && (
          <div style={{ padding: "20px", color: "#555", fontSize: "13px", textAlign: "center" }}>Testuji připojení k GoPay…</div>
        )}

        {ran && !loading && !diag && (
          <div style={{ padding: "20px", color: "#e55", fontSize: "13px" }}>Chyba při načítání diagnostiky — zkontroluj, zda jsi přihlášen jako admin.</div>
        )}

        {ran && !loading && diag && (
          <div style={{ padding: "16px" }}>
            {/* Token result */}
            <div style={{
              display: "flex", alignItems: "flex-start", gap: "10px", padding: "12px 14px", marginBottom: "10px",
              borderRadius: "5px",
              background: diag.tokenOk ? "#0a1f0a" : "#1f0a0a",
              border: `1px solid ${diag.tokenOk ? "#1a4d1a" : "#4d1a1a"}`,
            }} data-testid="gopay-diag-token-result">
              <span style={{ fontSize: "16px", flexShrink: 0 }}>{diag.tokenOk ? "✓" : "✗"}</span>
              <div>
                <div style={{ fontSize: "13px", fontWeight: 600, color: diag.tokenOk ? DESIGN_SYSTEM.colors.success : "#e55" }}>
                  Krok 1 – OAuth token: {diag.tokenOk ? "OK" : "SELHAL"}
                </div>
                {diag.tokenError && (
                  <div style={{ fontSize: "11px", color: "#e77", marginTop: "4px", fontFamily: "monospace", wordBreak: "break-all" }}>
                    {diag.tokenError}
                  </div>
                )}
              </div>
            </div>

            {/* Payment creation result */}
            {diag.tokenOk && (
              <div style={{
                display: "flex", alignItems: "flex-start", gap: "10px", padding: "12px 14px", marginBottom: "16px",
                borderRadius: "5px",
                background: diag.paymentTestOk ? "#0a1f0a" : "#1f0a0a",
                border: `1px solid ${diag.paymentTestOk ? "#1a4d1a" : "#4d1a1a"}`,
              }} data-testid="gopay-diag-payment-result">
                <span style={{ fontSize: "16px", flexShrink: 0 }}>{diag.paymentTestOk ? "✓" : "✗"}</span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "13px", fontWeight: 600, color: diag.paymentTestOk ? DESIGN_SYSTEM.colors.success : "#e55" }}>
                    Krok 2 – Vytvoření platby (1 CZK test): {diag.paymentTestOk ? "OK — GoPay přijal platbu" : "SELHAL — GoPay odmítl platbu"}
                  </div>
                  {diag.paymentTestDetail && !diag.paymentTestOk && (
                    <div style={{ fontSize: "11px", color: "#e77", marginTop: "6px", fontFamily: "monospace", wordBreak: "break-all", whiteSpace: "pre-wrap", background: DESIGN_SYSTEM.colors.tertiary, padding: "8px", borderRadius: "4px" }}>
                      {diag.paymentTestDetail}
                    </div>
                  )}
                  {diag.paymentTestOk && (
                    <div style={{ marginTop: "6px" }}>
                      <div style={{ fontSize: "11px", color: "#5c5", marginBottom: "6px" }}>
                        Platební brána funguje. Testovací platba přijata GoPay.
                      </div>
                      {diag.paymentTestUrl && diag.paymentTestUrl !== diag.domain && (
                        <div style={{ padding: "10px 12px", background: "#1a1000", border: "1px solid #4d3000", borderRadius: "4px", fontSize: "12px", color: "#f5b150", lineHeight: 1.8 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 700, marginBottom: "4px" }}>
                            <AlertTriangle size={13} />
                            <span>Funguje jiná URL než APP_URL!</span>
                          </div>
                          GoPay přijal: <span style={{ fontFamily: "monospace", color: DESIGN_SYSTEM.colors.textPrimary }}>{diag.paymentTestUrl}</span><br />
                          Tvůj APP_URL: <span style={{ fontFamily: "monospace", color: "#e55" }}>{diag.domain}</span><br />
                          <span style={{ color: "#e8c97a" }}>
                            Oprav v Render → Environment:<br />
                            <span style={{ fontFamily: "monospace", color: DESIGN_SYSTEM.colors.textPrimary }}>APP_URL = {diag.paymentTestUrl}</span>
                          </span>
                        </div>
                      )}
                      {diag.paymentTestUrl && diag.paymentTestUrl === diag.domain && (
                        <div style={{ fontSize: "11px", color: "#5c5" }}>
                          APP_URL je správně nastaven na <span style={{ fontFamily: "monospace" }}>{diag.domain}</span>.
                        </div>
                      )}
                    </div>
                  )}
                  {!diag.paymentTestOk && diag.allRejected && (
                    <div style={{ marginTop: "10px", padding: "14px", background: "#1a1000", border: "1px solid #4d3000", borderRadius: "4px", fontSize: "12px", color: "#f5b150", lineHeight: 1.9 }}>
                      <div style={{ fontWeight: 700, marginBottom: "6px", fontSize: "13px", display: "flex", alignItems: "center", gap: "6px" }}>
                        <AlertTriangle size={14} />
                        <span>Všechny URL varianty odmítnuty — nutná aktivace domény</span>
                      </div>
                      <div style={{ color: "#e8c97a", marginBottom: "10px", lineHeight: 1.7 }}>
                        GoPay zamítl <strong>všechny kombinace</strong> (https/http, www/bez www) — toto <strong>není chyba v kódu</strong>.
                        Doména musí být aktivována GoPay týmem. Jde o jejich povinný Krok 4.
                      </div>
                      <div style={{ borderTop: "1px solid #4d3000", paddingTop: "12px" }}>
                        <div style={{ color: DESIGN_SYSTEM.colors.textPrimary, fontWeight: 700, marginBottom: "8px" }}>
                          Pošli email na <span style={{ fontFamily: "monospace", color: "#ffd080" }}>integrace@gopay.cz</span>
                        </div>
                        <div style={{ background: "#0d0a00", border: "1px solid #3d2d00", borderRadius: "4px", padding: "12px 14px", fontSize: "11px", color: DESIGN_SYSTEM.colors.textPrimary, lineHeight: 2.1 }}>
                          <div style={{ color: DESIGN_SYSTEM.colors.textSecondary, marginBottom: "4px" }}>── zkopíruj tento email ──</div>
                          <div><span style={{ color: DESIGN_SYSTEM.colors.textSecondary }}>Předmět:</span> Aktivace integrace GoPay API – voodoo808.com</div>
                          <div style={{ marginTop: "8px" }}>
                            Dobrý den,<br />
                            chci aktivovat GoPay platební bránu přes API pro e-shop <strong>voodoo808.com</strong>.<br />
                            <br />
                            GoID: <strong>{diag.goId || "8323139649"}</strong><br />
                            Propojení: vlastní API integrace (gopay-nodejs, Node.js).<br />
                            <br />
                            Prosím o povolení této návratové URL a této notifikační URL:<br />
                            <strong>https://voodoo808.com/payment/return</strong><br />
                            <strong>https://voodoo808.com/payment/notify</strong><br />
                            <br />
                            Děkuji.
                          </div>
                        </div>
                        <div style={{ marginTop: "10px", color: DESIGN_SYSTEM.colors.textSecondary, fontSize: "11px" }}>
                          GoPay odpoví do 1 pracovního dne (integrace@gopay.cz). Po aktivaci spusť test znovu — Krok 2 se zezelená a platby začnou fungovat.
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div style={{ borderTop: "1px solid #1a1a1a" }}>
              {row("Režim", <span style={{ color: diag.isSandbox ? "#f5a623" : DESIGN_SYSTEM.colors.success, fontWeight: 600 }}>{diag.isSandbox ? "SANDBOX (testovací)" : "PRODUCTION (ostrý)"}</span>)}
              {row("GoPay API URL", diag.apiUrl)}
              {row("NODE_ENV", diag.nodeEnv)}
              {row("GOPAY_SANDBOX", diag.gopaySandboxEnv)}
              {row("APP_URL", (
                <span style={{ color: diag.rawAppUrl === "(not set)" ? "#e55" : DESIGN_SYSTEM.colors.textSecondary }}>
                  {diag.rawAppUrl}
                  {diag.rawAppUrl === "(not set)" && " (není nastaveno)"}
                </span>
              ))}
              {row("GOPAY_RETURN_DOMAIN", (
                <span style={{ color: diag.gopayReturnDomain === "(not set)" ? DESIGN_SYSTEM.colors.textSecondary : "#24e053" }}>
                  {diag.gopayReturnDomain}
                  {diag.gopayReturnDomain === "(not set)" && " (volitelné — nastavit pro fix chyby 111)"}
                </span>
              ))}
              {row("Aktivní return URL doména", (
                <span style={{ color: diag.domain.startsWith("http://localhost") ? "#e55" : DESIGN_SYSTEM.colors.textSecondary }}>
                  {diag.domain}
                  {diag.domain.startsWith("http://localhost") && " (GoPay odmítá localhost — nastav APP_URL)"}
                  {!diag.domain.startsWith("http://localhost") && ` (zdroj: ${diag.appUrlVar})`}
                </span>
              ))}
              {row("GOPAY_CLIENT_ID", diag.clientIdSet ? "✓ nastaveno" : <span style={{ color: "#e55" }}>✗ chybí</span>)}
              {row("GOPAY_CLIENT_SECRET", diag.clientSecretSet ? "✓ nastaveno" : <span style={{ color: "#e55" }}>✗ chybí</span>)}
              {row("GOPAY_GOID", diag.goIdSet ? "✓ nastaveno" : <span style={{ color: "#e55" }}>✗ chybí</span>)}
            </div>

            {(!diag.tokenOk || !diag.paymentTestOk) && (
              <div style={{ marginTop: "16px", padding: "12px 14px", background: DESIGN_SYSTEM.colors.tertiary, borderRadius: "5px", fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary, lineHeight: "1.9" }}>
                <div style={{ color: DESIGN_SYSTEM.colors.textSecondary, fontWeight: 600, marginBottom: "6px" }}>Jak opravit:</div>
                {diag.domain.startsWith("http://localhost") && (
                  <div>• Nastav <span style={{ color: DESIGN_SYSTEM.colors.textSecondary, fontFamily: "monospace" }}>APP_URL = https://www.voodoo808.com</span> v Render → Environment</div>
                )}
                {!diag.clientIdSet && <div>• Nastav <span style={{ color: DESIGN_SYSTEM.colors.textSecondary, fontFamily: "monospace" }}>GOPAY_CLIENT_ID</span> v Render</div>}
                {!diag.clientSecretSet && <div>• Nastav <span style={{ color: DESIGN_SYSTEM.colors.textSecondary, fontFamily: "monospace" }}>GOPAY_CLIENT_SECRET</span> v Render</div>}
                {!diag.goIdSet && <div>• Nastav <span style={{ color: DESIGN_SYSTEM.colors.textSecondary, fontFamily: "monospace" }}>GOPAY_GOID</span> v Render</div>}
                {diag.tokenOk && !diag.paymentTestOk && diag.paymentTestDetail && diag.paymentTestDetail.includes("return_url") && (
                  <div>• <strong style={{ color: DESIGN_SYSTEM.colors.textSecondary }}>Přihlas se do GoPay merchant portálu</strong> a přidej doménu <span style={{ color: DESIGN_SYSTEM.colors.textSecondary, fontFamily: "monospace" }}>https://www.voodoo808.com</span> jako povolenou return URL adresu.</div>
                )}
                {diag.tokenOk && !diag.paymentTestOk && diag.paymentTestDetail && !diag.paymentTestDetail.includes("return_url") && (
                  <div>• Token OK, ale vytvoření platby selhalo. Zkontroluj detail chyby výše — může jít o problém s GoID nebo konfigurací účtu.</div>
                )}
                {!diag.tokenOk && diag.clientIdSet && diag.clientSecretSet && diag.goIdSet && !diag.domain.startsWith("http://localhost") && (
                  <div>• Přihlašovací údaje jsou nastaveny, ale token selhal. Zkontroluj, že <span style={{ color: DESIGN_SYSTEM.colors.textSecondary, fontFamily: "monospace" }}>GOPAY_SANDBOX</span> odpovídá druhu credentials.</div>
                )}
                <div>• Po každé změně v GoPay portálu nebo Renderu spusť test znovu.</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function KonfiguraceTab() {
  const [items, setItems] = useState<{ key: string; label: string; group: string; required: boolean; set: boolean }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ffmpegHealth, setFfmpegHealth] = useState<{ ok: boolean; version: string; source: string; durationMs: number } | null | "loading">("loading");

  const checkFfmpegHealth = async () => {
    setFfmpegHealth("loading");
    try {
      const res = await fetch("/api/beats/ffmpeg-health", { credentials: "include" });
      const data = await res.json();
      setFfmpegHealth(data);
    } catch {
      setFfmpegHealth({ ok: false, version: "network error", source: "unknown", durationMs: 0 });
    }
  };

  useEffect(() => {
    fetch("/api/admin/config-check", { credentials: "include" })
      .then((r) => r.json())
      .then((data) => { setItems(data); setLoading(false); })
      .catch(() => { setError("Nepodařilo se načíst konfiguraci."); setLoading(false); });
    checkFfmpegHealth();
  }, []);

  const groups = items.reduce<Record<string, typeof items>>((acc, item) => {
    if (!acc[item.group]) acc[item.group] = [];
    acc[item.group].push(item);
    return acc;
  }, {});

  const missing = items.filter((i) => i.required && !i.set);
  const allOk = missing.length === 0;

  const rowStyle: React.CSSProperties = {
    display: "flex", alignItems: "center", justifyContent: "space-between",
    padding: "10px 14px", borderBottom: "1px solid #1a1a1a",
  };
  const labelStyle: React.CSSProperties = { fontSize: "13px", color: "#bbb" };
  const keyStyle: React.CSSProperties = { fontSize: "11px", color: "#555", fontFamily: "monospace", marginTop: "2px" };

  return (
    <div data-testid="tab-konfigurace">
      <h2 style={{ marginBottom: "6px", color: DESIGN_SYSTEM.colors.textPrimary, fontSize: "18px" }}>Konfigurace prostředí</h2>
      <p style={{ marginBottom: "24px", color: "#555", fontSize: "13px" }}>
        Přehled environment variables potřebných pro správný chod webu — zkontroluj je v nastavení Renderu.
      </p>

      {/* ── FFmpeg status ── */}
      {(() => {
        const isLoading = ffmpegHealth === "loading";
        const health = ffmpegHealth !== "loading" ? ffmpegHealth : null;
        const ok = health?.ok;
        return (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "8px 14px", marginBottom: "24px", background: isLoading ? "rgba(255,255,255,0.01)" : ok ? "rgba(76,175,80,0.04)" : "rgba(229,57,53,0.06)", border: `1px solid ${isLoading ? DESIGN_SYSTEM.colors.inputs : ok ? "#1a3d1a" : "#3a1010"}`, borderRadius: "6px" }}>
            <div style={{ width: "7px", height: "7px", borderRadius: "50%", background: isLoading ? DESIGN_SYSTEM.colors.border : ok ? DESIGN_SYSTEM.colors.success : "#e53935", flexShrink: 0, boxShadow: !isLoading ? `0 0 6px ${ok ? DESIGN_SYSTEM.colors.success : "#e53935"}` : "none" }} />
            <span style={{ fontSize: "12px", color: isLoading ? "#444" : ok ? DESIGN_SYSTEM.colors.success : "#e53935", fontFamily: "monospace", flex: 1 }}>
              {isLoading ? "ffmpeg: ověřuji…" : ok ? `ffmpeg ${health.version} · ${health.source}` : "ffmpeg NEDOSTUPNÝ — waveformy nebudou generovány"}
            </span>
            <button onClick={checkFfmpegHealth} disabled={isLoading} data-testid="button-check-ffmpeg-health" style={{ background: "none", border: "1px solid #222", color: "#444", fontSize: "10px", padding: "2px 7px", borderRadius: "4px", cursor: isLoading ? "not-allowed" : "pointer", opacity: isLoading ? 0.4 : 1 }}>{isLoading ? "…" : "Ověřit"}</button>
          </div>
        );
      })()}

      <GoogleOAuthDiagPanel />

      <GopayDiagPanel />

      <SaleNotificationsDiagPanel />

      {loading && <p style={{ color: "#555" }}>Načítám…</p>}
      {error && <p style={{ color: "#e55" }}>{error}</p>}

      {!loading && !error && (
        <>
          <div style={{
            padding: "12px 16px", marginBottom: "24px", borderRadius: "6px",
            background: allOk ? "#0a1f0a" : "#1f0a0a",
            border: `1px solid ${allOk ? "#1a4d1a" : "#4d1a1a"}`,
            display: "flex", alignItems: "center", gap: "10px",
          }} data-testid="config-status-banner">
            {allOk ? <CheckCircle2 size={18} color="#5d5" style={{ flexShrink: 0 }} /> : <AlertTriangle size={18} color="#e77" style={{ flexShrink: 0 }} />}
            <span style={{ fontSize: "13px", color: allOk ? "#5d5" : "#e77" }}>
              {allOk
                ? "Všechny povinné proměnné jsou nastaveny."
                : `${missing.length} povinná proměnná${missing.length > 1 ? " nejsou nastaveny" : " není nastavena"}: ${missing.map((m) => m.key).join(", ")}`}
            </span>
          </div>

          {Object.entries(groups).map(([group, groupItems]) => (
            <div key={group} style={{ marginBottom: "24px" }}>
              <div style={{ fontSize: "11px", color: "#444", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: "8px", paddingLeft: "14px" }}>
                {group}
              </div>
              <div style={{ border: "1px solid #222", borderRadius: "6px", overflow: "hidden" }}>
                {groupItems.map((item) => (
                  <div key={item.key} style={rowStyle} data-testid={`config-row-${item.key}`}>
                    <div>
                      <div style={labelStyle}>{item.label}</div>
                      <div style={keyStyle}>{item.key}</div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                      {!item.required && (
                        <span style={{ fontSize: "10px", color: "#444", border: "1px solid #2a2a2a", borderRadius: "3px", padding: "1px 5px" }}>
                          volitelné
                        </span>
                      )}
                      <span style={{
                        fontSize: "12px", fontWeight: 600, padding: "3px 10px", borderRadius: "4px",
                        background: item.set ? "#0d2b0d" : (item.required ? "#2b0d0d" : DESIGN_SYSTEM.colors.inputs),
                        color: item.set ? DESIGN_SYSTEM.colors.success : (item.required ? "#e55" : "#555"),
                        border: `1px solid ${item.set ? "#1a4d1a" : (item.required ? "#4d1a1a" : DESIGN_SYSTEM.colors.border)}`,
                      }} data-testid={`config-status-${item.key}`}>
                        {item.set ? "Nastaveno" : "Chybí"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div style={{ padding: "16px", background: DESIGN_SYSTEM.colors.tertiary, border: "1px solid #1a1a1a", borderRadius: "6px", fontSize: "12px", color: "#444", lineHeight: "1.8" }}>
            <div style={{ color: "#555", marginBottom: "8px", fontWeight: 600 }}>Jak přidat chybějící proměnné na Renderu:</div>
            <div>1. Přejdi do <span style={{ color: DESIGN_SYSTEM.colors.textSecondary, fontFamily: "monospace" }}>dashboard.render.com → projekt → Environment</span></div>
            <div>2. Přidej každou chybějící proměnnou pod <span style={{ color: DESIGN_SYSTEM.colors.textSecondary, fontFamily: "monospace" }}>Environment Variables</span></div>
            <div>3. Ulož změny — Render automaticky provede redeploy a načte nové proměnné</div>
          </div>
        </>
      )}
    </div>
  );
}

type NastaveniSubTab = "artworks" | "seo" | "marketing" | "konfigurace";

function MarketingEmailSettingsTab() {
  const [mode, setMode] = useState<"production" | "test">("test");
  const [testRecipients, setTestRecipients] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/marketing/settings", { credentials: "include" })
      .then(r => r.ok ? r.json() : {})
      .then(data => {
        setMode(data.marketing_email_mode === "production" ? "production" : "test");
        setTestRecipients(data.marketing_test_recipients || "");
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    try {
      await fetch("/api/marketing/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ marketingEmailMode: mode, marketingTestRecipients: testRecipients }),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div style={{ color: "#555", padding: "20px" }}>Načítám…</div>;

  return (
    <div style={{ maxWidth: "560px" }}>
      <div style={{ padding: "18px", background: mode === "production" ? "rgba(255,82,82,0.06)" : "rgba(36,224,83,0.06)", border: `1px solid ${mode === "production" ? "rgba(255,82,82,0.25)" : "rgba(36,224,83,0.25)"}`, borderRadius: "10px", marginBottom: "20px" }}>
        <div style={{ fontSize: "13px", fontWeight: 600, color: mode === "production" ? "#ff5252" : "#24e053", marginBottom: "6px", display: "flex", alignItems: "center", gap: "6px" }}>
          {mode === "production" ? (
            <>
              <AlertTriangle size={14} />
              <span>Produkční režim aktivní</span>
            </>
          ) : (
            <>
              <CheckCircle2 size={14} />
              <span>Testovací režim aktivní</span>
            </>
          )}
        </div>
        <div style={{ fontSize: "12px", color: "#888", lineHeight: 1.6 }}>
          {mode === "production"
            ? "Marketingové journeys a kampaně odesílají skutečné e-maily všem způsobilým odběratelům."
            : "Marketingové journeys a kampaně odesílají e-maily pouze na testovací adresy níže — odběratelé nic nedostanou."}
        </div>
      </div>

      <div style={{ marginBottom: "16px" }}>
        <label style={{ display: "block", fontSize: "12px", color: "#888", marginBottom: "8px" }}>Režim odesílání</label>
        <div style={{ display: "flex", gap: "8px" }}>
          <button
            onClick={() => setMode("test")}
            className={mode === "test" ? "btn btn-filled" : "btn"}
            style={{ borderRadius: "4px", fontSize: "12px", flex: 1, ...(mode !== "test" ? { borderColor: "#444" } : {}) }}
          >
            Test
          </button>
          <button
            onClick={() => setMode("production")}
            className={mode === "production" ? "btn btn-filled" : "btn"}
            style={{ borderRadius: "4px", fontSize: "12px", flex: 1, ...(mode !== "production" ? { borderColor: "#ff5252", color: "#ff5252" } : {}) }}
          >
            Produkce
          </button>
        </div>
      </div>

      <div style={{ marginBottom: "20px" }}>
        <label style={{ display: "block", fontSize: "12px", color: "#888", marginBottom: "8px" }}>Testovací příjemci (odděleni čárkou)</label>
        <input
          value={testRecipients}
          onChange={e => setTestRecipients(e.target.value)}
          placeholder="vy@voodoo808.com"
          style={{ width: "100%", padding: "9px 12px", background: "#111", border: "1px solid #2a2a2a", borderRadius: "4px", color: "#eee", fontSize: "13px", boxSizing: "border-box" }}
        />
        <p style={{ fontSize: "11px", color: "#555", marginTop: "6px", lineHeight: 1.5 }}>
          V testovacím režimu se všechny automatické marketingové e-maily přesměrují na první adresu v tomto seznamu.
        </p>
      </div>

      <button onClick={handleSave} disabled={saving} className="btn btn-filled" style={{ borderRadius: "4px", fontSize: "13px" }}>
        {saving ? "Ukládám…" : saved ? "Uloženo" : "Uložit nastavení"}
      </button>
    </div>
  );
}

function NastaveniTab({ settings, onRefresh, beats }: { settings: Record<string, string>; onRefresh: () => Promise<void>; beats: Beat[] }) {
  const [sub, setSub] = useState<NastaveniSubTab>("artworks");

  const SUB_TABS: { id: NastaveniSubTab; label: string }[] = [
    { id: "artworks",    label: "Artwork" },
    { id: "seo",         label: "SEO" },
    { id: "marketing",   label: "Marketing e-maily" },
    { id: "konfigurace", label: "Konfigurace" },
  ];

  return (
    <div style={{ paddingBottom: "60px" }}>
      <div style={{ marginBottom: "28px" }}>
        <h1 style={{ margin: 0, fontSize: "22px", fontWeight: 700, letterSpacing: "-0.01em", color: DESIGN_SYSTEM.colors.textPrimary }}>Nastavení</h1>
        <p style={{ margin: "6px 0 0", fontSize: "13px", color: "#444" }}>Výchozí artwork, SEO, e-maily a konfigurace prostředí</p>
      </div>

      {/* Sub-tab nav */}
      <div style={{
        display: "flex",
        gap: "2px",
        padding: "4px",
        background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(255,255,255,0.07)",
        borderRadius: "10px",
        marginBottom: "32px",
        width: "fit-content",
        flexWrap: "wrap",
      }}>
        {SUB_TABS.map(({ id, label }) => {
          const active = sub === id;
          return (
            <button
              key={id}
              onClick={() => setSub(id)}
              style={{
                padding: "7px 16px",
                fontSize: "13px",
                fontFamily: "inherit",
                border: "none",
                borderRadius: "7px",
                cursor: "pointer",
                transition: "all 140ms",
                background: active ? "rgba(255,255,255,0.1)" : "transparent",
                color: active ? DESIGN_SYSTEM.colors.textPrimary : "#555",
                fontWeight: active ? 600 : 400,
                letterSpacing: "0.01em",
              }}
              onMouseEnter={e => { if (!active) (e.currentTarget as HTMLButtonElement).style.color = DESIGN_SYSTEM.colors.textSecondary; }}
              onMouseLeave={e => { if (!active) (e.currentTarget as HTMLButtonElement).style.color = "#555"; }}
            >
              {label}
            </button>
          );
        })}
      </div>

      {sub === "artworks"    && <ArtworksTab settings={settings} onRefresh={onRefresh} beats={beats} />}
      {sub === "seo"         && <SEOTab settings={settings} onRefresh={onRefresh} />}
      {sub === "marketing"   && <MarketingEmailSettingsTab />}
      {sub === "konfigurace" && <KonfiguraceTab />}
    </div>
  );
}

function FilterSlider({
  label, suffix, min, max, value, onChange, resetTo, testId,
}: {
  label: string; suffix: string; min: number; max: number; value: number; onChange: (v: number) => void; resetTo?: number; testId?: string;
}) {
  const isAtRest = resetTo == null ? value === 0 : value === resetTo;
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "6px" }}>
        <span style={{ fontSize: "12px", color: DESIGN_SYSTEM.colors.textSecondary }}>{label}</span>
        <span style={{ fontSize: "11px", color: isAtRest ? "#444" : DESIGN_SYSTEM.colors.textSecondary, fontFamily: "monospace" }}>
          {value}{suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ width: "100%" }}
        data-testid={testId}
      />
    </div>
  );
}

export default Admin;