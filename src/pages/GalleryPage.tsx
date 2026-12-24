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

export function GalleryPage({
  history,
  playerSummary,
  onPreview,
  onReveal
}: {
  history: TransferRecord[];
  playerSummary: MediaPlayerSummary;
  onPreview: (trackId: string, queueTrackIds: readonly string[], posterUrl?: string) => void;
  onReveal: (id: string) => void;
}) {
  const media = useMemo(
    () =>
      history
        .filter((item) => item.status === "completed" && item.savedPath && item.size > 0)
        .slice(0, 80),
    [history]
  );
  const [previews, setPreviews] = useState<Record<string, MediaPreview | null>>({});
  const [previewErrors, setPreviewErrors] = useState<Record<string, string>>({});
  const [previewRetry, setPreviewRetry] = useState(0);
  const requestedPreviewIds = useRef(new Set<string>());
  const [kind, setKind] = useState<"all" | MediaPreview["kind"]>("all");

  useEffect(() => {
    let active = true;
    const pending = media.filter((item) => !requestedPreviewIds.current.has(item.id));
    for (const item of pending) requestedPreviewIds.current.add(item.id);
    void Promise.all(
      pending.map(async (item) => {
        try {
          return { id: item.id, preview: await api.getMediaPreview(item.id) };
        } catch (error) {
          return {
            id: item.id,
            preview: null,
            error: messageFromError(error, `Preview unavailable for ${item.fileName}.`)
          };
        }
      })
    ).then((results) => {
      if (!active) return;
      setPreviews((current) => ({
        ...current,
        ...Object.fromEntries(results.map((result) => [result.id, result.preview]))
      }));
      setPreviewErrors((current) => ({
        ...current,
        ...Object.fromEntries(
          results
            .filter((result): result is typeof result & { error: string } => Boolean(result.error))
            .map((result) => [result.id, result.error])
        )
      }));
    });
    return () => {
      active = false;
    };
  }, [media, previewRetry]);

  const visible = media.filter((item) => kind === "all" || previews[item.id]?.kind === kind);
  const previewQueues: Record<PlayableMediaKind, string[]> = {
    audio: [],
    video: [],
    gif: []
  };
  for (const item of visible) {
    const itemKind = previews[item.id]?.kind ?? detectMediaKind(item.fileName, item.mimeType);
    if (isPlayableMediaKind(itemKind)) previewQueues[itemKind].push(transferPlayerId(item.id));
  }
  return (
    <section className="gallery-page">
      <div className="gallery-toolbar card">
        <div>
          <span className="eyebrow">Local previews</span>
          <h2>{media.length} recent media files</h2>
        </div>
        <div className="filter-tabs">
          {(["all", "image", "video", "gif", "audio", "document"] as const).map((value) => (
            <button
              key={value}
              className={kind === value ? "active" : ""}
              onClick={() => setKind(value)}
            >
              {value[0].toUpperCase() + value.slice(1)}
            </button>
          ))}
        </div>
      </div>
      {Object.keys(previewErrors).length > 0 && (
        <div className="inline-action-status warning" role="status">
          <AlertTriangle size={16} />
          <span>
            {Object.keys(previewErrors).length} media preview{Object.keys(previewErrors).length === 1 ? "" : "s"} could not be generated. The files are still available.
          </span>
          <button
            className="text-button"
            onClick={() => {
              for (const id of Object.keys(previewErrors)) requestedPreviewIds.current.delete(id);
              setPreviewErrors({});
              setPreviewRetry((value) => value + 1);
            }}
          >
            <RotateCcw size={14} /> Retry previews
          </button>
        </div>
      )}
      {visible.length ? (
        <div className="media-grid">
          {visible.map((item) => {
            const preview = previews[item.id];
            const previewKind = preview?.kind ?? detectMediaKind(item.fileName, item.mimeType);
            const playableKind = isPlayableMediaKind(previewKind) ? previewKind : null;
            const playerTrackId = transferPlayerId(item.id);
            const isActivePreview = playerSummary.currentTrackId === playerTrackId;
            const isPreviewLoading = isActivePreview && playerSummary.status === "loading";
            const isPreviewPlaying = isActivePreview && playerSummary.isPlaying;
            const isPreviewError = isActivePreview && (
              playerSummary.status === "error" || playerSummary.status === "unavailable"
            );
            const previewActionLabel = isPreviewPlaying
              ? `Pause ${item.fileName}`
              : isPreviewLoading
                ? `Cancel loading ${item.fileName}`
                : isPreviewError
                  ? `Retry ${item.fileName}`
                  : `Play ${previewKind === "gif" ? "animated GIF" : `${previewKind} preview`} ${item.fileName}`;
            return (
              <article className={`media-card card ${isActivePreview ? "active-preview" : ""}`} key={item.id}>
                <button
                  className="media-preview"
                  onClick={() => {
                    if (playableKind) onPreview(playerTrackId, previewQueues[playableKind], preview?.dataUrl);
                    else onReveal(item.id);
                  }}
                  aria-label={playableKind ? previewActionLabel : `Show ${item.fileName} in its folder`}
                >
                  {preview?.dataUrl ? (
                    <img src={preview.dataUrl} alt="" />
                  ) : preview?.kind === "audio" && preview.waveform?.length ? (
                    <div className="waveform">
                      {preview.waveform.map((value, index) => (
                        <i key={index} style={{ height: `${Math.max(5, value * 100)}%` }} />
                      ))}
                    </div>
                  ) : (
                    <div className="media-placeholder">{fileIcon(item.fileName, 42)}</div>
                  )}
                  {playableKind && (
                    <span className={`media-play-overlay ${isActivePreview ? "active" : ""}`} aria-hidden="true">
                      {isPreviewLoading
                        ? <RefreshCw className="spin" size={23} />
                        : isPreviewPlaying
                          ? <Pause size={23} fill="currentColor" />
                          : isPreviewError
                            ? <AlertTriangle size={22} />
                            : <Play size={23} fill="currentColor" />}
                    </span>
                  )}
                </button>
                <div className="media-copy">
                  <strong title={item.fileName}>{item.fileName}</strong>
                  <span>{formatBytes(item.size)} · {formatDate(item.completedAt ?? item.createdAt)}</span>
                  {preview?.music && (
                    <em>
                      {[
                        preview.music.bpm && `${preview.music.bpm} BPM`,
                        preview.music.musicalKey,
                        preview.music.sampleRate && `${preview.music.sampleRate / 1000} kHz`,
                        preview.music.bitDepth && `${preview.music.bitDepth}-bit`
                      ].filter(Boolean).join(" · ") || "Audio file"}
                    </em>
                  )}
                  <div className="media-card-actions">
                    {playableKind && (
                      <button
                        type="button"
                        className={`text-button media-card-play ${isActivePreview ? "active" : ""}`}
                        aria-label={previewActionLabel}
                        aria-pressed={isPreviewPlaying}
                        onClick={() => onPreview(playerTrackId, previewQueues[playableKind], preview?.dataUrl)}
                      >
                        {isPreviewLoading
                          ? <RefreshCw className="spin" size={14} />
                          : isPreviewPlaying
                            ? <Pause size={14} fill="currentColor" />
                            : <Play size={14} fill="currentColor" />}
                        {isPreviewPlaying ? "Pause" : isPreviewError ? "Retry" : previewKind === "gif" ? "Animate" : "Play"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="text-button"
                      aria-label={`Show ${item.fileName} in its folder`}
                      onClick={() => onReveal(item.id)}
                    >
                      <FolderOpen size={14} /> Show in folder
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <section className="card">
          <EmptyState icon={<Images size={28} />} title="No matching media yet">
            Received photos, videos, audio, and documents will appear here.
          </EmptyState>
        </section>
      )}
    </section>
  );
}

