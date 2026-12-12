#!/usr/bin/env node
/**
 * Fail when `docs/PLATFORM.md` drifts from the repository.
 *
 * Checks every referenced path, command, environment variable, route, admin
 * section and coverage state against the code. Read-only: no database, no
 * network. Run with `npm run brief:check`.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const BRIEF = "docs/PLATFORM.md";
const ROOT = process.cwd();
const errors = [];
const fail = (message) => errors.push(message);
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const exists = (path) => existsSync(join(ROOT, path));

if (!exists(BRIEF)) {
  console.error(`✖ ${BRIEF} is missing`);
  process.exit(1);
}
const brief = read(BRIEF);
const pkg = JSON.parse(read("package.json"));

/** Every route the App Router serves, with route groups such as (console) removed. */
function walk(dir) {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const path = join(dir, name);
    return statSync(join(ROOT, path)).isDirectory() ? walk(path) : [path];
  });
}
const routes = new Set(
  walk("src/app")
    .filter((file) => /[/\\](page|route)\.tsx?$/.test(file))
    .map(
      (file) =>
        file
          .replace(/^src[/\\]app/, "")
          .replace(/[/\\](page|route)\.tsx?$/, "")
          .replace(/[/\\]\([^)]*\)/g, "")
          .replaceAll("\\", "/") || "/",
    ),
);

// The admin console renders every section from one dynamic route.
const sectionPage = "src/app/admin/(console)/[section]/page.tsx";
const sections = exists(sectionPage)
  ? new Set([...read(sectionPage).matchAll(/section === "([a-z-]+)"/g)].map((match) => match[1]))
  : new Set();
const catchAllAdmin = routes.has("/admin/[section]");

function served(route) {
  if (routes.has(route)) return true;
  return catchAllAdmin && route.startsWith("/admin/") ? sections.has(route.slice("/admin/".length)) : false;
}

// 1. Repository paths written as `path/to/file`.
const PATH_ROOTS = /^(src|prisma|scripts|tests|docs)\/|^(README\.md|ROADMAP\.md|package\.json|next\.config\.ts|\.env\.example)$/;
const paths = new Set();
for (const match of brief.matchAll(/`([^`\n]+)`/g)) {
  const token = match[1].trim();
  if (!PATH_ROOTS.test(token)) continue;
  if (/[<>*?…\s]|:\/\//.test(token)) continue; // templates and URLs are not literal paths
  paths.add(token);
}
for (const path of paths) if (!exists(path)) fail(`path does not exist: ${path}`);

// 2. Commands: `npm run x`, `npm test`.
const ignoredCommands = new Set(["ci", "install", "test", "start"]);
for (const match of brief.matchAll(/npm (?:run )?([a-zA-Z0-9:_-]+)/g)) {
  const name = match[1];
  if (ignoredCommands.has(name)) continue;
  if (!pkg.scripts?.[name]) fail(`package.json has no script "${name}" (brief uses "npm run ${name}")`);
}

// 3. Environment variables in section 9 must exist in .env.example.
const envSection = brief.split(/^## 9\./m)[1]?.split(/^## 10\./m)[0] ?? "";
if (!envSection) fail("section 9 (environment variables) is missing");
const testOnly = new Set(["TEST_DATABASE_URL"]); // documented for tests, not shipped in .env.example
const envExample = exists(".env.example") ? read(".env.example") : "";
const envNames = [...new Set([...envSection.matchAll(/`([A-Z][A-Z0-9_]{2,})`/g)].map((match) => match[1]))];
for (const name of envNames) {
  if (testOnly.has(name)) continue;
  if (!new RegExp(`^${name}=`, "m").test(envExample)) fail(`.env.example has no ${name}`);
}

// 4. Every route in a table cell must be served.
const documentedRoutes = [...new Set([...brief.matchAll(/^\| `(\/[^`]*)`/gm)].map((match) => match[1].split(" ")[0]))];
for (const route of documentedRoutes) {
  if (/[<>*…]/.test(route)) continue;
  if (!served(route)) fail(`no page or route handler for ${route}`);
}

// 5. Admin navigation, page branches and section metadata must agree.
const navFile = "src/components/admin/nav.ts";
const navSource = exists(navFile) ? read(navFile) : "";
const navHrefs = [...navSource.matchAll(/href:\s*"(\/admin[^"]*)"/g)].map((match) => match[1]);
if (navHrefs.length === 0) fail(`could not read admin hrefs from ${navFile}`);
const metaKeys = new Set(
  [...(navSource.split("export const sectionMeta")[1] ?? "").matchAll(/^\s{2}"?([a-z-]+)"?: \{/gm)].map((match) => match[1]),
);
for (const href of navHrefs) {
  if (!served(href)) fail(`admin nav links to a route that does not exist: ${href}`);
  if (href === "/admin" || routes.has(href)) continue; // static pages need no sectionMeta
  const key = href.slice("/admin/".length);
  if (!sections.has(key)) fail(`admin nav links to a section with no page branch: ${key}`);
  if (!metaKeys.has(key)) fail(`admin nav item has no sectionMeta entry: ${href}`);
}
for (const key of metaKeys) if (!sections.has(key)) fail(`sectionMeta "${key}" has no page branch in ${sectionPage}`);
for (const key of sections) if (!metaKeys.has(key)) fail(`page branch "${key}" has no sectionMeta entry`);

// 6. Coverage states must match the contract, in both places.
const contractFile = "src/lib/providers/types.ts";
if (!exists(contractFile)) fail(`missing ${contractFile}`);
else {
  const block = read(contractFile).split("export type CoverageStatus =")[1]?.split(";")[0] ?? "";
  const states = [...block.matchAll(/"([a-z_]+)"/g)].map((match) => match[1]);
  const documented = ["reported", "no_records", "not_covered", "unavailable"];
  if (states.join() !== documented.join()) fail(`CoverageStatus is [${states}], brief says [${documented}]`);
  for (const state of documented) if (!brief.includes(state)) fail(`brief does not name coverage state ${state}`);
}

// 7. The migration named in the brief must exist.
for (const match of brief.matchAll(/`(prisma\/migrations\/[^`]+)`/g)) {
  if (!exists(match[1].replace(/\/$/, ""))) fail(`migration directory does not exist: ${match[1]}`);
}

if (errors.length) {
  console.error(`✖ ${BRIEF} has drifted from the repository:\n`);
  for (const error of errors) console.error(`  · ${error}`);
  console.error(`\n${errors.length} problem${errors.length === 1 ? "" : "s"}. Fix the brief or the code.`);
  process.exit(1);
}
console.log(
  `✔ ${BRIEF} matches the repository — ${paths.size} paths, ${envNames.length} env names, ${documentedRoutes.length} routes, ${navHrefs.length} admin links, ${sections.size} admin sections.`,
);
