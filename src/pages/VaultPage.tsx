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

export function VaultPage({
  items,
  initialized,
  unlocked,
  onInitialize,
  onUnlock,
  onLock,
  onAdd,
  onExport,
  onRemove,
  onBackUp,
  onRestoreBackup
}: {
  items: VaultItem[];
  initialized: boolean;
  unlocked: boolean;
  onInitialize: (passphrase: string) => Promise<void>;
  onUnlock: (passphrase: string) => Promise<void>;
  onLock: () => Promise<void>;
  onAdd: () => Promise<void>;
  onExport: (id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onBackUp: () => Promise<void>;
  onRestoreBackup: (passphrase?: string) => Promise<void>;
}) {
  const [passphrase, setPassphrase] = useState("");
  const [passphraseError, setPassphraseError] = useState<string | null>(null);
  const [vaultAction, setVaultAction] = useState<string | null>(null);
  const vaultActionInFlight = useRef(false);

  const submitPassphrase = async () => {
    if (vaultActionInFlight.current) return;
    vaultActionInFlight.current = true;
    setVaultAction("passphrase");
    setPassphraseError(null);
    try {
      if (initialized) await onUnlock(passphrase);
      else await onInitialize(passphrase);
      setPassphrase("");
    } catch (error) {
      setPassphraseError(messageFromError(
        error,
        initialized ? "The vault could not be unlocked." : "The vault could not be initialized."
      ));
    } finally {
      vaultActionInFlight.current = false;
      setVaultAction(null);
    }
  };

  const runVaultAction = async (key: string, action: () => Promise<void>) => {
    if (vaultActionInFlight.current) return;
    vaultActionInFlight.current = true;
    setVaultAction(key);
    try {
      await action();
    } finally {
      vaultActionInFlight.current = false;
      setVaultAction(null);
    }
  };

  return (
    <div className="vault-layout">
      <section className="card vault-gate">
        <div className={`vault-lock ${unlocked ? "open" : ""}`}><LockKeyhole size={34} /></div>
        <span className="eyebrow">AES-256-GCM at rest</span>
        <h2>{unlocked ? "Vault unlocked" : initialized ? "Unlock your vault" : "Create your private vault"}</h2>
        <p>
          The passphrase never leaves this PC and is never stored. Losing it means losing access
          to the encrypted files.
        </p>
        {!unlocked ? (
          <>
            <input
              type="password"
              value={passphrase}
              onChange={(event) => {
                setPassphrase(event.target.value);
                setPassphraseError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && passphrase.length >= 10 && !vaultAction) {
                  event.preventDefault();
                  void submitPassphrase();
                }
              }}
              autoComplete={initialized ? "current-password" : "new-password"}
              placeholder={initialized ? "Vault passphrase" : "New passphrase · 10+ characters"}
            />
            {passphraseError && (
              <div className="inline-action-status error vault-error" role="alert">
                <AlertTriangle size={16} /><span>{passphraseError}</span>
              </div>
            )}
            <button
              className="primary-button large"
              disabled={passphrase.length < 10 || Boolean(vaultAction)}
              onClick={() => void submitPassphrase()}
            >
              {vaultAction === "passphrase"
                ? <RefreshCw className="spin" size={17} />
                : <LockKeyhole size={17} />} {vaultAction === "passphrase" ? "Working…" : initialized ? "Unlock" : "Initialize vault"}
            </button>
            {!initialized && (
              <button
                className="secondary-button"
                disabled={passphrase.length < 10 || Boolean(vaultAction)}
                onClick={() => void runVaultAction("restore", async () => {
                  setPassphraseError(null);
                  try {
                    await onRestoreBackup(passphrase);
                    setPassphrase("");
                  } catch (error) {
                    setPassphraseError(messageFromError(error, "The vault backup could not be restored."));
                  }
                })}
              >
                <RotateCcw size={16} /> {vaultAction === "restore" ? "Restoring…" : "Restore a backup with this passphrase"}
              </button>
            )}
          </>
        ) : (
          <div className="vault-actions">
            <button
              className="primary-button"
              disabled={Boolean(vaultAction)}
              onClick={() => void runVaultAction("add", onAdd)}
            >
              {vaultAction === "add" ? <RefreshCw className="spin" size={16} /> : <Plus size={16} />} Encrypt files
            </button>
            <button
              className="secondary-button"
              disabled={Boolean(vaultAction)}
              onClick={() => void runVaultAction("lock", onLock)}
            >
              Lock now
            </button>
            <button
              className="secondary-button"
              disabled={Boolean(vaultAction)}
              onClick={() => void runVaultAction("backup", onBackUp)}
            >
              {vaultAction === "backup" ? "Backing up…" : "Back up vault"}
            </button>
            <button
              className="secondary-button"
              disabled={Boolean(vaultAction)}
              onClick={() => void runVaultAction("restore", () => onRestoreBackup())}
            >
              {vaultAction === "restore" ? "Restoring…" : "Restore from backup"}
            </button>
          </div>
        )}
      </section>
      <section className="card vault-items">
        <div className="card-heading compact">
          <div><span className="eyebrow">Encrypted locally</span><h3>{items.length} vault items</h3></div>
        </div>
        {items.length ? items.map((item) => (
          <div className="vault-item" key={item.id}>
            <div className="file-type-icon">{fileIcon(item.name, 19)}</div>
            <div><strong>{item.name}</strong><span>{formatBytes(item.size)} · added {formatDate(item.createdAt)}</span></div>
            <span className="verified-label"><ShieldCheck size={14} /> SHA-256</span>
            <button
              className="secondary-button"
              disabled={!unlocked || Boolean(vaultAction)}
              onClick={() => void runVaultAction(`export:${item.id}`, () => onExport(item.id))}
            >
              {vaultAction === `export:${item.id}` ? <RefreshCw className="spin" size={15} /> : <Download size={15} />} Export
            </button>
            <button
              className="icon-button small"
              disabled={!unlocked || Boolean(vaultAction)}
              onClick={() => {
                if (!window.confirm(`Permanently remove “${item.name}” from the encrypted vault? This cannot be undone.`)) return;
                void runVaultAction(`remove:${item.id}`, () => onRemove(item.id));
              }}
              title="Permanently remove"
            >
              <Trash2 size={15} />
            </button>
          </div>
        )) : (
          <EmptyState icon={<LockKeyhole size={26} />} title="The vault is empty">
            Unlock it, then choose files to encrypt at rest.
          </EmptyState>
        )}
      </section>
    </div>
  );
}

