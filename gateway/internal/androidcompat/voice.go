package androidcompat

import (
	"encoding/base64"
	"errors"
	"strconv"
	"strings"
)

// Unixgram's fj.e4.j splits a five-bit sample across bytes high part first.
// Keep that exact layout: ordinary little-endian bit packing differs at boundaries.
func nativeWaveform(peaks []any) string {
	if len(peaks) > 100 {
		peaks = peaks[:100]
	}
	packed := make([]byte, (len(peaks)*5+7)/8)
	for index, peak := range peaks {
		value := integer(peak)
		if value < 0 {
			value = 0
		}
		if value > 31 {
			value = 31
		}
		pos, shift := index*5/8, index*5%8
		if shift <= 3 {
			packed[pos] |= byte(value << shift)
		} else {
			lowBits := shift - 3
			packed[pos] |= byte(value >> lowBits << shift)
			packed[pos+1] |= byte(value & ((1 << lowBits) - 1))
		}
	}
	return base64.StdEncoding.EncodeToString(packed)
}

func websiteWaveform(raw string) (string, error) {
	if len(raw) > 88 {
		return "", errors.New("waveform too large")
	}
	packed, err := base64.StdEncoding.Strict().DecodeString(raw)
	if err != nil {
		packed, err = base64.RawStdEncoding.Strict().DecodeString(raw)
	}
	if err != nil || len(packed) > 63 {
		return "", errors.New("invalid waveform")
	}
	count := len(packed) * 8 / 5
	if count > 100 {
		return "", errors.New("too many waveform samples")
	}
	bars := make([]string, count)
	for index := range bars {
		pos, shift := index*5/8, index*5%8
		value := int(packed[pos] >> shift)
		if shift > 3 {
			lowBits := shift - 3
			value = value<<lowBits | int(packed[pos+1])&((1<<lowBits)-1)
		}
		bars[index] = strconv.Itoa(value & 31)
	}
	return strings.Join(bars, ","), nil
}
