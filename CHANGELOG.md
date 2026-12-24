# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

### Added

- First version of the CNCjs integration: one device per serial port open in
  CNCjs (Grbl, Smoothieware, TinyG, g2core, Marlin) with the machine state,
  the connection to CNCjs, the G-code file, the job progress, the lines sent
  and in the job, the elapsed time and the time left, and the machine and work
  positions X, Y, Z in millimetres. A machine switched off keeps its device.
- Scene triggers: job started, job finished (completed, stopped or
  interrupted), job paused (by a user, the program, a tool change, an error
  or the safety door) and machine in alarm.
- Remote control, off by default: a pause button on the device, a scene action
  to pause, resume or stop a job, never to start one.
- A dashboard widget: progress, time left, work position, why the job is
  paused, when it should end, and the pause, resume and stop buttons
  (confirmed) when remote control is allowed.
- CNCjs user accounts are supported (user name and password); "Test the
  connection" lists the machines and their jobs.
- Texts and documentation in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-cncjs/commits/main
