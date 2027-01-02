import { commitFiles, listDirectory, readBlob, readFile, readHead } from "./github.js";

export const projectFiles = ["main.md", "custom.css", "settings.json"];

function projectPath(dir, name) {
  return dir ? `${dir}/${name}` : name;
}

export function projectTarget({ owner, repo, branch, dir, legacyPath }) {
  dir = dir.trim().replace(/^\/+|\/+$/g, "");
  legacyPath = legacyPath.trim() || projectPath(dir, "workspace.json");
  for (const path of [dir, legacyPath].filter(Boolean)) {
    if (path.split("/").some((part) => !part || part === "." || part === ".." ||
        part.includes("\\") || part.toLowerCase() === ".git")) {
      throw new Error("Enter a folder or file path relative to the repository root.");
    }
  }
  return { owner, repo, branch, dir, legacyPath };
}

async function optionalFile(access, path) {
  try {
    return await readFile({ ...access, path });
  } catch (error) {
    if (error.reason !== "notfound") throw error;
    return null;
  }
}

async function filesAt(target, token, head) {
  const access = { ...target, token, branch: head };
  const reads = await Promise.all(projectFiles.map(async (name) => {
    const file = await optionalFile(access, projectPath(target.dir, name));
    return file && { name, ...file };
  }));
  const files = reads.filter(Boolean);
  if (files.length) return files;
  const legacy = await optionalFile(access, target.legacyPath);
  return legacy ? [{ name: "workspace.json", ...legacy }] : [];
}

async function assetsAt(target, token, head) {
  const root = projectPath(target.dir, "assets/");
  const directories = [root.slice(0, -1)];
  const files = [];
  for (const dir of directories) {
    let entries;
    try {
      entries = await listDirectory({ ...target, token, dir, branch: head });
    } catch (error) {
      if (error.reason === "notfound" && dir === directories[0]) break; // no assets/
      throw error;
    }
    for (const { type, path, sha } of entries) {
      if (!path.startsWith(root)) throw new Error("GitHub returned a file outside the workspace folder");
      if (type === "dir") directories.push(path);
      else if (type === "file") files.push({ path: target.dir ? path.slice(target.dir.length + 1) : path, sha });
    }
  }
  // the styles of the document's own are next to main.md (an older project has a style.css there that is not one)
  const top = await listDirectory({ ...target, token, dir: target.dir, branch: head }).catch((error) => {
    if (error.reason === "notfound") return [];
    throw error;
  });
  for (const { type, path, sha } of top) {
    const name = target.dir ? path.slice(target.dir.length + 1) : path;
    if (type === "file" && /^[^./][^/]*\.css$/.test(name) && !["custom.css", "style.css"].includes(name)) files.push({ path: name, sha });
  }
  return files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

export async function openProject(target, token) {
  const head = await readHead({ ...target, token });
  const [files, assets] = await Promise.all([filesAt(target, token, head), assetsAt(target, token, head)]);
  return { head, files, assets };
}

export async function downloadAssets(target, token, assets) {
  const files = [];
  for (let offset = 0; offset < assets.length; offset += 6) {
    files.push(...await Promise.all(assets.slice(offset, offset + 6).map(async (file) => ({
      ...file, contents: await readBlob({ ...target, token, sha: file.sha }),
    }))));
  }
  return files;
}

export async function saveProject({ target, head, assets: managed = [] }, token, workspace, assets = []) {
  const latest = await openProject(target, token);
  if (latest.head !== head) {
    const [baseline, baselineAssets] = await Promise.all([filesAt(target, token, head), assetsAt(target, token, head)]);
    const sameFiles = baseline.length === latest.files.length &&
      baseline.every((file, i) => file.name === latest.files[i].name && file.sha === latest.files[i].sha);
    const sameAssets = baselineAssets.length === latest.assets.length &&
      baselineAssets.every((file, i) => file.path === latest.assets[i].path && file.sha === latest.assets[i].sha);
    if (!sameFiles || !sameAssets) {
      throw Object.assign(new Error("Project files changed on GitHub"), { reason: "conflict" });
    }
  }

  const additions = projectFiles.filter((name) =>
    workspace[name] !== latest.files.find((file) => file.name === name)?.text)
    .map((name) => ({ path: projectPath(target.dir, name), text: workspace[name] }));
  const remote = new Map(latest.assets.map(({ path, sha }) => [path, sha]));
  const storedPaths = new Set(assets.map(({ path }) => path));
  const managedPaths = new Set(managed.map(({ path }) => path));
  for (const file of assets) {
    if (remote.has(file.path) && !managedPaths.has(file.path) && remote.get(file.path) !== file.sha) {
      throw Object.assign(new Error(`Open this project from GitHub before replacing ${file.path}`), { reason: "conflict" });
    }
    if (remote.get(file.path) !== file.sha) additions.push({
      path: projectPath(target.dir, file.path), base64: file.contents,
    });
  }
  const deletions = managed.filter(({ path }) => remote.has(path) && !storedPaths.has(path))
    .map(({ path }) => projectPath(target.dir, path));
  const saved = assets.map(({ path, sha }) => ({ path, sha }));
  if (!additions.length && !deletions.length) return { head: latest.head, assets: saved };
  const commit = await commitFiles({
    ...target, token, head: latest.head, files: additions, deletions, message: "Save Umbruch Studio workspace",
  });
  return { head: commit.sha, commit, assets: saved };
}
