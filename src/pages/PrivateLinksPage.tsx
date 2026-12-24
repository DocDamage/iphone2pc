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

export function PrivateLinksPage({
  files,
  links,
  onCreate,
  onCopy,
  onQr,
  onSaveQr,
  onRevoke,
  onAddFiles
}: {
  files: SharedFile[];
  links: PrivateShareLink[];
  onCreate: (name: string, ids: string[], hours: number, maximum: number) => Promise<void>;
  onCopy: (id: string) => Promise<void>;
  onQr: (id: string) => Promise<string>;
  onSaveQr: (id: string) => Promise<void>;
  onRevoke: (id: string) => Promise<void>;
  onAddFiles: () => Promise<void>;
}) {
  const [name, setName] = useState("Private PocketDock delivery");
  const [selected, setSelected] = useState<string[]>([]);
  const [hours, setHours] = useState(24);
  const [maximum, setMaximum] = useState(10);
  const [qrPreview, setQrPreview] = useState<{ id: string; name: string; dataUrl: string } | null>(null);
  const [qrLoadingId, setQrLoadingId] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [linkAction, setLinkAction] = useState<string | null>(null);
  const linkActionInFlight = useRef(false);

  const runLinkAction = async (key: string, action: () => Promise<void>) => {
    if (linkActionInFlight.current) return;
    linkActionInFlight.current = true;
    setLinkAction(key);
    try {
      await action();
    } finally {
      linkActionInFlight.current = false;
      setLinkAction(null);
    }
  };

  const showQr = async (link: PrivateShareLink) => {
    setQrLoadingId(link.id);
    setQrError(null);
    try {
      const dataUrl = await onQr(link.id);
      setQrPreview({ id: link.id, name: link.name, dataUrl });
    } catch (error) {
      setQrError(messageFromError(error, "The private-link QR code could not be generated."));
    } finally {
      setQrLoadingId(null);
    }
  };

  return (
    <div className="links-layout">
      <section className="card link-builder">
        <div className="settings-heading">
          <div className="settings-icon"><Link2 size={21} /></div>
          <div><h3>Create a private link</h3><p>The token and AES key stay inside the generated link.</p></div>
        </div>
        <label>
          Delivery name
          <input disabled={Boolean(linkAction)} value={name} maxLength={120} onChange={(event) => setName(event.target.value)} />
        </label>
        <div className="link-limits">
          <label>
            Expires after
            <select disabled={Boolean(linkAction)} value={hours} onChange={(event) => setHours(Number(event.target.value))}>
              <option value="1">1 hour</option>
              <option value="24">1 day</option>
              <option value="168">1 week</option>
              <option value="720">30 days</option>
            </select>
          </label>
          <label>
            File download limit
            <input disabled={Boolean(linkAction)} type="number" min="1" max="10000" value={maximum} onChange={(event) => setMaximum(Number(event.target.value))} />
          </label>
        </div>
        <div className="link-file-picker">
          <div className="card-heading compact">
            <strong>Files in this link</strong>
            <button
              className="secondary-button"
              disabled={Boolean(linkAction)}
              onClick={() => void runLinkAction("add-files", onAddFiles)}
            >
              {linkAction === "add-files" ? <RefreshCw className="spin" size={15} /> : <Plus size={15} />} Add files
            </button>
          </div>
          {files.map((file) => (
            <label className="link-file-option" key={file.id}>
              <input
                type="checkbox"
                disabled={Boolean(linkAction)}
                checked={selected.includes(file.id)}
                onChange={(event) =>
                  setSelected((current) =>
                    event.target.checked
                      ? [...current, file.id]
                      : current.filter((id) => id !== file.id)
                  )
                }
              />
              <span>{fileIcon(file.name, 17)}</span>
              <strong>{file.name}</strong>
              <em>{formatBytes(file.size)}</em>
            </label>
          ))}
          {!files.length && <p className="settings-empty">Add PC files before creating a link.</p>}
        </div>
        <button
          className="primary-button large"
          disabled={!name.trim() || !selected.length || Boolean(linkAction)}
          onClick={() => void runLinkAction("create", async () => {
            await onCreate(name, selected, hours, maximum);
            setSelected([]);
          })}
        >
          {linkAction === "create" ? <RefreshCw className="spin" size={18} /> : <ShieldCheck size={18} />} {linkAction === "create" ? "Creating…" : "Create encrypted link"}
        </button>
      </section>
      <section className="card links-list">
        <div className="card-heading compact">
          <div><span className="eyebrow">Controlled access</span><h3>Private links</h3></div>
        </div>
        {qrError && (
          <div className="inline-action-status error" role="alert">
            <AlertTriangle size={16} /><span>{qrError}</span>
          </div>
        )}
        {links.length ? links.map((link) => {
          const inactive = link.revoked || new Date(link.expiresAt).getTime() <= Date.now();
          return (
            <div className={`private-link-row ${inactive ? "inactive" : ""}`} key={link.id}>
              <div className="clipboard-kind"><Link2 size={18} /></div>
              <div>
                <strong>{link.name}</strong>
                <span>
                  {link.sharedFileIds.length} files · {link.downloads}/{link.maxDownloads} file downloads ·
                  expires {formatDate(link.expiresAt)}
                </span>
              </div>
              {!inactive && (
                <div className="private-link-actions">
                  <button
                    className="icon-button small"
                    disabled={Boolean(linkAction) || qrLoadingId === link.id}
                    onClick={() => void showQr(link)}
                    title="Show QR code"
                    aria-label={`Show QR code for ${link.name}`}
                  >
                    {qrLoadingId === link.id
                      ? <RefreshCw className="spin" size={16} />
                      : <QrCode size={16} />}
                  </button>
                  <button
                    className="secondary-button"
                    disabled={Boolean(linkAction)}
                    onClick={() => void runLinkAction(`copy:${link.id}`, () => onCopy(link.id))}
                  >
                    {linkAction === `copy:${link.id}` ? <RefreshCw className="spin" size={15} /> : <Copy size={15} />} Copy
                  </button>
                </div>
              )}
              {!link.revoked && (
                <button
                  className="icon-button small"
                  disabled={Boolean(linkAction)}
                  onClick={() => {
                    if (!window.confirm(`Revoke “${link.name}”? Its download link will stop working immediately.`)) return;
                    void runLinkAction(`revoke:${link.id}`, () => onRevoke(link.id));
                  }}
                  title="Revoke"
                >
                  {linkAction === `revoke:${link.id}`
                    ? <RefreshCw className="spin" size={16} />
                    : <X size={16} />}
                </button>
              )}
            </div>
          );
        }) : (
          <EmptyState icon={<Link2 size={25} />} title="No private links">
            Create an encrypted delivery with an expiration and download limit.
          </EmptyState>
        )}
      </section>
      {qrPreview && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setQrPreview(null)}>
          <div
            className="private-qr-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={`QR code for ${qrPreview.name}`}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button className="modal-close" onClick={() => setQrPreview(null)} aria-label="Close">
              <X size={17} />
            </button>
            <img className="private-qr-brand" src="./branding/pocketdock_primary_horizontal.png" alt="PocketDock" />
            <div className="private-qr-shell"><img src={qrPreview.dataUrl} alt="" /></div>
            <h3>{qrPreview.name}</h3>
            <p>Scan with iPhone Camera to open this controlled delivery.</p>
            <button
              className="primary-button"
              disabled={Boolean(linkAction)}
              onClick={() => void runLinkAction(
                `save-qr:${qrPreview.id}`,
                () => onSaveQr(qrPreview.id)
              )}
            >
              {linkAction === `save-qr:${qrPreview.id}`
                ? <RefreshCw className="spin" size={15} />
                : <Download size={15} />} Save QR as PNG
            </button>
            <div className="share-security-note"><ShieldCheck size={16} /> The token and encryption key are inside the QR code.</div>
          </div>
        </div>
      )}
    </div>
  );
}

