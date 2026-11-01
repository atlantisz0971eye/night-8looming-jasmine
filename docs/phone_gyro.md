# A phone's gyroscope turning the body's camera

The body page (`web/body.html`, the Quiet Garden's FLESH layer, `app/`) can take its virtual camera from a phone: the camera looks along what the phone is pointed at, so when a person turns, the camera turns. The phone's orientation (three angles) reaches the page through the mind: the phone page POSTs it to `POST /orient`, the body page reads `GET /orient` twenty times a second. Only the three numbers travel; no picture, no sound.

## What the phone needs: a secure context

A page is given a phone's motion and orientation sensors only in a secure context (HTTPS), and iOS also asks the person (once, from a tap) through `DeviceOrientationEvent.requestPermission()`. (MDN, and Apple's developer forum.) So the phone page must be served over HTTPS, and, since an HTTPS page may not talk to a plain-HTTP address, the mind it posts to must be HTTPS too. The phone page is served by the mind itself, at `/phone`, so that it is one address.

## Ways to get HTTPS, for you and for visitors

1. **Your own phone, on the same network: mkcert.** `mkcert` makes a local certificate authority and certificates signed by it. Install the authority on the phone (on iOS: install the profile, then *Settings > General > About > Certificate Trust Settings* and switch it on; iOS Safari does not let a person click through an untrusted certificate) and make the certificate for the Mac's address:
   `mkcert -install` then `mkcert 192.168.1.20 localhost` (use the Mac's real address), and start the mind with `--host 0.0.0.0` (it then needs `ANTS_ACCESS_CODE`):
   `ANTS_ACCESS_CODE=gallery node scripts/mind_daemon.mjs --host 0.0.0.0 --https-key 192.168.1.20+1-key.pem --https-cert 192.168.1.20+1.pem`
   Open `https://192.168.1.20:8766/phone?code=gallery` on the phone, and the body page with `?live=https://192.168.1.20:8766` (the Quiet Garden page with `?mind=background&daemon=https://192.168.1.20:8766`).
2. **Visitors' phones: a tunnel.** A visitor cannot install a certificate authority. A tunnel that gives the Mac a public HTTPS address (cloudflared, ngrok) lets any phone open `/phone` from a QR code with a valid certificate. It needs the internet at the venue, puts the mind's address on the internet (keep `ANTS_ACCESS_CODE` set, and share only the phone URL with the code), and relies on a third party. Not tried here.
3. **One operator: a phone app that sends OSC.** Apps that send a phone's sensors as OSC over UDP (GyrOSC and the like) need no secure context at all; a few lines in the daemon (or Chataigne) can turn the OSC into the same `POST /orient`. Not built here.

## What was checked, and what was not

Checked: the relay (`POST` then `GET /orient`, clipping, the access code, the recentre counter), the orientation maths (`node scripts/test_bodymodel.mjs`: an upright phone facing north looks along -z, flat it looks down, turned left it looks along -x, tilted up it looks up), and the body page turning its camera when orientation arrives (driven by hand, not by a phone). **Not checked: a real phone**, the HTTPS setup on a real phone, how the first heading is chosen on a given phone (the first reading is taken as the front, and a phone's own heading may drift), and latency over wifi.

## Using it

On the phone: START (the first time the phone asks for the sensors), turn. RECENTRE makes the way you face now the front (on the display, the key R does the same). `?gyroflip=1` on the body page reverses the turning, if it feels the wrong way round.
