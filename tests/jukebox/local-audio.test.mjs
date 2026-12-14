import test from "node:test";
import assert from "node:assert/strict";

import prepareLocalAudio from "../../ui/src/audioplayer/jukebox/prepareLocalAudio.js";

class MockAudio extends EventTarget {
  constructor() {
    super();
    this.readyState = 1;
    this.paused = true;
    this.currentTime = 0;
    this.volume = 1;
    this.playCalls = 0;
    this.error = null;

    this.seekable = {
      length: 1,
      start: () => 0,
      end: () => 240,
    };
  }

  pause() {
    this.paused = true;
  }

  async play() {
    this.playCalls++;
    this.paused = false;
  }
}

const snapshot = {
  playing: true,
  position: 42,
  gain: 0.6,
};

test("Restore active local playback", async () => {
  const audio = new MockAudio();

  await prepareLocalAudio(audio, snapshot);

  assert.equal(audio.paused, false);
  assert.equal(audio.currentTime, 42);
  assert.equal(audio.volume, 0.6);
  assert.equal(audio.playCalls, 1);
});

test("Restore paused playback", async () => {
  const audio = new MockAudio();

  await prepareLocalAudio(audio, {
    ...snapshot,
    playing: false,
  });

  assert.equal(audio.paused, true);
  assert.equal(audio.currentTime, 42);
  assert.equal(audio.playCalls, 0);
});

test("Preserve zero volume", async () => {
  const audio = new MockAudio();

  await prepareLocalAudio(audio, {
    ...snapshot,
    gain: 0,
  });

  assert.equal(audio.volume, 0);
});

test("Clamp excessive volume", async () => {
  const audio = new MockAudio();

  await prepareLocalAudio(audio, {
    ...snapshot,
    gain: 2,
  });

  assert.equal(audio.volume, 1);
});

test("Continue when seeking is unavailable", async () => {
  const audio = new MockAudio();

  audio.seekable.length = 0;

  await prepareLocalAudio(audio, snapshot);

  assert.equal(audio.currentTime, 0);
  assert.equal(audio.paused, false);
});

test("Continue when seek position is unavailable", async () => {
  const audio = new MockAudio();

  await prepareLocalAudio(audio, {
    ...snapshot,
    position: 500,
  });

  assert.equal(audio.currentTime, 0);
  assert.equal(audio.paused, false);
});

test("Wait for audio metadata", async () => {
  const audio = new MockAudio();
  audio.readyState = 0;

  const pending = prepareLocalAudio(audio, snapshot);

  assert.equal(audio.playCalls, 0);

  audio.readyState = 1;
  audio.dispatchEvent(new Event("loadedmetadata"));

  await pending;

  assert.equal(audio.playCalls, 1);
});

test("Reject metadata loading errors", async () => {
  const audio = new MockAudio();
  audio.readyState = 0;

  const pending = prepareLocalAudio(audio, snapshot);

  audio.dispatchEvent(new Event("error"));

  await assert.rejects(pending, /Unable to load local audio/);
  assert.equal(audio.playCalls, 0);
});

test("Reject metadata loading timeout", async () => {
  const audio = new MockAudio();
  audio.readyState = 0;

  await assert.rejects(prepareLocalAudio(audio, snapshot, 20), /timed out/);

  assert.equal(audio.playCalls, 0);
});

test("Propagate browser autoplay rejection", async () => {
  const audio = new MockAudio();

  audio.play = async () => {
    throw new Error("Autoplay blocked");
  };

  await assert.rejects(prepareLocalAudio(audio, snapshot), /Autoplay blocked/);
});

test("Reject missing audio instance", async () => {
  await assert.rejects(
    prepareLocalAudio(null, snapshot),
    /Local audio is unavailable/,
  );
});

test("Cancel metadata loading", async () => {
  const audio = new MockAudio();
  const controller = new AbortController();

  audio.readyState = 0;

  const pending = prepareLocalAudio(audio, snapshot, 15000, controller.signal);

  controller.abort();

  await assert.rejects(pending, /cancelled/);
  assert.equal(audio.playCalls, 0);
});

test("Reject an already cancelled transfer", async () => {
  const audio = new MockAudio();
  const controller = new AbortController();

  controller.abort();

  await assert.rejects(
    prepareLocalAudio(audio, snapshot, 15000, controller.signal),
    /cancelled/,
  );

  assert.equal(audio.playCalls, 0);
});
