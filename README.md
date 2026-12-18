# Drawer Organizer (OrcaSlicer plugin)

Design cabinet drawer inserts inside OrcaSlicer, split them into tiles that fit your printer bed, and export the tiles as STLs.

![The cutlery tray example, split into four tiles](docs/guide/img/example-cutlery-tray.png)

**Try it in your browser:** <https://drawers.exactfit.design/>. It's the same app, no OrcaSlicer needed. Designs and settings stay in that browser, and an export downloads a zip.

**[Glossary](GLOSSARY.md)**: compartment, tile and seam, as the code and issues use them.

**[User guide](docs/guide/README.md)**: install, your first insert, every setting with pictures, printing tips, how it works, FAQ. The app has it too, in Home's **Guide** tab.

## Requirements

- **OrcaSlicer 2.5.0** or later, the first release that installs Orca Cloud plugins.
- An [Orca Cloud](https://cloud.orcaslicer.com) account, signed in both on the website and in OrcaSlicer.
- An internet connection: the plugin loads the app from <https://drawers.exactfit.design/>.

## Install

Drawer Organizer installs from the Orca Cloud **Plugin Hub**:

1. On [Orca Cloud](https://cloud.orcaslicer.com), open **Plugins → Plugin Hub**, find **Drawer Organizer** and press **Subscribe**. (**File → Plugins → Browse plugins** in OrcaSlicer opens the same hub.)
2. In OrcaSlicer, sign in with the same account, open **File → Plugins**, press **Refresh** if needed, and tick **Activate**.
3. Open the **Drawer Organizer** tab in the top bar.

Updates come through the hub, and saved designs are kept.

If the app can't be reached, the tab says so and offers *Try again*. If the installed plugin is too old for the app, the app says to update the plugin from the hub.

The plugin used to be called Drawer Insert; its key is still `drawer_insert`. Orca installs hub plugins in a separate folder from hand-installed ones, so the hub copy may not find the designs of an older copy you installed by hand. Before you switch, export your designs with **Design file** on. See [Install](docs/guide/install.md).

## Use

1. **Home**: start a design from the drawer's inner size and your printer bed, or from an example.
2. **Plan**: slice compartments, drag dividers, set their heights and finger notches.
3. **3D**: check the model and its tiles, exploded or assembled.
4. **Export**: pick the tiles; they download as one zip, one STL per tile.

The [user guide](docs/guide/README.md) walks through it step by step, and its [Settings](docs/guide/settings.md) page lists every setting and its default.

## Contributing

- [Architecture](docs/architecture.md): how the app, the generator, the Worker and the plugin fit together, and notes on Orca's plugin API.
- [Development](docs/development.md): scripts, tests, accounts locally, running in OrcaSlicer against a local app.
- [Release](docs/release.md): versions, the Plugin Hub upload and the hub listing.
- [Decisions](docs/adr/) and [agent notes](AGENTS.md).

## License

[MIT](LICENSE)
