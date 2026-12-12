# Practice Metronome

PAn offline-capable metronome PWA with audio, vibration (where supported), flashing beats, pendulum, and tempo presets.

For offline use, visit the hosted site once while online and allow the service worker to install. When changing cached application files, increment CACHE in sw.js to invalidate older cached assets.

Vibration support depends on device/browser settings and may be disabled by Do Not Disturb.
