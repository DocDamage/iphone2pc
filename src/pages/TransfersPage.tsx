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
  TransferMetadataDialog,
  TransferRow,
  transferPlayerId,
  type ActionStatus,
  type HistoryFilter,
  type MediaPlayerSummary,
  type Page,
  type Toast
} from "./shared";

export function TransfersPage({
  history,
  allHistory,
  search,
  filter,
  onSearch,
  onFilter,
  onReveal,
  onUpdate,
  onUpdateBulk,
  onAddTag,
  onShareSelected,
  onVaultSelected,
  onClear
}: {
  history: TransferRecord[];
  allHistory: TransferRecord[];
  search: string;
  filter: HistoryFilter;
  onSearch: (value: string) => void;
  onFilter: (value: HistoryFilter) => void;
  onReveal: (id: string) => void;
  onUpdate: (id: string, patch: TransferMetadataPatch) => Promise<void>;
  onUpdateBulk: (ids: string[], patch: TransferMetadataPatch) => Promise<void>;
  onAddTag: (ids: string[], tag: string) => Promise<void>;
  onShareSelected: (ids: string[], expiresMinutes: number) => Promise<boolean>;
  onVaultSelected: (ids: string[]) => Promise<boolean>;
  onClear: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState<TransferRecord | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkTag, setBulkTag] = useState("");
  const [shareExpiry, setShareExpiry] = useState(1_440);
  const [transferAction, setTransferAction] = useState<string | null>(null);
  const transferActionInFlight = useRef(false);
  const now = Date.now();
  const recent = allHistory.filter(
    (item) => new Date(item.createdAt).getTime() >= now - 7 * 24 * 60 * 60 * 1_000
  );
  const finished = allHistory.filter((item) => item.status !== "active");
  const successRate = finished.length
    ? Math.round(
        (finished.filter((item) => item.status === "completed").length / finished.length) * 100
      )
    : 100;
  const today = allHistory.filter(
    (item) => new Date(item.createdAt).toDateString() === new Date().toDateString()
  ).length;
  const selected = allHistory.filter((item) => selectedIds.has(item.id));
  const selectedAvailable = selected.filter((item) => item.savedPath);
  const allVisibleSelected =
    history.length > 0 && history.every((item) => selectedIds.has(item.id));

  useEffect(() => {
    const valid = new Set(allHistory.map((item) => item.id));
    setSelectedIds((current) => new Set([...current].filter((id) => valid.has(id))));
  }, [allHistory]);

  const selectedArray = [...selectedIds];
  const clearSelection = () => setSelectedIds(new Set());

  const runTransferAction = async (key: string, action: () => Promise<void>) => {
    if (transferActionInFlight.current) return;
    transferActionInFlight.current = true;
    setTransferAction(key);
    try {
      await action();
    } finally {
      transferActionInFlight.current = false;
      setTransferAction(null);
    }
  };

  return (
    <>
      <div className="library-insights" aria-label="Transfer library insights">
        <div className="card">
          <TrendingUp size={18} />
          <span><strong>{formatBytes(recent.reduce((sum, item) => sum + item.size, 0))}</strong><small>Moved in 7 days</small></span>
        </div>
        <div className="card">
          <Activity size={18} />
          <span><strong>{today}</strong><small>Transfers today</small></span>
        </div>
        <div className="card">
          <CheckCircle2 size={18} />
          <span><strong>{successRate}%</strong><small>Completion rate</small></span>
        </div>
        <div className="card">
          <Star size={18} />
          <span><strong>{allHistory.filter((item) => item.favorite).length}</strong><small>Starred items</small></span>
        </div>
      </div>
      <section className="card transfers-page">
        <div className="collection-tabs" aria-label="Smart transfer collections">
          {([
            ["all", "Everything"],
            ["favorite", "Starred"],
            ["recent", "Last 7 days"],
            ["large", "Large files"],
            ["music", "Music"],
            ["photos", "Photos"]
          ] as const).map(([value, label]) => (
            <button
              key={value}
              className={filter === value ? "active" : ""}
              onClick={() => onFilter(value)}
            >
              {value === "favorite" ? <Star size={14} /> : value === "music" ? <Music2 size={14} /> : value === "photos" ? <FileImage size={14} /> : <Sparkles size={14} />}
              {t(label)}
            </button>
          ))}
        </div>
        <div className="toolbar">
        <div className="search-box">
          <Search size={18} />
          <input
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder={t("Search files, devices, tags, or notes")}
            aria-label={t("Search transfers")}
          />
          {search && (
            <button onClick={() => onSearch("")} aria-label={t("Clear search")}>
              <X size={16} />
            </button>
          )}
        </div>
        <select
          className="status-filter-select"
          value={["completed", "failed", "cancelled"].includes(filter) ? filter : "collections"}
          aria-label="Filter transfer status"
          onChange={(event) =>
            onFilter(
              event.target.value === "collections"
                ? "all"
                : event.target.value as TransferStatus
            )
          }
        >
          <option value="collections">{t("Any status")}</option>
          <option value="completed">{t("Completed")}</option>
          <option value="failed">{t("Failed")}</option>
          <option value="cancelled">{t("Cancelled")}</option>
        </select>
        <button
          className="secondary-button danger"
          onClick={() => {
            if (!window.confirm(
              `Clear all ${allHistory.length} transfer histor${allHistory.length === 1 ? "y entry" : "y entries"}? This removes PocketDock's records, but does not delete the files.`
            )) return;
            void runTransferAction("clear", onClear);
          }}
          disabled={!allHistory.length || Boolean(transferAction)}
        >
          {transferAction === "clear" ? <RefreshCw className="spin" size={16} /> : <Trash2 size={16} />} {transferAction === "clear" ? "Clearing…" : t("Clear history")}
        </button>
        </div>
        {selected.length > 0 && (
          <div className="bulk-action-bar" aria-label="Selected transfer actions">
            <div className="bulk-count">
              <CheckCircle2 size={16} />
              <strong>{selected.length} selected</strong>
              <span>{selectedAvailable.length} available on disk</span>
            </div>
            <button
              className="secondary-button"
              disabled={Boolean(transferAction)}
              onClick={() => void runTransferAction(
                "bulk:favorite",
                () => onUpdateBulk(selectedArray, { favorite: true })
              )}
            >
              {transferAction === "bulk:favorite" ? <RefreshCw className="spin" size={15} /> : <Star size={15} />} Star
            </button>
            <div className="bulk-tag-control">
              <input
                value={bulkTag}
                disabled={Boolean(transferAction)}
                maxLength={32}
                placeholder="Add tag"
                aria-label="Tag selected transfers"
                onChange={(event) => setBulkTag(event.target.value)}
              />
              <button
                className="secondary-button"
                disabled={!bulkTag.trim() || Boolean(transferAction)}
                onClick={() => void runTransferAction("bulk:tag", async () => {
                  await onAddTag(selectedArray, bulkTag.trim());
                  setBulkTag("");
                })}
              >
                {transferAction === "bulk:tag" ? <RefreshCw className="spin" size={15} /> : <Tag size={15} />} Apply
              </button>
            </div>
            <select
              value={shareExpiry}
              disabled={Boolean(transferAction)}
              aria-label="Selected file availability"
              onChange={(event) => setShareExpiry(Number(event.target.value))}
            >
              <option value="0">Share indefinitely</option>
              <option value="60">Share for 1 hour</option>
              <option value="1440">Share for 1 day</option>
              <option value="10080">Share for 1 week</option>
              <option value="43200">Share for 30 days</option>
            </select>
            <button
              className="primary-button"
              disabled={!selectedAvailable.length || Boolean(transferAction)}
              onClick={() => void runTransferAction("bulk:share", async () => {
                if (await onShareSelected(selectedArray, shareExpiry)) clearSelection();
              })}
            >
              {transferAction === "bulk:share" ? <RefreshCw className="spin" size={15} /> : <Send size={15} />} Send to iPhone
            </button>
            <button
              className="secondary-button"
              disabled={!selectedAvailable.length || Boolean(transferAction)}
              onClick={() => void runTransferAction("bulk:vault", async () => {
                if (await onVaultSelected(selectedArray)) clearSelection();
              })}
            >
              {transferAction === "bulk:vault" ? <RefreshCw className="spin" size={15} /> : <LockKeyhole size={15} />} Add to Vault
            </button>
            <button className="icon-button small" disabled={Boolean(transferAction)} onClick={clearSelection} title="Clear selection">
              <X size={16} />
            </button>
          </div>
        )}
        <div className="transfer-table-heading">
          <input
            type="checkbox"
            checked={allVisibleSelected}
            disabled={Boolean(transferAction)}
            aria-label="Select all visible transfers"
            onChange={(event) => {
              setSelectedIds((current) => {
                const next = new Set(current);
                for (const item of history) {
                  if (event.target.checked) next.add(item.id);
                  else next.delete(item.id);
                }
                return next;
              });
            }}
          />
          <span>File</span><span>Direction</span><span>When</span><span>Status</span><span>Actions</span>
        </div>
        <div className="transfer-list full">
          {history.length ? (
            history.map((item) => (
              <TransferRow
                transfer={item}
                key={item.id}
                onReveal={onReveal}
                onToggleFavorite={(transfer) =>
                  void runTransferAction(
                    `favorite:${transfer.id}`,
                    () => onUpdate(transfer.id, { favorite: !transfer.favorite })
                  )
                }
                onEdit={setEditing}
                actionsDisabled={Boolean(transferAction)}
                selected={selectedIds.has(item.id)}
                onSelect={(transfer, checked) => {
                  setSelectedIds((current) => {
                    const next = new Set(current);
                    if (checked) next.add(transfer.id);
                    else next.delete(transfer.id);
                    return next;
                  });
                }}
                detailed
              />
            ))
          ) : (
            <EmptyState icon={<Search size={24} />} title="Nothing matches">
              Try another search or transfer a file from your iPhone.
            </EmptyState>
          )}
        </div>
      </section>
      {editing && (
        <TransferMetadataDialog
          transfer={editing}
          onClose={() => setEditing(null)}
          saving={Boolean(transferAction)}
          onSave={(patch) => runTransferAction(`metadata:${editing.id}`, async () => {
            await onUpdate(editing.id, patch);
            setEditing(null);
          })}
        />
      )}
    </>
  );
}

