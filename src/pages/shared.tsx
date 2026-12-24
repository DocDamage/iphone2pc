import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VirtualList } from "../components/VirtualList";
import {
  Activity,
  AlertTriangle,
  ArchiveRestore,
  ArrowDownToLine,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clipboard,
  Clock3,
  Command,
  Copy,
  Download,
  FileUp,
  ExternalLink,
  File,
  FileArchive,
  FileImage,
  FileText,
  FolderOpen,
  FolderPlus,
  FolderSync,
  Gauge,
  HardDrive,
  HeartPulse,
  History,
  Images,
  Inbox,
  Info,
  Laptop,
  Link2,
  Layers3,
  LockKeyhole,
  Menu,
  MonitorDown,
  Moon,
  MoreHorizontal,
  Music2,
  PackageOpen,
  Pause,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Sun,
  Tag,
  Trash2,
  TrendingUp,
  UploadCloud,
  Usb,
  Video,
  Wifi,
  Zap,
  X
} from "lucide-react";
import type {
  ActiveTransfer,
  AppSettings,
  AppSnapshot,
  AutomationRule,
  ClipboardEntry,
  DevicePermissions,
  DiagnosticReport,
  DriveEntry,
  FileRequest,
  FileRequestUpload,
  MediaPreview,
  MusicLibraryItem,
  PhoneDocumentFile,
  PhoneMusicCollection,
  PhoneMusicLibrary,
  PhoneMusicTrack,
  PrivateShareLink,
  ProducerPackage,
  SharedFile,
  SyncProfile,
  TrustedDevice,
  TransferRecord,
  TransferMetadataPatch,
  TransferStatus,
  UsbDevice,
  VaultItem,
  WatchFolder
} from "../../electron/core/types";
import {
  detectMediaKind,
  isPlayableMediaKind,
  type PlayableMediaKind
} from "../../electron/core/media-kind";
import {
  AudioPreviewPlayer,
  type AudioPlayerSnapshot,
  type AudioPreviewPlayerHandle,
  type AudioPreviewTrack
} from "../components/AudioPreviewPlayer";
import { resolvedLanguage, translate, useI18n } from "../i18n";


export type Page =
  | "music"
  | "home"
  | "transfers"
  | "gallery"
  | "share"
  | "links"
  | "requests"
  | "drive"
  | "sync"
  | "studio"
  | "clipboard"
  | "usb"
  | "vault"
  | "storage"
  | "recovery"
  | "settings";
export type Toast = { id: number; message: string; tone: "success" | "error" | "info" };
export type ActionStatus = Pick<Toast, "message" | "tone">;
export type MediaPlayerSummary = Pick<
  AudioPlayerSnapshot,
  "currentTrackId" | "status" | "isPlaying" | "error"
>;
export type HistoryFilter =
  | "all"
  | TransferStatus
  | "favorite"
  | "recent"
  | "large"
  | "music"
  | "photos";

export const api = new Proxy({} as typeof window.pocketdock, {
  get(_target, prop) {
    const bridge = (
      globalThis as unknown as { window?: { pocketdock?: Record<PropertyKey, unknown> } }
    ).window?.pocketdock;
    const value = bridge?.[prop];
    return typeof value === "function" ? value.bind(bridge) : value;
  }
});

export const MUSIC_PLAYER_PREFIX = "music:";
export const TRANSFER_PLAYER_PREFIX = "transfer:";

export function musicPlayerId(id: string): string {
  return `${MUSIC_PLAYER_PREFIX}${id}`;
}

export function transferPlayerId(id: string): string {
  return `${TRANSFER_PLAYER_PREFIX}${id}`;
}

export function playerSourceId(id: string): { scope: "music" | "transfer"; id: string } | null {
  if (id.startsWith(MUSIC_PLAYER_PREFIX) && id.length > MUSIC_PLAYER_PREFIX.length) {
    return { scope: "music", id: id.slice(MUSIC_PLAYER_PREFIX.length) };
  }
  if (id.startsWith(TRANSFER_PLAYER_PREFIX) && id.length > TRANSFER_PLAYER_PREFIX.length) {
    return { scope: "transfer", id: id.slice(TRANSFER_PLAYER_PREFIX.length) };
  }
  return null;
}

export function getPhoneMusicCollections(library: PhoneMusicLibrary): PhoneMusicCollection[] {
  return library.collections;
}

export function getPhoneMusicCollectionTrackIds(collection: PhoneMusicCollection): string[] {
  const payload = collection as unknown as {
    trackExternalIds?: unknown;
    trackIds?: unknown;
  };
  const ids = Array.isArray(payload.trackExternalIds)
    ? payload.trackExternalIds
    : Array.isArray(payload.trackIds)
      ? payload.trackIds
      : [];
  return ids.filter((id): id is string => typeof id === "string");
}

export function messageFromError(error: unknown, fallback = "That action could not be completed."): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  return fallback;
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand-lockup ${compact ? "compact" : ""}`}>
      <img
        className="brand-logo"
        src={
          compact
            ? "./branding/pocketdock_badge_mark.png"
            : "./branding/pocketdock_primary_horizontal.png"
        }
        alt="PocketDock"
      />
    </div>
  );
}

export function formatBytes(bytes: number, precision = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const power = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** power;
  return `${value.toFixed(power === 0 ? 0 : precision)} ${units[power]}`;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  return new Intl.DateTimeFormat(undefined, {
    ...(sameDay
      ? { hour: "numeric", minute: "2-digit" }
      : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
  }).format(date);
}

export function formatDuration(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return "—";
  }
  const totalSeconds = Math.round(seconds);
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const remainingSeconds = totalSeconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`
    : `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

export function fileIcon(name: string, size = 19) {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  if (["jpg", "jpeg", "png", "gif", "heic", "webp", "svg"].includes(extension)) {
    return <FileImage size={size} />;
  }
  if (["mp4", "mov", "m4v", "avi", "mkv"].includes(extension)) {
    return <Video size={size} />;
  }
  if (["mp3", "wav", "m4a", "aac", "flac"].includes(extension)) {
    return <Music2 size={size} />;
  }
  if (["zip", "rar", "7z", "tar", "gz"].includes(extension)) {
    return <FileArchive size={size} />;
  }
  if (["txt", "pdf", "doc", "docx", "md", "rtf"].includes(extension)) {
    return <FileText size={size} />;
  }
  return <File size={size} />;
}

export function EmptyState({
  icon,
  title,
  children
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon}</div>
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  );
}

export function TransferBadge({ status }: { status: TransferStatus }) {
  const { t } = useI18n();
  const labels: Record<TransferStatus, string> = {
    active: t("Transferring"),
    completed: t("Complete"),
    failed: t("Failed"),
    cancelled: t("Cancelled")
  };
  return <span className={`status-badge ${status}`}>{labels[status]}</span>;
}

export function TransferRow({
  transfer,
  onReveal,
  onToggleFavorite,
  onEdit,
  selected,
  onSelect,
  actionsDisabled = false,
  detailed = false
}: {
  transfer: TransferRecord;
  onReveal: (id: string) => void;
  onToggleFavorite?: (transfer: TransferRecord) => void;
  onEdit?: (transfer: TransferRecord) => void;
  selected?: boolean;
  onSelect?: (transfer: TransferRecord, selected: boolean) => void;
  actionsDisabled?: boolean;
  detailed?: boolean;
}) {
  return (
    <div
      className={`transfer-row ${detailed ? "detailed" : ""} ${onSelect ? "selectable" : ""} ${selected ? "selected" : ""}`}
    >
      {onSelect && (
        <input
          className="transfer-select"
          type="checkbox"
          checked={Boolean(selected)}
          disabled={actionsDisabled}
          aria-label={`Select ${transfer.fileName}`}
          onChange={(event) => onSelect(transfer, event.target.checked)}
        />
      )}
      <div className="file-type-icon">{fileIcon(transfer.fileName)}</div>
      <div className="transfer-primary">
        <strong title={transfer.fileName}>{transfer.fileName}</strong>
        <span>
          {transfer.direction === "iphone-to-pc" ? transfer.sourceDevice : "This PC"} ·{" "}
          {formatBytes(transfer.size)}
        </span>
        {detailed && Boolean(transfer.tags?.length) && (
          <div className="transfer-tags">
            {transfer.tags?.slice(0, 3).map((tag) => <em key={tag}>#{tag}</em>)}
          </div>
        )}
      </div>
      {detailed && (
        <div className="transfer-direction">
          {transfer.direction === "iphone-to-pc" ? (
            <>
              <Smartphone size={16} /> <ArrowRight size={14} /> <Laptop size={16} />
            </>
          ) : (
            <>
              <Laptop size={16} /> <ArrowRight size={14} /> <Smartphone size={16} />
            </>
          )}
        </div>
      )}
      <div className="transfer-time">{formatDate(transfer.completedAt ?? transfer.createdAt)}</div>
      <TransferBadge status={transfer.status} />
      <div className="transfer-actions">
        {onToggleFavorite && (
          <button
            className={`icon-button small favorite-button ${transfer.favorite ? "active" : ""}`}
            aria-label={transfer.favorite ? "Remove from favorites" : "Add to favorites"}
            title={transfer.favorite ? "Remove from favorites" : "Add to favorites"}
            disabled={actionsDisabled}
            onClick={() => onToggleFavorite(transfer)}
          >
            <Star size={16} fill={transfer.favorite ? "currentColor" : "none"} />
          </button>
        )}
        {onEdit && (
          <button
            className="icon-button small"
            aria-label="Edit tags and note"
            title="Tags and note"
            disabled={actionsDisabled}
            onClick={() => onEdit(transfer)}
          >
            <Tag size={16} />
          </button>
        )}
        <button
          className="icon-button small"
          aria-label="Show file in folder"
          title="Show in folder"
          disabled={actionsDisabled || !transfer.savedPath}
          onClick={() => onReveal(transfer.id)}
        >
          <FolderOpen size={17} />
        </button>
      </div>
    </div>
  );
}

export function TransferMetadataDialog({
  transfer,
  onClose,
  onSave,
  saving
}: {
  transfer: TransferRecord;
  onClose: () => void;
  onSave: (patch: TransferMetadataPatch) => Promise<void>;
  saving: boolean;
}) {
  const [tags, setTags] = useState((transfer.tags ?? []).join(", "));
  const [note, setNote] = useState(transfer.note ?? "");
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={() => {
        if (!saving) onClose();
      }}
    >
      <form
        className="metadata-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="metadata-title"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          void onSave({
            tags: tags.split(","),
            note
          });
        }}
      >
        <button type="button" className="modal-close" disabled={saving} onClick={onClose} aria-label="Close">
          <X size={17} />
        </button>
        <div className="settings-icon"><Tag size={21} /></div>
        <span className="eyebrow">Transfer Library</span>
        <h2 id="metadata-title">Organize this transfer</h2>
        <p className="metadata-file-name">{transfer.fileName}</p>
        <label>
          Tags
          <input
            autoFocus
            value={tags}
            disabled={saving}
            maxLength={420}
            placeholder="client, receipts, favorites"
            onChange={(event) => setTags(event.target.value)}
          />
          <small>Separate tags with commas. Up to 12 are saved locally.</small>
        </label>
        <label>
          Private note
          <textarea
            value={note}
            disabled={saving}
            maxLength={2_000}
            rows={5}
            placeholder="Add context you’ll want later…"
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        <div className="dialog-actions">
          <button type="button" className="secondary-button" disabled={saving} onClick={onClose}>Cancel</button>
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? <RefreshCw className="spin" size={16} /> : <Check size={16} />} {saving ? "Saving…" : "Save details"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled = false
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      className={`toggle ${checked ? "on" : ""}`}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}

export function Onboarding({
  onDone
}: {
  onDone: () => Promise<void>;
}) {
  const [step, setStep] = useState(0);
  const screens = [
    {
      icon: <Sparkles size={38} />,
      eyebrow: "PocketDock 4",
      title: "Your private bridge between iPhone and PC.",
      body: "Move full-quality photos, videos, contacts, documents, beats, and complete folders without putting them in someone else’s cloud."
    },
    {
      icon: <QrCode size={38} />,
      eyebrow: "Start in seconds",
      title: "Scan for a quick transfer. Install the app for everything else.",
      body: "The browser transfer works instantly. The native iPhone app adds Camera Roll and contacts backup, Files integration, remote access, folder sync, and background continuation."
    },
    {
      icon: <ShieldCheck size={38} />,
      eyebrow: "Private by design",
      title: "Paired routes are encrypted, verified, and permissioned.",
      body: "Paired LAN transfers use encrypted chunks and SHA-256 verification. Remote sessions add ephemeral keys and replay protection. Each trusted iPhone gets its own capabilities."
    },
    {
      icon: <ArchiveRestore size={38} />,
      eyebrow: "Built for real workflows",
      title: "Drive, request, deliver, automate, and recover.",
      body: "Browse an approved PC folder in Files, request uploads without accounts, build client-ready producer packages with resilient artwork matching, and roll back from verified restore points."
    }
  ];
  const screen = screens[step];

  return (
    <div className="modal-backdrop">
      <div className="onboarding-card">
        <button className="modal-close" onClick={() => void onDone()} aria-label="Skip setup">
          <X size={20} />
        </button>
        <div className="onboarding-art">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <img
            className="onboarding-brand-hero"
            src="./branding/pocketdock_unframed_symbol.png"
            alt=""
          />
          <div className="floating-shield">{screen.icon}</div>
        </div>
        <div className="onboarding-copy">
          <Logo />
          <span className="eyebrow">{screen.eyebrow}</span>
          <h1>{screen.title}</h1>
          <p>{screen.body}</p>
          <div className="onboarding-footer">
            <div className="step-dots">
              {screens.map((_, index) => (
                <span key={index} className={index === step ? "active" : ""} />
              ))}
            </div>
            <button
              className="primary-button"
              onClick={() => {
                if (step < screens.length - 1) setStep(step + 1);
                else void onDone();
              }}
            >
              {step === screens.length - 1 ? "Open PocketDock" : "Continue"}
              <ArrowRight size={17} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CommandPalette({
  onClose,
  onNavigate,
  onShare,
  onOpenFolder
}: {
  onClose: () => void;
  onNavigate: (page: Page) => void;
  onShare: () => void;
  onOpenFolder: () => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const commands: Array<{
    label: string;
    detail: string;
    icon: React.ReactNode;
    run: () => void;
  }> = [
    { label: "Music Library", detail: "Browse Windows audio and cached iPhone inventory", icon: <Music2 size={18} />, run: () => onNavigate("music") },
    { label: "Home", detail: "Connection and current activity", icon: <Gauge size={18} />, run: () => onNavigate("home") },
    { label: "Transfer Library", detail: "Search, tag, and review transfers", icon: <History size={18} />, run: () => onNavigate("transfers") },
    { label: "Send files to iPhone", detail: "Choose files from this PC", icon: <UploadCloud size={18} />, run: onShare },
    { label: "Private links", detail: "Create controlled encrypted delivery links", icon: <Link2 size={18} />, run: () => onNavigate("links") },
    { label: "Sync & backup", detail: "Manage automatic and remote workflows", icon: <FolderSync size={18} />, run: () => onNavigate("sync") },
    { label: "Producer Studio", detail: "Package stems and music projects", icon: <Music2 size={18} />, run: () => onNavigate("studio") },
    { label: "Encrypted Vault", detail: "Open files protected at rest", icon: <LockKeyhole size={18} />, run: () => onNavigate("vault") },
    { label: "Open save folder", detail: "Show PocketDock files in Explorer", icon: <FolderOpen size={18} />, run: onOpenFolder },
    { label: "Settings", detail: "Security, devices, and app preferences", icon: <Settings size={18} />, run: () => onNavigate("settings") }
  ];
  const normalized = query.trim().toLocaleLowerCase();
  const visible = commands.filter(
    (command) =>
      !normalized ||
      command.label.toLocaleLowerCase().includes(normalized) ||
      command.detail.toLocaleLowerCase().includes(normalized)
  );
  useEffect(() => setActiveIndex(0), [query]);
  const invoke = (command: (typeof commands)[number]) => {
    command.run();
    onClose();
  };
  return (
    <div className="command-backdrop" role="presentation" onMouseDown={onClose}>
      <div
        className="command-palette"
        role="dialog"
        aria-modal="true"
        aria-label="PocketDock command palette"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="command-search">
          <Search size={20} />
          <input
            autoFocus
            value={query}
            placeholder="Where do you want to go?"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") onClose();
              if (event.key === "ArrowDown") {
                event.preventDefault();
                if (visible.length) {
                  setActiveIndex((index) => Math.min(visible.length - 1, index + 1));
                }
              }
              if (event.key === "ArrowUp") {
                event.preventDefault();
                setActiveIndex((index) => Math.max(0, index - 1));
              }
              if (event.key === "Enter" && visible[activeIndex]) {
                invoke(visible[activeIndex]);
              }
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="command-results">
          {visible.map((command, index) => (
            <button
              key={command.label}
              className={index === activeIndex ? "active" : ""}
              aria-current={index === activeIndex ? "true" : undefined}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => invoke(command)}
            >
              <span>{command.icon}</span>
              <div><strong>{command.label}</strong><small>{command.detail}</small></div>
              {index === activeIndex && <kbd>Enter</kbd>}
            </button>
          ))}
          {!visible.length && (
            <EmptyState icon={<Search size={22} />} title="No matching action">
              Try “files”, “sync”, “vault”, or “settings”.
            </EmptyState>
          )}
        </div>
        <div className="command-footer">
          <span><Command size={13} /> PocketDock Quick Switcher</span>
          <span>Everything stays on this PC</span>
        </div>
      </div>
    </div>
  );
}

