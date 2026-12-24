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

export function SyncPage({
  settings,
  profiles,
  watchFolders,
  remote,
  onUpdateSettings,
  onAddProfile,
  onUpdateProfile,
  onRemoveProfile,
  onRunProfile,
  onAddWatchFolder,
  onUpdateWatchFolder,
  onRemoveWatchFolder,
  onScanWatchFolders
}: {
  settings: AppSettings;
  profiles: SyncProfile[];
  watchFolders: WatchFolder[];
  remote: AppSnapshot["remoteStatus"];
  onUpdateSettings: (patch: Partial<AppSettings>, message?: string) => Promise<void>;
  onAddProfile: () => Promise<void>;
  onUpdateProfile: (id: string, patch: Partial<SyncProfile>) => Promise<void>;
  onRemoveProfile: (id: string) => Promise<void>;
  onRunProfile: (id: string) => Promise<void>;
  onAddWatchFolder: () => Promise<void>;
  onUpdateWatchFolder: (id: string, patch: Partial<WatchFolder>) => Promise<void>;
  onRemoveWatchFolder: (id: string) => Promise<void>;
  onScanWatchFolders: () => Promise<void>;
}) {
  const [remoteQr, setRemoteQr] = useState<string | null>(null);
  const [remoteQrError, setRemoteQrError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const busyActionInFlight = useRef(false);

  const runBusy = async (key: string, action: () => Promise<void>) => {
    if (busyActionInFlight.current) return;
    busyActionInFlight.current = true;
    setBusyAction(key);
    try {
      await action();
    } finally {
      busyActionInFlight.current = false;
      setBusyAction(null);
    }
  };

  useEffect(() => {
    let active = true;
    setRemoteQrError(null);
    void api.getRemoteQrCode()
      .then((next) => {
        if (active) setRemoteQr(next);
      })
      .catch((error) => {
        if (!active) return;
        setRemoteQr(null);
        setRemoteQrError(messageFromError(error, "The remote-pairing QR code could not be generated."));
      });
    return () => {
      active = false;
    };
  }, [remote.configured, remote.connected, remote.pairingUrl]);
  return (
    <div className="sync-layout">
      <section className="card sync-profiles-card">
        <div className="card-heading compact">
          <div><span className="eyebrow">Two-way folders</span><h3>Sync profiles</h3></div>
          <button
            className="primary-button"
            disabled={Boolean(busyAction)}
            onClick={() => void runBusy("profile:add", onAddProfile)}
          >
            {busyAction === "profile:add" ? <RefreshCw className="spin" size={16} /> : <Plus size={16} />} Add folder
          </button>
        </div>
        {profiles.length ? profiles.map((profile) => (
          <div className="sync-profile" key={profile.id}>
            <div className="sync-profile-icon"><FolderSync size={21} /></div>
            <div>
              <strong>{profile.name}</strong>
              <span title={profile.localDirectory}>{profile.localDirectory}</span>
              <em>{profile.lastRunAt ? `Last scan ${formatDate(profile.lastRunAt)}` : "Not scanned yet"}</em>
            </div>
            <select
              value={profile.direction}
              disabled={Boolean(busyAction)}
              onChange={(event) => void runBusy(`profile:update:${profile.id}`, () =>
                onUpdateProfile(profile.id, {
                  direction: event.target.value as SyncProfile["direction"]
                })
              )}
            >
              <option value="two-way">Two-way</option>
              <option value="iphone-to-pc">iPhone → PC</option>
              <option value="pc-to-iphone">PC → iPhone</option>
            </select>
            <button
              className="secondary-button"
              disabled={Boolean(busyAction)}
              onClick={() => void runBusy(`profile:scan:${profile.id}`, () => onRunProfile(profile.id))}
            >
              {busyAction === `profile:scan:${profile.id}` ? <RefreshCw className="spin" size={15} /> : <ScanLine size={15} />} Scan
            </button>
            <button
              className="icon-button small"
              disabled={Boolean(busyAction)}
              onClick={() => {
                if (!window.confirm(`Remove the sync profile “${profile.name}”? Files already on either device will not be deleted.`)) return;
                void runBusy(`profile:remove:${profile.id}`, () => onRemoveProfile(profile.id));
              }}
              title="Remove"
            >
              <Trash2 size={15} />
            </button>
          </div>
        )) : (
          <EmptyState icon={<FolderSync size={26} />} title="No synchronized folders">
            Pair a Windows folder with a native iPhone Files folder.
          </EmptyState>
        )}
      </section>

      <section className="card watch-folders-card">
        <div className="card-heading compact">
          <div><span className="eyebrow">Automatic delivery</span><h3>Watch folders</h3></div>
          <div className="inline-setting-actions">
            <button
              className="secondary-button"
              disabled={Boolean(busyAction)}
              onClick={() => void runBusy("watch:scan", onScanWatchFolders)}
            >
              <RefreshCw className={busyAction === "watch:scan" ? "spin" : ""} size={15} /> Scan
            </button>
            <button
              className="primary-button"
              disabled={Boolean(busyAction)}
              onClick={() => void runBusy("watch:add", onAddWatchFolder)}
            >
              {busyAction === "watch:add" ? <RefreshCw className="spin" size={15} /> : <Plus size={15} />} Add
            </button>
          </div>
        </div>
        {watchFolders.length ? watchFolders.map((folder) => (
          <div className="watch-folder" key={folder.id}>
            <FolderOpen size={20} />
            <div><strong>{folder.name}</strong><span>{folder.directory}</span></div>
            <select
              value={folder.mode}
              disabled={Boolean(busyAction)}
              onChange={(event) => void runBusy(`watch:update:${folder.id}`, () =>
                onUpdateWatchFolder(folder.id, {
                  mode: event.target.value as WatchFolder["mode"]
                })
              )}
            >
              <option value="share">Share automatically</option>
              <option value="producer">Producer deliveries</option>
            </select>
            <select
              value={folder.expiresMinutes}
              disabled={Boolean(busyAction)}
              aria-label={`Availability window for ${folder.name}`}
              title="How long automatically shared files stay available"
              onChange={(event) => void runBusy(`watch:update:${folder.id}`, () =>
                onUpdateWatchFolder(folder.id, {
                  expiresMinutes: Number(event.target.value)
                })
              )}
            >
              <option value="0">No expiry</option>
              <option value="60">1 hour</option>
              <option value="1440">1 day</option>
              <option value="10080">1 week</option>
              <option value="43200">30 days</option>
            </select>
            <Toggle
              label={`Watch ${folder.name}`}
              checked={folder.enabled}
              disabled={Boolean(busyAction)}
              onChange={(enabled) => void runBusy(
                `watch:update:${folder.id}`,
                () => onUpdateWatchFolder(folder.id, { enabled })
              )}
            />
            <button
              className="icon-button small"
              disabled={Boolean(busyAction)}
              onClick={() => {
                if (!window.confirm(`Stop watching “${folder.name}”? Existing files and shares will remain.`)) return;
                void runBusy(`watch:remove:${folder.id}`, () => onRemoveWatchFolder(folder.id));
              }}
              title={`Remove ${folder.name}`}
            >
              <Trash2 size={15} />
            </button>
          </div>
        )) : <p className="settings-empty">Files added to a watch folder can appear on your iPhone automatically.</p>}
      </section>

      <section className="card remote-card">
        <div className="settings-heading">
          <div className="settings-icon mint"><Wifi size={21} /></div>
          <div><h3>End-to-end encrypted remote access</h3><p>Connect the signed native iPhone client through your opaque relay.</p></div>
        </div>
        <div className="setting-row">
          <div><label>Remote bridge</label><p>Browser mode stays local-only; remote mode requires the native app.</p></div>
          <Toggle
            label="Remote access"
            checked={settings.remoteAccessEnabled}
            disabled={Boolean(busyAction)}
            onChange={(value) => void runBusy(
              "remote:enabled",
              () => onUpdateSettings({ remoteAccessEnabled: value })
            )}
          />
        </div>
        <div className="setting-row stacked">
          <label>Relay WebSocket endpoint</label>
          <input
            defaultValue={settings.remoteRelayUrl}
            disabled={Boolean(busyAction)}
            placeholder="wss://relay.example.com/v2/relay"
            onBlur={(event) => void runBusy(
              "remote:url",
              () => onUpdateSettings({ remoteRelayUrl: event.target.value.trim() })
            )}
          />
        </div>
        <div className={`remote-state ${remote.connected ? "online" : ""}`}>
          <span />
          {remote.connected
            ? remote.waitingForPeer ? "Relay connected · waiting for iPhone" : "Remote iPhone connected"
            : remote.lastError ?? "Remote relay is off"}
        </div>
        {remote.configured && (
          <div className="remote-security-metrics">
            <span>
              <ShieldCheck size={14} />
              {remote.forwardSecrecyActive ? "Forward-secret AES tunnel" : "Waiting for secure session"}
            </span>
            <span>
              <Clock3 size={14} />
              {remote.lastPeerAt ? `Peer seen ${formatDate(remote.lastPeerAt)}` : "No remote peer yet"}
            </span>
            <span>
              <Zap size={14} />
              {remote.rejectedReplayCount ?? 0} replay attempts blocked
            </span>
          </div>
        )}
        {remoteQr && settings.remoteAccessEnabled && (
          <div className="remote-qr">
            <img src={remoteQr} alt="Native iPhone remote pairing QR code" />
            <p>Scan inside the native PocketDock iPhone app.</p>
          </div>
        )}
        {remoteQrError && settings.remoteAccessEnabled && (
          <div className="inline-action-status error" role="alert">
            <AlertTriangle size={16} /><span>{remoteQrError}</span>
          </div>
        )}
      </section>
    </div>
  );
}

