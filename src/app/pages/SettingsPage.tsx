import { Settings, type SettingsProps } from "../components/Settings/Settings.js";

/** Settings, `/settings` and, while signed in, `/settings/devices`. */
export function SettingsPage(props: SettingsProps) {
  return (
    <div style={{ display: "contents" }}>
      <Settings {...props} />
    </div>
  );
}
