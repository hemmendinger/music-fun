// @ts-check
// An example song, written for music-fun so the page works for anyone. It is
// also the pattern for writing your own song file:
//
//  1. Copy this file to a name ending in ".local.js", for example
//     "my-song.local.js", in this same folder. Files ending in ".local.js" stay
//     on your computer: they are never shared, and the page lists them first.
//  2. Change the title, the tempo, the sections and the notes.
//  3. Reload the page. If something in the file is not right, the page says
//     what and where, and plays everything else.
//
// How notes are written:
//  - A bar is cut into 16 small steps (4 beats of 4 steps each), counted from 0.
//    So step 0 is the start of the first bar, step 4 its second beat, step 16
//    the start of the second bar.
//  - "at" is the step a note falls on, counted from the start of the part.
//  - "note" is the key to press, as the number the keyboard sends: 60 is the
//    middle C (C4), 61 is C#4, 62 is D4 and so on. The keyboard's 32 keys run
//    from 41 (F2) to 72 (C5).
//  - "len" is how many steps the page holds the note when it plays it (1 if left out).
//  - "vel" is how hard it is hit, 1 to 127 (100 if left out).
//  - "ghost: true" is a note the page plays along but does not ask of you.
//  - "slide: true" glides into this note from the one before (for the bass).
//  - Notes on the same step are pressed together.
//
// What is heard may be octaves away from the key: the bass sound plays one
// octave below the key and the keyboard sound one octave above.
//
// This tune is original, in A minor, on white keys wherever the drums allow.

/** @type {import('../types.js').Song} */
const song = {
  id: 'example',
  title: 'Example loop',
  tempo: 118,                 // beats a minute
  beatsPerBar: 4,
  stepsPerBeat: 4,

  // In playing order. "bars" is how long one pass through the section lasts.
  sections: [
    { id: 'a', label: 'Part A', bars: 4 },
    { id: 'b', label: 'Part B', bars: 2 }
  ],

  // In the order of the number keys: the first group is key 1, on the front lane.
  groups: [
    { id: 'bass',   label: 'Giraffe athletes', instrument: 'bass',   figure: 'giraffeAthlete', color: '#f2a03d' },
    { id: 'keys',   label: 'Cat swimmers',     instrument: 'lead',   figure: 'catSwimmer',     color: '#e0457b' },
    { id: 'drums',  label: 'Jackal mummies',   instrument: 'drums',  figure: 'jackalMummy',    color: '#d8c9a8' },
    { id: 'guitar', label: 'Dino skeletons',   instrument: 'guitar', figure: 'dinoSkeleton',   color: '#9fb4d9' },
    { id: 'voice',  label: 'Happy robots',     instrument: 'voice',  figure: 'happyRobot',     color: '#39c5a0' }
  ],

  // parts[group][section]. A part is a short pattern that repeats through its
  // section: a 2-bar part plays twice in the 4 bars of Part A. Writing the name
  // of another section instead of a part ('a') plays that section's part again.
  // A group with no entry for a section rests there.
  parts: {
    bass: {
      // A, then G, walking up to C. Keys A2 to E3, heard an octave lower.
      a: {
        bars: 2,
        notes: [
          { at: 0, note: 45, len: 3 },              // A2
          { at: 6, note: 45, len: 2 },              // A2
          { at: 8, note: 48, len: 2 },              // C3
          { at: 12, note: 52, len: 3 },             // E3
          { at: 16, note: 43, len: 3 },             // G2
          { at: 22, note: 43, len: 2 },             // G2
          { at: 24, note: 47, len: 2 },             // B2
          { at: 28, note: 48, len: 4, slide: true } // C3, gliding up from the B2
        ]
      },
      // F, then G, then up to E.
      b: {
        bars: 2,
        notes: [
          { at: 0, note: 41, len: 3 },   // F2
          { at: 6, note: 41, len: 2 },   // F2
          { at: 8, note: 45, len: 2 },   // A2
          { at: 12, note: 48, len: 3 },  // C3
          { at: 16, note: 43, len: 3 },  // G2
          { at: 22, note: 43, len: 2 },  // G2
          { at: 24, note: 47, len: 2 },  // B2
          { at: 28, note: 52, len: 4 }   // E3
        ]
      }
    },

    keys: {
      // Two phrases. The second starts with two lead-in notes (steps 14 and
      // 15) just before the bar line, which lead into the E4 on step 16.
      a: {
        bars: 2,
        notes: [
          { at: 0, note: 64, len: 2 },   // E4
          { at: 2, note: 62, len: 2 },   // D4
          { at: 4, note: 60, len: 2 },   // C4
          { at: 6, note: 57, len: 4 },   // A3
          { at: 14, note: 60 },          // C4, lead-in
          { at: 15, note: 62 },          // D4, lead-in
          { at: 16, note: 64, len: 3 },  // E4
          { at: 20, note: 67, len: 2 },  // G4
          { at: 22, note: 64, len: 2 },  // E4
          { at: 24, note: 62, len: 6 }   // D4
        ]
      },
      b: 'a'   // the same riff again in Part B
    },

    drums: {
      // Each drum is a key: C is the kick, D# the clap and F# the closed hat,
      // in any octave. Here they sit in the middle of the keyboard. You play the
      // kick and the clap; the page plays the hats in between.
      a: {
        bars: 1,
        notes: [
          { at: 0, note: 60, vel: 110 },              // kick, C4
          { at: 2, note: 66, vel: 60, ghost: true },  // hat, F#4
          { at: 4, note: 63 },                        // clap, D#4
          { at: 6, note: 66, vel: 60, ghost: true },
          { at: 8, note: 60, vel: 110 },
          { at: 10, note: 60, vel: 90 },
          { at: 10, note: 66, vel: 60, ghost: true },
          { at: 12, note: 63 },
          { at: 14, note: 66, vel: 60, ghost: true }
        ]
      },
      b: 'a'
    },

    guitar: {
      // Two keys at once on the off-beats, held long. Rests in Part B.
      a: {
        bars: 2,
        notes: [
          { at: 4, note: 57, len: 6 }, { at: 4, note: 64, len: 6 },    // A3 + E4
          { at: 12, note: 57, len: 6 }, { at: 12, note: 64, len: 6 },
          { at: 20, note: 55, len: 6 }, { at: 20, note: 62, len: 6 },  // G3 + D4
          { at: 28, note: 55, len: 4 }, { at: 28, note: 62, len: 4 }
        ]
      }
    },

    voice: {
      // A slow tune over the whole of Part A, in two phrases.
      a: {
        bars: 4,
        notes: [
          { at: 0, note: 57, len: 6 },    // A3
          { at: 8, note: 60, len: 6 },    // C4
          { at: 16, note: 59, len: 6 },   // B3
          { at: 24, note: 55, len: 4 },   // G3
          { at: 32, note: 57, len: 6 },   // A3
          { at: 40, note: 60, len: 4 },   // C4
          { at: 44, note: 62, len: 4 },   // D4
          { at: 48, note: 64, len: 12 }   // E4
        ]
      },
      // Coming back down to A.
      b: {
        bars: 2,
        notes: [
          { at: 0, note: 64, len: 6 },    // E4
          { at: 8, note: 62, len: 6 },    // D4
          { at: 16, note: 60, len: 4 },   // C4
          { at: 20, note: 62, len: 2 },   // D4
          { at: 22, note: 60, len: 2 },   // C4
          { at: 24, note: 57, len: 8 }    // A3
        ]
      }
    }
  }
};

export default song;
