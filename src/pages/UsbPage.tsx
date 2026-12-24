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
  UsbMusicPlaylist,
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

export function UsbPage({
  devices,
  importEnabled,
  onRefresh,
  onImport,
  onListMusic,
  onImportMusic,
  onOpenAppleDevices
}: {
  devices: UsbDevice[];
  importEnabled: boolean;
  onRefresh: () => Promise<ActionStatus>;
  onImport: (id: string) => Promise<ActionStatus>;
  onListMusic: () => Promise<UsbMusicPlaylist[]>;
  onImportMusic: (playlistId: string) => Promise<ActionStatus>;
  onOpenAppleDevices: () => Promise<ActionStatus>;
}) {
  const readyCount = devices.filter((device) => device.dcimDetected).length;
  const recognizedCount = devices.filter((device) => device.driverDetected).length;
  const [usbAction, setUsbAction] = useState<string | null>(null);
  const [usbStatus, setUsbStatus] = useState<ActionStatus | null>(null);
  const usbActionInFlight = useRef(false);
  const [playlists, setPlaylists] = useState<UsbMusicPlaylist[]>([]);
  const [playlistId, setPlaylistId] = useState("");
  const selectedPlaylist = playlists.find((playlist) => playlist.id === playlistId);

  const runUsbAction = async (
    key: string,
    pendingMessage: string,
    action: () => Promise<ActionStatus>
  ) => {
    if (usbActionInFlight.current) return;
    usbActionInFlight.current = true;
    setUsbAction(key);
    setUsbStatus({ tone: "info", message: pendingMessage });
    try {
      setUsbStatus(await action());
    } catch (error) {
      setUsbStatus({
        tone: "error",
        message: messageFromError(error, "The USB action could not be completed.")
      });
    } finally {
      usbActionInFlight.current = false;
      setUsbAction(null);
    }
  };

  return (
    <div className="usb-layout">
      {usbStatus && (
        <div
          className={`inline-action-status ${usbStatus.tone}`}
          role={usbStatus.tone === "error" ? "alert" : "status"}
          aria-live="polite"
          style={{ gridColumn: "1 / -1", margin: 0 }}
        >
          {usbAction
            ? <RefreshCw className="spin" size={16} />
            : usbStatus.tone === "error"
              ? <AlertTriangle size={16} />
              : <CheckCircle2 size={16} />}
          <span>{usbStatus.message}</span>
        </div>
      )}
      <section className="card usb-intro">
        <div className="usb-illustration">
          <div><Smartphone size={48} /></div>
          <span />
          <Usb size={28} />
          <span />
          <div><Laptop size={48} /></div>
        </div>
        <span className="eyebrow">USB Files & Camera Roll</span>
        <h2>Move files by cable, not just photos.</h2>
        <p>
          Camera Roll imports use Windows DCIM access. Any files or folders you select in the
          native PocketDock app are available through Apple Devices → Files → PocketDock.
        </p>
        <button
          className="secondary-button"
          disabled={Boolean(usbAction)}
          onClick={() => void runUsbAction(
            "scan",
            "Scanning Windows for Apple USB, storage, and DCIM access…",
            onRefresh
          )}
        >
          <RefreshCw className={usbAction === "scan" ? "spin" : ""} size={16} />
          {usbAction === "scan" ? "Scanning…" : "Run USB capability scan"}
        </button>
      </section>
      <section className="card usb-devices">
        <div className="card-heading compact">
          <div>
            <span className="eyebrow">Windows portable-device access</span>
            <h3>
              {readyCount
                ? "iPhone recognized · Camera Roll ready"
                : recognizedCount
                  ? "iPhone recognized · Camera Roll not ready"
                  : "No Apple device detected"}
            </h3>
          </div>
          <span
            className={`usb-count ${recognizedCount ? "online" : ""}`}
            title={`${recognizedCount} physically recognized iPhone connection${recognizedCount === 1 ? "" : "s"}; ${readyCount} Camera Roll ready`}
            aria-label={`${recognizedCount} physically recognized iPhone connection${recognizedCount === 1 ? "" : "s"}`}
          >
            {recognizedCount}
          </span>
        </div>
        <div className="usb-device-list">
          {devices.length ? devices.map((device) => (
            <div className="usb-device" key={device.id}>
              <div className="usb-device-icon"><Smartphone size={24} /></div>
              <div className="usb-device-detail">
                <strong>{device.name}</strong>
                <span>{device.description}</span>
                <div className="usb-capability-grid" aria-label={`${device.name} USB capability status`}>
                  <UsbCapability label="Driver" ready={device.driverDetected} />
                  <UsbCapability label="This PC" ready={device.shellDetected} />
                  <UsbCapability label="Storage" ready={device.storageDetected} />
                  <UsbCapability label="DCIM" ready={device.dcimDetected} />
                </div>
                <small className="usb-action">
                  {device.dcimDetected ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                  {device.recommendedAction}
                </small>
              </div>
              <button
                className="primary-button"
                disabled={Boolean(usbAction) || !importEnabled || !device.dcimDetected}
                title={
                  !importEnabled
                    ? "USB Camera Roll import is turned off in Settings."
                    : !device.dcimDetected
                      ? "Camera Roll access must be ready before importing."
                      : undefined
                }
                onClick={() => void runUsbAction(
                  `import:${device.id}`,
                  `Importing new Camera Roll items from ${device.name}. Keep the iPhone unlocked…`,
                  () => onImport(device.id)
                )}
              >
                {usbAction === `import:${device.id}`
                  ? <RefreshCw className="spin" size={16} />
                  : <Download size={16} />} {usbAction === `import:${device.id}` ? "Importing…" : importEnabled ? "Import new" : "Import off"}
              </button>
            </div>
          )) : (
            <EmptyState icon={<Usb size={25} />} title="Windows does not see an Apple USB driver">
              Use a data-capable cable, unlock the iPhone, tap Trust, and install or repair Apple Devices for Windows.
            </EmptyState>
          )}
        </div>
        <div className={`share-security-note ${!importEnabled ? "warning" : ""}`}>
          <Info size={17} />
          {importEnabled
            ? "Phone recognition and Camera Roll access are separate. A green DCIM stage is required before importing."
            : "The iPhone remains recognized, but USB Camera Roll import is turned off. Enable USB Camera Roll import in Settings to import."}
        </div>
      </section>
      <section className="card usb-document-bridge">
        <div className="usb-document-icon"><Music2 size={25} /></div>
        <div>
          <span className="eyebrow">Music from the iPhone Music app</span>
          <h3>Copy your songs and beats to this PC.</h3>
          <p>
            Copies the original audio files stored on the iPhone, with their real titles. Streamed
            and copy-protected songs are not included. Nothing on the iPhone is changed.
          </p>
          {playlists.length > 0 && (
            <select
              aria-label="Playlist to copy"
              value={playlistId}
              disabled={Boolean(usbAction)}
              onChange={(event) => setPlaylistId(event.target.value)}
              style={{ maxWidth: 360 }}
            >
              {playlists.map((playlist) => (
                <option key={playlist.id} value={playlist.id}>
                  {playlist.name} ({playlist.trackCount})
                </option>
              ))}
            </select>
          )}
        </div>
        <button
          className={selectedPlaylist ? "primary-button" : "secondary-button"}
          disabled={Boolean(usbAction)}
          onClick={() => void (selectedPlaylist
            ? runUsbAction(
              "music",
              `Copying ${selectedPlaylist.trackCount} songs from ${selectedPlaylist.name}. Keep the iPhone connected; this can take several minutes…`,
              () => onImportMusic(selectedPlaylist.id)
            )
            : runUsbAction("music", "Reading the iPhone's music list…", async () => {
              const found = (await onListMusic()).filter((playlist) => playlist.trackCount > 0);
              setPlaylists(found);
              setPlaylistId(found[0]?.id ?? "");
              return found.length
                ? { tone: "success", message: "Choose a playlist, then copy it to this PC." }
                : { tone: "info", message: "No songs are stored on this iPhone. Download them in the Music app first." };
            }))}
        >
          {usbAction === "music"
            ? <RefreshCw className="spin" size={16} />
            : <Download size={16} />} {usbAction === "music" ? "Working…" : selectedPlaylist ? "Copy to this PC" : "Find my music"}
        </button>
      </section>
      <section className="card usb-document-bridge">
        <div className="usb-document-icon"><FileUp size={25} /></div>
        <div>
          <span className="eyebrow">All selected files & folders</span>
          <h3>Use Apple Devices to move PocketDock files over USB.</h3>
          <p>
            On your iPhone, open <strong>More → USB Documents</strong> and choose
            <strong> Add Files or Folders for USB</strong>. Then in Apple Devices, choose your
            iPhone, open <strong>Files</strong>, and choose <strong>PocketDock</strong>.
          </p>
        </div>
        <button
          className="secondary-button"
          disabled={Boolean(usbAction)}
          onClick={() => void runUsbAction(
            "apple-devices",
            "Opening Apple Devices…",
            onOpenAppleDevices
          )}
        >
          {usbAction === "apple-devices"
            ? <RefreshCw className="spin" size={16} />
            : <ExternalLink size={16} />} {usbAction === "apple-devices" ? "Opening…" : "Open Apple Devices"}
        </button>
      </section>
    </div>
  );
}

function UsbCapability({ label, ready }: { label: string; ready: boolean }) {
  return (
    <span className={ready ? "ready" : "blocked"}>
      {ready ? <Check size={12} /> : <X size={12} />} {label}
    </span>
  );
}

