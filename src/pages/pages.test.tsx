import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type {
  ActiveTransfer,
  AppSettings,
  AppSnapshot,
  TransferRecord,
  TrustedDevice
} from "../../electron/core/types";
import { Dashboard } from "./DashboardPage";
import { TransfersPage } from "./TransfersPage";
import { SettingsPage } from "./SettingsPage";
import { LanguageProvider } from "../i18n";

function makeSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    destinationDirectory: "F:\\PocketDock",
    customMusicDirectories: [],
    port: 49152,
    deviceName: "Studio PC",
    conflictPolicy: "rename",
    maxConcurrentUploads: 2,
    showNotifications: true,
    runAtLogin: false,
    minimizeToTray: true,
    keepPairingActive: true,
    theme: "system",
    verifyIntegrity: true,
    encryptTransfers: true,
    trustedDeviceAutoConnect: true,
    duplicatePolicy: "keep",
    organizeMode: "none",
    bandwidthLimitMbps: 0,
    clipboardSharing: true,
    allowUsbImport: true,
    autoUpdate: false,
    updateFeedUrl: "",
    remoteAccessEnabled: false,
    remoteRelayUrl: "",
    language: "en",
    vaultAutoLockMinutes: 15,
    diagnosticsRetentionDays: 14,
    pauseBackupOnBattery: true,
    pauseBackupOnMeteredNetwork: true,
    backgroundServiceEnabled: false,
    automaticClipboardSync: false,
    backupScheduleEnabled: false,
    backupWindowStart: "22:00",
    backupWindowEnd: "06:00",
    backupRetentionDays: 30,
    backupWeeklyVersions: 4,
    backupMonthlyVersions: 6,
    remoteBrowseEnabled: false,
    remoteBrowseRoot: "F:\\PocketDock",
    remoteApprovalRequired: true,
    connectionStrategy: "automatic",
    interfaceDensity: "comfortable",
    interfaceScale: 100,
    highContrast: false,
    ...overrides
  };
}

function makeDevice(overrides: Partial<TrustedDevice> = {}): TrustedDevice {
  return {
    id: "device-1",
    name: "Dan's iPhone 16 Pro",
    tokenHash: "",
    createdAt: "2026-12-20T10:00:00.000Z",
    lastSeenAt: "2026-12-23T20:00:00.000Z",
    lastAddress: "192.168.1.44",
    revoked: false,
    platform: "ios",
    permissions: {
      sendToPc: true,
      receiveFromPc: true,
      clipboard: true,
      automaticBackup: true,
      remoteAccess: false,
      browseFiles: false,
      fileProvider: false,
      fileRequests: true
    },
    ...overrides
  };
}

function makeSnapshot(overrides: Partial<AppSnapshot> = {}): AppSnapshot {
  return {
    settings: makeSettings(),
    connection: {
      running: true,
      url: "http://192.168.1.10:49152/?code=482913#key=test",
      addresses: ["192.168.1.10"],
      port: 49152,
      pin: "482913",
      connectedDevices: 1,
      encryptionAvailable: true,
      trustedDevices: 1
    },
    history: [],
    activeTransfers: [],
    sharedFiles: [],
    trustedDevices: [makeDevice()],
    automationRules: [],
    clipboardEntries: [],
    usbDevices: [],
    musicLibrary: [],
    phoneMusicLibraries: [],
    syncProfiles: [],
    watchFolders: [],
    privateShareLinks: [],
    vaultItems: [],
    vaultInitialized: false,
    vaultUnlocked: false,
    producerPackages: [],
    fileRequests: [],
    fileRequestUploads: [],
    duplicateGroups: [],
    recoveryIssues: [],
    backupSnapshots: [],
    backgroundService: {
      supported: true,
      installed: false,
      active: false,
      detail: "Not installed"
    },
    transportStatus: {
      selected: "lan",
      strategy: "automatic",
      available: ["lan"],
      reason: "Connected on local Wi-Fi"
    },
    remoteStatus: {
      configured: false,
      connected: false,
      waitingForPeer: false
    },
    storage: {
      free: 100 * 1024 ** 3,
      total: 500 * 1024 ** 3,
      used: 400 * 1024 ** 3
    },
    version: "4.0.1",
    ...overrides
  };
}

describe("Pairing (DashboardPage)", () => {
  it("renders the pairing PIN, QR code, and active transfer progress", () => {
    const active: ActiveTransfer = {
      id: "up-1",
      fileName: "vocal-take-01.wav",
      size: 10_000_000,
      received: 5_000_000,
      sourceDevice: "Dan's iPhone 16 Pro",
      createdAt: "2026-12-23T20:00:00.000Z",
      paused: false,
      encrypted: true,
      speedBytesPerSecond: 2_500_000,
      etaSeconds: 2
    };
    const html = renderToStaticMarkup(
      <Dashboard
        snapshot={makeSnapshot({ activeTransfers: [active] })}
        qrCode="data:image/png;base64,iVBORw0KGgo="
        totalMoved={1024 * 1024}
        storagePercent={20}
        onCopyLink={vi.fn()}
        onRotatePin={vi.fn()}
        onRepairConnection={vi.fn()}
        onOpenFolder={vi.fn()}
        onShareFiles={vi.fn()}
        onOpenUsb={vi.fn()}
        onShowAll={vi.fn()}
        onReveal={vi.fn()}
        onPause={vi.fn()}
        onResume={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(html).toContain("482 913");
    expect(html).toContain("data:image/png;base64,iVBORw0KGgo=");
    expect(html).toContain("vocal-take-01.wav");
    expect(html).toContain("50%");
  });

  it("shows a fallback notice when no local Wi-Fi URL is available", () => {
    const snapshot = makeSnapshot({
      connection: {
        running: false,
        url: null,
        addresses: [],
        port: 49152,
        pin: "123456",
        connectedDevices: 0,
        encryptionAvailable: true,
        trustedDevices: 0
      }
    });
    const html = renderToStaticMarkup(
      <Dashboard
        snapshot={snapshot}
        qrCode={null}
        totalMoved={0}
        storagePercent={10}
        onCopyLink={vi.fn()}
        onRotatePin={vi.fn()}
        onRepairConnection={vi.fn()}
        onOpenFolder={vi.fn()}
        onShareFiles={vi.fn()}
        onOpenUsb={vi.fn()}
        onShowAll={vi.fn()}
        onReveal={vi.fn()}
        onPause={vi.fn()}
        onResume={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(html).toContain("123 456");
    expect(html).not.toContain("data:image/png");
  });
});

describe("TransfersPage", () => {
  const sampleHistory: TransferRecord[] = [
    {
      id: "t-1",
      fileName: "master-mix.wav",
      size: 42_000_000,
      mimeType: "audio/wav",
      direction: "iphone-to-pc",
      status: "completed",
      createdAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      sourceDevice: "Dan's iPhone 16 Pro",
      savedPath: "F:\\PocketDock\\master-mix.wav",
      verified: true,
      favorite: true,
      tags: ["release"]
    },
    {
      id: "t-2",
      fileName: "corrupt-clip.mov",
      size: 12_000_000,
      mimeType: "video/quicktime",
      direction: "iphone-to-pc",
      status: "failed",
      createdAt: new Date().toISOString(),
      sourceDevice: "Dan's iPhone 16 Pro",
      error: "Connection interrupted"
    }
  ];

  it("renders transfer history rows, tags, and completion metrics", () => {
    const html = renderToStaticMarkup(
      <TransfersPage
        history={sampleHistory}
        allHistory={sampleHistory}
        search=""
        filter="all"
        onSearch={vi.fn()}
        onFilter={vi.fn()}
        onReveal={vi.fn()}
        onUpdate={vi.fn()}
        onUpdateBulk={vi.fn()}
        onAddTag={vi.fn()}
        onShareSelected={vi.fn()}
        onVaultSelected={vi.fn()}
        onClear={vi.fn()}
      />
    );
    expect(html).toContain("master-mix.wav");
    expect(html).toContain("corrupt-clip.mov");
    expect(html).toContain("release");
    expect(html).toContain("50%");
  });

  it("renders an empty state when no transfers match the filter", () => {
    const html = renderToStaticMarkup(
      <TransfersPage
        history={[]}
        allHistory={sampleHistory}
        search="nonexistent"
        filter="all"
        onSearch={vi.fn()}
        onFilter={vi.fn()}
        onReveal={vi.fn()}
        onUpdate={vi.fn()}
        onUpdateBulk={vi.fn()}
        onAddTag={vi.fn()}
        onShareSelected={vi.fn()}
        onVaultSelected={vi.fn()}
        onClear={vi.fn()}
      />
    );
    expect(html).not.toContain("master-mix.wav");
    expect(html).toContain("empty-state");
  });
});

describe("SettingsPage", () => {
  it("renders destination, trusted devices, and security settings", () => {
    const snap = makeSnapshot();
    const html = renderToStaticMarkup(
      <SettingsPage
        settings={snap.settings}
        connection={snap.connection}
        trustedDevices={snap.trustedDevices}
        rules={[]}
        onChooseDestination={vi.fn()}
        onUpdate={vi.fn()}
        onRotatePin={vi.fn()}
        onOpenOnboarding={vi.fn()}
        onRevokeDevice={vi.fn()}
        onUpdateDevicePermissions={vi.fn()}
        onAddRule={vi.fn()}
        onRemoveRule={vi.fn()}
        onInstallExplorer={vi.fn()}
        onConfigureFirewall={vi.fn()}
        onRunDiagnostics={vi.fn()}
        onExportDiagnostics={vi.fn()}
        onCheckUpdates={vi.fn()}
      />
    );
    expect(html).toContain("F:\\PocketDock");
    expect(html).toContain("Studio PC");
    expect(html).toContain("49152");
    expect(html).toContain("Dan&#x27;s iPhone 16 Pro");
    expect(html).toContain("Revoke");
  });

  it("renders Spanish settings labels when language is set to es", () => {
    const snap = makeSnapshot({ settings: makeSettings({ language: "es" }) });
    const html = renderToStaticMarkup(
      <SettingsPage
        settings={snap.settings}
        connection={snap.connection}
        trustedDevices={snap.trustedDevices}
        rules={[]}
        onChooseDestination={vi.fn()}
        onUpdate={vi.fn()}
        onRotatePin={vi.fn()}
        onOpenOnboarding={vi.fn()}
        onRevokeDevice={vi.fn()}
        onUpdateDevicePermissions={vi.fn()}
        onAddRule={vi.fn()}
        onRemoveRule={vi.fn()}
        onInstallExplorer={vi.fn()}
        onConfigureFirewall={vi.fn()}
        onRunDiagnostics={vi.fn()}
        onExportDiagnostics={vi.fn()}
        onCheckUpdates={vi.fn()}
      />
    );
    expect(html).toContain("Idioma");
    expect(html).toContain("Predeterminado de Windows");
    expect(html).toContain("Archivos recibidos");
    expect(html).toContain("Seguridad y dispositivos de confianza");
    expect(html).toContain("Experiencia de la aplicación");
    expect(html).toContain("Ayuda y acerca de");

    const spanishDashboard = renderToStaticMarkup(
      <LanguageProvider language="es">
        <Dashboard
          snapshot={snap}
          qrCode={null}
          totalMoved={0}
          storagePercent={10}
          onCopyLink={vi.fn()}
          onRotatePin={vi.fn()}
          onRepairConnection={vi.fn()}
          onOpenFolder={vi.fn()}
          onShareFiles={vi.fn()}
          onOpenUsb={vi.fn()}
          onShowAll={vi.fn()}
          onReveal={vi.fn()}
          onPause={vi.fn()}
          onResume={vi.fn()}
          onCancel={vi.fn()}
        />
      </LanguageProvider>
    );
    expect(spanishDashboard).toContain("Conecta tu iPhone");
    expect(spanishDashboard).toContain("Código de vinculación");
    expect(spanishDashboard).toContain("Actividad de transferencias");

    const spanishTransfers = renderToStaticMarkup(
      <LanguageProvider language="es">
        <TransfersPage
          history={[]}
          allHistory={[]}
          search=""
          filter="all"
          onSearch={vi.fn()}
          onFilter={vi.fn()}
          onReveal={vi.fn()}
          onUpdate={vi.fn()}
          onUpdateBulk={vi.fn()}
          onAddTag={vi.fn()}
          onShareSelected={vi.fn()}
          onVaultSelected={vi.fn()}
          onClear={vi.fn()}
        />
      </LanguageProvider>
    );
    expect(spanishTransfers).toContain("Borrar historial");
    expect(spanishTransfers).toContain("Cualquier estado");
  });
});
