package files

import (
	"bytes"
	"image"
	"image/png"
	"strings"
	"testing"
)

func TestInspectPhoto(t *testing.T) {
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	if mime, err := inspectPhoto(&encoded); err != nil || mime != "image/png" {
		t.Fatalf("inspectPhoto PNG = %q, %v", mime, err)
	}
	if _, err := inspectPhoto(strings.NewReader("%PDF-1.6")); err == nil {
		t.Fatal("inspectPhoto accepted a non-image")
	}
}
