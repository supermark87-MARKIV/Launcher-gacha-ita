import test from "node:test";
import assert from "node:assert/strict";
import { unisci } from "./dati.mjs";
test("unione", () => {
  const h = { version: 2, app: { version: "9.9.9" }, games: [{ id: "a", title: "A" }], codes: [{ gameId: "a", code: "X" }] };
  const o = unisci(h, { games: [{ id: "a", siteUrl: "s" }, { id: "b", title: "B" }, { id: "ignoto" }], codes: [{ gameId: "a", code: "X" }, { gameId: "b", code: "Y" }], news: [] });
  assert.equal(o.app, undefined); assert.equal(o.games.length, 2); assert.equal(o.games[0].title, "A"); assert.equal(o.codes.length, 2);
});
