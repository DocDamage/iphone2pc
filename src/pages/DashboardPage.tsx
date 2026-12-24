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

export function Dashboard({
  snapshot,
  qrCode,
  totalMoved,
  storagePercent,
  onCopyLink,
  onRotatePin,
  onRepairConnection,
  onOpenFolder,
  onShareFiles,
  onOpenUsb,
  onShowAll,
  onReveal,
  onPause,
  onResume,
  onCancel
}: {
  snapshot: AppSnapshot;
  qrCode: string | null;
  totalMoved: number;
  storagePercent: number;
  onCopyLink: () => void;
  onRotatePin: () => void;
  onRepairConnection: () => void;
  onOpenFolder: () => void;
  onShareFiles: () => void;
  onOpenUsb: () => void;
  onShowAll: () => void;
  onReveal: (id: string) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
}) {
  const { t } = useI18n();
  const usbDevice = snapshot.usbDevices.find((device) => device.driverDetected);
  const usbStatus = !snapshot.settings.allowUsbImport
    ? "PocketDock recognizes the phone. USB Camera Roll import is turned off in Settings."
    : usbDevice?.dcimDetected
      ? "Windows Camera Roll access is ready. You can import new photos and videos now."
      : usbDevice?.storageDetected
        ? "Windows sees Internal Storage, but Camera Roll access is not ready yet."
        : usbDevice?.shellDetected
          ? "Windows recognizes the phone. Keep it unlocked while storage access finishes."
          : "The cable connection is recognized. Unlock the iPhone and tap Trust if prompted.";

  return (
    <>
      {usbDevice && (
        <section
          className={`card usb-presence-banner ${usbDevice.dcimDetected ? "ready" : "detected"}`}
          aria-label={`${usbDevice.name} USB connection status`}
        >
          <div className="usb-presence-icon">
            <Smartphone size={25} />
            <span><Check size={11} /></span>
          </div>
          <div className="usb-presence-copy">
            <span className="eyebrow">USB iPhone detected</span>
            <h2>{usbDevice.name} is connected</h2>
            <p>{usbStatus}</p>
            <div className="usb-presence-stages">
              <span className="ready"><Check size={12} /> Phone recognized</span>
              <span className={usbDevice.dcimDetected ? "ready" : "waiting"}>
                {usbDevice.dcimDetected ? <Check size={12} /> : <AlertTriangle size={12} />}
                {usbDevice.dcimDetected ? "Camera Roll ready" : "Camera Roll not ready"}
              </span>
            </div>
          </div>
          <button className="secondary-button" onClick={onOpenUsb}>
            View USB status <ChevronRight size={16} />
          </button>
        </section>
      )}
      <section className="hero-grid">
        <div className="card connection-card">
          <img
            className="connection-brand-watermark"
            src="./branding/pocketdock_unframed_symbol.png"
            alt=""
          />
          <div className="card-heading">
            <div>
              <span className="eyebrow">{t("Connect your iPhone")}</span>
              <h2>{t("Scan. Choose. Done.")}</h2>
              <p>{t("Open Camera on your iPhone and point it at this code.")}</p>
            </div>
            <div className="live-chip">
              <span />
              {t("Live")}
            </div>
          </div>
          <div className="connection-body">
            <div className="qr-shell">
              {qrCode ? (
                <img src={qrCode} alt="QR code to connect iPhone" />
              ) : (
                <div className="qr-unavailable">
                  <Wifi size={30} />
                  <span>Connect this PC to Wi-Fi</span>
                </div>
              )}
              <div className="qr-corners" />
            </div>
            <div className="connection-steps">
              <div>
                <span>1</span>
                <p>
                  Open <strong>Camera</strong> on your iPhone
                </p>
              </div>
              <div>
                <span>2</span>
                <p>
                  Scan the code and tap the <strong>browser banner</strong>
                </p>
              </div>
              <div>
                <span>3</span>
                <p>
                  Pick from <strong>Photos or Files</strong>
                </p>
              </div>
              <div className="pin-panel">
                <div>
                  <small>{t("Pairing code")}</small>
                  <strong>{snapshot.connection.pin.slice(0, 3)} {snapshot.connection.pin.slice(3)}</strong>
                </div>
                <button className="icon-button small" onClick={onRotatePin} title={t("New code")}>
                  <RefreshCw size={16} />
                </button>
              </div>
              <div className="connection-actions">
                <button className="text-button" onClick={onCopyLink} disabled={!snapshot.connection.url}>
                  <Copy size={15} /> {t("Copy link")}
                </button>
                <button className="text-button" onClick={onRepairConnection}>
                  <ShieldCheck size={15} /> {t("Repair Windows access")}
                </button>
              </div>
            </div>
          </div>
          <div className="connection-footer">
            <ShieldCheck size={17} />
            {snapshot.settings.encryptTransfers ? "AES-256 encrypted" : "Transfer encryption disabled"}
            {snapshot.settings.verifyIntegrity ? " and SHA-256 verified" : ""}. Files never pass through the cloud.
          </div>
        </div>

        <div className="side-stack">
          <div className="card active-card">
            <div className="card-heading compact">
              <div>
                <span className="eyebrow">{t("Right now")}</span>
                <h3>{t("Transfer activity")}</h3>
              </div>
              <Activity size={20} />
            </div>
            {snapshot.activeTransfers.length ? (
              <div className="active-list">
                {snapshot.activeTransfers.map((item) => {
                  const percent = item.size ? Math.round((item.received / item.size) * 100) : 100;
                  return (
                    <div className="active-transfer" key={item.id}>
                      <div className="active-file">
                        <div className="file-type-icon">{fileIcon(item.fileName)}</div>
                      <div>
                          <strong>{item.fileName}</strong>
                          <span>
                            {item.paused
                              ? "Paused"
                              : `${formatBytes(item.speedBytesPerSecond)}/s · ${
                                  item.etaSeconds ? `${item.etaSeconds}s left` : "calculating"
                                }`}
                          </span>
                        </div>
                        <em>{percent}%</em>
                        <div className="active-actions">
                          <button
                            className="icon-button small"
                            onClick={() => item.paused ? onResume(item.id) : onPause(item.id)}
                            title={item.paused ? "Resume" : "Pause"}
                          >
                            {item.paused ? <Play size={14} /> : <Pause size={14} />}
                          </button>
                          <button
                            className="icon-button small"
                            onClick={() => onCancel(item.id)}
                            title="Cancel"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </div>
                      <div className="progress-track">
                        <span style={{ width: `${percent}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState icon={<ArrowDownToLine size={23} />} title="No active transfers">
                New transfers will appear here live.
              </EmptyState>
            )}
          </div>
          <div className="card storage-card">
            <div className="storage-icon"><HardDrive size={23} /></div>
            <div className="storage-copy">
              <span>PC storage</span>
              <strong>
                {snapshot.storage ? `${formatBytes(snapshot.storage.free, 0)} free` : "Checking…"}
              </strong>
              <div className="storage-track">
                <span style={{ width: `${storagePercent}%` }} />
              </div>
            </div>
            <button className="icon-button small" onClick={onOpenFolder} title="Open folder">
              <ExternalLink size={16} />
            </button>
          </div>
          <div className="stat-row">
            <div className="mini-stat">
              <div><CheckCircle2 size={18} /></div>
              <span>Files moved</span>
              <strong>{snapshot.history.filter((item) => item.status === "completed").length}</strong>
            </div>
            <div className="mini-stat">
              <div><MonitorDown size={18} /></div>
              <span>Total data</span>
              <strong>{formatBytes(totalMoved)}</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="quick-actions">
        <button onClick={onOpenFolder}>
          <div className="quick-icon purple"><FolderOpen size={20} /></div>
          <div><strong>Open received files</strong><span>Jump to your PocketDock folder</span></div>
          <ChevronRight size={18} />
        </button>
        <button onClick={onShareFiles}>
          <div className="quick-icon mint"><UploadCloud size={20} /></div>
          <div><strong>Send something back</strong><span>Share a PC file with your iPhone</span></div>
          <ChevronRight size={18} />
        </button>
      </section>

      <section className="card recent-card">
        <div className="card-heading compact">
          <div>
            <span className="eyebrow">Recent</span>
            <h3>Latest transfers</h3>
          </div>
          <button className="text-button" onClick={onShowAll}>
            View all <ArrowRight size={15} />
          </button>
        </div>
        <div className="transfer-list">
          {snapshot.history.length ? (
            snapshot.history.slice(0, 5).map((item) => (
              <TransferRow transfer={item} key={item.id} onReveal={onReveal} />
            ))
          ) : (
            <EmptyState icon={<Clock3 size={22} />} title="No transfers yet">
              Scan the code above to move your first file.
            </EmptyState>
          )}
        </div>
      </section>
    </>
  );
}

