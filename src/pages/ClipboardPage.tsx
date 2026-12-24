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
import { resolvedLanguage, translate } from "../i18n";

import {
  api,
  EmptyState,
  fileIcon,
  formatBytes,
  formatDate,
  formatDuration,
  getPhoneMusicCollections,
  getPhoneMusicCollectionTrackIds,
  Logo,
  messageFromError,
  musicPlayerId,
  Toggle,
  TransferBadge,
  TransferRow,
  transferPlayerId,
  type ActionStatus,
  type HistoryFilter,
  type MediaPlayerSummary,
  type Page,
  type Toast
} from "./shared";

export function ClipboardPage({
  entries,
  onCopy,
  onSend,
  onCapture,
  onClear
}: {
  entries: ClipboardEntry[];
  onCopy: (id: string) => void;
  onSend: (content: string) => Promise<void>;
  onCapture: () => Promise<void>;
  onClear: () => Promise<void>;
}) {
  const [content, setContent] = useState("");
  const [clipboardAction, setClipboardAction] = useState<string | null>(null);
  const clipboardActionInFlight = useRef(false);

  const runClipboardAction = async (key: string, action: () => Promise<void>) => {
    if (clipboardActionInFlight.current) return;
    clipboardActionInFlight.current = true;
    setClipboardAction(key);
    try {
      await action();
    } finally {
      clipboardActionInFlight.current = false;
      setClipboardAction(null);
    }
  };

  return (
    <div className="clipboard-layout">
      <section className="card clipboard-compose">
        <div className="clipboard-hero-icon"><Clipboard size={28} /></div>
        <span className="eyebrow">PC ↔ iPhone</span>
        <h2>One clipboard, both devices.</h2>
        <p>Share lyrics, links, notes, prompts, addresses, and anything else you can copy.</p>
        <textarea
          value={content}
          disabled={Boolean(clipboardAction)}
          maxLength={250_000}
          onChange={(event) => setContent(event.target.value)}
          placeholder="Type or paste something to share…"
        />
        <div className="clipboard-actions">
          <button
            className="primary-button"
            disabled={!content.trim() || Boolean(clipboardAction)}
            onClick={() => void runClipboardAction("send", async () => {
              await onSend(content);
              setContent("");
            })}
          >
            {clipboardAction === "send" ? <RefreshCw className="spin" size={17} /> : <UploadCloud size={17} />} {clipboardAction === "send" ? "Sharing…" : "Share text"}
          </button>
          <button
            className="secondary-button"
            disabled={Boolean(clipboardAction)}
            onClick={() => void runClipboardAction("capture", onCapture)}
          >
            {clipboardAction === "capture" ? <RefreshCw className="spin" size={16} /> : <Clipboard size={16} />} {clipboardAction === "capture" ? "Reading…" : "Use Windows clipboard"}
          </button>
        </div>
        <div className="share-security-note">
          <ShieldCheck size={17} /> Clipboard payloads use the same AES-256 encrypted channel as files.
        </div>
      </section>
      <section className="card clipboard-list-card">
        <div className="card-heading compact">
          <div>
            <span className="eyebrow">Recent clipboard</span>
            <h3>{entries.length ? `${entries.length} shared items` : "Nothing shared yet"}</h3>
          </div>
          <button
            className="secondary-button danger"
            onClick={() => {
              if (!window.confirm(`Clear all ${entries.length} shared clipboard item${entries.length === 1 ? "" : "s"}?`)) return;
              void runClipboardAction("clear", onClear);
            }}
            disabled={!entries.length || Boolean(clipboardAction)}
          >
            {clipboardAction === "clear" ? <RefreshCw className="spin" size={15} /> : <Trash2 size={15} />} {clipboardAction === "clear" ? "Clearing…" : "Clear"}
          </button>
        </div>
        <div className="desktop-clipboard-list">
          {entries.length ? entries.map((entry) => (
            <button className="desktop-clipboard-entry" key={entry.id} onClick={() => onCopy(entry.id)}>
              <div className="clipboard-kind">{entry.kind === "url" ? <ExternalLink size={18} /> : <FileText size={18} />}</div>
              <div>
                <strong>{entry.content.replace(/\s+/g, " ")}</strong>
                <span>{entry.sourceDevice} · {formatDate(entry.createdAt)}</span>
              </div>
              <Copy size={16} />
            </button>
          )) : (
            <EmptyState icon={<Clipboard size={23} />} title="The shared clipboard is empty">
              Send text from this PC or open the Clipboard tab on your iPhone.
            </EmptyState>
          )}
        </div>
      </section>
    </div>
  );
}

