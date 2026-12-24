// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+).
//
// `control_job`: pause, resume or stop the job of a machine. Refused (the
// action fails, the scene logs it and goes on) when remote control is off,
// when there is nothing to pause, resume or stop, or when CNCjs does not
// confirm. Starting a job is not offered, on purpose: someone must be at the
// machine.
//
// The triggers (`job_started`, `job_finished`...) come from the state CNCjs
// reports, never as an echo of these actions.
// -----------------------------------------------------------------------------

import { COMMANDS } from './hub.js';
import { ActionFailure, failure } from './texts.js';

export const SCENE_ACTIONS = {
  async control_job(hub, { fields }) {
    const command = fields.command;
    if (!COMMANDS.includes(command)) {
      throw new ActionFailure(failure('unknown_command'));
    }
    await hub.control(fields.device, command);
    return {};
  },
};
