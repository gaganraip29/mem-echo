// pod_audio.h — Echo Pod audio packets: IMA-ADPCM encoder + packetizer.
// Plain C, shared by the ESP32 firmware and the PC test (firmware/test), so the exact bytes the
// pod sends are tested against the app's decoder (src/pod.js; same as EchoNotes PodManager.kt).
//
// AUDIO packet: [seq u16 LE][codec u8: 0 = PCM16LE 16 kHz mono, 1 = IMA-ADPCM][payload]
// ADPCM: standard IMA, 4 bits per sample, LOW nibble first, encoder state carried across packets.
// The app resets its decoder whenever a sequence number is skipped. So the pod, whenever it has to
// drop a packet, resets its encoder and skips a number too; and every RESYNC_EVERY packets it skips
// one on purpose (no audio is lost) so any unnoticed loss heals within about 1.5 seconds.
#ifndef POD_AUDIO_H
#define POD_AUDIO_H

#include <stdint.h>
#include <stddef.h>

#define POD_CODEC_PCM16 0
#define POD_CODEC_ADPCM 1
#define POD_HEADER 3
#define POD_MAX_PAYLOAD 240
#define POD_RESYNC_EVERY 64

static const int8_t IMA_INDEX[16] = { -1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8 };
static const int16_t IMA_STEP[89] = {
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97,
  107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796,
  876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871,
  5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623,
  27086, 29794, 32767 };

typedef struct { int32_t predictor; int32_t index; } ima_state_t;

static inline void ima_reset(ima_state_t *s) { s->predictor = 0; s->index = 0; }

/* Encode one sample to a 4-bit code; updates the state exactly as the decoder will. */
static inline uint8_t ima_encode(ima_state_t *s, int16_t sample) {
  int32_t step = IMA_STEP[s->index];
  int32_t diff = (int32_t)sample - s->predictor;
  uint8_t code = 0;
  if (diff < 0) { code = 8; diff = -diff; }
  int32_t delta = step >> 3;
  if (diff >= step) { code |= 4; diff -= step; delta += step; }
  if (diff >= (step >> 1)) { code |= 2; diff -= step >> 1; delta += step >> 1; }
  if (diff >= (step >> 2)) { code |= 1; delta += step >> 2; }
  s->predictor += (code & 8) ? -delta : delta;
  if (s->predictor > 32767) s->predictor = 32767;
  if (s->predictor < -32768) s->predictor = -32768;
  s->index += IMA_INDEX[code];
  if (s->index < 0) s->index = 0;
  if (s->index > 88) s->index = 88;
  return code;
}

typedef struct {
  uint8_t codec;        /* POD_CODEC_ADPCM or POD_CODEC_PCM16 */
  size_t payload_max;   /* bytes of payload per packet (from the BLE MTU), even, <= POD_MAX_PAYLOAD */
  uint16_t seq;
  uint16_t sent;        /* packets since the last resync */
  ima_state_t ima;
  uint8_t buf[POD_HEADER + POD_MAX_PAYLOAD];
  size_t len;           /* payload bytes in buf */
  int half;             /* ADPCM: a low nibble is waiting for its high nibble */
} pod_packer_t;

static inline void pod_packer_init(pod_packer_t *p, uint8_t codec, size_t payload_max) {
  p->codec = codec;
  if (payload_max > POD_MAX_PAYLOAD) payload_max = POD_MAX_PAYLOAD;
  if (payload_max < 2) payload_max = 2;
  p->payload_max = payload_max & ~(size_t)1;
  p->seq = 0;
  p->sent = 0;
  ima_reset(&p->ima);
  p->len = 0;
  p->half = 0;
}

/* Start of a recording: fresh encoder; the app also resets when streaming starts. */
static inline void pod_packer_restart(pod_packer_t *p) {
  ima_reset(&p->ima);
  p->len = 0;
  p->half = 0;
  p->sent = 0;
}

/* The radio could not take a packet: tell the app by skipping a number, and start the encoder fresh. */
static inline void pod_packer_dropped(pod_packer_t *p) {
  p->seq++;
  ima_reset(&p->ima);
}

/*
 * Add one 16-bit sample. Returns the packet length (header + payload) when a packet is complete;
 * the packet is in p->buf until the next call. Returns 0 otherwise.
 */
static inline size_t pod_packer_add(pod_packer_t *p, int16_t sample) {
  if (p->len == 0 && !p->half) {
    /* new packet: periodic resync = skip one sequence number and restart the encoder (no audio lost) */
    if (p->sent >= POD_RESYNC_EVERY) { p->seq++; ima_reset(&p->ima); p->sent = 0; }
    p->buf[0] = (uint8_t)(p->seq & 0xff);
    p->buf[1] = (uint8_t)(p->seq >> 8);
    p->buf[2] = p->codec;
  }
  if (p->codec == POD_CODEC_PCM16) {
    p->buf[POD_HEADER + p->len++] = (uint8_t)(sample & 0xff);
    p->buf[POD_HEADER + p->len++] = (uint8_t)((uint16_t)sample >> 8);
  } else {
    uint8_t code = ima_encode(&p->ima, sample);
    if (!p->half) { p->buf[POD_HEADER + p->len] = code; p->half = 1; }
    else { p->buf[POD_HEADER + p->len] |= (uint8_t)(code << 4); p->len++; p->half = 0; }
  }
  if (p->len >= p->payload_max && !p->half) {
    size_t n = POD_HEADER + p->len;
    p->len = 0;
    p->seq++;
    p->sent++;
    return n;
  }
  return 0;
}

#endif
