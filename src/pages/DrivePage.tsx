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

export function DrivePage({
  settings,
  transport,
  onUpdateSettings,
  onChooseRoot,
  onChanged
}: {
  settings: AppSettings;
  transport: AppSnapshot["transportStatus"];
  onUpdateSettings: (patch: Partial<AppSettings>, message?: string) => Promise<void>;
  onChooseRoot: () => Promise<void>;
  onChanged: () => Promise<void>;
}) {
  const [relativePath, setRelativePath] = useState("");
  const [entries, setEntries] = useState<DriveEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [folderName, setFolderName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");
  const [driveAction, setDriveAction] = useState<string | null>(null);
  const loadRequest = useRef(0);
  const driveActionInFlight = useRef(false);
  const load = useCallback(async () => {
    const requestId = ++loadRequest.current;
    setLoading(true);
    setLoadError(null);
    try {
      const nextEntries = await api.browseDrive(relativePath);
      if (requestId === loadRequest.current) setEntries(nextEntries);
    } catch (error) {
      if (requestId === loadRequest.current) {
        setEntries([]);
        setLoadError(messageFromError(error, "This approved Drive folder could not be opened."));
      }
    } finally {
      if (requestId === loadRequest.current) setLoading(false);
    }
  }, [relativePath, settings.remoteBrowseRoot]);

  useEffect(() => {
    void load();
  }, [load, settings.remoteBrowseRoot]);

  const commitRename = async (entry: DriveEntry) => {
    const next = renameName.trim();
    if (!next || next === entry.name) {
      setRenamingId(null);
      setRenameName("");
      return;
    }
    await api.renameDriveEntry(entry.relativePath, next);
    setRenamingId(null);
    setRenameName("");
    await load();
    await onChanged();
  };

  const runDriveAction = async (key: string, action: () => Promise<void>) => {
    if (driveActionInFlight.current) return;
    driveActionInFlight.current = true;
    setDriveAction(key);
    try {
      await action();
    } finally {
      driveActionInFlight.current = false;
      setDriveAction(null);
    }
  };

  const crumbs = relativePath ? relativePath.split("/") : [];
  return (
    <div className="drive-layout">
      <section className="card drive-control-card">
        <div className="drive-brand-orb"><FolderOpen size={30} /></div>
        <span className="eyebrow">Native Files integration</span>
        <h2>Your PC, inside the iPhone Files app.</h2>
        <p>
          Only this approved root is exposed. Every trusted iPhone still needs Browse and
          File Provider permission.
        </p>
        <div className="drive-root">
          <small>Approved root</small>
          <strong title={settings.remoteBrowseRoot}>{settings.remoteBrowseRoot}</strong>
          <button
            className="secondary-button"
            disabled={Boolean(driveAction)}
            onClick={() => void runDriveAction("root", onChooseRoot)}
          >
            {driveAction === "root" ? <RefreshCw className="spin" size={15} /> : null} Change root
          </button>
        </div>
        <div className="drive-toggles">
          <div>
            <span><strong>Enable PocketDock Drive</strong><small>Allow approved remote browsing.</small></span>
            <Toggle
              label="Enable PocketDock Drive"
              checked={settings.remoteBrowseEnabled}
              disabled={Boolean(driveAction)}
              onChange={(value) => void runDriveAction("settings:enabled", () =>
                onUpdateSettings(
                  { remoteBrowseEnabled: value },
                  value ? "PocketDock Drive enabled." : "PocketDock Drive disabled."
                )
              )}
            />
          </div>
          <div>
            <span><strong>Block Drive changes over relay</strong><small>Remote sessions stay read-only; local File Provider access still works.</small></span>
            <Toggle
              label="Block Drive changes over relay"
              checked={settings.remoteApprovalRequired}
              disabled={Boolean(driveAction)}
              onChange={(value) => void runDriveAction(
                "settings:approval",
                () => onUpdateSettings({ remoteApprovalRequired: value })
              )}
            />
          </div>
        </div>
        <div className={`transport-banner ${transport.selected}`}>
          <Zap size={16} />
          <div><strong>{transport.selected === "offline" ? "No active transport" : `${transport.selected.toUpperCase()} selected`}</strong><span>{transport.reason}</span></div>
        </div>
      </section>

      <section className="card drive-browser">
        <div className="drive-browser-head">
          <div>
            <span className="eyebrow">Approved file browser</span>
            <div className="drive-breadcrumbs">
              <button disabled={Boolean(driveAction)} onClick={() => setRelativePath("")}>Drive</button>
              {crumbs.map((crumb, index) => (
                <button
                  key={`${crumb}-${index}`}
                  disabled={Boolean(driveAction)}
                  onClick={() => setRelativePath(crumbs.slice(0, index + 1).join("/"))}
                >
                  <ChevronRight size={12} /> {crumb}
                </button>
              ))}
            </div>
          </div>
          <button className="icon-button" disabled={loading || Boolean(driveAction)} onClick={() => void load()} aria-label="Refresh Drive">
            <RefreshCw className={loading ? "spin" : ""} size={17} />
          </button>
        </div>
        {loadError && (
          <div className="inline-action-status error" role="alert">
            <AlertTriangle size={16} /><span>{loadError}</span>
            <button className="text-button" disabled={Boolean(driveAction)} onClick={() => void load()}>
              <RotateCcw size={14} /> Retry
            </button>
          </div>
        )}
        <div className="drive-create-folder">
          <input
            value={folderName}
            disabled={Boolean(driveAction)}
            onChange={(event) => setFolderName(event.target.value)}
            placeholder="New folder name"
          />
          <button
            className="secondary-button"
            disabled={!folderName.trim() || loading || Boolean(driveAction)}
            onClick={() => void runDriveAction("create", async () => {
              await api.createDriveFolder([relativePath, folderName.trim()].filter(Boolean).join("/"));
              setFolderName("");
              await load();
              await onChanged();
            })}
          >
            {driveAction === "create" ? <RefreshCw className="spin" size={15} /> : <FolderPlus size={15} />} Create
          </button>
        </div>
        <div className="drive-entry-list">
          {loading ? (
            <div className="health-loading"><div className="loader" /> Loading approved folder…</div>
          ) : loadError ? (
            <EmptyState icon={<AlertTriangle size={25} />} title="Drive folder unavailable">
              Use Retry above, or choose a different approved root.
            </EmptyState>
          ) : entries.length ? entries.map((entry) => {
            const isRenaming = renamingId === entry.id;
            return (
            <article className="drive-entry" key={entry.id}>
              <div className={`drive-entry-icon ${entry.kind}`}>
                {entry.kind === "folder" ? <FolderOpen size={20} /> : fileIcon(entry.name, 20)}
              </div>
              {isRenaming ? (
                <input
                  className="drive-rename-input"
                  value={renameName}
                  disabled={Boolean(driveAction)}
                  aria-label={`Rename ${entry.name}`}
                  autoFocus
                  onChange={(event) => setRenameName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setRenamingId(null);
                      setRenameName("");
                    } else if (event.key === "Enter") {
                      event.preventDefault();
                      void runDriveAction(`rename:${entry.id}`, () => commitRename(entry));
                    }
                  }}
                />
              ) : (
                <button
                  className="drive-entry-name"
                  disabled={Boolean(driveAction)}
                  title={entry.kind === "folder" ? `Open ${entry.name}` : `Show ${entry.name} in Explorer`}
                  onClick={() => {
                    if (entry.kind === "folder") {
                      setRelativePath(entry.relativePath);
                    } else {
                      void runDriveAction(
                        `reveal:${entry.id}`,
                        () => api.revealDriveEntry(entry.relativePath)
                      );
                    }
                  }}
                >
                  <strong>{entry.name}</strong>
                  <span>{entry.kind === "folder" ? "Folder" : formatBytes(entry.size)} · {formatDate(entry.modifiedAt)}</span>
                </button>
              )}
              <button
                className="secondary-button"
                disabled={Boolean(driveAction)}
                onClick={() => void runDriveAction(`rename:${entry.id}`, async () => {
                  if (isRenaming) {
                    await commitRename(entry);
                  } else {
                    setRenamingId(entry.id);
                    setRenameName(entry.name);
                  }
                })}
              >
                {driveAction === `rename:${entry.id}` ? "Saving…" : isRenaming ? "Save" : "Rename"}
              </button>
              <button
                className="icon-button small"
                disabled={Boolean(driveAction)}
                title={isRenaming ? "Cancel rename" : "Move to PocketDock Archive"}
                aria-label={isRenaming ? "Cancel rename" : `Archive ${entry.name}`}
                onClick={() => void runDriveAction(`archive:${entry.id}`, async () => {
                  if (isRenaming) {
                    setRenamingId(null);
                    setRenameName("");
                    return;
                  }
                  if (!window.confirm(`Move “${entry.name}” to the recoverable PocketDock Archive?`)) return;
                  await api.archiveDriveEntry(entry.relativePath);
                  await load();
                })}
              >
                {isRenaming ? <X size={15} /> : <ArchiveRestore size={15} />}
              </button>
            </article>
          );}) : (
            <EmptyState icon={<FolderOpen size={25} />} title="This folder is empty">
              Create a folder here or add files from Windows.
            </EmptyState>
          )}
        </div>
      </section>
    </div>
  );
}

