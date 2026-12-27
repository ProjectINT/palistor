import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const cli = join(repo, "bin/palistor.mjs");

let root: string;

const at = (path: string) => join(root, path);
const read = (path: string) => readFileSync(at(path), "utf8");
function write(path: string, text: string) {
  mkdirSync(dirname(at(path)), { recursive: true });
  writeFileSync(at(path), text);
}

function addSkill(name: string, packageDir = "node_modules/palistor") {
  write(`${packageDir}/skills/${name}/SKILL.md`, `---\nname: ${name}\n---\nfrom the package\n`);
}
function addPackage(packageDir = "node_modules/palistor") {
  write(`${packageDir}/package.json`, JSON.stringify({ name: "palistor", version: "0.1.0" }));
  addSkill("palistor", packageDir);
  addSkill("palistor-lists", packageDir);
}

function run(args = ["init"], cwd = ".", env: NodeJS.ProcessEnv = {}) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [cli, ...args], {
    cwd: at(cwd),
    encoding: "utf8",
    env: { ...process.env, npm_config_user_agent: "", ...env },
  });
  return { status, stdout, stderr };
}

/** An executable that records its arguments and "installs" the package into its working directory. */
function fakePackageManager(name: string) {
  write("packed/package.json", "{}");
  addPackage("packed/palistor");
  write(
    `fake-bin/${name}`,
    `#!/bin/sh\necho "$@" > "${at("calls.txt")}"\nmkdir -p node_modules && cp -r "${at("packed/palistor")}" node_modules/palistor\n`,
  );
  chmodSync(at(`fake-bin/${name}`), 0o755);
  return { PATH: `${at("fake-bin")}${delimiter}${process.env.PATH}` };
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "palistor-init-")));
  mkdirSync(at(".git"));
  write("package.json", JSON.stringify({ name: "app" }));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("palistor init", () => {
  it("links every skill of the package and writes the AGENTS.md block", () => {
    addPackage();
    write("node_modules/palistor/skills/_notes/README.md", "not a skill");

    expect(run().status).toBe(0);

    for (const dir of [".agents/skills", ".claude/skills"]) {
      expect(readlinkSync(at(`${dir}/palistor`))).toBe("../../node_modules/palistor/skills/palistor");
      expect(read(`${dir}/palistor-lists/SKILL.md`)).toContain("from the package");
      expect(existsSync(at(`${dir}/_notes`))).toBe(false);
    }
    expect(read("AGENTS.md")).toContain("`node_modules/palistor/skills/<name>/SKILL.md`");
  });

  it("changes nothing when it runs again", () => {
    addPackage();
    write("AGENTS.md", "# Rules\n\nUse tabs.\n");
    run();
    const before = { text: read("AGENTS.md"), link: lstatSync(at(".claude/skills/palistor")).ino };

    const { stdout } = run();

    expect(read("AGENTS.md")).toBe(before.text);
    expect(lstatSync(at(".claude/skills/palistor")).ino).toBe(before.link);
    expect(stdout).toContain("no new links");
    expect(stdout).not.toContain("left as is");
  });

  it("follows an update: links new skills, removes links to removed ones", () => {
    addPackage();
    run();
    addSkill("palistor-ssr");
    rmSync(at("node_modules/palistor/skills/palistor-lists"), { recursive: true });

    run();

    expect(existsSync(at(".claude/skills/palistor-ssr/SKILL.md"))).toBe(true);
    expect(lstatSync(at(".claude/skills/palistor-lists"), { throwIfNoEntry: false })).toBeUndefined();
  });

  it("leaves the project's own files alone", () => {
    addPackage();
    write(".claude/skills/palistor/SKILL.md", "mine");
    write("docs/lists/SKILL.md", "mine too");
    mkdirSync(at(".agents/skills"), { recursive: true });
    symlinkSync("../../docs/lists", at(".agents/skills/palistor-lists"));
    symlinkSync("../../gone", at(".agents/skills/broken"));
    write("AGENTS.md", "# Rules\r\n\r\nUse tabs.\r\n");

    const { status, stdout } = run();

    expect(status).toBe(0);
    expect(read(".claude/skills/palistor/SKILL.md")).toBe("mine");
    expect(read(".agents/skills/palistor-lists/SKILL.md")).toBe("mine too");
    expect(readlinkSync(at(".agents/skills/broken"))).toBe("../../gone");
    expect(stdout).toContain(".claude/skills/palistor: left as is");
    expect(stdout).toContain(".agents/skills/palistor-lists: left as is");
    const text = read("AGENTS.md");
    expect(text.startsWith("# Rules\r\n\r\nUse tabs.\r\n\r\n<!-- palistor:start -->\r\n")).toBe(true);
    expect(text.replaceAll("\r\n", "")).not.toContain("\n");
  });

  it("updates only its own block in AGENTS.md", () => {
    addPackage();
    write("AGENTS.md", "before\n<!-- palistor:start -->\nold\n<!-- palistor:end -->\nafter\n");

    run();

    expect(read("AGENTS.md")).toMatch(/^before\n<!-- palistor:start -->\nBefore changing[^]+<!-- palistor:end -->\nafter\n$/);
  });

  it.each(["<!-- palistor:start -->\nmine\n", "mine\n<!-- palistor:end -->\n"])(
    "does not touch AGENTS.md with a broken block",
    (text) => {
      addPackage();
      write("AGENTS.md", text);
      expect(run().stdout).toContain("AGENTS.md: left as is");
      expect(read("AGENTS.md")).toBe(text);
    },
  );

  it("adds no block when TanStack Intent already loads the skills", () => {
    addPackage();
    const text = "<!-- intent-skills:start -->\n…\n<!-- intent-skills:end -->\n";
    write("AGENTS.md", text);
    write("package.json", JSON.stringify({ name: "app", intent: { skills: ["palistor"] } }));

    run();
    expect(read("AGENTS.md")).toBe(text);

    write("package.json", JSON.stringify({ name: "app", intent: { skills: ["other"] } }));
    run();
    expect(read("AGENTS.md")).toContain("<!-- palistor:start -->");
  });

  it("accepts links made by `skills sync` and a .claude/skills that is itself a link", () => {
    addPackage();
    mkdirSync(at(".agents/skills"), { recursive: true });
    mkdirSync(at(".claude"));
    symlinkSync("../.agents/skills", at(".claude/skills"));
    expect(run().stdout).toContain("2 links added");
    expect(existsSync(at(".claude/skills/palistor/SKILL.md"))).toBe(true);

    unlinkSync(at(".claude/skills"));
    mkdirSync(at(".claude/skills"));
    symlinkSync("../../.agents/skills/palistor", at(".claude/skills/palistor"));
    expect(run().stdout).not.toContain("left as is");
    expect(readlinkSync(at(".claude/skills/palistor"))).toBe("../../.agents/skills/palistor");
  });
});

describe("palistor init in a monorepo", () => {
  beforeEach(() => {
    write("pnpm-workspace.yaml", "packages: [apps/*]\n");
    write("apps/web/package.json", JSON.stringify({ name: "web" }));
    write("apps/admin/package.json", JSON.stringify({ name: "admin" }));
  });

  it("writes to the repository root; a second workspace changes nothing", () => {
    addPackage("node_modules/.pnpm/palistor@0.1.0/node_modules/palistor");
    for (const app of ["web", "admin"]) {
      mkdirSync(at(`apps/${app}/node_modules`));
      symlinkSync("../../../node_modules/.pnpm/palistor@0.1.0/node_modules/palistor", at(`apps/${app}/node_modules/palistor`));
    }

    run(["init"], "apps/web");
    const link = readlinkSync(at(".claude/skills/palistor"));
    const text = read("AGENTS.md");
    expect(link).toBe("../../apps/web/node_modules/palistor/skills/palistor");
    expect(text).toContain("`apps/web/node_modules/palistor/skills/<name>/SKILL.md`");
    expect(existsSync(at("apps/web/.claude"))).toBe(false);

    expect(run(["init"], "apps/admin").stdout).not.toContain("left as is");
    expect(readlinkSync(at(".claude/skills/palistor"))).toBe(link);
    expect(read("AGENTS.md")).toBe(text);
  });

  it("repairs links and the block after the package moved", () => {
    addPackage("apps/web/node_modules/palistor");
    run(["init"], "apps/web");
    mkdirSync(at("node_modules"));
    renameSync(at("apps/web/node_modules/palistor"), at("node_modules/palistor"));

    const { stdout } = run(["init"], "apps/web");

    expect(stdout).not.toContain("removed");
    expect(readlinkSync(at(".claude/skills/palistor"))).toBe("../../node_modules/palistor/skills/palistor");
    expect(read("AGENTS.md")).toContain("`node_modules/palistor/skills/<name>/SKILL.md`");
  });

  it("asks for a package instead of installing into the workspace root", () => {
    const { status, stderr } = run();
    expect(status).toBe(1);
    expect(stderr).toContain("cd apps/web && npx palistor init");
    expect(existsSync(at("AGENTS.md"))).toBe(false);
  });
});

describe("palistor init without the package", () => {
  const { version } = JSON.parse(readFileSync(join(repo, "package.json"), "utf8"));
  const tag = version.includes("-") ? version.split("-")[1].split(".")[0] : "latest";

  it.each([
    ["npm", "package-lock.json", "install"],
    ["pnpm", "pnpm-lock.yaml", "add"],
    ["yarn", "yarn.lock", "add"],
    ["bun", "bun.lock", "add"],
  ])("installs it with %s", (name, lockfile, verb) => {
    write(lockfile, "");
    const env = fakePackageManager(name);

    expect(run(["init"], ".", env).status).toBe(0);

    expect(read("calls.txt")).toBe(`${verb} palistor@${tag}\n`);
    expect(existsSync(at(".claude/skills/palistor/SKILL.md"))).toBe(true);
  });

  it("keeps the declared version when only node_modules is missing", () => {
    write("package.json", JSON.stringify({ name: "app", dependencies: { palistor: "0.1.0" } }));
    run(["init"], ".", fakePackageManager("npm"));
    expect(read("calls.txt")).toBe("install\n");
  });

  it("stops when the install fails", () => {
    write("fake-bin/npm", "#!/bin/sh\nexit 1\n");
    chmodSync(at("fake-bin/npm"), 0o755);
    const { status, stderr } = run(["init"], ".", { PATH: `${at("fake-bin")}${delimiter}${process.env.PATH}` });
    expect(status).toBe(1);
    expect(stderr).toContain("Could not install palistor");
    expect(existsSync(at(".claude"))).toBe(false);
  });

  it("explains an old version without skills, Yarn PnP and a missing package.json", () => {
    write("node_modules/palistor/package.json", JSON.stringify({ name: "palistor", version: "0.0.32" }));
    expect(run().stderr).toContain("palistor 0.0.32 has no agent skills");

    rmSync(at("node_modules"), { recursive: true });
    write(".pnp.cjs", "");
    expect(run().stderr).toContain("TanStack Intent");

    rmSync(at("package.json"));
    expect(run().stderr).toContain("No package.json");
  });
});

describe("palistor", () => {
  it("prints usage; an unknown command or option is an error", () => {
    expect(run([])).toMatchObject({ status: 0, stdout: expect.stringContaining("npx palistor init") });
    expect(run(["init", "--help"])).toMatchObject({ status: 0, stdout: expect.stringContaining("npx palistor init") });
    expect(run(["doctor"])).toMatchObject({ status: 1, stderr: expect.stringContaining("npx palistor init") });
    expect(run(["init", "--codex"]).status).toBe(1);
    expect(existsSync(at("AGENTS.md"))).toBe(false);
  });

  it("works from the packed tarball through npx", { timeout: 60_000 }, () => {
    const npm = (args: string[], cwd: string) => {
      const result = spawnSync("npm", args, { cwd, encoding: "utf8", shell: process.platform === "win32" });
      expect(result.status, result.stderr).toBe(0);
      return result.stdout;
    };
    const tarball = npm(["pack", "--silent", "--pack-destination", root], repo).trim();
    // The peer dependency (react) is not needed here, and leaving it out keeps the test offline.
    npm(["install", `./${tarball}`, "--legacy-peer-deps", "--no-audit", "--no-fund"], root);

    expect(npm(["exec", "--no", "--", "palistor", "init"], root)).toContain("agent skills");

    for (const skill of ["palistor", "palistor-lists", "palistor-flows", "palistor-field-mapping", "palistor-ssr"]) {
      expect(read(`.claude/skills/${skill}/SKILL.md`)).toBe(readFileSync(join(repo, "skills", skill, "SKILL.md"), "utf8"));
    }
  });
});
