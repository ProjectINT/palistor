#!/usr/bin/env node
// `palistor init`: connects the agent skills of the installed package to a
// project. It links them, never copies: `npm update palistor` updates both.
// Node built-ins only, and no import from dist: plain Node cannot load it.

import { spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, sep } from "node:path";

const USAGE = `Usage: npx palistor init

Run it in the package that uses Palistor. It
  - installs palistor when the project does not have it,
  - links the skills shipped in the package into .agents/skills and .claude/skills,
  - adds a short block to AGENTS.md.
It is safe to run again: files that are not Palistor's are left as they are.`;

// .agents/skills: Codex, Cursor, Copilot. .claude/skills: Claude Code.
const SKILL_DIRS = [".agents/skills", ".claude/skills"];
const BLOCK_START = "<!-- palistor:start -->";
const BLOCK_END = "<!-- palistor:end -->";

class CliError extends Error {}

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const posix = (path) => path.split(sep).join("/");

// "palistor" on npm, "@projectint/palistor" on GitHub Packages.
const self = readJson(new URL("../package.json", import.meta.url));

/** `dir` and its parents, up to and including `last` (default: the file system root). */
function* upwards(dir, last) {
  for (let current = dir; ; current = dirname(current)) {
    yield current;
    if (current === last || current === dirname(current)) return;
  }
}

function findUp(dir, test, last) {
  for (const current of upwards(dir, last)) if (test(current)) return current;
  return null;
}

const isWorkspaceRoot = (dir) =>
  existsSync(join(dir, "pnpm-workspace.yaml")) ||
  (existsSync(join(dir, "package.json")) && Boolean(readJson(join(dir, "package.json")).workspaces));

function findPackage(project, root) {
  const owner = findUp(project, (dir) => existsSync(join(dir, "node_modules", self.name, "package.json")), root);
  return owner && join(owner, "node_modules", self.name);
}

function packageManager(project, root) {
  const lockfiles = {
    "pnpm-lock.yaml": "pnpm",
    "yarn.lock": "yarn",
    "bun.lock": "bun",
    "bun.lockb": "bun",
    "package-lock.json": "npm",
  };
  for (const dir of upwards(project, root)) {
    for (const [file, name] of Object.entries(lockfiles)) if (existsSync(join(dir, file))) return name;
  }
  // No lockfile yet: the one that started this command (npx, pnpm dlx, …).
  const agent = process.env.npm_config_user_agent?.split("/")[0];
  return ["pnpm", "yarn", "bun"].includes(agent) ? agent : "npm";
}

function installPackage(project, root) {
  if (existsSync(join(root, ".pnp.cjs"))) {
    throw new CliError(
      "Yarn Plug'n'Play has no node_modules to link the skills from. Use TanStack Intent instead:\n" +
        "https://github.com/ProjectINT/palistor#agent-skills",
    );
  }
  if (isWorkspaceRoot(project)) {
    throw new CliError(
      `${self.name} is not installed in this workspace root. Run the command in the package that uses it,\n` +
        "for example: cd apps/web && npx palistor init",
    );
  }

  const { dependencies, devDependencies } = readJson(join(project, "package.json"));
  const declared = { ...dependencies, ...devDependencies }[self.name];
  // The dist-tag this CLI was published under (see .github/workflows/publish.yml).
  const tag = self.version.split("-")[1]?.split(".")[0] ?? "latest";
  const command = packageManager(project, root);
  const args = declared ? ["install"] : [command === "npm" ? "install" : "add", `${self.name}@${tag}`];

  console.log(`> ${command} ${args.join(" ")}`);
  // Package managers are .cmd files on Windows, which need a shell.
  const { status, error } = spawnSync(command, args, {
    cwd: project,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  const installed = status === 0 && findPackage(project, root);
  if (!installed) {
    throw new CliError(`Could not install ${self.name}${error ? `: ${error.message}` : ""}. Install it and run this again.`);
  }
  return installed;
}

const isLink = (path) => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;

/** A link into the package that leads nowhere: the skill was renamed or removed, or the package moved. */
const isStaleLink = (path) =>
  isLink(path) && !existsSync(path) && posix(readlinkSync(path)).includes(`node_modules/${self.name}/skills/`);

function linkSkills(root, skillsDir, skills) {
  const report = { linked: 0, removed: [], skipped: [], failed: null };

  for (const name of SKILL_DIRS) {
    mkdirSync(join(root, name), { recursive: true });
    // .claude/skills may itself be a link to .agents/skills.
    const dir = realpathSync(join(root, name));

    for (const entry of readdirSync(dir)) {
      if (!isStaleLink(join(dir, entry))) continue;
      unlinkSync(join(dir, entry));
      if (!skills.includes(entry)) report.removed.push(`${name}/${entry}`);
    }

    for (const skill of skills) {
      const link = join(dir, skill);
      const source = join(skillsDir, skill);
      if (!lstatSync(link, { throwIfNoEntry: false })) {
        try {
          symlinkSync(relative(dir, source), link, "dir");
          report.linked++;
        } catch (error) {
          if (error.code !== "EPERM") throw error;
          report.failed = error;
        }
      } else if (!isLink(link) || !isPackageSkill(link, source)) {
        report.skipped.push(`${name}/${skill}`);
      }
    }
  }
  return report;
}

/** Any copy of the package counts: in a monorepo another workspace may have linked its own first. */
const isPackageSkill = (link, source) =>
  existsSync(link) &&
  (realpathSync(link) === realpathSync(source) ||
    posix(realpathSync(link)).includes(`/node_modules/${self.name}/skills/`));

const block = (skillsPath) =>
  [
    BLOCK_START,
    `Before changing code that imports \`${self.name}\`, read the \`palistor\` skill, then the`,
    "`palistor-*` skill that matches the task. If they are not listed, open",
    `\`${skillsPath}/<name>/SKILL.md\`.`,
    BLOCK_END,
  ].join("\n");

/** TanStack Intent already tells the agent to load Palistor's skills. */
function usesIntent(text, dirs) {
  return (
    text.includes("<!-- intent-skills:start -->") &&
    dirs.some((dir) => {
      const file = join(dir, "package.json");
      const skills = existsSync(file) && readJson(file).intent?.skills;
      return Array.isArray(skills) && skills.includes(self.name);
    })
  );
}

function updateInstructions(project, root, skillsDir) {
  const file = join(root, "AGENTS.md");
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const start = text.indexOf(BLOCK_START);
  const end = text.indexOf(BLOCK_END, start);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const render = (path) => block(path).replaceAll("\n", eol);
  let skillsPath = posix(relative(root, skillsDir));

  if (start === -1 && text.includes(BLOCK_END)) return "left as is: the palistor block has no start marker";
  if (start === -1) {
    if (usesIntent(text, [project, root])) return "left as is: TanStack Intent already loads the skills";
    writeFileSync(file, text ? `${text.trimEnd()}${eol}${eol}${render(skillsPath)}${eol}` : `${render(skillsPath)}${eol}`);
    return text ? "block added" : "created";
  }
  if (end === -1) return "left as is: the palistor block has no end marker";

  // Another workspace of the monorepo may have written the block: keep its path while it works.
  const current = text.slice(start, end + BLOCK_END.length);
  const written = current.match(/`([^`]+)\/<name>\/SKILL\.md`/)?.[1];
  if (written && existsSync(join(root, written))) skillsPath = written;
  if (current === render(skillsPath)) return "up to date";
  writeFileSync(file, text.slice(0, start) + render(skillsPath) + text.slice(end + BLOCK_END.length));
  return "block updated";
}

function init() {
  const cwd = realpathSync(process.cwd());
  const project = findUp(cwd, (dir) => existsSync(join(dir, "package.json")));
  if (!project) throw new CliError("No package.json here or above. Run the command in your project.");
  // Agents look for skills up to the repository root.
  const root = findUp(project, (dir) => existsSync(join(dir, ".git"))) ?? findUp(project, isWorkspaceRoot) ?? project;

  const packageDir = findPackage(project, root) ?? installPackage(project, root);
  const { version } = readJson(join(packageDir, "package.json"));
  const skillsDir = join(packageDir, "skills");
  const skills = existsSync(skillsDir)
    ? readdirSync(skillsDir).filter((name) => existsSync(join(skillsDir, name, "SKILL.md")))
    : [];
  if (skills.length === 0) {
    throw new CliError(`${self.name} ${version} has no agent skills, they ship from 0.1 on. Update the package and run this again.`);
  }

  const links = linkSkills(root, skillsDir, skills);
  const instructions = updateInstructions(project, root, skillsDir);

  console.log(`${self.name} ${version}: ${skills.length} agent skills`);
  console.log(`  ${SKILL_DIRS.join(", ")}: ${links.linked ? `${links.linked} links added` : "no new links"}`);
  for (const path of links.removed) console.log(`  ${path}: removed, the package no longer has this skill`);
  for (const path of links.skipped) console.log(`  ${path}: left as is, it is not Palistor's`);
  if (links.failed) {
    console.log(`  Could not create links: ${links.failed.message}`);
    console.log("  On Windows, turn on Developer Mode and run this again. Until then agents follow AGENTS.md.");
  }
  console.log(`  AGENTS.md: ${instructions}`);
  console.log("Commit these files. After an update of the package, run this again to link its new skills.");
}

const [command, ...rest] = process.argv.slice(2);
if (command === "init" && rest.length === 0) {
  try {
    init();
  } catch (error) {
    if (!(error instanceof CliError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
} else {
  const help = [undefined, "help", "--help", "-h"].includes(command) || rest.includes("--help") || rest.includes("-h");
  (help ? console.log : console.error)(USAGE);
  process.exitCode = help ? 0 : 1;
}
