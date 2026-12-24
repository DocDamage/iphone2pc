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

export function StorageIntelligencePage({
  groups,
  onScan,
  onTrash
}: {
  groups: AppSnapshot["duplicateGroups"];
  onScan: () => Promise<void>;
  onTrash: (ids: string[]) => Promise<void>;
}) {
  const reclaimable = groups.reduce((total, group) => total + group.reclaimableBytes, 0);
  const [storageAction, setStorageAction] = useState<string | null>(null);
  const storageActionInFlight = useRef(false);

  const runStorageAction = async (key: string, action: () => Promise<void>) => {
    if (storageActionInFlight.current) return;
    storageActionInFlight.current = true;
    setStorageAction(key);
    try {
      await action();
    } finally {
      storageActionInFlight.current = false;
      setStorageAction(null);
    }
  };

  return (
    <div className="storage-intelligence">
      <section className="card storage-summary">
        <div><Layers3 size={28} /></div>
        <span className="eyebrow">Content-aware cleanup</span>
        <h2>{groups.length ? formatBytes(reclaimable) : "Ready to scan"}</h2>
        <p>{groups.length ? "potentially reclaimable from exact or clearly labelled name-and-size matches" : "PocketDock uses SHA-256 for exact matches and labels weaker name-and-size suggestions separately."}</p>
        <button
          className="primary-button"
          disabled={Boolean(storageAction)}
          onClick={() => void runStorageAction("scan", onScan)}
        >
          {storageAction === "scan" ? <RefreshCw className="spin" size={16} /> : <ScanLine size={16} />} {storageAction === "scan" ? "Scanning…" : "Scan transfer library"}
        </button>
      </section>
      <section className="card duplicate-groups">
        <div className="card-heading compact"><div><span className="eyebrow">Review first</span><h3>Duplicate groups</h3></div></div>
        {groups.length ? groups.map((group) => {
          const removable = group.items.slice(1);
          return (
            <article className="duplicate-group" key={group.id}>
              <div className="duplicate-group-head">
                <div><strong>{group.label}</strong><span>{group.items.length} copies · {formatBytes(group.reclaimableBytes)} reclaimable · {group.kind === "exact" ? "SHA-256 exact" : "name and size match"}</span></div>
                <button
                  className="secondary-button danger"
                  disabled={group.kind !== "exact" || !removable.length || Boolean(storageAction)}
                  title={group.kind === "exact"
                    ? "Move verified duplicate extras to the Recycle Bin"
                    : "Name-and-size matches require manual review; PocketDock will not remove them automatically"}
                  onClick={() => {
                    const evidence = group.kind === "exact"
                      ? "Every suggested copy has the same SHA-256 content hash."
                      : "These files only match by name and size; their contents may still differ.";
                    if (!window.confirm(
                      `Keep the first copy and move ${removable.length} duplicate file${removable.length === 1 ? "" : "s"} to the Recycle Bin? ${evidence}`
                    )) return;
                    void runStorageAction(`trash:${group.id}`, () => onTrash(removable.map((item) => item.transferId)));
                  }}
                >
                  {storageAction === `trash:${group.id}` ? <RefreshCw className="spin" size={14} /> : <Trash2 size={14} />}
                  {group.kind === "exact" ? "Recycle extras" : "Review manually"}
                </button>
              </div>
              {group.items.map((item, index) => (
                <div className="duplicate-item" key={item.transferId}>
                  {fileIcon(item.fileName, 17)}
                  <span><strong>{item.fileName}</strong><small>{item.savedPath}</small></span>
                  <em>{index === 0 ? "Keep" : formatBytes(item.size)}</em>
                </div>
              ))}
            </article>
          );
        }) : (
          <EmptyState icon={<ShieldCheck size={25} />} title="No duplicate groups loaded">
            Run a scan. PocketDock labels the match evidence and never deletes automatically.
          </EmptyState>
        )}
      </section>
    </div>
  );
}

