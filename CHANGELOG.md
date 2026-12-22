# Changelog

Versions follow `package.json`. From 0.1.0 on, entries are the PR titles ([Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)); see `AGENTS.md`.

## [0.47.0](https://github.com/filaraujo/orca-plugin-drawer-organizer/compare/v0.46.3...v0.47.0) (2026-12-22)


### Features

* **editor:** show a piece's outer size, with an Outer / Inner switch ([#559](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/559)) ([#561](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/561)) ([212e0b5](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/212e0b51e4d94745cd6d4714f57160da10040dff))


### Bug Fixes

* **editor:** any wall seam selects and takes a finger notch ([#560](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/560)) ([#563](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/563)) ([9d2e9b7](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/9d2e9b730e22827f79f4a19bffc25924b54b4a3b))
* **generator:** a notch beside a seam is centred in its compartments ([#562](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/562)) ([#565](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/565)) ([8082c5c](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/8082c5c780445ed23ca6c6eb8ba1177e5816e912))

## [0.46.3](https://github.com/filaraujo/orca-plugin-drawer-organizer/compare/v0.46.2...v0.46.3) (2026-12-21)


### Bug Fixes

* **home:** keep the projects column signed out, so sign-in doesn't jump ([#548](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/548)) ([#549](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/549)) ([b5c9e34](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/b5c9e345e802bfbb59c7551c624af4903a50cf61))
* **home:** sign-in dialog shows provider logos, not text badges ([#550](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/550)) ([#554](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/554)) ([d4ba7fd](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/d4ba7fdb07e79626c84fe680e3c6c8d0d8303755))


### Performance Improvements

* **editor:** edits no longer freeze the ui while the 3D builds ([#552](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/552)) ([#556](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/556)) ([391d421](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/391d421ae31b7f4a6030ce72b93d1b7df408e175))
* **generator:** a scoop builds about a third faster, its cove one mesh ([#553](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/553)) ([#557](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/557)) ([78eca32](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/78eca320ab0e85490d919e803d06b630291e5e2e))
* home thumbnails skip the 3D build, full builds 20-25% faster ([#555](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/555)) ([12c36b9](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/12c36b9731ba3f806f501eb39005a1c4d50d6707))

## [0.46.2](https://github.com/filaraujo/orca-plugin-drawer-organizer/compare/v0.46.1...v0.46.2) (2026-12-21)


### Bug Fixes

* **home:** first sign-in strip's count follows designs left unsynced ([#540](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/540)) ([#546](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/546)) ([42cccb7](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/42cccb7120367bd07515b12523ab293961588b53))

## [0.46.1](https://github.com/filaraujo/orca-plugin-drawer-organizer/compare/v0.46.0...v0.46.1) (2026-12-20)


### Bug Fixes

* **host:** app keeps its own look in Orca's tab, not teal buttons ([#543](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/543)) ([76c2017](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/76c201743d6047b935a7160361c6dbcc2de0e4a3))

## [0.46.0](https://github.com/filaraujo/orca-plugin-drawer-organizer/compare/v0.45.0...v0.46.0) (2026-12-20)


### Features

* lint the app for accessibility ([#541](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/541)) ([#542](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/542)) ([4e0f401](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/4e0f401411b63aeed4a6e38629e9fb75c0de79fe))


### Bug Fixes

* **editor:** back into a design deleted elsewhere goes home ([#482](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/482)) ([#494](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/494)) ([c0c3f4b](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/c0c3f4bb6ef05032091d2737b543ba92957171bd))
* **editor:** esc closes a newer popover or edit before the legend ([#535](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/535)) ([#538](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/538)) ([2c47cf7](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/2c47cf7ae8f34084e00d399e20a91d1475bb936b))
* **editor:** one esc closes only the last thing opened ([#532](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/532)) ([#534](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/534)) ([8b01d1a](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/8b01d1a96b5aee8a44d87f41e66e33b4b3650dfe))
* **editor:** option field takes arrow keys only while focused ([#536](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/536)) ([#537](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/537)) ([989a4cb](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/989a4cb8d397e0212569c21365d7c5c96ead5700))
* **editor:** split click isn't lost after a refused width ([#478](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/478)) ([#500](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/500)) ([50ee57a](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/50ee57aab9b62877d01cb13b7cfd27caff5139f0))
* **editor:** undo clears the finger notch error ([#479](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/479)) ([#489](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/489)) ([04bfdcc](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/04bfdcc4e1164fd53a47b4b6d74571bd2ca6e86f))
* **home:** esc closes only the move to project submenu ([#527](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/527)) ([#530](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/530)) ([0e0945e](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/0e0945e74636a2c140028b832ff0e1d826e11db9))
* **home:** move to project replaces its menu on a phone ([#531](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/531)) ([#533](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/533)) ([e148ce1](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/e148ce1b13ace6d2bfc9efa00d5aff50b50e99c3))
* **home:** project menu stays inside a narrow window ([#526](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/526)) ([#529](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/529)) ([7c99803](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/7c9980342e8d9a9c9266de3610048d251a557569))
* **home:** show them leaves a project to reach the not synced designs ([#517](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/517)) ([#539](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/539)) ([caf45d4](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/caf45d4e9d81bf60c5e31eb472bff049cbdd6bf4))
* **plan:** hidden size labels let taps through ([#499](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/499)) ([#501](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/501)) ([741fbcd](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/741fbcdee738056be4191e84744739c2fb586923))
* **plan:** wall grips white again, not solid black ([#498](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/498)) ([10fd746](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/10fd746ee22ff1847b80e0861a27ab1efa33daf0))
* send project moves before deleting a project, retry failed moves ([#484](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/484)) ([#485](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/485)) ([26f64f3](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/26f64f3c40d5cbecc4d13aea60a9c354f4cd746f))
* show an error instead of the prerendered page when wasm fails ([#481](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/481)) ([#491](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/491)) ([09c1aca](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/09c1acab07b6049ccfa1bb82a6e7ef5c5c8c67fb))

## [0.45.0](https://github.com/filaraujo/orca-plugin-drawer-organizer/compare/v0.44.0...v0.45.0) (2026-12-19)


### Features

* **editor:** one finger notch per compartment along a wall seam ([#455](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/455)) ([#459](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/459)) ([c2d5af5](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/c2d5af517728f6a571f3a7e0d7dc7d6dad1676b3))


### Bug Fixes

* **editor:** a notch added to a short divider narrows to fit it ([#452](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/452)) ([#453](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/453)) ([a144bff](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/a144bff3d44e1391efbe49d2bb26a4ca78c0d3ed))
* **editor:** offer a divider its own notch when the default is too big ([#454](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/454)) ([#458](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/458)) ([132854c](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/132854cb78000bee6e4f5b4210437889b982cf1d))

## [0.44.0](https://github.com/filaraujo/orca-plugin-drawer-organizer/compare/v0.43.0...v0.44.0) (2026-12-19)


### Features

* **editor:** give one divider its own finger notch width and depth ([#433](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/433)) ([#446](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/446)) ([4252388](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/425238866c0914fea9baf94bf1b3cdcd0ba6d2ff))
* every route is a landing page with its own head ([#397](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/397)) ([#426](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/426)) ([d1b2e10](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/d1b2e1011175d35da4104ec23b52e593ada22c18))
* **home:** group designs into projects ([#399](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/399)) ([#414](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/414)) ([a523fb5](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/a523fb57a2597f84303fa96c17eaff53c315662f))
* **home:** tell new visitors what the app does ([#401](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/401)) ([7fbb998](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/7fbb998cfb766bcb9bb4c4a15d3c371099a1b34a))


### Bug Fixes

* a new design uploads once when the reply to its upload is lost ([#395](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/395)) ([#402](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/402)) ([41bff6d](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/41bff6dd29eff10f390b8e5e676ddbce3e4fb394))
* back keeps a home rename, project delete keeps moved-out designs ([#447](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/447)) ([#449](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/449)) ([2cde4aa](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/2cde4aa57c05e46b2ff0f81ca3a49e9146bf658d))
* **home:** remove the account cap on synced designs ([#398](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/398)) ([#408](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/408)) ([c49b279](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/c49b279aa1fd81c1456fa799f4bc3698d472c5fa))
* **home:** sign in fits on phone screens ([#403](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/403)) ([d41501d](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/d41501de37608eb15c35c578993e78acc01a9781))
* **settings:** controls fit on phone screens ([#407](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/407)) ([#406](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/406)) ([7e658ab](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/7e658abffd58946406fc8dee68b1a2f99496f2df))

## [0.43.0](https://github.com/filaraujo/orca-plugin-drawer-organizer/compare/v0.42.0...v0.43.0) (2026-12-18)


### Features

* search engines and link previews can read every page ([#393](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/393)) ([683aaad](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/683aaad3009788e16bf770f6b740a181611cf457))


### Bug Fixes

* no duplicate or conflict copies with the app open in two tabs ([#392](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/392)) ([#394](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/394)) ([05a975e](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/05a975e1106b643f4c37e251541efe1ac6af9fe2))


### Performance Improvements

* **generator:** cutlery tray story 3.5× faster, off its CI timeout ([#389](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/389)) ([#390](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/390)) ([4b513df](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/4b513df61f7a15a61c80c322e48cf1696c368112))

## [0.42.0](https://github.com/filaraujo/orca-plugin-drawer-organizer/compare/v0.41.0...v0.42.0) (2026-12-18)


### Features

* forget deleted designs after 30 days ([#383](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/383)) ([#386](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/386)) ([4fbec9c](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/4fbec9cc972bba4dcfe8a367da5ec77e2478fbaa))
* **home:** choose which designs sync with a Sync toggle in each menu ([#379](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/379)) ([#385](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/385)) ([1ff7db2](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/1ff7db2bd46ab45277e28a7fa81036a3d3729507))
* **home:** synced and not synced designs in separate groups ([#378](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/378)) ([#381](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/381)) ([911d0f7](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/911d0f77394704f329382cf0a1a7fca40d101c7e))
* **settings:** general sections as cards, copy and reset over them ([#382](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/382)) ([#387](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/387)) ([5e64564](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/5e6456496091cc8351ee9a3a9845096e3a394b64))
* **settings:** see signed-in devices and sign any of them out ([#338](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/338)) ([#380](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/380)) ([d5ae4f0](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/d5ae4f0d4e436c4793510af4732469f7f1b3c64f))

## [0.41.0](https://github.com/filaraujo/orca-plugin-drawer-organizer/compare/v0.40.0...v0.41.0) (2026-12-18)


### Features

* new designs fit the drawer with 2 mm side clearance and none on top ([#368](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/368)) ([c86eb0d](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/c86eb0d05826d7b5db0130e9e9324bd660236868))
* **settings:** rename the gap between tiles setting to seam gap ([#349](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/349)) ([#371](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/371)) ([ab2f51a](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/ab2f51ab46246b1ccd8a8537f5eaf3cf43ecac0d))


### Bug Fixes

* **generator:** a notch lip runs into the wall top with no ledge ([#363](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/363)) ([#365](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/365)) ([3094041](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/3094041db27a68488af750fd1859f97190a28823))
* **generator:** leave out notches a butting divider would block ([#302](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/302)) ([#375](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/375)) ([4e4c3be](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/4e4c3bed5741e4e39f5cbe31e3bf0955728496d5))
* **plan:** join on a seam stretch works after a wall push ([#347](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/347)) ([#376](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/376)) ([bc61c7c](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/bc61c7cb0d7ab5fde34310536ec5b690e024a070))


### Reverts

* hub listing pictures load from raw GitHub again ([#364](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/364)) ([#366](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/366)) ([69bdb25](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/69bdb25664967c4ee2ce9a54649077ceeca28057))

## [0.40.0](https://github.com/filaraujo/orca-plugin-drawer-organizer/compare/v0.39.1...v0.40.0) (2026-12-18)


### Features

* one drawer icon for Orca's tab, the hub, the site and its header ([#358](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/358)) ([f4e4bf3](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/f4e4bf392f6e1125b1611d8504ed590004351c36))
* pull other machines' edits while the app is open ([#337](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/337)) ([#359](https://github.com/filaraujo/orca-plugin-drawer-organizer/issues/359)) ([543d4c2](https://github.com/filaraujo/orca-plugin-drawer-organizer/commit/543d4c2bb93ebeac9c3835f2d0cfe5f31b20b665))

## 0.39.1

### Bug Fixes

- **home:** page background stays light past the first screen

## 0.39.0

### Features

- sign-in pages in the browser look like the app, with shorter wording

## 0.38.2

### Bug Fixes

- **plan:** seam Merge makes the two compartments one, offered only when one sits each side

## 0.38.1

### Bug Fixes

- **settings:** labels sit on the first line of their controls, which now wrap

## 0.38.0

### Features

- accounts that sign in and sync your designs across machines (#320)

## 0.37.1

### Bug Fixes

- **settings:** header buttons no longer take the editor tray's style, so labels fit

## 0.37.0

### Features

- **home:** analytics events for designs, exports and guide pages (#311)

## 0.36.0

### Features

- **home:** load Google Tag Manager on the app page

## 0.35.0

### Features

- **generator:** top edge finish on finger notch edges open to air

## 0.34.0

### Features

- **editor:** seams take a finger notch, one per stretch between two pieces (#306)

## 0.33.0

### Features

- **3d:** edge lines along the scoop

## 0.32.1

### Bug Fixes

- **generator:** square top edges where walls meet back to back (#304)

## 0.32.0

### Features

- **generator:** cove and catenary notches with rounded lips (#300)

## 0.31.0

### Features

- **settings:** new designs default to 6 mm walls and a 3 mm floor

## 0.30.1

### Bug Fixes

- **editor:** piece and tile names underlined in their colour, not dotted

## 0.30.0

### Features

- **generator:** half seam walls, one wall thick back to back

## 0.29.2

### Bug Fixes

- **plan:** piece letters stay put when pieces split, merge or move (#230)

## 0.29.1

### Bug Fixes

- **home:** tighter, squarer design thumbnails

## 0.29.0

### ⚠ BREAKING CHANGES

- **plan:** designs with stepped walls, merged cells, crossing cuts or links open simplified, not as saved

### Features

- **plan:** drop older shapes; old files open simplified (#278)

## 0.28.5

### Bug Fixes

- **editor:** a wall between merged pieces' columns resizes and merges

## 0.28.4

### Bug Fixes

- **editor:** size picker leaves a wall on the drawer's edge fixed

## 0.28.3

### Bug Fixes

- **plan:** a split in a merged piece keeps both parts, new wall joined

## 0.28.2

### Bug Fixes

- **editor:** Size row moves a divider inside a free piece again

## 0.28.1

### Bug Fixes

- **editor:** an emptied Wall field no longer loses the free pieces

## 0.28.0

### Features

- **editor:** trackpad pinch zooms the plan and 3D views

## 0.27.5

### Bug Fixes

- **plan:** auto seam offers Join, no Make it a seam first (#283)

## 0.27.4

### Bug Fixes

- **plan:** size row moves whole divider; plan code shared, split (#277)

## 0.27.3

### Performance Improvements

- **plan:** edits stay fast on big layouts (#272)

## 0.27.2

### Performance Improvements

- **editor:** render once per change, no hidden work mid-drag (#270)

## 0.27.1

### Performance Improvements

- **editor:** drag frames build the plan only, 3d on release (#271)

## 0.27.0

### Features

- **plan:** split v2 L shapes into rectangles on load (#264)

## 0.26.11

### Bug Fixes

- **plan:** tap a seam's stretch between two pieces to join them (#259)

## 0.26.10

### Bug Fixes

- **plan:** merge across a too-big seam makes it a join (#254)

## 0.26.9

### Bug Fixes

- **plan:** merge across a seam keeps each piece's joins (#253)

## 0.26.8

### Bug Fixes

- **plan:** size labels clear of floor seams through them (#244)

## 0.26.7

### Bug Fixes

- **plan:** floor seam where a stepped seam's wall jogs away (#242)

## 0.26.6

### Bug Fixes

- **plan:** merge in a piece moves no other ratio divider (#241)

## 0.26.5

### Bug Fixes

- **plan:** merge keeps neighbouring pieces' seams in place (#233)

## 0.26.4

### Bug Fixes

- **plan:** merging two pieces joins the wall between them, no seam (#231)

## 0.26.3

### Bug Fixes

- **plan:** separate splits only that piece, not its neighbours (#227)

## 0.26.2

### Bug Fixes

- **plan:** merge across a seam joins whole pieces (#226)

## 0.26.1

### Bug Fixes

- **plan:** select a seam by tapping its line, no seam buttons (#224)

## 0.26.0

### Features

- **plan:** a seam button selects seams for Join and Merge (#222)

## 0.25.3

### Bug Fixes

- **plan:** pieces sharing a full edge can be merged (#219)

## 0.25.2

### Bug Fixes

- **plan:** a valid piece's click opens no strip tooltip (#218)

## 0.25.1

### Bug Fixes

- **plan:** free pieces: follow-up fixes from the #215 review (#216)

## 0.25.0

### Features

- **plan:** free pieces: walls push and pull only what they touch (#214)

## 0.24.5

### Bug Fixes

- **editor:** a snapped piece-wall drag lands exactly in line (#212)

## 0.24.4

### Bug Fixes

- **plan:** lock joins a seam to the line on its axis (#207)

## 0.24.3

### Bug Fixes

- **plan:** seams between compartments are never drawn dashed (#209)

## 0.24.2

### Bug Fixes

- **editor:** separate a divider inside a piece the tile plan cuts (#206)

## 0.24.1

### Bug Fixes

- **plan:** a break survives dragging the wall it crosses (#204)

## 0.24.0

### Features

- **editor:** redesign 2D planner interactions: pieces own their walls, seams, gaps and an action bar (#202)

## 0.23.0

### Features

- **editor:** merged compartment: Size rows and split (#199)

## 0.22.0

### Features

- **editor:** per-part remove, height, notch and tile seam (#188)

### Bug Fixes

- **generator:** where walls run through a crossing (+, or a pair through a cut), the divider's stretch there stands as tall as they are, so a lower divider no longer leaves a slot in them; tiles of designs with such a crossing export a different STL (#188)

## 0.21.0

### Features

- **editor:** merge compartments with shift-click (#182)

## 0.20.0

### Features

- **editor:** crossing marks and flip (#181)

## 0.19.0

### Features

- **editor:** whole-wall select and compartment edges (#180)

## 0.18.0

### Features

- **plan:** crossing links in the layout model (#179)

## 0.17.6

### Bug Fixes

- **editor:** piece wall highlight skips the jog at a moved wall (#175)

## 0.17.5

### Bug Fixes

- **editor:** outline, size, pick and draw moved-segment pieces (#173)

## 0.17.4

### Bug Fixes

- **3d:** cut wall faces only along each divider, clearer palette (#120)

## 0.17.3

### Bug Fixes

- **generator:** weld near-duplicate vertices at seams and jogs (#159)

## 0.17.2

### Bug Fixes

- **editor:** a seam wall selects the whole wall of its piece (#167)

## 0.17.1

### Bug Fixes

- **generator:** close stepped-wall tiles and space forced seams (#164)

## 0.17.0

### Features

- **editor:** show notched compartments in plan, strip and 3D (#152)

## 0.16.0

### Features

- **editor:** drag or type a wall segment on its own (#151)

## 0.14.0

### Features

- **generator:** build stepped walls and tile across notches (#149)

### Bug Fixes

- **generator:** a top edge finish no longer exports an empty STL for a tile with no divider on it (main did in 263 of 1040 cases)

## 0.13.2

### Bug Fixes

- **generator:** segment room ignores rounding slivers at its ends (#162)

## 0.13.1

### Bug Fixes

- **generator:** segments under 5 mm can't move or leave a slot (#156)

## 0.13.0

### Features

- **editor:** click a selected wall again to select one segment (#150)

## 0.12.0

### Features

- **generator:** per-segment wall offsets in the layout model (#148)

## 0.11.1

### Bug Fixes

- **plan:** selected compartment outline sits exactly on its walls (#139)

## 0.11.0

### Features

- **editor:** letter printed pieces A, B… and name tiles A.1, A.2 (#122)

## 0.10.1

### Bug Fixes

- **editor:** refuse typed sizes the seams can't hold (#141, #142)

## 0.10.0

### Features

- **editor:** compact pickers with flat glyphs, no 3D trays (#140)

## 0.9.0

### Features

- **editor:** set a compartment's width and depth in Selection (#134)

## 0.8.0

### Features

- **home:** red badge for designs that fail to generate (#130)

## 0.7.3

### Bug Fixes

- **export:** non-ASCII design names export on both hosts (#129)

## 0.7.2

### Bug Fixes

- **editor:** strip shows one card per printed piece (#125)

## 0.7.1

### Bug Fixes

- **plan:** compartments joined by a shared wall share one colour (#123)

## 0.7.0

### Features

- **editor:** strip shows one card per compartment, not tiles (#117)

## 0.6.11

### Bug Fixes

- guide renders colour wall faces by compartment, like 3D (#118)

## 0.6.10

### Bug Fixes

- **plan:** compartment colours apart from tile colours and grey (#112)

## 0.6.9

### Bug Fixes

- **home:** version number at the right end of the Home header (#113)

## 0.6.8

### Bug Fixes

- **3d:** wall faces take the colour of the compartment they face (#111)

## 0.6.7

### Bug Fixes

- each compartment in its own color on every tile it spans (#105)

## 0.6.6

### Bug Fixes

- **editor:** split and seam pictures match the split on the plan (#108)

## 0.6.5

### Bug Fixes

- **plan:** one color per compartment, no tint per print tile (#100)

## 0.6.4

### Bug Fixes

- **editor:** hovering columns or rows previews that split (#101)

## 0.6.3

### Continuous Integration

- plugin hub publish from a release: published workflow (#94)

## 0.6.2

### Bug Fixes

- **home:** guide links stay in orca's tab, odd paths open home (#79)

## 0.6.1

### Bug Fixes

- **host:** hub installs find the old drawer_insert designs (#77)

## 0.6.0

### Features

- **home:** in-app user guide tab, guide routes, editor ? button (#79)

## 0.5.1

### Bug Fixes

- **host:** plugin file is drawer-organizer_any.py, one for all os (#77)

## 0.5.0

### Features

- user guide with generated pictures, drawer organizer name (#62)

## 0.4.0

### Features

- **host:** thin plugin loads the hosted app, python keeps storage (#74)

## 0.3.0

### Features

- **host:** publish the web app to GitHub Pages, same UI, browser host (#64)

## 0.2.0

### Features

- **export:** tiles on a mini plan, folder box, picture toggles (#48)

## 0.1.0

Everything before the convention, tagged `v0.1.0`.

### Features

- Walking skeleton: Drawer Insert tab, manifold WASM, STL export bridge (#13)
- **editor:** single tray from the new-design form, Save As export (#14)
- **plan:** nested split layout editor (#15)
- **generator:** automatic split into tiles and multi-tile export (#16)
- **generator:** manual seams and oversized compartments (#7)
- **editor:** divider heights with a default and per-divider override (#5)
- **home:** save and reopen designs, user defaults (#8)
- **generator:** finger notches on inner dividers (#9)
- **editor:** undo and redo (#12)
- **editor:** locked UI design for Home and the canvas + inspector editor (#22)
- **generator:** lower default dividers and junction finishes (#24)
- **generator:** scoop fillet and top edge finish (#10)
- **editor:** swap 3D preview and plan; wheel zoom replaces the zoom control (#25)
- **plan:** reset view button; zoom kept across swaps
- **generator:** closed tiles for every template and finish (#29)
- **editor:** layered plan + 3D view with exploded tiles (#26)
- **plan:** tiles as pieces with gap seams, 3 px dividers, bare tags (#34)
- **plan:** add dividers by slicing from the edge (#35)
- **3d:** plan-style model, ids on the floor, teal selection (#36)
- **home:** compact W × D × H boxes, estimate in Create (#32)
- **settings:** property rows, picture pickers, default printer bed (#33)
- **editor:** tiles bar with square items, problems behind a click (#40)
- **editor:** Design tab collapsed sections and picture controls (#42)
- **editor:** legend popover by reset, no legend row (#46)
- **editor:** picture segmented control replaces picture tiles (#44)
- **home:** plan-view thumbnails, example cards, two-line design rows (#49)
- **editor:** Selection tab Figma panel, filled fields, +/− overrides (#41)

### Fixes

- **editor:** show the finish size field as soon as a style is picked
- **editor:** layered view review fixes (#26)
- **plan:** plan content review fixes (#34)
- **3d:** tile ids match the plan's (#36)
- **editor:** Design tab shows a picked control before generating
- **generator:** no sliver cuts at top edge inside corners under a big scoop
- **generator:** scoop pick review fixes

### Performance

- **generator:** faster scoop and top edge finishes
- **plan:** drag dividers without scoop and top edges; finish on release
- **generator:** scoop layers within 0.1 mm share one hollow

### Chores

- initial commit
- **profiler:** `npm run profile` with phase timings and a time budget (#28)
- **profiler:** split the scoop phase, add scoop 8, phases per setting
- **skills:** rebuild skill to build and install into OrcaSlicer (#38)
