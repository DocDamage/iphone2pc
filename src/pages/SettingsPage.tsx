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

export function SettingsPage({
  settings,
  connection,
  trustedDevices,
  rules,
  onChooseDestination,
  onUpdate,
  onRotatePin,
  onOpenOnboarding,
  onRevokeDevice,
  onUpdateDevicePermissions,
  onAddRule,
  onRemoveRule,
  onInstallExplorer,
  onConfigureFirewall,
  onRunDiagnostics,
  onExportDiagnostics,
  onCheckUpdates
}: {
  settings: AppSettings;
  connection: AppSnapshot["connection"];
  trustedDevices: TrustedDevice[];
  rules: AutomationRule[];
  onChooseDestination: () => void;
  onUpdate: (patch: Partial<AppSettings>, message?: string) => void;
  onRotatePin: () => void;
  onOpenOnboarding: () => void;
  onRevokeDevice: (id: string) => Promise<void>;
  onUpdateDevicePermissions: (id: string, permissions: DevicePermissions) => Promise<void>;
  onAddRule: (rule: Omit<AutomationRule, "id">) => Promise<void>;
  onRemoveRule: (id: string) => Promise<void>;
  onInstallExplorer: () => void;
  onConfigureFirewall: () => void;
  onRunDiagnostics: () => Promise<DiagnosticReport>;
  onExportDiagnostics: () => void;
  onCheckUpdates: () => void;
}) {
  const [deviceName, setDeviceName] = useState(settings.deviceName);
  const [port, setPort] = useState(settings.port.toString());
  const [ruleExtension, setRuleExtension] = useState("");
  const [ruleFolder, setRuleFolder] = useState("");
  const [ruleAction, setRuleAction] = useState<NonNullable<AutomationRule["action"]>>("move");
  const [diagnostics, setDiagnostics] = useState<DiagnosticReport | null>(null);
  const [diagnosticsRunning, setDiagnosticsRunning] = useState(false);
  const [diagnosticsError, setDiagnosticsError] = useState<string | null>(null);
  const [settingsAction, setSettingsAction] = useState<string | null>(null);
  const settingsActionInFlight = useRef(false);
  const t = (value: string) => translate(value, settings.language);

  useEffect(() => {
    setDeviceName(settings.deviceName);
    setPort(settings.port.toString());
  }, [settings.deviceName, settings.port]);

  const runHealthCheck = async () => {
    setDiagnosticsRunning(true);
    setDiagnosticsError(null);
    try {
      setDiagnostics(await onRunDiagnostics());
    } catch (error) {
      setDiagnostics(null);
      setDiagnosticsError(messageFromError(error, "System diagnostics could not be completed."));
    } finally {
      setDiagnosticsRunning(false);
    }
  };

  const runSettingsAction = async (key: string, action: () => Promise<void>) => {
    if (settingsActionInFlight.current) return;
    settingsActionInFlight.current = true;
    setSettingsAction(key);
    try {
      await action();
    } finally {
      settingsActionInFlight.current = false;
      setSettingsAction(null);
    }
  };

  useEffect(() => {
    void runHealthCheck();
  }, []);

  return (
    <div className="settings-layout">
      <section className="settings-section card health-center">
        <div className="health-header">
          <div className="settings-heading">
            <div className="settings-icon mint"><HeartPulse size={21} /></div>
            <div>
              <h3>System Health Center</h3>
              <p>Live checks for storage, network, encryption, database, relay, and device trust.</p>
            </div>
          </div>
          <div className="health-actions">
            <button
              className="secondary-button"
              disabled={diagnosticsRunning}
              onClick={() => void runHealthCheck()}
            >
              <RefreshCw className={diagnosticsRunning ? "spin" : ""} size={15} />
              {diagnosticsRunning ? "Checking…" : "Run checks"}
            </button>
            <button className="primary-button" onClick={onExportDiagnostics}>
              <Download size={15} /> Export report
            </button>
          </div>
        </div>
        {diagnostics ? (
          <>
            <div className="health-summary">
              <div className={diagnostics.checks.some((check) => check.status === "fail") ? "fail" : diagnostics.checks.some((check) => check.status === "warning") ? "warning" : "pass"}>
                {diagnostics.checks.some((check) => check.status === "fail")
                  ? <AlertTriangle size={22} />
                  : <ShieldCheck size={22} />}
              </div>
              <strong>
                {diagnostics.checks.some((check) => check.status === "fail")
                  ? "Attention needed"
                  : diagnostics.checks.some((check) => check.status === "warning")
                    ? "Healthy with recommendations"
                    : "All systems healthy"}
              </strong>
              <span>
                {diagnostics.checks.filter((check) => check.status === "pass").length} passed ·{" "}
                {diagnostics.checks.filter((check) => check.status === "warning").length} recommendations ·{" "}
                {diagnostics.checks.filter((check) => check.status === "fail").length} failed
              </span>
              <em>Checked {formatDate(diagnostics.generatedAt)}</em>
            </div>
            <div className="health-check-grid">
              {diagnostics.checks.map((check) => (
                <div className={`health-check ${check.status}`} key={check.id}>
                  <div>
                    {check.status === "pass"
                      ? <CheckCircle2 size={16} />
                      : check.status === "warning"
                        ? <AlertTriangle size={16} />
                        : <X size={16} />}
                  </div>
                  <span><strong>{check.label}</strong><small>{check.detail}</small></span>
                </div>
              ))}
            </div>
          </>
        ) : diagnosticsError ? (
          <div className="inline-action-status error diagnostics-error" role="alert">
            <AlertTriangle size={18} />
            <span><strong>Health scan failed</strong><small>{diagnosticsError}</small></span>
            <button className="secondary-button" onClick={() => void runHealthCheck()}>
              <RotateCcw size={14} /> Retry
            </button>
          </div>
        ) : (
          <div className="health-loading"><div className="loader" /> Running a private local health scan…</div>
        )}
      </section>
      <section className="settings-section card">
        <div className="settings-heading">
          <div className="settings-icon"><FolderOpen size={20} /></div>
          <div><h3>{t("Received files")}</h3><p>{t("Choose where incoming items land.")}</p></div>
        </div>
        <div className="setting-row stacked">
          <label>{t("Save location")}</label>
          <button className="path-picker" onClick={onChooseDestination}>
            <FolderOpen size={18} />
            <span title={settings.destinationDirectory}>{settings.destinationDirectory}</span>
            <strong>Change</strong>
          </button>
          <p className="field-help">
            Synced OneDrive, Dropbox, Google Drive Desktop, and mapped NAS folders work here too.
          </p>
        </div>
        <div className="setting-row">
          <div><label>{t("When a file already exists")}</label><p>{t("Protect old copies or replace them.")}</p></div>
          <select
            value={settings.conflictPolicy}
            onChange={(event) =>
              onUpdate(
                { conflictPolicy: event.target.value as AppSettings["conflictPolicy"] },
                "File conflict rule updated."
              )
            }
          >
            <option value="rename">{t("Keep both")}</option>
            <option value="replace">{t("Replace existing")}</option>
            <option value="skip">{t("Skip new file")}</option>
          </select>
        </div>
        <div className="setting-row">
          <div><label>{t("Simultaneous transfers")}</label><p>{t("Lower this on slower Wi-Fi.")}</p></div>
          <select
            value={settings.maxConcurrentUploads}
            onChange={(event) =>
              onUpdate({ maxConcurrentUploads: Number(event.target.value) })
            }
          >
            <option value="1">{t("1 at a time")}</option>
            <option value="2">{t("2 at a time")}</option>
            <option value="3">{t("3 at a time")}</option>
            <option value="4">{t("4 at a time")}</option>
          </select>
        </div>
        <div className="setting-row">
          <div><label>{t("Organize incoming files")}</label><p>{t("Create useful folders automatically.")}</p></div>
          <select
            value={settings.organizeMode}
            onChange={(event) =>
              onUpdate({ organizeMode: event.target.value as AppSettings["organizeMode"] })
            }
          >
            <option value="none">{t("Keep original layout")}</option>
            <option value="date">{t("Year and month")}</option>
            <option value="type">{t("File type")}</option>
            <option value="device">{t("Sending device")}</option>
            <option value="rules">{t("Automation rules")}</option>
          </select>
        </div>
        <div className="setting-row">
          <div><label>{t("Identical files")}</label><p>{t("SHA-256 finds duplicates even with different names.")}</p></div>
          <select
            value={settings.duplicatePolicy}
            onChange={(event) =>
              onUpdate({ duplicatePolicy: event.target.value as AppSettings["duplicatePolicy"] })
            }
          >
            <option value="skip-identical">{t("Skip identical content")}</option>
            <option value="keep">{t("Always keep a copy")}</option>
          </select>
        </div>
      </section>

      <section className="settings-section card">
        <div className="settings-heading">
          <div className="settings-icon mint"><ShieldCheck size={20} /></div>
          <div><h3>{t("Security & trusted devices")}</h3><p>{t("Encryption, verification, and remembered iPhones.")}</p></div>
        </div>
        <div className="setting-row">
          <div><label>{t("AES-256 transfer encryption")}</label><p>{t("Encrypt every chunk before it leaves the iPhone.")}</p></div>
          <Toggle
            label="Transfer encryption"
            checked={settings.encryptTransfers}
            disabled={Boolean(settingsAction)}
            onChange={(value) => onUpdate({ encryptTransfers: value })}
          />
        </div>
        <div className="setting-row">
          <div><label>{t("SHA-256 verification")}</label><p>{t("Compare the complete file before saving it.")}</p></div>
          <Toggle
            label="Integrity verification"
            checked={settings.verifyIntegrity}
            disabled={Boolean(settingsAction)}
            onChange={(value) => onUpdate({ verifyIntegrity: value })}
          />
        </div>
        <div className="setting-row">
          <div><label>{t("Remember trusted devices")}</label><p>{t("Reconnect without entering a PIN every time.")}</p></div>
          <Toggle
            label="Trusted device reconnection"
            checked={settings.trustedDeviceAutoConnect}
            disabled={Boolean(settingsAction)}
            onChange={(value) => onUpdate({ trustedDeviceAutoConnect: value })}
          />
        </div>
        <div className="trusted-list">
          {trustedDevices.length ? trustedDevices.map((device) => (
            <div className={`trusted-device ${device.revoked ? "revoked" : ""}`} key={device.id}>
              <Smartphone size={18} />
              <div>
                <strong>{device.name}</strong>
                <span>{device.revoked ? "Revoked" : `Last seen ${formatDate(device.lastSeenAt)}`}</span>
              </div>
              {!device.revoked && (
                <button
                  className="secondary-button danger"
                  disabled={Boolean(settingsAction)}
                  onClick={() => {
                    if (!window.confirm(`Revoke “${device.name}”? It will lose all PocketDock permissions and must pair again.`)) return;
                    void runSettingsAction(`device:revoke:${device.id}`, () => onRevokeDevice(device.id));
                  }}
                >
                  {settingsAction === `device:revoke:${device.id}` ? "Revoking…" : "Revoke"}
                </button>
              )}
              {!device.revoked && (
                <div className="device-permissions">
                  {([
                    ["sendToPc", "Send to PC"],
                    ["receiveFromPc", "Receive from PC"],
                    ["clipboard", "Clipboard"],
                    ["automaticBackup", "Automatic backup"],
                    ["remoteAccess", "Remote access"],
                    ["browseFiles", "Browse Drive"],
                    ["fileProvider", "Files app integration"],
                    ["fileRequests", "File requests"]
                  ] as const).map(([permission, label]) => (
                    <label key={permission}>
                      <Toggle
                        label={`${label} for ${device.name}`}
                        checked={device.permissions[permission]}
                        disabled={Boolean(settingsAction)}
                        onChange={(value) => void runSettingsAction(
                          `device:permissions:${device.id}`,
                          () => onUpdateDevicePermissions(device.id, {
                            ...device.permissions,
                            [permission]: value
                          })
                        )}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              )}
            </div>
          )) : <p className="settings-empty">Paired iPhones will appear here.</p>}
        </div>
      </section>

      <section className="settings-section card">
        <div className="settings-heading">
          <div className="settings-icon"><Sparkles size={20} /></div>
          <div><h3>Organization rules</h3><p>Route matching files into specific folders.</p></div>
        </div>
        <div className="rule-builder">
          <input
            value={ruleExtension}
            disabled={Boolean(settingsAction)}
            onChange={(event) => setRuleExtension(event.target.value)}
            placeholder="Extension, e.g. wav"
          />
          <input
            value={ruleFolder}
            disabled={Boolean(settingsAction)}
            onChange={(event) => setRuleFolder(event.target.value)}
            placeholder="Folder, e.g. Beats"
          />
          <select disabled={Boolean(settingsAction)} value={ruleAction} onChange={(event) => setRuleAction(event.target.value as NonNullable<AutomationRule["action"]>)}>
            <option value="move">Move into folder</option>
            <option value="tag">Tag in library</option>
            <option value="share">Share to iPhone</option>
            <option value="vault">Add to vault queue</option>
            <option value="producer">Build producer delivery</option>
          </select>
          <button
            className="primary-button"
            disabled={!ruleExtension.trim() || !ruleFolder.trim() || Boolean(settingsAction)}
            onClick={() => void runSettingsAction("rule:add", async () => {
              await onAddRule({
                name: `${ruleExtension.toUpperCase()} → ${ruleFolder}`,
                enabled: true,
                matcher: "extension",
                value: ruleExtension,
                destinationSubfolder: ruleFolder,
                action: ruleAction,
                actionValue: ruleFolder
              });
              setRuleExtension("");
              setRuleFolder("");
            })}
          >
            {settingsAction === "rule:add" ? <RefreshCw className="spin" size={15} /> : <Plus size={15} />} Add
          </button>
        </div>
        <div className="rules-list">
          {rules.map((rule) => (
            <div className="rule-item" key={rule.id}>
              <div><strong>{rule.name}</strong><span>{rule.matcher}: {rule.value || "everything"}</span></div>
              <em>{rule.action ?? "move"} → {rule.actionValue || rule.destinationSubfolder}</em>
              <button
                className="icon-button small"
                disabled={Boolean(settingsAction)}
                onClick={() => {
                  if (!window.confirm(`Remove the automation rule “${rule.name}”? Files already organized by it will stay where they are.`)) return;
                  void runSettingsAction(`rule:remove:${rule.id}`, () => onRemoveRule(rule.id));
                }}
                title={`Remove ${rule.name}`}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          {!rules.length && <p className="settings-empty">Add a rule, then choose “Automation rules” under Received files.</p>}
        </div>
      </section>

      <section className="settings-section card">
        <div className="settings-heading">
          <div className="settings-icon mint"><Wifi size={20} /></div>
          <div><h3>Connection</h3><p>Name this PC and control pairing.</p></div>
        </div>
        <div className="setting-row stacked">
          <label htmlFor="device-name">PC name shown on iPhone</label>
          <div className="input-action">
            <input
              id="device-name"
              value={deviceName}
              maxLength={80}
              onChange={(event) => setDeviceName(event.target.value)}
            />
            <button
              className="secondary-button"
              disabled={!deviceName.trim() || deviceName === settings.deviceName}
              onClick={() => onUpdate({ deviceName: deviceName.trim() }, "PC name updated.")}
            >
              Save
            </button>
          </div>
        </div>
        <div className="setting-row">
          <div><label>Pairing code</label><p>Generate a new code whenever you want.</p></div>
          <div className="pin-setting">
            <strong>{connection.pin.slice(0, 3)} {connection.pin.slice(3)}</strong>
            <button className="secondary-button" onClick={onRotatePin}>
              <RotateCcw size={15} /> New code
            </button>
          </div>
        </div>
        <div className="setting-row stacked">
          <label htmlFor="network-port">Network port</label>
          <div className="input-action narrow">
            <input
              id="network-port"
              type="number"
              min="1024"
              max="65535"
              value={port}
              onChange={(event) => setPort(event.target.value)}
            />
            <button
              className="secondary-button"
              disabled={Number(port) === settings.port || Number(port) < 1024 || Number(port) > 65535}
              onClick={() => onUpdate({ port: Number(port) }, "Transfer service restarted.")}
            >
              Apply
            </button>
          </div>
          <p className="field-help">
            Windows Firewall may ask once for permission on private networks.
          </p>
        </div>
      </section>

      <section className="settings-section card">
        <div className="settings-heading">
          <div className="settings-icon coral"><Sparkles size={20} /></div>
          <div><h3>{t("App experience")}</h3><p>{t("Startup, notifications, and appearance.")}</p></div>
        </div>
        <div className="setting-row">
          <div><label>{t("Start with Windows")}</label><p>{t("Keep PocketDock ready after sign-in.")}</p></div>
          <Toggle
            label="Start with Windows"
            checked={settings.runAtLogin}
            onChange={(value) => onUpdate({ runAtLogin: value })}
          />
        </div>
        <div className="setting-row">
          <div><label>Close to system tray</label><p>Transfers can continue in the background.</p></div>
          <Toggle
            label="Close to system tray"
            checked={settings.minimizeToTray}
            onChange={(value) => onUpdate({ minimizeToTray: value })}
          />
        </div>
        <div className="setting-row">
          <div><label>Transfer notifications</label><p>Get a Windows alert when a file arrives.</p></div>
          <Toggle
            label="Transfer notifications"
            checked={settings.showNotifications}
            onChange={(value) => onUpdate({ showNotifications: value })}
          />
        </div>
        <div className="setting-row">
          <div><label>Appearance</label><p>Choose what feels best on this PC.</p></div>
          <div className="theme-picker">
            {([
              ["system", MonitorDown],
              ["light", Sun],
              ["dark", Moon]
            ] as const).map(([theme, Icon]) => (
              <button
                key={theme}
                title={theme[0].toUpperCase() + theme.slice(1)}
                className={settings.theme === theme ? "active" : ""}
                onClick={() => onUpdate({ theme })}
              >
                <Icon size={17} />
              </button>
            ))}
          </div>
        </div>
        <div className="setting-row">
          <div><label>Interface density</label><p>Fit more files or give every control more room.</p></div>
          <select
            value={settings.interfaceDensity}
            onChange={(event) =>
              onUpdate({ interfaceDensity: event.target.value as AppSettings["interfaceDensity"] })
            }
          >
            <option value="compact">Compact</option>
            <option value="comfortable">Comfortable</option>
            <option value="spacious">Spacious</option>
          </select>
        </div>
        <div className="setting-row stacked">
          <label htmlFor="interface-scale">Interface scale · {Math.round(settings.interfaceScale * 100)}%</label>
          <input
            id="interface-scale"
            type="range"
            min="0.85"
            max="1.4"
            step="0.05"
            value={settings.interfaceScale}
            onChange={(event) => onUpdate({ interfaceScale: Number(event.target.value) })}
          />
        </div>
        <div className="setting-row">
          <div><label>High-contrast status colors</label><p>Strengthen boundaries, text, and state indicators.</p></div>
          <Toggle
            label="High-contrast interface"
            checked={settings.highContrast}
            onChange={(value) => onUpdate({ highContrast: value })}
          />
        </div>
      </section>

      <section className="settings-section card">
        <div className="settings-heading">
          <div className="settings-icon gray"><Settings size={20} /></div>
          <div><h3>{t("Windows & advanced")}</h3><p>{t("System integration, limits, remote access, and updates.")}</p></div>
        </div>
        <div className="setting-row">
          <div><label>{t("Shared clipboard")}</label><p>{t("Move text and links between devices.")}</p></div>
          <Toggle
            label="Shared clipboard"
            checked={settings.clipboardSharing}
            onChange={(value) => onUpdate({ clipboardSharing: value })}
          />
        </div>
        <div className="setting-row">
          <div><label>Automatic clipboard continuity</label><p>Publish new Windows text automatically to trusted iPhones.</p></div>
          <Toggle
            label="Automatic clipboard continuity"
            checked={settings.automaticClipboardSync}
            onChange={(value) => onUpdate({ automaticClipboardSync: value })}
          />
        </div>
        <div className="setting-row">
          <div><label>Connection strategy</label><p>Choose how PocketDock ranks LAN and private-relay file transfers.</p></div>
          <select
            value={settings.connectionStrategy}
            onChange={(event) =>
              onUpdate({ connectionStrategy: event.target.value as AppSettings["connectionStrategy"] })
            }
          >
            <option value="automatic">Automatic · fastest available</option>
            <option value="lan-first">Local Wi-Fi first</option>
            <option value="relay-first">Remote relay first</option>
          </select>
        </div>
        <div className="setting-row">
          <div><label>USB Camera Roll import</label><p>Detect unlocked DCIM access separately from normal file transfers.</p></div>
          <Toggle
            label="USB Camera Roll import"
            checked={settings.allowUsbImport}
            onChange={(value) => onUpdate({ allowUsbImport: value })}
          />
        </div>
        <div className="setting-row">
          <div><label>Explorer right-click menu</label><p>Send a file without opening the dashboard first.</p></div>
          <button className="secondary-button" onClick={onInstallExplorer}>Install</button>
        </div>
        <div className="setting-row">
          <div><label>Windows Firewall</label><p>Allow this PocketDock app on trusted private networks.</p></div>
          <button className="secondary-button" onClick={onConfigureFirewall}>Configure</button>
        </div>
        <div className="setting-row">
          <div><label>System Health Center</label><p>Live checks and redacted export are shown at the top of Settings.</p></div>
          <span className="ready-label"><HeartPulse size={14} /> Live</span>
        </div>
        <div className="setting-row stacked">
          <label>Bandwidth limit in Mbps</label>
          <div className="input-action narrow">
            <input
              type="number"
              min="0"
              max="10000"
              defaultValue={settings.bandwidthLimitMbps}
              onBlur={(event) => onUpdate({ bandwidthLimitMbps: Number(event.target.value) || 0 })}
            />
            <span className="input-suffix">0 = unlimited</span>
          </div>
        </div>
        <div className="setting-row">
          <div><label>Automatic updates</label><p>Use a signed generic update channel when configured.</p></div>
          <div className="inline-setting-actions">
            <Toggle
              label="Automatic updates"
              checked={settings.autoUpdate}
              onChange={(value) => onUpdate({ autoUpdate: value })}
            />
            <button className="secondary-button" onClick={onCheckUpdates}>Check</button>
          </div>
        </div>
        <div className="setting-row stacked">
          <label>Update feed URL</label>
          <input
            defaultValue={settings.updateFeedUrl}
            placeholder="https://updates.example.com/pocketdock"
            onBlur={(event) => onUpdate({ updateFeedUrl: event.target.value.trim() })}
          />
        </div>
        <div className="setting-row">
          <div>
            <label>Remote relay</label>
            <p>Configure the operational native-client bridge under Sync & Backup.</p>
          </div>
          <span className="ready-label">Native app</span>
        </div>
        <div className="setting-row">
          <div><label>{t("Language")}</label><p>{t("The interface follows Windows unless overridden.")}</p></div>
          <select
            value={settings.language}
            onChange={(event) =>
              onUpdate({ language: event.target.value as AppSettings["language"] })
            }
          >
            <option value="system">{t("Windows default")}</option>
            <option value="en">English</option>
            <option value="es">Español</option>
          </select>
        </div>
        <div className="setting-row">
          <div><label>Pause automatic backup on battery</label><p>The native app avoids unattended heavy transfers when unplugged.</p></div>
          <Toggle
            label="Pause backup on battery"
            checked={settings.pauseBackupOnBattery}
            onChange={(value) => onUpdate({ pauseBackupOnBattery: value })}
          />
        </div>
        <div className="setting-row">
          <div><label>Pause backup on metered networks</label><p>Protect cellular and constrained network allowances.</p></div>
          <Toggle
            label="Pause backup on metered networks"
            checked={settings.pauseBackupOnMeteredNetwork}
            onChange={(value) => onUpdate({ pauseBackupOnMeteredNetwork: value })}
          />
        </div>
        <div className="setting-row">
          <div><label>Scheduled backup window</label><p>Run unattended backup and watch jobs only during the selected hours.</p></div>
          <Toggle
            label="Scheduled backup window"
            checked={settings.backupScheduleEnabled}
            onChange={(value) => onUpdate({ backupScheduleEnabled: value })}
          />
        </div>
        <div className="setting-row schedule-window">
          <label>From<input type="time" value={settings.backupWindowStart} onChange={(event) => onUpdate({ backupWindowStart: event.target.value })} /></label>
          <label>Until<input type="time" value={settings.backupWindowEnd} onChange={(event) => onUpdate({ backupWindowEnd: event.target.value })} /></label>
        </div>
        <div className="setting-row retention-grid">
          <label>Daily retention<input type="number" min="1" max="3650" value={settings.backupRetentionDays} onChange={(event) => onUpdate({ backupRetentionDays: Number(event.target.value) })} /><span>days</span></label>
          <label>Weekly versions<input type="number" min="0" max="104" value={settings.backupWeeklyVersions} onChange={(event) => onUpdate({ backupWeeklyVersions: Number(event.target.value) })} /></label>
          <label>Monthly versions<input type="number" min="0" max="120" value={settings.backupMonthlyVersions} onChange={(event) => onUpdate({ backupMonthlyVersions: Number(event.target.value) })} /></label>
        </div>
        <div className="setting-row stacked">
          <label>Vault auto-lock minutes</label>
          <input
            type="number"
            min="1"
            max="240"
            defaultValue={settings.vaultAutoLockMinutes}
            onBlur={(event) =>
              onUpdate({ vaultAutoLockMinutes: Number(event.target.value) || 15 })
            }
          />
        </div>
      </section>

      <section className="settings-section card about-card">
        <div className="settings-heading">
          <div className="settings-icon gray"><Info size={20} /></div>
          <div><h3>{t("Help & about")}</h3><p>{t("PocketDock keeps transfers direct and understandable.")}</p></div>
        </div>
        <button className="setting-link" onClick={onOpenOnboarding}>
          <span><CircleHelp size={18} /> Show quick start</span><ChevronRight size={17} />
        </button>
        <div className="setting-link static">
          <span><ShieldCheck size={18} /> Privacy</span>
          <em>AES-256 + SHA-256</em>
        </div>
      </section>
    </div>
  );
}

