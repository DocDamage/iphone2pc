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

export function FileRequestsPage({
  requests,
  uploads,
  onCreate,
  onCopy,
  onQr,
  onSaveQr,
  onRevoke,
  onApprove,
  onReject
}: {
  requests: FileRequest[];
  uploads: FileRequestUpload[];
  onCreate: (details: {
    name: string;
    destinationSubfolder: string;
    expiresHours: number;
    maxFileSize: number;
    maxFiles: number;
    requiresApproval: boolean;
  }) => Promise<void>;
  onCopy: (id: string) => Promise<void>;
  onQr: (id: string) => Promise<string>;
  onSaveQr: (id: string) => Promise<void>;
  onRevoke: (id: string) => Promise<void>;
  onApprove: (id: string) => Promise<void>;
  onReject: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState("Send files to Doc");
  const [folder, setFolder] = useState("File Requests");
  const [expires, setExpires] = useState(72);
  const [maxFiles, setMaxFiles] = useState(25);
  const [maxSizeMb, setMaxSizeMb] = useState(500);
  const [requiresApproval, setRequiresApproval] = useState(true);
  const [qr, setQr] = useState<{ id: string; dataUrl: string } | null>(null);
  const [qrLoadingId, setQrLoadingId] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [uploadActionId, setUploadActionId] = useState<string | null>(null);
  const [requestAction, setRequestAction] = useState<string | null>(null);
  const requestActionInFlight = useRef(false);
  const pending = uploads.filter((item) => item.status === "pending");
  const requestBusy = Boolean(uploadActionId || requestAction);

  const showQr = async (request: FileRequest) => {
    setQrLoadingId(request.id);
    setQrError(null);
    try {
      setQr({ id: request.id, dataUrl: await onQr(request.id) });
    } catch (error) {
      setQrError(messageFromError(error, "The file-request QR code could not be generated."));
    } finally {
      setQrLoadingId(null);
    }
  };

  const runUploadAction = async (id: string, action: () => Promise<void>) => {
    if (requestActionInFlight.current) return;
    requestActionInFlight.current = true;
    setUploadActionId(id);
    try {
      await action();
    } finally {
      requestActionInFlight.current = false;
      setUploadActionId(null);
    }
  };

  const runRequestAction = async (key: string, action: () => Promise<void>) => {
    if (requestActionInFlight.current) return;
    requestActionInFlight.current = true;
    setRequestAction(key);
    try {
      await action();
    } finally {
      requestActionInFlight.current = false;
      setRequestAction(null);
    }
  };

  return (
    <div className="request-layout">
      <section className="card request-builder">
        <div className="request-hero">
          <div><FileUp size={28} /></div>
          <span className="eyebrow">Private upload inbox</span>
          <h2>Ask for files without asking for an account.</h2>
          <p>Create a bounded link or QR code that delivers directly to this PC.</p>
        </div>
        <div className="request-form">
          <label>Request title<input value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label>Destination subfolder<input value={folder} onChange={(event) => setFolder(event.target.value)} /></label>
          <div>
            <label>Expires
              <select value={expires} onChange={(event) => setExpires(Number(event.target.value))}>
                <option value={24}>1 day</option><option value={72}>3 days</option>
                <option value={168}>1 week</option><option value={720}>30 days</option>
              </select>
            </label>
            <label>Maximum files<input type="number" min="1" max="1000" value={maxFiles} onChange={(event) => setMaxFiles(Number(event.target.value))} /></label>
            <label>Per-file limit (MB)<input type="number" min="1" max="2048" value={maxSizeMb} onChange={(event) => setMaxSizeMb(Number(event.target.value))} /></label>
          </div>
          <label className="request-approval">
            <span><strong>Hold for approval</strong><small>Files stay in a private inbox until accepted.</small></span>
            <Toggle label="Hold requested files for approval" checked={requiresApproval} onChange={setRequiresApproval} />
          </label>
          <button
            className="primary-button large"
            disabled={!name.trim() || requestBusy}
            onClick={() => void runRequestAction("create", () => onCreate({
              name: name.trim(),
              destinationSubfolder: folder.trim(),
              expiresHours: expires,
              maxFiles,
              maxFileSize: maxSizeMb * 1024 * 1024,
              requiresApproval
            }))}
          >
            {requestAction === "create" ? <RefreshCw className="spin" size={17} /> : <Link2 size={17} />} {requestAction === "create" ? "Creating…" : "Create private request"}
          </button>
        </div>
      </section>

      <div className="request-side-stack">
        <section className="card request-inbox">
          <div className="card-heading compact">
            <div><span className="eyebrow">Approval inbox</span><h3>{pending.length} waiting</h3></div>
          </div>
          {pending.length ? pending.map((upload) => (
            <article className="request-upload" key={upload.id}>
              <div className="file-type-icon">{fileIcon(upload.fileName)}</div>
              <div><strong>{upload.fileName}</strong><span>{formatBytes(upload.size)} · SHA-256 checked</span></div>
              <button
                className="secondary-button"
                disabled={requestBusy}
                onClick={() => void runUploadAction(upload.id, () => onApprove(upload.id))}
              >
                {uploadActionId === upload.id ? <RefreshCw className="spin" size={14} /> : <Check size={14} />} Accept
              </button>
              <button
                className="icon-button small"
                disabled={requestBusy}
                onClick={() => {
                  if (!window.confirm(`Reject “${upload.fileName}”? The staged upload will be permanently removed.`)) return;
                  void runUploadAction(upload.id, () => onReject(upload.id));
                }}
                title="Reject upload"
              >
                <X size={15} />
              </button>
            </article>
          )) : (
            <EmptyState icon={<Inbox size={24} />} title="Approval inbox clear">
              New requested files will appear here.
            </EmptyState>
          )}
        </section>
        <section className="card active-requests">
          <div className="card-heading compact">
            <div><span className="eyebrow">Active links</span><h3>{requests.filter((item) => item.url).length} requests</h3></div>
          </div>
          {qrError && (
            <div className="inline-action-status error" role="alert">
              <AlertTriangle size={16} /><span>{qrError}</span>
            </div>
          )}
          {requests.length ? requests.map((request) => (
            <article className={`file-request-row ${request.url ? "" : "inactive"}`} key={request.id}>
              <div><strong>{request.name}</strong><span>{request.receivedCount}/{request.maxFiles} files · expires {formatDate(request.expiresAt)}</span></div>
              {request.url && (
                <button
                  className="icon-button small"
                  disabled={requestBusy}
                  onClick={() => void runRequestAction(`copy:${request.id}`, () => onCopy(request.id))}
                  title="Copy link"
                >
                  {requestAction === `copy:${request.id}`
                    ? <RefreshCw className="spin" size={15} />
                    : <Copy size={15} />}
                </button>
              )}
              {request.url && (
                <button
                  className="icon-button small"
                  disabled={requestBusy || qrLoadingId === request.id}
                  onClick={() => void showQr(request)}
                  title="Show QR"
                >
                  {qrLoadingId === request.id
                    ? <RefreshCw className="spin" size={15} />
                    : <QrCode size={15} />}
                </button>
              )}
              {request.url && (
                <button
                  className="icon-button small"
                  disabled={requestBusy}
                  onClick={() => {
                    if (!window.confirm(`Revoke “${request.name}”? New uploads through this request will stop immediately.`)) return;
                    void runRequestAction(`revoke:${request.id}`, () => onRevoke(request.id));
                  }}
                  title="Revoke"
                >
                  {requestAction === `revoke:${request.id}`
                    ? <RefreshCw className="spin" size={15} />
                    : <X size={15} />}
                </button>
              )}
            </article>
          )) : (
            <EmptyState icon={<Link2 size={24} />} title="No requests yet">
              Create a private upload inbox for a client, collaborator, or friend.
            </EmptyState>
          )}
        </section>
      </div>
      {qr && (
        <div className="dialog-backdrop" onClick={() => setQr(null)}>
          <div className="dialog qr-dialog" onClick={(event) => event.stopPropagation()}>
            <img src={qr.dataUrl} alt="File request QR code" />
            <h3>Scan to send files</h3>
            <p>The private token stays inside this QR code.</p>
            <div className="dialog-actions">
              <button
                className="secondary-button"
                disabled={requestBusy}
                onClick={() => void runRequestAction(
                  `save-qr:${qr.id}`,
                  () => onSaveQr(qr.id)
                )}
              >
                {requestAction === `save-qr:${qr.id}`
                  ? <RefreshCw className="spin" size={15} />
                  : null} Save PNG
              </button>
              <button className="primary-button" onClick={() => setQr(null)}>Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

