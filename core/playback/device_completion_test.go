package playback

import (
	"context"

	"github.com/navidrome/navidrome/core/playback/mpv"
	"github.com/navidrome/navidrome/model"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

var _ = Describe("Playback completion events", func() {
	var device *playbackDevice
	var active *mpv.MpvTrack

	BeforeEach(func() {
		device = NewPlaybackDevice(
			context.Background(),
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

		active = &mpv.MpvTrack{}
		device.ActiveTrack = active
	})

	It("ignores completion from a previous track", func() {
		previous := &mpv.MpvTrack{}

		device.handlePlaybackDone(previous)

		Expect(device.ActiveTrack).To(BeIdenticalTo(active))
		Expect(device.PlaybackQueue.Index).To(Equal(1))
		Expect(active.CloseCalled.Load()).To(BeFalse())
	})

	It("ignores a nil completion event", func() {
		device.handlePlaybackDone(nil)

		Expect(device.ActiveTrack).To(BeIdenticalTo(active))
		Expect(device.PlaybackQueue.Index).To(Equal(1))
	})

	It("ignores completion after clearing the active track", func() {
		device.ActiveTrack = nil
		device.PlaybackQueue.Clear()

		device.handlePlaybackDone(active)

		Expect(device.ActiveTrack).To(BeNil())
		Expect(device.PlaybackQueue.IsEmpty()).To(BeTrue())
	})

	It("finishes playback at the end of the queue", func() {
		device.PlaybackQueue.SetIndex(2)

		device.handlePlaybackDone(active)

		Expect(device.ActiveTrack).To(BeNil())
		Expect(device.PlaybackQueue.Index).To(Equal(2))
		Expect(active.CloseCalled.Load()).To(BeTrue())
	})

	It("ignores duplicate completion events", func() {
		device.PlaybackQueue.SetIndex(2)

		device.handlePlaybackDone(active)
		device.handlePlaybackDone(active)

		Expect(device.ActiveTrack).To(BeNil())
		Expect(device.PlaybackQueue.Index).To(Equal(2))
	})

	It("allows repeated track closure", func() {
		active.Close()
		active.Close()

		Expect(active.CloseCalled.Load()).To(BeTrue())
	})
})
