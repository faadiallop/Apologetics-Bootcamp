// A release runs main's copy of .github/workflows/checks.yml, and main's copy still runs this
// file by name; next's runs screens.mjs, which took its place (the progress tracker, #177).
// So until a release carries that change to main, this runs screens.mjs. Remove it then.
import "./screens.mjs";
