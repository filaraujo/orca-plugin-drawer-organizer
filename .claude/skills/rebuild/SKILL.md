---
name: rebuild
description: Rebuild the plugin and install it into OrcaSlicer. Use when the user says "rebuild", "install", or wants to try a change in Orca.
---

Run `npm run install-plugin`: it builds and installs in one step (`npm run build` alone leaves Orca on the old copy).

Done when the output ends with `installed to …\OrcaSlicer\orca_plugins\drawer_insert`. Report that path in one line and that Orca needs a restart (or plugin reload) to pick it up.
