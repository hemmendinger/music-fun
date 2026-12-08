// @ts-check
// The shapes that the parts of the app pass to each other, written as JSDoc so
// the code stays plain JavaScript that a browser runs as it is. Nothing in this
// file runs. Other files refer to these with, for example:
//
//   /** @typedef {import('../types.js').Song} Song */

// ---------- The song ----------

/**
 * One note of a part.
 * @typedef {object} PartNote
 * @property {number} at       Where it falls, counted in grid steps (16th notes) from the start of the part. A whole number,
 *                             0 or more in a song file. A lesson's phrase may count lead-in notes below 0.
 * @property {number} note     The key to press, as the MIDI note number the keyboard sends (60 is C4, the middle C).
 *                             What is heard may be octaves away: each sound has its own octave setting.
 * @property {number} [len]    How long the page holds it when the page plays it, in grid steps. Default 1.
 * @property {number} [vel]    How hard it is hit, 1 to 127. Default 100.
 * @property {boolean} [ghost] True for a note the page plays in loops and previews but does not ask of the player.
 *                             Ghost notes never move the dancers.
 * @property {boolean} [slide] For a sound that plays one note at a time: glide into this note from the one before.
 */

/**
 * What one group plays during one section: a short pattern that repeats.
 * @typedef {object} Part
 * @property {number} bars        Length of the pattern in bars.
 * @property {PartNote[]} notes   Any order in a song file; sorted by `at` once the song is loaded.
 *                                Notes with the same `at` are pressed together.
 */

/**
 * A stretch of the song, such as a verse.
 * @typedef {object} Section
 * @property {string} id
 * @property {string} label   Shown to the player.
 * @property {number} bars    Length of one pass through the section.
 */

/**
 * A group of dancers and the instrument they stand for.
 * @typedef {object} Group
 * @property {string} id
 * @property {string} label        Shown to the player, for example "Cat swimmers".
 * @property {string} instrument   Id of a sound in app/sound/patches.js.
 * @property {string} figure       Id of a look in app/stage/figures/.
 * @property {string} color        The group's colour as a CSS hex colour: its lane, its lamps and its button.
 * @property {number} [size]       How many dancers. Default 4.
 */

/**
 * A song, as written in a song file. Loading it fills in every default, sorts
 * the notes and replaces part names with the parts they point to.
 * @typedef {object} Song
 * @property {string} id
 * @property {string} title
 * @property {number} tempo            Beats per minute.
 * @property {number} [beatsPerBar]    Default 4.
 * @property {number} [stepsPerBeat]   Default 4, which makes one grid step a 16th note.
 * @property {Section[]} sections      In playing order. The first one is where the song starts.
 * @property {Group[]} groups          In the order of the number keys: the first group is key 1 and stands on the front lane.
 * @property {Record<string, Record<string, Part | string>>} parts
 *   parts[groupId][sectionId]. A string names another section of the same group whose part is used again.
 *   A missing entry means the group rests during that section.
 */

// ---------- Sound ----------

/**
 * A sounding note, as handed back by the sound engine. Only the engine looks inside.
 * @typedef {object} Voice
 */

/**
 * What the engine says about one of its sounds.
 * @typedef {object} InstrumentInfo
 * @property {string} id
 * @property {string} label       Shown to the player, for example "Bass".
 * @property {'synth' | 'voice' | 'drums'} kind
 * @property {boolean} mono       True when it plays one note at a time and slides between held keys.
 * @property {string} hint        One plain sentence on how it should sound.
 * @property {number} testNote    A key that shows the sound off, as a MIDI note number.
 */

/**
 * The sound engine (app/sound/engine.js). Every time is in seconds on the audio
 * context's own clock. A time that is left out means "now".
 * @typedef {object} Engine
 * @property {BaseAudioContext} context
 * @property {GainNode} master        The last volume stage before the speakers.
 * @property {AnalyserNode} analyser  For a level meter.
 * @property {(instrument: string, note: number, velocity: number, when?: number) => Voice} noteOn
 *   A key going down. It sounds until noteOff; drums and plucked sounds die away by themselves.
 * @property {(voice: Voice, when?: number) => void} noteOff
 *   The key coming back up. Safe to call twice.
 * @property {(instrument: string, note: number, velocity: number, when: number, seconds: number, options?: { slideFrom?: number }) => Voice} play
 *   A note of known length, for loops and previews. It never disturbs the keys being held.
 *   `slideFrom` starts it on another note and glides to this one.
 * @property {(voice: Voice, when?: number) => void} cut
 *   Silences a voice within a few milliseconds, even one that has not started to sound yet.
 * @property {(when?: number) => void} allOff
 *   Silences everything: held keys, loop notes and echoes.
 * @property {(amount: number, when?: number) => void} setSweep
 *   0 leaves the sound open, 1 closes a filter over everything. This is the mod wheel.
 * @property {(bpm: number) => void} setTempo
 *   Keeps the echoes in time with the song.
 * @property {() => InstrumentInfo[]} instruments
 */

// ---------- Movement and the stage ----------

/**
 * How far a group may travel on its lane.
 * @typedef {object} StepLimits
 * @property {number} count   Number of steps on the lane, numbered from 0 at the low left end.
 * @property {number} min     Lowest step the group's leading dancer may stand on.
 * @property {number} max     Highest step the leading dancer may stand on.
 * @property {number} home    Where the leading dancer starts.
 */

/**
 * One move of a group, worked out by a movement rule.
 * @typedef {object} Move
 * @property {number} fromStep   Step of the leading dancer before the move.
 * @property {number} toStep     Step of the leading dancer after it.
 * @property {'up' | 'down' | 'same' | 'blocked' | 'right' | 'wrap'} kind
 *   up and down: one step along the lane. same: a hop in place. blocked: a hop in place at the end of the lane.
 *   right: one step on when walking the loop. wrap: off the high end and back on at the low end.
 * @property {boolean} quick     True when it comes right after the move before, so the hop is smaller.
 */

/**
 * The stage (app/stage/stage.js). Times are milliseconds on the performance.now()
 * clock. A time may lie a little in the future; the stage acts on it when it comes.
 * @typedef {object} Stage
 * @property {(groups: Group[]) => void} setGroups
 *   Puts these groups on stage, the first on the front lane, everyone standing on their home step.
 * @property {(groupId: string) => StepLimits} limits
 * @property {(groupId: string, move: Move, timeMs: number) => void} step
 *   The group makes one move: every dancer in it hops together.
 * @property {(groupId: string, step: number) => void} place
 *   Stands the group on a step at once, with no hop. Used to start over.
 * @property {(groupId: string, reaction: string, timeMs: number) => void} react
 *   A wrong note: one of the names in REACTIONS (app/names.js). The group keeps its step.
 * @property {(groupId: string, routine: string, timeMs: number) => void} routine
 *   A bigger move set off by a trigger: one of the names in ROUTINES (app/names.js).
 * @property {(groupId: string, state: { selected?: boolean, looping?: boolean, resting?: boolean }) => void} setGroupState
 *   selected: the keyboard is playing this group. looping: the page is repeating its part.
 *   resting: it has nothing to play in this section. Only the properties given are changed.
 * @property {(timeMs: number, downbeat: boolean) => void} beat
 *   A beat of the shared clock, for the lamps. `downbeat` is true on the first beat of a bar.
 * @property {(mode: 'wide' | 'follow', groupId?: string) => void} setCamera
 *   wide shows the whole stage; follow moves in on one group.
 * @property {(on: boolean, timeMs: number) => void} setFinale
 *   On: every group leaves its lane and joins one shared path. Off: back to the lanes.
 * @property {(kind: 'repeat' | 'preview', groupId: string, note: number, timeMs: number, lengthMs: number) => void} [autoNote]
 *   A note the page plays by itself, in a repeat or a preview: which key, when it begins and how long it sounds.
 *   A stage may leave this out; the dancers do, as each of their moves already comes through step.
 * @property {(kind: 'repeat' | 'preview' | null, groupId: string | null, fromMs: number, sounding: boolean) => void} [autoCut]
 *   The page cut such notes: those of this kind and group (null for all) that begin at fromMs or later
 *   will not sound; with `sounding`, those sounding at fromMs stop there too.
 * @property {(nowMs: number) => void} draw
 *   Draws one frame for the given time. The same calls and the same time always give the same picture.
 * @property {() => void} start   Starts drawing on every screen frame.
 * @property {() => void} stop
 */

export {};
