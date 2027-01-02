const test = require("node:test");
const assert = require("node:assert/strict");
const workspace = require("../public/workspace.js");

const adapter = import("../public/github.js");
const projects = import("../public/github-project.js");
const token = "TOKEN_PLACEHOLDER";
const target = { owner: "owner", repo: "book", branch: "writing/draft", dir: "paper", legacyPath: "paper/workspace.json" };
const doc = { name: "Paper", source: "# Grüße\n10 € and $x^2$", customCss: '@import "book.css";\n\np { color: red }' };
const files = workspace.files(doc);
const paths = ["main.md", "custom.css", "settings.json"];
const head = "current-head";

function remoteFiles(values = files) {
  return Object.fromEntries(paths.map((name) => [`paper/${name}`, values[name]]));
}

function mockGitHub(t, { versions = {}, blobs = {}, tip = head, stale = false } = {}) {
  const server = t.mock.method(globalThis, "fetch", async (input, request) => {
    const url = new URL(input);
    if (url.pathname === "/graphql") {
      if (stale) return Response.json({ errors: [{ type: "STALE_DATA", message: "Expected branch to point elsewhere" }] });
      return Response.json({ data: { createCommitOnBranch: { commit: { oid: "new-head", url: "https://github.com/owner/book/commit/new-head" } } } });
    }
    if (url.pathname.includes("/branches/")) {
      assert.equal(url.pathname, "/repos/owner/book/branches/writing%2Fdraft");
      return Response.json({ commit: { sha: tip } });
    }
    if (url.pathname.includes("/git/blobs/")) {
      return Response.json({ encoding: "base64", content: blobs[url.pathname.split("/").pop()] });
    }
    const path = url.pathname.split("/contents/")[1];
    const body = versions[url.searchParams.get("ref")]?.[path];
    if (body === undefined) return Response.json({ message: "Not Found" }, { status: 404 });
    if (Array.isArray(body)) return Response.json(body);
    return Response.json({ encoding: "base64", content: Buffer.from(body).toString("base64"), sha: `blob-${body}` });
  });
  return {
    loads: () => server.mock.calls.filter(({ arguments: [url] }) => String(url).includes("/contents/")),
    writes: () => server.mock.calls.filter(({ arguments: [url] }) => String(url).endsWith("/graphql")),
  };
}

test("the project picker lists repositories the GitHub App can access, including later pages", async (t) => {
  const { listRepositories } = await adapter;
  const repos = Array.from({ length: 101 }, (_, i) => ({
    owner: { login: "owner" }, name: `repo-${i}`, full_name: `owner/repo-${i}`, default_branch: "main",
  }));
  const fetch = t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(input);
    if (url.pathname === "/user/installations") return Response.json({ installations: [{ id: 1 }] });
    assert.equal(url.pathname, "/user/installations/1/repositories");
    const page = Number(url.searchParams.get("page"));
    return Response.json({ repositories: repos.slice((page - 1) * 100, page * 100) });
  });
  const selected = await listRepositories(token);
  assert.equal(fetch.mock.callCount(), 3);
  assert.equal(selected.length, 101);
  assert.ok(selected.some((repo) => repo.repo === "repo-100" && repo.defaultBranch === "main"));
});

test("opening the same GitHub project restores Markdown, CSS, and settings from one branch revision", async (t) => {
  const { openProject } = await projects;
  const remote = mockGitHub(t, { versions: { [head]: remoteFiles() } });
  const opened = await openProject(target, token);
  assert.equal(opened.head, head);
  assert.deepEqual(workspace.parse(opened.files), doc);
  assert.equal(remote.loads().length, 5, "three files and two folders");
  assert.ok(remote.loads().every(({ arguments: [url] }) => url.searchParams.get("ref") === head));
  assert.equal(remote.writes().length, 0);
});

test("one save writes all separate files in one commit, preserving UTF-8", async (t) => {
  const { saveProject } = await projects;
  const remote = mockGitHub(t);
  const result = await saveProject({ target, head }, token, files);
  assert.deepEqual(result, { head: "new-head", commit: { sha: "new-head", url: "https://github.com/owner/book/commit/new-head" }, assets: [] });
  assert.equal(remote.writes().length, 1);
  const [, request] = remote.writes()[0].arguments;
  assert.equal(request.method, "POST");
  const { input } = JSON.parse(request.body).variables;
  assert.equal(input.expectedHeadOid, head);
  assert.deepEqual(input.branch, { repositoryNameWithOwner: "owner/book", branchName: "writing/draft" });
  assert.deepEqual(input.fileChanges.additions, paths.map((name) => ({
    path: `paper/${name}`, contents: Buffer.from(files[name]).toString("base64"),
  })));
});

test("a save with no changes sends no mutation", async (t) => {
  const { saveProject } = await projects;
  const remote = mockGitHub(t, { versions: { [head]: remoteFiles() } });
  assert.deepEqual(await saveProject({ target, head }, token, files), { head, assets: [] });
  assert.equal(remote.writes().length, 0);
});

test("external project edits cause a conflict without overwriting any files", async (t) => {
  const { saveProject } = await projects;
  const changed = { ...files, "custom.css": "p { color: blue }" };
  const remote = mockGitHub(t, {
    tip: "newer-head",
    versions: { [head]: remoteFiles(), "newer-head": remoteFiles(changed) },
  });
  await assert.rejects(saveProject({ target, head }, token, files), { reason: "conflict" });
  assert.equal(remote.writes().length, 0);
});

test("unrelated changes can be saved on top of and a race still causes a conflict without retrying", async (t) => {
  const { saveProject } = await projects;
  const remote = mockGitHub(t, { tip: "newer-head", versions: { [head]: remoteFiles(), "newer-head": remoteFiles() }, stale: true });
  await assert.rejects(saveProject({ target, head }, token, { ...files, "main.md": "# Local change" }), { reason: "conflict" });
  assert.equal(remote.writes().length, 1);
  const { input } = JSON.parse(remote.writes()[0].arguments[1].body).variables;
  assert.equal(input.expectedHeadOid, "newer-head");
  assert.deepEqual(input.fileChanges.additions.map(({ path }) => path), ["paper/main.md"]);
});

test("opening an older backup at a custom path preserves its contents and the first save splits it", async (t) => {
  const { projectTarget, openProject, saveProject } = await projects;
  const selected = projectTarget({ ...target, legacyPath: "paper/previous.json" });
  const remote = mockGitHub(t, { versions: { [head]: { "paper/previous.json": workspace.serialize(doc) } } });
  assert.deepEqual(workspace.parse((await openProject(selected, token)).files), doc);
  await saveProject({ target: selected, head }, token, files);
  const { input } = JSON.parse(remote.writes()[0].arguments[1].body).variables;
  assert.deepEqual(input.fileChanges.additions.map(({ path }) => path), paths.map((name) => `paper/${name}`));
  assert.equal(input.fileChanges.deletions, undefined);
});

test("opening a project discovers nested assets and downloads their binary blobs", async (t) => {
  const { openProject, downloadAssets } = await projects;
  const contents = Buffer.from([0, 255, 0, 129]).toString("base64");
  mockGitHub(t, {
    versions: { [head]: {
      ...remoteFiles(),
      "paper": [...paths, "thesis.css", "style.css", "notes.txt"].map((name) => ({ type: "file", path: `paper/${name}`, sha: `${name}-sha` })),
      "paper/assets": [{ type: "dir", path: "paper/assets/photos" }],
      "paper/assets/photos": [{ type: "file", path: "paper/assets/photos/figure.png", sha: "image-sha" }],
    } },
    blobs: { "image-sha": contents },
  });
  const project = await openProject(target, token);
  assert.deepEqual(project.assets, [{ path: "assets/photos/figure.png", sha: "image-sha" }, { path: "thesis.css", sha: "thesis.css-sha" }], "the styles too");
  assert.deepEqual(await downloadAssets(target, token, project.assets.slice(0, 1)), [
    { path: "assets/photos/figure.png", sha: "image-sha", contents },
  ]);
});

test("a save commits binary files with the document and removes only previously managed files", async (t) => {
  const { saveProject } = await projects;
  const contents = Buffer.from([255, 10, 0, 129]).toString("base64");
  const remote = mockGitHub(t, { versions: { [head]: {
    ...remoteFiles(),
    "paper/assets": [
      { type: "file", path: "paper/assets/removed.bin", sha: "old" },
      { type: "file", path: "paper/assets/untracked.bin", sha: "untracked" },
    ],
  } } });
  const managed = [{ path: "assets/removed.bin", sha: "old" }];
  const next = [{ path: "assets/new.bin", sha: "new", contents }];
  const result = await saveProject({ target, head, assets: managed }, token, { ...files, "main.md": "[File](assets/new.bin)" }, next);
  assert.deepEqual(result.assets, [{ path: "assets/new.bin", sha: "new" }]);
  assert.equal(remote.writes().length, 1);
  const { input } = JSON.parse(remote.writes()[0].arguments[1].body).variables;
  assert.deepEqual(input.fileChanges, {
    additions: [
      { path: "paper/main.md", contents: Buffer.from("[File](assets/new.bin)").toString("base64") },
      { path: "paper/assets/new.bin", contents },
    ],
    deletions: [{ path: "paper/assets/removed.bin" }],
  });
});

test("a save refuses to overwrite a file in a GitHub folder that this checkout never opened", async (t) => {
  const { saveProject } = await projects;
  const remote = mockGitHub(t, { versions: { [head]: {
    ...remoteFiles(), "paper/assets": [{ type: "file", path: "paper/assets/a.png", sha: "existing" }],
  } } });
  await assert.rejects(saveProject({ target, head }, token, files, [{ path: "assets/a.png", sha: "new", contents: "AAAA" }]),
    { reason: "conflict" });
  assert.equal(remote.writes().length, 0);
});

test("a changed asset causes a project conflict before any files are written", async (t) => {
  const { saveProject } = await projects;
  const withAsset = (sha) => ({
    ...remoteFiles(), "paper/assets": [{ type: "file", path: "paper/assets/a.png", sha }],
  });
  const remote = mockGitHub(t, {
    tip: "newer-head",
    versions: { [head]: withAsset("old"), "newer-head": withAsset("new") },
  });
  await assert.rejects(saveProject({ target, head, assets: [{ path: "assets/a.png", sha: "old" }] }, token, files),
    { reason: "conflict" });
  assert.equal(remote.writes().length, 0);
});
