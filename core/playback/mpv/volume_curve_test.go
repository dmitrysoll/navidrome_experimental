package mpv

import (
	"math"
	"testing"
)

func TestGainToMPVVolume(t *testing.T) {
	cases := []struct {
		name string
		gain float32
		want float64
	}{
		{"silence", 0, 0},
		{"full volume", 1, 100},
		{"half amplitude", 0.5, 79.3700526},
		{"half slider", 0.25, 62.9960525},
		{"quarter slider", 0.0625, 39.6850263},
		{"low volume", 0.001, 10},
		{"negative gain", -1, 0},
		{"excessive gain", 2, 100},
		{"invalid gain", float32(math.NaN()), 0},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := gainToMPVVolume(tc.gain)
			if math.IsNaN(got) || math.Abs(got-tc.want) > 0.0001 {
				t.Errorf("got %f, want %f", got, tc.want)
			}
		})
	}
}

func TestMPVVolumeRoundTrip(t *testing.T) {
	for i := 0; i <= 100; i++ {
		gain := float32(i) / 100
		volume := gainToMPVVolume(gain)
		amplitude := math.Pow(volume/100, 3)

		if math.Abs(amplitude-float64(gain)) > 0.000001 {
			t.Errorf("gain %f, amplitude %f", gain, amplitude)
		}
	}
}
