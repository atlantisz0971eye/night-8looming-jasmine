# The ESP sensor protocol (reserved) / ESP 传感器协议（预留）

Status: the receiving side is built and tested; the ESP firmware is not written yet. 接收端已经做好并测试过，ESP 固件还没写。

## What the ESP sends / ESP 发什么

One **window** every 10 seconds, as JSON, by HTTP POST to the background mind (`scripts/mind_daemon.mjs`):

```
POST http://<computer>:8766/sense
content-type: application/json
x-ants-code: <ANTS_ACCESS_CODE>        (required when the daemon is not on 127.0.0.1)

{
  "device": "esp-eye-01",
  "features": {
    "luminance_mean": 0.52,      "luminance_contrast": 0.31,  "saturation_mean": 0.28,
    "hue_variety": 0.44,         "edge_density": 0.37,        "frame_change": 0.12,
    "loudness_rel": 0.33,        "centroid_norm": 0.21,       "flatness": 0.41,   "onset_norm": 0.18,
    "hue_dominant": 110
  },
  "lat": 51.5102, "lon": -0.2446,   // optional: from the phone, or omitted
  "battery": 82,                    // optional, percent
  "rssi": -61                       // optional, dBm
}
```

- All ten `features` are required numbers; each is **0 to 1** (anything outside is clipped). `hue_dominant` is optional, degrees 0 to 360.
- **Only numbers.** No image and no audio ever leave the device: the ESP computes these in RAM from a 96 x 96 grey/colour frame and a short sound sample and throws the frame away (see the spec, section 4).
- `lat` and `lon` are optional. When present the mind uses them as her position instead of the simulated walk.
- Unknown keys are dropped; a bad value gets `400 {"ok":false,"error":"..."}`; success is `200 {"ok":true,"queued":n}`.

## How each feature is worked out on the device / 每个特征在设备上怎么算

| key | how |
|---|---|
| luminance_mean | mean grey of the frame, 0..1 |
| luminance_contrast | standard deviation of grey, scaled to 0..1 (std / 0.5, clipped) |
| saturation_mean | mean HSV saturation |
| hue_variety | normalised entropy of a 16-bin hue histogram |
| edge_density | share of pixels whose Sobel gradient is above a threshold |
| frame_change | mean absolute grey difference to the previous frame, 0..1 |
| loudness_rel | RMS of the sound relative to its running baseline, mapped to 0..1 |
| centroid_norm | spectral centroid (1024-point FFT at 16 kHz) divided by 4000 Hz |
| flatness | spectral flatness (geometric mean / arithmetic mean of the power spectrum) |
| onset_norm | sudden energy rises per second divided by 4 |

These match `web/simsense.js`, so the simulated and the real windows live in the same 0..1 space.

## The mind's side / 心智这一侧

- `POST /control {"source": "esp"}` takes **only real windows** (a step waits for one); `"mixed"` uses a real window when one arrived in the last 30 s and the simulation otherwise; `"sim"` (default) ignores them. The Quiet Garden page has an INPUT selector for this.
- Rows made from a real window carry `provenance: "sensed (<device>)"` and are marked in the memory matrix; simulated ones say `simulated`.
- The page shows the ESP in the SENSOR INPUT panel: device, number of windows, how long ago, battery, signal, and the ten values as small bars.

## Try it without hardware / 没有硬件时试一试

```
node scripts/mind_daemon.mjs --rate 1            # terminal 1
node scripts/fake_esp.mjs --every 10             # terminal 2: posts plausible windows
# in the page: MIND = BACKGROUND, INPUT = real when there is
```

To let a real ESP on the same network reach it: `ANTS_ACCESS_CODE=... node scripts/mind_daemon.mjs --host 0.0.0.0` (it refuses to listen on the network without a code). The ESP should send the code in `x-ants-code`. Do not expose the port to the internet.
