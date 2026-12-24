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

export function SharePage({
  files,
  connected,
  onAdd,
  onRemove,
  onGoHome,
  onDrop
}: {
  files: SharedFile[];
  connected: number;
  onAdd: (expiresMinutes: number) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onGoHome: () => void;
  onDrop: (files: File[], expiresMinutes: number) => Promise<void>;
}) {
  const [dragging, setDragging] = useState(false);
  const [expiresMinutes, setExpiresMinutes] = useState(1_440);
  const [shareAction, setShareAction] = useState<string | null>(null);
  const shareActionInFlight = useRef(false);

  const runShareAction = async (key: string, action: () => Promise<void>) => {
    if (shareActionInFlight.current) return;
    shareActionInFlight.current = true;
    setShareAction(key);
    try {
      await action();
    } finally {
      shareActionInFlight.current = false;
      setShareAction(null);
    }
  };

  return (
    <div className="share-layout">
      <section
        className={`card share-drop-card ${dragging ? "dragging" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const droppedFiles = Array.from(event.dataTransfer.files);
          if (droppedFiles.length) {
            void runShareAction("drop", () => onDrop(droppedFiles, expiresMinutes));
          }
        }}
      >
        <div className="share-illustration">
          <div className="share-device"><Laptop size={48} /></div>
          <div className="share-path"><span /><ArrowRight size={19} /><span /></div>
          <div className="share-device phone"><Smartphone size={44} /></div>
        </div>
        <span className="eyebrow">PC → iPhone</span>
        <h2>Put a file in your pocket.</h2>
        <p>
          Choose files on this PC. They’ll appear on the connected iPhone, ready to
          download or save into Files.
        </p>
        <div className="share-availability-control">
          <label htmlFor="share-availability">Available for</label>
          <select
            id="share-availability"
            value={expiresMinutes}
            disabled={Boolean(shareAction)}
            onChange={(event) => setExpiresMinutes(Number(event.target.value))}
          >
            <option value="60">1 hour</option>
            <option value="1440">1 day</option>
            <option value="10080">1 week</option>
            <option value="43200">30 days</option>
            <option value="0">Until removed</option>
          </select>
        </div>
        <button
          className="primary-button large"
          disabled={Boolean(shareAction)}
          onClick={() => void runShareAction("add", () => onAdd(expiresMinutes))}
        >
          {shareAction === "add" ? <RefreshCw className="spin" size={19} /> : <Plus size={19} />} {shareAction === "add" ? "Choosing…" : "Choose files"}
        </button>
        <span className="drop-hint">or drag files anywhere onto this card</span>
        <div className={`device-presence ${connected ? "online" : ""}`}>
          <span />
          {connected
            ? `${connected} ${connected === 1 ? "device" : "devices"} connected`
            : "Scan the Home QR code to connect"}
          {!connected && <button onClick={onGoHome}>Go Home</button>}
        </div>
      </section>
      <section className="card share-list-card">
        <div className="card-heading compact">
          <div>
            <span className="eyebrow">Available on iPhone</span>
            <h3>{files.length ? `${files.length} ready to download` : "Share list"}</h3>
          </div>
          {files.length > 0 && (
            <button
              className="secondary-button"
              disabled={Boolean(shareAction)}
              onClick={() => void runShareAction("add", () => onAdd(expiresMinutes))}
            >
              {shareAction === "add" ? <RefreshCw className="spin" size={16} /> : <Plus size={16} />} Add more
            </button>
          )}
        </div>
        <div className="shared-file-list">
          {files.length ? (
            files.map((file) => (
              <div className="shared-file" key={file.id}>
                <div className="file-type-icon">{fileIcon(file.name, 20)}</div>
                <div>
                  <strong>{file.name}</strong>
                  <span>
                    {formatBytes(file.size)} · added {formatDate(file.createdAt)}
                    {file.expiresAt ? ` · expires ${formatDate(file.expiresAt)}` : ""}
                  </span>
                </div>
                <div className="ready-label"><Check size={14} /> Ready</div>
                <button
                  className="icon-button small"
                  disabled={Boolean(shareAction)}
                  onClick={() => {
                    if (!window.confirm(
                      `Stop sharing “${file.name}”? It will disappear from the iPhone download list, but the original PC file will not be deleted.`
                    )) return;
                    void runShareAction(`remove:${file.id}`, () => onRemove(file.id));
                  }}
                  aria-label={`Stop sharing ${file.name}`}
                  title="Stop sharing"
                >
                  {shareAction === `remove:${file.id}`
                    ? <RefreshCw className="spin" size={17} />
                    : <X size={17} />}
                </button>
              </div>
            ))
          ) : (
            <EmptyState icon={<Download size={24} />} title="Nothing shared yet">
              Files you choose will be available only while PocketDock is running.
            </EmptyState>
          )}
        </div>
        <div className="share-security-note">
          <ShieldCheck size={17} />
          Only an iPhone paired with the current PocketDock code can access these files.
        </div>
      </section>
    </div>
  );
}

