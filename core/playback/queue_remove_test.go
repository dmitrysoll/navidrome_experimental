package playback

import (
	"testing"

	"github.com/navidrome/navidrome/model"
)

func TestQueueRemoveByIndex(t *testing.T) {
	cases := []struct {
		name      string
		ids       []string
		current   int
		remove    int
		wantIndex int
		wantIDs   []string
	}{
		{"before current", []string{"a", "b", "c"}, 1, 0, 0, []string{"b", "c"}},
		{"after current", []string{"a", "b", "c"}, 1, 2, 1, []string{"a", "b"}},
		{"current", []string{"a", "b", "c"}, 1, 1, 1, []string{"a", "c"}},
		{"last current", []string{"a", "b", "c"}, 2, 2, 1, []string{"a", "b"}},
		{"only track", []string{"a"}, 0, 0, -1, nil},
		{"duplicate before", []string{"a", "b", "a", "c"}, 2, 0, 1, []string{"b", "a", "c"}},
		{"duplicate current", []string{"a", "b", "a", "c"}, 2, 2, 2, []string{"a", "b", "c"}},
		{"duplicate after", []string{"a", "b", "a"}, 0, 2, 0, []string{"a", "b"}},
		{"negative index", []string{"a", "b"}, 1, -1, 1, []string{"a", "b"}},
		{"invalid index", []string{"a", "b"}, 1, 5, 1, []string{"a", "b"}},
		{"empty queue", nil, -1, 0, -1, nil},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			queue := NewQueue()

			for _, id := range tc.ids {
				queue.Add(model.MediaFiles{{ID: id}})
			}

			queue.Index = tc.current
			queue.Remove(tc.remove)

			if queue.Index != tc.wantIndex {
				t.Fatalf("index = %d, want %d", queue.Index, tc.wantIndex)
			}

			if queue.Size() != len(tc.wantIDs) {
				t.Fatalf("size = %d, want %d", queue.Size(), len(tc.wantIDs))
			}

			for i, id := range tc.wantIDs {
				if queue.Items[i].ID != id {
					t.Fatalf("item %d = %s, want %s", i, queue.Items[i].ID, id)
				}
			}
		})
	}
}
