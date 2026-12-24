import { createContext, createElement, useContext, type ReactNode } from "react";
import type { AppLanguage } from "../electron/core/types";

const spanish: Record<string, string> = {
  // Navigation & Page headers
  "Home": "Inicio",
  "Music": "Música",
  "Music library": "Biblioteca de música",
  "Browse recovered audio, Windows folders, and your iPhone library.":
    "Explora audio recuperado, carpetas de Windows y la biblioteca de tu iPhone.",
  "Transfers": "Transferencias",
  "Gallery": "Galería",
  "Send to iPhone": "Enviar al iPhone",
  "Private Links": "Enlaces privados",
  "File Requests": "Solicitudes de archivos",
  "File requests": "Solicitudes de archivos",
  "Collect files from anyone without cloud storage or accounts.":
    "Recibe archivos de cualquier persona sin almacenamiento en la nube ni cuentas.",
  "Drive": "Unidad",
  "PocketDock Drive": "Unidad PocketDock",
  "Browse approved PC folders directly from your iPhone.":
    "Explora carpetas aprobadas del PC directamente desde tu iPhone.",
  "Sync & Backup": "Sincronización y copias",
  "Producer Studio": "Estudio de producción",
  "Clipboard": "Portapapeles",
  "USB Import": "Importación USB",
  "USB Files": "Archivos USB",
  "Vault": "Caja fuerte",
  "Storage": "Almacenamiento",
  "Storage intelligence": "Análisis de almacenamiento",
  "Find exact duplicates and inspect disk usage.":
    "Encuentra duplicados exactos e inspecciona el uso del disco.",
  "Recovery": "Recuperación",
  "Recovery center": "Centro de recuperación",
  "Inspect restore points, snapshots, and transfer health.":
    "Inspecciona puntos de restauración, instantáneas y estado de transferencias.",
  "Settings": "Ajustes",

  // Sidebar & global chrome
  "Local & private": "Local y privado",
  "Nothing goes to the cloud": "Nada va a la nube",
  "Ready to connect": "Listo para conectar",
  "Offline": "Sin conexión",
  "Live": "Activo",
  "Good to see you, Doc.": "Qué gusto verte, Doc.",
  "Your iPhone bridge is ready.": "Tu puente para iPhone está listo.",
  "Transfer history": "Historial de transferencias",
  "Everything that moved through PocketDock.": "Todo lo que pasó por PocketDock.",
  "Media gallery": "Galería multimedia",
  "Preview photos, videos, documents, and audio.": "Previsualiza fotos, videos, documentos y audio.",
  "Make PC files available in your iPhone browser.": "Pon archivos de tu PC a disposición del navegador de tu iPhone.",
  "Private links": "Enlaces privados",
  "Encrypted, expiring downloads with hard limits.": "Descargas cifradas que caducan y tienen límites.",
  "Sync & backup": "Sincronización y copias",
  "Automatic folders, Camera Roll profiles, and remote access.": "Carpetas automáticas, perfiles de fotos y acceso remoto.",
  "Package beats, stems, artwork, and project files.": "Empaqueta beats, stems, portadas y proyectos.",
  "Shared clipboard": "Portapapeles compartido",
  "Move text and links between devices.": "Mueve texto y enlaces entre dispositivos.",
  "USB photo import": "Importación de fotos por USB",
  "Import Camera Roll items over a cable.": "Importa fotos y videos mediante cable.",
  "Encrypted vault": "Caja fuerte cifrada",
  "Files protected at rest with your passphrase.": "Archivos protegidos con tu frase de acceso.",
  "Make PocketDock work your way.": "Configura PocketDock a tu manera.",
  "Starting your private file bridge…": "Iniciando tu puente privado de archivos…",

  // Common actions & statuses
  "Open folder": "Abrir carpeta",
  "Choose folder": "Elegir carpeta",
  "Change folder": "Cambiar carpeta",
  "Copy link": "Copiar enlace",
  "New code": "Nuevo código",
  "Repair Windows access": "Reparar acceso de Windows",
  "Show all": "Ver todo",
  "Clear history": "Borrar historial",
  "Clear search": "Limpiar búsqueda",
  "Clear selection": "Limpiar selección",
  "Revoke": "Revocar",
  "Revoked": "Revocado",
  "Active": "Activo",
  "Transferring": "Transfiriendo",
  "Complete": "Completado",
  "Completed": "Completado",
  "Failed": "Fallido",
  "Cancelled": "Cancelado",
  "Everything": "Todo",
  "Starred": "Destacados",
  "Large files": "Archivos grandes",
  "Any status": "Cualquier estado",
  "Search files, devices, tags, or notes": "Buscar archivos, dispositivos, etiquetas o notas",
  "Paused": "En pausa",
  "Pause": "Pausar",
  "Resume": "Reanudar",
  "Cancel": "Cancelar",
  "Save": "Guardar",
  "Close": "Cerrar",
  "Delete": "Eliminar",
  "Remove": "Quitar",
  "Refresh": "Actualizar",
  "Check": "Comprobar",
  "Install": "Instalar",
  "Configure": "Configurar",
  "Run check": "Ejecutar diagnóstico",
  "Export report": "Exportar informe",
  "Privacy": "Privacidad",
  "All": "Todos",
  "Favorites": "Favoritos",
  "Recent": "Recientes",
  "Large": "Grandes",
  "Photos": "Fotos",
  "Today": "Hoy",
  "Success rate": "Tasa de éxito",
  "Last 7 days": "Últimos 7 días",
  "Search transfers": "Buscar transferencias",

  // Dashboard / Pairing
  "Connect your iPhone": "Conecta tu iPhone",
  "Scan. Choose. Done.": "Escanea. Elige. Listo.",
  "Open Camera on your iPhone and point it at this code.":
    "Abre la Cámara en tu iPhone y apunta a este código.",
  "Pairing code": "Código de vinculación",
  "Right now": "Ahora mismo",
  "Transfer activity": "Actividad de transferencias",
  "AES-256 encrypted and SHA-256 verified. Files never pass through the cloud.":
    "Cifrado AES-256 y verificado con SHA-256. Los archivos nunca pasan por la nube.",
  "Latest transfers": "Últimas transferencias",
  "Recent activity": "Actividad reciente",
  "Waiting for your next transfer": "Esperando tu próxima transferencia",
  "Files you send from your iPhone will appear here with live speed and verification.":
    "Los archivos que envíes desde tu iPhone aparecerán aquí con velocidad en vivo y verificación.",
  "No transfers yet": "Aún no hay transferencias",
  "Scan the code above with your iPhone to send your first file.":
    "Escanea el código de arriba con tu iPhone para enviar tu primer archivo.",
  "No matching transfers": "Sin transferencias coincidentes",
  "Try another search term or switch the active filter.":
    "Prueba otro término de búsqueda o cambia el filtro activo.",
  "Destination": "Destino",
  "Quick actions": "Acciones rápidas",
  "Share files": "Compartir archivos",

  // Settings sections & controls
  "System Health Center": "Centro de salud del sistema",
  "Received files": "Archivos recibidos",
  "Choose where incoming items land.": "Elige dónde se guardan los archivos entrantes.",
  "Save location": "Ubicación de guardado",
  "When a file already exists": "Cuando un archivo ya existe",
  "Protect old copies or replace them.": "Protege las copias anteriores o reemplázalas.",
  "Keep both": "Conservar ambos",
  "Replace existing": "Reemplazar existente",
  "Skip new file": "Omitir archivo nuevo",
  "Simultaneous transfers": "Transferencias simultáneas",
  "Lower this on slower Wi-Fi.": "Redúcelo en redes Wi-Fi más lentas.",
  "1 at a time": "1 a la vez",
  "2 at a time": "2 a la vez",
  "3 at a time": "3 a la vez",
  "4 at a time": "4 a la vez",
  "Organize incoming files": "Organizar archivos entrantes",
  "Create useful folders automatically.": "Crea carpetas útiles automáticamente.",
  "Keep original layout": "Mantener estructura original",
  "Year and month": "Año y mes",
  "File type": "Tipo de archivo",
  "Sending device": "Dispositivo emisor",
  "Automation rules": "Reglas de automatización",
  "Identical files": "Archivos idénticos",
  "SHA-256 finds duplicates even with different names.":
    "SHA-256 detecta duplicados incluso con nombres distintos.",
  "Skip identical content": "Omitir contenido idéntico",
  "Always keep a copy": "Conservar siempre una copia",
  "Security & trusted devices": "Seguridad y dispositivos de confianza",
  "Encryption, verification, and remembered iPhones.":
    "Cifrado, verificación y iPhones recordados.",
  "AES-256 transfer encryption": "Cifrado de transferencia AES-256",
  "Encrypt every chunk before it leaves the iPhone.":
    "Cifra cada bloque antes de que salga del iPhone.",
  "SHA-256 verification": "Verificación SHA-256",
  "Compare the complete file before saving it.":
    "Compara el archivo completo antes de guardarlo.",
  "Remember trusted devices": "Recordar dispositivos de confianza",
  "Reconnect without entering a PIN every time.":
    "Vuelve a conectar sin introducir el PIN cada vez.",
  "Organization rules": "Reglas de organización",
  "Route matching files into specific folders.":
    "Dirige los archivos coincidentes a carpetas específicas.",
  "Move into folder": "Mover a carpeta",
  "Tag in library": "Etiquetar en biblioteca",
  "Share to iPhone": "Compartir al iPhone",
  "Add to vault queue": "Añadir a la caja fuerte",
  "Build producer delivery": "Crear entrega de producción",
  "Connection": "Conexión",
  "Name this PC and control pairing.": "Nombra este PC y controla la vinculación.",
  "Generate a new code whenever you want.": "Genera un código nuevo cuando quieras.",
  "App experience": "Experiencia de la aplicación",
  "Startup, notifications, and appearance.": "Inicio, notificaciones y apariencia.",
  "Start with Windows": "Iniciar con Windows",
  "Keep PocketDock ready after sign-in.": "Mantén PocketDock listo al iniciar sesión.",
  "Close to system tray": "Minimizar a la bandeja del sistema",
  "Transfers can continue in the background.": "Las transferencias continúan en segundo plano.",
  "Transfer notifications": "Notificaciones de transferencia",
  "Get a Windows alert when a file arrives.": "Recibe una alerta de Windows cuando llegue un archivo.",
  "Appearance": "Apariencia",
  "Choose what feels best on this PC.": "Elige el estilo que prefieras en este PC.",
  "System": "Sistema",
  "Light": "Claro",
  "Dark": "Oscuro",
  "Interface density": "Densidad de la interfaz",
  "Fit more files or give every control more room.":
    "Muestra más archivos o da más espacio a cada control.",
  "Compact": "Compacta",
  "Comfortable": "Cómoda",
  "Spacious": "Amplia",
  "High-contrast status colors": "Colores de estado de alto contraste",
  "Strengthen boundaries, text, and state indicators.":
    "Refuerza bordes, texto e indicadores de estado.",
  "Windows & advanced": "Windows y opciones avanzadas",
  "System integration, limits, remote access, and updates.":
    "Integración del sistema, límites, acceso remoto y actualizaciones.",
  "Automatic clipboard continuity": "Continuidad automática del portapapeles",
  "Publish new Windows text automatically to trusted iPhones.":
    "Publica automáticamente el texto nuevo de Windows en los iPhones de confianza.",
  "Connection strategy": "Estrategia de conexión",
  "Choose how PocketDock ranks LAN and private-relay file transfers.":
    "Elige cómo PocketDock prioriza transferencias por Wi-Fi local o relay privado.",
  "Automatic · fastest available": "Automática · la más rápida disponible",
  "Local Wi-Fi first": "Wi-Fi local primero",
  "Remote relay first": "Relay remoto primero",
  "USB Camera Roll import": "Importación USB del Carrete",
  "Detect unlocked DCIM access separately from normal file transfers.":
    "Detecta el acceso DCIM desbloqueado por separado de las transferencias normales.",
  "Explorer right-click menu": "Menú contextual del Explorador",
  "Send a file without opening the dashboard first.":
    "Envía un archivo sin abrir primero el panel principal.",
  "Windows Firewall": "Firewall de Windows",
  "Allow this PocketDock app on trusted private networks.":
    "Permite esta aplicación PocketDock en redes privadas de confianza.",
  "Live checks and redacted export are shown at the top of Settings.":
    "Las comprobaciones en vivo y la exportación redactada aparecen arriba en Ajustes.",
  "Bandwidth limit in Mbps": "Límite de ancho de banda en Mbps",
  "0 = unlimited": "0 = ilimitado",
  "Automatic updates": "Actualizaciones automáticas",
  "Use a signed generic update channel when configured.":
    "Usa un canal de actualización firmado cuando esté configurado.",
  "Update feed URL": "URL del canal de actualizaciones",
  "Remote relay": "Relay remoto",
  "Configure the operational native-client bridge under Sync & Backup.":
    "Configura el puente remoto nativo en Sincronización y copias.",
  "Native app": "App nativa",
  "Language": "Idioma",
  "The interface follows Windows unless overridden.":
    "La interfaz usa el idioma de Windows salvo que lo cambies.",
  "Windows default": "Predeterminado de Windows",
  "Pause automatic backup on battery": "Pausar copia automática con batería",
  "The native app avoids unattended heavy transfers when unplugged.":
    "La app nativa evita transferencias pesadas desatendidas sin corriente.",
  "Pause backup on metered networks": "Pausar copias en redes de uso medido",
  "Protect cellular and constrained network allowances.":
    "Protege datos móviles y redes con límite de tráfico.",
  "Scheduled backup window": "Ventana programada de copias",
  "Run unattended backup and watch jobs only during the selected hours.":
    "Ejecuta copias y carpetas vigiladas solo durante las horas seleccionadas.",
  "From": "Desde",
  "Until": "Hasta",
  "Daily retention": "Retención diaria",
  "days": "días",
  "Weekly versions": "Versiones semanales",
  "Monthly versions": "Versiones mensuales",
  "Vault auto-lock minutes": "Minutos para bloqueo automático de la caja fuerte",
  "Help & about": "Ayuda y acerca de",
  "PocketDock keeps transfers direct and understandable.":
    "PocketDock mantiene las transferencias directas y claras.",
  "Show quick start": "Mostrar inicio rápido"
};

export function resolvedLanguage(language: AppLanguage): "en" | "es" {
  if (language === "en" || language === "es") return language;
  if (typeof navigator !== "undefined" && navigator.language) {
    return navigator.language.toLowerCase().startsWith("es") ? "es" : "en";
  }
  return "en";
}

export function translate(value: string, language: AppLanguage): string {
  return resolvedLanguage(language) === "es" ? spanish[value] ?? value : value;
}

export function getSpanishDictionary(): Readonly<Record<string, string>> {
  return spanish;
}

const LanguageContext = createContext<AppLanguage>("en");

export function LanguageProvider({
  language,
  children
}: {
  language: AppLanguage;
  children: ReactNode;
}) {
  return createElement(LanguageContext.Provider, { value: language }, children);
}

export function useI18n() {
  const language = useContext(LanguageContext);
  return {
    language,
    resolved: resolvedLanguage(language),
    t: (value: string) => translate(value, language)
  };
}
