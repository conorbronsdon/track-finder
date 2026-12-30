// Zero-dependency tests for parseTracklist(), savePlaylistIndex() and
// buildShareURL() in index.html.
// Run: node --test tests/*.test.mjs
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

// Source of one top-level function: from its declaration to the first line
// that is just "}".
function source(name) {
  const m = html.match(new RegExp("function " + name + "\\([\\s\\S]*?\\r?\\n}\\r?\\n"));
  assert.ok(m, name + "() not found in index.html");
  return m[0];
}

const parseTracklist = new Function(source("parseTracklist") + "; return parseTracklist;")();
const one = [["Artist", "Title"]];

test("timestamps are stripped in every common layout", () => {
  for (const line of [
    "00:00 Artist - Title",
    "[12:41] Artist - Title",
    "(0:00) Artist - Title",
    "1:12:41 Artist - Title",
    "00:00 - Artist - Title",
    "00:00 – Artist – Title",
    "00:00 | Artist - Title",
    "1. 00:00 Artist - Title",
    "1) 00:00 - Artist - Title",
    "[00:00] 1. Artist - Title",
    "00:00 - 1. Artist - Title",
  ]) assert.deepEqual(parseTracklist(line), one, line);
});

test("lines that are only a timestamp are skipped", () => {
  assert.deepEqual(parseTracklist("[12:41]\n(0:00)\n1:12:41\nArtist - Title"), one);
});

test("numbers that are part of a name are kept", () => {
  assert.deepEqual(parseTracklist("1999 - Prince"), [["1999", "Prince"]]);
  assert.deepEqual(parseTracklist("JAY-Z - 4:44"), [["JAY-Z", "4:44"]]);
  assert.deepEqual(parseTracklist("1. 2. Step - Title"), [["2. Step", "Title"]]);
});

test("every trailing [tag] is stripped, remix info in parens is kept", () => {
  assert.deepEqual(parseTracklist("Artist - Title (VIP Mix) [Label] [Free DL]"), [["Artist", "Title (VIP Mix)"]]);
  assert.deepEqual(parseTracklist("Artist - Title [Label]"), one);
});

test("the separators in the README still split artist and title", () => {
  for (const line of ["Artist - Title", "Artist — Title", "Artist—Title", "Artist – Title", "Artist: Title",
    "Artist | Title", "Artist\tTitle", "1. Artist - Title", "• Artist - Title", '"Artist" - "Title"'])
    assert.deepEqual(parseTracklist(line), one, line);
  assert.deepEqual(parseTracklist("D-Nox - Title"), [["D-Nox", "Title"]]);
});

test("regenerating a playlist under the same name updates its saved count", () => {
  const store = new Map();
  const localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const save = new Function("localStorage",
    source("getSavedPlaylists") + source("savePlaylistIndex") + "; return savePlaylistIndex;")(localStorage);
  save("Playlist", 2);
  save("Other", 7);
  save("Playlist", 5);
  assert.deepEqual(JSON.parse(store.get("sc-finder-index")),
    [{ name: "Playlist", count: 5 }, { name: "Other", count: 7 }]);
});

function shareURL(location) {
  return new URL(new Function("window", "document", "currentTracks", "currentPlatform",
    source("buildShareURL") + "; return buildShareURL();")(
    { location }, { getElementById: () => ({ textContent: "My Set" }) }, [["Artist", "Title"], ["", "Solo"]], "tidal"));
}

test("a share link made from a local file points at the live site", () => {
  // Chromium reports the origin of a file: page as "file://", Firefox as "null".
  for (const origin of ["file://", "null"]) {
    const url = shareURL({ protocol: "file:", origin });
    assert.equal(url.origin, "https://track-finder.vercel.app");
    assert.equal(url.searchParams.get("tracks"), "Artist - Title\nSolo");
  }
});

test("a share link made from a deployed site keeps that site's origin", () => {
  const url = shareURL({ protocol: "https:", origin: "https://fork.example" });
  assert.equal(url.origin, "https://fork.example");
  assert.equal(url.searchParams.get("platform"), "tidal");
  assert.equal(url.searchParams.get("name"), "My Set");
  assert.equal(url.searchParams.get("go"), "1");
});
