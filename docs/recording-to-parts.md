# From a recording to playable parts

How we turn a finished recording of a song into parts the page can play and teach: a bass part, a drum part, a synth part, a voice line.

**Status:** based on one song so far ("Supreme" by Postiljonen, December 2026). Anything here may turn out to be true of that song only. A second song is the real test.

## Why this exists

The page needs each part of a song written out as notes on a grid. For most songs nobody has published those notes, and working them out by ear is not an option for us. So software reads the recording and a person judges the result by listening. The software cannot hear whether a part sounds right, and the listener does not have to name a single note.

## How sure we are

Every claim in this document carries one of three marks. They matter more than the claims.

| Mark | Meaning |
|---|---|
| **Measured** | Software says so. Nobody has listened to it yet. |
| **Approved** | A person listened and said it was right. |
| **Corrected** | A person listened, it was off, and this is what fixed it. |

A lesson belongs under "What we know" only once it is Approved or Corrected.

## The steps

1. **Split the recording into layers.** A splitter (Demucs) turns one recording into four: bass, drums, voice and "other". Synths and guitars all land in "other".
2. **Find the beat.** Get the tempo from the drum layer and the moment bar 1 starts. Every later step counts in 16th steps from there.
3. **Map the song.** Measure how loud each layer is in every bar. Where layers come in and drop out is where the sections are. It also shows which bars are clean enough to measure.
4. **Find the loop.** Most of a song like this runs on a short loop (4 bars in "Supreme"). Lay every repeat of the loop on top of the others.
5. **Read each layer** with the tool that suits it (next section).
6. **Write the part** into a song file, minding how the page plays lengths (below).
7. **Check it in the page with the sound off:** the song loads, each part lists its keys, the preview runs for the right time.
8. **Listen and judge,** one part at a time, against the same layer at a named time in the recording.

## Which tool for which layer

| Layer | What works | What does not |
|---|---|---|
| Bass | A note reader (Basic Pitch) for which note starts when. Loudness per 16th step for how long each note lasts. | The note reader's lengths. It cuts held notes in two. |
| Synths | The note reader, keeping only notes that come back in most repeats of the loop. | A single pass. It is full of stray notes. It also cannot tell two synth sounds apart. |
| Drums | No note reader at all. Loudness in low, middle and high sound per 16th step: low is the kick, middle the snare, high the hi-hats. | Telling a snare from a tom. |
| Voice | A pitch tracker, keeping the line that comes back the same in several repeats. | Octaves (it jumps). A voice that has been tuned or processed: no syllables can be found, only an outline. |

## What we know

| Claim | Mark | From |
|---|---|---|
| Notes that come back in at least 9 of 12 repeats make a part that sounds like the record. | Approved | Chorus synth: "It sounds pretty good." |
| Bass notes start exactly on the grid; no swing to correct for. | Measured | Starts sit 2 thousandths of a second from the grid on average. |
| The note reader's lengths are too short. Lengths taken from loudness are right. | Corrected | Bass first sounded cut short; after the change: "Smooth." |
| The page sounds each note for 80% of its written length. For a note to sound N steps, write N × 1.25. The last note of a part stays whole so nothing runs past the end of the loop. | Corrected | Bar 3 of the bass was "a little choppy" where the record's bass never stops. |
| Drums can be written from loudness alone. | Approved | Chorus drums: "Drum good." |
| A listener's vague remark points at something that can be measured. "Held a sliver longer?" and "a little choppy around 13 to 16" were both note lengths. | Corrected | Both bass rounds. |
| A listening check needs the layer file and the time to compare against, and where to click on the page. | Corrected | A table of section names was not enough to find the sections. |

## What we are guessing

- **Sections from loudness.** The map of "Supreme" (opening, verse, chorus, verse, chorus, break, ending) comes from layers dropping in and out. Measured.
- **Quieter sections.** The verse bass, verse drums, verse synth, break and ending were written the same way as the chorus. Measured.
- **Voice lines.** The chorus line agrees in three repeats, so its note names are probably right and its octave may not be. The verse voice is an outline. Measured.
- **Who plays what in the drums.** The player gets the kick and the page plays the rest. That was a choice, not a finding.
- **The key.** Published sources disagree. The bass notes fit A flat major.

## What to try next

- **A second song,** to learn which of these lessons hold.
- **Thinning a busy layer to one playable line.** The chorus synth has 79 notes in 4 bars, from more than one sound.
- **How hard each note is hit.** The record's bass has soft and hard notes; the page plays them all alike. Loudness per step could set this.
- **Sounds per song.** The page's sounds were shaped for another song.
- **Making the scripts general.** They have one song's tempo and timings written into them.

## Tools

- **Demucs 4.1.0** (model `htdemucs_ft`) splits the recording. Half a minute for a song on a graphics card.
- **Basic Pitch 0.4.0** reads notes. On Python 3.12 it installs only with `--no-deps`, then onnxruntime, librosa and the rest added by hand.
- **librosa** for tempo, loudness and pitch tracking.
- All of it runs in Linux (WSL). The scripts, layers and measurements live in a private folder beside this project, `music-fun-songs/<song>/`, and are not part of this repository. Song files with a song's actual notes are named `*.local.js` and are not part of it either.

## Songs so far

### "Supreme", Postiljonen

Tempo 104, one 4-bar loop throughout, about 90 bars.

| Part | Section | Mark |
|---|---|---|
| Synth | Chorus | Approved ("pretty good"); still too many notes to play |
| Bass | Chorus | Corrected, then approved ("Smooth") |
| Drums | Chorus | Approved ("Drum good") |
| Bass, drums, synth | Verse | Measured |
| Synth | Ending (extra high line) | Measured |
| Voice | Chorus | Measured |
| Voice | Verse | Measured; outline only |
| Bass, drums, synth | Break | Measured |

## Glossary

This project's words, and the words electronic music production uses for the same things. The second column is what to search for.

| In this project | Production term | Meaning |
|---|---|---|
| **Part** | **Pattern**, or **MIDI clip** | One group's notes for one section, written on a grid of 16th steps and repeated. "Pattern" is the word on drum machines, grooveboxes and in FL Studio; "clip" is Ableton Live's word. |
| **Layer** | **Stem** | One instrument group's sound taken out of a finished recording: bass, drums, voice, or everything else. Tools that do this are called stem separation tools. |
| **Group** | **Track** | One instrument's lane, such as the synth or the bass. In this project a group is also the set of dancers that instrument moves. |
| Getting the notes from a recording | **Audio-to-MIDI transcription** | Transcription is working out the notes of a recording. MIDI is the note format that keyboards and music programs share. |

## Changes to this document

- 2026-12-08: first version, after "Supreme".
- 2026-12-08: added the glossary.
