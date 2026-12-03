# Install

## What you need

- A current **OrcaSlicer Nightly** build. Plugins on Orca Cloud are in beta, and for now only Nightly builds can install them.
- An [Orca Cloud](https://cloud.orcaslicer.com) account, signed in both on the website and in OrcaSlicer.
- An internet connection. The tab loads the app from <https://drawer-organizer.exact-fit.workers.dev/>, so it is always the latest version.

## Install from the Plugin Hub

1. Sign in at [Orca Cloud](https://cloud.orcaslicer.com), open **Plugins → Plugin Hub**, find **Drawer Organizer** and press **Subscribe**. (In OrcaSlicer, **File → Plugins → Browse plugins** opens the same hub.)
2. In OrcaSlicer, sign in with the same Orca Cloud account.
3. Open **File → Plugins**. Press **Refresh** if Drawer Organizer isn't listed yet, then tick **Activate**.
4. Open the **Drawer Organizer** tab in the top bar.

> **Screenshot needed:** `screenshots/plugins-dialog.png`. **File → Plugins** with Drawer Organizer listed from the hub and **Activate** ticked, its name, version and description showing.

> **Screenshot needed:** `screenshots/tab.png`. The OrcaSlicer top bar with the Drawer Organizer tab open on Home, no designs yet.

New versions come through the hub, and your designs and settings are kept. Hub plugins load only while you're signed in: signing out of Orca Cloud unloads them.

If you installed the plugin by hand before, the hub copy may not see that copy's designs, because Orca keeps hub plugins in a folder of their own. Before you switch: open each design you want to keep, export it with **Design file** turned on, then remove the hand-installed copy (below) and activate the hub one. Open the saved files with **Open design file…** on Home.

## Permissions

The plugin asks for none. Your designs and settings live in the plugin's own storage folder, and exports are a zip download.

## Remove

Unsubscribe or delete the plugin in **File → Plugins**. Unsubscribing on the Orca Cloud website alone doesn't remove it from OrcaSlicer. Your designs stay in the plugin's storage folder inside Orca's data folder until you delete them.
