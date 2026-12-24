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

export function RecoveryCenterPage({
  issues,
  snapshots,
  service,
  backupDirectory,
  onChooseBackupDirectory,
  onUseDefaultBackupDirectory,
  onScan,
  onResolve,
  onCreateSnapshot,
  onRestoreSnapshot,
  onService
}: {
  issues: AppSnapshot["recoveryIssues"];
  snapshots: AppSnapshot["backupSnapshots"];
  service: AppSnapshot["backgroundService"];
  backupDirectory: string;
  onChooseBackupDirectory: () => Promise<void>;
  onUseDefaultBackupDirectory: () => Promise<void>;
  onScan: () => Promise<void>;
  onResolve: (id: string) => Promise<void>;
  onCreateSnapshot: () => Promise<void>;
  onRestoreSnapshot: (id: string) => Promise<void>;
  onService: (enabled: boolean) => Promise<void>;
}) {
  const [recoveryAction, setRecoveryAction] = useState<string | null>(null);
  const recoveryActionInFlight = useRef(false);

  const runRecoveryAction = async (key: string, action: () => Promise<void>) => {
    if (recoveryActionInFlight.current) return;
    recoveryActionInFlight.current = true;
    setRecoveryAction(key);
    try {
      await action();
    } finally {
      recoveryActionInFlight.current = false;
      setRecoveryAction(null);
    }
  };

  return (
    <div className="recovery-layout">
      <section className="card recovery-overview">
        <div className={`recovery-state ${issues.some((item) => item.severity === "critical") ? "critical" : issues.length ? "warning" : "healthy"}`}>
          <ArchiveRestore size={30} />
        </div>
        <span className="eyebrow">Safe repair tools</span>
        <h2>{issues.length ? `${issues.length} item${issues.length === 1 ? "" : "s"} to review` : "Everything looks recoverable"}</h2>
        <p>Interrupted staging files, unavailable destinations, stale history, and expired shares are checked locally.</p>
        <button
          className="primary-button"
          disabled={Boolean(recoveryAction)}
          onClick={() => void runRecoveryAction("scan", onScan)}
        >
          <RefreshCw className={recoveryAction === "scan" ? "spin" : ""} size={16} />
          {recoveryAction === "scan" ? "Scanning…" : "Run recovery scan"}
        </button>
        <div className="service-status">
          <div>
            <strong>Windows background service</strong>
            <span>{service.detail}</span>
          </div>
          <Toggle
            label="Windows background service"
            checked={service.installed}
            disabled={!service.supported || Boolean(recoveryAction)}
            onChange={(enabled) => void runRecoveryAction(
              "service",
              () => onService(enabled)
            )}
          />
        </div>
      </section>
      <section className="card recovery-issues">
        <div className="card-heading compact"><div><span className="eyebrow">Recovery queue</span><h3>Issues and recommendations</h3></div></div>
        {issues.length ? issues.map((issue) => (
          <article className={`recovery-issue ${issue.severity}`} key={issue.id}>
            <div>{issue.severity === "critical" ? <AlertTriangle size={18} /> : issue.severity === "warning" ? <Clock3 size={18} /> : <Info size={18} />}</div>
            <span><strong>{issue.title}</strong><small>{issue.detail}</small></span>
            <button
              className="secondary-button"
              disabled={!issue.recoverable || Boolean(recoveryAction)}
              onClick={() => {
                if (!window.confirm(
                  `Apply the recommended recovery action for “${issue.title}”? Review the detail carefully: recovery can remove stale records or abandoned staging data.`
                )) return;
                void runRecoveryAction(`resolve:${issue.id}`, () => onResolve(issue.id));
              }}
            >
              {recoveryAction === `resolve:${issue.id}` ? "Resolving…" : issue.recoverable ? "Resolve safely" : "Manual repair"}
            </button>
          </article>
        )) : (
          <EmptyState icon={<CheckCircle2 size={25} />} title="Recovery queue is clear">
            PocketDock found no interrupted or stale local state.
          </EmptyState>
        )}
      </section>
      <section className="card restore-points">
        <div className="card-heading compact">
          <div><span className="eyebrow">Version history</span><h3>Verified restore points</h3></div>
          <button
            className="secondary-button"
            disabled={Boolean(recoveryAction)}
            onClick={() => void runRecoveryAction("snapshot:create", onCreateSnapshot)}
          >
            {recoveryAction === "snapshot:create" ? <RefreshCw className="spin" size={15} /> : <Plus size={15} />} Create now
          </button>
        </div>
        <p className="section-note">
          Content-addressed storage keeps one verified object per unique file. Daily, weekly, and monthly retention is applied automatically.
        </p>
        <div className="service-status">
          <div>
            <strong>Where new restore points are saved</strong>
            <span>{backupDirectory || "PocketDock's data folder on this PC. Choose another drive to survive a disk failure."}</span>
          </div>
          <button
            className="secondary-button"
            disabled={Boolean(recoveryAction)}
            onClick={() => void runRecoveryAction("location", onChooseBackupDirectory)}
          >
            <FolderOpen size={15} /> Choose folder
          </button>
          {backupDirectory && (
            <button
              className="secondary-button"
              disabled={Boolean(recoveryAction)}
              onClick={() => void runRecoveryAction("location", onUseDefaultBackupDirectory)}
            >
              Use default
            </button>
          )}
        </div>
        {snapshots.length ? snapshots.slice(0, 12).map((snapshot) => (
          <article className="restore-point" key={snapshot.id}>
            <div><ArchiveRestore size={18} /></div>
            <span>
              <strong>{formatDate(snapshot.createdAt)} · {snapshot.reason}</strong>
              <small>{snapshot.fileCount} files · {formatBytes(snapshot.totalBytes)} · {formatBytes(snapshot.uniqueBytes)} new storage</small>
            </span>
            <button
              className="secondary-button"
              disabled={!snapshot.fileCount || Boolean(recoveryAction)}
              onClick={() => {
                if (window.confirm("Restore this version into a new PocketDock Restores folder? Existing files will not be overwritten.")) {
                  void runRecoveryAction(
                    `snapshot:restore:${snapshot.id}`,
                    () => onRestoreSnapshot(snapshot.id)
                  );
                }
              }}
            >
              {recoveryAction === `snapshot:restore:${snapshot.id}` ? "Restoring…" : "Restore"}
            </button>
          </article>
        )) : (
          <EmptyState icon={<ArchiveRestore size={25} />} title="No restore points yet">
            Create one now, or enable scheduled backup to capture one automatically inside the backup window.
          </EmptyState>
        )}
      </section>
    </div>
  );
}

