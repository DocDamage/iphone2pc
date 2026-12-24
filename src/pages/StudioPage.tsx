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

export function StudioPage({
  packages,
  onCreate
}: {
  packages: ProducerPackage[];
  onCreate: (details: {
    title: string;
    artist: string;
    bpm?: number;
    musicalKey?: string;
    notes: string;
    clientName?: string;
    licenseName?: string;
  }) => Promise<boolean>;
}) {
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("DocDamage");
  const [bpm, setBpm] = useState("");
  const [musicalKey, setMusicalKey] = useState("");
  const [notes, setNotes] = useState(
    "Includes tagged master, untagged master, instrumental, artwork, BPM, and key."
  );
  const [clientName, setClientName] = useState("");
  const [licenseName, setLicenseName] = useState("Standard non-exclusive license");
  const [preset, setPreset] = useState("beat-sale");
  const [studioAction, setStudioAction] = useState<string | null>(null);
  const studioActionInFlight = useRef(false);
  const presets = [
    {
      id: "beat-sale",
      label: "Beat Sale",
      detail: "Master + instrumental",
      note: "Includes tagged master, untagged master, instrumental, artwork, BPM, and key."
    },
    {
      id: "stems",
      label: "Stems Session",
      detail: "Tracked-out delivery",
      note: "Tracked-out stems aligned from bar one, reference mix, BPM, key, and session notes."
    },
    {
      id: "mix-review",
      label: "Mix Review",
      detail: "Client approval",
      note: "Mix review version. Please send timestamped revision notes and confirm playback format."
    },
    {
      id: "sync",
      label: "Sync Pitch",
      detail: "Clean, instrumental, alt",
      note: "Includes full, clean, instrumental, and alternate versions with complete metadata."
    }
  ];

  const createPackage = async () => {
    if (studioActionInFlight.current) return;
    studioActionInFlight.current = true;
    setStudioAction("create");
    try {
      const created = await onCreate({
        title,
        artist,
        bpm: bpm ? Number(bpm) : undefined,
        musicalKey,
        notes,
        clientName,
        licenseName
      });
      if (!created) return;
      setTitle("");
      setBpm("");
      setMusicalKey("");
      setClientName("");
    } finally {
      studioActionInFlight.current = false;
      setStudioAction(null);
    }
  };

  return (
    <div className="studio-layout">
      <section className="card studio-builder">
        <div className="studio-hero">
          <div><Music2 size={30} /></div>
          <span className="eyebrow">Producer delivery</span>
          <h2>Package the beat properly.</h2>
          <p>Bundle the master, instrumental, stems, MIDI, artwork, notes, and project files with a verified manifest.</p>
        </div>
        <div className="producer-presets">
          <div className="preset-heading"><Zap size={15} /><span>Delivery presets</span></div>
          <div>
            {presets.map((item) => (
              <button
                key={item.id}
                className={preset === item.id ? "active" : ""}
                disabled={Boolean(studioAction)}
                onClick={() => {
                  setPreset(item.id);
                  setNotes(item.note);
                }}
              >
                <strong>{item.label}</strong>
                <span>{item.detail}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="studio-form">
          <label>Delivery title<input disabled={Boolean(studioAction)} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Midnight Pressure" /></label>
          <label>Producer / artist<input disabled={Boolean(studioAction)} value={artist} onChange={(event) => setArtist(event.target.value)} /></label>
          <div>
            <label>Client<input disabled={Boolean(studioAction)} value={clientName} onChange={(event) => setClientName(event.target.value)} placeholder="Client or project" /></label>
            <label>License<input disabled={Boolean(studioAction)} value={licenseName} onChange={(event) => setLicenseName(event.target.value)} placeholder="License / usage terms" /></label>
          </div>
          <div>
            <label>BPM<input disabled={Boolean(studioAction)} type="number" min="20" max="400" value={bpm} onChange={(event) => setBpm(event.target.value)} placeholder="92" /></label>
            <label>Key<input disabled={Boolean(studioAction)} value={musicalKey} onChange={(event) => setMusicalKey(event.target.value)} placeholder="F# minor" /></label>
          </div>
          <label>Delivery notes<textarea disabled={Boolean(studioAction)} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Version, contact, usage, or mix notes…" /></label>
          <button
            className="primary-button large"
            disabled={!title.trim() || Boolean(studioAction)}
            onClick={() => void createPackage()}
          >
            {studioAction === "create" ? <RefreshCw className="spin" size={18} /> : <PackageOpen size={18} />} {studioAction === "create" ? "Building delivery…" : "Choose files and build delivery"}
          </button>
        </div>
          <div className="producer-quality-strip">
            <ShieldCheck size={17} />
            <div>
              <strong>Client-ready by default</strong>
              <span>Embedded art first · typo-tolerant catalog matching · SHA-256 manifest · delivery metadata</span>
            </div>
          </div>
      </section>
      <section className="card producer-packages">
        <div className="card-heading compact"><div><span className="eyebrow">Ready for iPhone</span><h3>Producer packages</h3></div></div>
        {packages.length ? packages.map((item) => (
          <div className="producer-package" key={item.id}>
            <div className="file-type-icon"><FileArchive size={20} /></div>
            <div><strong>{item.title} · v{item.version ?? 1}</strong><span>{item.clientName || item.artist || "Unassigned client"} · {item.fileCount} files · {formatBytes(item.size)}</span></div>
            <em>{item.approvalStatus ?? "draft"} · {item.downloadCount ?? 0} downloads</em>
            <span>{[item.bpm && `${item.bpm} BPM`, item.musicalKey].filter(Boolean).join(" · ") || formatDate(item.createdAt)}</span>
            {item.artwork && (
              <span className={`artwork-match ${item.artwork.status}`}>
                {item.artwork.status === "not-found"
                  ? "No confident artwork match"
                  : `${item.artwork.source} · ${Math.round(item.artwork.confidence * 100)}%`}
                {item.artwork.matchedTitle && ` · ${item.artwork.matchedTitle}`}
              </span>
            )}
          </div>
        )) : (
          <EmptyState icon={<Music2 size={27} />} title="No deliveries built yet">
            Your finished beat packages will be saved and shared here.
          </EmptyState>
        )}
      </section>
    </div>
  );
}

