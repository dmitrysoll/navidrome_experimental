package playback

import (
	"context"
	"fmt"

	"github.com/navidrome/navidrome/model"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

type insertNextTestServer struct {
	PlaybackServer
}

func (s *insertNextTestServer) GetMediaFile(id string) (*model.MediaFile, error) {
	if id == "missing" {
		return nil, fmt.Errorf("track not found: %s", id)
	}
	if id == "nil-track" {
		return nil, nil
	}
	return &model.MediaFile{ID: id}, nil
}

type insertNextTestTrack struct {
	Track
	playing  bool
	position int
}

func (t *insertNextTestTrack) IsPlaying() bool {
	return t.playing
}

func (t *insertNextTestTrack) Position() int {
	return t.position
}

func (t *insertNextTestTrack) String() string {
	return "test-track"
}

var _ = Describe("PlaybackDevice InsertNext", func() {
	var device *playbackDevice
	var track *insertNextTestTrack
	var ctx context.Context

	queueIDs := func() []string {
		result := []string{}
		for _, item := range device.PlaybackQueue.Get() {
			result = append(result, item.ID)
		}
		return result
	}

	BeforeEach(func() {
		ctx = context.Background()

		device = NewPlaybackDevice(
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

		device.PlaybackQueue.SetIndex(1)

		track = &insertNextTestTrack{
			playing:  true,
			position: 42,
		}

		device.ActiveTrack = track
	})

	It("inserts tracks without replacing active playback", func() {
		status, err := device.InsertNext(ctx, []string{"X", "Y"})

		Expect(err).NotTo(HaveOccurred())
		Expect(queueIDs()).To(Equal(
			[]string{"A", "B", "X", "Y", "C"},
		))
		Expect(device.ActiveTrack).To(BeIdenticalTo(track))
		Expect(status.Playing).To(BeTrue())
		Expect(status.CurrentIndex).To(Equal(1))
		Expect(status.Position).To(Equal(42))
	})

	It("preserves paused playback", func() {
		track.playing = false

		status, err := device.InsertNext(ctx, []string{"X"})

		Expect(err).NotTo(HaveOccurred())
		Expect(status.Playing).To(BeFalse())
		Expect(status.Position).To(Equal(42))
		Expect(device.ActiveTrack).To(BeIdenticalTo(track))
	})

	It("preserves playback gain", func() {
		device.Gain = 0.35

		status, err := device.InsertNext(ctx, []string{"X"})

		Expect(err).NotTo(HaveOccurred())
		Expect(status.Gain).To(Equal(float32(0.35)))
	})

	It("does not partially insert tracks on lookup failure", func() {
		_, err := device.InsertNext(ctx, []string{"X", "missing", "Y"})

		Expect(err).To(HaveOccurred())
		Expect(queueIDs()).To(Equal([]string{"A", "B", "C"}))
		Expect(device.ActiveTrack).To(BeIdenticalTo(track))
		Expect(device.PlaybackQueue.Index).To(Equal(1))
	})

	It("rejects a nil media file", func() {
		_, err := device.InsertNext(ctx, []string{"X", "nil-track"})

		Expect(err).To(HaveOccurred())
		Expect(queueIDs()).To(Equal([]string{"A", "B", "C"}))
	})

	It("ignores an empty request", func() {
		status, err := device.InsertNext(ctx, nil)

		Expect(err).NotTo(HaveOccurred())
		Expect(queueIDs()).To(Equal([]string{"A", "B", "C"}))
		Expect(status.Playing).To(BeTrue())
		Expect(status.Position).To(Equal(42))
	})

	It("fills an empty queue without starting playback", func() {
		device.ActiveTrack = nil
		device.PlaybackQueue.Clear()

		status, err := device.InsertNext(ctx, []string{"X", "Y"})

		Expect(err).NotTo(HaveOccurred())
		Expect(queueIDs()).To(Equal([]string{"X", "Y"}))
		Expect(status.CurrentIndex).To(Equal(0))
		Expect(status.Playing).To(BeFalse())
		Expect(device.ActiveTrack).To(BeNil())
	})
})
