/* PC test for the pod's audio packets: runs the firmware's own pod_audio.h on a WAV file and writes
 * the exact packets the pod would send, so tests/firmware.test.mjs can decode them with the app.
 *   gcc -std=c99 -O2 -o pack_wav firmware/test/pack_wav.c
 *   ./pack_wav tests/audio/11-doctor.wav 240 30 firmware/test/packets_240.bin
 * args: wav, payload bytes, packet number to "drop" (-1 for none), output file.
 * Output records: [first sample index u32 LE][length u16 LE][packet bytes]. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "../echo_pod_esp32/pod_audio.h"

static int16_t *read_wav(const char *path, size_t *count) {
  FILE *f = fopen(path, "rb");
  if (!f) return NULL;
  fseek(f, 0, SEEK_END);
  long size = ftell(f);
  fseek(f, 0, SEEK_SET);
  uint8_t *b = (uint8_t *)malloc(size);
  if (fread(b, 1, size, f) != (size_t)size) { fclose(f); return NULL; }
  fclose(f);
  long o = 12;
  while (o + 8 <= size) {
    uint32_t len = b[o + 4] | (b[o + 5] << 8) | (b[o + 6] << 16) | ((uint32_t)b[o + 7] << 24);
    if (!memcmp(b + o, "data", 4)) {
      *count = len / 2;
      int16_t *pcm = (int16_t *)malloc(len);
      for (size_t i = 0; i < *count; i++) pcm[i] = (int16_t)(b[o + 8 + 2 * i] | (b[o + 9 + 2 * i] << 8));
      free(b);
      return pcm;
    }
    o += 8 + len + (len & 1);
  }
  free(b);
  return NULL;
}

int main(int argc, char **argv) {
  if (argc < 5) { fprintf(stderr, "usage: pack_wav file.wav payload drop_index out.bin\n"); return 2; }
  size_t n = 0;
  int16_t *pcm = read_wav(argv[1], &n);
  if (!pcm) { fprintf(stderr, "cannot read %s\n", argv[1]); return 1; }
  int payload = atoi(argv[2]);
  int drop = atoi(argv[3]);
  FILE *out = fopen(argv[4], "wb");
  pod_packer_t p;
  pod_packer_init(&p, POD_CODEC_ADPCM, (size_t)payload);
  pod_packer_restart(&p);
  int packets = 0, written = 0;
  size_t start = 0;  /* index of the first sample in the packet being filled */
  for (size_t i = 0; i < n; i++) {
    size_t len = pod_packer_add(&p, pcm[i]);
    if (!len) continue;
    if (packets == drop) {
      pod_packer_dropped(&p);  /* what the firmware does when the radio refuses a packet */
    } else {
      uint8_t hdr[6] = { (uint8_t)start, (uint8_t)(start >> 8), (uint8_t)(start >> 16), (uint8_t)(start >> 24), (uint8_t)len, (uint8_t)(len >> 8) };
      fwrite(hdr, 1, 6, out);
      fwrite(p.buf, 1, len, out);
      written++;
    }
    packets++;
    start = i + 1;
  }
  fclose(out);
  printf("%zu samples -> %d packets (%d written, payload %d bytes)\n", n, packets, written, payload);
  return 0;
}
