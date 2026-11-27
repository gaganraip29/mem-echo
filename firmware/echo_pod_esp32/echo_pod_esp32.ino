// Echo Pod firmware for ESP32 — a Bluetooth LE microphone with one button and one LED.
// It speaks the same protocol as the Echo Yaad web app (src/pod.js) and the Echo Notes Android app:
//
//   Service  e5c0a000-6f2b-4a8c-9d4e-0c1a2b3c4d5e   (advertised name "Echo Pod")
//   AUDIO    e5c0a001-…  notify  [seq u16 LE][codec 1 = IMA-ADPCM][payload]   16 kHz mono
//   CONTROL  e5c0a002-…  write   0x01 start streaming · 0x02 stop · 0x03 bookmark
//   STATUS   e5c0a003-…  read/notify [battery % (255 = unknown)][flags: bit0 button held, bit1 charging]
//
// What the button does is decided by the app (press = start/stop listening, hold = tell or ask,
// press while a reminder rings = done); the pod only reports "held" / "released" in STATUS.
//
// Boards (Arduino IDE, "esp32" boards by Espressif, core 2.x or 3.x; no extra libraries):
//   • ESP32 DevKit (WROOM-32): bench testing with what you have. Button = the BOOT button.
//   • Seeed XIAO ESP32-S3: same 21 × 17.5 mm footprint as the XIAO the prototype case was designed for,
//     so it fits hardware/3d/stl/proto_*.stl. Pick board "XIAO_ESP32S3".
//
// Wiring (INMP441 microphone; L/R to GND = left channel, VDD to 3V3):
//                      SCK        WS         SD         Button (to GND)   LED
//   ESP32 DevKit       GPIO 26    GPIO 25    GPIO 33    GPIO 0 (BOOT)     GPIO 2 (on board)
//   XIAO ESP32-S3      D1/GPIO 2  D2/GPIO 3  D3/GPIO 4  D0/GPIO 1         GPIO 21 (on board)
//
// Honest status: written for the hackathon and checked on a PC (the audio encoder and packets are
// tested against the app's decoder: firmware/test). Not yet flashed onto a board: expect to tune
// MIC_SHIFT (loudness) and the LED polarity on first try.

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <driver/i2s.h>
#include "pod_audio.h"

// ---------- board pins ----------
#if defined(ARDUINO_XIAO_ESP32S3)
  #define PIN_I2S_SCK 2
  #define PIN_I2S_WS 3
  #define PIN_I2S_SD 4
  #define PIN_BUTTON 1
  #define PIN_LED 21
  #define LED_ON LOW          // the XIAO ESP32-S3 user LED lights when the pin is LOW
#else
  #define PIN_I2S_SCK 26
  #define PIN_I2S_WS 25
  #define PIN_I2S_SD 33
  #define PIN_BUTTON 0
  #define PIN_LED 2
  #define LED_ON HIGH
#endif
#define LED_OFF (LED_ON == HIGH ? LOW : HIGH)

// Battery: a 100k/100k divider from the cell to this ADC pin, or -1 if not fitted (reports "unknown").
#define PIN_BATTERY -1

// Loudness: the INMP441 gives 24-bit samples in 32-bit words. Shift right by 14 = 4x louder than 16.
#define MIC_SHIFT 14

#define SAMPLE_RATE 16000

static const char *SERVICE_UUID = "e5c0a000-6f2b-4a8c-9d4e-0c1a2b3c4d5e";
static const char *AUDIO_UUID   = "e5c0a001-6f2b-4a8c-9d4e-0c1a2b3c4d5e";
static const char *CONTROL_UUID = "e5c0a002-6f2b-4a8c-9d4e-0c1a2b3c4d5e";
static const char *STATUS_UUID  = "e5c0a003-6f2b-4a8c-9d4e-0c1a2b3c4d5e";

static BLEServer *server = nullptr;
static BLECharacteristic *audioChr = nullptr;
static BLECharacteristic *statusChr = nullptr;

static volatile bool connected = false;
static volatile bool streaming = false;
static volatile bool restartRequested = false;
static volatile bool bookmarkRequested = false;
static volatile uint16_t peerMtu = 23;

static pod_packer_t packer;
static bool buttonDown = false;
static uint32_t buttonChangedAt = 0;
static uint32_t lastStatusAt = 0;

// ---------- status ----------
static uint8_t batteryPercent() {
#if PIN_BATTERY >= 0
  uint32_t mv = analogReadMilliVolts(PIN_BATTERY) * 2;  // divider halves the voltage
  if (mv >= 4150) return 100;
  if (mv <= 3300) return 0;
  return (uint8_t)((mv - 3300) * 100 / 850);
#else
  return 255;  // unknown: the app shows no percentage
#endif
}

static void sendStatus() {
  uint8_t status[2] = { batteryPercent(), (uint8_t)(buttonDown ? 1 : 0) };  // bit1 charging: not wired
  statusChr->setValue(status, 2);
  if (connected) statusChr->notify();
  lastStatusAt = millis();
}

// ---------- BLE ----------
class ServerEvents : public BLEServerCallbacks {
  void onConnect(BLEServer *) override { connected = true; }
  void onDisconnect(BLEServer *) override {
    connected = false;
    streaming = false;
    peerMtu = 23;
    BLEDevice::startAdvertising();  // be findable again straight away
  }
  void onMtuChanged(BLEServer *, esp_ble_gatts_cb_param_t *param) override { peerMtu = param->mtu.mtu; }
};

class ControlEvents : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *c) override {
    size_t n = c->getLength();
    if (!n) return;
    uint8_t cmd = c->getData()[0];
    if (cmd == 0x01) { streaming = true; restartRequested = true; }
    else if (cmd == 0x02) { streaming = false; }
    else if (cmd == 0x03) { bookmarkRequested = true; }
  }
};

static void setupBle() {
  BLEDevice::init("Echo Pod");
  BLEDevice::setMTU(247);  // ask for big packets; the phone decides
  server = BLEDevice::createServer();
  server->setCallbacks(new ServerEvents());
  BLEService *svc = server->createService(SERVICE_UUID);

  audioChr = svc->createCharacteristic(AUDIO_UUID, BLECharacteristic::PROPERTY_NOTIFY);
  audioChr->addDescriptor(new BLE2902());

  BLECharacteristic *control = svc->createCharacteristic(CONTROL_UUID, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  control->setCallbacks(new ControlEvents());

  statusChr = svc->createCharacteristic(STATUS_UUID, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  statusChr->addDescriptor(new BLE2902());

  svc->start();
  BLEAdvertising *adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SERVICE_UUID);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
  sendStatus();
}

// ---------- microphone ----------
static void setupMic() {
  i2s_config_t cfg = {};
  cfg.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX);
  cfg.sample_rate = SAMPLE_RATE;
  cfg.bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT;
  // Read both channels and use the louder one: on the classic ESP32 the INMP441's left channel
  // often arrives in the "right" slot, so guessing wrong would give silence.
  cfg.channel_format = I2S_CHANNEL_FMT_RIGHT_LEFT;
  cfg.communication_format = I2S_COMM_FORMAT_STAND_I2S;
  cfg.intr_alloc_flags = ESP_INTR_FLAG_LEVEL1;
  cfg.dma_buf_count = 6;
  cfg.dma_buf_len = 256;
  i2s_driver_install(I2S_NUM_0, &cfg, 0, nullptr);
  i2s_pin_config_t pins = {};
  pins.mck_io_num = I2S_PIN_NO_CHANGE;
  pins.bck_io_num = PIN_I2S_SCK;
  pins.ws_io_num = PIN_I2S_WS;
  pins.data_out_num = I2S_PIN_NO_CHANGE;
  pins.data_in_num = PIN_I2S_SD;
  i2s_set_pin(I2S_NUM_0, &pins);
}

// ---------- LED: blink while waiting for the phone, glow while listening ----------
static void updateLed() {
  uint32_t t = millis();
  bool on;
  if (bookmarkRequested) { on = (t / 80) % 2; }                 // quick flicker = bookmark
  else if (!connected) on = (t % 1500) < 100;                    // short blink: waiting for the phone
  else if (streaming) on = true;                                 // steady: listening
  else on = (t % 4000) < 60;                                     // rare blip: connected, idle
  digitalWrite(PIN_LED, on ? LED_ON : LED_OFF);
}

// ---------- button: report held / released, debounced ----------
static void updateButton() {
  bool down = digitalRead(PIN_BUTTON) == LOW;
  uint32_t t = millis();
  if (down != buttonDown && t - buttonChangedAt > 25) {
    buttonDown = down;
    buttonChangedAt = t;
    sendStatus();
  }
}

void setup() {
  pinMode(PIN_LED, OUTPUT);
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  Serial.begin(115200);
  setupMic();
  setupBle();
  pod_packer_init(&packer, POD_CODEC_ADPCM, 20);
  Serial.println("Echo Pod ready: open Echo Yaad and tap Scan for Echo Pod");
}

void loop() {
  static int32_t raw[512];  // interleaved stereo frames: [a, b, a, b, ...]
  static int32_t dc = 0;    // running average, removes the microphone's DC offset
  static int64_t energy[2] = { 0, 0 };
  static int channel = 0;   // which slot the microphone is in (chosen by loudness)
  static uint32_t bookmarkUntil = 0;

  updateButton();
  updateLed();
  if (bookmarkRequested && !bookmarkUntil) bookmarkUntil = millis() + 600;
  if (bookmarkUntil && millis() > bookmarkUntil) { bookmarkRequested = false; bookmarkUntil = 0; }
  if (millis() - lastStatusAt > 10000) sendStatus();

  size_t bytes = 0;
  i2s_read(I2S_NUM_0, raw, sizeof(raw), &bytes, pdMS_TO_TICKS(20));  // ~16 ms of audio
  if (!connected || !streaming || bytes == 0) return;

  if (restartRequested) {
    restartRequested = false;
    // Payload size follows the negotiated MTU: notify carries MTU - 3 bytes, minus our 3-byte header.
    size_t payload = peerMtu > 26 ? (size_t)peerMtu - 6 : 20;
    uint16_t seq = packer.seq;
    pod_packer_init(&packer, POD_CODEC_ADPCM, payload);
    packer.seq = seq;
  }

  size_t frames = bytes / 8;
  for (size_t i = 0; i < frames; i++) {
    for (int c = 0; c < 2; c++) {
      int32_t v = raw[2 * i + c] >> 16;
      energy[c] += (int64_t)v * v - (energy[c] >> 12);  // slow running energy per slot
    }
  }
  if (energy[1 - channel] > energy[channel] * 4) channel = 1 - channel;  // switch only if clearly louder

  for (size_t i = 0; i < frames; i++) {
    int32_t s = raw[2 * i + channel] >> MIC_SHIFT;
    dc += (s - dc) >> 10;
    s -= dc;
    if (s > 32767) s = 32767;
    if (s < -32768) s = -32768;
    size_t len = pod_packer_add(&packer, (int16_t)s);
    if (!len) continue;
    if (!connected) { pod_packer_dropped(&packer); continue; }
    audioChr->setValue(packer.buf, len);
    audioChr->notify();
  }
}
