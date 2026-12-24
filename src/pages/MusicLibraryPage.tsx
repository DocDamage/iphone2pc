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

type MusicSourceFilter = "all" | "windows" | "iphone";
type MusicKindFilter =
  | "all"
  | "docroshi"
  | "phone-audio"
  | "phone-files"
  | "phone-collections"
  | "apple-music"
  | "windows-audio";
type MusicBrowserEntry =
  | {
      key: string;
      source: "windows";
      kind: "windows-audio";
      sortName: string;
      searchText: string;
      isDocRoshi: boolean;
      item: MusicLibraryItem;
    }
  | {
      key: string;
      source: "iphone";
      kind: "phone-file";
      sortName: string;
      searchText: string;
      library: PhoneMusicLibrary;
      file: PhoneDocumentFile;
    }
  | {
      key: string;
      source: "iphone";
      kind: "phone-collection";
      sortName: string;
      searchText: string;
      library: PhoneMusicLibrary;
      collection: PhoneMusicCollection;
    }
  | {
      key: string;
      source: "iphone";
      kind: "apple-music";
      sortName: string;
      searchText: string;
      library: PhoneMusicLibrary;
      track: PhoneMusicTrack;
      collectionNames: string[];
    };

// The library is intentionally expanded on load so every indexed song is immediately searchable
// and visible without another click. Rows use CSS content-visibility to keep long libraries smooth.
const MUSIC_LIBRARY_PAGE_SIZE = Number.MAX_SAFE_INTEGER;

export function MusicLibraryPage({
  items,
  phoneLibraries,
  customDirectories,
  playerSummary,
  onPreview,
  onRefresh,
  onReveal,
  onOpenUsb,
  onAddDirectory,
  onRemoveDirectory
}: {
  items: MusicLibraryItem[];
  phoneLibraries: PhoneMusicLibrary[];
  customDirectories: string[];
  playerSummary: MediaPlayerSummary;
  onPreview: (trackId: string, queueTrackIds: readonly string[], posterUrl?: string) => void;
  onRefresh: () => Promise<void>;
  onReveal: (id: string) => Promise<void>;
  onOpenUsb: () => void;
  onAddDirectory: () => Promise<void>;
  onRemoveDirectory: (directory: string) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<MusicSourceFilter>("all");
  const [kindFilter, setKindFilter] = useState<MusicKindFilter>("all");
  const [visibleLimit, setVisibleLimit] = useState(MUSIC_LIBRARY_PAGE_SIZE);
  const [refreshing, setRefreshing] = useState(false);
  const [directoryAction, setDirectoryAction] = useState<string | null>(null);
  const directoryActionInFlight = useRef(false);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const totalLocalSize = useMemo(
    () => items.reduce((sum, item) => sum + item.size, 0),
    [items]
  );
  const phoneFiles = useMemo(
    () => phoneLibraries.flatMap((library) => library.files),
    [phoneLibraries]
  );
  const phoneFileSize = useMemo(
    () => phoneFiles.reduce((sum, file) => sum + file.size, 0),
    [phoneFiles]
  );
  const phoneAudioCount = phoneFiles.filter((file) => file.isAudio).length;
  const phoneMusicCount = phoneLibraries.reduce((sum, library) => sum + library.music.length, 0);
  const phoneCollectionCount = phoneLibraries.reduce(
    (sum, library) => sum + getPhoneMusicCollections(library).length,
    0
  );
  const musicFolderCount = items.filter((item) => item.source === "Windows Music").length;
  const documentsFolderCount = items.filter((item) => item.source === "Windows Documents").length;
  const customFolderItemCount = items.filter((item) => item.source === "Windows Custom").length;
  const receivedFolderItemCount = items.filter((item) => item.source === "PocketDock Received").length;
  const docRoshiItemCount = items.filter((item) =>
    item.relativeFolder.toLocaleLowerCase().split(/[\\/]/).includes("docroshi beats")
  ).length;

  const allEntries = useMemo<MusicBrowserEntry[]>(() => {
    const entries: MusicBrowserEntry[] = [];
    for (const library of phoneLibraries) {
      const collections = getPhoneMusicCollections(library);
      const collectionNamesByTrack = new Map<string, string[]>();
      for (const collection of collections) {
        for (const trackId of getPhoneMusicCollectionTrackIds(collection)) {
          const names = collectionNamesByTrack.get(trackId) ?? [];
          names.push(collection.name);
          collectionNamesByTrack.set(trackId, names);
        }
      }
      for (const file of library.files) {
        entries.push({
          key: `phone-file:${library.deviceId}:${file.externalId}`,
          source: "iphone",
          kind: "phone-file",
          sortName: file.name,
          searchText: [
            file.name,
            file.relativePath,
            file.contentType,
            file.isAudio ? "audio" : "document",
            "phone files",
            "PocketDock Documents",
            library.deviceName
          ].filter(Boolean).join("\n").toLocaleLowerCase(),
          library,
          file
        });
      }
      for (const track of library.music) {
        const collectionNames = collectionNamesByTrack.get(track.externalId) ?? [];
        entries.push({
          key: `apple-music:${library.deviceId}:${track.externalId}`,
          source: "iphone",
          kind: "apple-music",
          sortName: track.title,
          searchText: [
            track.title,
            track.artist,
            track.album,
            track.genre,
            track.year,
            ...collectionNames,
            "Apple Music",
            "recovery status",
            library.deviceName
          ].filter((value) => value !== undefined && value !== null).join("\n").toLocaleLowerCase(),
          library,
          track,
          collectionNames
        });
      }
      const tracksById = new Map(library.music.map((track) => [track.externalId, track]));
      for (const collection of collections) {
        const collectionTrackNames = getPhoneMusicCollectionTrackIds(collection)
          .map((trackId) => tracksById.get(trackId)?.title)
          .filter((title): title is string => Boolean(title));
        entries.push({
          key: `phone-collection:${library.deviceId}:${collection.externalId}`,
          source: "iphone",
          kind: "phone-collection",
          sortName: collection.name,
          searchText: [
            collection.name,
            collection.kind,
            `${collection.itemCount} tracks`,
            ...collectionTrackNames,
            "playlist",
            "Music collection",
            library.deviceName
          ].filter(Boolean).join("\n").toLocaleLowerCase(),
          library,
          collection
        });
      }
    }
    for (const item of items) {
      const isDocRoshi = item.relativeFolder
        .toLocaleLowerCase()
        .split(/[\\/]/)
        .includes("docroshi beats");
      entries.push({
        key: `windows:${item.id}`,
        source: "windows",
        kind: "windows-audio",
        sortName: item.title || item.fileName,
        isDocRoshi,
        searchText: [
          item.title,
          item.artist,
          item.album,
          item.fileName,
          item.format,
          item.year,
          item.source,
          item.relativeFolder,
          "Windows PC"
        ].filter((value) => value !== undefined && value !== null).join("\n").toLocaleLowerCase(),
        item
      });
    }
    const priority = (entry: MusicBrowserEntry) => {
      if (entry.kind === "windows-audio" && entry.isDocRoshi) return 0;
      if (entry.kind === "phone-file") return entry.file.isAudio ? 1 : 2;
      if (entry.kind === "phone-collection") return 3;
      if (entry.kind === "apple-music") return 4;
      return 5;
    };
    return entries.sort(
      (left, right) =>
        priority(left) - priority(right) ||
        left.sortName.localeCompare(right.sortName, undefined, { sensitivity: "base" })
    );
  }, [items, phoneLibraries]);

  const filteredEntries = useMemo(
    () =>
      allEntries.filter((entry) => {
        const sourceMatches = sourceFilter === "all" || entry.source === sourceFilter;
        const kindMatches =
          kindFilter === "all" ||
          (kindFilter === "docroshi" && entry.kind === "windows-audio" && entry.isDocRoshi) ||
          (kindFilter === "phone-audio" && entry.kind === "phone-file" && Boolean(entry.file.isAudio)) ||
          (kindFilter === "phone-files" && entry.kind === "phone-file") ||
          (kindFilter === "phone-collections" && entry.kind === "phone-collection") ||
          (kindFilter === "apple-music" && entry.kind === "apple-music") ||
          (kindFilter === "windows-audio" && entry.kind === "windows-audio");
        return sourceMatches && kindMatches && (!normalizedQuery || entry.searchText.includes(normalizedQuery));
      }),
    [allEntries, kindFilter, normalizedQuery, sourceFilter]
  );
  const previewQueueTrackIds = useMemo(
    () => filteredEntries.flatMap((entry) =>
      entry.kind === "windows-audio" ? [musicPlayerId(entry.item.id)] : []
    ),
    [filteredEntries]
  );
  const visibleEntries = filteredEntries.slice(0, visibleLimit);

  useEffect(() => {
    setVisibleLimit(MUSIC_LIBRARY_PAGE_SIZE);
  }, [kindFilter, normalizedQuery, sourceFilter]);

  const refreshLibrary = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const runDirectoryAction = async (key: string, action: () => Promise<void>) => {
    if (directoryActionInFlight.current) return;
    directoryActionInFlight.current = true;
    setDirectoryAction(key);
    try {
      await action();
    } finally {
      directoryActionInFlight.current = false;
      setDirectoryAction(null);
    }
  };

  const authorizationLabel = (library: PhoneMusicLibrary) => {
    const labels: Record<PhoneMusicLibrary["authorization"], string> = {
      authorized: "Music access authorized",
      denied: "Music access denied",
      restricted: "Music access restricted",
      "not-determined": "Music access not requested"
    };
    return labels[library.authorization];
  };

  return (
    <section className="music-library-page" aria-label="Windows and cached iPhone music library">
      <div className="card music-library-overview">
        <div className="music-library-orb"><Music2 size={30} /></div>
        <div className="music-library-intro">
          <span className="eyebrow">Windows library + complete cached phone inventory</span>
          <h2>Your music and PocketDock phone files</h2>
          <p>
            Browse revealable Windows audio, transferable originals in PocketDock Documents,
            and the full iPhone Music inventory. Native PocketDock automatically recovers every
            eligible local, unprotected playlist track and reports the rest by name.
          </p>
          <div className="music-source-chips">
            <span className="music-source-chip"><FolderOpen size={14} /> Windows Music · {musicFolderCount}</span>
            <span className="music-source-chip"><FolderOpen size={14} /> Windows Documents · {documentsFolderCount}</span>
            <span className="music-source-chip phone"><ArrowDownToLine size={14} /> PocketDock Received · {receivedFolderItemCount}</span>
            <span className="music-source-chip phone"><Music2 size={14} /> DocRoshi Beats · {docRoshiItemCount}</span>
            <span className="music-source-chip"><FolderOpen size={14} /> Custom folders · {customFolderItemCount}</span>
            <span className="music-source-chip phone"><Smartphone size={14} /> Phone files · {phoneFiles.length}</span>
            <span className="music-source-chip metadata"><Layers3 size={14} /> Phone playlists · {phoneCollectionCount}</span>
            <span className="music-source-chip metadata"><Music2 size={14} /> Music tracks · {phoneMusicCount}</span>
          </div>
          <span className="music-source-note">
            <Info size={13} /> Phone inventory comes from the native PocketDock app—not from USB—and is cached for the next Windows launch.
          </span>
        </div>
        <button
          className="secondary-button music-refresh-button"
          disabled={refreshing}
          onClick={() => void refreshLibrary()}
        >
          <RefreshCw className={refreshing ? "spinning" : ""} size={16} />
          {refreshing ? "Refreshing…" : "Refresh PC folders"}
        </button>
        <div className="music-library-stats" aria-label="Music and phone file summary">
          <div className="phone-priority"><strong>{phoneAudioCount.toLocaleString()}</strong><span>Transferable phone audio files</span></div>
          <div><strong>{phoneFiles.length.toLocaleString()}</strong><span>All phone files · {formatBytes(phoneFileSize)}</span></div>
          <div><strong>{(phoneMusicCount + phoneCollectionCount).toLocaleString()}</strong><span>Music recovery inventory · {phoneMusicCount} tracks · {phoneCollectionCount} playlists</span></div>
          <div><strong>{items.length.toLocaleString()}</strong><span>Windows audio · {formatBytes(totalLocalSize)}</span></div>
        </div>
      </div>

      <section className="card music-folder-manager">
        <div className="card-heading compact">
          <div>
            <span className="eyebrow">Folders indexed automatically</span>
            <h3>Windows music locations</h3>
            <p>Music and Documents are always included. Add any other folder that contains your songs, beats, or project audio.</p>
          </div>
          <button
            className="primary-button"
            disabled={Boolean(directoryAction)}
            onClick={() => void runDirectoryAction("add", onAddDirectory)}
          >
            {directoryAction === "add" ? <RefreshCw className="spin" size={15} /> : <FolderPlus size={15} />} Add music folder
          </button>
        </div>
        <div className="music-folder-list">
          <div className="music-folder-row built-in">
            <FolderOpen size={17} />
            <span><strong>Windows Music</strong><small>Built in · {musicFolderCount.toLocaleString()} indexed audio files</small></span>
          </div>
          <div className="music-folder-row built-in">
            <FolderOpen size={17} />
            <span><strong>Windows Documents</strong><small>Built in · {documentsFolderCount.toLocaleString()} indexed audio files</small></span>
          </div>
          <div className="music-folder-row built-in">
            <ArrowDownToLine size={17} />
            <span><strong>PocketDock Received</strong><small>Built in · {receivedFolderItemCount.toLocaleString()} recovered and transferred audio files</small></span>
          </div>
          {customDirectories.map((directory) => (
            <div className="music-folder-row" key={directory}>
              <FolderOpen size={17} />
              <span><strong title={directory}>{directory.split(/[\\/]/).filter(Boolean).at(-1) || directory}</strong><small title={directory}>{directory}</small></span>
              <button
                className="icon-button small"
                disabled={Boolean(directoryAction)}
                title="Remove from music index"
                aria-label={`Remove ${directory} from the music index`}
                onClick={() => {
                  if (!window.confirm(`Stop indexing “${directory}”? Audio files on disk will not be deleted.`)) return;
                  void runDirectoryAction(`remove:${directory}`, () => onRemoveDirectory(directory));
                }}
              >
                {directoryAction === `remove:${directory}`
                  ? <RefreshCw className="spin" size={15} />
                  : <Trash2 size={15} />}
              </button>
            </div>
          ))}
          {!customDirectories.length && (
            <p className="settings-empty">
              {docRoshiItemCount > 0
                ? `DocRoshi Beats is already indexed automatically from PocketDock Received (${docRoshiItemCount.toLocaleString()} tracks).`
                : "No extra music folders yet. Add another folder if you keep music outside the automatic locations."}
            </p>
          )}
        </div>
      </section>

      <div className="card phone-inventory-panel">
        <div className="phone-inventory-instruction">
          <div className="phone-inventory-icon"><Send size={23} /></div>
          <div>
            <span className="eyebrow">Phone recovery · original audio</span>
            <h2>Recover the complete iPhone playlist</h2>
            <p>
              Native PocketDock checks the whole <strong>DocRoshi Beats</strong> playlist first,
              stages every local unprotected track iOS makes available, and sends the recovered
              audio through the encrypted queue. Cloud-only, protected, or unavailable items stay
              visible with their reason instead of silently disappearing.
            </p>
          </div>
          <button className="secondary-button" onClick={onOpenUsb}>
            <Usb size={16} /> Cable device tools
          </button>
        </div>
        <p className="phone-usb-note">
          Cable tools only show content Windows or Apple Devices exposes; iOS does not expose the
          Music-app container as a USB file folder.
        </p>

        {phoneLibraries.length === 0 ? (
          <div className="phone-inventory-empty">
            <Smartphone size={22} />
            <div>
              <strong>No cached iPhone inventory yet</strong>
              <span>
                Connect the native PocketDock iPhone app to this PC. A fresh inventory arrives
                with that connection and remains available at future Windows launches.
              </span>
            </div>
          </div>
        ) : (
          <div className="phone-device-list">
            {phoneLibraries.map((library) => {
              const audioFiles = library.files.filter((file) => file.isAudio).length;
              return (
                <article className={`phone-device-inventory ${library.stale ? "stale" : "fresh"}`} key={library.deviceId}>
                  <div className="phone-device-mark"><Smartphone size={20} /></div>
                  <div className="phone-device-copy">
                    <strong>{library.deviceName}</strong>
                    <span title={new Date(library.receivedAt).toLocaleString()}>
                      Last synced {formatDate(library.receivedAt)} · generated on phone {formatDate(library.generatedAt)}
                    </span>
                  </div>
                  <div className="phone-device-badges">
                    <span className={library.stale ? "warning" : "success"}>
                      {library.stale ? <Clock3 size={12} /> : <Check size={12} />}
                      {library.stale ? "Stale cache" : "Fresh cache"}
                    </span>
                    <span className={library.complete ? "success" : "warning"}>
                      {library.complete ? <Check size={12} /> : <AlertTriangle size={12} />}
                      {library.complete ? "Complete" : "Partial"}
                    </span>
                    <span className={library.authorization === "authorized" ? "success" : "neutral"}>
                      {authorizationLabel(library)}
                    </span>
                  </div>
                  <div className="phone-device-counts">
                    <span><strong>{audioFiles.toLocaleString()}</strong> audio files</span>
                    <span><strong>{library.files.length.toLocaleString()}</strong> all files</span>
                    <span><strong>{library.music.length.toLocaleString()}</strong> recovery rows</span>
                    <span><strong>{getPhoneMusicCollections(library).length.toLocaleString()}</strong> playlists</span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <div className="card music-library-browser">
        <div className="music-library-toolbar">
          <div>
            <span className="eyebrow">All indexed sources</span>
            <h2>Music and phone files</h2>
            <p>
              Showing {visibleEntries.length.toLocaleString()} of {filteredEntries.length.toLocaleString()} matching entries
              {filteredEntries.length !== allEntries.length ? ` · ${allEntries.length.toLocaleString()} total` : ""}
            </p>
          </div>
          <label className="music-search-box">
            <Search size={17} />
            <input
              type="search"
              value={query}
              placeholder="Search title, artist, file, folder, or device…"
              aria-label="Search music and phone files"
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear library search"
                title="Clear search"
                onClick={() => setQuery("")}
              >
                <X size={15} />
              </button>
            )}
          </label>
        </div>
        <div className="music-library-filters">
          <label>
            <span>Source</span>
            <select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value as MusicSourceFilter)}>
              <option value="all">All sources</option>
              <option value="windows">Windows PC</option>
              <option value="iphone">iPhone inventory</option>
            </select>
          </label>
          <label>
            <span>Kind</span>
            <select value={kindFilter} onChange={(event) => setKindFilter(event.target.value as MusicKindFilter)}>
              <option value="all">All items</option>
              <option value="docroshi">DocRoshi Beats</option>
              <option value="phone-audio">Phone audio files</option>
              <option value="phone-files">All phone files</option>
              <option value="phone-collections">Phone playlists</option>
              <option value="apple-music">Music-app tracks &amp; recovery</option>
              <option value="windows-audio">Windows audio</option>
            </select>
          </label>
          {(sourceFilter !== "all" || kindFilter !== "all" || query) && (
            <button
              className="text-button"
              onClick={() => {
                setSourceFilter("all");
                setKindFilter("all");
                setQuery("");
              }}
            >
              <RotateCcw size={14} /> Clear filters
            </button>
          )}
        </div>

        {allEntries.length === 0 ? (
          <EmptyState icon={<Music2 size={24} />} title="No music or phone inventory found yet">
            Add audio to Windows Music or Documents, or connect native PocketDock on the iPhone
            to send a phone inventory. USB does not expose the iPhone Music-app container.
          </EmptyState>
        ) : filteredEntries.length === 0 ? (
          <EmptyState icon={<Search size={24} />} title="No matching entries">
            Try another search or clear the source and kind filters.
          </EmptyState>
        ) : (
          <>
            <div className="music-track-heading" aria-hidden="true">
              <span>Item</span>
              <span>Source and details</span>
              <span>Duration</span>
              <span>Size</span>
              <span>Actions</span>
            </div>
            <VirtualList
              className="music-track-list"
              items={filteredEntries}
              itemHeight={84}
              maxHeight={640}
              getKey={(entry) => entry.key}
              renderItem={(entry) => {
                if (entry.kind === "windows-audio") {
                  const item = entry.item;
                  const playerTrackId = musicPlayerId(item.id);
                  const isActivePreview = playerSummary.currentTrackId === playerTrackId;
                  const isPreviewLoading = isActivePreview && playerSummary.status === "loading";
                  const isPreviewPlaying = isActivePreview && playerSummary.isPlaying;
                  const isPreviewError = isActivePreview && (
                    playerSummary.status === "error" || playerSummary.status === "unavailable"
                  );
                  const displayTitle = item.title.trim() || item.fileName.replace(/\.[^.]+$/, "");
                  const albumDetails = [
                    item.album?.trim() || "Unknown album",
                    item.trackNumber ? `Track ${item.trackNumber}` : undefined,
                    item.year ? String(item.year) : undefined
                  ].filter(Boolean).join(" · ");
                  return (
                    <article
                      className={`music-track-row windows-audio ${isActivePreview ? "active-preview" : ""}`}
                      key={entry.key}
                    >
                      <div className="music-track-icon"><Music2 size={20} /></div>
                      <div className="music-track-identity">
                        <strong title={displayTitle}>{displayTitle}</strong>
                        <span title={item.artist?.trim() || "Unknown artist"}>{item.artist?.trim() || "Unknown artist"}</span>
                        <small title={albumDetails}>{albumDetails}</small>
                      </div>
                      <div className="music-track-file">
                        <strong title={item.fileName}>{item.fileName}</strong>
                        <span className="music-track-location" title={item.relativeFolder}>
                          <em>{item.source}</em>
                          {item.relativeFolder ? item.relativeFolder : "Folder root"}
                        </span>
                        <small>{item.format.toLocaleUpperCase()} · Updated {formatDate(item.modifiedAt)}</small>
                      </div>
                      <span className="music-track-duration">{formatDuration(item.durationSeconds)}</span>
                      <span className="music-track-size">{formatBytes(item.size)}</span>
                      <div className="music-track-actions">
                        <button
                          className={`icon-button small music-preview-button ${isActivePreview ? "active" : ""} ${isPreviewError ? "error" : ""}`}
                          aria-label={
                            isPreviewPlaying
                              ? `Pause ${displayTitle}`
                              : isPreviewLoading
                                ? `Cancel loading ${displayTitle}`
                                : isPreviewError
                                  ? `Retry ${displayTitle}`
                                  : `Play preview of ${displayTitle}`
                          }
                          aria-pressed={isPreviewPlaying}
                          title={isPreviewPlaying ? "Pause preview" : isPreviewError ? "Retry preview" : "Play preview"}
                          onClick={() => onPreview(playerTrackId, previewQueueTrackIds)}
                        >
                          {isPreviewLoading
                            ? <RefreshCw className="spin" size={16} />
                            : isPreviewPlaying
                              ? <Pause size={16} fill="currentColor" />
                              : isPreviewError
                                ? <AlertTriangle size={16} />
                                : <Play size={16} fill="currentColor" />}
                        </button>
                        <button
                          className="icon-button small music-reveal-button"
                          aria-label={`Show ${item.fileName} in Explorer`}
                          title="Show in Explorer"
                          onClick={() => void onReveal(item.id)}
                        >
                          <FolderOpen size={17} />
                        </button>
                      </div>
                    </article>
                  );
                }

                if (entry.kind === "phone-file") {
                  const { file, library } = entry;
                  return (
                    <article className={`music-track-row phone-file ${file.isAudio ? "audio" : "document"}`} key={entry.key}>
                      <div className="music-track-icon">{fileIcon(file.name, 20)}</div>
                      <div className="music-track-identity">
                        <strong title={file.name}>{file.name}</strong>
                        <span>{file.isAudio ? "Audio file · transferable original" : "PocketDock Documents file"}</span>
                        <small title={file.relativePath}>{file.relativePath || "Documents root"}</small>
                      </div>
                      <div className="music-track-file">
                        <strong>{library.deviceName}</strong>
                        <span className="music-track-location"><em>Phone files</em> PocketDock Documents</span>
                        <small>{file.contentType || "File"} · Updated {formatDate(file.modifiedAt)}</small>
                      </div>
                      <span className="music-track-duration">—</span>
                      <span className="music-track-size">{formatBytes(file.size)}</span>
                      <span className="music-access-badge transferable" title="Use Send or Send all audio files to PC in PocketDock on the iPhone">
                        <Send size={12} /> Send on iPhone
                      </span>
                    </article>
                  );
                }

                if (entry.kind === "phone-collection") {
                  const { collection, library } = entry;
                  return (
                    <article className="music-track-row phone-collection" key={entry.key}>
                      <div className="music-track-icon"><Layers3 size={20} /></div>
                      <div className="music-track-identity">
                        <strong title={collection.name}>{collection.name || "Untitled playlist"}</strong>
                        <span>{collection.kind === "playlist" ? "Playlist" : collection.kind}</span>
                        <small>{collection.itemCount.toLocaleString()} track{collection.itemCount === 1 ? "" : "s"}</small>
                      </div>
                      <div className="music-track-file">
                        <strong>{library.deviceName}</strong>
                        <span className="music-track-location"><em>Music app</em> Playlist recovery source</span>
                        <small>PocketDock checks every member of this playlist on the iPhone.</small>
                      </div>
                      <span className="music-track-duration">—</span>
                      <span className="music-track-size">{collection.itemCount.toLocaleString()}</span>
                      <span className="music-access-badge metadata" title="The native iPhone app checks every playlist member for local unprotected audio">
                        <Layers3 size={12} /> Full playlist
                      </span>
                    </article>
                  );
                }

                const { track, library, collectionNames } = entry;
                const trackDetails = [
                  track.album?.trim() || "Unknown album",
                  track.disc ? `Disc ${track.disc}` : undefined,
                  track.track ? `Track ${track.track}` : undefined,
                  track.year ? String(track.year) : undefined
                ].filter(Boolean).join(" · ");
                return (
                  <article className="music-track-row apple-music" key={entry.key}>
                    <div className="music-track-icon"><Music2 size={20} /></div>
                    <div className="music-track-identity">
                      <strong title={track.title}>{track.title || "Untitled track"}</strong>
                      <span title={track.artist || "Unknown artist"}>{track.artist || "Unknown artist"}</span>
                      <small title={trackDetails}>{trackDetails}</small>
                    </div>
                    <div className="music-track-file">
                      <strong>{library.deviceName}</strong>
                      <span className="music-track-location"><em>Music app</em> Recovery checked on iPhone</span>
                      <small>
                        {track.genre || "No genre"}
                        {track.isDownloaded ? " · Downloaded in Music app" : ""}
                        {collectionNames.length ? ` · ${collectionNames.join(" · ")}` : ""}
                      </small>
                    </div>
                    <span className="music-track-duration">{formatDuration(track.duration)}</span>
                    <span className="music-track-size">—</span>
                    <span className="music-access-badge metadata" title="Eligible local, unprotected audio is recovered automatically by native PocketDock; unavailable items remain metadata rows">
                      <Info size={12} /> Recovery status on iPhone
                    </span>
                  </article>
                );
              }}
            />
            {false && visibleEntries.length < filteredEntries.length && (
              <div className="music-show-more">
                <span>
                  {visibleEntries.length.toLocaleString()} shown · {(filteredEntries.length - visibleEntries.length).toLocaleString()} remaining
                </span>
                <button
                  className="secondary-button"
                  onClick={() => setVisibleLimit((limit) => limit + MUSIC_LIBRARY_PAGE_SIZE)}
                >
                  <Plus size={15} /> Show up to {Math.min(MUSIC_LIBRARY_PAGE_SIZE, filteredEntries.length - visibleEntries.length).toLocaleString()} more
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

