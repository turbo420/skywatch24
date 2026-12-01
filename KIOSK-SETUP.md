# SkyWatch 24 on a TV with a Raspberry Pi

Turn a spare TV into a 24-hour weather channel that starts by itself when it's powered on.

## What you need

| Item | Notes |
|---|---|
| Raspberry Pi 4 (2 GB or more) or Pi 5 | A Pi 3 works but the radar animation is choppy. |
| Official power supply | Under-powered Pis freeze over time. |
| microSD card, 16 GB or larger | |
| HDMI cable (micro-HDMI on the Pi 4/5) | |
| *Optional:* HDMI-to-RCA (composite) converter | For an old tube TV with only yellow/white/red jacks — the most authentic look. |
| *Optional:* small USB keyboard/mouse | Only needed during setup. |

## 1. Install Raspberry Pi OS

1. On your computer, install **Raspberry Pi Imager** from raspberrypi.com/software.
2. Choose your Pi model → **Raspberry Pi OS (64-bit)** (the normal desktop version, not "Lite") → your SD card.
3. Click **Edit settings** (the gear) before writing and set:
   - a username and password,
   - your Wi-Fi name and password,
   - your time zone.
4. Write the card, put it in the Pi, connect the TV and power it on.

## 2. Copy SkyWatch 24 to the Pi

Copy this whole folder to the Pi's home folder and name it `skywatch24`
(for example `/home/pi/skywatch24` — replace `pi` with your username everywhere below).
A USB stick is easiest: copy the folder onto it, plug it into the Pi and drag it into the home folder.

> If you put SkyWatch 24 online (for example on GitHub Pages), you can skip this step and
> step 3, and use your web address instead of `http://localhost:8024` in step 4.

## 3. Serve it on the Pi (starts automatically)

Open **Terminal** on the Pi and paste:

```bash
sudo tee /etc/systemd/system/skywatch24.service >/dev/null <<EOF
[Unit]
Description=SkyWatch 24 web server
After=network.target

[Service]
User=$USER
ExecStart=/usr/bin/python3 -m http.server 8024 --bind 127.0.0.1 --directory $HOME/skywatch24
Restart=always

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl enable --now skywatch24
```

Check it: open Chromium on the Pi and go to `http://localhost:8024` — the channel should appear.

## 4. Start full-screen at power-on

Choose your city in the address below (`q=`) — a city name or ZIP code.

**Raspberry Pi OS from late 2024 onward (labwc desktop):**

```bash
mkdir -p ~/.config/labwc
echo 'chromium --kiosk --noerrdialogs --disable-infobars --disable-session-crashed-bubble --autoplay-policy=no-user-gesture-required --check-for-update-interval=31536000 "http://localhost:8024/?kiosk&fill&q=Atlanta"' >> ~/.config/labwc/autostart
```

**Older Raspberry Pi OS Bookworm (Wayfire desktop):** edit `~/.config/wayfire.ini` and add:

```ini
[autostart]
skywatch = chromium-browser --kiosk --noerrdialogs --disable-infobars --disable-session-crashed-bubble --autoplay-policy=no-user-gesture-required "http://localhost:8024/?kiosk&fill&q=Atlanta"
```

(If one of `chromium` / `chromium-browser` isn't found, use the other.)

`--autoplay-policy=no-user-gesture-required` lets the music, narrator and **warning alarm**
play without anyone clicking the screen first.

## 5. Keep the screen on

```bash
sudo raspi-config
```

**Display Options → Screen Blanking → No**, then **Finish** and reboot:

```bash
sudo reboot
```

The Pi should boot straight into SkyWatch 24.

## Handy address options

Add these to the address in step 4, joined with `&`:

| Option | What it does |
|---|---|
| `kiosk` | Hides the buttons, full screen. |
| `fill` | Fills the whole TV instead of a 4:3 box (leave it off on an old 4:3 tube TV). |
| `q=Denver` or `q=30301` | Sets the location. |
| `era=90s` / `era=2000s` | Changes the look. |
| `icons=pixel` | Pixel-art weather icons. |
| `status` | Opens the system-status panel (to check data feeds). |

Example: `http://localhost:8024/?kiosk&q=Chicago&era=90s`

## Old tube TV (composite) tips

- The easiest route is an **HDMI-to-RCA converter** (about $15): Pi → HDMI → converter → yellow video jack.
- Leave `fill` **off** — tube TVs are 4:3, which is exactly SkyWatch 24's classic shape.
- Pi 4 also has composite video built into its 3.5 mm jack (needs a special "TRRS" A/V cable and a
  `config.txt` change); the converter is simpler and more reliable.

## Settings and changing things later

Plug in a mouse, press **Esc** to leave kiosk mode, click **⚙ Settings**, then reload with **F5**.
Settings (voice, look, segments, saved locations) are remembered on the Pi.

## Troubleshooting

| Problem | Fix |
|---|---|
| Blank page | `sudo systemctl status skywatch24` — make sure the folder path in step 3 is right. |
| "Technical difficulties" | The Pi isn't online — check Wi-Fi. Data refreshes on its own once it reconnects. |
| No sound | Check the TV input volume; on the Pi, right-click the speaker icon and choose HDMI. |
| Screen goes black after a while | Redo step 5; also turn off the TV's own "auto power off" / eco setting. |
