// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `machine`, "CNCjs
// machine".
//
// The Gladys device box already lists every feature. What the widget adds:
// the job at a glance (progress gauge, time left, work position as live
// tiles), its file, lines, elapsed time and end time, why it is paused, and —
// when remote control is allowed — the buttons that matter in the current
// state: pause, resume (with a confirmation: the spindle starts again) and
// stop (with a confirmation). Never a start button.
//
// Budget (8 components, 2 texts): five tiles, one status list, two buttons.
// The position tiles and the buttons can be hidden in the widget settings.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { WORKFLOW, jobHeld } from './cncjs/model.js';
import { AXES, deviceIds } from './devices.js';
import { WIDGET_KEY } from './hub.js';
import { DONE_TEXT, PAUSE_REASONS, STATE_LABELS, formatDuration } from './texts.js';

export { WIDGET_KEY };

export const TEXT = {
  pick: {
    en: 'Choose a CNCjs machine in the widget settings.',
    fr: 'Choisissez une machine CNCjs dans les réglages du widget.',
    de: 'Wähle eine CNCjs-Maschine in den Widget-Einstellungen.',
    es: 'Elija una máquina CNCjs en los ajustes del widget.',
  },
  unknown: {
    en: 'This machine is not known by the CNCjs integration anymore.',
    fr: "Cette machine n'est plus connue de l'intégration CNCjs.",
    de: 'Diese Maschine ist der CNCjs-Integration nicht mehr bekannt.',
    es: 'La integración CNCjs ya no conoce esta máquina.',
  },
  waiting: {
    en: 'Waiting for CNCjs to answer.',
    fr: "En attente d'une réponse de CNCjs.",
    de: 'Warte auf eine Antwort von CNCjs.',
    es: 'Esperando la respuesta de CNCjs.',
  },
  progress: { en: 'Progress', fr: 'Progression', de: 'Fortschritt', es: 'Progreso' },
  left: { en: 'Time left', fr: 'Restant', de: 'Restzeit', es: 'Restante' },
  work: { en: 'Work', fr: 'Travail', de: 'Werkstück', es: 'Trabajo' },
  state: { en: 'State', fr: 'État', de: 'Status', es: 'Estado' },
  file: { en: 'File', fr: 'Fichier', de: 'Datei', es: 'Archivo' },
  lines: { en: 'Lines', fr: 'Lignes', de: 'Zeilen', es: 'Líneas' },
  elapsed: { en: 'Elapsed', fr: 'Écoulé', de: 'Verstrichen', es: 'Transcurrido' },
  finish: { en: 'Ends at', fr: 'Fin vers', de: 'Fertig um', es: 'Termina a las' },
  reason: { en: 'Paused', fr: 'Pause', de: 'Pausiert', es: 'En pausa' },
  pause: { en: 'Pause', fr: 'Pause', de: 'Pausieren', es: 'Pausar' },
  resume: { en: 'Resume', fr: 'Reprendre', de: 'Fortsetzen', es: 'Reanudar' },
  stop: { en: 'Stop', fr: 'Arrêter', de: 'Stoppen', es: 'Detener' },
};

const STATE_COLORS = {
  idle: WIDGET_COLORS.SUCCESS,
  run: WIDGET_COLORS.PRIMARY,
  hold: WIDGET_COLORS.WARNING,
  jog: WIDGET_COLORS.INFO,
  alarm: WIDGET_COLORS.DANGER,
  door: WIDGET_COLORS.WARNING,
  check: WIDGET_COLORS.INFO,
  home: WIDGET_COLORS.INFO,
  sleep: WIDGET_COLORS.NEUTRAL,
  connecting: WIDGET_COLORS.NEUTRAL,
  disconnected: WIDGET_COLORS.NEUTRAL,
  unreachable: WIDGET_COLORS.DANGER,
  unauthorized: WIDGET_COLORS.DANGER,
};

export const WIDGET_ACTIONS = ['pause', 'resume', 'stop'];

// Widget settings defaults, mirrored by the manifest.
export const WIDGET_DEFAULTS = { show_positions: true, show_buttons: true };

const pick = (table, language) => table[language] ?? table.en;
const textOnly = (text, ttl = 60) => ({
  ttl_seconds: ttl,
  components: [{ type: 'text', variant: 'body', text }],
});
const enabled = (value, fallback) =>
  value === undefined || value === null || value === ''
    ? fallback
    : value === true || value === 'true';

function clockTime(date, language) {
  try {
    return date.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' });
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

/** The machine of the widget settings, or null. */
export function machineOfSettings(hub, settings) {
  return (
    [...hub.machines.values()].find(
      (m) => deviceIds(hub.gladys, m.port).device === settings.device,
    ) ?? null
  );
}

/**
 * The widget content for a machine.
 * @param {object} hub
 * @param {{ settings?: object, language?: string }} request
 */
export function buildContent(hub, { settings = {}, language = 'en' }) {
  const lang = STATE_LABELS[language] ? language : 'en';
  if (typeof settings.device !== 'string' || settings.device === '') {
    return textOnly(pick(TEXT.pick, lang), 300);
  }
  const machine = machineOfSettings(hub, settings);
  if (!machine) {
    return textOnly(pick(TEXT.unknown, lang), 300);
  }
  const snapshot = machine.current;
  if (!snapshot) {
    return textOnly(pick(TEXT.waiting, lang), 30);
  }
  const ids = deviceIds(hub.gladys, machine.port);
  const active = snapshot.connected && snapshot.workflow !== WORKFLOW.idle;
  const held = active && jobHeld(snapshot);

  const components = [
    {
      type: 'gauge',
      label: pick(TEXT.progress, lang),
      device_feature: ids.feature('progress'),
      color: WIDGET_COLORS.PRIMARY,
    },
    { type: 'value', label: pick(TEXT.left, lang), device_feature: ids.feature('time_left') },
  ];
  if (enabled(settings.show_positions, WIDGET_DEFAULTS.show_positions)) {
    for (const axis of AXES) {
      components.push({
        type: 'value',
        label: `${axis.toUpperCase()} ${pick(TEXT.work, lang)}`,
        device_feature: ids.feature(`wpos_${axis}`),
        icon: 'crosshair',
      });
    }
  }

  const items = [
    {
      label: pick(TEXT.state, lang),
      value: STATE_LABELS[lang][snapshot.state].slice(0, 40),
      color: STATE_COLORS[snapshot.state],
    },
  ];
  if (snapshot.connected && snapshot.file) {
    items.push({ label: pick(TEXT.file, lang), value: snapshot.file.slice(0, 40), icon: 'file' });
  }
  if (held && snapshot.pauseReason) {
    const reason = PAUSE_REASONS[lang][snapshot.pauseReason];
    const detail = snapshot.pauseMessage ? `${reason}: ${snapshot.pauseMessage}` : reason;
    items.push({
      label: pick(TEXT.reason, lang),
      value: detail.slice(0, 40),
      icon: 'pause-circle',
    });
  }
  if (active && snapshot.total > 0) {
    items.push({
      label: pick(TEXT.lines, lang),
      value: `${snapshot.sent} / ${snapshot.total}`,
      icon: 'list',
    });
  }
  if (active || snapshot.finished) {
    items.push({
      label: pick(TEXT.elapsed, lang),
      value: formatDuration(snapshot.elapsedMs / 1000, lang) || '0 min',
      icon: 'clock',
    });
  }
  if (active && !held && snapshot.remainingMs > 0) {
    items.push({
      label: pick(TEXT.finish, lang),
      value: clockTime(new Date(hub.now() + snapshot.remainingMs), lang),
      icon: 'flag',
    });
  }
  components.push({ type: 'status', items: items.slice(0, 10) });

  if (
    hub.config.allowControl &&
    snapshot.connected &&
    enabled(settings.show_buttons, WIDGET_DEFAULTS.show_buttons)
  ) {
    const button = (key, icon, { style, confirm = false } = {}) => ({
      type: 'button',
      label: pick(TEXT[key], lang),
      icon,
      ...(style ? { style } : {}),
      action: confirm ? { key, confirm: true } : { key },
    });
    const stop = button('stop', 'square', { style: 'danger', confirm: true });
    if (held) {
      components.push(button('resume', 'play', { confirm: true }), stop);
    } else if (active) {
      components.push(button('pause', 'pause'), stop);
    } else if (['run', 'jog', 'home'].includes(snapshot.state)) {
      components.push(button('pause', 'pause'));
    }
  }

  return { ttl_seconds: active ? 30 : 300, components };
}

export const WIDGETS = {
  [WIDGET_KEY]: {
    get(hub, request) {
      return buildContent(hub, request ?? {});
    },

    /** Resolves the toast (green); a refusal throws an ActionFailure (red). */
    async action(hub, { actionKey, settings = {} }) {
      await hub.control(settings.device, actionKey);
      return DONE_TEXT[actionKey];
    },
  },
};
