package playback

import (
	"context"
	"fmt"
	"sync"

	"github.com/navidrome/navidrome/model"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

var _ = Describe("PlaybackDevice concurrency", func() {
	var device *playbackDevice
	var ctx context.Context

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

		device.ActiveTrack = &insertNextTestTrack{
			playing:  true,
			position: 42,
		}
	})

	It("serializes concurrent insertions and status requests", func() {
		const workers = 50

		var wg sync.WaitGroup

		errs := make(chan error, workers*3)
		start := make(chan struct{})

		for i := 0; i < workers; i++ {
			wg.Add(3)

			go func(index int) {
				defer wg.Done()
				<-start

				_, err := device.InsertNext(ctx, []string{
					fmt.Sprintf("next-%d", index),
				})
				errs <- err
			}(i)

			go func(index int) {
				defer wg.Done()
				<-start

				_, err := device.Add(ctx, []string{
					fmt.Sprintf("later-%d", index),
				})
				errs <- err
			}(i)

			go func() {
				defer wg.Done()
				<-start

				_, _, err := device.Get(ctx)
				errs <- err
			}()
		}

		close(start)
		wg.Wait()
		close(errs)

		for err := range errs {
			Expect(err).NotTo(HaveOccurred())
		}

		items, status, err := device.Get(ctx)

		Expect(err).NotTo(HaveOccurred())
		Expect(items).To(HaveLen(103))
		Expect(status.CurrentIndex).To(Equal(1))
		Expect(status.Playing).To(BeTrue())
		Expect(status.Position).To(Equal(42))
		Expect(items[1].ID).To(Equal("B"))

		counts := make(map[string]int)

		for _, item := range items {
			counts[item.ID]++
		}

		for i := 0; i < workers; i++ {
			Expect(counts[fmt.Sprintf("next-%d", i)]).To(Equal(1))
			Expect(counts[fmt.Sprintf("later-%d", i)]).To(Equal(1))
		}
	})

	It("returns an independent queue snapshot", func() {
		items, _, err := device.Get(ctx)

		Expect(err).NotTo(HaveOccurred())

		items[0].ID = "modified"

		current, _, err := device.Get(ctx)

		Expect(err).NotTo(HaveOccurred())
		Expect(current[0].ID).To(Equal("A"))
	})

	It("preserves previously returned queue snapshots", func() {
		before, _, err := device.Get(ctx)

		Expect(err).NotTo(HaveOccurred())

		_, err = device.InsertNext(ctx, []string{"X", "Y"})

		Expect(err).NotTo(HaveOccurred())
		Expect(before).To(HaveLen(3))
		Expect(before[0].ID).To(Equal("A"))
		Expect(before[1].ID).To(Equal("B"))
		Expect(before[2].ID).To(Equal("C"))
	})
})
