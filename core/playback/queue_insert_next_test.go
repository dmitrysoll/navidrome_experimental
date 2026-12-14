package playback

import (
	"github.com/navidrome/navidrome/model"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

var _ = Describe("Queue InsertNext", func() {
	var queue *Queue

	tracks := func(ids ...string) model.MediaFiles {
		items := model.MediaFiles{}
		for _, id := range ids {
			items = append(items, model.MediaFile{ID: id})
		}
		return items
	}

	ids := func(queue *Queue) []string {
		result := []string{}
		for _, item := range queue.Get() {
			result = append(result, item.ID)
		}
		return result
	}

	BeforeEach(func() {
		queue = NewQueue()
		queue.Add(tracks("A", "B", "C", "D"))
		queue.SetIndex(1)
	})

	It("inserts tracks immediately after current track", func() {
		queue.InsertNext(tracks("X", "Y"))

		Expect(ids(queue)).To(Equal(
			[]string{"A", "B", "X", "Y", "C", "D"},
		))
	})

	It("preserves current track and index", func() {
		queue.InsertNext(tracks("X", "Y"))

		Expect(queue.Index).To(Equal(1))
		Expect(queue.Current().ID).To(Equal("B"))
	})

	It("inserts after the first track", func() {
		queue.SetIndex(0)
		queue.InsertNext(tracks("X"))

		Expect(ids(queue)).To(Equal(
			[]string{"A", "X", "B", "C", "D"},
		))
		Expect(queue.Index).To(Equal(0))
	})

	It("appends after the last track", func() {
		queue.SetIndex(3)
		queue.InsertNext(tracks("X", "Y"))

		Expect(ids(queue)).To(Equal(
			[]string{"A", "B", "C", "D", "X", "Y"},
		))
		Expect(queue.Index).To(Equal(3))
	})

	It("handles an empty queue", func() {
		queue.Clear()
		queue.InsertNext(tracks("X", "Y"))

		Expect(ids(queue)).To(Equal([]string{"X", "Y"}))
		Expect(queue.Index).To(Equal(0))
	})

	It("preserves duplicate tracks", func() {
		queue.InsertNext(tracks("B", "B"))

		Expect(ids(queue)).To(Equal(
			[]string{"A", "B", "B", "B", "C", "D"},
		))
		Expect(queue.Index).To(Equal(1))
	})

	It("ignores an empty insertion", func() {
		queue.InsertNext(nil)

		Expect(ids(queue)).To(Equal(
			[]string{"A", "B", "C", "D"},
		))
		Expect(queue.Index).To(Equal(1))
	})

	It("preserves an empty queue on empty insertion", func() {
		queue.Clear()
		queue.InsertNext(nil)

		Expect(queue.IsEmpty()).To(BeTrue())
		Expect(queue.Index).To(Equal(-1))
	})

	It("supports repeated insertions", func() {
		queue.InsertNext(tracks("X", "Y"))
		queue.InsertNext(tracks("Z"))

		Expect(ids(queue)).To(Equal(
			[]string{"A", "B", "Z", "X", "Y", "C", "D"},
		))
		Expect(queue.Index).To(Equal(1))
	})

	It("advances to the inserted track", func() {
		queue.InsertNext(tracks("X", "Y"))
		queue.IncreaseIndex()

		Expect(queue.Current().ID).To(Equal("X"))
		Expect(queue.Index).To(Equal(2))
	})

	It("handles a queue without a selected track", func() {
		queue.Index = -1
		queue.InsertNext(tracks("X", "Y"))

		Expect(ids(queue)).To(Equal(
			[]string{"X", "Y", "A", "B", "C", "D"},
		))
		Expect(queue.Index).To(Equal(0))
	})
})
