# SoundShare

SoundShare transfers a compressed image from one computer’s speaker to another computer’s microphone. The sender plays audible ggwave packets. As each data frame passes its CRC check, the receiver paints its part of a low-resolution image preview. Once all compressed bytes pass SHA-256 verification, the receiver displays the full image and enables the download.

## Use the prebuilt download

Extract `SoundShare.zip` on each laptop. In the extracted folder containing `index.html`, run the following command with Python 3 installed.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://localhost:8000/receiver/` on Computer B and `http://localhost:8000/sender/` on Computer A. Both servers only serve static application files on their own laptop. Use the field guide or the steps below for the acoustic transfer. Stop each server with Ctrl+C when finished.

## Run locally from source

Use Node.js 22.12 or later and npm. Run these commands in the directory containing this README.

```sh
npm ci
npm run dev
```

Open the Local URL printed by Vite. The workspace is at `/`, the speaker portal is at `/sender`, the microphone portal is at `/receiver`, and the field guide is at `/guide`. For a completely local two-computer setup, run the project separately on each laptop and use each computer’s own localhost URL.

```sh
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

Deploy the contents of `dist/` to a static HTTPS host. The build generates directory entry points for all three subpages so their URLs can be opened directly. The site bundles the modem, worker, worklet and fonts. No backend, account pairing, signaling service or storage service is required by the application. Vite’s development reload connection is separate from the transfer. Use the production build for offline verification.

## First transfer with two physical computers

1. Use modern desktop Chrome or Edge. On Computer B, open the receiver on HTTPS or localhost, choose the desired physical microphone and click **Start Listening**. Allow access and wait for **Microphone active · decoder ready**.
2. On Computer A, open the sender. Upload the [32 × 32 test card](public/test-card.png) or a small, simple PNG, JPEG or WebP. For a first test, select **Fast** compression, **Audible Normal** modulation, one round and the default 350 ms gap.
3. Use Computer A’s built-in speakers. Start with moderate system volume. Place the receiving microphone roughly 20–50 cm from the speaker in a quiet room. Speak or tap near the microphone to check its live trace before transmission.
4. Compare the original and compressed previews. Read the estimate, click **Start Transmission**, and keep both tabs in the foreground. For an explicit offline test, disconnect the network after the image is prepared and the receiver reports decoder ready.
5. On the receiver, watch the live image fill in strip by strip. Missing strips stay blank until a repeat delivers the corresponding frames. Success requires **Verified · SHA-256 matched**, a visible image and a working **Download image** link. The download contains the exact compressed bytes represented by the sender’s compressed preview.
6. If a packet was lost, keep the receiver open and click **Repeat transmission** on the sender. To reproduce recovery manually, stop the sender partway through a round after some packets arrive, then repeat. The receiver retains accepted sequences. Selecting another image or changing compression creates a new session. Use **Reset** on the receiver to switch to it.
7. Click **Stop listening** to release the microphone. Stopping preserves the current transfer. Reset clears it and stops capture.

**Hardware acceptance remains a manual test.** The automated suite exercises real waveforms and browser capture with a virtual microphone. Two physical laptops, room acoustics and actual speaker/microphone hardware require the procedure above.

## Image preparation and timing

Canvas preserves the aspect ratio, avoids upscaling and emits lossy WebP with a JPEG fallback. Transparent regions are flattened onto white for JPEG. Fast uses a 64 px maximum edge at quality 0.34, Balanced uses 128 px at 0.55, and Quality uses 192 px at 0.78. Image settings allow a 32–256 px edge and a separate quality adjustment. The compressed input limit is 64 KiB. The UI warns above 8 KiB or an estimated three minutes. Smaller, low-detail images work best.

The estimate uses the actual encoded waveform length for each distinct frame length and modulation mode, plus selected gaps and rounds. A maximum-length data frame carries 100 compressed bytes plus a preview strip and takes about 13.55 seconds in Normal or 9.26 seconds in Fast. Under **Gap between packets**, choose **0 ms · Gapless** to schedule consecutive waveforms on adjoining audio sample boundaries, or choose 20 ms for a short pause. The 350 ms default allows more time for room echoes to fade. Frame duration includes modem synchronization and error correction. The sender reports local playback completion. The receiver independently establishes delivery.

## Binary protocol v2 and v1 reception

All multibyte integers are unsigned and big-endian. A modem frame contains a 13-byte header, a payload and a 4-byte trailer. The largest v2 frame is 140 bytes, the variable-length ggwave limit.

| Offset | Bytes | Field |
| --- | ---: | --- |
| 0 | 2 | Magic bytes 0x53 0x53 |
| 2 | 1 | Protocol version 2 (also accepts 1) |
| 3 | 1 | Type 1 START, 2 DATA, 3 END |
| 4 | 4 | Random transfer ID, reused for every replay of the prepared image |
| 8 | 2 | DATA sequence, zero-based. START uses 0. END uses the packet count. |
| 10 | 2 | Total number of DATA chunks |
| 12 | 1 | Payload length in bytes |
| 13 | variable | Binary payload |
| 13 + length | 4 | IEEE CRC-32 of all preceding frame bytes |

START has a 105-byte payload. Bytes 0–3 hold the compressed file size, byte 4 holds the MIME code (0 WebP, 1 JPEG, 2 PNG), and bytes 5–36 hold the raw SHA-256 digest. Bytes 37–40 hold the compressed image width and height (two 16-bit integers). Bytes 41–104 contain a 16-color RGBA palette sampled from the compressed image.

Each DATA payload starts with its file-byte count, followed by those file bytes and up to 22 bytes of packed palette indices. Each index uses four bits, low nibble first. The sender downsamples the decoded compressed image to an aspect-preserving grid of up to 44 samples per DATA packet. The grid uses a scale of min(1, sqrt(44 × packet count / source pixels)); its dimensions round down, with a one-pixel minimum and a hard cap on the total sample count. For a grid of N pixels across T frames, sequence s paints row-major pixels from floor(sN/T) up to, but excluding, floor((s+1)N/T). This mapping places out-of-order strips in their correct locations. Unheard regions remain transparent. The sender shows the same strips after their waveforms have played.

The receiver also accepts v1 sessions, which use only the first 37 metadata bytes and carry file bytes directly in DATA. An older sender produces a verified final image without progressive strips. Refresh both portals to use v2. END has an empty payload. Each round plays two START frames, every DATA frame and one END frame. Redundancy can repeat the entire round up to three times per playback. Manual repeats keep the same ID.

The receiver locks onto the first valid session. It can collect DATA before START, ignores other session IDs and duplicates, and accepts packets in any order. Invalid CRCs, lengths, sequence bounds and metadata are rejected. END marks an incomplete round when required data or metadata is missing. Losing END does not prevent verification. If END is lost, 30 seconds of packet silence during a partial transfer marks the session incomplete and keeps previously recovered chunks. An incorrect final chunk length discards that chunk. A SHA-256 mismatch clears the data chunks, retains metadata and allows a fresh round. Acknowledgements are unnecessary.

## Audio implementation

- **Modem.** The official npm package `ggwave@0.4.0` embeds its WebAssembly binary. The adapter uses its shipped Embind methods `getDefaultParameters`, `init`, `encode`, `decode` and `free`. It passes Uint8Array payloads directly, configures float32 PCM and copies borrowed signed-byte views before reuse. The two selected audible protocols use the modem’s FSK and Reed–Solomon correction. [Official ggwave project](https://github.com/ggerganov/ggwave) · [JavaScript binding source](https://github.com/ggerganov/ggwave/blob/master/bindings/javascript/emscripten.cpp)
- **Output.** A user gesture starts Web Audio. A mono 48 kHz AudioBuffer carries each generated packet. Web Audio handles output-device conversion. The output gain starts at 50% of the modem’s 60% amplitude and is capped at 80% of that amplitude. The player queues the next buffer while the current one is playing and schedules its start on the audio clock. Stop cancels both active and queued audio. The progress display uses the audio clock and the monitor reads post-gain PCM.
- **Input.** A user gesture requests microphone capture. Supported echo cancellation, noise suppression and automatic gain controls are requested off. Actual track values appear under Capture settings. The AudioWorklet batches continuous mono samples and transfers them through a MessageChannel to a dedicated decoder worker. The worker preserves partial FFT frames and feeds ggwave complete 1,024-sample blocks. The preferred AudioContext rate is 48 kHz. Other context rates use a phase-continuous linear resampler. Worklet output is silent.
- **Reconstruction.** The application combines ordered binary chunks, enforces the advertised size and hashes the result with Web Crypto. Only verified bytes become a typed Blob, object URL, image and download. The original filename is omitted from the acoustic stream.
- **Lifecycle.** Stop and navigation release audio contexts and tracks, terminate the decoder worker and disconnect audio nodes. Preview object URLs are revoked on replacement and unmount. Reset also discards partial data. A page reload starts a new session.

## Automated verification

`npm test` runs Vitest against the production parser, assembler and the actual ggwave WASM encoder/decoder. It covers UTF-8 text, binary frames with deterministic additive noise, CRC-32, headers, sequence numbering, duplicates, missing data, late metadata, damaged and truncated packets, length and digest failures, session isolation, 44.1 kHz input conversion, and exact reconstruction of the PNG after a dropped acoustic frame.

For a browser-level test, leave the production preview running at port 4173 and use a second terminal with Google Chrome installed.

```sh
npm run test:browser
```

Set `CHROME_PATH` to a Chromium executable if needed. Set `TEST_ORIGIN` to test another local production preview. The test uploads the fixture through the sender UI, records post-gain speaker PCM, and supplies that WAV to a separate Chrome process as a virtual microphone. Playback is muted. Both browser contexts are switched offline during transfer. The test exercises getUserMedia, the AudioWorklet, the worker, actual WASM decoding, image rendering and download, and compares the downloaded bytes with the sender’s compressed preview. The test also checks that gapless buffers share a sample boundary and that the first two receiver previews match the corresponding partially drawn sender previews before download becomes available. Temporary recordings are deleted at the end. The virtual device and recording tap exist only in the test harness.

## Browser and hardware limits

Microphone access, AudioWorklet and Web Crypto require a secure context. Use HTTPS or localhost on each computer. Plain HTTP on a LAN IP is insufficient. Embedded hosts may require permission to use a microphone in their frame. Open the site directly in a desktop browser for physical testing. Other browsers depend on their Web Audio, microphone, canvas encoding and WASM support.

Laptop audio enhancement, noise gates, room echo, clipping, aggressive power saving and Bluetooth headsets can disrupt decoding. Start with Normal mode and short distances. If reception stalls, inspect the live trace, select a different microphone, check actual track processing settings, reduce distortion and repeat. Allow only one active sender nearby. The protocol provides integrity but no encryption or sender authentication. Nearby compatible devices can receive the image.

## Reference projects and licenses

- The official ggwave modem is MIT licensed. SoundShare uses the published binding for modulation and error correction. The distribution includes notices in [THIRD-PARTY-NOTICES.txt](public/THIRD-PARTY-NOTICES.txt). [ggwave license](https://github.com/ggerganov/ggwave/blob/master/LICENSE)
- Wavepx documents quantized image modes and a reliable file-transfer handshake. SoundShare needs exact compressed WebP/JPEG bytes and one-way repeat rounds, so it implements its own small application protocol over ggwave. Wavepx is MIT licensed and is a design reference. [Wavepx repository](https://github.com/0xNtive/wavepx)
- Audio Data Transfer demonstrates browser microphone capture and a custom audible 4-FSK modem with acoustic acknowledgements. It is ISC licensed and is a design reference. [Audio Data Transfer repository](https://github.com/melbinjp/audio_data_transfer)

## Project layout

| Path | Responsibility |
| --- | --- |
| `src/audio/` | ggwave adapter, PCM resampler, scheduled playback, microphone capture, worklet and decoder worker |
| `src/image/` | Browser decoding, resizing and compression |
| `src/protocol/` | Binary packet schema, CRC-32, SHA-256 and reassembly |
| `src/ui/` | Workspace, sender, receiver, live monitors and field guide |
| `tests/` | Protocol tests, real-modem loopback tests and two-browser audio integration test |
