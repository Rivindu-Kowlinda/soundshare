# SoundShare

Send a small image between two nearby computers using a speaker and a microphone. The sender converts image bytes into audible tones. The receiver draws a preview as packets arrive, fills in missing strips on repeat transmissions, and enables the download once the complete file passes SHA-256 verification.

**Try it on two laptops.** Open the receiver first, click **Start Listening**, then choose a small image on the sender and click **Start Transmission**. Both portals run in the browser. [Receiver](https://soundshare-one.vercel.app/receiver) · [Sender](https://soundshare-one.vercel.app/sender) · [Field guide](https://soundshare-one.vercel.app/guide)

## Run from source

Use Node.js 22.12 or later and npm. From the repository root, run:

```sh
cd web
npm ci
npm run dev
```

Open the localhost URL printed by Vite. For a production build, run `npm test` and `npm run build` from the same directory. The output is `web/dist/`. For hosting on Vercel, set the project root to `web`, choose the Vite preset, use `npm run build`, and set the output directory to `dist`. SoundShare requires HTTPS or localhost for microphone access.

## Run the portable build

Download and extract [SoundShare.zip](SoundShare.zip) on each computer. In the extracted directory containing `index.html`, run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://localhost:8000` on each laptop. Each serves its own copy of the app, and the image travels through sound.

## Repository guide

| Location | Contents |
| --- | --- |
| [Application README](web/README.md) | Acoustic protocol, browser requirements, two-laptop instructions, tests and hardware limits |
| [Application source](web/src/) | React portals, image preparation, packet assembly and Web Audio modem |
| [Automated tests](web/tests/) | Packet validation, waveform loopback and a two-browser transfer test |
| [Public assets](web/public/) | Test image, app icon and third-party license notices |
| [Portable build](SoundShare.zip) | Complete static app with its own README |

## Privacy and integrity

The app processes images and microphone audio locally. CRC-32 checks individual packets, and SHA-256 checks the reconstructed file against the digest sent over sound. The transmission is unencrypted and unauthenticated. A nearby compatible receiver can recover the image. Running SoundShare requires no API keys or environment files.
