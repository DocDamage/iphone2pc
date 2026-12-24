import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VirtualList } from "./components/VirtualList";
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
} from "../electron/core/types";
import {
  detectMediaKind,
  isPlayableMediaKind,
  type PlayableMediaKind
} from "../electron/core/media-kind";
import {
  AudioPreviewPlayer,
  type AudioPlayerSnapshot,
  type AudioPreviewPlayerHandle,
  type AudioPreviewTrack
} from "./components/AudioPreviewPlayer";
import { LanguageProvider, resolvedLanguage, translate } from "./i18n";

import {
  api,
  CommandPalette,
  formatDate,
  getPhoneMusicCollections,
  Logo,
  messageFromError,
  musicPlayerId,
  Onboarding,
  playerSourceId,
  TransferMetadataDialog,
  transferPlayerId,
  type ActionStatus,
  type HistoryFilter,
  type MediaPlayerSummary,
  type Page,
  type Toast
} from "./pages/shared";
import { MusicLibraryPage } from "./pages/MusicLibraryPage";
import { Dashboard } from "./pages/DashboardPage";
import { TransfersPage } from "./pages/TransfersPage";
import { SharePage } from "./pages/SharePage";
import { ClipboardPage } from "./pages/ClipboardPage";
import { UsbPage } from "./pages/UsbPage";
import { GalleryPage } from "./pages/GalleryPage";
import { PrivateLinksPage } from "./pages/PrivateLinksPage";
import { SyncPage } from "./pages/SyncPage";
import { StudioPage } from "./pages/StudioPage";
import { VaultPage } from "./pages/VaultPage";
import { DrivePage } from "./pages/DrivePage";
import { FileRequestsPage } from "./pages/FileRequestsPage";
import { StorageIntelligencePage } from "./pages/StorageIntelligencePage";
import { RecoveryCenterPage } from "./pages/RecoveryCenterPage";
import { SettingsPage } from "./pages/SettingsPage";

export default function App() {
  const [page, setPage] = useState<Page>("music");
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [onboarding, setOnboarding] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<HistoryFilter>("all");
  const [commandOpen, setCommandOpen] = useState(false);
  const refreshRequestRef = useRef(0);
  const mediaPlayerRef = useRef<AudioPreviewPlayerHandle>(null);
  const [mediaPlayerSummary, setMediaPlayerSummary] = useState<MediaPlayerSummary>({
    currentTrackId: null,
    status: "idle",
    isPlaying: false,
    error: null
  });
  const [mediaPlayerPosters, setMediaPlayerPosters] = useState<Record<string, string>>({});

  const notify = useCallback((message: string, tone: Toast["tone"] = "success") => {
    const id = Date.now() + Math.random();
    setToasts((items) => [...items, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((items) => items.filter((toast) => toast.id !== id));
    }, 3_400);
  }, []);

  useEffect(() => {
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      event.preventDefault();
      if (event.reason instanceof DOMException && event.reason.name === "AbortError") return;
      notify(messageFromError(event.reason), "error");
    };
    window.addEventListener("unhandledrejection", handleUnhandledRejection);
    return () => window.removeEventListener("unhandledrejection", handleUnhandledRejection);
  }, [notify]);

  const refresh = useCallback(async () => {
    const requestId = ++refreshRequestRef.current;
    try {
      const next = await api.getSnapshot();
      if (requestId !== refreshRequestRef.current) return;
      setSnapshot(next);
      document.documentElement.dataset.theme = next.settings.theme;
      document.documentElement.dataset.density = next.settings.interfaceDensity;
      document.documentElement.dataset.contrast = next.settings.highContrast ? "high" : "normal";
      document.documentElement.style.setProperty(
        "--interface-scale",
        String(next.settings.interfaceScale)
      );
      document.documentElement.lang = resolvedLanguage(next.settings.language);
      if (next.connection.url) {
        const nextQrCode = await api.getQrCode();
        if (requestId === refreshRequestRef.current) setQrCode(nextQrCode);
      } else {
        setQrCode(null);
      }
    } catch (error) {
      if (requestId === refreshRequestRef.current) {
        setQrCode(null);
        notify(error instanceof Error ? error.message : "PocketDock could not refresh.", "error");
      }
    }
  }, [notify]);

  useEffect(() => {
    void refresh();
    void api.getOnboardingComplete().then((complete) => setOnboarding(!complete));
    return api.onTransferEvent((event) => {
      if (event.type === "upload-progress" || event.type === "upload-started") {
        const active = event.payload as ActiveTransfer | undefined;
        if (active?.id) {
          setSnapshot((current) =>
            current
              ? {
                  ...current,
                  activeTransfers: [
                    ...current.activeTransfers.filter((item) => item.id !== active.id),
                    active
                  ]
                }
              : current
          );
        }
        return;
      }
      if (event.patch || event.upsertHistoryRecord) {
        setSnapshot((current) => {
          if (!current) return current;
          let nextHistory = current.history;
          if (event.upsertHistoryRecord) {
            const incoming = event.upsertHistoryRecord;
            nextHistory = [
              incoming,
              ...current.history.filter((item) => item.id !== incoming.id)
            ].slice(0, 5_000);
          }
          return {
            ...current,
            ...(event.patch ?? {}),
            history: event.patch?.history ?? nextHistory
          };
        });
      } else {
        void refresh();
      }
      if (event.type === "upload-completed") {
        const payload = event.payload as { fileName?: string; direction?: string };
        notify(
          payload.direction === "pc-to-iphone"
            ? `${payload.fileName ?? "File"} was downloaded to your iPhone.`
            : `${payload.fileName ?? "File"} arrived on this PC.`
        );
      }
      if (event.type === "upload-failed") notify("A transfer needs your attention.", "error");
    });
  }, [notify, refresh]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((open) => !open);
      } else if (event.key === "Escape") {
        setCommandOpen(false);
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  const completeOnboarding = async () => {
    await api.setOnboardingComplete();
    setOnboarding(false);
  };

  const updateSettings = async (patch: Partial<AppSettings>, message?: string) => {
    if (!snapshot) return;
    const optimistic = { ...snapshot, settings: { ...snapshot.settings, ...patch } };
    setSnapshot(optimistic);
    if (patch.theme) document.documentElement.dataset.theme = patch.theme;
    if (patch.interfaceDensity) document.documentElement.dataset.density = patch.interfaceDensity;
    if (patch.highContrast !== undefined) {
      document.documentElement.dataset.contrast = patch.highContrast ? "high" : "normal";
    }
    if (patch.interfaceScale) {
      document.documentElement.style.setProperty("--interface-scale", String(patch.interfaceScale));
    }
    if (patch.language) document.documentElement.lang = resolvedLanguage(patch.language);
    try {
      setSnapshot(await api.updateSettings(patch));
      if (message) notify(message);
    } catch (error) {
      setSnapshot(snapshot);
      notify(error instanceof Error ? error.message : "Setting could not be saved.", "error");
    }
  };

  const shareFiles = async (expiresMinutes = 0) => {
    const next = await api.shareFiles(expiresMinutes);
    if (next) {
      setSnapshot(next);
      notify("Ready for your iPhone to download.");
    } else {
      notify("No files were selected. The iPhone share list was not changed.", "info");
    }
  };

  const chooseDestination = async () => {
    const next = await api.chooseDestination();
    if (next) {
      setSnapshot(next);
      notify("Save location updated.");
    } else {
      notify("Save location selection canceled. The current folder was kept.", "info");
    }
  };

  const rotatePin = async () => {
    setSnapshot(await api.refreshPairingCode());
    setQrCode(null);
    setQrCode(await api.getQrCode());
    notify("A fresh pairing code is ready.", "info");
  };

  const copyLink = async () => {
    await api.copyConnectionLink();
    notify("Connection link copied.");
  };

  const revealTransfer = (id: string) => void api.revealTransfer(id);

  const filteredHistory = useMemo(() => {
    if (!snapshot) return [];
    const query = search.toLocaleLowerCase();
    return snapshot.history.filter((item) => {
      const extension = item.fileName.split(".").pop()?.toLocaleLowerCase() ?? "";
      const age = Date.now() - new Date(item.createdAt).getTime();
      const matchesFilter =
        statusFilter === "all" ||
        (statusFilter === "favorite" && item.favorite) ||
        (statusFilter === "recent" && age <= 7 * 24 * 60 * 60 * 1_000) ||
        (statusFilter === "large" && item.size >= 100 * 1024 * 1024) ||
        (statusFilter === "music" &&
          ["wav", "mp3", "flac", "m4a", "aac", "aiff"].includes(extension)) ||
        (statusFilter === "photos" &&
          ["jpg", "jpeg", "png", "heic", "webp", "gif"].includes(extension)) ||
        item.status === statusFilter;
      return (
        matchesFilter &&
        (!query ||
          item.fileName.toLocaleLowerCase().includes(query) ||
          item.sourceDevice.toLocaleLowerCase().includes(query) ||
          item.note?.toLocaleLowerCase().includes(query) ||
          item.tags?.some((tag) => tag.toLocaleLowerCase().includes(query)))
      );
    });
  }, [search, snapshot, statusFilter]);

  const mediaPlayerTracks = useMemo<AudioPreviewTrack[]>(() => {
    if (!snapshot) return [];
    const localMusic = [...snapshot.musicLibrary]
      .sort((left, right) => {
        const leftDocRoshi = left.relativeFolder
          .toLocaleLowerCase()
          .split(/[\\/]/)
          .includes("docroshi beats");
        const rightDocRoshi = right.relativeFolder
          .toLocaleLowerCase()
          .split(/[\\/]/)
          .includes("docroshi beats");
        return (
          Number(rightDocRoshi) - Number(leftDocRoshi) ||
          (left.title || left.fileName).localeCompare(right.title || right.fileName, undefined, {
            sensitivity: "base"
          })
        );
      })
      .map<AudioPreviewTrack>((item) => ({
        id: musicPlayerId(item.id),
        kind: "audio",
        title: item.title.trim() || item.fileName.replace(/\.[^.]+$/, ""),
        artist: item.artist.trim() || "Unknown artist",
        album: item.album.trim() || item.relativeFolder || item.source,
        durationSeconds: item.durationSeconds
      }));

    const recentGalleryMedia = snapshot.history
      .filter((item) => item.status === "completed" && item.savedPath && item.size > 0)
      .slice(0, 80)
      .flatMap<AudioPreviewTrack>((item) => {
        const kind = detectMediaKind(item.fileName, item.mimeType);
        if (!isPlayableMediaKind(kind)) return [];
        return [{
          id: transferPlayerId(item.id),
          kind,
          title: item.fileName.replace(/\.[^.]+$/, ""),
          artist: kind === "gif" ? "Animated GIF" : `${kind === "video" ? "Video" : "Audio"} from ${item.sourceDevice}`,
          album: `Recent Gallery · ${formatDate(item.completedAt ?? item.createdAt)}`,
          posterUrl: mediaPlayerPosters[transferPlayerId(item.id)]
        }];
      });

    return [...localMusic, ...recentGalleryMedia];
  }, [mediaPlayerPosters, snapshot?.history, snapshot?.musicLibrary]);

  const resolveMediaPlayerSource = useCallback(async (
    track: AudioPreviewTrack,
    signal: AbortSignal
  ) => {
    const source = playerSourceId(track.id);
    if (!source) throw new Error("PocketDock could not identify this local media item.");
    if (signal.aborted) throw new DOMException("Preview request cancelled.", "AbortError");
    const url = source.scope === "music"
      ? await api.getMusicPlaybackUrl(source.id)
      : await api.getTransferPlaybackUrl(source.id);
    if (signal.aborted) throw new DOMException("Preview request cancelled.", "AbortError");
    return url;
  }, []);

  const updateMediaPlayerSummary = useCallback((next: AudioPlayerSnapshot) => {
    setMediaPlayerSummary((current) => {
      if (
        current.currentTrackId === next.currentTrackId &&
        current.status === next.status &&
        current.isPlaying === next.isPlaying &&
        current.error === next.error
      ) {
        return current;
      }
      return {
        currentTrackId: next.currentTrackId,
        status: next.status,
        isPlaying: next.isPlaying,
        error: next.error
      };
    });
  }, []);

  const previewMedia = useCallback((
    trackId: string,
    queueTrackIds: readonly string[],
    posterUrl?: string
  ) => {
    if (posterUrl) {
      setMediaPlayerPosters((current) => current[trackId] === posterUrl
        ? current
        : { ...current, [trackId]: posterUrl });
    }
    const player = mediaPlayerRef.current;
    if (!player) return;
    if (mediaPlayerSummary.currentTrackId === trackId) {
      player.replaceQueue(queueTrackIds);
      player.toggleTrack(trackId);
      return;
    }
    player.replaceQueue(queueTrackIds, trackId);
    player.focus();
  }, [mediaPlayerSummary.currentTrackId]);

  const reportMediaPlayerError = useCallback((message: string, track: AudioPreviewTrack | null) => {
    notify(track ? `${track.title}: ${message}` : message, "error");
  }, [notify]);

  if (!snapshot) {
    return (
      <div className="loading-screen">
        <Logo />
        <div className="loader" />
        <span>Starting your private file bridge…</span>
      </div>
    );
  }

  const completed = snapshot.history.filter((item) => item.status === "completed");
  const totalMoved = completed.reduce((sum, item) => sum + item.size, 0);
  const storagePercent = snapshot.storage
    ? Math.min(100, (snapshot.storage.used / snapshot.storage.total) * 100)
    : 0;
  const recognizedUsbDevices = snapshot.usbDevices.filter((device) => device.driverDetected);
  const primaryUsbDevice = recognizedUsbDevices[0];
  const phoneInventoryItemCount = snapshot.phoneMusicLibraries.reduce(
    (sum, library) =>
      sum + library.music.length + library.files.length + getPhoneMusicCollections(library).length,
    0
  );
  const musicBrowserItemCount = snapshot.musicLibrary.length + phoneInventoryItemCount;
  const t = (value: string) => translate(value, snapshot.settings.language);
  const pageTitles: Record<Page, { title: string; subtitle: string }> = {
    music: { title: "Music Library", subtitle: "Windows audio plus the complete cached iPhone library and recovery inventory." },
    home: { title: t("Good to see you, Doc."), subtitle: t("Your iPhone bridge is ready.") },
    transfers: { title: t("Transfer history"), subtitle: t("Everything that moved through PocketDock.") },
    gallery: { title: t("Media gallery"), subtitle: t("Preview photos, videos, documents, and audio.") },
    share: { title: t("Send to iPhone"), subtitle: t("Make PC files available in your iPhone browser.") },
    links: { title: t("Private links"), subtitle: t("Encrypted, expiring downloads with hard limits.") },
    requests: { title: "File Requests", subtitle: "Collect files directly into an approved PC folder." },
    drive: { title: "PocketDock Drive", subtitle: "Browse approved PC files from your trusted iPhone." },
    sync: { title: t("Sync & backup"), subtitle: t("Automatic folders, Camera Roll profiles, and remote access.") },
    studio: { title: t("Producer Studio"), subtitle: t("Package beats, stems, artwork, and project files.") },
    clipboard: { title: t("Shared clipboard"), subtitle: t("Move text and links between devices.") },
    usb: { title: t("USB photo import"), subtitle: t("Import Camera Roll items over a cable.") },
    vault: { title: t("Encrypted vault"), subtitle: t("Files protected at rest with your passphrase.") },
    storage: { title: "Storage Intelligence", subtitle: "Find duplicates and reclaim space without guesswork." },
    recovery: { title: "Recovery Center", subtitle: "Repair interrupted transfers and unavailable paths safely." },
    settings: { title: t("Settings"), subtitle: t("Make PocketDock work your way.") }
  };

  return (
    <LanguageProvider language={snapshot.settings.language}>
    <div className={`app-shell ${mediaPlayerTracks.length ? "has-media-player" : ""}`}>
      <div className="window-drag-region">
        <Logo />
      </div>
      <aside className={sidebarOpen ? "open" : ""}>
        <div className="sidebar-spacer" />
        <nav aria-label="Main navigation">
          <button className={page === "music" ? "active" : ""} onClick={() => setPage("music")}>
            <Music2 size={19} /> <span>{t("Music library")}</span>
            <em title={`${musicBrowserItemCount} Windows and cached iPhone item${musicBrowserItemCount === 1 ? "" : "s"}`}>
              {musicBrowserItemCount}
            </em>
          </button>
          <button className={page === "home" ? "active" : ""} onClick={() => setPage("home")}>
            <Gauge size={19} /> <span>{t("Home")}</span>
          </button>
          <button
            className={page === "transfers" ? "active" : ""}
            onClick={() => setPage("transfers")}
          >
            <History size={19} /> <span>{t("Transfers")}</span>
            {snapshot.activeTransfers.length > 0 && (
              <em>{snapshot.activeTransfers.length}</em>
            )}
          </button>
          <button className={page === "gallery" ? "active" : ""} onClick={() => setPage("gallery")}>
            <Images size={19} /> <span>{t("Gallery")}</span>
          </button>
          <button className={page === "share" ? "active" : ""} onClick={() => setPage("share")}>
            <UploadCloud size={19} /> <span>{t("Send to iPhone")}</span>
          </button>
          <button className={page === "links" ? "active" : ""} onClick={() => setPage("links")}>
            <Link2 size={19} /> <span>{t("Private Links")}</span>
          </button>
          <button className={page === "requests" ? "active" : ""} onClick={() => setPage("requests")}>
            <Inbox size={19} /> <span>{t("File Requests")}</span>
            {snapshot.fileRequestUploads.filter((item) => item.status === "pending").length > 0 && (
              <em>{snapshot.fileRequestUploads.filter((item) => item.status === "pending").length}</em>
            )}
          </button>
          <button className={page === "drive" ? "active" : ""} onClick={() => setPage("drive")}>
            <FolderOpen size={19} /> <span>{t("PocketDock Drive")}</span>
          </button>
          <button className={page === "sync" ? "active" : ""} onClick={() => setPage("sync")}>
            <FolderSync size={19} /> <span>{t("Sync & Backup")}</span>
          </button>
          <button className={page === "studio" ? "active" : ""} onClick={() => setPage("studio")}>
            <Music2 size={19} /> <span>{t("Producer Studio")}</span>
          </button>
          <button
            className={page === "clipboard" ? "active" : ""}
            onClick={() => setPage("clipboard")}
          >
            <Clipboard size={19} /> <span>{t("Clipboard")}</span>
            {snapshot.clipboardEntries.length > 0 && <em>{snapshot.clipboardEntries.length}</em>}
          </button>
          <button className={page === "usb" ? "active" : ""} onClick={() => setPage("usb")}>
            <Usb size={19} /> <span>{t("USB Files")}</span>
            {recognizedUsbDevices.length > 0 && (
              <em title={`${recognizedUsbDevices.length} iPhone USB connection${recognizedUsbDevices.length === 1 ? "" : "s"} detected`}>
                {recognizedUsbDevices.length}
              </em>
            )}
          </button>
          <button className={page === "vault" ? "active" : ""} onClick={() => setPage("vault")}>
            <LockKeyhole size={19} /> <span>{t("Vault")}</span>
          </button>
          <button className={page === "storage" ? "active" : ""} onClick={() => setPage("storage")}>
            <Layers3 size={19} /> <span>{t("Storage")}</span>
          </button>
          <button className={page === "recovery" ? "active" : ""} onClick={() => setPage("recovery")}>
            <ArchiveRestore size={19} /> <span>{t("Recovery")}</span>
            {snapshot.recoveryIssues.some((item) => item.severity === "critical") && <em>!</em>}
          </button>
        </nav>
        <div className="sidebar-bottom">
          <button
            className={page === "settings" ? "active" : ""}
            onClick={() => setPage("settings")}
          >
            <Settings size={19} /> <span>{t("Settings")}</span>
          </button>
          <div className="privacy-note">
            <img src="./branding/pocketdock_badge_mark.png" alt="" />
            <div>
              <strong>{t("Local & private")}</strong>
              <span>{t("Nothing goes to the cloud")}</span>
            </div>
          </div>
          <div className="version">PocketDock {snapshot.version}</div>
        </div>
      </aside>

      <main>
        <header className="page-header">
          <button
            className="mobile-menu icon-button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            aria-label="Open navigation"
          >
            <Menu size={20} />
          </button>
          <div>
            <h1>{pageTitles[page].title}</h1>
            <p>{pageTitles[page].subtitle}</p>
          </div>
          <button
            className="command-trigger"
            onClick={() => setCommandOpen(true)}
            aria-label="Open quick switcher"
          >
            <Search size={15} />
            <span>Quick switcher</span>
            <kbd>Ctrl K</kbd>
          </button>
          <div
            className={`connection-pill ${primaryUsbDevice || snapshot.connection.running ? "online" : ""}`}
            title={
              primaryUsbDevice
                ? `${primaryUsbDevice.name} is physically connected over USB${primaryUsbDevice.dcimDetected ? " and its Camera Roll is ready" : "; Camera Roll access is not ready yet"}.`
                : undefined
            }
          >
            <span />
            {primaryUsbDevice
              ? `${primaryUsbDevice.name} detected`
              : snapshot.connection.running
                ? t("Ready to connect")
                : t("Offline")}
          </div>
        </header>

        <div className="page-content">
          {page === "music" && (
            <MusicLibraryPage
              items={snapshot.musicLibrary}
              phoneLibraries={snapshot.phoneMusicLibraries}
              customDirectories={snapshot.settings.customMusicDirectories}
              playerSummary={mediaPlayerSummary}
              onPreview={previewMedia}
              onOpenUsb={() => setPage("usb")}
              onRefresh={async () => {
                try {
                  setSnapshot(await api.refreshMusicLibrary());
                  notify("Local Windows music folders refreshed.", "info");
                } catch (error) {
                  notify(
                    error instanceof Error ? error.message : "The local music library could not be refreshed.",
                    "error"
                  );
                }
              }}
              onReveal={async (id) => {
                try {
                  await api.revealMusicFile(id);
                } catch (error) {
                  notify(
                    error instanceof Error ? error.message : "The music file could not be shown in Explorer.",
                    "error"
                  );
                }
              }}
              onAddDirectory={async () => {
                const next = await api.addMusicDirectory();
                if (next) {
                  setSnapshot(next);
                  notify("Music folder added and indexed.");
                } else {
                  notify("No music folder was added.", "info");
                }
              }}
              onRemoveDirectory={async (directory) => {
                setSnapshot(await api.removeMusicDirectory(directory));
                notify("Music folder removed from the index. Files on disk were not deleted.", "info");
              }}
            />
          )}
          {page === "home" && (
            <Dashboard
              snapshot={snapshot}
              qrCode={qrCode}
              totalMoved={totalMoved}
              storagePercent={storagePercent}
              onCopyLink={copyLink}
              onRotatePin={rotatePin}
              onRepairConnection={async () => {
                try {
                  notify(await api.configureFirewall(), "info");
                  await refresh();
                } catch (error) {
                  notify(
                    error instanceof Error
                      ? error.message
                      : "Windows access could not be repaired.",
                    "error"
                  );
                }
              }}
              onOpenFolder={() => void api.openDestination()}
              onShareFiles={shareFiles}
              onOpenUsb={() => setPage("usb")}
              onShowAll={() => setPage("transfers")}
              onReveal={revealTransfer}
              onPause={async (id) => setSnapshot(await api.pauseTransfer(id))}
              onResume={async (id) => setSnapshot(await api.resumeTransfer(id))}
              onCancel={async (id) => {
                const transfer = snapshot.activeTransfers.find((item) => item.id === id);
                if (!window.confirm(
                  `Cancel ${transfer?.fileName ? `“${transfer.fileName}”` : "this transfer"}? Its resumable staging data will be removed.`
                )) return;
                setSnapshot(await api.cancelTransfer(id));
                notify("Transfer cancelled.", "info");
              }}
            />
          )}
          {page === "transfers" && (
            <TransfersPage
              history={filteredHistory}
              allHistory={snapshot.history}
              search={search}
              filter={statusFilter}
              onSearch={setSearch}
              onFilter={setStatusFilter}
              onReveal={revealTransfer}
              onUpdate={async (id, patch) => {
                setSnapshot(await api.updateTransferMetadata(id, patch));
                notify("Transfer details saved.");
              }}
              onUpdateBulk={async (ids, patch) => {
                setSnapshot(await api.updateTransfersMetadata(ids, patch));
                notify(`${ids.length} transfer${ids.length === 1 ? "" : "s"} updated.`);
              }}
              onAddTag={async (ids, tag) => {
                setSnapshot(await api.addTagToTransfers(ids, tag));
                notify(`Tag added to ${ids.length} transfer${ids.length === 1 ? "" : "s"}.`);
              }}
              onShareSelected={async (ids, expiresMinutes) => {
                try {
                  setSnapshot(await api.shareTransfers(ids, expiresMinutes));
                  notify(`${ids.length} selected transfer${ids.length === 1 ? "" : "s"} ready for iPhone.`);
                  return true;
                } catch (error) {
                  notify(error instanceof Error ? error.message : "Selected files could not be shared.", "error");
                  return false;
                }
              }}
              onVaultSelected={async (ids) => {
                try {
                  setSnapshot(await api.vaultTransfers(ids));
                  notify(`${ids.length} selected transfer${ids.length === 1 ? "" : "s"} encrypted in Vault.`);
                  return true;
                } catch (error) {
                  notify(error instanceof Error ? error.message : "Unlock Vault before adding files.", "error");
                  return false;
                }
              }}
              onClear={async () => {
                setSnapshot(await api.clearHistory());
                notify("Transfer history cleared.", "info");
              }}
            />
          )}
          {page === "gallery" && (
            <GalleryPage
              history={snapshot.history}
              playerSummary={mediaPlayerSummary}
              onPreview={previewMedia}
              onReveal={revealTransfer}
            />
          )}
          {page === "share" && (
            <SharePage
              files={snapshot.sharedFiles}
              connected={snapshot.connection.connectedDevices}
              onAdd={shareFiles}
              onRemove={async (id) => {
                setSnapshot(await api.removeSharedFile(id));
                notify("File removed from your iPhone share list.", "info");
              }}
              onGoHome={() => setPage("home")}
              onDrop={async (files, expiresMinutes) => {
                setSnapshot(await api.shareDroppedFiles(files, expiresMinutes));
                notify(`${files.length} ${files.length === 1 ? "file" : "files"} ready for iPhone.`);
              }}
            />
          )}
          {page === "links" && (
            <PrivateLinksPage
              files={snapshot.sharedFiles}
              links={snapshot.privateShareLinks}
              onCreate={async (name, ids, hours, maximum) => {
                setSnapshot(await api.createPrivateShareLink(name, ids, hours, maximum));
                notify("Encrypted private link created.");
              }}
              onCopy={async (id) => {
                await api.copyPrivateShareLink(id);
                notify("Private link copied.");
              }}
              onQr={(id) => api.getPrivateShareQrCode(id)}
              onSaveQr={async (id) => notify(await api.savePrivateShareQrCode(id), "info")}
              onRevoke={async (id) => {
                setSnapshot(await api.revokePrivateShareLink(id));
                notify("Private link revoked.", "info");
              }}
              onAddFiles={shareFiles}
            />
          )}
          {page === "requests" && (
            <FileRequestsPage
              requests={snapshot.fileRequests}
              uploads={snapshot.fileRequestUploads}
              onCreate={async (details) => {
                setSnapshot(await api.createFileRequest(details));
                notify("Private file request created.");
              }}
              onCopy={async (id) => {
                await api.copyFileRequestLink(id);
                notify("File request link copied.");
              }}
              onQr={(id) => api.getFileRequestQrCode(id)}
              onSaveQr={async (id) => notify(await api.saveFileRequestQrCode(id), "info")}
              onRevoke={async (id) => {
                setSnapshot(await api.revokeFileRequest(id));
                notify("File request revoked.", "info");
              }}
              onApprove={async (id) => {
                setSnapshot(await api.approveFileRequestUpload(id));
                notify("Requested file approved and moved into your library.");
              }}
              onReject={async (id) => {
                setSnapshot(await api.rejectFileRequestUpload(id));
                notify("Requested file rejected.", "info");
              }}
            />
          )}
          {page === "drive" && (
            <DrivePage
              key={snapshot.settings.remoteBrowseRoot}
              settings={snapshot.settings}
              transport={snapshot.transportStatus}
              onUpdateSettings={updateSettings}
              onChooseRoot={async () => {
                const next = await api.chooseRemoteBrowseRoot();
                if (next) {
                  setSnapshot(next);
                  notify("PocketDock Drive root updated.");
                } else {
                  notify("Drive root was not changed.", "info");
                }
              }}
              onChanged={refresh}
            />
          )}
          {page === "sync" && (
            <SyncPage
              settings={snapshot.settings}
              profiles={snapshot.syncProfiles}
              watchFolders={snapshot.watchFolders}
              remote={snapshot.remoteStatus}
              onUpdateSettings={updateSettings}
              onAddProfile={async () => {
                const next = await api.addSyncProfile();
                if (next) {
                  setSnapshot(next);
                  notify("Sync profile added.");
                } else {
                  notify("Sync profile creation canceled. No folder was added.", "info");
                }
              }}
              onUpdateProfile={async (id, patch) =>
                setSnapshot(await api.updateSyncProfile(id, patch))
              }
              onRemoveProfile={async (id) =>
                setSnapshot(await api.removeSyncProfile(id))
              }
              onRunProfile={async (id) => {
                setSnapshot(await api.runSyncProfile(id));
                notify("Sync scan complete.");
              }}
              onAddWatchFolder={async () => {
                const next = await api.addWatchFolder();
                if (next) {
                  setSnapshot(next);
                  notify("Watch folder added.");
                } else {
                  notify("Watch folder selection canceled. Nothing was added.", "info");
                }
              }}
              onUpdateWatchFolder={async (id, patch) =>
                setSnapshot(await api.updateWatchFolder(id, patch))
              }
              onRemoveWatchFolder={async (id) =>
                setSnapshot(await api.removeWatchFolder(id))
              }
              onScanWatchFolders={async () => {
                setSnapshot(await api.scanWatchFolders());
                notify("Watch folders scanned.");
              }}
            />
          )}
          {page === "studio" && (
            <StudioPage
              packages={snapshot.producerPackages}
              onCreate={async (details) => {
                const next = await api.createProducerPackage(details);
                if (next) {
                  setSnapshot(next);
                  notify("Producer delivery packaged and shared.");
                  return true;
                }
                notify("Producer package canceled. Your delivery details were kept.", "info");
                return false;
              }}
            />
          )}
          {page === "clipboard" && (
            <ClipboardPage
              entries={snapshot.clipboardEntries}
              onCopy={async (id) => {
                await api.copyClipboardEntry(id);
                notify("Copied to Windows clipboard.");
              }}
              onSend={async (content) => {
                setSnapshot(await api.sendClipboardText(content));
                notify("Clipboard item shared.");
              }}
              onCapture={async () => {
                setSnapshot(await api.sendClipboardText());
                notify("Current Windows clipboard shared.");
              }}
              onClear={async () => {
                setSnapshot(await api.clearClipboard());
                notify("Shared clipboard cleared.", "info");
              }}
            />
          )}
          {page === "usb" && (
            <UsbPage
              devices={snapshot.usbDevices}
              importEnabled={snapshot.settings.allowUsbImport}
              onRefresh={async () => {
                const next = await api.refreshUsbDevices();
                setSnapshot(next);
                const recognized = next.usbDevices.filter((device) => device.driverDetected).length;
                const ready = next.usbDevices.filter((device) => device.dcimDetected).length;
                const message = recognized
                  ? `USB scan complete: ${recognized} iPhone connection${recognized === 1 ? "" : "s"} recognized · ${ready} Camera Roll${ready === 1 ? "" : "s"} ready.`
                  : "USB scan complete: no Apple device was detected.";
                notify(message, "info");
                return { message, tone: "info" };
              }}
              onImport={async (id) => {
                const response = await api.importUsbPhotos(id);
                setSnapshot(response.snapshot);
                const { imported, skipped, failed } = response.result;
                const message =
                  `${imported} new item${imported === 1 ? "" : "s"} imported` +
                  ` · ${skipped} already present · ${failed} failed.`;
                const tone = failed ? "error" : "success";
                notify(message, tone);
                return { message, tone };
              }}
              onListMusic={() => api.listUsbMusic()}
              onImportMusic={async (playlistId) => {
                const response = await api.importUsbMusic(playlistId);
                setSnapshot(response.snapshot);
                const { imported, skipped, failed, destination } = response.result;
                const message =
                  `${imported} song${imported === 1 ? "" : "s"} copied` +
                  ` · ${skipped} already present · ${failed} failed. Saved in ${destination}`;
                const tone = failed ? "error" : "success";
                notify(message, tone);
                return { message, tone };
              }}
              onOpenAppleDevices={async () => {
                const message = await api.openAppleDevices();
                notify(message, "info");
                return { message, tone: "info" };
              }}
            />
          )}
          {page === "vault" && (
            <VaultPage
              items={snapshot.vaultItems}
              unlocked={snapshot.vaultUnlocked}
              initialized={snapshot.vaultInitialized}
              onInitialize={async (passphrase) => {
                setSnapshot(await api.initializeVault(passphrase));
                notify("Encrypted vault initialized.");
              }}
              onUnlock={async (passphrase) => {
                setSnapshot(await api.unlockVault(passphrase));
                notify("Vault unlocked.");
              }}
              onLock={async () => {
                setSnapshot(await api.lockVault());
                notify("Vault locked.", "info");
              }}
              onAdd={async () => {
                const next = await api.addFilesToVault();
                if (next) {
                  setSnapshot(next);
                  notify("Files encrypted in the vault.");
                } else {
                  notify("No files were selected for the vault.", "info");
                }
              }}
              onExport={async (id) => {
                const exported = await api.exportVaultItem(id);
                notify(
                  exported ? "Vault item decrypted, verified, and shown in Explorer." : "Vault export canceled.",
                  exported ? "success" : "info"
                );
              }}
              onRemove={async (id) => {
                setSnapshot(await api.removeVaultItem(id));
                notify("Vault item permanently removed.", "info");
              }}
              onBackUp={async () => {
                const folder = await api.backUpVault();
                notify(
                  folder ? `Encrypted vault backup saved to ${folder}` : "Vault backup canceled.",
                  folder ? "success" : "info"
                );
              }}
              onRestoreBackup={async (passphrase) => {
                const result = await api.restoreVaultBackup(passphrase);
                if (!result) return;
                setSnapshot(result.snapshot);
                notify(`${result.restored} vault file${result.restored === 1 ? "" : "s"} restored.`);
              }}
            />
          )}
          {page === "storage" && (
            <StorageIntelligencePage
              groups={snapshot.duplicateGroups}
              onScan={async () => {
                setSnapshot(await api.refreshDuplicateGroups());
                notify("Duplicate scan complete.", "info");
              }}
              onTrash={async (ids) => {
                const result = await api.trashDuplicateTransfers(ids);
                setSnapshot(result.snapshot);
                if (result.failed.length) {
                  notify(
                    `${result.trashed} file${result.trashed === 1 ? "" : "s"} recycled · ${result.failed.length} could not be moved and remain in the library.`,
                    "error"
                  );
                } else {
                  notify(`${result.trashed} duplicate file${result.trashed === 1 ? "" : "s"} moved to the Recycle Bin.`);
                }
              }}
            />
          )}
          {page === "recovery" && (
            <RecoveryCenterPage
              issues={snapshot.recoveryIssues}
              snapshots={snapshot.backupSnapshots}
              service={snapshot.backgroundService}
              backupDirectory={snapshot.settings.backupDirectory}
              onChooseBackupDirectory={async () => {
                const next = await api.chooseBackupDirectory();
                if (!next) return;
                setSnapshot(next);
                notify("New restore points will be saved there. Older ones stay where they are.");
              }}
              onUseDefaultBackupDirectory={async () => {
                setSnapshot(await api.updateSettings({ backupDirectory: "" }));
                notify("New restore points will be saved on this PC.", "info");
              }}
              onScan={async () => {
                setSnapshot(await api.refreshRecoveryIssues());
                notify("Recovery scan complete.", "info");
              }}
              onResolve={async (id) => {
                setSnapshot(await api.resolveRecoveryIssue(id));
                notify("Recovery action completed.");
              }}
              onCreateSnapshot={async () => {
                try {
                  setSnapshot(await api.createBackupSnapshot());
                  notify("Verified restore point created.");
                } catch (error) {
                  notify(error instanceof Error ? error.message : "Restore point could not be created.", "error");
                }
              }}
              onRestoreSnapshot={async (id) => {
                try {
                  setSnapshot(await api.restoreBackupSnapshot(id));
                  notify("Restore completed in a new folder.");
                } catch (error) {
                  notify(error instanceof Error ? error.message : "Restore could not be completed.", "error");
                }
              }}
              onService={async (enabled) => {
                try {
                  setSnapshot(await api.setBackgroundService(enabled));
                  notify(enabled ? "Background service installed." : "Background service removed.");
                } catch (error) {
                  notify(error instanceof Error ? error.message : "Background service could not be changed.", "error");
                }
              }}
            />
          )}
          {page === "settings" && (
            <SettingsPage
              settings={snapshot.settings}
              connection={snapshot.connection}
              trustedDevices={snapshot.trustedDevices}
              rules={snapshot.automationRules}
              onChooseDestination={chooseDestination}
              onUpdate={updateSettings}
              onRotatePin={rotatePin}
              onOpenOnboarding={() => setOnboarding(true)}
              onRevokeDevice={async (id) => {
                setSnapshot(await api.revokeTrustedDevice(id));
                notify("Trusted device revoked.", "info");
              }}
              onUpdateDevicePermissions={async (id, permissions) => {
                setSnapshot(await api.updateTrustedDevicePermissions(id, permissions));
                notify("Device permissions updated.");
              }}
              onAddRule={async (rule) => {
                setSnapshot(await api.addAutomationRule(rule));
                notify("Automation rule added.");
              }}
              onRemoveRule={async (id) => {
                setSnapshot(await api.removeAutomationRule(id));
                notify("Automation rule removed.", "info");
              }}
              onInstallExplorer={async () => {
                const installed = await api.installExplorerIntegration();
                notify(installed ? "Explorer integration installed." : "Available in Windows builds.", "info");
              }}
              onConfigureFirewall={async () => notify(await api.configureFirewall(), "info")}
              onRunDiagnostics={() => api.runDiagnostics()}
              onExportDiagnostics={async () => notify(await api.exportDiagnostics(), "info")}
              onCheckUpdates={async () => notify(await api.checkForUpdates(), "info")}
            />
          )}
        </div>
        {mediaPlayerTracks.length > 0 && (
          <div className="media-player-dock">
            <AudioPreviewPlayer
              ref={mediaPlayerRef}
              className="pocketdock-media-player"
              tracks={mediaPlayerTracks}
              resolveSource={resolveMediaPlayerSource}
              persistenceKey="pocketdock:media-preview-player:v1"
              globalKeyboardShortcuts
              keyboardShortcutsEnabled={!commandOpen && !onboarding}
              emptyMessage="Choose Play on a Music Library or Gallery item to preview it."
              onStateChange={updateMediaPlayerSummary}
              onError={reportMediaPlayerError}
            />
          </div>
        )}
      </main>

      {sidebarOpen && <button className="sidebar-scrim" onClick={() => setSidebarOpen(false)} />}
      {commandOpen && (
        <CommandPalette
          onClose={() => setCommandOpen(false)}
          onNavigate={(nextPage) => {
            setPage(nextPage);
            setSidebarOpen(false);
          }}
          onShare={() => void shareFiles()}
          onOpenFolder={() => void api.openDestination()}
        />
      )}
      {onboarding && <Onboarding onDone={completeOnboarding} />}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.tone}`}>
            {toast.tone === "success" ? (
              <CheckCircle2 size={18} />
            ) : toast.tone === "error" ? (
              <Info size={18} />
            ) : (
              <Wifi size={18} />
            )}
            {toast.message}
          </div>
        ))}
      </div>
    </div>
    </LanguageProvider>
  );
}

