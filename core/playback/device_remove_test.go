package playback

import (
	"context"
	"testing"

	"github.com/navidrome/navidrome/model"
)

type removeTestTrack struct {
	Track
	playing    bool
	position   int
	pauseCalls int
	closeCalls int
}

func (t *removeTestTrack) IsPlaying() bool {
	return t.playing
}

func (t *removeTestTrack) Position() int {
	return t.position
}

func (t *removeTestTrack) Pause() {
	t.pauseCalls++
	t.playing = false
}

func (t *removeTestTrack) Close() {
	t.closeCalls++
	t.playing = false
}

func (t *removeTestTrack) String() string {
	return "remove-test-track"
}

func TestDeviceRemove(t *testing.T) {
	cases := []struct {
		name       string
		ids        []string
		current    int
		remove     int
		playing    bool
		wantIndex  int
		wantSize   int
		wantClosed bool
		wantError  bool
	}{
		{"before current", []string{"A", "B", "C"}, 1, 0, true, 0, 2, false, false},
		{"after current", []string{"A", "B", "C"}, 1, 2, true, 1, 2, false, false},
		{"paused current", []string{"A", "B", "C"}, 1, 1, false, 1, 2, true, false},
		{"playing last", []string{"A", "B", "C"}, 2, 2, true, 1, 2, true, false},
		{"only track", []string{"A"}, 0, 0, true, -1, 0, true, false},
		{"duplicate before", []string{"A", "B", "A", "C"}, 2, 0, true, 1, 3, false, false},
		{"duplicate current paused", []string{"A", "B", "A", "C"}, 2, 2, false, 2, 3, true, false},
		{"invalid negative", []string{"A", "B"}, 0, -1, true, 0, 2, false, true},
		{"invalid positive", []string{"A", "B"}, 0, 5, true, 0, 2, false, true},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			ctx := context.Background()

			device := NewPlaybackDevice(
				ctx,
				&insertNextTestServer{},
				"Test",
				"auto",
			)

			for _, id := range tc.ids {
				device.PlaybackQueue.Add(model.MediaFiles{{ID: id}})
			}

			device.PlaybackQueue.SetIndex(tc.current)
			device.Gain = 0.35

			track := &removeTestTrack{
				playing:  tc.playing,
				position: 42,
			}

			device.ActiveTrack = track

			status, err := device.Remove(ctx, tc.remove)

			if (err != nil) != tc.wantError {
				t.Fatalf("unexpected error: %v", err)
			}

			if status.CurrentIndex != tc.wantIndex {
				t.Fatalf("index = %d, want %d", status.CurrentIndex, tc.wantIndex)
			}

			if device.PlaybackQueue.Size() != tc.wantSize {
				t.Fatalf("unexpected queue size")
			}

			if status.Gain != float32(0.35) {
				t.Fatal("playback gain changed")
			}

			if tc.wantClosed {
				if device.ActiveTrack != nil {
					t.Fatal("removed track is still active")
				}

				if track.closeCalls != 1 || track.pauseCalls != 1 {
					t.Fatal("track was not closed correctly")
				}

				if status.Playing || status.Position != 0 {
					t.Fatal("removed track is still playing")
				}
			} else {
				if device.ActiveTrack != track {
					t.Fatal("active track was replaced")
				}

				if track.closeCalls != 0 || track.pauseCalls != 0 {
					t.Fatal("active playback was interrupted")
				}

				if status.Playing != tc.playing || status.Position != 42 {
					t.Fatal("playback state changed")
				}
			}
		})
	}
}

func TestDeviceClearActiveQueue(t *testing.T) {
	ctx := context.Background()

	device := NewPlaybackDevice(
		ctx,
		&insertNextTestServer{},
		"Test",
		"auto",
	)

	device.PlaybackQueue.Add(model.MediaFiles{
		{ID: "A"},
		{ID: "B"},
		{ID: "C"},
	})

	track := &removeTestTrack{
		playing:  true,
		position: 42,
	}

	device.ActiveTrack = track
	device.Gain = 0.35

	status, err := device.Clear(ctx)

	if err != nil {
		t.Fatal(err)
	}

	if !device.PlaybackQueue.IsEmpty() || status.CurrentIndex != -1 {
		t.Fatal("queue was not cleared")
	}

	if device.ActiveTrack != nil || status.Playing || status.Position != 0 {
		t.Fatal("playback was not stopped")
	}

	if track.closeCalls != 1 || track.pauseCalls != 1 {
		t.Fatal("track was not closed correctly")
	}

	if status.Gain != float32(0.35) {
		t.Fatal("playback gain changed")
	}

	_, err = device.Clear(ctx)

	if err != nil || track.closeCalls != 1 {
		t.Fatal("repeated clear failed")
	}
}
