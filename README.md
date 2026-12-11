# music-fun

Play a song's parts on a MIDI keyboard, and each part moves its own group of dancers on a web page. The page makes the sound. When you get through a part, the page keeps repeating it in time while you move on to the next group.

It began as an homage to Michel Gondry's video for Daft Punk's "Around the World", in which every group of dancers stands for one instrument. The dancers here are original and drawn in code.

## Run it

You need Python 3 and Chrome (or Edge). There is nothing to install and nothing to build.

1. In this folder, run `python tools/serve.py`.
2. Open http://127.0.0.1:8000/ in Chrome.
3. Plug in a MIDI keyboard, click Start, and choose Allow when Chrome asks about MIDI devices.

Use wired speakers or headphones: Bluetooth adds a delay you will hear.

On any git branch but `main`, the page shows the branch's name in the tab's title and beside the heading. With several copies of the project open at once, each on its own port, that tells them apart.

### Why there is a Start button

A browser keeps a page silent until you click it or press a key on the computer's keyboard. A note played on a MIDI keyboard does not count, so without that click you could play and hear nothing. Start is that click. It turns on the sound and asks Chrome for your MIDI keyboard. If the sound goes to sleep later (a closed lid, a long time on another tab), the button says Start again and a click wakes it.

## Your own songs

`app/songs/example.js` is an example song, and its comments explain how a song is written. To add your own, copy it to a name ending in `.local.js` in the same folder (for example `my-song.local.js`), change the notes, and reload the page. Your own songs are listed first. Git ignores files ending in `.local.js`, so a song's notes stay on your computer.

## Other pages

- `/tools/stage-check.html`: the stage and the dancers, with buttons instead of a keyboard.
- `/tools/kitten-check.html`: the kitten stage, a kitten for each key that glows while its key is held. No sound.
- `/tools/midi-check.html`: shows what your keyboard sends.
- `/tools/sound-palette.html`, `/tools/sound-check.html`, `/tools/dancer-check.html`: the first small demos.
- `/tests/`: runs the tests in the browser.

## Tests

`python tools/run_tests.py` runs every test in headless Chrome and prints the result. `--only NAME` runs the test files with NAME in their name. `--shots DIR` also saves the pictures that tests take of the stage. `python tools/page_shot.py index.html out.png` takes a picture of a whole page.

## How the code is laid out

- `app/core/`: logic with no sound and no drawing: reading the keyboard, following a part, the shared clock, lessons, options.
- `app/sound/`: the sound engine and the five sounds. Everything is synthesized.
- `app/stage/`: the stage, the lamps and the dancers. Each look is one file in `app/stage/figures/`.
- `app/session.js` and `app/session/`: joins the three. Key presses go in; sound, dancing and repeats come out.
- `app/ui/`, `app/main.js`, `index.html`: the page.
- `app/songs/`: song files.
- `app/types.js`: the shapes these pieces pass to each other.

The code is plain browser modules.
