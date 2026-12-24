// -----------------------------------------------------------------------------
// Every text the container produces, in the four languages of the Gladys
// interface. German says "du", Spanish "usted". Brands are not translated.
// test/i18n.test.js checks the four languages and the lengths.
// -----------------------------------------------------------------------------

/** Error of an action, a scene action or a widget button: Gladys shows it in red. */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

/** Feature names (set when the device is added to Gladys, 40 characters at most). */
export const NAMES = {
  en: {
    state: 'State',
    connected: 'Connected to CNCjs',
    file: 'G-code file',
    progress: 'Job progress',
    lines_sent: 'Lines sent',
    lines_total: 'Lines in the job',
    time_elapsed: 'Elapsed time',
    time_left: 'Time left',
    mpos: 'Machine position',
    wpos: 'Work position',
    pause: 'Pause',
  },
  fr: {
    state: 'État',
    connected: 'Connectée à CNCjs',
    file: 'Fichier G-code',
    progress: 'Progression du travail',
    lines_sent: 'Lignes envoyées',
    lines_total: 'Lignes du travail',
    time_elapsed: 'Temps écoulé',
    time_left: 'Temps restant',
    mpos: 'Position machine',
    wpos: 'Position de travail',
    pause: 'Pause',
  },
  de: {
    state: 'Status',
    connected: 'Mit CNCjs verbunden',
    file: 'G-Code-Datei',
    progress: 'Auftragsfortschritt',
    lines_sent: 'Gesendete Zeilen',
    lines_total: 'Zeilen im Auftrag',
    time_elapsed: 'Verstrichene Zeit',
    time_left: 'Restzeit',
    mpos: 'Maschinenposition',
    wpos: 'Werkstückposition',
    pause: 'Pause',
  },
  es: {
    state: 'Estado',
    connected: 'Conectada a CNCjs',
    file: 'Archivo G-code',
    progress: 'Progreso del trabajo',
    lines_sent: 'Líneas enviadas',
    lines_total: 'Líneas del trabajo',
    time_elapsed: 'Tiempo transcurrido',
    time_left: 'Tiempo restante',
    mpos: 'Posición de máquina',
    wpos: 'Posición de trabajo',
    pause: 'Pausa',
  },
};

/** Machine states (src/cncjs/model.js STATES), 40 characters at most. */
export const STATE_LABELS = {
  en: {
    idle: 'Idle',
    run: 'Running',
    hold: 'Hold',
    jog: 'Jogging',
    alarm: 'Alarm',
    door: 'Door open',
    check: 'Check mode',
    home: 'Homing',
    sleep: 'Sleep',
    connecting: 'Connecting',
    disconnected: 'Disconnected',
    unreachable: 'CNCjs unreachable',
    unauthorized: 'CNCjs access refused',
  },
  fr: {
    idle: 'Au repos',
    run: 'En marche',
    hold: 'En pause',
    jog: 'Déplacement manuel',
    alarm: 'Alarme',
    door: 'Porte ouverte',
    check: 'Mode vérification',
    home: "Prise d'origine",
    sleep: 'Veille',
    connecting: 'Connexion',
    disconnected: 'Déconnectée',
    unreachable: 'CNCjs injoignable',
    unauthorized: 'Accès à CNCjs refusé',
  },
  de: {
    idle: 'Bereit',
    run: 'Läuft',
    hold: 'Angehalten',
    jog: 'Manuelles Verfahren',
    alarm: 'Alarm',
    door: 'Tür offen',
    check: 'Prüfmodus',
    home: 'Referenzfahrt',
    sleep: 'Ruhezustand',
    connecting: 'Verbindet',
    disconnected: 'Getrennt',
    unreachable: 'CNCjs nicht erreichbar',
    unauthorized: 'CNCjs-Zugriff verweigert',
  },
  es: {
    idle: 'En reposo',
    run: 'En marcha',
    hold: 'En pausa',
    jog: 'Desplazamiento manual',
    alarm: 'Alarma',
    door: 'Puerta abierta',
    check: 'Modo de comprobación',
    home: 'Búsqueda de origen',
    sleep: 'En suspensión',
    connecting: 'Conectando',
    disconnected: 'Desconectada',
    unreachable: 'CNCjs inaccesible',
    unauthorized: 'Acceso a CNCjs denegado',
  },
};

export const NO_FILE = {
  en: 'No file',
  fr: 'Aucun fichier',
  de: 'Keine Datei',
  es: 'Ningún archivo',
};

export const INIT_FAILED = {
  en: 'The CNCjs integration could not start: see its logs.',
  fr: "L'intégration CNCjs n'a pas pu démarrer : consultez ses journaux.",
  de: 'Die CNCjs-Integration konnte nicht starten: sieh in ihre Protokolle.',
  es: 'La integración CNCjs no ha podido iniciarse: consulte sus registros.',
};

/** Failures of the actions, scene actions and widget buttons (shown in red). */
export const FAILURES = {
  en: {
    no_url: 'Enter the address of CNCjs in the integration settings.',
    invalid_url: 'The address of CNCjs is not valid: e.g. 192.168.1.20 or 192.168.1.20:8000.',
    unreachable: 'CNCjs does not answer: check its address and that it is running.',
    unauthorized: 'CNCjs refused the user name or the password.',
    forbidden:
      'CNCjs refused the address of Gladys: in CNCjs, allow remote access or add Gladys to its allowed addresses.',
    bad_answer: 'CNCjs gave an unexpected answer: check that the address is the one of CNCjs.',
    control_disabled:
      'Remote control is off: turn on "Allow pause, resume and stop" in the CNCjs integration settings.',
    unknown_device: 'This machine is not known by the CNCjs integration.',
    disconnected: 'This machine is not connected in CNCjs: open its serial port in CNCjs.',
    no_machine: 'No machine is connected in CNCjs: open a serial port in CNCjs first.',
    nothing_to_pause: 'No job is running: nothing to pause.',
    nothing_to_resume: 'Nothing is paused: nothing to resume.',
    nothing_to_stop: 'No job is running or paused: nothing to stop.',
    alarm: 'The machine is in alarm: clear the alarm at the machine first.',
    door: 'The safety door is open: close it before resuming.',
    not_confirmed: 'CNCjs did not confirm the command: check the machine.',
    unknown_command: 'Unknown command.',
  },
  fr: {
    no_url: "Saisissez l'adresse de CNCjs dans les réglages de l'intégration.",
    invalid_url: "L'adresse de CNCjs n'est pas valide : par ex. 192.168.1.20 ou 192.168.1.20:8000.",
    unreachable: "CNCjs ne répond pas : vérifiez son adresse et qu'il est démarré.",
    unauthorized: "CNCjs a refusé le nom d'utilisateur ou le mot de passe.",
    forbidden:
      "CNCjs a refusé l'adresse de Gladys : dans CNCjs, autorisez l'accès distant ou ajoutez Gladys aux adresses permises.",
    bad_answer:
      "CNCjs a fait une réponse inattendue : vérifiez que l'adresse est bien celle de CNCjs.",
    control_disabled:
      "Le pilotage à distance est désactivé : activez « Autoriser pause, reprise et arrêt » dans les réglages de l'intégration CNCjs.",
    unknown_device: "Cette machine n'est pas connue de l'intégration CNCjs.",
    disconnected:
      "Cette machine n'est pas connectée dans CNCjs : ouvrez son port série dans CNCjs.",
    no_machine:
      "Aucune machine n'est connectée dans CNCjs : ouvrez d'abord un port série dans CNCjs.",
    nothing_to_pause: 'Aucun travail en cours : rien à mettre en pause.',
    nothing_to_resume: "Rien n'est en pause : rien à reprendre.",
    nothing_to_stop: 'Aucun travail en cours ou en pause : rien à arrêter.',
    alarm: "La machine est en alarme : levez d'abord l'alarme sur place.",
    door: 'La porte de sécurité est ouverte : fermez-la avant de reprendre.',
    not_confirmed: "CNCjs n'a pas confirmé la commande : vérifiez la machine.",
    unknown_command: 'Commande inconnue.',
  },
  de: {
    no_url: 'Gib die Adresse von CNCjs in den Einstellungen der Integration ein.',
    invalid_url: 'Die Adresse von CNCjs ist ungültig: z. B. 192.168.1.20 oder 192.168.1.20:8000.',
    unreachable: 'CNCjs antwortet nicht: prüfe die Adresse und ob es läuft.',
    unauthorized: 'CNCjs hat den Benutzernamen oder das Passwort abgelehnt.',
    forbidden:
      'CNCjs hat die Adresse von Gladys abgelehnt: erlaube in CNCjs den Fernzugriff oder füge Gladys den erlaubten Adressen hinzu.',
    bad_answer: 'CNCjs hat unerwartet geantwortet: prüfe, ob die Adresse die von CNCjs ist.',
    control_disabled:
      'Die Fernsteuerung ist aus: aktiviere „Pause, Fortsetzen und Stopp erlauben“ in den Einstellungen der CNCjs-Integration.',
    unknown_device: 'Diese Maschine ist der CNCjs-Integration nicht bekannt.',
    disconnected:
      'Diese Maschine ist in CNCjs nicht verbunden: öffne ihren seriellen Port in CNCjs.',
    no_machine:
      'In CNCjs ist keine Maschine verbunden: öffne zuerst einen seriellen Port in CNCjs.',
    nothing_to_pause: 'Kein Auftrag läuft: nichts zu pausieren.',
    nothing_to_resume: 'Nichts ist pausiert: nichts fortzusetzen.',
    nothing_to_stop: 'Kein Auftrag läuft oder ist pausiert: nichts zu stoppen.',
    alarm: 'Die Maschine ist im Alarm: hebe den Alarm zuerst an der Maschine auf.',
    door: 'Die Schutztür ist offen: schließe sie vor dem Fortsetzen.',
    not_confirmed: 'CNCjs hat den Befehl nicht bestätigt: prüfe die Maschine.',
    unknown_command: 'Unbekannter Befehl.',
  },
  es: {
    no_url: 'Introduzca la dirección de CNCjs en los ajustes de la integración.',
    invalid_url: 'La dirección de CNCjs no es válida: p. ej. 192.168.1.20 o 192.168.1.20:8000.',
    unreachable: 'CNCjs no responde: compruebe su dirección y que está en marcha.',
    unauthorized: 'CNCjs ha rechazado el nombre de usuario o la contraseña.',
    forbidden:
      'CNCjs ha rechazado la dirección de Gladys: en CNCjs, permita el acceso remoto o añada Gladys a las direcciones permitidas.',
    bad_answer:
      'CNCjs ha dado una respuesta inesperada: compruebe que la dirección es la de CNCjs.',
    control_disabled:
      'El control remoto está desactivado: active «Permitir pausa, reanudación y parada» en los ajustes de la integración CNCjs.',
    unknown_device: 'La integración CNCjs no conoce esta máquina.',
    disconnected: 'Esta máquina no está conectada en CNCjs: abra su puerto serie en CNCjs.',
    no_machine: 'No hay ninguna máquina conectada en CNCjs: abra primero un puerto serie en CNCjs.',
    nothing_to_pause: 'No hay ningún trabajo en curso: nada que pausar.',
    nothing_to_resume: 'No hay nada en pausa: nada que reanudar.',
    nothing_to_stop: 'No hay ningún trabajo en curso o en pausa: nada que detener.',
    alarm: 'La máquina está en alarma: elimine primero la alarma en la máquina.',
    door: 'La puerta de seguridad está abierta: ciérrela antes de reanudar.',
    not_confirmed: 'CNCjs no ha confirmado el comando: compruebe la máquina.',
    unknown_command: 'Comando desconocido.',
  },
};

/** The `{ en, fr, de, es }` message of a failure code. */
export function failure(code) {
  const key = FAILURES.en[code] ? code : 'unreachable';
  return Object.fromEntries(Object.entries(FAILURES).map(([lang, table]) => [lang, table[key]]));
}

/** Successes of the commands (shown in green). */
export const DONE_TEXT = {
  pause: {
    en: 'Job paused.',
    fr: 'Travail mis en pause.',
    de: 'Auftrag pausiert.',
    es: 'Trabajo en pausa.',
  },
  resume: {
    en: 'Job resumed.',
    fr: 'Travail repris.',
    de: 'Auftrag fortgesetzt.',
    es: 'Trabajo reanudado.',
  },
  stop: {
    en: 'Job stopped.',
    fr: 'Travail arrêté.',
    de: 'Auftrag gestoppt.',
    es: 'Trabajo detenido.',
  },
};

/** Connection status of the integration (Configuration screen). */
export const STATUS_TEXT = {
  en: {
    no_url: 'Enter the address of CNCjs.',
    invalid_url: 'The address of CNCjs is not valid.',
    unreachable: 'CNCjs does not answer.',
    unauthorized: 'CNCjs refused the user name or the password.',
    forbidden: 'CNCjs refused the address of Gladys (remote access).',
    bad_answer: 'The address does not answer like CNCjs.',
  },
  fr: {
    no_url: "Saisissez l'adresse de CNCjs.",
    invalid_url: "L'adresse de CNCjs n'est pas valide.",
    unreachable: 'CNCjs ne répond pas.',
    unauthorized: "CNCjs a refusé le nom d'utilisateur ou le mot de passe.",
    forbidden: "CNCjs a refusé l'adresse de Gladys (accès distant).",
    bad_answer: "L'adresse ne répond pas comme CNCjs.",
  },
  de: {
    no_url: 'Gib die Adresse von CNCjs ein.',
    invalid_url: 'Die Adresse von CNCjs ist ungültig.',
    unreachable: 'CNCjs antwortet nicht.',
    unauthorized: 'CNCjs hat den Benutzernamen oder das Passwort abgelehnt.',
    forbidden: 'CNCjs hat die Adresse von Gladys abgelehnt (Fernzugriff).',
    bad_answer: 'Die Adresse antwortet nicht wie CNCjs.',
  },
  es: {
    no_url: 'Introduzca la dirección de CNCjs.',
    invalid_url: 'La dirección de CNCjs no es válida.',
    unreachable: 'CNCjs no responde.',
    unauthorized: 'CNCjs ha rechazado el nombre de usuario o la contraseña.',
    forbidden: 'CNCjs ha rechazado la dirección de Gladys (acceso remoto).',
    bad_answer: 'La dirección no responde como CNCjs.',
  },
};

export function statusMessage(code) {
  return Object.fromEntries(
    Object.entries(STATUS_TEXT).map(([lang, table]) => [lang, table[code]]),
  );
}

/** "Test the connection": one line per machine. */
export const TEST_TEXT = {
  en: {
    ok: (count) => `CNCjs answers: ${count} machine(s) connected.`,
    machine: (port, type, state) => `${port} (${type}): ${state}`,
    job: (file, percent) => `  job ${file}, ${percent} %`,
    control: (on) => (on ? 'Remote control: allowed.' : 'Remote control: off (read only).'),
  },
  fr: {
    ok: (count) => `CNCjs répond : ${count} machine(s) connectée(s).`,
    machine: (port, type, state) => `${port} (${type}) : ${state}`,
    job: (file, percent) => `  travail ${file}, ${percent} %`,
    control: (on) =>
      on ? 'Pilotage à distance : autorisé.' : 'Pilotage à distance : désactivé (lecture seule).',
  },
  de: {
    ok: (count) => `CNCjs antwortet: ${count} Maschine(n) verbunden.`,
    machine: (port, type, state) => `${port} (${type}): ${state}`,
    job: (file, percent) => `  Auftrag ${file}, ${percent} %`,
    control: (on) => (on ? 'Fernsteuerung: erlaubt.' : 'Fernsteuerung: aus (nur lesen).'),
  },
  es: {
    ok: (count) => `CNCjs responde: ${count} máquina(s) conectada(s).`,
    machine: (port, type, state) => `${port} (${type}): ${state}`,
    job: (file, percent) => `  trabajo ${file}, ${percent} %`,
    control: (on) =>
      on ? 'Control remoto: permitido.' : 'Control remoto: desactivado (solo lectura).',
  },
};

export const DURATION = {
  en: { hours: (h, m) => `${h} h ${m} min`, minutes: (m) => `${m} min` },
  fr: { hours: (h, m) => `${h} h ${m} min`, minutes: (m) => `${m} min` },
  de: { hours: (h, m) => `${h} Std. ${m} Min.`, minutes: (m) => `${m} Min.` },
  es: { hours: (h, m) => `${h} h ${m} min`, minutes: (m) => `${m} min` },
};

/** 3900 s -> `1 h 05 min`; null -> ''. */
export function formatDuration(seconds, language) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return '';
  }
  const table = DURATION[language] ?? DURATION.en;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) {
    return table.minutes(minutes);
  }
  return table.hours(Math.floor(minutes / 60), String(minutes % 60).padStart(2, '0'));
}

/** Why a job is paused (src/cncjs/model.js pauseReason), also the job_paused filter. */
export const PAUSE_REASONS = {
  en: {
    user: 'Paused by a user',
    program: 'Program pause (M0/M1)',
    tool_change: 'Tool change (M6)',
    error: 'Controller error',
    door: 'Safety door open',
  },
  fr: {
    user: 'Pause demandée',
    program: 'Pause du programme (M0/M1)',
    tool_change: "Changement d'outil (M6)",
    error: 'Erreur du contrôleur',
    door: 'Porte de sécurité ouverte',
  },
  de: {
    user: 'Von Hand pausiert',
    program: 'Programmpause (M0/M1)',
    tool_change: 'Werkzeugwechsel (M6)',
    error: 'Fehler der Steuerung',
    door: 'Schutztür offen',
  },
  es: {
    user: 'Pausa solicitada',
    program: 'Pausa del programa (M0/M1)',
    tool_change: 'Cambio de herramienta (M6)',
    error: 'Error del controlador',
    door: 'Puerta de seguridad abierta',
  },
};
