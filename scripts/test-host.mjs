// Runs the Python host smoke test with OrcaSlicer's bundled Python (or python on PATH).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const orcaPython = "C:/Program Files/OrcaSlicer/python/python.exe";
const python = existsSync(orcaPython) ? orcaPython : (process.env.PYTHON || (process.platform === "win32" ? "python" : "python3"));
const r = spawnSync(python, ["-I", "test/host/smoke.py", "dist/drawer-organizer/drawer-organizer_win_x86_64.py"], { stdio: "inherit" });
process.exit(r.status ?? 1);
