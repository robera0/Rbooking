import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  registerSpotifyController,
  spotifyUpdate,
  spotifyUnavailable,
  subscribeSpotify,
  toggleSpotify,
  unregisterSpotifyController,
} from "../components/spotifyControl.js";

const T = "track";
let id;
let n = 0;
let seen;
let calls;
const controller = { play: () => calls.push("play"), pause: () => calls.push("pause") };
const last = () => seen.at(-1);
beforeEach(() => {
  id = `song${++n}`;
  seen = [];
  calls = [];
  subscribeSpotify(T, id, (state) => seen.push(state));
});

test("a click before the player has loaded is remembered and shown at once", () => {
  toggleSpotify(T, id);
  assert.equal(last(), "loading");
  registerSpotifyController(T, id, controller);
  assert.deepEqual(calls, ["play"]);
  assert.equal(last(), "loading");
  unregisterSpotifyController(T, id);
});

test("a second click while loading cancels", () => {
  toggleSpotify(T, id);
  toggleSpotify(T, id);
  assert.equal(last(), "idle");
  registerSpotifyController(T, id, controller);
  assert.deepEqual(calls, []);
});

test("nothing plays by itself", () => {
  registerSpotifyController(T, id, controller);
  assert.deepEqual(calls, []);
  assert.equal(last(), "idle");
});

test("it says playing only once there is sound", () => {
  registerSpotifyController(T, id, controller);
  toggleSpotify(T, id);
  spotifyUpdate(T, id, { isPaused: false, isBuffering: true, position: 0 });
  assert.equal(last(), "loading");
  spotifyUpdate(T, id, { isPaused: false, isBuffering: false, position: 0 });
  assert.equal(last(), "playing");
  // A short hiccup in the middle of a song is still playing.
  spotifyUpdate(T, id, { isPaused: false, isBuffering: true, position: 9000 });
  assert.equal(last(), "playing");
  toggleSpotify(T, id);
  assert.deepEqual(calls, ["play", "pause"]);
  spotifyUpdate(T, id, { isPaused: true, isBuffering: false, position: 9000 });
  assert.equal(last(), "idle");
});

test("when Spotify cannot be reached the button goes away, and may come back", () => {
  toggleSpotify(T, id);
  spotifyUnavailable(T, id);
  assert.equal(last(), "unavailable");
  registerSpotifyController(T, id, controller);
  assert.equal(last(), "idle");
  assert.deepEqual(calls, []);
});

test("a song that never starts gives the button back", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  registerSpotifyController(T, id, controller);
  toggleSpotify(T, id);
  t.mock.timers.tick(40_000);
  assert.equal(last(), "idle");
});

test("leaving the page forgets the click", () => {
  toggleSpotify(T, id);
  unregisterSpotifyController(T, id);
  assert.equal(last(), "idle");
  registerSpotifyController(T, id, controller);
  assert.deepEqual(calls, []);
});

test("a moment of \"paused\" while starting is not shown, a lasting one is", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  registerSpotifyController(T, id, controller);
  toggleSpotify(T, id);
  spotifyUpdate(T, id, { isPaused: true, isBuffering: false });
  assert.equal(last(), "loading");
  t.mock.timers.tick(1_000);
  spotifyUpdate(T, id, { isPaused: false, isBuffering: true });
  t.mock.timers.tick(5_000);
  assert.equal(last(), "loading");
  spotifyUpdate(T, id, { isPaused: true, isBuffering: false });
  t.mock.timers.tick(3_000);
  assert.equal(last(), "idle");
});
