// Runs Prettier on the file Claude just edited or wrote (a PostToolUse hook, see ../settings.json).
// Formatting is a nicety, so whatever goes wrong here is ignored and the edit stands.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

try {
  const { cwd, tool_input } = JSON.parse(readFileSync(0, "utf8"));
  const project = realpathSync(process.env.CLAUDE_PROJECT_DIR || cwd);
  // Real paths, so a symlink can't lead out of the project.
  const file = realpathSync(resolve(cwd ?? project, tool_input.file_path));

  if (isInside(project, file)) {
    // Worktrees live inside the main checkout, and each has its own config and ignore files.
    const root = checkoutOf(file, project);
    // Found from the root upwards, so a worktree without node_modules uses the main checkout's.
    const prettier = createRequire(join(root, "package.json")).resolve("prettier/bin/prettier.cjs");
    // Prettier's CLI applies .prettierignore and .gitignore, and skips types it doesn't know.
    spawnSync(
      process.execPath,
      [prettier, "--write", "--ignore-unknown", "--log-level=silent", "--", relative(root, file)],
      { cwd: root, stdio: "ignore", timeout: 10_000 },
    );
  }
} catch {
  // No such file, no Prettier, or input we don't understand.
}

function isInside(folder, path) {
  const route = relative(folder, path);
  return route !== "" && route !== ".." && !route.startsWith(`..${sep}`) && !isAbsolute(route);
}

/** The nearest folder above `file` that is a git checkout, no higher than `project`. */
function checkoutOf(file, project) {
  let folder = dirname(file);
  while (folder !== project && !existsSync(join(folder, ".git"))) folder = dirname(folder);
  return folder;
}
