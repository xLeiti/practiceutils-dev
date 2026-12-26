// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Required Notice: Copyright (c) 2026 Leiti (https://github.com/xLeiti/PracticeUtils)
//
// Licensed under the PolyForm Noncommercial License 1.0.0.
// See LICENSE or https://polyformproject.org/licenses/noncommercial/1.0.0

import { Instance, Entities, Console, CSInputs, CSHitGroup, CSGrenadeType, CSGearSlot, CSWeaponType, Entity, CSPlayerPawn, CSPlayerController, CSObserverPawn, CSWeaponBase, CSPlantedC4, CSObserverMode, CustomCameraMode, CSMoveType } from 'cs_script/point_script';

// ============================================================================
// TYPES
// ============================================================================
type GrenadeProjectile = Parameters<Parameters<typeof Instance.OnGrenadeThrow>[0]>[0]['projectile'];
type GrenadeType = ReturnType<GrenadeProjectile['GetGrenadeType']>;
type Vec3 = { x: number, y: number, z: number };
type Ang3 = { pitch: number, yaw: number, roll: number };
type Color4 = { r: number, g: number, b: number, a: number };
type HudLayout = Entity & {
    /** Omit `on` to go back to the layout's own value. */
    SetHasClass(panelId: string, cls: string, on?: boolean): void,
    /** Omit `on` to defer to the all-player value. */
    SetHasClassForPlayer(slot: number, panelId: string, cls: string, on?: boolean): void,
    SetDialogVariableString(panelId: string, varName: string, value: string): void,
    /** Omit `value` to defer to the all-player value. */
    SetDialogVariableStringForPlayer(slot: number, panelId: string, varName: string, value?: string): void,
    SetInputCaptureEnabled(slot: number, enabled: boolean): void,
};
/**
 * `fuseTicks`: only for grenades a fuse can end in mid-air (see `GrenadeCatalog.spawnProjectile`). `name`: the name in the
 * RETHROW HISTORY when it is not `typeName` (that one is the CSGrenadeType key).
 */
type GrenadeDef = { cls: string, match: string, typeName: string, name?: string, key: string, voice: SoundName, trail: [r: number, g: number, b: number], fuseTicks?: number };
type GrenadeData = { type: GrenadeType, position: Vec3, angles: Ang3, velocity: Vec3, angularVelocity: Vec3 };
type RecordedGrenade = GrenadeData & { time: number };
type PlayerState = { eyePos: Vec3, origin: Vec3, angles: Ang3, ducking?: boolean, team: number };
type TeleportEntry = { x: number, y: number, z: number, pitch: number, yaw: number, ducking?: boolean, weapon?: string | null, team?: number };
/** Per-map save data: each field is a packed base64 string (see the save data codecs). */
type MapSave = { positions?: string, grenades?: string };
type Spawn = { label: string, id?: number, pos: Vec3, ang: { pitch: number, yaw: number, roll?: number }, color: Color4, idAng?: Ang3, idColor?: Color4, ducking?: boolean };
type SpawnSquare = { spawn: Spawn, center: Vec3, hintName: string, beamNames: string[], rot: number };
/** The marker of a saved position: a beam triangle. `key` identifies the position by content, so the triangle outlives shifts of its number `label`. */
type PosTriangle = { tag: string, key: string, entry: TeleportEntry, center: Vec3, label: number, beamNames: string[] };
type Zone = { points: Vec3[], min: Vec3 | null, max: Vec3 | null };
type Lineup = { pitch: number, yaw: number, path: Vec3[], duration: number, zoneIndex: number };
type ScanNode = { pitch: number, yaw: number, spawn: Vec3, velocity: Vec3 };
type ActiveProjectile = { ent: Entity, pitch: number, yaw: number, age: number, spawnGameTime: number, path: Vec3[] };
type PawnSnapshot = { slot: number, isBot: boolean, team: number, x: number, y: number, z: number, pitch: number, yaw: number, roll: number, ducking: boolean, weapon: string | null };
type ScanPreState = { trajectoryTimeSpectator: number, pawns: PawnSnapshot[] };
type RefThrow = {
    eyeZ: number | null,
    jumpVelZ: number | null,
    posOffset: number | null,
    fwdVel: number | null,
    worldPosX: number | null,
    worldPosY: number | null,
    worldVelX: number | null,
    worldVelY: number | null,
    throwType: string | null,
    throwClick: string | null,
};
/**
 * The tick a throw's click was let go (ThrowRecord.release): the W / A / S / D held then (THROW_TYPE_RE's direction, ""
 * for none), the horizontal speed, whether the pawn was in the air and going up, and crouched; the game time and view then
 * (EXPORT TO CSAFAP: the aim the line-up must have).
 */
type ThrowRelease = { move: string, speed: number, inAir: boolean, rising: boolean, duck: boolean, time: number, angles: Ang3 };
/**
 * One throw of a player (ThrowTracker.throwRecords): the mouse buttons pressed while the pin was pulled, and
 * `release` (null while the pin is still pulled).
 */
type ThrowRecord = { leftclick: boolean, rightclick: boolean, pinPulled: boolean, release: ThrowRelease | null };
/**
 * A classified throw (ThrowTracker.classifyThrow): its type (THROW_TYPE_RE, e.g. "wjumpduck") and click ("left", "right",
 * "middle"). "ok" is a known type; a MOVING or UNKNOWN one keeps what is known of it, and has no type at all when the
 * script saw no keys for it.
 */
type ThrowClass =
    | { status: "ok", typeStr: string, clickStr: string }
    | { status: "moving" | "unknown", typeStr: string | null, clickStr: string | null };
type GrenadeHistoryEntry = {
    type: GrenadeType,
    grenadeKey: string,
    grenadeName: string,
    position: Vec3,
    angles: Ang3,
    velocity: Vec3,
    angularVelocity: Vec3,
    yaw: number,
    pitch: number,
    throwerName: string,
    throwerPos: Vec3,
    displayThrow: string,
    spawnTime: number,
    airTime: number | null,
    path: Vec3[],
};
/** One tick of the host for the line-up search of EXPORT TO CSAFAP: its state then, its speed (u/s) and whether it was on the ground. */
type LineupSample = { t: number, state: PlayerState, speed: number, onGround: boolean };
/** A spot of an EXPORT TO CSAFAP reference throw: feet position, view and stance. */
type CsafapSpot = { origin: Vec3, pitch: number, yaw: number, ducking: boolean };
/** A throw that can be exported (CsafapExportMenu.checkThrow). */
type CsafapReference = {
    /** The grenade in the RETHROW HISTORY: RESULT rethrows it and draws its trail, POSITION prints where it stopped. */
    entry: GrenadeHistoryEntry,
    /** Grenade and throw (as RETHROW HISTORY names it), as the reference row and the console show them: "SMOKE · LEFT-CLICK W-JUMPTHROW". */
    title: string,
    /** The grenade's weapon (weapon_smokegrenade), taken out for the pictures. */
    weapon: string | null,
    /** Can also be taken after the throw ([INSPECT]): a known throw type (no MOVING / UNKNOWN) that is no W / A / S / D throw. */
    inspectable: boolean,
    /** A smoke, molotov or incendiary: RESULT rethrows it. */
    rethrown: boolean,
    lineup: CsafapSpot,
    release: CsafapSpot & { inAir: boolean },
    /** RELEASE HERE: not on the line-up spot, or in another stance. */
    releaseNeeded: boolean,
};
type RecordingFrame = { t: number, x: number, y: number, z: number, pitch: number, yaw: number, roll: number, vx: number, vy: number, vz: number, duck: number, defuser: number, inputs: number };
type WeaponChange = { time: number, weapon: string | null };
/**
 * The buttons a replaying bot holds as recorded. Attack with a grenade in hand really pulls the pin and throws (the
 * animation; its grenade is removed in OnGrenadeThrow, the recorded one is spawned at the recorded time instead).
 */
type HeldButtons = { duck: boolean, shoot: boolean, attack2: boolean, use: boolean };

/** `plants`: times the recorded player completed a bomb plant (a replaying bot's plant is held on until it completes too). */
type Recording = { grenades: RecordedGrenade[], weaponChanges: WeaponChange[], frames: RecordingFrame[], plants: number[], team: PlayableTeam, duration: number };
/** One player being recorded right now: `slot` is the index of the recording (P1 = 0), `controller` the player it belongs to. */
type RecordSession = { slot: number, controller: CSPlayerController, rec: Recording };
type BotSession = {
    recording: Recording,
    botController: CSPlayerController,
    botPawn: CSPlayerPawn,
    frameIdx: number,
    weaponIdx: number,
    grenadeIdx: number,
    initialized: boolean,
    dead: boolean,
    /** The buttons the bot holds right now (as last applied from the recording). */
    held: HeldButtons,
    lastInspectState: boolean,
    /** Whether the bot has a defuse kit as last applied from the recording. */
    lastDefuserState: boolean,
    /** The bot is planting the bomb right now (OnBombPlantStart until OnBombPlant / OnBombPlantAbort). */
    planting: boolean,
    /** Its recording is over (others may still play): it has let go of everything and plays nothing more. */
    finished: boolean,
    /** Ticks left before its weapon is compared with the recording again (a weapon just equipped is still being drawn). */
    equipWaitTicks: number,
    /**
     * Replay time until which attack / use stay up: the bot finished a plant before the recording did (it planted on while the
     * replay was paused), so the recording's plant buttons would make it shoot with the weapon it took out after the plant.
     */
    plantInputsOffUntil: number,
};
type PlaybackSessions = { sessions: BotSession[], startTime: number, maxDuration: number };
/** A line in the world. */
type WorldLine = readonly [from: Vec3, to: Vec3];
/** `freeze`: the bodies that are held in place during the countdown (default: the host's). */
type CountdownOptions = { showIndicator?: string, maxDuration?: number, freeze?: CSPlayerPawn[] };
/** A message feed color (a part's: its row's PuMessage--part<N><Color> class; default: none). */
type HudColor = "default" | "grey" | "green" | "yellow" | "orange" | "red" | "lightRed" | "olive";
type HudPart = [text: string | null, color: HudColor | null, icon?: string];
type HudMessage = { parts: HudPart[], type: string, time: number, replayTime: number | null, id: number, aggKey: string | null, replaceKey: string | null };
type FloatingText = { name: string, startTime: number, startX: number, startY: number, startZ: number };
/** Angle-independent parameters of a scan's reference throw (see LineupScanner.createThrowParams). */
type ThrowParams = {
    eyePos: Vec3, spawnEyeZ: number, armSpeed: number,
    isMoving: boolean, moveYawOffset: number, posOffset: number, forwardVel: number,
    worldPosX: number, worldPosY: number, worldVelX: number, worldVelY: number, jumpVelZ: number,
};
/** A toolbar position: category index, button index in it, and the focused row ("category" = top row, "sub" = button row). */
type ToolbarSelection = { category: number, sub: number, focus: "category" | "sub" };
/** An entity that may have a model (the model methods are only on BaseModelEntity). */
type ModelEntity = Entity & { GetModelName?(): string, GetModelScale?(): number, GetColor?(): Color4 };
type FireInputOptions = Omit<Parameters<typeof Entities.FireInput>[0], "name" | "input">;
type OutputCallback = Parameters<typeof Entities.ConnectOutput>[0]["callback"];

// ============================================================================
// CONSTANTS
// ============================================================================
/** The game's sounds are under sounds/. The rest are the script's AI voices (under cfg/): "feedback" plays instead with the ai_voices setting off. */
const SOUNDS = {
    click:             "sounds/ui/buttonrollover.vsnd",
    success:           "sounds/ui/armsrace_level_up.vsnd",
    error:             "sounds/ui/lobby_notification_left.vsnd",
    feedback:          "sounds/ui/panorama/popup_reveal_01.vsnd",
    teleported:        "practiceutils/sounds/teleported.vsnd",
    saved_position:    "practiceutils/sounds/saved_position.vsnd",
    cleared_position:  "practiceutils/sounds/cleared_position.vsnd",
    cleared_positions: "practiceutils/sounds/cleared_positions.vsnd",
    swapped_positions: "practiceutils/sounds/swapped_positions.vsnd",
    placed_bot:        "practiceutils/sounds/placed_bot.vsnd",
    placed_bots:       "practiceutils/sounds/placed_bots.vsnd",
    kicked_bots:       "practiceutils/sounds/kicked_bots.vsnd",
    banished:          "practiceutils/sounds/banished.vsnd",
    cleared_replay:    "practiceutils/sounds/cleared_replay.vsnd",
    cleared_replays:   "practiceutils/sounds/cleared_replays.vsnd",
    repaired_props:    "practiceutils/sounds/repaired_props.vsnd",
    vo_he:             "sounds/vo/agents/balkan/t_grenade01.vsnd_c",
    vo_flash:          "sounds/vo/agents/balkan/t_flashbang01.vsnd_c",
    vo_smoke:          "sounds/vo/agents/balkan/t_smoke01.vsnd_c",
    vo_decoy:          "sounds/vo/agents/balkan/t_decoy02.vsnd_c",
    vo_molotov:        "sounds/vo/agents/balkan/t_molotov01.vsnd_c",
    vo_incendiary:     "sounds/vo/agents/fbi/ct_molotov01.vsnd_c",
    counter_beep:      "sounds/ui/counter_beep.vsnd",
    counter_beep_done: "sounds/ui/counter_beep_done.vsnd",
} as const;
type SoundName = keyof typeof SOUNDS;
/** The pages of the settings window that list settings (besides HOME, FEED and CHANGELOG), in tab order: the toolbar's categories. */
type SettingsPageId = "pos" | "misc" | "replay" | "lineup" | "visuals" | "sounds" | "logging";
/**
 * Where and how a setting is shown in the settings window. A setting without one is not listed there (it can still be set
 * with `settings --name value` and is exported like every other setting).
 */
type SettingUi = {
    page: SettingsPageId,
    /** Rows with the same section on a page are grouped under that heading, in the order of SETTINGS. */
    section: string,
    label: string,
    /** Shown after a number value ("ticks", "s", "u", ...). */
    unit?: string,
    /** How much - / + change a number value (default 1). */
    step?: number,
    /** A number setting with named values (the value is the index): shown as one button per name instead of - / +. */
    choices?: readonly string[],
    /** An overlay's MOVE button in front of the choices, which sets these x / y settings (keypresses_x / _y, strafe_graph_x / _y). */
    move?: readonly [x: string, y: string],
    /**
     * A second (number) setting shown in this row as color swatches in front of the choices, its value the index of the
     * color (floating_damage_color, DAMAGE_COLORS).
     */
    swatches?: string,
};
/** `desc` is the setting's description: the grey line under its name in the settings window and the text of `settings`. */
type BoolSetting = { value: boolean, type: "bool", desc: string, ui?: SettingUi };
type NumberSetting = { value: number, type: "int" | "float", min: number, max: number, desc: string, ui?: SettingUi };
type SettingDef = BoolSetting | NumberSetting;
/** Values of the `keypresses` setting. */
const KEYPRESS_OFF = 0;
const KEYPRESS_SPEC_ONLY = 1;
const KEYPRESS_ON = 2;
/**
 * Where the keypress overlay is for everybody but the host (the host's own position is the `keypresses_x` / `keypresses_y`
 * setting): the position bits that are On in the layout.
 */
const KEYPRESS_DEFAULT_X = 5;
const KEYPRESS_DEFAULT_Y = 690;
/** The range of strafe_graph_x / _y: 11 bits and a sign (css .PuStrafeGraph__Shift--0..10 and NegX / NegY). */
const STRAFE_GRAPH_MIN_OFFSET = -2047;
const STRAFE_GRAPH_MAX_OFFSET = 2047;
/**
 * The colors of the floating damage numbers (setting floating_damage_color is the index; red is what they always were).
 * The settings window shows one swatch per color in the Floating damage row: css .PuSettingColor--0..5 have the same colors.
 */
const DAMAGE_COLORS: readonly { name: string, rgb: string }[] = [
    { name: "red",    rgb: "255 0 69" },
    { name: "white",  rgb: "255 255 255" },
    { name: "yellow", rgb: "255 230 0" },
    { name: "orange", rgb: "255 138 0" },
    { name: "lime",   rgb: "125 255 58" },
    { name: "cyan",   rgb: "0 229 255" },
];
const boolSetting = (value: boolean, desc: string, ui?: SettingUi): BoolSetting => ({ value, type: "bool", desc, ui });
const numberSetting = (type: "int" | "float", value: number, min: number, max: number, desc: string, ui?: SettingUi): NumberSetting =>
    ({ value, type, min, max, desc, ui });

/** impact_mode, by its value. */
const IMPACT_MODES = ["FIRST", "ALL", "LAST"] as const;

/**
 * Every setting, with its default value, its description and where it is shown in the settings window (`ui`). The order
 * here is the order of the rows on each page. The value written here is the default: settings.log (see SettingsTransfer)
 * only holds the settings that differ from it.
 */
const SETTINGS = {
    // ---- POS UTIL ----
    postriangles_keepangle: boolSetting(false, "When teleporting via position triangle, keep player's current view angle instead of taking the saved position's angle.",
        { page: "pos", section: "Position triangles", label: "Keep view angle" }),
    postriangles_keepweapon: boolSetting(false, "When teleporting via position triangle, keep the weapon in hand instead of taking out the position's weapon.",
        { page: "pos", section: "Position triangles", label: "Keep weapon in hand" }),
    postriangles_reach:     numberSetting("int", 300, 50, 1000, "How far away you can aim at a triangle and still use it.",
        { page: "pos", section: "Position triangles", label: "Reach", unit: "u", step: 25 }),
    spawnsquares_keepangle: boolSetting(true, "When teleporting via spawn square, keep player's current view angle instead of taking the spawn's angle.",
        { page: "pos", section: "Spawn squares", label: "Keep view angle" }),
    // ---- MISC ----
    godmode:                boolSetting(true, "Players/bots take no damage.",
        { page: "misc", section: "Player", label: "Godmode" }),
    autoregen:              boolSetting(false, "Auto-regeneration via sv_regeneration_force_on.",
        { page: "misc", section: "Player", label: "AutoRegen" }),
    mending:                boolSetting(true, "Kevlar doesn't take damage (gets immediately restored again when it drops).",
        { page: "misc", section: "Player", label: "Mending" }),
    teamswitch_keepposition: boolSetting(true, "Team switch between T and CT: restore your previous position instead of spawning at the new team's spawn.",
        { page: "misc", section: "Team switch T / CT", label: "Keep position" }),
    teamswitch_keepweapon:  boolSetting(false, "Team switch between T and CT: restore your previous equipment instead of spawning with the new team's spawn equipment.",
        { page: "misc", section: "Team switch T / CT", label: "Keep weapons" }),
    autorepair_props:       boolSetting(false, "Restores any prop_dynamic and prop_door_rotating from the map as soon as it breaks.",
        { page: "misc", section: "Map props", label: "Autorepair props" }),
    autorepair_delay:       numberSetting("int", 1, 0, 640, "Ticks between a prop breaking and its copy being spawned (0 = right away, 64 = 1 second).",
        { page: "misc", section: "Map props", label: "Repair delay", unit: "ticks" }),
    debugmode:              boolSetting(false, "Development Debug Mode",
        { page: "misc", section: "Development", label: "Debug mode" }),
    // ---- REPLAY ----
    exec_countdown:         boolSetting(true, "Play a countdown before recording/replay starts.",
        { page: "replay", section: "Countdown", label: "Countdown" }),
    exec_countdown_seconds: numberSetting("int", 3, 1, 10, "Seconds the countdown runs.",
        { page: "replay", section: "Countdown", label: "Countdown length", unit: "s" }),
    exec_max_length:        numberSetting("int", 120, 10, 600, "A recording stops by itself after this long.",
        { page: "replay", section: "Recording", label: "Max recording length", unit: "s", step: 10 }),
    // ---- LINEUPS ----
    lineup_max_projectiles: numberSetting("int", 200, 1, 400, "Max simulated grenades in flight at once during a scan. Increasing this number doesn't automatically mean the scan runs faster.",
        { page: "lineup", section: "LineupFinder", label: "Max projectiles" }),
    lineup_scan_speed:      numberSetting("float", 3.0, 1.0, 8.0, "host_timescale used while a scan is running. Increasing this number doesn't automatically mean the scan runs faster.",
        { page: "lineup", section: "LineupFinder", label: "Scan speed", unit: "×" }),
    lineup_zone_padding:    numberSetting("float", 8.0, 0.0, 64.0, "Units added around each target zone's 3 defined corners.",
        { page: "lineup", section: "LineupFinder", label: "Zone padding", unit: "u" }),
    csafap_photo_timeout:   numberSetting("int", 10, 3, 30, "EXPORT TO CSAFAP's photo mode ends after this long without a screenshot: a tick every second, then the failed sound.",
        { page: "lineup", section: "Export to CSAFAP", label: "Photo mode timeout", unit: "s" }),
    // ---- VISUALS ----
    xray:                   boolSetting(true, "See all players through walls via glow outline.",
        { page: "visuals", section: "World", label: "X-Ray" }),
    postriangles:           boolSetting(false, "Show teleportation triangle markers at saved positions.",
        { page: "visuals", section: "World", label: "Position triangles" }),
    spawnsquares:           boolSetting(true, "Show teleportation squares at spawn points.",
        { page: "visuals", section: "World", label: "Spawn squares" }),
    noblind:                boolSetting(true, "Prevent flashbangs from blinding players.",
        { page: "visuals", section: "World", label: "NoBlind" }),
    floating_damage_text:   boolSetting(true, "Show floating damage numbers over players that were hurt.",
        { page: "visuals", section: "World", label: "Floating damage", swatches: "floating_damage_color" }),
    floating_damage_color:  numberSetting("int", 0, 0, DAMAGE_COLORS.length - 1, `Color of the floating damage numbers: ${DAMAGE_COLORS.map((c, i) => `${i} ${c.name}`).join(", ")}.`),
    tab_spectate:           boolSetting(true, "Aim at a player or bot and press TAB to spectate them. If turned off, the spectate command and .spectate in the chat still work.",
        { page: "visuals", section: "World", label: "[TAB] Spectate" }),
    use_equip_weapon:       boolSetting(true, "Aim at a bot and press USE to give it the weapon in your hand.  If turned off, the bot_weapon command and .equip in the chat still work.",
        { page: "visuals", section: "World", label: "[USE] Equip Weapon" }),
    pip_preview:            boolSetting(true, "Show grenade preview Picture-In-Picture camera.",
        { page: "visuals", section: "Grenades", label: "Nade PIP-cam" }),
    grenade_trails:         boolSetting(true, "Show grenade flight trails (sv_grenade_trajectory_prac_trailtime 0/8).",
        { page: "visuals", section: "Grenades", label: "Nade trails" }),
    follow_nades:           boolSetting(false, "Fullscreen Camera follows the grenade throw.",
        { page: "visuals", section: "Grenades", label: "Follow nades" }),
    toolbar_help:           boolSetting(true, "Show a line above the toolbar about the selected category or button.",
        { page: "visuals", section: "HUD", label: "Toolbar help line" }),
    reload_open_toolbar:    boolSetting(true, "Press RELOAD to open the toolbar. If turned off, the prac_toolbar command still works: bind it to a key.",
        { page: "visuals", section: "HUD", label: "[RELOAD] Open Toolbar" }),
    show_spread:            boolSetting(false, "Draws the current weapon's true inaccuracy + spread radius where your bullets go, with a static crosshair in the center.",
        { page: "visuals", section: "HUD", label: "Show spread" }),
    show_game_decals:       boolSetting(true, "Show the game's bullet holes and blood (r_csgo_render_decals). Only changes your own screen.",
        { page: "visuals", section: "Impacts", label: "Show game decals" }),
    show_impacts:           boolSetting(false, "A glowing dot where the bullets of players and bots hit, visible through walls: green for an accurate shot, red for an inaccurate one.",
        { page: "visuals", section: "Impacts", label: "Show custom impacts" }),
    impact_mode:            numberSetting("int", 0, 0, IMPACT_MODES.length - 1, "Shows a dot at a bullet's first impact, at all of its impacts or only at its last impact.",
        { page: "visuals", section: "Impacts", label: "Impact mode", choices: IMPACT_MODES }),
    impact_double_brightness: boolSetting(false, "Show custom impacts: two effects on top of each other for every dot, so it is twice as bright.",
        { page: "visuals", section: "Impacts", label: "Double brightness" }),
    impact_stay:            numberSetting("float", 1, 0, 5, "Show custom impacts: how long the last dot stays when no bullet follows.",
        { page: "visuals", section: "Impacts", label: "Dot stays", unit: "s", step: 0.5 }),
    impact_trail:           numberSetting("float", 0.1, 0, 0.5, "Show custom impacts: how long older dots take to fade out once the next bullet hits. More: your spray stays visible as a trail.",
        { page: "visuals", section: "Impacts", label: "Spray trail", unit: "s", step: 0.1 }),
    impact_fade:            numberSetting("float", 0.5, 0, 2, "Show custom impacts: how long the last dot takes to fade out after it has stayed.",
        { page: "visuals", section: "Impacts", label: "Fade-out", unit: "s", step: 0.1 }),
    // ---- SOUNDS ----
    play_sounds:            boolSetting(true, "Play the script's sounds (clicks, confirmations, AI voices, beeps, grenade callouts). Off: no sounds at all.",
        { page: "sounds", section: "Sound", label: "Play Sounds" }),
    sound_volume:           numberSetting("float", 0.2, 0, 1, "Volume of the host's sounds: snd_toolvolume is set to this before each one plays (it stays set after the script).",
        { page: "sounds", section: "Sound", label: "Sound Volume", step: 0.05 }),
    ai_voices:              boolSetting(true, "Spoken confirmations (teleported, saved position, placed bots, ...). Off: a generic feedback sound instead.",
        { page: "sounds", section: "Sound", label: "Use AI Voices" }),
    no_ambient_sound:       boolSetting(false, "Kills the map's env_soundscape entities, then stops its ambient sound (stopsoundscape). Can't be undone until the map is relaunched.",
        { page: "sounds", section: "Sound", label: "No Ambient Sound" }),
    // ---- LOGGING ----
    print_damage:           boolSetting(true, "Print damage taken by players to the message feed.",
        { page: "logging", section: "Message box", label: "Damage" }),
    print_flash:            boolSetting(true, "Print flashbang exposure duration to the message feed.",
        { page: "logging", section: "Message box", label: "Flash" }),
    print_nade:             boolSetting(true, "Print grenade flight time to the message feed.",
        { page: "logging", section: "Message box", label: "Grenade air time" }),
    print_spotted:          boolSetting(false, "Print player spot each other to the message feed.",
        { page: "logging", section: "Message box", label: "Spotted" }),
    message_lifetime:       numberSetting("int", 8, 1, 60, "Seconds a message stays in the message feed.",
        { page: "logging", section: "Message box", label: "Message lifetime", unit: "s" }),
    strafe_graph:           boolSetting(false, "Your speed of the last 5 s. With bhops and shots being rated.",
        { page: "logging", section: "Strafe graph", label: "Strafe graph", move: ["strafe_graph_x", "strafe_graph_y"] }),
    strafe_graph_x:         numberSetting("int", 0, STRAFE_GRAPH_MIN_OFFSET, STRAFE_GRAPH_MAX_OFFSET, "Strafe graph: HUD pixels right of its place over the toolbar (negative: left)."),
    strafe_graph_y:         numberSetting("int", 0, STRAFE_GRAPH_MIN_OFFSET, STRAFE_GRAPH_MAX_OFFSET, "Strafe graph: HUD pixels below its place over the toolbar (negative: up)."),
    strafe_graph_low_fps:   boolSetting(false, "Strafe graph: a simpler version for more fps, drawn half as often and without blur, fill and faded edges.",
        { page: "logging", section: "Strafe graph", label: "Low FPS mode" }),
    strafe_graph_footsteps: boolSetting(true, "Strafe graph: a blue line at 135 u/s, the speed from which your steps can be heard.",
        { page: "logging", section: "Strafe graph", label: "Footstep line" }),
    strafe_graph_pause:     boolSetting(false, "Strafe graph: stops after 0.5 s standing still, so your last movement stays in view; moving, jumping or shooting starts it again.",
        { page: "logging", section: "Strafe graph", label: "Pause when still" }),
    strafe_graph_share_toolbar: boolSetting(false, "Strafe graph: sits in the toolbar's place, and gives way while the toolbar is open over it.",
        { page: "logging", section: "Strafe graph", label: "Share the toolbar's place" }),
    keypresses:             numberSetting("int", KEYPRESS_SPEC_ONLY, KEYPRESS_OFF, KEYPRESS_ON, "Keypress/Speed/Pos overlay: off, spec-only or on.",
        { page: "logging", section: "Keypress overlay", label: "Keypress overlay", choices: ["OFF", "SPEC", "ON"], move: ["keypresses_x", "keypresses_y"] }),
    keypresses_x:           numberSetting("int", KEYPRESS_DEFAULT_X, 0, 8191, "Keypress overlay: distance from the left screen edge in HUD pixels."),
    keypresses_y:           numberSetting("int", KEYPRESS_DEFAULT_Y, 0, 8191, "Keypress overlay: distance from the top screen edge in HUD pixels."),
};

/** Every setting name; misspelling one anywhere in the script is now a compile error. */
type SettingKey = keyof typeof SETTINGS;
type BoolSettingKey = { [K in SettingKey]: (typeof SETTINGS)[K] extends BoolSetting ? K : never }[SettingKey];
type NumberSettingKey = Exclude<SettingKey, BoolSettingKey>;

/** `Object.keys` loses the key type; this is the one place it is restored. */
const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];
const isSettingKey = (name: string): name is SettingKey => Object.prototype.hasOwnProperty.call(SETTINGS, name);
const isBoolSettingKey = (name: string): name is BoolSettingKey => isSettingKey(name) && SETTINGS[name].type === "bool";
const isNumberSettingKey = (name: string): name is NumberSettingKey => isSettingKey(name) && SETTINGS[name].type !== "bool";
/** The values written in SETTINGS, taken before anything (settings.log, `settings`) changes them. */
const SETTING_DEFAULTS = Object.fromEntries(SETTING_KEYS.map(k => [k, SETTINGS[k].value])) as Record<SettingKey, boolean | number>;
/** Every page of the settings window: HOME, the setting pages, FEED, CHANGELOG. */
type SettingsWindowPage = "home" | SettingsPageId | "feed" | "changelog";

// ============================================================================
// HOME and CHANGELOG pages of the settings window
// ============================================================================
type ChangelogEntry = {
    version: string,
    date: string,
    new?: readonly string[],
    changed?: readonly string[],
    fixed?: readonly string[],
};
/**
 * The changelog, newest version first. The first entry's version is PU_VERSION: it is shown in the settings window and
 * written into exported files. The CHANGELOG page lists up to SettingsWindow.MAX_CHANGELOG_VERSIONS versions with up to
 * MAX_CHANGELOG_LINES lines each (a NEW / CHANGED / FIXED heading counts as a line).
 */
const CHANGELOG: readonly ChangelogEntry[] = [
    {
        version: "2.0.2",
        date: "UNRELEASED",
        new: [
            "Every player has their own strafe graph",
            "Low FPS mode for the strafe graph",
            "Show spread: your weapon's inaccuracy and spread where your bullets go, with a static crosshair",
            "Show custom impacts: a dot where bullets hit, green if the shot was accurate and red if not",
        ],
        changed: [
            "Strafe graph and keypress overlay no longer cost other players FPS",
            "The paths in MANAGE REPLAYS cost less FPS",
            "The message feed is easier to read",
        ],
        fixed: [
            "Fixed strafe graph and keypress overlay glitches on some resolutions",
            "Various small fixes and stability improvements",
        ],
    },
    {
        version: "2.0.1",
        date: "21. DECEMBER 2026",
        new: [
            "Strafe graph (LOGGING > Strafe): your speed, accuracy, shots, hits and jumps of the last 5s, with top speed and perfs",
            "Keypress overlay toggle in the toolbar (LOGGING > Keypress)",
            "Console commands for toolbar buttons that had none: clearnades, csafap_export, execute_import and execute_export",
            "LINEUPFINDER: the scan's yaw and pitch range is drawn on screen while you line up the reference throw",
            "Setting to stop [RELOAD] from opening the toolbar: bind prac_toolbar instead",
        ],
        changed: [
            "The strafe graph replaces counter-strafe logging; the keypress overlay settings moved to LOGGING",
            "The toolbar makes way for the buy menu and comes back when it closes",
            "EXPORT TO CSAFAP reads your crosshair with fewer, shorter commands that no longer show up in the console's autocomplete",
        ],
        fixed: [
            "Fixed loading bar and TP menu glitches",
            "Fixed the settings window being cut off on some resolutions",
            "Various stability improvements",
        ],
    },
    {
        version: "2.0.0",
        date: "13. DECEMBER 2026",
        new: [
            "New HUD with a toolbar, menus and a settings window",
            "REPLAY: record executes with up to 10 players and let bots replay them",
            "RETHROW: rethrow your last grenades, with a rolling history of the last 30 per map",
            "EXPORT TO CSAFAP: create CSAFAP HUB lineups step by step",
            "Bot controls: shoot, scope, use, duck, inspect, mimic, place, banish and give weapons",
            "QuickSpectate, QuickTeamSwitch, a weapon menu with every knife and chat commands for everybody",
            "Logging: spotted, counter-strafe and floating damage numbers",
            "Keypress overlay, grenade follow cam, wallbang info and a C4 damage preview",
            "Regeneration, kevlar mending, clear grenades and repair props",
        ],
        changed: [
            "Logging moved from the radio chat into a message feed",
            "Position balloons are now position triangles. Positions keep stance, weapon and team",
            "The loadpos menu is now the TP menu, with POS MANAGE and BACK next to it.",
            "LINEUPFINDER: a scan setup menu instead of arguments. [INSPECT] does a desubticked W jumpthrow",
            "More AI voices, a volume setting and an option to turn them off",
            "settings.log replaces settings.cfg",
        ],
        fixed: [
            "Various stability improvements",
        ],
    },
];
const PU_VERSION = CHANGELOG[0].version;
/** HOME page: the welcome line, the headline in the middle of the page. */
const HOME_INTRO = "Welcome to PracticeUtils - the only practice sandbox you need.";
/** HOME page: the text about the script under the welcome line (it wraps). Empty: no text. */
const HOME_ABOUT: string = "PracticeUtils turns any map into your own practice server. Save positions and jump between them, place and control bots, rethrow every grenade from a rolling grenade history, record whole executes with up to ten players and play them back, or let LineupFinder search for throws that land exactly where you want them to land. Further QoL improvements include NoBlind, QuickSpectate, QuickTeamSwitch, RestoreProps, a Keypress-Overlay and an extensive grenade and damage logging.";
/**
 * HOME page > Tip of the day, under the text: one tip per day, in this order, changing at midnight (UTC if the game does
 * not tell the script its time zone). 
 */
const HOME_TIPS: readonly string[] = ["Quick-Spectate a pawn by pressing [TAB] while looking at it.",
"Leave spectator mode quickly by pressing [SPACE].",
"Give a bot a weapon by pressing [USE] while looking at it.",
"Replays can be used to test timings.",
"In MANAGE REPLAYS you can see the paths the roles take.",
"You can change the position of the keypress overlay in the settings.",
"Equip any knife via the Weapons Menu.",
"Make a bot SHOOT, SCOPE, DUCK or PLANT with the help of BOT UTILS.",
"Restore broken windows with the FIX PROPS button.",
"SAVE POS & PLACEBOTS in combination with PRINTFLASH is great for finding good flashbangs.",
"Type 'practiceutils' into the console to see all available commands, which you can directly bind to keys.",
"'get_pos2' fixes the wrong height of 'get_pos' and the wrong angle from 'getpos_exact'.",
"In multiplayer multiple roles can be recorded at the same time. Any player that is not noclipping gets recorded.",
"Invite friends and enable PositionTriangles to teach them lineups.",
"You can export a replay to save it for future sessions or to share the file.",
"Share your favorite lineups on CSAFAP HUB.",
"Enable SPOTTED to see how map geometry and clever positioning affects peeking.",
"Enable the STRAFE graph to see how many perfs you can hit in a row.",
"You don't want to open the toolbar with [RELOAD]? Turn it off in the settings and bind 'prac_toolbar 1' to a key.",
"See how good in sync your counter-strafing and shooting is with the STRAFE graph. Become a 34% maxxing pro.",
"Bind 'clearnades' to a key to remove all active grenades.",
"Find the best lineups and strategies on CSAFAP Hub.",
];
/**
 * HOME page > Links (up to 4, two per row). Each is a pill: the name, `text` (a line or two about it) and under it the
 * address, which is `url` without "https://" and "www.". Clicking prints `url` to the console.
 */
const HOME_LINKS: readonly { name: string, text: string, url: string }[] = [
    { name: "DISCORD", text: "For discussions and questions about PracticeUtils join the CSAFAP discord server. Read the rules and behave.", url: "https://discord.com/invite/FdRTp3XaCG" },
    { name: "YOUTUBE", text: "Here you can see new WIP features before they get officially released to PracticeUtils.",                                    url: "https://www.youtube.com/@xLeiti" },
    { name: "CSAFAP HUB", text: "The all-in-one CS2 library for meta nades, strategies, instant cheat sheets, gameplay guides and much more.",                                    url: "https://csafap.com" },
    { name: "PracticeAim", text: "Do you want to train your aim instead? Download PracticeAim - the strafe graph in its own lightweight config.", url: "https://github.com/xLeiti/PracticeAim" },
];
/** HOME page > Shoutouts (up to 6): at the bottom of the page under their heading, stops on one line, the name above, the text below. */
const HOME_SHOUTOUTS: readonly { name: string, text: string }[] = [
    { name: ".FNScence", text: "Check out the 'CSAFAP HUB' website and his youtube channel for hundreds of grenade lineups and advanced strategies! His work brought me into cs2 configs." },
    { name: "SneakyBikiMeh", text: "Helped a lot with feedback, ideas and styling. Watch out for 'Pragwee' - another cfg + cs_script project pushing the limits of what's possible." },
    { name: "Mii Fanboy", text: "Check out his cs_script tutorial series on youtube. Episode 10 'Run your scripts in any map easily' inspired me to create PracticeUtils." },
    { name: "ValveResourceFormat", text: "Thanks to all the people working on the 'Source 2 Viewer'. Developing this script wouldn't be possible without their amazing work." },
    { name: "HOUNGOUNGAGNE", text: "Our strafe graph is heavily inspired by HOUNGOUNGAGNE's COPE. Check out his youtube channel and his amazing COPE workshop map." },
    { name: "LLMs & TTS", text: "Deepseek and Claude were used to speed up the Development. Kokoro was used to generate the AI voices." },
];
// fuseTicks: how many script ticks a hand-thrown grenade exists for (the throw tick included) until its fuse ends it.
// Measured: flash 105, molotov 130 (every throw, whatever the speed or bounces). The incendiary shares the molotov's
// fuse. The HE projectile lingers 425 ticks = 105 + 320 (5 s) after its blast, so its fuse is taken to equal the flash's.
const GRENADE_DEFS: GrenadeDef[] = [
    { cls: "smokegrenade_projectile", match: "smoke",      typeName: "SMOKE",      key: "smoke",   voice: "vo_smoke", trail: [205, 210, 215] },
    { cls: "hegrenade_projectile",    match: "hegrenade",  typeName: "HE", name: "HE GRENADE", key: "he",      voice: "vo_he", trail: [150, 188, 115], fuseTicks: 105 },
    { cls: "decoy_projectile",        match: "decoy",      typeName: "DECOY",      key: "decoy",   voice: "vo_decoy", trail: [225, 210, 130] },
    { cls: "flashbang_projectile",    match: "flash",      typeName: "FLASHBANG",  key: "flash",   voice: "vo_flash", trail: [125, 165, 215], fuseTicks: 105 },
    { cls: "molotov_projectile",      match: "molotov",    typeName: "MOLOTOV",    key: "molotov", voice: "vo_molotov", trail: [226, 128, 96], fuseTicks: 130 },
    { cls: "incgrenade_projectile",   match: "incgrenade", typeName: "INCENDIARY", key: "molotov", voice: "vo_incendiary", trail: [226, 128, 96], fuseTicks: 130 },
];
const GRENADE_CLASSES = GRENADE_DEFS.map(d => d.cls);
const KNIFE_SUBCLASSES: Record<string, number | null> = {
    "weapon_knife":                null,
    "weapon_bayonet":              500,
    "weapon_knife_css":            503,
    "weapon_knife_flip":           505,
    "weapon_knife_gut":            506,
    "weapon_knife_karambit":       507,
    "weapon_knife_m9_bayonet":     508,
    "weapon_knife_tactical":       509,
    "weapon_knife_falchion":       512,
    "weapon_knife_survival_bowie": 514,
    "weapon_knife_butterfly":      515,
    "weapon_knife_push":           516,
    "weapon_knife_cord":           517,
    "weapon_knife_canis":          518,
    "weapon_knife_ursus":          519,
    "weapon_knife_gypsy_jackknife": 520,
    "weapon_knife_outdoor":        521,
    "weapon_knife_stiletto":       522,
    "weapon_knife_widowmaker":     523,
    "weapon_knife_skeleton":       525,
    "weapon_knife_kukri":          526,
};
type ArmorState = "none" | "kevlar" | "helmet";
/** The weapons by group, in the weapon menu's order. */
const PISTOL_NAMES = ["weapon_glock", "weapon_usp_silencer", "weapon_hkp2000", "weapon_p250", "weapon_fiveseven",
    "weapon_tec9", "weapon_cz75a", "weapon_deagle", "weapon_revolver", "weapon_elite"];
const SMG_NAMES = ["weapon_mac10", "weapon_mp9", "weapon_mp7", "weapon_mp5sd", "weapon_ump45", "weapon_p90", "weapon_bizon"];
const HEAVY_NAMES = ["weapon_nova", "weapon_xm1014", "weapon_sawedoff", "weapon_mag7", "weapon_m249", "weapon_negev"];
const RIFLE_NAMES = ["weapon_galilar", "weapon_famas", "weapon_ak47", "weapon_m4a1", "weapon_m4a1_silencer", "weapon_sg556",
    "weapon_aug", "weapon_ssg08", "weapon_awp", "weapon_g3sg1", "weapon_scar20"];
const GRENADE_ITEM_NAMES = ["weapon_smokegrenade", "weapon_flashbang", "weapon_hegrenade", "weapon_molotov", "weapon_incgrenade", "weapon_decoy"];
const WEAPON_MENU_ITEMS = ["item_defuser", "weapon_healthshot", "weapon_taser", "weapon_c4", ...PISTOL_NAMES, ...SMG_NAMES, ...HEAVY_NAMES, ...RIFLE_NAMES, ...GRENADE_ITEM_NAMES];
/** Knife subclass names that have a menu tile (the plain `weapon_knife` has none). */
const KNIFE_KEYS = Object.keys(KNIFE_SUBCLASSES).filter(k => KNIFE_SUBCLASSES[k] !== null);
const NBSP = "\u00A0";
const MAX_ZONES = 6;
const ZONE_COLORS = [[0, 255, 0], [0, 255, 255], [255, 255, 0], [255, 128, 0], [255, 0, 255], [255, 80, 80]];
const ZONE_NAMES = ["Green", "Cyan", "Yellow", "Orange", "Magenta", "Red"];
/** Grenades the RETHROW HISTORY keeps; its top row has one dot per grenade (pu_rethrow_history_dot_0..29 in the layout). */
const MAX_GRENADE_HISTORY = 30;
const MAX_EXECUTE_SLOTS = 10;
/**
 * The color of each row of the two MANAGE menus (REPLAY: P1..P10, POS UTIL: positions 1..10): its swatch / number badge
 * and what is drawn for it in the world (path, triangle), see-through unless its row is selected. The css swatch classes
 * PuSlotColor--1..10 use the same values.
 */
const MANAGE_ROW_COLORS: readonly (readonly [r: number, g: number, b: number])[] = [
    [255,  85,  85],   // P1  red        #ff5555
    [ 80, 200, 255],   // P2  sky blue   #50c8ff
    [255, 220,  60],   // P3  yellow     #ffdc3c
    [ 90, 230,  90],   // P4  green      #5ae65a
    [235, 100, 235],   // P5  magenta    #eb64eb
    [255, 150,  40],   // P6  orange     #ff9628
    [120, 120, 255],   // P7  violet     #7878ff
    [ 60, 230, 200],   // P8  teal       #3ce6c8
    [255, 150, 190],   // P9  pink       #ff96be
    [235, 235, 235],   // P10 white      #ebebeb
];
// --- Inputs ------------------------------------------------------------------------------
/** Every input a pawn reports. Each `CSInputs` value is one bit, so a set of inputs is a bit mask of them. */
const ALL_INPUTS: readonly CSInputs[] = [
    CSInputs.FORWARD, CSInputs.BACK, CSInputs.LEFT, CSInputs.RIGHT, CSInputs.WALK, CSInputs.DUCK, CSInputs.JUMP,
    CSInputs.USE, CSInputs.ATTACK, CSInputs.ATTACK2, CSInputs.RELOAD, CSInputs.SHOW_SCORES, CSInputs.LOOK_AT_WEAPON,
];

/**
 * The inputs a pawn has down this tick, as a `CSInputs` bit mask: held at the end of the tick, or pressed at some point during
 * it. That is what subtick acts on: a tap that starts and ends within one tick still counts (a click shorter than a tick fires).
 */
function readInputs(pawn: CSPlayerPawn): number {
    let inputs = 0;
    for (const input of ALL_INPUTS) if (pawn.IsInputPressed(input) || pawn.WasInputJustPressed(input)) inputs |= input;
    return inputs;
}


// --- Teams (values of `GetTeamNumber()`) -----------------------------------------------
const HOST_SLOT = 0;
const TEAM_UNASSIGNED = 0;
const TEAM_SPECTATOR = 1;
const TEAM_T = 2;
const TEAM_CT = 3;
type PlayableTeam = typeof TEAM_T | typeof TEAM_CT;

// --- Saved positions ---------------------------------------------------------------
const MAX_SAVED_POSITIONS = 10;
const POSITION_PRECISION = 100000;          // saved coordinates/angles are rounded to 5 decimal places
const roundPosition = (n: number) => Math.round(n * POSITION_PRECISION) / POSITION_PRECISION;

/** Entities the script makes once at start: the teleport menu's position preview, and the fixed ends of the markers' beams. */
const POSITION_PREVIEW_NAME = "pu_position_preview";
const BEAM_ANCHOR_NAME = "pu_beam_anchor";
const BEAM_HELPER_NAME = "pu_beam_helper";
const DEG2RAD = Math.PI / 180;
/** fov_cs_debug of the toolbar's ZOOM and of the EXPORT TO CSAFAP pictures CLOSE-UP and RELEASE HERE. */
const ZOOM_FOV = 40;
/**
 * The EXPORT TO CSAFAP checklist, one row each in this order (pu_csafap_row_N; the names and photo icons are in the layout).
 * `detail`: the row's text while the step is still to do.
 */
const CSAFAP_STEPS = [
    { key: "reference", optional: false, detail: "THE GRENADE TO EXPORT" },
    { key: "lineup",    optional: false, detail: "WHERE YOU AIM" },
    { key: "closeup",   optional: true,  detail: `WHERE YOU AIM   ·   ZOOMED IN [FOV ${ZOOM_FOV}]` },
    { key: "release",   optional: true,  detail: `WHERE YOU LET GO   ·   ZOOMED IN [FOV ${ZOOM_FOV}]` },
    { key: "result",    optional: false, detail: "WHERE IT LANDS   ·   PICK A GOOD ANGLE" },
    { key: "stand",     optional: true,  detail: "REFERENCE POINT FOR POSITIONING" },
    { key: "position",  optional: false, detail: "DUMP POSITION TO CONSOLE" },
] as const;
type CsafapStep = typeof CSAFAP_STEPS[number];
const SQUARE_SIZE = 40;
const SQUARE_HEIGHT_OFFSET = 12;
/** Beam i is a fixed segment from its helper point to the anchor (0 0 0): the vector from corner i to corner i+1 is
 *  (anchor - helper), so helper i sits at minus that side vector. The beam is created at 0 0 0 and then teleported
 *  onto corner i. Rotating a square means rotating these offsets (see Markers.squareHelpers). */
const SQUARE_BEAM_OFFSETS: [number, number][] = [[0, -SQUARE_SIZE], [-SQUARE_SIZE, 0], [0, SQUARE_SIZE], [SQUARE_SIZE, 0]];
/** Position triangles are equilateral with the side of a spawn square; their first corner points the way the position was saved looking. */
const POS_TRIANGLE_RADIUS = SQUARE_SIZE / Math.sqrt(3);       // center to corner
const POS_TRIANGLE_HEIGHT_OFFSET = SQUARE_HEIGHT_OFFSET;
/**
 * MANAGE menus' marks (DebugDraw.viewTriangle): a saved position and a recorded player's start get a triangle with its
 * sides MANAGE_MARK_GAP units outside the position triangle of the spot, and an arrow on the front corner in the view direction.
 */
const MANAGE_MARK_GAP = 2;
const MANAGE_MARK_RADIUS = POS_TRIANGLE_RADIUS + 2 * MANAGE_MARK_GAP;     // center to corner (twice the inradius)
const MANAGE_MARK_ARROW = 16;
const MANAGE_MARK_ARROW_HEAD = 6;
const PU_TOOLBAR_CATEGORIES = [
    { id: "pu_category_pos", group: "pu_group_pos", buttons: [
            "pu_button_savepos", "pu_button_loadpos", "pu_button_back", "pu_button_pos_manage", "pu_button_clear_all",
            "pu_button_teleport", "pu_button_swap", "pu_button_banish",
            "pu_button_placebots", "pu_button_kickbots",
        ]},
    { id: "pu_category_bots", group: "pu_group_bots", buttons: [
            "pu_button_attack", "pu_button_attack2", "pu_button_use", "pu_button_duck", "pu_button_bot_mimic", "pu_button_mimic_yaw",
            "pu_button_place",
            "pu_button_bots_banish", "pu_button_bots_placebots", "pu_button_bots_kickbots",
        ]},
    { id: "pu_category_misc", group: "pu_group_misc", buttons: [
            "pu_button_noclip", "pu_button_clear_grenades", "pu_toggle_godmode", "pu_toggle_autoregen",
            "pu_toggle_mending", "pu_button_repair_props", "pu_toggle_autorepair_props",
        ]},
    { id: "pu_category_rethrow", group: "pu_group_rethrow", buttons: [
            "pu_button_rethrow_last", "pu_button_rethrow_smoke", "pu_button_rethrow_flash",
            "pu_button_rethrow_he", "pu_button_rethrow_molotov", "pu_button_rethrow_decoy",
            "pu_button_rethrow_history", "pu_button_csafap",
        ]},
    { id: "pu_category_replay", group: "pu_group_replay", buttons: [
            "pu_button_replay_record", "pu_button_replay_start", "pu_button_replay_pause", "pu_button_replay_loop",
            "pu_button_replay_manage", "pu_button_replay_clear_all",
            "pu_toggle_exec_countdown", "pu_button_replay_import", "pu_button_replay_export",
        ]},
    { id: "pu_category_lineup", group: "pu_group_lineup", buttons: [
            "pu_button_lineup_target", "pu_button_lineup_scan", "pu_button_lineup_menu",
            "pu_button_lineup_dump", "pu_button_lineup_clear",
        ]},
    { id: "pu_category_visuals", group: "pu_group_visuals", buttons: [
            "pu_button_zoom", "pu_toggle_xray", "pu_toggle_spawnsquares", "pu_toggle_postriangles",
            "pu_toggle_noblind", "pu_button_grenades", "pu_button_impact", "pu_button_c4_damage",
        ]},
    { id: "pu_category_logging", group: "pu_group_logging", buttons: [
            "pu_toggle_print_damage", "pu_toggle_print_flash", "pu_toggle_print_nade",
            "pu_toggle_print_spotted", "pu_toggle_keypresses", "pu_toggle_strafe_graph",
        ]},
    { id: "pu_category_team", group: "pu_group_team", buttons: [] },
    { id: "pu_category_weapon_menu", group: "pu_group_weapon_menu", buttons: [] },
    { id: "pu_category_settings", group: "pu_group_settings", buttons: [] },
];
/**
 * The line above the toolbar about the selected category (while the category row has the focus) or button: one entry per
 * id in PU_TOOLBAR_CATEGORIES, with the toolbar's label in the comment. An empty text shows no line, and the setting
 * toolbar_help switches the line off.
 */
const TOOLBAR_HELP: Readonly<Record<string, string>> = {
    // categories
    pu_category_pos:               "MANIPULATE PAWN POSITIONS",   // POS UTIL
    pu_category_bots:              "MANIPULATE BOTS",   // BOTS UTIL
    pu_category_misc:              "MISCELLANEOUS FEATURES",   // MISC
    pu_category_rethrow:           "RETHROW GRENADES",   // RETHROW
    pu_category_replay:            "RECORD AND EXECUTE REPLAYS",   // REPLAY
    pu_category_lineup:            "AUTOMATICALLY FIND LINEUPS",   // LINEUPFINDER
    pu_category_visuals:           "CHANGE VISUALS",   // VISUALS
    pu_category_logging:           "CHANGE LOGGING",   // LOGGING
    pu_category_team:              "QUICKSWITCH TEAMS",   // CT / T (switch team)
    pu_category_weapon_menu:       "OPEN WEAPONS MENU",   // weapon menu (shop icon)
    pu_category_settings:          "OPEN ADVANCED SETTINGS",   // settings (gear icon)
    // POS UTIL
    pu_button_savepos:             "SAVE YOUR CURRENT POSITION",   // Save Pos
    pu_button_loadpos:             "LOAD YOUR LAST SAVED POSITION",   // Load Pos
    pu_button_back:                "RETURN TO WHERE YOU WERE BEFORE YOUR LAST TELEPORT",   // Back
    pu_button_pos_manage:          "MANAGE ALL SAVED POSITIONS",   // Manage
    pu_button_clear_all:           "CLEAR ALL SAVED POSITIONS",   // Clear All
    pu_button_teleport:            "TELEPORT ANY PAWN TO ANY PAWN OR POSITION",   // TP
    pu_button_swap:                "SWAP YOUR POSITION WITH THE PAWN YOU ARE LOOKING AT",   // Swap
    pu_button_banish:              "BANISH THE PAWN YOU ARE LOOKING AT",   // Banish
    pu_button_placebots:           "PLACE BOTS ON ALL SAVED POSITIONS",   // Place Bots
    pu_button_kickbots:            "KICK ALL BOTS",   // Kick Bots
    // BOTS UTIL
    pu_button_attack:              "TOGGLE ATTACK FOR THE BOT YOU ARE LOOKING AT",   // Attack
    pu_button_attack2:             "TAP ATTACK2 FOR THE BOT YOU ARE LOOKING AT",   // Attack2
    pu_button_use:                 "TOGGLE USE FOR THE BOT YOU ARE LOOKING AT",   // Use
    pu_button_duck:                "TOGGLE DUCK FOR THE BOT YOU ARE LOOKING AT",   // Duck
    pu_button_bot_mimic:           "TOGGLE BOT MIMIC",   // Mimic
    pu_button_mimic_yaw:           "TOGGLE BETWEEN A YAW MIMIC OFFSET OF '0' AND '180'",   // Mimic Yaw
    pu_button_place:               "ADD AND PLACE A BOT WHERE YOU ARE LOOKING AT",   // Place
    pu_button_bots_banish:         "BANISH THE PAWN YOU ARE LOOKING AT",   // Banish
    pu_button_bots_placebots:      "PLACE BOTS ON ALL SAVED POSITIONS",   // Place Bots
    pu_button_bots_kickbots:       "KICK ALL BOTS",   // Kick Bots
    // MISC
    pu_button_noclip:              "TOGGLE NOCLIP",   // NoClip
    pu_button_clear_grenades:      "CLEAR ALL GRENADES",   // Clear Nades
    pu_toggle_godmode:             "TOGGLE GODMODE",   // God
    pu_toggle_autoregen:           "TOGGLE AUTOREGEN",   // Regen
    pu_toggle_mending:             "TOGGLE KEVLAR-MENDING",   // Mending
    pu_button_repair_props:        "RESTORE ALL BROKEN PROP_DYNAMIC AND PROP_DOOR_ROTATING",   // Repair Props
    pu_toggle_autorepair_props:    "AUTORESTORE PROPS WHEN THEY BREAK",   // Autorepair Props
    // RETHROW
    pu_button_rethrow_last:        "RETHROW YOUR LAST THROWN GRENADE",   // Last
    pu_button_rethrow_smoke:       "RETHROW YOUR LAST THROWN SMOKE",   // Smoke
    pu_button_rethrow_flash:       "RETHROW YOUR LAST THROWN FLASHBANG",   // Flash
    pu_button_rethrow_he:          "RETHROW YOUR LAST THROWN HE-GRENADE",   // HE
    pu_button_rethrow_molotov:     "RETHROW YOUR LAST THROWN MOLOTOV OR INCENDIARY",   // Molotov
    pu_button_rethrow_decoy:       "RETHROW YOUR LAST THROWN DECOY",   // Decoy
    pu_button_rethrow_history:     "HISTORY OF THE LAST 30 GRENADES THROWN BY ANY PLAYER",   // History
    pu_button_csafap:              "GUIDES YOU THROUGH CREATING A CSAFAP LINEUP",   // Export to CSAFAP
    // REPLAY
    pu_button_replay_record:       "RECORD A NEW ROLE",   // Record
    pu_button_replay_start:        "START / ABORT A REPLAY",   // Replay
    pu_button_replay_pause:        "PAUSE / UNPAUSE A REPLAY",   // Pause
    pu_button_replay_loop:         "TOGGLE LOOP",   // Loop
    pu_button_replay_manage:       "MANAGE ALL RECORDED ROLES",   // Manage
    pu_button_replay_clear_all:    "CLEAR ALL RECORDED ROLES",   // Clear All
    pu_toggle_exec_countdown:      "TOGGLE COUNTDOWN",   // Countdown
    pu_button_replay_import:       "IMPORT A REPLAY",   // IMPORT
    pu_button_replay_export:       "EXPORT A REPLAY",   // EXPORT
    // LINEUPFINDER
    pu_button_lineup_target:       "DEFINE THE TARGET ZONES",   // Target
    pu_button_lineup_scan:         "START A SCAN",   // Scan
    pu_button_lineup_menu:         "SCAN RESULTS",   // Results
    pu_button_lineup_dump:         "DUMP SCAN RESULTS TO CONSOLE",   // Dump
    pu_button_lineup_clear:        "CLEAR ALL ZONES AND SCAN RESULTS",   // Clear
    // VISUALS
    pu_button_zoom:                "TOGGLE ZOOM",   // Zoom
    pu_toggle_xray:                "TOGGLE XRAY (SEE PAWNS THROUGH WALLS)",   // X-Ray
    pu_toggle_spawnsquares:        "TOGGLE INTERACTABLE SPAWN-SQUARES",   // Spawns
    pu_toggle_postriangles:        "TOGGLE INTERACTABLE POSITION-TRIANGLES",   // Pos
    pu_toggle_noblind:             "TOGGLE NOBLIND (PREVENT FLASHBANGS FROM BLINDING ANYONE)",   // NoBlind
    pu_button_grenades:            "GRENADE VISUALS",   // Grenades
    pu_button_impact:              "TOGGLE WALLBANG IMPACT INFORMATION",   // Impact
    pu_button_c4_damage:           "TOGGLE C4 DAMAGE PREVIEW",   // C4 DMG
    // LOGGING
    pu_toggle_print_damage:        "TOGGLE DAMAGE LOGGING",   // Damage
    pu_toggle_print_flash:         "TOGGLE FLASH DURATION LOGGING",   // Flash
    pu_toggle_print_nade:          "TOGGLE GRENADE AIRTIME LOGGING",   // Throw
    pu_toggle_print_spotted:       "TOGGLE SPOTTED LOGGING (SEE WHO SAW WHO FIRST)",   // Spotted
    pu_toggle_keypresses:          "SWITCH THE KEYPRESS OVERLAY: OFF, ONLY WHILE SPECTATING, ON",   // Keypress
    pu_toggle_strafe_graph:        "TOGGLE THE STRAFE GRAPH",   // Strafe
};
const PU_TOOLBAR_TOGGLES: BoolSettingKey[] = [
    "xray", "postriangles", "spawnsquares", "noblind", "print_damage", "print_flash", "print_nade",
    "print_spotted", "strafe_graph", "godmode", "autoregen", "mending", "autorepair_props", "pip_preview", "grenade_trails", "follow_nades", "exec_countdown",
];
/** Toolbar buttons `pu_toggle_<setting>` of settings with choices: each press the next choice (after the last the first). */
const PU_TOOLBAR_CYCLES: NumberSettingKey[] = ["keypresses"];
const ARROW_BLINK_TICKS = 20;
const BUTTON_FLASH_TICKS = 14;
/** What each toolbar button does; a `pu_toggle_<setting>` button switches its setting. */
const TOOLBAR_BUTTONS = new Map<string, (pawn: CSPlayerPawn | null) => void>([
    ["pu_button_savepos",                 (pawn) => { if (pawn) positions.savePosition(pawn); }],
    ["pu_button_loadpos",                 () => commands.invokeCommand("loadpos", "--pos 1 --player me")],
    ["pu_button_back",                    () => commands.invokeCommand("backpos")],
    ["pu_button_pos_manage",              () => positionManageMenu.openMenu()],
    ["pu_button_clear_all",               () => commands.invokeCommand("clearpos")],
    ["pu_button_teleport",                () => teleportMenu.open()],
    ["pu_button_swap",                    () => commands.invokeCommand("swap")],
    ["pu_button_banish",                  () => commands.invokeCommand("banish")],
    ["pu_button_bots_banish",             () => commands.invokeCommand("banish")],
    ["pu_button_placebots",               () => commands.invokeCommand("placebots")],
    ["pu_button_bots_placebots",          () => commands.invokeCommand("placebots")],
    ["pu_button_kickbots",                () => commands.invokeCommand("kickbots")],
    ["pu_button_bots_kickbots",           () => commands.invokeCommand("kickbots")],
    ["pu_button_attack",                  () => commands.invokeCommand("bot_attack")],
    ["pu_button_attack2",                 () => commands.invokeCommand("bot_attack2_tap")],
    ["pu_button_use",                     () => commands.invokeCommand("bot_use")],
    ["pu_button_duck",                    () => commands.invokeCommand("bot_duck")],
    ["pu_button_bot_mimic",               () => cvars.toggleBotMimic()],
    ["pu_button_mimic_yaw",               () => cvars.toggleMimicYaw()],
    ["pu_button_place",                   () => commands.invokeCommand("bot_place2")],
    ["pu_button_noclip",                  (pawn) => {
        if (!pawn) return;
        const on = !pawn.IsNoclipping();
        players.setNoclip(pawn, on);
        Feedback.click(`> Noclip ${TextUtil.onOff(on)}.`);
    }],
    ["pu_button_clear_grenades",          () => commands.invokeCommand("clearnades")],
    ["pu_button_repair_props",            () => propRestorer.repairProps()],
    ["pu_button_rethrow_last",            () => commands.invokeCommand("rethrow")],
    ["pu_button_rethrow_smoke",           () => commands.invokeCommand("rethrow", "smoke")],
    ["pu_button_rethrow_flash",           () => commands.invokeCommand("rethrow", "flash")],
    ["pu_button_rethrow_he",              () => commands.invokeCommand("rethrow", "he")],
    ["pu_button_rethrow_molotov",         () => commands.invokeCommand("rethrow", "molotov")],
    ["pu_button_rethrow_decoy",           () => commands.invokeCommand("rethrow", "decoy")],
    ["pu_button_rethrow_history",         () => grenadeHistoryMenu.openMenu()],
    ["pu_button_csafap",                  () => csafapExportMenu.openMenu()],
    ["pu_button_replay_record",           () => replayRecorder.record()],
    ["pu_button_replay_start",            () => replayRecorder.replay()],
    ["pu_button_replay_pause",            () => replayRecorder.pause()],
    ["pu_button_replay_loop",             () => replayRecorder.toggleLoop()],
    ["pu_button_replay_manage",           () => replayManageMenu.openMenu()],
    ["pu_button_replay_clear_all",        () => replayRecorder.clearAll()],
    ["pu_button_replay_import",           () => replayTransfer.openImportMenu()],
    ["pu_button_replay_export",           () => replayTransfer.openExportMenu()],
    ["pu_button_lineup_target",           () => lineupTargetMenu.openMenu()],
    ["pu_button_lineup_scan",             () => lineupScanMenu.openMenu()],
    ["pu_button_lineup_menu",             () => lineupResultMenu.toggleMenu()],
    ["pu_button_lineup_dump",             () => commands.invokeCommand("lineup_dump")],
    ["pu_button_lineup_clear",            () => commands.invokeCommand("lineup_clear")],
    ["pu_button_zoom",                    (pawn) => {
        if (!pawn) return;
        toolbar.zoomOn = !toolbar.zoomOn;
        ConsoleUtil.hostCommand(`fov_cs_debug ${toolbar.zoomOn ? ZOOM_FOV : 0}`);
        Feedback.click(`> Zoom ${toolbar.zoomOn ? `ON (fov ${ZOOM_FOV})` : "OFF (fov 0)"}.`);
    }],
    ["pu_button_grenades",                () => grenadeVisualsMenu.openMenu()],
    ["pu_button_impact",                  () => cvars.toggleImpact()],
    ["pu_button_c4_damage",               () => cvars.toggleC4Damage()],
]);

const COMMAND_HELP: [command: string, description: string][] = [
    ["practiceutils", "Show this help."],
    ["lineup_target [1-6]", "Open target zone editor (optionally preselects zone)."],
    ["lineup_scan [on/off]", "Open scan setup (yaw/pitch/step). Throw a grenade to begin."],
    ["lineup_abort", "Abort a running scan (console command — use while scanning)."],
    ["lineup_menu [on/off]", "Open/close the lineup results menu."],
    ["lineup_dump", "Print all found lineups into the console."],
    ["lineup_clear", "Clear all zones and lineup results."],
    ["rethrow_history [on/off]", "Open/close the grenade rethrow history menu."],
    ["csafap_export [on/off]", "Open/close EXPORT TO CSAFAP: guides you through creating a CSAFAP lineup."],
    ["screenshot_callback", "Bind it together with your screenshot key, e.g. bind f12 \"<what f12 runs now>; screenshot_callback\": EXPORT TO CSAFAP's photo mode then ends half a second after the screenshot."],
    ["loadpos --pos <n> --player <name>", "Teleport a player to a saved position (use TP menu for interactive selection)."],
    ["backpos", "Teleport back to where you were before your last teleport (again: back there)."],
    ["spawnsquares [on/off]", "Toggle spawn squares."],
    ["postriangles [on/off]", "Toggle position triangles."],
    ["listspawns", "List spawn points for current map."],
    ["swap [player]", "Swap positions with target (crosshair or name)."],
    ["xray [on/off]", "Toggle global X-Ray glow."],
    ["godmode [on/off]", "Toggle godmode (players/bots are healed after damage)."],
    ["autoregen [on/off]", "Toggle auto-regeneration (sv_regeneration_force_on)."],
    ["mending [on/off]", "Toggle armor mending (armor is restored to 100 as soon as it drops)."],
    ["banish", "Banish crosshair target (spectator for players, bot_kick for bots)."],
    ["spectate [name]", "Spectate the named player or the one in your crosshair; again to leave. Everybody: .spectate [name] in the chat."],
    ["spectate_stop", "Everybody leaves spectating (start: aim at a player/bot within reach and press TAB, leave: switch the observer mode)."],
    ["noblind [on/off]", "Prevent flashbangs from blinding (spawns blocking balloons)."],
    ["printpos", "Print your current position/angles."],
    ["savepos", "Save current position/angles (+ duck state + weapon + team)."],
    ["listpos", "List saved positions."],
    ["printplayerpos", "Print positions of all players."],
    ["printflash [on/off]", "Toggle flashbang duration reporting."],
    ["printnade [on/off]", "Toggle grenade flight time reporting."],
    ["printdamage [on/off]", "Toggle damage reporting."],
    ["printspotted [on/off]", "Toggle spotted reporting (who spotted whom first)."],
    ["strafegraph [on/off]", "Toggle everybody's strafe graph (your speed and shots of the last 5 seconds, above the toolbar)."],
    ["clearpos [index]", "Clear saved position(s). Without index clears all."],
    ["managepos [on/off]", "Open/close the position MANAGE menu: teleport to saved positions, delete them, see where they are."],
    ["placebots [T/CT]", "Place bots on saved positions (T positions get T bots, CT positions CT bots). With T/CT: only positions saved for that team."],
    ["bot_duck [name] [0/1]", "Toggle/set bot duck state (crosshair or by name)."],
    ["bot_attack [name] [0/1]", "Toggle/set bot shooting state (crosshair or by name)."],
    ["bot_attack2 [name] [0/1]", "Toggle/set bot attack2 held (crosshair or by name)."],
    ["bot_attack2_tap [name]", "Bot presses attack2 once, e.g. one zoom step (crosshair or by name)."],
    ["bot_use [name] [0/1]", "Toggle/set bot use held (crosshair or by name): doors, defusing, picking up."],
    ["bot_inspect [name]", "Bot inspects its weapon (crosshair or by name)."],
    ["bot_place2", "Place a bot at crosshair (auto-adds one if none exist)."],
    ["bot_weapon [name] [weapon]", "Give a bot (crosshair or by name) a weapon (or the one in your hand). Everybody: .equip in the chat."],
    ["kickbots", "Kick all bots."],
    ["repair_props", "Respawn map props (prop_dynamic, prop_door_rotating) destroyed since the script started."],
    ["list_props [filter]", "List every tracked map prop, one per line (filter e.g. broken, door, glass)."],
    ["autorepair_props [on/off]", "Toggle Autorepair Props (a recorded map prop is respawned as soon as it breaks)."],
    ["tp [source] <target>", "Teleport source to target (default source is you)."],
    ["rethrow [type]", "Rethrow the last grenade (or specific type)."],
    ["clearnades", "Clear all grenades, smokes and fires included."],
    ["execute_record", "Start/stop recording an execute."],
    ["execute_play", "Start the replay of the active recordings, or abort the running one (also its countdown)."],
    ["execute_pause", "Pause / unpause the running replay."],
    ["execute_loop [on/off]", "Toggle LOOP: the replay starts over when it ends or all its bots are dead."],
    ["execute_manage [on/off]", "Open/close the MANAGE menu: switch recorded players on/off, delete them, see their paths."],
    ["execute_import [on/off]", "Open/close IMPORT REPLAY: loads the replays of a file saved with EXPORT REPLAY."],
    ["execute_export [on/off]", "Open/close EXPORT REPLAY: writes all replays to the console, to save them as a file."],
    ["execute_clear_last", "Clear the last recorded execute."],
    ["execute_clear_all", "Clear all recorded executes."],
    ["settings [--setting value ...]", "View or change settings."],
    ["settings --addspawn { ... }", "Add/update a custom spawn."],
    ["settings --clearspawns", "Remove all custom spawns for this map."],
    ["prac_toolbar [on/off]", "Toggle the on-screen toolbar (bind to a key!)."],
    ["menu_left",  "Navigate left / select previous item in the active menu."],
    ["menu_right", "Navigate right / select next item in the active menu."],
    ["menu_use",   "Activate the selected item in the active menu."],
    ["prac_toolbar_focus", "Toggle toolbar focus row."],
    ["prac_teleport [on/off]", "Open/close the Teleport menu directly."],
    ["prac_settings [on/off]", "Toggle the fullscreen settings window."],
    ["-prac_hud", "Close the toolbar and settings window."],
    ["-practiceutils", "Clean up all entities created by the script."],
    ["weaponmenu / wmenu [on/off]", "Open/close the weapon/buy menu. Every player can open its own with .weaponsmenu in the chat."],
];

// ============================================================================
// CLASSES
// ============================================================================
/** The script's sounds. Each is played for one player only (a client command). */
class Sounds {
    /** Nothing with play_sounds off. The host's sounds are played at the sound_volume setting. */
    static play(name: SoundName, slot: number = HOST_SLOT) {
        if (!SETTINGS.play_sounds.value) return;
        const sound = Sounds.isAiVoice(name) && !SETTINGS.ai_voices.value ? "feedback" : name;
        if (slot === HOST_SLOT) ConsoleUtil.hostCommand(`snd_toolvolume ${SETTINGS.sound_volume.value}`);
        Console.ClientCommand(slot, `play ${Sounds.resolvePath(sound)}`);
    }

    /** The AI voices, to precache. */
    static customResources(): string[] {
        return (Object.keys(SOUNDS) as SoundName[]).filter(Sounds.isAiVoice).map(Sounds.resolvePath);
    }

    private static isAiVoice(name: SoundName): boolean { return !SOUNDS[name].startsWith("sounds/"); }

    private static resolvePath(name: SoundName): string {
        return Sounds.isAiVoice(name) ? `cfg/${SOUNDS[name]}` : SOUNDS[name];
    }
}

/** Grenade lookups (GRENADE_DEFS) and the spawning of script grenades. */
class GrenadeCatalog {
    private static readonly KILL_ALL_COMMAND = [...GRENADE_CLASSES, "inferno"].map(cls => `ent_fire ${cls} kill;`).join("");
    /** Position and motion of a grenade: what a rethrow needs to spawn it again. */
    static motionOf(projectile: Entity): Omit<GrenadeData, "type"> {
        return {
            position: projectile.GetAbsOrigin(),
            angles: projectile.GetAbsAngles(),
            velocity: projectile.GetAbsVelocity(),
            angularVelocity: projectile.GetAbsAngularVelocity(),
        };
    }

    static killAll() { Console.ServerCommand(GrenadeCatalog.KILL_ALL_COMMAND); }

    private static defByClass(className: string | null | undefined): GrenadeDef | undefined {
        return className ? GRENADE_DEFS.find(d => className.includes(d.match)) : undefined;
    }

    static defByType(type: GrenadeType): GrenadeDef | undefined { return GRENADE_DEFS.find(d => GrenadeCatalog.typeOf(d) === type); }

    /** The css class that tints by grenade (GrenadeDef.key): PuGrenade--smoke, PuGrenade--he ... */
    static cssClass(key: string): string { return `PuGrenade--${key}`; }

    private static typeOf(def: GrenadeDef) { return CSGrenadeType[def.typeName as keyof typeof CSGrenadeType]; }

    static iconTypeOf(className: string | null | undefined) { return GrenadeCatalog.defByClass(className)?.key ?? "message"; }

    static keyOfType(type: GrenadeType) { return GrenadeCatalog.defByType(type)?.key ?? "last"; }

    /**
     * Spawns a script grenade. Those live one tick longer than thrown ones, so a fused grenade is detonated on the tick a
     * thrown one would be. The lineup scan ends its grenades itself (`detonateOnFuse` false).
     */
    static spawnProjectile(config: Parameters<typeof Instance.SpawnGrenadeProjectile>[0], detonateOnFuse: boolean = true) {
        const projectile = Instance.SpawnGrenadeProjectile(config);
        const fuseTicks = GrenadeCatalog.defByType(config.type)?.fuseTicks;
        if (detonateOnFuse && projectile && fuseTicks) {
            scheduler.waitForTicks(fuseTicks - 1).then(() => { if (projectile.IsValid()) projectile.Detonate(); });
        }
        return projectile;
    }

    static typeOfClass(className: string | null | undefined) {
        const def = GrenadeCatalog.defByClass(className);
        return def ? GrenadeCatalog.typeOf(def) : CSGrenadeType.SMOKE;
    }
}

/** Vector, angle and index math. */
class MathUtil {
    static vecCopy(v: Vec3): Vec3 { return { x: v.x, y: v.y, z: v.z }; }

    static wrapIndex(i: number, n: number) { return ((i % n) + n) % n; }

    static pointAhead(origin: Vec3, dir: Vec3, dist: number): Vec3 {
        return { x: origin.x + dir.x * dist, y: origin.y + dir.y * dist, z: origin.z + dir.z * dist };
    }

    static clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }

    static cycleIndex(cur: number, d: number, tot: number) { return tot === 0 ? 0 : MathUtil.wrapIndex(cur + d, tot); }

    /** from, from + 1 ... to. */
    static range(from: number, to: number): number[] { return Array.from({ length: to - from + 1 }, (_, i) => from + i); }

    /** How many bits of `code` are on. */
    static ones(code: number): number { let n = 0; for (let c = code; c; c &= c - 1) n++; return n; }

    /** The codes of `bits` bits with `ones` of them on, ascending: none's flags are part of another's. */
    static codesWithOnes(bits: number, ones: number): number[] { return [...Array(1 << bits).keys()].filter(c => MathUtil.ones(c) === ones); }

    /** `n`'s Gray code: a step of one flips one bit (as on/off flags: one class change). */
    static grayCode(n: number): number { return n ^ (n >> 1); }

    /** `a` - `b` in degrees, the short way round (-180 to 180): 359 and 1 are 2 apart. */
    static angleDelta(a: number, b: number): number { return MathUtil.wrapIndex(a - b + 180, 360) - 180; }

    static forwardOf(q: { pitch: number, yaw: number }): Vec3 {
        const p = q.pitch * DEG2RAD, y = q.yaw * DEG2RAD;
        return { x: Math.cos(y) * Math.cos(p), y: Math.sin(y) * Math.cos(p), z: -Math.sin(p) };
    }

    static vecSub(a: Vec3, b: Vec3): Vec3 { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }

    static vecMag(v: Vec3): number { return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z); }

    static vecNorm(v: Vec3): Vec3 {
        const m = MathUtil.vecMag(v);
        return m === 0 ? { x: 0, y: 0, z: 0 } : { x: v.x / m, y: v.y / m, z: v.z / m };
    }

    static vecDot(a: Vec3, b: Vec3): number { return a.x * b.x + a.y * b.y + a.z * b.z; }

    /**
     * How far (radians, in [-45, 45) degrees) something lying flat with these entity angles is turned around the vertical
     * axis, e.g. a spawn's number. The axis closest to vertical is its normal; the other two lie flat, and a square looks
     * the same every 90 degrees, so either gives the turn.
     */
    static flatRotationFromAngles(ang: { pitch: number, yaw: number, roll?: number }): number {
        const p = ang.pitch * DEG2RAD, y = ang.yaw * DEG2RAD, r = (ang.roll ?? 0) * DEG2RAD;
        const sp = Math.sin(p), cp = Math.cos(p), sy = Math.sin(y), cy = Math.cos(y), sr = Math.sin(r), cr = Math.cos(r);
        // forward, right, up (the engine's AngleVectors)
        const axes: Vec3[] = [
            { x: cp * cy,                 y: cp * sy,                 z: -sp },
            { x: -sr * sp * cy + cr * sy, y: -sr * sp * sy - cr * cy, z: -sr * cp },
            { x: cr * sp * cy + sr * sy,  y: cr * sp * sy - sr * cy,  z: cr * cp },
        ];
        let normal = 0;
        for (let i = 1; i < 3; i++) if (Math.abs(axes[i].z) > Math.abs(axes[normal].z) + 1e-9) normal = i;
        let best = -1, bestLen = 1e-4;
        for (let i = 0; i < 3; i++) {
            if (i === normal) continue;
            const len = Math.hypot(axes[i].x, axes[i].y);
            if (len > bestLen + 1e-9) { best = i; bestLen = len; }
        }
        const theta = best < 0 ? y : Math.atan2(axes[best].y, axes[best].x);
        const quarter = Math.PI / 2;
        return ((theta + quarter / 2) % quarter + quarter) % quarter - quarter / 2;
    }

    /** The direction a grenade leaves the hand: the game lifts the view's pitch toward level by up to 10 degrees. */
    static throwDirection(pitch: number, yaw: number): Vec3 {
        let p = pitch;
        if (p <= 90.0) { if (p < -90.0) p += 360.0; } else { p -= 360.0; }
        p -= (90.0 - Math.abs(p)) * 10.0 / 90.0;
        return MathUtil.forwardOf({ pitch: p, yaw });
    }
}

/** Console output and the host's own commands. */
class ConsoleUtil {
    /** The game ignores longer commands ("WARNING: Command too long... ignoring!" from 511 on). */
    static readonly MAX_COMMAND_LENGTH = 510;

    /** Printed only in debug mode. */
    static debug(text: string) { if (SETTINGS.debugmode.value) Console.Log(text); }

    /** A command for the host's own game (showconsole, clear, fov_cs_debug ...): sent as an alias that runs itself. */
    static hostCommand(command: string) {
        const alias = `pu_${command.split(" ")[0]}`;
        Console.ServerCommand(`alias ${alias} ${command}; ${alias}`);
    }

    /** `toggle` prints the cvar it reads: the Console log channel is quiet meanwhile. */
    static setLogQuiet(quiet: boolean) { Console.ServerCommand(`log_flags Console ${quiet ? "+" : "-"}donotecho`); }
}

/** Argument parsing and text formatting. */
class TextUtil {
    /** Icon size classes: the weapon icons have very different widths. */
    private static readonly LONG_WEAPONS = new Set([
        "PuIcon--ak47", "PuIcon--awp", "PuIcon--m4a1", "PuIcon--m4a1Silencer", "PuIcon--m4a1SilencerOff", "PuIcon--sg556",
        "PuIcon--aug", "PuIcon--galilar", "PuIcon--famas", "PuIcon--scar20", "PuIcon--g3sg1", "PuIcon--ssg08",
        "PuIcon--m249", "PuIcon--negev", "PuIcon--nova", "PuIcon--xm1014", "PuIcon--sawedoff",
    ]);
    private static readonly MEDIUM_WEAPONS = new Set([
        "PuIcon--mp9", "PuIcon--mp7", "PuIcon--mp5sd", "PuIcon--ump45", "PuIcon--p90", "PuIcon--bizon",
        "PuIcon--mac10", "PuIcon--mag7",
    ]);
    private static readonly SHORT_WEAPONS = new Set([
        "PuIcon--glock", "PuIcon--uspSilencer", "PuIcon--uspSilencerOff", "PuIcon--hkp2000", "PuIcon--p250", "PuIcon--deagle",
        "PuIcon--revolver", "PuIcon--elite", "PuIcon--fiveseven", "PuIcon--tec9", "PuIcon--cz75a", "PuIcon--fall", "PuIcon--melee",
    ]);
    static splitArgs(argStr: string | null | undefined): string[] { return (argStr ?? "").trim().split(/\s+/).filter(Boolean); }

    /** `m:ss`, as the status panels show times. */
    static formatClock(totalSeconds: number) {
        const total = Math.max(0, Math.floor(totalSeconds));
        return `${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, "0")}`;
    }

    /** true / false for the usual on / off words, undefined for anything else. */
    static parseBool(raw: string | null | undefined): boolean | undefined {
        const val = (raw ?? "").trim().toLowerCase();
        if (/^(true|1|on|yes)$/.test(val)) return true;
        if (/^(false|0|off|no)$/.test(val)) return false;
        return undefined;
    }

    /** No argument: undefined; on / true / 1 / yes: true, anything else false. */
    static parseOnOff(argStr: string | null | undefined): boolean | undefined {
        if ((argStr ?? "").trim() === "") return undefined;
        return TextUtil.parseBool(argStr) === true;
    }

    /** No argument toggles `currentState`, else `parseOnOff`. */
    static parseToggleState(argStr: string | null | undefined, currentState: boolean): boolean {
        return TextUtil.parseOnOff(argStr) ?? !currentState;
    }

    static truncateName(name: string | null | undefined, max: number = 16): string {
        if (!name) return "";
        return name.length > max ? name.slice(0, max - 1) + "…" : name;
    }

    static onOff(on: boolean): "ON" | "OFF" { return on ? "ON" : "OFF"; }

    /** `text`'s UTF-8 bytes: the console's limits count bytes. */
    static byteLength(text: string): number {
        let bytes = 0;
        for (const ch of text) {
            const code = ch.codePointAt(0)!;
            bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
        }
        return bytes;
    }

    /** "n / total", `n` padded with non-breaking spaces to the digits of `total`: in a mono font the "/" stays put. */
    static ofTotal(n: number, total: number): string {
        return `${String(n).padStart(String(total).length, NBSP)} / ${total}`;
    }

    /** The css icon class of a weapon: weapon_m4a1_silencer -> PuIcon--m4a1Silencer, every knife -> PuIcon--melee. */
    static weaponIconClass(weaponClass: string): string {
        if (Weapons.isKnifeName(weaponClass)) return "PuIcon--melee";
        const camel = weaponClass.replace(/^weapon_/, "").toLowerCase().split("_").filter(p => p.length > 0)
            .map((p, i) => i === 0 ? p : p.charAt(0).toUpperCase() + p.slice(1)).join("");
        return `PuIcon--${camel}`;
    }

    /** 32-bit FNV-1a, base 36: catches damaged files (settings.log, replay exports). */
    static checksum(text: string): string {
        let h = 0x811c9dc5;
        for (let i = 0; i < text.length; i++) {
            h ^= text.charCodeAt(i);
            h = Math.imul(h, 0x01000193);
        }
        return (h >>> 0).toString(36);
    }

    /** The width class of an icon in the message feed (its artwork's aspect ratio). */
    static weaponIconSize(iconClass: string): string {
        if (TextUtil.LONG_WEAPONS.has(iconClass)) return "PuMessage__InlineIcon--long";
        if (TextUtil.MEDIUM_WEAPONS.has(iconClass)) return "PuMessage__InlineIcon--medium";
        if (TextUtil.SHORT_WEAPONS.has(iconClass)) return "PuMessage__InlineIcon--short";
        return "PuMessage__InlineIcon--square";
    }

    /** " [DUCK]" and / or " [weapon_name]" after a printed position. */
    static positionTags(entry: { ducking?: boolean, weapon?: string | null }): string {
        return `${entry.ducking ? " [DUCK]" : ""}${entry.weapon ? ` [${entry.weapon}]` : ""}`;
    }

    /** Exactly `count` numbers separated by spaces, else null. */
    static parseNumberList(str: string, count: number, parseFn: (s: string) => number = parseFloat): number[] | null {
        const parts = str.trim().split(/\s+/);
        return parts.length === count ? parts.map(p => parseFn(p)) : null;
    }

    /** `{ key value key "a quoted value" ... }` as lower-case keys and their values; null without braces. */
    static parseBraceArgs(argStr: string): Record<string, string> | null {
        const start = argStr.indexOf("{"), end = argStr.lastIndexOf("}");
        if (start === -1 || end <= start) return null;
        const tokens: string[] = [];
        let current = "", inQuotes = false;
        for (const ch of argStr.substring(start + 1, end).trim()) {
            if (ch === '"') inQuotes = !inQuotes;
            else if (ch === " " && !inQuotes) { if (current) tokens.push(current); current = ""; }
            else current += ch;
        }
        if (current) tokens.push(current);
        const result: Record<string, string> = {};
        for (let i = 0; i + 1 < tokens.length; i += 2) result[tokens[i].toLowerCase()] = tokens[i + 1];
        return result;
    }
}

/** A console message with its UI sound: how an action reports its outcome. */
class Feedback {
    static report(message: string, sound: SoundName) {
        Console.Log(message);
        Sounds.play(sound);
    }

    /** Also shows the message in the game's hint box. */
    static error(message: string) {
        Feedback.report(message, "error");
        hudLayouts.showHint("pu_error_hint", message);
    }

    static click(message: string) { Feedback.report(message, "click"); }

    static success(message: string) { Feedback.report(message, "success"); }

    /** The host gets the message and the sound, another player only the sound (the console is the host's). */
    static toPlayer(slot: number, message: string, sound: "click" | "success" | "error") {
        if (slot !== HOST_SLOT) Sounds.play(sound, slot);
        else if (sound === "error") Feedback.error(message);
        else Feedback.report(message, sound);
    }
}

/** Debug lines in the world. */
class DebugDraw {
    /** A line drawn again every tick lasts a little over one tick. */
    static readonly TICK_LINE_SECONDS = 0.05;

    /** `alpha` 0-255, opaque when left out. */
    static drawLine(v1: Vec3, v2: Vec3, r: number, g: number, b: number, dur: number = DebugDraw.TICK_LINE_SECONDS, alpha?: number) {
        Instance.DebugLine({ start: v1, end: v2, duration: dur, color: alpha === undefined ? { r, g, b } : { r, g, b, a: alpha } });
    }

    static drawBoxEdges(mn: Vec3, mx: Vec3, r: number, g: number, b: number, dur: number = DebugDraw.TICK_LINE_SECONDS, alpha?: number) {
        const c = [
            { x: mn.x, y: mn.y, z: mn.z }, { x: mx.x, y: mn.y, z: mn.z },
            { x: mx.x, y: mx.y, z: mn.z }, { x: mn.x, y: mx.y, z: mn.z },
            { x: mn.x, y: mn.y, z: mx.z }, { x: mx.x, y: mn.y, z: mx.z },
            { x: mx.x, y: mx.y, z: mx.z }, { x: mn.x, y: mx.y, z: mx.z },
        ];
        for (const [a, b2] of DebugDraw.BOX_EDGES) DebugDraw.drawLine(c[a], c[b2], r, g, b, dur, alpha);
    }

    /**
     * "Someone stands here, looking that way": a flat triangle around `center`, its first corner toward `yaw` (degrees), and
     * an arrow on from that corner (`arrow` long, head `head`).
     */
    static viewTriangle(center: Vec3, yaw: number, radius: number, arrow: number, head: number): WorldLine[] {
        const rad = yaw * DEG2RAD;
        const fx = Math.cos(rad), fy = Math.sin(rad);    // forward
        const sx = -fy, sy = fx;                         // sideways
        const at = (forward: number, side: number): Vec3 =>
            ({ x: center.x + fx * forward + sx * side, y: center.y + fy * forward + sy * side, z: center.z });
        const [front, left, right] = [0, 120, 240].map(deg => {
            const a = deg * DEG2RAD;
            return at(Math.cos(a) * radius, Math.sin(a) * radius);
        });
        const tipAt = radius + arrow;
        const tip = at(tipAt, 0);
        return [
            [front, left], [left, right], [right, front],
            [front, tip], [tip, at(tipAt - head, head * 0.6)], [tip, at(tipAt - head, -head * 0.6)],
        ];
    }

    /** Bottom ring, top ring, verticals (corners of `drawBoxEdges`). */
    private static readonly BOX_EDGES: readonly [number, number][] = [
        [0, 1], [1, 2], [2, 3], [3, 0],
        [4, 5], [5, 6], [6, 7], [7, 4],
        [0, 4], [1, 5], [2, 6], [3, 7],
    ];
}

/**
 * What a MANAGE menu draws in the world: the rows' lines see-through, the selected row's also opaque, in the rows' colors. A
 * line stays for a while, and every tick draws another part of each row again, so no tick has to draw them all.
 */
class ManageLines {
    /**
     * A see-through line is 4 faint ones on top of each other, one drawn every 10 ticks. A single one flickered: the game
     * removes a line a moment too early or too late, so it was gone or there twice.
     */
    private static readonly SEE_THROUGH = { everyTicks: 10, seconds: 4 * 10 / 64, alpha: 9 };
    /** Opaque ones may overlap: each lasts a little longer than it takes until it is drawn again. */
    private static readonly OPAQUE = { everyTicks: 4, seconds: 0.1, alpha: 255 };

    private tick = 0;

    /** Once per tick; null: no lines. When another row gets selected, the one before is there see-through already. */
    draw(rows: readonly (readonly WorldLine[] | null)[], selected: number, selectedLines: readonly WorldLine[] | null) {
        this.tick++;
        rows.forEach((lines, row) => this.drawPart(lines, row, ManageLines.SEE_THROUGH));
        this.drawPart(selectedLines, selected, ManageLines.OPAQUE);
    }

    private drawPart(lines: readonly WorldLine[] | null, row: number, { everyTicks, seconds, alpha }: { everyTicks: number, seconds: number, alpha: number }) {
        if (!lines) return;
        const [r, g, b] = MANAGE_ROW_COLORS[row];
        for (let i = (this.tick + row) % everyTicks; i < lines.length; i += everyTicks) DebugDraw.drawLine(...lines[i], r, g, b, seconds, alpha);
    }
}

/** Wrappers of the entity API (Entities.*, Entity.FireInput). */
class EntityUtil {
    /** `input` on every entity with this targetname (a trailing `*` matches any end). */
    static fireByName(name: string, input: string, options: FireInputOptions = {}) {
        Entities.FireInput({ name, input, ...options });
    }

    static killByName(name: string) { EntityUtil.fireByName(name, "Kill"); }

    static fireOn(target: Entity, input: string, options: FireInputOptions = {}) {
        target.FireInput({ input, ...options });
    }

    static findByName(name: string): Entity | undefined { return Entities.FindByName(name)[0]; }

    static findByClass(className: string): Entity[] { return Entities.FindByClass(className); }

    static onOutput(target: Entity, output: string, callback: OutputCallback): number | undefined {
        return Entities.ConnectOutput({ target, output, callback });
    }

    /** The `ent_create` command of an env_hudhint (`message` must not contain `"`). */
    static hudHintCommand(name: string, message: string): string {
        return `ent_create env_hudhint { "message" "${message}" "targetname" "${name}" }`;
    }
}

/**
 * Files the script writes into the console (echoln; the player keeps them with "Save to Log") and reads back with
 * exec_async: settings.log and replay exports.
 */
class ConsoleFile {
    /** No first line this many ticks after exec_async: the file is not there. */
    static readonly READ_START_TIMEOUT_TICKS = 32;
    /** Between "clear" and the first line written. */
    static readonly CLEAR_DELAY_TICKS = 3;
    /** A shorter file is filled up with empty lines to this many: after a clear the console sometimes shows no text otherwise. */
    private static readonly MIN_LINES = 100;
    private static readonly EMPTY_LINE = `echoln " ";`;
    /** Written last: spaces as long as a command may be; with it, a right-click anywhere in the console opens its menu. */
    private static readonly SPACES_LINE = `echoln "${" ".repeat(ConsoleUtil.MAX_COMMAND_LENGTH - `echoln ""`.length)}"`;
    /** The engine's log channels are silenced while writing, so "Save to Log" holds only the file's lines. */
    private static readonly QUIET_COMMANDS = [
        `log_flags General -donotecho`,
        `log_flags Console InputService Developer DeveloperVerbose VScript BuildSparseShadowTree stringtables +donotecho`,
        `log_flags SignonState SteamNetSockets NetSteamConn Networking Client Server Host HostStateManager +donotecho`,
        `log_flags ResourceSystem MaterialSystem RenderSystem WorldRenderer SceneSystem SceneFileCache AnimResource +donotecho`,
        `log_flags SteamAudio SndOperators SoundSystem SoundSystemLowLevel EngineServiceManager CS2BombDamage +donotecho`,
        `log_flags "SV CommandQueue" "CL CommandQueue" "Command Queue Events" "Command Queue SAMPLES" "Localization System" +donotecho`,
        `log_flags Prediction Shooting Missions RenderPipelineCsgo +donotecho`,
    ];
    private static readonly RESTORE_COMMANDS = [
        `log_flags "Command Queue SAMPLES" "Command Queue Events" "SV CommandQueue" "CL CommandQueue" -donotecho`,
        `log_flags Prediction Shooting Missions +donotecho`,
        `log_flags SteamAudio SndOperators SoundSystem SoundSystemLowLevel EngineServiceManager CS2BombDamage -donotecho`,
        `log_flags ResourceSystem MaterialSystem RenderSystem WorldRenderer SceneSystem SceneFileCache AnimResource -donotecho`,
        `log_flags SignonState SteamNetSockets NetSteamConn Networking Client Server Host HostStateManager -donotecho`,
        `log_flags InputService Developer DeveloperVerbose VScript BuildSparseShadowTree stringtables Console General -donotecho`,
    ];

    /** The first line of a generated file (the game skips `//` lines). */
    static header(file: string, hint: string): string { return `// ${file} was generated by PracticeUtils ${PU_VERSION}. ${hint}`; }

    /** Silences the engine's log channels and clears the console. */
    static startWriting() {
        for (const cmd of ConsoleFile.QUIET_COMMANDS) Console.ServerCommand(cmd);
        ConsoleUtil.hostCommand("clear");
    }

    static stopWriting() { for (const cmd of ConsoleFile.RESTORE_COMMANDS) Console.ServerCommand(cmd); }

    /** A comment line is quoted: unquoted, the console takes "//" for a comment and prints nothing. */
    static writeLine(line: string) { Console.ServerCommand(line.startsWith("//") ? `echoln "${line}"` : `echoln ${line}`); }

    /** After the last of `lineCount` lines: empty ones up to MIN_LINES, as many to a command as fit, then SPACES_LINE. */
    static fillUp(lineCount: number) {
        const perCommand = Math.floor(ConsoleUtil.MAX_COMMAND_LENGTH / ConsoleFile.EMPTY_LINE.length);
        for (let missing = ConsoleFile.MIN_LINES - lineCount; missing > 0; missing -= perCommand) {
            Console.ServerCommand(ConsoleFile.EMPTY_LINE.repeat(Math.min(missing, perCommand)));
        }
        Console.ServerCommand(ConsoleFile.SPACES_LINE);
    }

    /** `path` below cfg/. */
    static read(path: string) { Console.ServerCommand(`exec_async "${path}"`); }
}

/** Promises that resolve after a number of ticks. */
class Scheduler {
    private tickTasks: { ticksRemaining: number, callback: () => void }[] = [];

    waitForTicks(n: number): Promise<void> {
        return new Promise(resolve => this.tickTasks.push({ ticksRemaining: n, callback: resolve }));
    }

    /** Polls `done` once a tick, from `initialDelay` ticks on, at most `maxAttempts` times; resolves with its last result. */
    waitUntil(done: () => boolean, maxAttempts: number, initialDelay: number = 1): Promise<boolean> {
        return new Promise(resolve => {
            let attempts = 0;
            const poll = () => {
                attempts++;
                const ok = done();
                if (ok || attempts >= maxAttempts) resolve(ok);
                else this.waitForTicks(1).then(poll);
            };
            this.waitForTicks(initialDelay).then(poll);
        });
    }

    /** Resolves the tasks that are due, in the order they were scheduled. */
    update() {
        const due: (() => void)[] = [];
        this.tickTasks = this.tickTasks.filter(task => {
            if (--task.ticksRemaining > 0) return true;
            due.push(task.callback);
            return false;
        });
        for (const resolve of due) resolve();
    }
}

/** Players, bots and the host: lookups, checks, noclip, freezing, and the human players' recent states. */
class Players {
    /** Ticks of states kept per human player. */
    private static readonly MAX_STATE_HISTORY = 15;
    /** The world entity, set at start: a frozen body is parented to it. */
    worldEntity: Entity | null | undefined = null;
    /** Per human player slot: its states of the last MAX_STATE_HISTORY ticks, oldest first. */
    private stateHistories = new Map<number, PlayerState[]>();
    /** The host's pawn, looked up once per tick. */
    private hostPawnCache: CSPlayerPawn | null = null;
    private hostPawnCacheTime = -1;
    /** The connected players, looked up once per tick and when one comes or goes. */
    private validPlayersCache: CSPlayerController[] = [];
    private validPlayersCacheTime = -1;
    /** The bodies held in place right now (the countdown's freeze). */
    private frozenPawns: CSPlayerPawn[] = [];

    getHostController(): CSPlayerController | undefined {
        const controller = Instance.GetPlayerController(HOST_SLOT);
        return this.isValidEnt(controller) ? controller : undefined;
    }

    getHostPawn(): CSPlayerPawn | null {
        const now = Instance.GetGameTime();
        if (this.hostPawnCacheTime === now) return this.hostPawnCache;
        this.hostPawnCacheTime = now;
        const pawn = this.getHostController()?.GetPlayerPawn();
        this.hostPawnCache = this.isValidEnt(pawn) ? pawn : null;
        return this.hostPawnCache;
    }

    /** A list for reading only: everybody gets the same one. */
    getValidPlayers(): readonly CSPlayerController[] {
        const now = Instance.GetGameTime();
        if (this.validPlayersCacheTime === now) return this.validPlayersCache;
        this.validPlayersCacheTime = now;
        this.validPlayersCache = Instance.GetAllPlayerControllers().filter(p => p.IsValid() && p.IsConnected());
        return this.validPlayersCache;
    }

    /** Somebody connected or disconnected (that can be between two ticks): the list is looked up again. */
    refreshValidPlayers() { this.validPlayersCacheTime = -1; }

    getBots() { return this.getValidPlayers().filter(c => c.IsBot()); }

    /** A player's or bot's pawn. */
    isPawn(entity: Entity | undefined): boolean { return entity !== undefined && this.getValidPlayers().some(c => c.GetPlayerPawn() === entity); }

    isValidEnt<T extends { IsValid(): boolean }>(e: T | null | undefined): e is NonNullable<T> { return !!(e && e.IsValid()); }

    isPawnDucking(pawn: CSPlayerPawn) { return pawn.IsDucking() || pawn.IsDucked(); }

    /**
     * The pawn's targetname (parentname needs one), given now if it has none. Not `pu_*`: the restart kills every `pu*`
     * entity, and that would kill the players.
     */
    ensurePawnName(pawn: CSPlayerPawn, slot: number): string {
        let name = pawn.GetEntityName();
        if (!name) pawn.SetEntityName(name = `prac_pawn_${slot}`);
        return name;
    }

    isPlayableTeam(team: number): team is PlayableTeam { return team === TEAM_T || team === TEAM_CT; }

    /** The team itself if it is T or CT, otherwise `fallback` (default T). */
    normalizeTeam(team: number): PlayableTeam;
    normalizeTeam<F extends number>(team: number, fallback: F): PlayableTeam | F;
    normalizeTeam(team: number, fallback: number = TEAM_T): number { return this.isPlayableTeam(team) ? team : fallback; }

    teamLabel(team: number | undefined, other: string = "-") { return team === TEAM_T ? "T" : (team === TEAM_CT ? "CT" : other); }

    /** The css class that colors a team (PuTeam--t / PuTeam--ct); none for the others. */
    teamClass(team: number | undefined): string | null { return team === TEAM_T ? "PuTeam--t" : (team === TEAM_CT ? "PuTeam--ct" : null); }

    botAddCommand(team: PlayableTeam | null) { return team === TEAM_T ? "bot_add_t" : (team === TEAM_CT ? "bot_add_ct" : "bot_add"); }

    /** `setpos ...; setang ...`, ready to paste into the console. */
    setPosCommand(pos: Vec3, ang: { pitch: number, yaw: number, roll?: number }) {
        return `setpos ${pos.x} ${pos.y} ${pos.z}; setang ${ang.pitch} ${ang.yaw} ${ang.roll ?? 0}`;
    }

    /** The first player (only bots with `botsOnly`) whose name contains `nameFragment`, any case. */
    findPlayerByName(nameFragment: string | null | undefined, botsOnly: boolean = false): CSPlayerController | null {
        if (!nameFragment) return null;
        const searchStr = nameFragment.toLowerCase();
        return this.getValidPlayers().find(p => (!botsOnly || p.IsBot()) && p.GetPlayerName().toLowerCase().includes(searchStr)) ?? null;
    }

    /** The player's name for the message feed: some maps' bots have names that end with spaces. */
    feedName(controller: CSPlayerController | undefined): string { return controller?.GetPlayerName().trimEnd() ?? ""; }

    /** The host gets the game's `noclip` (it takes effect after this tick), everybody else SetMoveType. */
    setNoclip(pawn: CSPlayerPawn, on: boolean) {
        // By the controller: right after a respawn the cached host pawn may still be the old one.
        if (pawn.GetPlayerController()?.GetPlayerSlot() === HOST_SLOT) ConsoleUtil.hostCommand(`noclip ${on ? 1 : 0}`);
        else pawn.SetMoveType(on ? CSMoveType.NOCLIP : CSMoveType.WALK);
        scheduler.waitForTicks(2).then(() => toolbar.refreshValues());
    }

    appendIfMoved(path: Vec3[], pos: Vec3, maxLen: number = Infinity) {
        const last = path[path.length - 1];
        if (last && last.x === pos.x && last.y === pos.y && last.z === pos.z) return;
        if (path.length < maxLen) path.push(MathUtil.vecCopy(pos));
    }

    /** -1 without a controller. */
    getPawnSlot(pawn: CSPlayerPawn) {
        const pc = pawn.GetPlayerController();
        return this.isValidEnt(pc) ? pc.GetPlayerSlot() : -1;
    }

    closeBuyMenu(slot: number) {
        if (slot < 0) return;
        scheduler.waitForTicks(1).then(() => Console.ClientCommand(slot, "buymenu 0"));
    }

    closeBuyMenuForPawn(pawn: CSPlayerPawn) {
        this.closeBuyMenu(this.getPawnSlot(pawn));
    }

    getFloorPosition(startPos: Vec3): Vec3 {
        const endPos = { x: startPos.x, y: startPos.y, z: startPos.z - 3000 };
        const tr = Instance.TraceLine({ start: startPos, end: endPos, ignorePlayers: true });
        if (tr.didHit) return tr.end;
        return { x: startPos.x, y: startPos.y, z: startPos.z - 105 };
    }

    /** Where the view hits something within 100 units (or the point 100 units ahead). */
    getAimTraceEnd(pawn: CSPlayerPawn): Vec3 {
        const eye = pawn.GetEyePosition();
        const fwd = this.getEyeForward(pawn);
        const far = MathUtil.pointAhead(eye, fwd, 100);
        const hit = Instance.TraceLine({ start: eye, end: far, ignorePlayers: true });
        return hit.didHit ? hit.end : far;
    }

    /**
     * Holds the bodies in place (default: the host's; parented to the world) or lets them go (without a list: everybody).
     * A body in noclip is not held.
     */
    toggleFreeze(freeze: boolean, pawns?: CSPlayerPawn[]) {
        if (freeze) {
            for (const pawn of pawns ?? [this.getHostPawn()]) {
                if (!this.isValidEnt(pawn) || pawn.IsNoclipping() || this.frozenPawns.includes(pawn)) continue;
                pawn.SetParent(this.worldEntity ?? undefined);
                this.frozenPawns.push(pawn);
            }
            return;
        }
        for (const pawn of pawns ?? this.frozenPawns) {
            if (this.isValidEnt(pawn)) pawn.SetParent(undefined);
        }
        this.frozenPawns = pawns ? this.frozenPawns.filter(p => !pawns.includes(p)) : [];
    }

    /** The slot's recent states, oldest first (none for bots and players that weren't alive). */
    stateHistoryOf(slot: number): readonly PlayerState[] { return this.stateHistories.get(slot) ?? []; }

    /** Once per tick: eye, origin, view, stance and team of every living human player. */
    updateStateHistories() {
        for (const controller of this.getValidPlayers()) {
            if (controller.IsBot()) continue;
            const pawn = controller.GetPlayerPawn();
            if (!this.isValidEnt(pawn) || !pawn.IsAlive()) continue;
            const slot = controller.GetPlayerSlot();
            let history = this.stateHistories.get(slot);
            if (!history) this.stateHistories.set(slot, history = []);
            history.push({ eyePos: pawn.GetEyePosition(), origin: pawn.GetAbsOrigin(), angles: pawn.GetEyeAngles(), ducking: this.isPawnDucking(pawn), team: pawn.GetTeamNumber() });
            if (history.length > Players.MAX_STATE_HISTORY) history.shift();
        }
    }

    clearStateHistory(slot: number) { this.stateHistories.delete(slot); }

    getEyeForward(pawn: CSPlayerPawn): Vec3 { return MathUtil.forwardOf(pawn.GetEyeAngles()); }
}

/** Console commands: registration and calls by name. */
class Commands {
    private handlers: Record<string, (argStr: string) => void> = {};

    registerCommand(name: string, callback: (argStr: string) => void) {
        this.handlers[name] = callback;
        Console.RegisterCheatCommand(name, callback);
    }

    invokeCommand(name: string, arg: string = "") {
        this.handlers[name]?.(arg);
    }

    /** `cmd` switches the setting, `cmd 1` / `cmd 0` (on / off ...) sets it. */
    registerToggleCommand(cmdName: string, settingKey: BoolSettingKey, label: string) {
        this.registerCommand(cmdName, (argStr) => {
            const s = SETTINGS[settingKey];
            s.value = TextUtil.parseToggleState(argStr, s.value);
            Console.Log(`> ${label} is now ${TextUtil.onOff(s.value)}.`);
            settings.applyEffect(settingKey, s.value);
            settings.refreshLayout();
            Sounds.play("click");
        });
    }

    /** A menu: `cmd` opens / closes it (`toggle`), `cmd 1` / `cmd 0` (on / off ...) only opens / closes it. */
    registerMenuCommand(name: string, isOpen: () => boolean, toggle: () => void) {
        this.registerCommand(name, (argStr) => {
            if (TextUtil.parseToggleState(argStr, isOpen()) !== isOpen()) toggle();
        });
    }

    /** A held bot button (crosshair or by name): toggled, or set with 0 / 1. */
    registerBotStateCommand(name: string, anchorState: BotButton, onText: string, offText: string) {
        this.registerCommand(name, (argStr) => {
            const t = bots.resolveButtonTarget(argStr);
            if (!t) return;
            const value = TextUtil.parseToggleState(t.flag, anchorState.isActive(t.controller));
            anchorState.set(t.pawn, t.controller, value);
            Feedback.click(`> Bot ${t.controller.GetPlayerName()} ${value ? onText : offText}.`);
        });
    }

    /** One press of a bot button (crosshair or by name). */
    registerBotPressCommand(name: string, anchorState: BotButton, text: string) {
        this.registerCommand(name, (argStr) => {
            const t = bots.resolveButtonTarget(argStr);
            if (!t) return;
            anchorState.pressOnce(t.pawn, t.controller);
            Feedback.click(`> Bot ${t.controller.GetPlayerName()} ${text}.`);
        });
    }
}

/** Chat commands for every player (`.switch`, `.spectate` ...): the message's first word, any case. */
class ChatCommands {
    private handlers = new Map<string, (player: CSPlayerController, args: string) => void>();

    register(names: string[], handler: (player: CSPlayerController, args: string) => void) {
        for (const name of names) this.handlers.set(name, handler);
    }

    /** `args`: the rest of the message. Other messages are left alone. */
    dispatch(player: CSPlayerController | undefined, text: string) {
        if (!players.isValidEnt(player)) return;
        const [first, ...rest] = text.trim().split(/\s+/);
        this.handlers.get(first.toLowerCase())?.(player, rest.join(" "));
    }
}

// ============================================================================
// MENU RULES: which menus and activities block which
// ============================================================================

/** Every menu / panel the script can show. */
type MenuId =
    | "toolbar" | "settings" | "weaponMenu" | "teleport"
    | "lineupTarget" | "lineupScanSetup" | "lineupResult" | "grenadeHistory"
    | "grenadeVisuals" | "replayManage" | "positionManage" | "csafapExport" | "replayExport" | "replayImport";

/** Not menus, but they block menus or interactions while they run. */
type ActivityId = "countdown" | "recordCountdown" | "recording" | "scanning" | "positioning" | "spectating" | "followingGrenade";

type StateId = MenuId | ActivityId;

/** Sets of menus that are always treated together. */
type MenuGroup = "lineup" | "lineupAndHistory" | "modal" | "replay" | "all";

/** What a player can do in the world that menus can suppress. */
type InteractionId = "botWeaponEquip" | "markerTeleport" | "toolbarInput" | "spectateEnter";

/** Menus that another menu may close when it opens. */
type AutoClosableMenu = "settings" | "weaponMenu";

/** Where each state lives. */
const STATE_ACCESSORS: Record<StateId, () => boolean> = {
    toolbar:         () => toolbar.isOpen,
    settings:        () => settings.isOpen,
    weaponMenu:      () => weapons.isMenuOpen(HOST_SLOT),
    teleport:        () => teleportMenu.isOpen,
    lineupTarget:    () => lineupTargetMenu.open,
    lineupScanSetup: () => lineupScanMenu.open,
    lineupResult:    () => lineupResultMenu.open,
    grenadeHistory:  () => grenadeHistoryMenu.open,
    grenadeVisuals:  () => grenadeVisualsMenu.open,
    replayManage:    () => replayManageMenu.open,
    positionManage:  () => positionManageMenu.open,
    csafapExport:    () => csafapExportMenu.open,
    replayExport:    () => replayTransfer.exportOpen,
    replayImport:    () => replayTransfer.importOpen,
    countdown:       () => countdown.isActive,
    /** Only the countdown in front of a recording. */
    recordCountdown: () => countdown.isFor("rec"),
    recording:       () => replayRecorder.activeRecordSlot !== -1,
    scanning:        () => lineupScanner.isScanning,
    positioning:     () => overlayMover.isPositioning,
    spectating:      () => spectator.isSpectating(HOST_SLOT),
    followingGrenade:   () => grenadeFollow.isFollowing(HOST_SLOT),
};

const MENU_GROUPS: Record<MenuGroup, readonly MenuId[]> = {
    lineup:           ["lineupTarget", "lineupScanSetup", "lineupResult"],
    /** The menus that replace the toolbar and are navigated like it. */
    lineupAndHistory: ["lineupTarget", "lineupScanSetup", "lineupResult", "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport"],
    /** Menus that take over the player's controls. */
    modal:            ["teleport", "settings", "weaponMenu"],
    /** Replace the toolbar, without menu navigation (the chat must stay usable), so not in "all". */
    replay:           ["replayExport", "replayImport"],
    all:              ["toolbar", "settings", "weaponMenu", "teleport",
                       "lineupTarget", "lineupScanSetup", "lineupResult", "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport"],
};

const MENU_CLOSERS: Record<AutoClosableMenu, () => void> = {
    settings:   () => settings.closeMenu(),
    weaponMenu: () => weapons.closeMenu(),
};

type OpenRule = {
    /** Closed first (if open), even when opening is then refused. */
    closes?: readonly AutoClosableMenu[],
    /** Opening is refused while any of these is open / active. */
    blockedBy: readonly StateId[],
};

/** Not symmetric on purpose: e.g. the teleport menu may open over the settings and weapon menus, the lineup menus may not. */
const OPEN_RULES: Record<MenuId, OpenRule> = {
    toolbar:         { blockedBy: ["positioning", ...MENU_GROUPS.lineupAndHistory, ...MENU_GROUPS.replay] },
    settings:        { closes: ["weaponMenu"], blockedBy: ["positioning", ...MENU_GROUPS.lineupAndHistory] },
    weaponMenu:      { closes: ["settings"],   blockedBy: ["positioning", ...MENU_GROUPS.lineupAndHistory] },
    teleport:        { blockedBy: ["positioning", "teleport", ...MENU_GROUPS.lineupAndHistory] },
    /** Not while scanning: the scan reads the zones and its setup. */
    lineupTarget:    { blockedBy: ["positioning", "scanning", ...MENU_GROUPS.modal, "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport"] },
    lineupScanSetup: { blockedBy: ["positioning", "scanning", ...MENU_GROUPS.modal, "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport"] },
    lineupResult:    { blockedBy: ["positioning"] },
    grenadeHistory:  { blockedBy: ["positioning", ...MENU_GROUPS.modal, ...MENU_GROUPS.lineup, "grenadeVisuals", "replayManage", "positionManage", "csafapExport"] },
    grenadeVisuals:  { blockedBy: ["positioning", ...MENU_GROUPS.modal, ...MENU_GROUPS.lineup, "grenadeHistory", "replayManage", "positionManage", "csafapExport"] },
    /** Not while recording (no final path yet) or scanning. */
    replayManage:    { blockedBy: ["positioning", "recording", "recordCountdown", "scanning", ...MENU_GROUPS.modal, ...MENU_GROUPS.lineup,
                                   "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport", ...MENU_GROUPS.replay] },
    /** Not while scanning (the scan moves the host). */
    positionManage:  { blockedBy: ["positioning", "scanning", ...MENU_GROUPS.modal, ...MENU_GROUPS.lineup,
                                   "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport", ...MENU_GROUPS.replay] },
    /** Like positionManage: its pictures move the host. */
    csafapExport:    { blockedBy: ["positioning", "scanning", ...MENU_GROUPS.modal, ...MENU_GROUPS.lineup,
                                   "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport", ...MENU_GROUPS.replay] },
    replayExport:    { blockedBy: ["positioning", ...MENU_GROUPS.lineupAndHistory, ...MENU_GROUPS.modal, ...MENU_GROUPS.replay, "recording", "countdown"] },
    replayImport:    { blockedBy: ["positioning", ...MENU_GROUPS.lineupAndHistory, ...MENU_GROUPS.modal, ...MENU_GROUPS.replay, "recording", "countdown"] },
};

/** What suppresses each in-world interaction (uneven on purpose too). */
const INTERACTION_BLOCKERS: Record<InteractionId, readonly StateId[]> = {
    /** USE on a bot gives it your weapon (the weapon menu doesn't block it). */
    botWeaponEquip:      ["countdown", "positioning", ...MENU_GROUPS.lineupAndHistory, "settings", "teleport", "toolbar"],
    /** USE / ATTACK at a spawn square or position triangle (the host's; a countdown blocks it for everybody). */
    markerTeleport:      ["positioning", "teleport", "lineupTarget", "lineupResult", "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport"],
    toolbarInput:        [...MENU_GROUPS.lineupAndHistory],
    /**
     * [TAB] at a pawn. The toolbar closes for the spectate and comes back after. A replay's countdown doesn't block it
     * (watch the replay from a bot), a recording's does (it needs the player's own body).
     */
    spectateEnter:       ["recordCountdown", "positioning", "recording", "scanning", "spectating", "followingGrenade",
                          ...MENU_GROUPS.lineupAndHistory, ...MENU_GROUPS.modal, ...MENU_GROUPS.replay],
};

/** The bottom hint line: the first active state wins. A function: the hint follows the menu's state. */
const HINTS_BY_PRIORITY: readonly (readonly [StateId, string | (() => string)])[] = [
    ["positioning"     , "[USE] Confirm Position   ·   [RELOAD] Abort   ·   Click the Box to Pick It Up, Move the Mouse, Click Again to Drop"],
    ["countdown"       , "Get ready..."],
    ["recording"       , "[RELOAD] Finish Recording"],
    ["followingGrenade"   , "[RELOAD] Stop Following"],
    ["scanning"        , "[RELOAD] Abort   ·   [INSPECT] Toggle Visibility"],
    ["weaponMenu"      , "[RELOAD] Close Weapons Menu"],
    ["teleport"        , "[USE] Select/Confirm   ·   [RELOAD] Return/Close"],
    ["lineupTarget"    , "[USE] Select/Add Point   ·   [RELOAD] Return/Close/Abort"],
    ["lineupScanSetup" , "[USE] Next Row   ·   [INSPECT] Desubticked W-JT   ·   [RELOAD] Return/Close"],
    ["lineupResult"    , "[USE] Teleport to Lineup   ·   [RELOAD] Close"],
    ["grenadeHistory"  , "[USE] Rethrow   ·   [INSPECT] Teleport   ·   [RELOAD] Close"],
    ["grenadeVisuals"  , "[USE] Toggle   ·   [RELOAD] Return"],
    ["replayManage"    , "[USE] Toggle Role ON/OFF   ·   [INSPECT] Delete Role   ·   [RELOAD] Return"],
    ["positionManage"  , "[USE] Teleport   ·   [INSPECT] Delete Position   ·   [RELOAD] Return"],
    ["csafapExport"    , () => csafapExportMenu.hint()],
    ["replayExport"    , "[RELOAD] Close"],
    ["replayImport"    , "[RELOAD] Abort"],
    ["toolbar"         , "[USE] Select/Execute/Toggle   ·   [RELOAD] Return/Close"],
];
const DEFAULT_HINT = "[RELOAD] Enable PracticeUtils Toolbar";

/** Menu and activity state, and the rules above. */
class Menus {
    static isOpen(menu: MenuId): boolean { return STATE_ACCESSORS[menu](); }

    static isActive(activity: ActivityId): boolean { return STATE_ACCESSORS[activity](); }

    static isAnyOpen(group: MenuGroup): boolean {
        return MENU_GROUPS[group].some(menu => STATE_ACCESSORS[menu]());
    }

    /** First thing in every `openXxx()`: closes what must give way, false while something blocks `menu`. */
    static requestOpen(menu: MenuId): boolean {
        // The host has no pawn to navigate with while it spectates.
        if (STATE_ACCESSORS.spectating()) return false;
        const rule = OPEN_RULES[menu];
        for (const other of rule.closes ?? []) {
            if (STATE_ACCESSORS[other]()) MENU_CLOSERS[other]();
        }
        return !rule.blockedBy.some(state => STATE_ACCESSORS[state]());
    }

    static isBlocked(interaction: InteractionId): boolean {
        return INTERACTION_BLOCKERS[interaction].some(state => STATE_ACCESSORS[state]());
    }

    private static hintText(hint: string | (() => string)): string { return typeof hint === "function" ? hint() : hint; }

    static currentHint(): string {
        for (const [state, hint] of HINTS_BY_PRIORITY) {
            if (STATE_ACCESSORS[state]()) return Menus.hintText(hint);
        }
        return SETTINGS.reload_open_toolbar.value ? DEFAULT_HINT : "";
    }

    /** A hint with a key ("[RELOAD] ...") is for the host only: only the host has the menus. */
    private static namesBind(text: string): boolean { return text.includes("["); }

    /** The hint line for everybody: the first active hint without a key ("Get ready..."), else nothing. */
    static publicHint(): string {
        for (const [state, hint] of HINTS_BY_PRIORITY) {
            if (!STATE_ACCESSORS[state]()) continue;
            const text = Menus.hintText(hint);
            if (!Menus.namesBind(text)) return text;
        }
        return "";
    }

    /** The host's hint line: the current hint if it has a key (the others are on the public line). */
    static hostHint(): string {
        const text = Menus.currentHint();
        return Menus.namesBind(text) ? text : "";
    }
}

/** What changing a boolean setting does besides storing it. */
const SETTING_EFFECTS: Partial<Record<BoolSettingKey, (value: boolean) => void>> = {
    xray:                  () => glow.updateAll(),
    toolbar_help:          () => toolbar.refreshSelection(),
    reload_open_toolbar:   () => hudLayouts.refreshHints(),
    postriangles:          () => markers.applyTriangleVisibility(),
    spawnsquares:          () => markers.applySquareVisibility(),
    noblind:               () => flashbangs.removeBalloons(),
    autoregen:             (on) => cvars.applyAutoregen(on),
    no_ambient_sound:      (on) => {
        if (!on) return;
        for (const soundscape of EntityUtil.findByClass("env_soundscape")) soundscape.Remove();
        ConsoleUtil.hostCommand("stopsoundscape");
    },
    pip_preview:           (on) => cvars.applyPipPreview(on),
    grenade_trails:        (on) => cvars.applyGrenadeTrails(on),
    follow_nades:          (on) => { if (!on) grenadeFollow.stopAll(); },
    floating_damage_text:  (on) => { if (!on) floatingTexts.clear(); },
    show_spread:           (on) => cvars.applyShowSpread(on),
    show_game_decals:      (on) => cvars.applyGameDecals(on),
};

/** Setting values: parsing, changing (with their effects and the HUD), and opening the settings window. */
class Settings {
    /** The settings are compared with what the HUD shows this often (a change in the console shows up then). */
    private static readonly SYNC_TICKS = 30;
    /** The settings window is open. */
    isOpen = false;
    /** The toolbar was open when the settings window opened: it is hidden meanwhile and comes back on close. */
    private toolbarHidden = false;
    /** All values as text at the last periodic sync, to see whether they changed. */
    private lastSnapshot = "";
    private syncTicks = 0;

    private static readonly KEY_BY_LOWER_CASE = new Map<string, SettingKey>(SETTING_KEYS.map(k => [k.toLowerCase(), k]));

    /** The setting a name means, any case. */
    keyOf(name: string): SettingKey | undefined { return Settings.KEY_BY_LOWER_CASE.get(name.toLowerCase()); }

    /** `--key value --key ...` as pairs; a key without a value gets `raw` undefined. */
    parseArgs(argStr: string | null | undefined): { key: string, raw: string | undefined }[] {
        const tokens = TextUtil.splitArgs(argStr);
        const pairs = [];
        for (let i = 0; i < tokens.length; i++) {
            const key = tokens[i].startsWith("--") ? tokens[i].slice(2) : "";
            if (key === "") continue;
            const next = tokens[i + 1];
            const hasValue = next !== undefined && !next.startsWith("--");
            pairs.push({ key, raw: hasValue ? next : undefined });
            if (hasValue) i++;
        }
        return pairs;
    }

    /** A value as text: ON / OFF, a choice's name, or the number ("3", "2.5"). */
    formatValue(name: SettingKey, value: boolean | number = SETTINGS[name].value): string {
        const s: SettingDef = SETTINGS[name];
        if (s.type === "bool") return TextUtil.onOff(!!value);
        const n = Number(value);
        const choice = s.ui?.choices?.[n];
        if (choice !== undefined) return choice;
        if (s.type === "int") return String(n);
        return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    }

    /** The toolbar's ON / OFF and choice buttons, and the settings window. */
    refreshLayout() {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        for (const name of PU_TOOLBAR_TOGGLES) {
            layout.SetDialogVariableString(`pu_toggle_${name}`, `${name}_value`, TextUtil.onOff(SETTINGS[name].value));
        }
        for (const name of PU_TOOLBAR_CYCLES) {
            layout.SetDialogVariableString(`pu_toggle_${name}`, `${name}_value`, this.formatValue(name));
        }
        settingsWindow.render();
    }

    /** `toolbarWasOpen`: the toolbar was already hidden for this window (MOVE positioning hands it back). */
    openMenu(toolbarWasOpen = false) {
        if (!Menus.requestOpen("settings")) {
            if (toolbarWasOpen) toolbar.restore();
            return;
        }
        this.toolbarHidden = toolbar.hideForMenu() || toolbarWasOpen;
        this.isOpen = true;
        cvars.readClientCvars();
        recoilCrosshair.read();
        hudLayouts.setOverlay("pu_settings", true, {
            before() {
                settingsWindow.showPage(settingsWindow.page);
                settings.refreshLayout();
            },
        });
    }

    /**
     * Closes the window; the toolbar it hid comes back unless `reopenToolbar` is false (MOVE positioning takes it over).
     * Returns whether the toolbar was hidden and still is.
     */
    closeMenu(reopenToolbar = true): boolean {
        const toolbarHidden = this.toolbarHidden;
        this.toolbarHidden = false;
        settingsTransfer.closeExport(true);
        this.isOpen = false;
        hudLayouts.setOverlay("pu_settings", false);
        if (!toolbarHidden || !reopenToolbar) return toolbarHidden;
        toolbar.restore();
        return false;
    }

    toggleMenu() { if (Menus.isOpen("settings")) this.closeMenu(); else this.openMenu(); }

    applyEffect(name: BoolSettingKey, value: boolean) {
        SETTING_EFFECTS[name]?.(value);
    }

    /** Stores a value already checked by `parseValue`. */
    assign(name: SettingKey, value: boolean | number) {
        const s: SettingDef = SETTINGS[name];
        if (s.type === "bool") { if (typeof value === "boolean") s.value = value; }
        else if (typeof value === "number") s.value = value;
    }

    change(name: SettingKey, value: boolean | number) {
        this.changeMany([[name, value]]);
    }

    /** Stores the values that differ, runs their effects, then one HUD refresh and one click for all. */
    changeMany(changes: readonly (readonly [SettingKey, boolean | number])[]) {
        const todo = changes.filter(([name, value]) => SETTINGS[name].value !== value);
        if (todo.length === 0) return;
        for (const [name, value] of todo) {
            this.assign(name, value);
            Console.Log(`> ✓ ${name} = ${value}`);
            if (isBoolSettingKey(name) && typeof value === "boolean") this.applyEffect(name, value);
        }
        this.refreshLayout();
        Sounds.play("click");
    }

    /** A toolbar ON / OFF button (`pu_toggle_<name>`). */
    toggle(name: string) {
        if (isBoolSettingKey(name)) this.change(name, !SETTINGS[name].value);
    }

    /** A number setting's next value, after its max its min (a setting with choices: the next choice). */
    cycle(name: string) {
        if (!isNumberSettingKey(name)) return;
        const s: NumberSetting = SETTINGS[name];
        this.change(name, s.value >= s.max ? s.min : s.value + 1);
    }

    /** - / + of a number setting: by its `ui.step` (default 1), within its range. */
    step(name: string, direction: number) {
        if (!isNumberSettingKey(name)) return;
        const s: NumberSetting = SETTINGS[name];
        let v = s.value + direction * (s.ui?.step ?? 1);
        v = s.type === "int" ? Math.round(v) : Math.round(v * 100) / 100;
        v = Math.min(Math.max(v, s.min), s.max);
        this.change(name, v);
    }

    /** Every SYNC_TICKS: the HUD is sent the settings (if changed) and the states it shows again. */
    update() {
        if (++this.syncTicks < Settings.SYNC_TICKS) return;
        this.syncTicks = 0;
        if (!hudLayouts.getLayout()) return;
        let snapshot = "";
        for (const key of SETTING_KEYS) snapshot += `${key}=${SETTINGS[key].value};`;
        if (snapshot !== this.lastSnapshot) {
            this.lastSnapshot = snapshot;
            this.refreshLayout();
        }
        hudLayouts.refreshHints();
        replayRecorder.refreshUi();
        positionManageMenu.updateToolbarButton();
        toolbar.refreshValues();
    }

    printHelp() {
        Console.Log(`\n> ══════ SETTINGS ══════`);
        for (const [key, s] of Object.entries(SETTINGS)) Console.Log(`> --${key} ${s.value}   (${s.type}) ${s.desc}`);
        Console.Log(`> ═══════════════════════`);
        Console.Log(`> Usage:    settings --setting value [--setting value ...]`);
        Console.Log(`> ═══════════════════════`);
        Console.Log(`> Spawns:   settings --addspawn { ... }`);
        Console.Log(`>           settings --clearspawns`);
    }

    /**
     * The value `raw` gives setting `name`, or the error to print. A boolean without a value turns on; a choice setting
     * takes its choices' names (any case) or their numbers.
     */
    parseValue(name: SettingKey, raw: string | undefined): { value?: boolean | number, error?: string } {
        const s: SettingDef = SETTINGS[name];
        if (s.type === "bool") {
            if (raw === undefined) return { value: true };
            const value = TextUtil.parseBool(raw);
            return value === undefined ? { error: `> ✗ --${name} expects true/false.` } : { value };
        }
        if (raw === undefined) return { error: `> ✗ --${name} requires a numeric value.` };
        const choice = s.ui?.choices?.findIndex(c => c.toLowerCase() === raw.toLowerCase()) ?? -1;
        if (choice >= 0) return { value: choice };
        const n = s.type === "int" ? parseInt(raw, 10) : parseFloat(raw);
        if (isNaN(n)) return { error: `> ✗ --${name} expects ${s.ui?.choices ? `${s.ui.choices.join(" / ").toLowerCase()} or ` : ""}a number.` };
        if (n < s.min) return { error: `> ✗ --${name} must be ≥ ${s.min}.` };
        if (n > s.max) return { error: `> ✗ --${name} must be ≤ ${s.max}.` };
        return { value: n };
    }
}

/** One row of a settings page: a section heading or a setting. */
type SettingsWindowRow = { kind: "head", title: string } | { kind: "row", key: SettingKey };

/**
 * The settings window (`pu_settings`). Its pages are filled from data, not written in the layout: setting pages from
 * SETTINGS (`ui`: page, section, label) into the rows `pu_setting_row_<i>`, FEED from the message feed's history, CHANGELOG
 * from CHANGELOG, HOME from the HOME_* constants. A changed setting shows a gold reset button instead of its default.
 */
class SettingsWindow {
    /** The settings window's tabs that list settings, in order (the toolbar's categories and SOUNDS), and the HUD button of each. */
    private static readonly PAGES: readonly { id: SettingsPageId, tab: string }[] = [
        { id: "pos",     tab: "pu_settings_tab_pos" },
        { id: "misc",    tab: "pu_settings_tab_misc" },
        { id: "replay",  tab: "pu_settings_tab_replay" },
        { id: "lineup",  tab: "pu_settings_tab_lineup" },
        { id: "visuals", tab: "pu_settings_tab_visuals" },
        { id: "sounds",  tab: "pu_settings_tab_sounds" },
        { id: "logging", tab: "pu_settings_tab_logging" },
    ];
    /** What the layout has room for: changelog versions and lines, HOME links and shout-outs. */
    private static readonly MAX_CHANGELOG_VERSIONS = 10;
    private static readonly MAX_CHANGELOG_LINES = 40;
    private static readonly MAX_HOME_LINKS = 4;
    private static readonly MAX_HOME_SHOUTOUTS = 6;
    /** FEED: messages per page (newest first), and the filters (button pu_feed_f_<id>): the types each shows, null = all. */
    private static readonly FEED_ROWS = 20;
    private static readonly FEED_FILTERS: readonly { id: string, name: string, types: readonly string[] | null }[] = [
        { id: "all",     name: "ALL",      types: null },
        { id: "damage",  name: "DAMAGE",   types: ["damage"] },
        { id: "flash",   name: "FLASH",    types: ["flash_hit"] },
        { id: "airtime", name: "AIR TIME", types: GRENADE_DEFS.map(d => d.key) },
        { id: "spotted", name: "SPOTTED",  types: ["spotted"] },
    ];
    static readonly MAX_ROWS = 24;
    static readonly MAX_CHOICES = 3;
    /** Color swatches per row (pu_setting_N_swatch_0..5): one per DAMAGE_COLORS entry. */
    static readonly MAX_SWATCHES = 6;
    /** The page each setting is on: its own row's, or that of the row that sets it besides its own (`extrasOf`). */
    private static readonly PAGE_OF = new Map<SettingKey, SettingsPageId | undefined>(SETTING_KEYS.map(key =>
        [key, SETTINGS[key].ui?.page ?? SETTINGS[SETTING_KEYS.find(k => SettingsWindow.extrasOf(k).includes(key)) ?? key].ui?.page]));

    page: SettingsWindowPage = "home";
    private rows: SettingsWindowRow[] = [];
    private changelogIndex = 0;
    /** FEED: the selected filter (index in FEED_FILTERS), the page shown, and the history version it shows. */
    private feedFilter = 0;
    private feedPage = 0;
    private feedVersionShown = -1;
    /** Flipped on every page change: the list page swaps between two identical slide animations (css SlideA / SlideB). */
    private slideFlip = false;
    /** The buttons that are always the same. */
    private readonly buttons: Record<string, () => void> = {
        pu_settings_tab_home:      () => this.clickPage("home"),
        pu_settings_tab_feed:      () => this.clickPage("feed"),
        pu_settings_tab_changelog: () => this.clickPage("changelog"),
        pu_home_version:           () => this.clickPage("changelog"),
        pu_settings_export_button: () => settingsTransfer.openExport(),
        pu_settings_export_back:   () => settingsTransfer.closeExport(),
        pu_settings_test:          () => settingsTransfer.runTest(),
        pu_feed_prev:              () => this.turnFeedPage(-1),
        pu_feed_next:              () => this.turnFeedPage(1),
        pu_feed_dump:              () => this.dumpFeed(),
        pu_feed_clear:             () => this.clearFeed(),
    };

    /** The setting a row shows as color swatches (its `ui.swatches`), if any. */
    private static swatchesOf(key: SettingKey): NumberSettingKey | null {
        const sw = SETTINGS[key].ui?.swatches;
        return sw !== undefined && isNumberSettingKey(sw) ? sw : null;
    }

    /** The settings a row sets besides its own (swatch color, MOVE's x / y): its second reset button resets them. */
    private static extrasOf(key: SettingKey): SettingKey[] {
        const ui = SETTINGS[key].ui;
        const names: string[] = ui?.swatches !== undefined ? [ui.swatches] : ui?.move ? [...ui.move] : [];
        return names.filter(isSettingKey);
    }

    /** A heading before each new section, then its settings, in the order of SETTINGS. */
    static pageRows(page: SettingsPageId): SettingsWindowRow[] {
        const rows: SettingsWindowRow[] = [];
        let section: string | null = null;
        for (const key of SETTING_KEYS) {
            const ui = SETTINGS[key].ui;
            if (!ui || ui.page !== page) continue;
            if (ui.section !== section) {
                section = ui.section;
                rows.push({ kind: "head", title: ui.section });
            }
            rows.push({ kind: "row", key });
        }
        if (rows.length > SettingsWindow.MAX_ROWS) Console.Log(`> Settings page "${page}" has ${rows.length} rows, only ${SettingsWindow.MAX_ROWS} fit.`);
        return rows.slice(0, SettingsWindow.MAX_ROWS);
    }

    private static isSettingsPage(page: SettingsWindowPage): page is SettingsPageId {
        return page !== "home" && page !== "feed" && page !== "changelog";
    }

    showPage(page: SettingsWindowPage) {
        if (page !== this.page) this.slideFlip = !this.slideFlip;
        this.page = page;
        this.rows = SettingsWindow.isSettingsPage(page) ? SettingsWindow.pageRows(page) : [];
        this.render();
    }

    render() {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        const H = hudLayouts;
        const unsaved = new Set(settingsTransfer.unsavedKeys());
        H.setCachedText(layout, "pu_settings", "pu_version", PU_VERSION);
        H.setCachedClass(layout, "pu_settings_tab_home", "Selected", this.page === "home");
        H.setCachedClass(layout, "pu_settings_tab_feed", "Selected", this.page === "feed");
        H.setCachedClass(layout, "pu_settings_tab_changelog", "Selected", this.page === "changelog");
        for (const p of SettingsWindow.PAGES) {
            H.setCachedClass(layout, p.tab, "Selected", this.page === p.id);
            H.setCachedClass(layout, p.tab, "Unsaved", [...unsaved].some(k => SettingsWindow.PAGE_OF.get(k) === p.id));
        }
        const listPage = SettingsWindow.isSettingsPage(this.page);
        H.setCachedClass(layout, "pu_settings_page_home", "Active", this.page === "home");
        H.setCachedClass(layout, "pu_settings_page_feed", "Active", this.page === "feed");
        H.setCachedClass(layout, "pu_settings_page_changelog", "Active", this.page === "changelog");
        H.setCachedClass(layout, "pu_settings_page_list", "Active", listPage);
        H.setCachedClass(layout, "pu_settings_page_list", "SlideA", this.slideFlip);
        H.setCachedClass(layout, "pu_settings_page_list", "SlideB", !this.slideFlip);
        if (this.page === "home") this.renderHome(layout);
        else if (this.page === "feed") this.renderFeed(layout);
        else if (this.page === "changelog") this.renderChangelog(layout);
        else this.renderRows(layout);
        this.renderFooter(layout, unsaved.size);
        settingsTransfer.renderExportBar(layout);
    }

    private renderRows(layout: HudLayout) {
        const H = hudLayouts;
        for (let i = 0; i < SettingsWindow.MAX_ROWS; i++) {
            const id = `pu_setting_row_${i}`;
            const row = this.rows[i];
            H.setCachedClass(layout, id, "Hidden", !row);
            if (!row) continue;
            H.setCachedClass(layout, id, "Head", row.kind === "head");
            if (row.kind === "head") {
                H.setCachedText(layout, id, "setting_head", row.title);
                continue;
            }
            const s: SettingDef = SETTINGS[row.key];
            const ui = s.ui!;
            const def = SETTING_DEFAULTS[row.key];
            const choices = s.type === "bool" ? ["OFF", "ON"] : ui.choices;
            H.setCachedText(layout, id, "setting_label", ui.label);
            H.setCachedText(layout, id, "setting_desc", s.desc);
            H.setCachedText(layout, id, "setting_default", settings.formatValue(row.key, def));
            const sw = SettingsWindow.swatchesOf(row.key);
            H.setCachedClass(layout, id, "Modified", s.value !== def);
            H.setCachedClass(layout, id, "ExtrasModified", SettingsWindow.extrasOf(row.key).some(k => SETTINGS[k].value !== SETTING_DEFAULTS[k]));
            H.setCachedClass(layout, id, "KindChoice", !!choices);
            H.setCachedClass(layout, id, "KindStep", !choices);
            H.setCachedClass(layout, id, "HasMove", !!ui.move);
            H.setCachedClass(layout, id, "HasSwatches", sw !== null);
            if (sw !== null) {
                for (let c = 0; c < SettingsWindow.MAX_SWATCHES; c++) H.setCachedClass(layout, `pu_setting_${i}_swatch_${c}`, "Selected", SETTINGS[sw].value === c);
                H.setCachedOneOf(layout, `pu_setting_${i}_chip`, "color", `PuSettingColor--${SETTING_DEFAULTS[sw]}`);   // the default color
            }
            if (choices) {
                for (let c = 0; c < SettingsWindow.MAX_CHOICES; c++) {
                    const btn = `pu_setting_${i}_choice_${c}`;
                    H.setCachedClass(layout, btn, "Hidden", c >= choices.length);
                    if (c >= choices.length) continue;
                    H.setCachedText(layout, id, `setting_choice_${c}`, choices[c]);
                    H.setCachedClass(layout, btn, "Selected", s.type === "bool" ? s.value === (c === 1) : s.value === c);
                }
            } else {
                H.setCachedText(layout, id, "setting_value", settings.formatValue(row.key));
                H.setCachedText(layout, id, "setting_unit", ui.unit ?? "");
            }
        }
    }

    private renderHome(layout: HudLayout) {
        const H = hudLayouts;
        // The export bar is taller than the footer: the links make room while it is open.
        H.setCachedClass(layout, "pu_settings_page_home", "ExportOpen", settingsTransfer.exportOpen);
        H.setCachedText(layout, "pu_settings_page_home", "home_intro", HOME_INTRO);
        H.setCachedText(layout, "pu_settings_page_home", "home_about", HOME_ABOUT);
        H.setCachedClass(layout, "pu_home_about", "Hidden", HOME_ABOUT === "");
        const tip = SettingsWindow.tipOfTheDay();
        H.setCachedText(layout, "pu_settings_page_home", "home_tip", tip);
        H.setCachedClass(layout, "pu_home_tip", "Hidden", tip === "");
        for (let i = 0; i < SettingsWindow.MAX_HOME_LINKS; i++) {
            const link = HOME_LINKS[i];
            H.setCachedClass(layout, `pu_home_link_${i}`, "Hidden", !link);
            if (!link) continue;
            H.setCachedText(layout, `pu_home_link_${i}`, "link_name", link.name);
            H.setCachedText(layout, `pu_home_link_${i}`, "link_text", link.text);
            H.setCachedText(layout, `pu_home_link_${i}`, "link_url", link.url.replace(/^https?:\/\//, "").replace(/^www\./, ""));
        }
        for (let i = 0; i < SettingsWindow.MAX_HOME_SHOUTOUTS; i++) {
            const shout = HOME_SHOUTOUTS[i];
            H.setCachedClass(layout, `pu_home_shout_${i}`, "Hidden", !shout);
            if (!shout) continue;
            H.setCachedText(layout, `pu_home_shout_${i}`, "shout_name", shout.name);
            H.setCachedText(layout, `pu_home_shout_${i}`, "shout_text", shout.text);
        }
    }

    /** One of HOME_TIPS per day, in order: the local day if the game gives the script its time zone, else UTC. */
    private static tipOfTheDay(): string {
        if (HOME_TIPS.length === 0) return "";
        const now = new Date();
        const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000);
        return HOME_TIPS[day % HOME_TIPS.length];
    }

    /** A version's lines: a NEW / CHANGED / FIXED heading before each group that has items, then the items. */
    private static changelogLines(entry: ChangelogEntry): { group: "new" | "changed" | "fixed", text: string, head: boolean }[] {
        const lines: { group: "new" | "changed" | "fixed", text: string, head: boolean }[] = [];
        const groups = [["new", entry.new], ["changed", entry.changed], ["fixed", entry.fixed]] as const;
        for (const [group, items] of groups) {
            if (!items || items.length === 0) continue;
            lines.push({ group, text: group.toUpperCase(), head: true });
            for (const text of items) lines.push({ group, text, head: false });
        }
        return lines.slice(0, SettingsWindow.MAX_CHANGELOG_LINES);
    }

    private renderChangelog(layout: HudLayout) {
        const H = hudLayouts;
        const index = Math.min(this.changelogIndex, CHANGELOG.length - 1);
        for (let i = 0; i < SettingsWindow.MAX_CHANGELOG_VERSIONS; i++) {
            const id = `pu_changelog_version_${i}`;
            const entry = CHANGELOG[i];
            H.setCachedClass(layout, id, "Hidden", !entry);
            if (!entry) continue;
            H.setCachedText(layout, id, "changelog_version", entry.version);
            H.setCachedText(layout, id, "changelog_date", entry.date);
            H.setCachedClass(layout, id, "Selected", i === index);
            H.setCachedClass(layout, id, "Latest", i === 0);
        }
        const entry = CHANGELOG[index];
        H.setCachedText(layout, "pu_settings_page_changelog", "changelog_title", entry.version);
        H.setCachedText(layout, "pu_settings_page_changelog", "changelog_title_date", entry.date);
        const lines = SettingsWindow.changelogLines(entry);
        for (let i = 0; i < SettingsWindow.MAX_CHANGELOG_LINES; i++) {
            const id = `pu_changelog_line_${i}`;
            const line = lines[i];
            H.setCachedClass(layout, id, "Hidden", !line);
            if (!line) continue;
            H.setCachedText(layout, id, "changelog_text", line.text);
            H.setCachedClass(layout, id, "Head", line.head);
            for (const g of ["new", "changed", "fixed"]) H.setCachedClass(layout, id, `PuChangelog__Line--${g}`, line.group === g);
        }
    }

    /** FEED's messages under the selected filter, oldest first. */
    private feedMessages(): HudMessage[] {
        const types = SettingsWindow.FEED_FILTERS[this.feedFilter].types;
        return types ? hudFeed.history.filter(m => types.includes(m.type)) : hudFeed.history;
    }

    private feedPageCount(): number { return Math.max(1, Math.ceil(this.feedMessages().length / SettingsWindow.FEED_ROWS)); }

    /** FEED: filters, count, pager, and the page's messages newest first, drawn like the message feed. */
    private renderFeed(layout: HudLayout) {
        const H = hudLayouts;
        this.feedVersionShown = hudFeed.historyVersion;
        SettingsWindow.FEED_FILTERS.forEach((f, i) => {
            H.setCachedText(layout, `pu_feed_filter_${f.id}`, "feed_filter", f.name);
            H.setCachedClass(layout, `pu_feed_filter_${f.id}`, "Selected", i === this.feedFilter);
        });
        const list = this.feedMessages();
        const total = hudFeed.history.length;
        const pages = this.feedPageCount();
        this.feedPage = Math.min(this.feedPage, pages - 1);
        const count = list.length === 0 ? (total === 0 ? "No messages yet" : "No messages of this kind")
            : `${list.length} ${list.length === 1 ? "message" : "messages"}${list.length < total ? ` of ${total}` : ""} · newest first`;
        H.setCachedText(layout, "pu_settings_page_feed", "feed_count", count);
        H.setCachedText(layout, "pu_settings_page_feed", "feed_page", TextUtil.ofTotal(this.feedPage + 1, pages));
        H.setCachedClass(layout, "pu_feed_pager", "Hidden", pages <= 1);
        for (let i = 0; i < SettingsWindow.FEED_ROWS; i++) {
            const id = `pu_feed_row_${i}`;
            const m = list[list.length - 1 - (this.feedPage * SettingsWindow.FEED_ROWS + i)];
            H.setCachedClass(layout, id, "Hidden", !m);
            if (!m) continue;
            H.setCachedText(layout, id, "feed_clock", TextUtil.formatClock(m.time));
            H.setCachedClass(layout, id, "HasTime", m.replayTime !== null);
            if (m.replayTime !== null) H.setCachedText(layout, id, "feed_time", `${m.replayTime.toFixed(2)}s`);
            HudFeed.renderLine(layout, m, id, `pu_feed_img_${i}`, p => `feed_part_${p}`);
        }
    }

    /** While FEED is shown it follows the message feed. */
    update() {
        if (this.page !== "feed" || !Menus.isOpen("settings") || hudFeed.historyVersion === this.feedVersionShown) return;
        const layout = hudLayouts.getLayout();
        if (layout) this.renderFeed(layout);
    }

    private renderFooter(layout: HudLayout, unsavedCount: number) {
        const H = hudLayouts;
        const changedFromDefault = SETTING_KEYS.some(k => SETTINGS[k].value !== SETTING_DEFAULTS[k]);
        const text = unsavedCount > 0 ? `${unsavedCount} ${unsavedCount === 1 ? "change" : "changes"} not exported yet`
            : changedFromDefault ? "Everything is exported to settings.log" : "All settings are at their default";
        H.setCachedText(layout, "pu_settings_footer", "settings_status", text);
        H.setCachedClass(layout, "pu_settings_footer", "Unsaved", unsavedCount > 0);
        H.setCachedClass(layout, "pu_settings_footer", "Saved", unsavedCount === 0 && changedFromDefault);
    }

    /** A click in the settings window; false if `buttonId` isn't one of its buttons. */
    handleClick(buttonId: string): boolean {
        const fixed = this.buttons[buttonId];
        if (fixed) { fixed(); return true; }
        const tab = SettingsWindow.PAGES.find(p => p.tab === buttonId);
        if (tab) { this.clickPage(tab.id); return true; }
        const filter = SettingsWindow.FEED_FILTERS.findIndex(f => `pu_feed_filter_${f.id}` === buttonId);
        if (filter !== -1) { this.selectFeedFilter(filter); return true; }
        let m = /^pu_setting_(\d+)_(choice_\d|swatch_\d|decrease|increase|reset|extras_reset|move)$/.exec(buttonId);
        if (m) { this.clickRow(parseInt(m[1], 10), m[2]); return true; }
        m = /^pu_changelog_version_(\d+)$/.exec(buttonId);
        if (m) { this.selectChangelogVersion(parseInt(m[1], 10)); return true; }
        m = /^pu_home_link_(\d+)$/.exec(buttonId);
        if (m) { this.printLink(parseInt(m[1], 10)); return true; }
        return false;
    }

    /** Redraws after a click and plays its sound. */
    private clicked() {
        this.render();
        Sounds.play("click");
    }

    private clickPage(page: SettingsWindowPage) {
        if (page === this.page) return;
        this.showPage(page);
        Sounds.play("click");
    }

    private selectChangelogVersion(index: number) {
        if (index >= CHANGELOG.length || index === this.changelogIndex) return;
        this.changelogIndex = index;
        this.clicked();
    }

    /** A HOME link: its address in the console. */
    private printLink(index: number) {
        const link = HOME_LINKS[index];
        if (!link) return;
        Console.Log(`> ${link.name}: ${link.url}`);
        ConsoleUtil.hostCommand("showconsole");
        Sounds.play("click");
    }

    private selectFeedFilter(index: number) {
        if (index === this.feedFilter) return;
        this.feedFilter = index;
        this.feedPage = 0;
        this.clicked();
    }

    private turnFeedPage(dir: number) {
        const page = MathUtil.clamp(this.feedPage + dir, 0, this.feedPageCount() - 1);
        if (page === this.feedPage) return;
        this.feedPage = page;
        this.clicked();
    }

    /** DUMP TO CONSOLE: the filtered messages, oldest first, each with its time; then the console opens. */
    private dumpFeed() {
        const list = this.feedMessages();
        Console.Log(`> ══════ FEED · ${SettingsWindow.FEED_FILTERS[this.feedFilter].name} · ${list.length} ══════`);
        for (const m of list) Console.Log(`[${TextUtil.formatClock(m.time)}] ${HudFeed.plainText(m)}`);
        ConsoleUtil.hostCommand("showconsole");
        Sounds.play("click");
    }

    private clearFeed() {
        hudFeed.clearHistory();
        this.feedPage = 0;
        this.clicked();
    }

    private clickRow(index: number, action: string) {
        const row = this.rows[index];
        if (!row || row.kind !== "row") return;
        const key = row.key;
        const s: SettingDef = SETTINGS[key];
        if (action === "decrease" || action === "increase") { settings.step(key, action === "decrease" ? -1 : 1); return; }
        if (action === "reset") { settings.change(key, SETTING_DEFAULTS[key]); return; }
        if (action === "extras_reset") { settings.changeMany(SettingsWindow.extrasOf(key).map(k => [k, SETTING_DEFAULTS[k]] as const)); return; }
        if (action === "move") { overlayMover.start(key); return; }
        const [part, n] = action.split("_");   // swatch_<color> / choice_<index>
        const value = parseInt(n, 10);
        if (part === "swatch") {
            const sw = SettingsWindow.swatchesOf(key);
            if (sw !== null && value <= SETTINGS[sw].max) settings.change(sw, value);
            return;
        }
        if (s.type === "bool") settings.change(key, value === 1);
        else if (s.ui?.choices && value < s.ui.choices.length) settings.change(key, value);
    }
}

/**
 * settings.log (cfg/practiceutils/): the settings that differ from their default, run at every map start. EXPORT SETTINGS
 * echoes it into the console for "Save to Log"; TEST runs it again (exec_async) and compares its `settings` lines. File:
 * `practiceutils --settings_begin <count> <checksum>`, `settings --name value ...` lines, `practiceutils --settings_end`.
 */
class SettingsTransfer {
    static readonly FILE = "practiceutils/settings.log";        // below cfg/
    /** No `--settings_end` this long after the last line: the file is cut off. */
    private static readonly STALL_SECONDS = 2.0;
    private static readonly DAMAGED = "settings.log is incomplete or damaged.";

    exportOpen = false;
    private exportLines: string[] = [];
    private exportDelayTicks = 0;
    private exportCount = 0;
    private tickCounter = 0;
    /** What settings.log holds as far as the script knows: loaded at map start, exported last, or read by TEST. */
    private fileValues: Record<SettingKey, boolean | number> = { ...SETTING_DEFAULTS };
    /** Reading the file: at map start ("load") or by TEST ("verify"). */
    private readPhase: "idle" | "awaitBegin" | "reading" = "idle";
    private readMode: "load" | "verify" = "load";
    private readDeadline = 0;
    private readLastLineTime = 0;
    private readExpected = 0;
    private readChecksum = "";
    private readPairs: { key: string, raw: string | undefined }[] = [];
    /** The last TEST's result; while a TEST reads, the line keeps the previous one. */
    private testState: "idle" | "ok" | "fail" = "idle";
    private testMessage = "";

    /** Settings whose value is not what settings.log holds. */
    unsavedKeys(): SettingKey[] {
        return SETTING_KEYS.filter(k => SETTINGS[k].value !== this.fileValues[k]);
    }

    private static changedKeys(): SettingKey[] {
        return SETTING_KEYS.filter(k => SETTINGS[k].value !== SETTING_DEFAULTS[k]);
    }

    /** `name=value;` for every pair, in file order: what the checksum is made of. */
    private static checksumText(pairs: { key: string, raw: string | undefined }[]): string {
        return pairs.map(p => `${p.key}=${p.raw ?? ""};`).join("");
    }

    private static buildExportLines(): string[] {
        const pairs = SettingsTransfer.changedKeys().map(key => ({ key: key as string, raw: String(SETTINGS[key].value) }));
        const body: string[] = [];
        let line = "settings";
        for (const p of pairs) {
            const add = ` --${p.key} ${p.raw}`;
            if (line !== "settings" && `echoln ${line}${add}`.length > ConsoleUtil.MAX_COMMAND_LENGTH) {
                body.push(line);
                line = "settings";
            }
            line += add;
        }
        if (line !== "settings") body.push(line);
        return [
            ConsoleFile.header("settings.log", "Change settings in the settings menu, then export again."),
            `// Only settings that differ from the default are listed. It loads at every map start.`,
            `practiceutils --settings_begin ${pairs.length} ${TextUtil.checksum(SettingsTransfer.checksumText(pairs))}`,
            ...body,
            `practiceutils --settings_end`,
        ];
    }

    openExport() {
        if (this.exportOpen || !Menus.isOpen("settings")) return;
        this.exportLines = SettingsTransfer.buildExportLines();
        this.exportCount = SettingsTransfer.changedKeys().length;
        this.exportDelayTicks = ConsoleFile.CLEAR_DELAY_TICKS;
        this.exportOpen = true;
        this.testState = "idle";
        // What was just written is what settings.log will hold once saved: the footer counts no changes now.
        this.fileValues = Object.fromEntries(SETTING_KEYS.map(k => [k, SETTINGS[k].value])) as Record<SettingKey, boolean | number>;
        ConsoleFile.startWriting();
        settingsWindow.render();
        Sounds.play("click");
    }

    closeExport(quiet = false) {
        if (!this.exportOpen) return;
        this.exportOpen = false;
        this.exportLines = [];
        ConsoleFile.stopWriting();
        settingsWindow.render();
        if (!quiet) Sounds.play("click");
    }

    renderExportBar(layout: HudLayout) {
        const H = hudLayouts;
        H.setCachedClass(layout, "pu_settings_export", "Active", this.exportOpen);
        H.setCachedClass(layout, "pu_settings_footer", "Hidden", this.exportOpen);
        const n = this.exportCount;
        H.setCachedText(layout, "pu_settings_export", "export_count", n === 0 ? "every setting is at its default, so the file stays empty"
            : n === 1 ? "only the 1 setting that differs from its default is saved"
            : `only the ${n} settings that differ from their default are saved`);
        const message = this.testState === "idle" ? "Reads settings.log back to check if it was saved correctly." : this.testMessage;
        H.setCachedText(layout, "pu_settings_export", "test_result", message);
        for (const [cls, state] of [["TestOk", "ok"], ["TestFail", "fail"]] as const) {
            H.setCachedClass(layout, "pu_settings_export", cls, this.testState === state);
        }
    }

    update(now: number) {
        this.tickCounter++;
        if (this.exportOpen && this.exportDelayTicks > 0 && --this.exportDelayTicks === 0) {
            for (const line of this.exportLines) ConsoleFile.writeLine(line);
            ConsoleFile.fillUp(this.exportLines.length);
            ConsoleUtil.hostCommand("showconsole");
        }
        if (this.readPhase === "awaitBegin" && this.tickCounter >= this.readDeadline) {
            this.readPhase = "idle";
            this.finishTest(false, "✗ settings.log was not found in csgo/cfg/practiceutils.");
        } else if (this.readPhase === "reading" && now - this.readLastLineTime > SettingsTransfer.STALL_SECONDS) {
            this.readPhase = "idle";
            this.reportDamaged();
        }
    }

    runTest() {
        if (!this.exportOpen || this.readPhase !== "idle") return;
        this.readMode = "verify";
        this.readPhase = "awaitBegin";
        this.readDeadline = this.tickCounter + ConsoleFile.READ_START_TIMEOUT_TICKS;
        // The console is still open from the export: closed, so the result can be seen.
        ConsoleUtil.hostCommand("hideconsole");
        ConsoleFile.read(SettingsTransfer.FILE);
        Sounds.play("click");
    }

    private finishTest(ok: boolean, message: string) {
        if (this.readMode !== "verify") return;
        this.readMode = "load";
        this.testState = ok ? "ok" : "fail";
        this.testMessage = message;
        settingsWindow.render();
        Sounds.play(ok ? "success" : "error");
    }

    private reportDamaged() {
        if (this.readMode === "verify") this.finishTest(false, `✗ ${SettingsTransfer.DAMAGED} Save it again, then test.`);
        else Console.Log(`> ${SettingsTransfer.DAMAGED}`);
    }

    /** `practiceutils --settings_begin / --settings_end`; false for anything else. */
    handleCommand(argStr: string): boolean {
        const args = TextUtil.splitArgs(argStr);
        if (args[0] === "--settings_begin") { this.onBegin(args); return true; }
        if (args[0] === "--settings_end") { this.onEnd(); return true; }
        return false;
    }

    private onBegin(args: string[]) {
        // TEST waits for it; otherwise (map start) the file is being loaded.
        if (this.readPhase === "awaitBegin") this.readMode = "verify";
        else if (this.readPhase === "idle") this.readMode = "load";
        else return;
        this.readPhase = "reading";
        this.readExpected = parseInt(args[1] ?? "", 10);
        this.readChecksum = args[2] ?? "";
        this.readPairs = [];
        this.readLastLineTime = Instance.GetGameTime();
    }

    /** A `settings` line while the file is read: its pairs are collected. True if it must not change the settings (TEST). */
    captureSettingsLine(argStr: string): boolean {
        if (this.readPhase !== "reading") return false;
        this.readPairs.push(...settings.parseArgs(argStr));
        this.readLastLineTime = Instance.GetGameTime();
        return this.readMode === "verify";
    }

    private onEnd() {
        if (this.readPhase !== "reading") return;
        this.readPhase = "idle";
        const intact = this.readPairs.length === this.readExpected
            && TextUtil.checksum(SettingsTransfer.checksumText(this.readPairs)) === this.readChecksum;
        if (!intact) { this.reportDamaged(); return; }
        // What the file holds: its pairs over the defaults.
        const values = { ...SETTING_DEFAULTS };
        for (const { key, raw } of this.readPairs) {
            const name = settings.keyOf(key);
            if (!name) continue;
            const parsed = settings.parseValue(name, raw);
            if (parsed.value !== undefined) values[name] = parsed.value;
        }
        this.fileValues = values;
        if (this.readMode === "load") {
            settingsWindow.render();
            return;
        }
        const differ = SETTING_KEYS.filter(k => values[k] !== SETTINGS[k].value);
        if (differ.length === 0) {
            this.finishTest(true, "✓ settings.log was saved correctly. It loads at every map start.");
            return;
        }
        const names = differ.map(k => SETTINGS[k].ui?.label ?? k);
        const list = names.length > 4 ? `${names.slice(0, 4).join(", ")} and ${names.length - 4} more` : names.join(", ");
        this.finishTest(false, `✗ ${differ.length} ${differ.length === 1 ? "setting differs" : "settings differ"}: ${list}. Save it again, then test.`);
    }
}

/** Settings that are engine cvars, and the toolbar's cvar buttons. */
class Cvars {
    /** The cvars are read back this often. */
    private static readonly READ_SECONDS = 1.0;
    /** show_spread: the game's circle. RecoilCrosshair lets it follow the recoil. */
    static readonly SPREAD: ClientCvar = { name: "weapon_debug_spread_show", values: [0, 1], answer: "pu_show_spread" };
    /** show_game_decals: the game's bullet holes and blood. */
    static readonly DECALS: ClientCvar = { name: "r_csgo_render_decals", values: [0, 1], answer: "pu_show_decals" };
    /** cl_bake_bomb_damage_debug as the toolbar sets it (a client cvar: it can't be read). */
    c4DamageMode = 0;
    private lastReadTime = 0;

    /** Every READ_SECONDS: the settings follow their cvars when those were changed in the console. */
    update() {
        const now = Instance.GetGameTime();
        if (now - this.lastReadTime < Cvars.READ_SECONDS) return;
        this.lastReadTime = now;
        if (lineupScanner.isScanning) return;
        const regen = Console.GetConvarBoolean("sv_regeneration_force_on");
        if (regen !== undefined) SETTINGS.autoregen.value = regen;
        // EXPORT TO CSAFAP and LINEUP > SCAN turn both off for a while: that is no change of the settings.
        if (csafapExportMenu.gameVisualsOff || lineupScanner.gameVisualsOff) return;
        const pip = Console.GetConvarBoolean("sv_grenade_trajectory_prac_pipreview");
        if (pip !== undefined) SETTINGS.pip_preview.value = pip;
        const trails = Console.GetConvarNumber("sv_grenade_trajectory_prac_trailtime");
        if (trails !== undefined) SETTINGS.grenade_trails.value = trails > 0;
    }

    applyAutoregen(on: boolean) { Console.SetConvar("sv_regeneration_force_on", on ? 1 : 0); }

    applyPipPreview(on: boolean) { Console.SetConvar("sv_grenade_trajectory_prac_pipreview", on ? 1 : 0); }

    applyGrenadeTrails(on: boolean) { Console.SetConvar("sv_grenade_trajectory_prac_trailtime", on ? 8 : 0); }

    /** The PIP preview and the grenade trails: off for a while (their settings stay), or as their settings say. */
    applyGameVisuals(on: boolean) {
        this.applyPipPreview(on && SETTINGS.pip_preview.value);
        this.applyGrenadeTrails(on && SETTINGS.grenade_trails.value);
    }

    applyShowSpread(on: boolean) { ConsoleUtil.hostCommand(`${Cvars.SPREAD.name} ${on ? 1 : 0}`); }

    applyGameDecals(on: boolean) { ConsoleUtil.hostCommand(`${Cvars.DECALS.name} ${on ? 1 : 0}`); }

    /** The settings window opens: the settings that are client cvars take their values, they may have been changed in the console. */
    readClientCvars() {
        cvarReader.read([Cvars.SPREAD, Cvars.DECALS], (values) => {
            // No answer (sv_cheats 0): the game's default.
            SETTINGS.show_spread.value = values.get(Cvars.SPREAD) === 1;
            SETTINGS.show_game_decals.value = values.get(Cvars.DECALS) !== 0;
            settingsWindow.render();
        });
    }

    botMimicOn(): boolean { return (Console.GetConvarNumber("bot_mimic") ?? 0) > 0; }

    toggleBotMimic() {
        const value = this.botMimicOn() ? 0 : 1;
        Console.ServerCommand(`bot_mimic ${value}`);
        Cvars.toggled(`> bot_mimic ${value}`);
    }

    /** Only sv_showimpacts_penetration is switched; sv_showimpacts stays as it is. */
    impactEnabled(): boolean { return (Console.GetConvarNumber("sv_showimpacts_penetration") ?? 0) > 0; }

    toggleImpact() {
        const on = !this.impactEnabled();
        Console.SetConvar("sv_showimpacts_penetration", on ? 1 : 0);
        Cvars.toggled(`> Impact penetration: ${TextUtil.onOff(on)}`);
    }

    /** bot_mimic_yaw_offset within 0..180 (a value outside is written back clamped). */
    mimicYawOffset(): number {
        const raw = Console.GetConvarNumber("bot_mimic_yaw_offset") ?? 0;
        const value = MathUtil.clamp(raw, 0, 180);
        if (value !== raw) Console.SetConvar("bot_mimic_yaw_offset", value);
        return value;
    }

    /** Mimic Yaw: 0 <-> 180 (another value goes to the farther one). */
    toggleMimicYaw() {
        const value = this.mimicYawOffset() < 90 ? 180 : 0;
        Console.SetConvar("bot_mimic_yaw_offset", value);
        Cvars.toggled(`> bot_mimic_yaw_offset ${value}`);
    }

    toggleC4Damage() {
        this.c4DamageMode = (this.c4DamageMode + 1) % 3;
        ConsoleUtil.hostCommand(`cl_bake_bomb_damage_debug ${this.c4DamageMode}`);
        Cvars.toggled(`> C4 damage debug: ${["OFF", "A", "B"][this.c4DamageMode]}`);
    }

    private static toggled(message: string) {
        toolbar.refreshValues();
        Feedback.click(message);
    }
}

/**
 * The one place that adds and kicks bots, and the owner of `bot_quota`. With `bot_quota_mode normal` the game fills any
 * gap below the quota with a bot of its own choosing, and an add that doesn't arrive leaves the quota too high. So bots
 * are only added through `add`, and the quota is set to the bot count after every add and on every (dis)connect.
 */
class BotManager {
    /** How long an add waits for its bots (ticks). */
    private static readonly ADD_TIMEOUT_TICKS = 90;

    /** Adds in progress: the quota is above the bot count on purpose until they are done. */
    private addsRunning = 0;
    private syncQueued = false;

    /** One bot per entry (T, CT, or null: the game picks). True once they are all on a team, false after a timeout. */
    async add(teams: (PlayableTeam | null)[]): Promise<boolean> {
        if (teams.length === 0) return true;
        const before = new Set(players.getBots().map(b => b.GetPlayerSlot()));
        const arrived = () => players.getBots()
            .filter(b => !before.has(b.GetPlayerSlot()) && players.isPlayableTeam(b.GetTeamNumber())).length;
        // bot_add raises the quota itself, but not reliably by one, and the game would add the "missing" bot a tick later:
        // the exact quota is queued right behind the adds.
        this.syncQuota();
        const target = players.getBots().length + teams.length;
        this.addsRunning++;
        try {
            for (const team of teams) Console.ServerCommand(players.botAddCommand(team));
            Console.ServerCommand(`bot_quota ${target}`);
            ConsoleUtil.debug(`[bots] adding ${teams.length}: bot_quota -> ${target}`);
            return await scheduler.waitUntil(() => arrived() >= teams.length, BotManager.ADD_TIMEOUT_TICKS, 2);
        } finally {
            this.addsRunning--;
            this.syncQuota();
        }
    }

    /**
     * One bot per entry of `needs`: a T / CT entry wants a bot of that team, a null entry any bot left over. Adds the
     * missing ones (printing `message(count)` first); true once every need is met.
     */
    ensure(needs: (PlayableTeam | null)[], message: (count: number) => string): Promise<boolean> {
        const missing = BotManager.missingBots(needs);
        if (missing.length === 0) return Promise.resolve(true);
        Console.Log(message(missing.length));
        return this.add(missing).then(() => BotManager.missingBots(needs).length === 0);
    }

    private static missingBots(needs: (PlayableTeam | null)[]): (PlayableTeam | null)[] {
        const bots = players.getBots();
        const missing: (PlayableTeam | null)[] = [];
        let reserved = 0;
        for (const team of [TEAM_T, TEAM_CT] as const) {
            const needed = needs.filter(t => t === team).length;
            const have = bots.filter(b => b.GetTeamNumber() === team).length;
            reserved += Math.min(needed, have);
            for (let i = needed - have; i > 0; i--) missing.push(team);
        }
        const teamless = needs.filter(t => t === null).length;
        for (let i = teamless - (bots.length - reserved); i > 0; i--) missing.push(null);
        return missing;
    }

    /** The game lowers the quota with it. */
    kick(bot: CSPlayerController) {
        if (!players.isValidEnt(bot) || !bot.IsBot()) return;
        Console.ServerCommand(`bot_kick "${bot.GetPlayerName()}"`);
    }

    kickAll() {
        Console.ServerCommand("bot_kick");
    }

    /** Somebody (dis)connected, or the script started: the quota is set on the next tick, once for all of that tick. */
    requestSync() {
        if (this.syncQueued) return;
        this.syncQueued = true;
        scheduler.waitForTicks(1).then(() => {
            this.syncQueued = false;
            this.syncQuota();
        });
    }

    /** Quota = bot count. Not while an add runs: it does this itself once its bots are in. */
    private syncQuota() {
        if (this.addsRunning > 0) return;
        const bots = players.getBots().length;
        const quota = Console.GetConvarNumber("bot_quota");
        if (quota === bots) return;
        Console.SetConvar("bot_quota", bots);
        ConsoleUtil.debug(`[bots] bot_quota ${quota} -> ${bots}`);
    }
}

/**
 * A bot button of the bots' behaviour tree (scripts/ai/practice/practiceutils.kv3): the bot presses it while an
 * `entityClass` entity (its anchor) is parented to it. With `input`, a release waits until the bot was seen pressing:
 * the tree needs a few ticks to notice a new anchor, so a shorter press would be lost.
 */
class BotButton {
    /** Ticks a release waits at most for the press. */
    private static readonly PRESS_CONFIRM_TICKS = 30;

    /** Slot -> name of its anchor (existing, or being created). */
    readonly anchors = new Map<number, string>();
    /** Slots whose anchor is meant to exist. */
    private wanted = new Set<number>();
    /** Slot -> game time its anchor was requested (`ent_create` runs after the tick: until then it can't be found). */
    private requestedAt = new Map<number, number>();
    /** Slot -> token of its release that waits for the press (a new press or release replaces it). */
    private pendingRelease = new Map<number, number>();
    private releaseToken = 0;

    constructor(readonly prefix: string, private readonly entityClass: string, private readonly input?: CSInputs) {}

    set(pawn: CSPlayerPawn, controller: CSPlayerController, enabled: boolean | number) {
        if (!players.isValidEnt(pawn) || !players.isValidEnt(controller)) return;
        const slot = controller.GetPlayerSlot();
        if (!enabled) {
            if (!this.wanted.has(slot) || !this.input || this.pressedNow(pawn)) { this.removeNow(slot); return; }
            // Not pressed yet: the anchor stays until the bot presses (or the wait runs out).
            const token = ++this.releaseToken;
            this.pendingRelease.set(slot, token);
            let ticks = 0;
            const poll = () => {
                if (this.pendingRelease.get(slot) !== token) return;
                if (!pawn.IsValid() || this.pressedNow(pawn) || ++ticks >= BotButton.PRESS_CONFIRM_TICKS) { this.removeNow(slot); return; }
                scheduler.waitForTicks(1).then(poll);
            };
            scheduler.waitForTicks(1).then(poll);
            return;
        }
        // Pressed again before a pending release: the anchor still there keeps the button down.
        this.pendingRelease.delete(slot);
        const anchorName = `${this.prefix}_${slot}`;
        if (this.wanted.has(slot) && this.anchors.has(slot)) {
            // Still there or still being created; gone with a dead pawn: created again below.
            const justRequested = Instance.GetGameTime() - (this.requestedAt.get(slot) ?? -Infinity) < 0.1;
            if (justRequested || players.isValidEnt(EntityUtil.findByName(anchorName))) return;
        }
        EntityUtil.killByName(anchorName);
        this.wanted.add(slot);
        const pawnName = players.ensurePawnName(pawn, slot);
        Console.ServerCommand(`ent_create ${this.entityClass} { targetname "${anchorName}" parentname "${pawnName}" parentAttachmentName weapon_center }`);
        this.anchors.set(slot, anchorName);
        this.requestedAt.set(slot, Instance.GetGameTime());
    }

    /** One press: down now, up as soon as the bot has pressed. */
    pressOnce(pawn: CSPlayerPawn, controller: CSPlayerController) {
        this.set(pawn, controller, true);
        this.set(pawn, controller, false);
    }

    /** Removes the anchor at once, without waiting for a press. */
    clear(slot: number) {
        if (this.anchors.has(slot)) this.removeNow(slot);
    }

    clearAll() {
        for (const slot of [...this.anchors.keys()]) this.clear(slot);
    }

    isActive(controller: CSPlayerController | null | undefined) {
        if (!players.isValidEnt(controller)) return false;
        const slot = controller.GetPlayerSlot();
        if (this.pendingRelease.has(slot)) return false;
        const anchorName = this.anchors.get(slot);
        if (anchorName === undefined) return false;
        if (players.isValidEnt(EntityUtil.findByName(anchorName))) return true;
        this.anchors.delete(slot);
        return false;
    }

    private pressedNow(pawn: CSPlayerPawn) {
        return !!this.input && (pawn.IsInputPressed(this.input) || pawn.WasInputJustPressed(this.input));
    }

    private removeNow(slot: number) {
        const anchorName = `${this.prefix}_${slot}`;
        this.pendingRelease.delete(slot);
        this.wanted.delete(slot);
        this.anchors.delete(slot);
        EntityUtil.killByName(anchorName);
        // `ent_create` runs after the tick, so a kill right behind it finds nothing and the anchor would stay: the kill
        // is repeated a few ticks later, unless the anchor is wanted again by then.
        for (const ticks of [1, 2, 4]) {
            scheduler.waitForTicks(ticks).then(() => { if (!this.wanted.has(slot)) EntityUtil.killByName(anchorName); });
        }
    }
}

/** Bot buttons, finding the bot in a crosshair, giving bots weapons and placing them on positions. */
class Bots {
    /** How long the "Press [Duck]" hint stays up. */
    private static readonly DUCK_HINT_TICKS = 240;
    private duckHintToken = 0;

    /** The entity classes must match the sensors in practiceutils.kv3. */
    buttons = {
        duck:    new BotButton("pu_duckhelper",    "info_choreo_anchor"),
        shoot:   new BotButton("pu_shoothelper",   "info_target_choreo",           CSInputs.ATTACK),
        attack2: new BotButton("pu_attack2helper", "info_data",                    CSInputs.ATTACK2),
        use:     new BotButton("pu_usehelper",     "info_dynamic_shadow_hint_box", CSInputs.USE),
        inspect: new BotButton("pu_inspecthelper", "info_dynamic_shadow_hint",     CSInputs.LOOK_AT_WEAPON),
    };

    allButtons = Object.values(this.buttons);

    clearButtonsOf(slot: number) { for (const a of this.allButtons) a.clear(slot); }

    clearAllButtons() { for (const a of this.allButtons) a.clearAll(); }

    /** Drops the pending auto-hide of the last "Press [Duck]" hint. */
    cancelDuckHintHide() { ++this.duckHintToken; }

    showDuckHint(pawn: CSPlayerPawn) {
        EntityUtil.fireByName("pu_duck_hint", "ShowHudHint", { activator: pawn });
        const token = ++this.duckHintToken;
        scheduler.waitForTicks(Bots.DUCK_HINT_TICKS).then(() => {
            if (token === this.duckHintToken) EntityUtil.fireByName("pu_duck_hint", "HideHudHint");
        });
    }

    findAimedPlayer(pawn: CSPlayerPawn, maxDistance: number = 8192): CSPlayerController | null {
        const eyePos = pawn.GetEyePosition();
        const end = MathUtil.pointAhead(eyePos, players.getEyeForward(pawn), maxDistance);
        const tr = Instance.TraceLine({ start: eyePos, end, ignoreEntity: pawn, traceHitboxes: true });
        if (!tr.didHit || !players.isValidEnt(tr.hitEntity)) return null;
        const hitPawn = tr.hitEntity;
        return players.getValidPlayers().find(c => c.GetPlayerPawn() === hitPawn) ?? null;
    }

    private findAimedBot(pawn: CSPlayerPawn, maxDistance: number = 8192): CSPlayerController | null {
        const controller = this.findAimedPlayer(pawn, maxDistance);
        return controller?.IsBot() ? controller : null;
    }

    findAimedBotOrReport(hostPawn: CSPlayerPawn): CSPlayerController | null {
        const controller = this.findAimedBot(hostPawn);
        if (!controller) Feedback.error("No bot in crosshair.");
        return controller;
    }

    findBotByNameOrReport(name: string | null | undefined): CSPlayerController | null {
        const controller = players.findPlayerByName(name, true);
        if (!controller) Feedback.error(`No bot named '${name}'.`);
        return controller;
    }

    /** USE on a bot in reach gives it the weapon in hand (use_equip_weapon), for every player. */
    update() {
        if (!SETTINGS.use_equip_weapon.value) return;
        for (const viewer of players.getValidPlayers()) {
            if (viewer.IsBot()) continue;
            const slot = viewer.GetPlayerSlot();
            // Only the host has menus.
            if (slot === HOST_SLOT && Menus.isBlocked("botWeaponEquip")) continue;
            if (spectator.isSpectating(slot)) continue;
            const pawn = viewer.GetPlayerPawn();
            if (!players.isValidEnt(pawn) || !pawn.IsAlive()) continue;
            if (!pawn.WasInputJustPressed(CSInputs.USE)) continue;
            if (markers.isAimingAtMarker(pawn)) continue;
            const bot = this.findAimedBot(pawn, Spectator.MAX_DISTANCE);
            const weaponName = weapons.dataName(pawn.GetActiveWeapon());
            if (bot && weaponName) this.giveWeapon(viewer, pawn, bot, weaponName);
        }
    }

    /**
     * `bot_weapon [bot] [weapon]` (host) and `.equip [bot] [weapon]` (chat, anybody); also with use_equip_weapon off.
     * The bot by name, else the one in the crosshair; the weapon as given (with or without "weapon_"), else the one in hand.
     */
    giveWeaponCommand(viewer: CSPlayerController, argStr: string) {
        const slot = viewer.GetPlayerSlot();
        const fail = (message: string) => Feedback.toPlayer(slot, message, "error");
        const args = TextUtil.splitArgs(argStr);
        const weaponArg = args.length >= 2 || args[0]?.toLowerCase().startsWith("weapon_") ? args.pop() : undefined;
        const name = args[0];
        const pawn = viewer.GetPlayerPawn();
        const alive = players.isValidEnt(pawn) && pawn.IsAlive() && !spectator.isSpectating(slot);
        // Aiming and the weapon in hand need the player's own body.
        if ((!name || !weaponArg) && !alive) { fail("Can't give a weapon: you are not alive."); return; }
        const bot = name ? players.findPlayerByName(name, true) : this.findAimedBot(pawn!);
        if (!bot) { fail(name ? `No bot named '${name}'.` : "No bot in crosshair."); return; }
        const weaponName = !weaponArg ? weapons.dataName(pawn!.GetActiveWeapon())
            : weaponArg.toLowerCase().startsWith("weapon_") ? weaponArg : `weapon_${weaponArg}`;
        if (!weaponName) { fail("You have no weapon in your hand."); return; }
        if (!this.giveWeapon(viewer, alive ? pawn : undefined, bot, weaponName)) fail(`Failed to give ${weaponName} to ${bot.GetPlayerName()}.`);
    }

    /** `pawn`: the giver's body, whose buy menu closes. The click is the giver's (a client command). */
    private giveWeapon(viewer: CSPlayerController, pawn: CSPlayerPawn | undefined, bot: CSPlayerController, weaponName: string): boolean {
        const botPawn = bot.GetPlayerPawn();
        if (!players.isValidEnt(botPawn) || !weapons.equip(botPawn, weaponName)) return false;
        if (pawn) players.closeBuyMenuForPawn(pawn);
        Sounds.play("click", viewer.GetPlayerSlot());
        Console.Log(`> ${viewer.GetPlayerName()} gave ${weaponName} to ${bot.GetPlayerName()}.`);
        return true;
    }

    /**
     * One bot per position: a T position gets a T bot, a CT one a CT bot; positions without a team take any bot left.
     * Team positions go first, so a teamless one can't take a bot a team position needs.
     */
    placeOnPositions(entries: TeleportEntry[]) {
        const allBots = players.getBots();
        if (allBots.length === 0) { Console.Log("> No bots available to place."); return; }
        const used = new Set<CSPlayerController>();
        let placed = 0;
        let skipped = 0;
        const placeEntry = (entry: TeleportEntry, bot: CSPlayerController | undefined) => {
            if (bot) used.add(bot);
            const botPawn = bot?.GetPlayerPawn();
            if (!botPawn) { skipped++; return; }
            positions.teleport(botPawn, entry, false);
            placed++;
        };
        for (const entry of entries) {
            const team = entry.team ?? TEAM_UNASSIGNED;
            if (players.isPlayableTeam(team)) placeEntry(entry, allBots.find(b => !used.has(b) && b.GetTeamNumber() === team));
        }
        for (const entry of entries) {
            if (!players.isPlayableTeam(entry.team ?? TEAM_UNASSIGNED)) placeEntry(entry, allBots.find(b => !used.has(b)));
        }
        Sounds.play("placed_bots");
        Console.Log(`> Placed ${placed} bot(s) on saved positions (team-matched).` + (skipped > 0 ? ` ${skipped} position(s) skipped: no bot of the saved team.` : ""));
    }

    /** `[name] [0/1]`: the bot by name or in the host's crosshair, and the value if given. */
    resolveButtonTarget(argStr: string | null | undefined): { controller: CSPlayerController, pawn: CSPlayerPawn, flag: string | null } | null {
        const args = TextUtil.splitArgs(argStr);
        const hostPawn = players.getHostPawn();
        if (!hostPawn) return null;
        const flagOnly = args.length === 1 && (args[0] === "0" || args[0] === "1");
        const controller = args.length === 0 || flagOnly ? this.findAimedBotOrReport(hostPawn) : this.findBotByNameOrReport(args[0]);
        const flag = flagOnly ? args[0] : args[1]?.toLowerCase() ?? null;
        if (!controller) return null;
        const pawn = controller.GetPlayerPawn();
        if (!players.isValidEnt(pawn)) { Feedback.error("Bot has no pawn."); return null; }
        return { controller, pawn, flag };
    }
}

/** Weapon equipping, knife handling, loadouts and the weapon menu. */
class Weapons {
    private static readonly ARMOR_STATES: ArmorState[] = ["none", "kevlar", "helmet"];
    private static readonly ARMOR_STATE_NAME: Record<ArmorState, string> = { none: "No armor", kevlar: "Kevlar", helmet: "Kevlar + Helmet" };
    private static readonly ARMOR_STATE_CLASS: Record<ArmorState, string> = { none: "PuArmor--none", kevlar: "PuArmor--kevlar", helmet: "PuArmor--helmet" };
    private static readonly KNIFE_KEY_SET = new Set(KNIFE_KEYS);
    private static readonly MENU_TILE_KEYS = [...WEAPON_MENU_ITEMS, ...KNIFE_KEYS];
    private static readonly PRIMARY_NAMES = new Set([...SMG_NAMES, ...HEAVY_NAMES, ...RIFLE_NAMES]);
    private static readonly SECONDARY_NAMES = new Set(PISTOL_NAMES);
    private static readonly MOLOTOV_NAMES = new Set(["weapon_molotov", "weapon_incgrenade"]);
    private static readonly LOADOUT_GRENADES = ["weapon_flashbang", "weapon_hegrenade", "weapon_smokegrenade", "weapon_molotov", "weapon_incgrenade", "weapon_decoy"];
    /** A new knife is taken out 5 ticks after it is given (switchToKnifeDelayed): the weapon in hand comes after that. */
    private static readonly KNIFE_SETTLE_TICKS = 6;
    /** The open weapon menus are refreshed this often (what the players carry may change). */
    private static readonly MENU_REFRESH_SECONDS = 0.5;

    /**
     * Per human player slot: its loadout in the last tick it was alive. A switch through the team menu kills the pawn,
     * and the game strips it before the death is reported.
     */
    private lastLoadouts = new Map<number, Loadout>();
    /** Slots with the weapon menu open: every player has its own; the host's is also the "weaponMenu" menu. */
    private weaponMenuSlots = new Set<number>();
    private menuRefreshTime = 0;

    /** The weapon's data name (tells knife and weapon subclasses apart), else its class name. */
    dataName(weapon: CSWeaponBase | null | undefined): string | null {
        if (!players.isValidEnt(weapon)) return null;
        return weapon.GetData()?.GetName() || weapon.GetClassName();
    }

    static isKnifeName(fullName: string | null | undefined): boolean {
        return !!fullName && (fullName.startsWith("weapon_knife") || fullName === "weapon_bayonet");
    }

    /** The slot of a primary / secondary: variants that share a class can't be found by name. */
    private static gearSlotOf(fullName: string): CSGearSlot | null {
        if (Weapons.PRIMARY_NAMES.has(fullName)) return CSGearSlot.RIFLE;
        if (Weapons.SECONDARY_NAMES.has(fullName)) return CSGearSlot.PISTOL;
        return null;
    }

    /** Removes what `fullName` replaces: the weapon in its slot, the other fire grenade, or an old copy of the item. */
    private clearSameSlotFor(pawn: CSPlayerPawn, fullName: string) {
        const slot = Weapons.gearSlotOf(fullName);
        const old = slot !== null ? [pawn.FindWeaponBySlot(slot)]
            : Weapons.MOLOTOV_NAMES.has(fullName) ? Array.from(Weapons.MOLOTOV_NAMES, name => pawn.FindWeapon(name))
            : [pawn.FindWeapon(fullName)];
        for (const w of old) {
            if (!players.isValidEnt(w)) continue;
            ConsoleUtil.debug(`Destroying ${this.dataName(w)} to make room for ${fullName}.`);
            pawn.DestroyWeapon(w);
        }
    }

    private switchTo(pawn: CSPlayerPawn, weapon: CSWeaponBase | null | undefined) {
        if (players.isValidEnt(weapon)) pawn.SwitchToWeapon(weapon);
    }

    /** A weapon given now exists only on the next tick: the switch waits. */
    private switchToKnifeDelayed(pawn: CSPlayerPawn) {
        scheduler.waitForTicks(5).then(() => {
            if (players.isValidEnt(pawn)) this.switchTo(pawn, pawn.FindWeaponBySlot(CSGearSlot.KNIFE));
        });
    }

    /** That item is in hand (any knife for a knife): `equip` would have nothing to do. */
    isHolding(pawn: CSPlayerPawn, fullName: string): boolean {
        const active = this.dataName(pawn.GetActiveWeapon());
        return Weapons.isKnifeName(fullName) ? Weapons.isKnifeName(active) : active === fullName;
    }

    /** The pawn's copy of exactly this item (by data name: m4a1 != m4a1_silencer). */
    private findOwnedWeapon(pawn: CSPlayerPawn, fullName: string): CSWeaponBase | null {
        const slot = Weapons.gearSlotOf(fullName);
        const candidate = slot !== null ? pawn.FindWeaponBySlot(slot) : pawn.FindWeapon(fullName);
        return this.dataName(candidate) === fullName ? candidate! : null;
    }

    /** The pawn's copy of exactly this weapon menu item (each knife its own). */
    private findMenuItem(pawn: CSPlayerPawn, fullName: string): CSWeaponBase | null {
        if (!Weapons.isKnifeName(fullName)) return this.findOwnedWeapon(pawn, fullName);
        const knife = this.findKnife(pawn);
        return knife && this.dataName(knife) === fullName ? knife : null;
    }

    /** The pawn's knife, any subclass (the knife slot can also hold the Zeus). */
    private findKnife(pawn: CSPlayerPawn): CSWeaponBase | null {
        const knife = pawn.FindWeaponBySlot(CSGearSlot.KNIFE);
        return Weapons.isKnifeName(this.dataName(knife)) ? knife! : null;
    }

    private switchToOwned(pawn: CSPlayerPawn, weapon: CSWeaponBase) {
        if (pawn.GetActiveWeapon() !== weapon) this.switchTo(pawn, weapon);
    }

    /**
     * Gives the item and takes it out; an item the pawn already owns is only taken out. `exactKnife`: the pawn needs this
     * exact knife (else any knife it has will do).
     */
    equip(pawn: CSPlayerPawn, weaponName: string | null | undefined, opts: { exactKnife?: boolean } = {}): boolean {
        if (!weaponName) return false;
        const fullName = weaponName.startsWith("weapon_") || weaponName.startsWith("item_") ? weaponName : `weapon_${weaponName}`;
        if (Weapons.isKnifeName(fullName)) return this.equipKnife(pawn, fullName, opts.exactKnife ?? false);
        const owned = this.findOwnedWeapon(pawn, fullName);
        if (owned) {
            this.switchToOwned(pawn, owned);
            return true;
        }
        this.clearSameSlotFor(pawn, fullName);
        pawn.GiveNamedItem(fullName, true);
        scheduler.waitForTicks(1).then(() => {
            if (players.isValidEnt(pawn)) this.switchTo(pawn, pawn.FindWeapon(fullName));
        });
        return true;
    }

    /** Without a knife `fullName` is given either way. Only the host can get a custom knife; the others get a plain one. */
    private equipKnife(pawn: CSPlayerPawn, fullName: string, exactSubclass: boolean) {
        const controller = pawn.GetPlayerController();
        if (!players.isValidEnt(controller)) return false;
        const oldKnife = this.findKnife(pawn);
        const slot = controller.GetPlayerSlot();
        if (controller.IsBot() || slot !== HOST_SLOT) {
            if (oldKnife) this.switchToOwned(pawn, oldKnife);
            else {
                pawn.GiveNamedItem("weapon_knife", true);
                this.switchToKnifeDelayed(pawn);
            }
            return true;
        }
        if (oldKnife && (!exactSubclass || this.dataName(oldKnife) === fullName)) {
            this.switchToOwned(pawn, oldKnife);
            this.refreshMenu(slot);
            return true;
        }
        if (oldKnife) pawn.DestroyWeapon(oldKnife);
        // The host gets a plain knife from its own `give`, every weapon_knife becomes the wanted subclass, and every other
        // player's knife is set back to its own.
        const otherKnives = EntityUtil.findByClass("weapon_knife") as CSWeaponBase[];
        Console.ServerCommand("give weapon_knife");
        Console.ServerCommand(`subclass_change ${fullName} weapon_knife`);
        ConsoleUtil.hostCommand("regenerate_weapon_skins");
        for (const knife of otherKnives) EntityUtil.fireOn(knife, "ChangeSubclass", { value: `${this.dataName(knife)}` });
        this.switchToKnifeDelayed(pawn);
        this.refreshMenu(slot);
        return true;
    }

    /** What the pawn carries (kept over a respawn): rifle, pistol, grenades, knife, slot in hand, health, armor, kit. */
    loadoutOf(pawn: CSPlayerPawn): Loadout {
        const carried = [
            this.dataName(pawn.FindWeaponBySlot(CSGearSlot.RIFLE)),
            this.dataName(pawn.FindWeaponBySlot(CSGearSlot.PISTOL)),
            ...Weapons.LOADOUT_GRENADES.filter(name => pawn.FindWeapon(name)),
        ].filter((name): name is string => !!name);
        const active = pawn.GetActiveWeapon();
        return {
            weapons: carried,
            knife: this.dataName(this.findKnife(pawn)),
            active: players.isValidEnt(active) ? active.GetData()?.GetGearSlot() : undefined,
            health: pawn.GetHealth(), armor: pawn.GetArmor(), helmet: pawn.HasHelmet(), defuser: pawn.HasDefuser(),
        };
    }

    /** Each tick outside scans: the loadout of every living human player; the open weapon menus now and then. */
    update(now: number) {
        for (const controller of players.getValidPlayers()) {
            if (controller.IsBot()) continue;
            const pawn = controller.GetPlayerPawn();
            if (players.isValidEnt(pawn) && pawn.IsAlive()) this.lastLoadouts.set(controller.GetPlayerSlot(), this.loadoutOf(pawn));
        }
        if (now - this.menuRefreshTime >= Weapons.MENU_REFRESH_SECONDS) {
            this.menuRefreshTime = now;
            this.refreshOpenMenus();
        }
    }

    /** null: not seen alive yet. */
    lastLoadoutOf(slot: number): Loadout | null { return this.lastLoadouts.get(slot) ?? null; }

    /** Replaces what the (respawned) pawn carries by the loadout. */
    giveLoadout(pawn: CSPlayerPawn, kit: Loadout) {
        for (const slot of [CSGearSlot.RIFLE, CSGearSlot.PISTOL]) {
            const w = pawn.FindWeaponBySlot(slot);
            if (players.isValidEnt(w)) pawn.DestroyWeapon(w);
        }
        for (const name of Weapons.LOADOUT_GRENADES) {
            const held = pawn.FindWeapon(name);
            if (players.isValidEnt(held) && !kit.weapons.includes(name)) pawn.DestroyWeapon(held);
        }
        // The flashbang goes last: given first, the fifth grenade after it can be refused.
        const last = (name: string) => name === "weapon_flashbang" ? 1 : 0;
        for (const name of [...kit.weapons].sort((a, b) => last(a) - last(b))) {
            if (!Weapons.LOADOUT_GRENADES.includes(name) || !pawn.FindWeapon(name)) pawn.GiveNamedItem(name, false);
        }
        // The respawn brings the default knife.
        const knifeChanged = !!kit.knife && this.dataName(this.findKnife(pawn)) !== kit.knife;
        if (knifeChanged) this.equip(pawn, kit.knife, { exactKnife: true });
        // A body that was already dead has no health to give back.
        if (kit.health > 0) pawn.SetHealth(kit.health);
        pawn.SetArmor(kit.armor);
        pawn.SetHasHelmet(kit.helmet);
        pawn.SetHasDefuser(kit.defuser);
        scheduler.waitForTicks(knifeChanged ? Weapons.KNIFE_SETTLE_TICKS : 1).then(() => {
            if (!players.isValidEnt(pawn) || kit.active === undefined) return;
            this.switchTo(pawn, pawn.FindWeaponBySlot(kit.active));
        });
    }

    getArmorState(pawn: CSPlayerPawn): ArmorState {
        if (pawn.GetArmor() <= 0) return "none";
        return pawn.HasHelmet() ? "helmet" : "kevlar";
    }

    setArmorState(pawn: CSPlayerPawn, state: ArmorState) {
        const amount = state === "none" ? 0 : 100;
        const helmet = state === "helmet";
        if (pawn.GetArmor() !== amount) pawn.SetArmor(amount);
        if (pawn.HasHelmet() !== helmet) pawn.SetHasHelmet(helmet);
    }

    isMenuOpen(slot: number): boolean { return this.weaponMenuSlots.has(slot); }

    /** The other players' menu has no knives: only the host can get a custom knife. */
    private isGuestMenu(slot: number): boolean { return slot !== HOST_SLOT; }

    openMenu(slot: number = HOST_SLOT) {
        if (this.weaponMenuSlots.has(slot)) return;
        if (slot === HOST_SLOT && !Menus.requestOpen("weaponMenu")) return;
        this.weaponMenuSlots.add(slot);
        this.showMenu(slot, true);
    }

    closeMenu(slot: number = HOST_SLOT) {
        if (this.weaponMenuSlots.delete(slot)) this.showMenu(slot, false);
    }

    toggleMenu(slot: number = HOST_SLOT) {
        if (this.weaponMenuSlots.has(slot)) this.closeMenu(slot); else this.openMenu(slot);
    }

    /** The window and the mouse cursor (input capture) for one player. */
    private showMenu(slot: number, open: boolean) {
        const layout = hudLayouts.getLayout();
        if (layout) {
            layout.SetHasClassForPlayer(slot, "pu_weapon_menu", "Hidden", !open);
            if (open) layout.SetHasClassForPlayer(slot, "pu_weapon_menu", "NoKnives", this.isGuestMenu(slot));
            layout.SetInputCaptureEnabled(slot, open);
            if (open) this.refreshMenu(slot);
        }
        if (slot === HOST_SLOT) {
            hudLayouts.refreshHints();
            toolbar.refreshSelection();
        }
        Sounds.play("click", slot);
    }

    refreshOpenMenus() { for (const slot of this.weaponMenuSlots) this.refreshMenu(slot); }

    onDisconnect(slot: number) {
        this.weaponMenuSlots.delete(slot);
        this.lastLoadouts.delete(slot);
    }

    /** One player's weapon menu: owned and in-hand tiles, armor and kit. */
    refreshMenu(slot: number = HOST_SLOT) {
        if (!this.weaponMenuSlots.has(slot)) return;
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        const pawn = Instance.GetPlayerController(slot)?.GetPlayerPawn();
        if (!players.isValidEnt(pawn)) return;
        const activeName = this.dataName(pawn.GetActiveWeapon());
        for (const key of this.isGuestMenu(slot) ? WEAPON_MENU_ITEMS : Weapons.MENU_TILE_KEYS) {
            const tileId = `pu_weapon_menu_${key}`;
            const owned = key === "item_defuser" ? pawn.HasDefuser() : this.findMenuItem(pawn, key) !== null;
            hudLayouts.setCachedPlayerClass(layout, slot, tileId, "Equipped", owned);
            hudLayouts.setCachedPlayerClass(layout, slot, tileId, "Active",   key === activeName);
        }
        // Armor tile: icon, dots and name follow the state; gold ("Equipped") while any armor is worn.
        const armor = this.getArmorState(pawn);
        for (const state of Weapons.ARMOR_STATES) {
            hudLayouts.setCachedPlayerClass(layout, slot, "pu_weapon_menu_armor_cycle", Weapons.ARMOR_STATE_CLASS[state], armor === state);
            hudLayouts.setCachedPlayerClass(layout, slot, `pu_weapon_menu_armor_dot_${state}`, "Active", armor === state);
        }
        hudLayouts.setCachedPlayerClass(layout, slot, "pu_weapon_menu_armor_cycle", "Equipped", armor !== "none");
        hudLayouts.setCachedPlayerText(layout, slot, "pu_weapon_menu_armor_cycle", "armor_name", Weapons.ARMOR_STATE_NAME[armor]);
    }

    /** Destroys the weapon; if it was in hand, the next one (rifle, pistol, knife) is taken out. */
    private removeWeapon(pawn: CSPlayerPawn, weapon: CSWeaponBase) {
        const wasActive = pawn.GetActiveWeapon() === weapon;
        pawn.DestroyWeapon(weapon);
        if (!wasActive) return;
        const next = [CSGearSlot.RIFLE, CSGearSlot.PISTOL, CSGearSlot.KNIFE]
            .map(gearSlot => pawn.FindWeaponBySlot(gearSlot))
            .find(w => w !== weapon && players.isValidEnt(w));
        this.switchTo(pawn, next);
    }

    /** A tile clicked by the player in `slot`, for that player's own pawn: an owned item is taken away, else given. */
    handleMenuClick(itemKey: string, slot: number = HOST_SLOT) {
        const pawn = Instance.GetPlayerController(slot)?.GetPlayerPawn();
        if (!players.isValidEnt(pawn)) return;
        if (itemKey === "armor_cycle") {
            const next = Weapons.ARMOR_STATES[MathUtil.cycleIndex(Weapons.ARMOR_STATES.indexOf(this.getArmorState(pawn)), 1, Weapons.ARMOR_STATES.length)];
            this.setArmorState(pawn, next);
            Feedback.toPlayer(slot, `> Armor: ${Weapons.ARMOR_STATE_NAME[next]}.`, "click");
        } else if (itemKey === "item_defuser") {
            const has = !pawn.HasDefuser();
            pawn.SetHasDefuser(has);
            Feedback.toPlayer(slot, `> Defuse kit: ${TextUtil.onOff(has)}.`, "click");
        } else {
            if (this.isGuestMenu(slot) && Weapons.KNIFE_KEY_SET.has(itemKey)) return;
            const owned = this.findMenuItem(pawn, itemKey);
            if (owned) {
                this.removeWeapon(pawn, owned);
                Feedback.toPlayer(slot, `> Removed ${itemKey}.`, "click");
            } else {
                const ok = this.equip(pawn, itemKey, { exactKnife: true });
                Feedback.toPlayer(slot, ok ? `> Gave ${itemKey}.` : `Failed to give ${itemKey}.`, ok ? "click" : "error");
            }
        }
        this.refreshMenu(slot);
    }
}

/**
 * What a layout entity was told: it keeps every panel id, class name and panel/class pair it was ever sent until it goes,
 * and takes only so many ("The maximum number of panel ids / class names has been reached"; too many pairs: the game
 * crashed packing it). Counted always, so the numbers are whole whenever debug mode is turned on; logged in debug mode
 * while they change.
 */
class HudBooks {
    /** Logged at most this often. */
    private static readonly LOG_SECONDS = 5;
    private readonly panels = new Set<string>();
    private readonly names = new Set<string>();
    private readonly variables = new Set<string>();
    private readonly pairs = new Set<string>();
    /** Per-player overrides: "slot|panel|class". */
    private readonly playerPairs = new Set<string>();
    private logged = "";
    private loggedAt = -Infinity;

    /** `label`: the layout's in the log. */
    constructor(private readonly label: string) {}

    /** A class call; `slot`: a per-player override. */
    noteClass(panelId: string, cls: string, slot?: number) {
        this.panels.add(panelId);
        this.names.add(cls);
        if (slot === undefined) this.pairs.add(`${panelId}|${cls}`);
        else this.playerPairs.add(`${slot}|${panelId}|${cls}`);
    }

    noteVariable(panelId: string, varName: string) {
        this.panels.add(panelId);
        this.variables.add(varName);
    }

    /** A new layout entity starts with nothing. */
    reset() {
        for (const set of [this.panels, this.names, this.variables, this.pairs, this.playerPairs]) set.clear();
        this.logged = "";
    }

    /** Debug mode: the counts, every LOG_SECONDS while they change. */
    update(now: number) {
        if (!SETTINGS.debugmode.value || now - this.loggedAt < HudBooks.LOG_SECONDS) return;
        const text = `${this.panels.size} panel ids, ${this.names.size} class names, `
            + `${this.variables.size} variable names, ${this.pairs.size} panel/class pairs, ${this.playerPairs.size} per-player pairs`;
        if (text === this.logged) return;
        ConsoleUtil.debug(`[${this.label}] ${text}`);
        this.logged = text;
        this.loggedAt = now;
    }
}

/**
 * One of our custom_hud_layout entities, by name: looked up again every LOOKUP_SECONDS, created from its file, removed. It
 * is given out wrapped: its class and variable calls are noted in its books on the way. `onNew`: a new entity shows its
 * file's state, so everything has to be sent again.
 */
class LayoutEntity {
    private static readonly LOOKUP_SECONDS = 1.0;
    readonly books: HudBooks;
    private entity: HudLayout | null = null;
    private counted: HudLayout | null = null;
    private lookedUpAt = -Infinity;
    /** Created, not found yet: not created again meanwhile. */
    private creating = false;

    constructor(private readonly name: string, private readonly path: string, private readonly onNew: () => void) {
        this.books = new HudBooks(name);
    }

    get(): HudLayout | null {
        const now = Instance.GetGameTime();
        if (players.isValidEnt(this.entity) && now - this.lookedUpAt < LayoutEntity.LOOKUP_SECONDS) return this.counted;
        const entity = (EntityUtil.findByName(this.name) as HudLayout | undefined) ?? null;
        if (entity !== this.entity) this.adopt(entity);
        this.lookedUpAt = now;
        return this.counted;
    }

    /** Whether `entity` (a click's layout) is this one: get gives it wrapped. */
    is(entity: Entity): boolean {
        this.get();
        return entity === this.entity;
    }

    /** Created, unless it is there or on its way. */
    create() {
        if (this.creating || EntityUtil.findByName(this.name)) return;
        Console.ServerCommand(`ent_create custom_hud_layout { targetname "${this.name}" layout "${this.path}" }`);
        this.adopt(null);
        this.creating = true;
    }

    /** False while it is on its way: it can't be found yet, so not killed either. */
    remove(): boolean {
        if (this.creating && !this.get()) return false;
        if (!this.entity) return true;
        EntityUtil.killByName(this.name);
        this.adopt(null);
        return true;
    }

    private adopt(entity: HudLayout | null) {
        if (entity) this.creating = false;
        this.entity = entity;
        this.counted = entity && this.counting(entity);
        this.books.reset();
        this.onNew();
    }

    /** The layout with its class and variable calls noted in the books (everything else goes straight to it). */
    private counting(layout: HudLayout): HudLayout {
        const books = this.books;
        const calls: Partial<HudLayout> = {
            SetHasClass: (...args: Parameters<HudLayout["SetHasClass"]>) => {
                books.noteClass(args[0], args[1]);
                layout.SetHasClass(...args);
            },
            SetHasClassForPlayer: (...args: Parameters<HudLayout["SetHasClassForPlayer"]>) => {
                books.noteClass(args[1], args[2], args[0]);
                layout.SetHasClassForPlayer(...args);
            },
            SetDialogVariableString: (...args: Parameters<HudLayout["SetDialogVariableString"]>) => {
                books.noteVariable(args[0], args[1]);
                layout.SetDialogVariableString(...args);
            },
            SetDialogVariableStringForPlayer: (...args: Parameters<HudLayout["SetDialogVariableStringForPlayer"]>) => {
                books.noteVariable(args[1], args[2]);
                layout.SetDialogVariableStringForPlayer(...args);
            },
        };
        return new Proxy(layout, {
            get(target, prop) {
                if (typeof prop === "string" && prop in calls) return calls[prop as keyof typeof calls];
                const value = Reflect.get(target, prop, target);
                return typeof value === "function" ? value.bind(target) : value;
            },
        });
    }
}

/** The custom HUD layout entity: panel classes and dialog variables (only changes are sent), hint boxes, menu panels. */
class HudLayouts {
    /** The welcome banner stays this long. */
    private static readonly WELCOME_TEXT_TICKS = 256;
    private static readonly LAYOUT_NAME = "pu_layout";
    private static readonly LAYOUT_PATH = "cfg/practiceutils/practiceutils.vxml_c";
    private readonly main = new LayoutEntity(HudLayouts.LAYOUT_NAME, HudLayouts.LAYOUT_PATH, () => this.forgetSent());
    /** EXPORT TO CSAFAP's photos: the HUD hidden for the host (the strafe graph's layout too). */
    private photo = false;
    /** What was last sent per panel class / dialog variable. */
    private uiCache = new Map<string, string | boolean | number>();

    /** The game's hint box with `msg` (lines centred), for the host. */
    showHint(name: string, msg: string) {
        const lines = msg.split("\n");
        const maxLen = Math.max(...lines.map(line => line.length));
        const centred = lines.map(line => {
            const pad = maxLen - line.length;
            return " ".repeat(Math.floor(pad / 2)) + line + " ".repeat(pad - Math.floor(pad / 2));
        }).join("\n");
        // Inside a quoted console argument a `"` would end it early.
        const text = centred.replace(/"/g, "'").replace(/ /g, NBSP).replace(/\n/g, " ");
        EntityUtil.killByName(name);
        Console.ServerCommand(EntityUtil.hudHintCommand(name, text));
        scheduler.waitForTicks(5).then(() => {
            EntityUtil.fireByName(name, "ShowHudHint", { activator: players.getHostPawn() ?? undefined });
        });
    }

    closeHint(name: string) {
        EntityUtil.fireByName(name, "HideHudHint");
        EntityUtil.fireByName(name, "Kill", { delay: 1 });
    }

    showWelcomeText(slot: number) {
        const layout = this.getLayout();
        if (!layout) return;
        layout.SetHasClassForPlayer(slot, "pu_welcome", "Show", true);
        scheduler.waitForTicks(HudLayouts.WELCOME_TEXT_TICKS).then(() => this.getLayout()?.SetHasClassForPlayer(slot, "pu_welcome", "Show", false));
    }

    private sendIfChanged(key: string, value: string | boolean, send: () => void) {
        if (this.uiCache.get(key) === value) return;
        send();
        this.uiCache.set(key, value);
    }

    setCachedText(layout: HudLayout, panelId: string, varName: string, text: string) {
        this.sendIfChanged(`${panelId}|${varName}`, text, () => layout.SetDialogVariableString(panelId, varName, text));
    }

    setCachedClass(layout: HudLayout, panelId: string, cls: string, on: boolean) {
        this.sendIfChanged(`${panelId}|.${cls}`, on, () => layout.SetHasClass(panelId, cls, on));
    }

    /** One class out of a group (a grenade, an icon) instead of the one before; null: none. */
    setCachedOneOf(layout: HudLayout, panelId: string, group: string, cls: string | null) {
        const key = `${panelId}|=${group}`;
        const old = this.uiCache.get(key);
        if (old === (cls ?? "")) return;
        if (typeof old === "string" && old) layout.SetHasClass(panelId, old, false);
        if (cls) layout.SetHasClass(panelId, cls, true);
        this.uiCache.set(key, cls ?? "");
    }

    /** A number as on/off flags `${prefix}0..`, a class each: a layout keeps every panel/class pair it was ever sent. */
    setCachedFlags(layout: HudLayout, panelId: string, prefix: string, code: number) {
        this.sendFlags(`${panelId}|#${prefix}`, code, (bit, on) => layout.SetHasClass(panelId, `${prefix}${bit}`, on));
    }

    setCachedHostFlags(layout: HudLayout, panelId: string, prefix: string, code: number) {
        this.sendFlags(`${HOST_SLOT}|${panelId}|#${prefix}`, code, (bit, on) => layout.SetHasClassForPlayer(HOST_SLOT, panelId, `${prefix}${bit}`, on));
    }

    private sendFlags(key: string, code: number, send: (bit: number, on: boolean) => void) {
        const old = (this.uiCache.get(key) as number | undefined) ?? 0;
        for (let bit = 0, diff = old ^ code; diff; bit++, diff >>= 1) if (diff & 1) send(bit, ((code >> bit) & 1) === 1);
        this.uiCache.set(key, code);
    }

    /** A PuPct width, 0..100 %: its Gray code's flags PuPct--b0..6. */
    setCachedPct(layout: HudLayout, panelId: string, percent: number) {
        this.setCachedFlags(layout, panelId, "PuPct--b", MathUtil.grayCode(percent));
    }

    setCachedPlayerText(layout: HudLayout, slot: number, panelId: string, varName: string, text: string) {
        this.sendIfChanged(`${slot}|${panelId}|${varName}`, text, () => layout.SetDialogVariableStringForPlayer(slot, panelId, varName, text));
    }

    setCachedPlayerClass(layout: HudLayout, slot: number, panelId: string, cls: string, on: boolean) {
        this.sendIfChanged(`${slot}|${panelId}|.${cls}`, on, () => layout.SetHasClassForPlayer(slot, panelId, cls, on));
    }

    setCachedHostText(layout: HudLayout, panelId: string, varName: string, text: string) { this.setCachedPlayerText(layout, HOST_SLOT, panelId, varName, text); }

    setCachedHostClass(layout: HudLayout, panelId: string, cls: string, on: boolean) { this.setCachedPlayerClass(layout, HOST_SLOT, panelId, cls, on); }

    /** A class for the host only; null: no override kept (everybody's value). */
    setCachedHostOverride(layout: HudLayout, panelId: string, cls: string, on: boolean | null) {
        this.sendIfChanged(`${HOST_SLOT}|${panelId}|!${cls}`, on ?? "", () => {
            if (on === null) layout.SetHasClassForPlayer(HOST_SLOT, panelId, cls);
            else layout.SetHasClassForPlayer(HOST_SLOT, panelId, cls, on);
        });
    }

    /** A player left: what was sent to its slot doesn't hold for the next player there. */
    forgetPlayer(slot: number) {
        for (const key of [...this.uiCache.keys()]) if (key.startsWith(`${slot}|`)) this.uiCache.delete(key);
    }

    getLayout(): HudLayout | null { return this.main.get(); }

    /** Whether `entity` (a click's layout) is the layout. */
    isLayout(entity: Entity): boolean { return this.main.is(entity); }

    ensureLayout() { this.main.create(); }

    /** Shutdown: the HUD goes. */
    removeLayout() { this.main.remove(); }

    /** Debug mode: what the layout was told. */
    logBooks(now: number) { this.main.books.update(now); }

    get photoHidden(): boolean { return this.photo; }

    setPhotoHidden(on: boolean) {
        this.photo = on;
        this.setHostClass("pu_hud", "PhotoHidden", on);
    }

    /** A new layout entity starts from the layout's own state: everything is sent again. */
    private forgetSent() {
        this.uiCache.clear();
        hudFeed.invalidate();
    }

    setClass(panelId: string, cls: string, on: boolean) {
        this.getLayout()?.SetHasClass(panelId, cls, on);
    }

    /** For the host only: the menus and the overlay are the host's; the others keep the layout's own state ("closed"). */
    setHostClass(panelId: string, cls: string, on: boolean) {
        this.getLayout()?.SetHasClassForPlayer(HOST_SLOT, panelId, cls, on);
    }

    /**
     * Shows or hides one of the host's bottom menus, refreshes the hint line and clicks. `reopen` (the toolbar after a
     * close) runs before the hint line refresh, so the menu navigation isn't switched off and on within the tick.
     */
    setMenuPanel(panelId: string, active: boolean, { click = true, reopen }: { click?: boolean, reopen?: () => void } = {}) {
        this.setHostClass(panelId, "Active", active);
        reopen?.();
        this.refreshHints();
        if (click) Sounds.play("click");
    }

    /** Exactly one of the rows `${rowPrefix}0..N-1` is "Focused". */
    setFocusedRow(layout: HudLayout, rowPrefix: string, rowCount: number, focusedRow: number) {
        for (let row = 0; row < rowCount; row++) layout.SetHasClass(`${rowPrefix}${row}`, "Focused", focusedRow === row);
    }

    flash(elementId: string, ticks: number) {
        const layout = this.getLayout();
        if (!layout) return;
        layout.SetHasClass(elementId, "Activated", true);
        scheduler.waitForTicks(ticks).then(() => this.getLayout()?.SetHasClass(elementId, "Activated", false));
    }

    /**
     * The hint lines and the menu navigation. Hints with a key are the host's ("pu_hint_host"); everybody gets the others
     * on "pu_hint", which is also the line the spectators' own hint replaces.
     */
    refreshHints() {
        const layout = this.getLayout();
        if (!layout) return;
        const menuCoversHint = Menus.isOpen("settings");
        this.setCachedHostClass(layout, "pu_hint", "Hidden", menuCoversHint);
        this.setCachedHostClass(layout, "pu_hint_host", "Hidden", menuCoversHint || Menus.isActive("spectating"));
        this.setCachedText(layout, "pu_hint", "hint_text", Menus.publicHint());
        this.setCachedHostText(layout, "pu_hint_host", "hint_text", Menus.hostHint());
        menuInput.updateNav();
    }

    /** A panel for the host with the mouse cursor while it shows (the settings window). */
    setOverlay(panelId: string, open: boolean, { before, after }: { before?: () => void, after?: () => void } = {}) {
        const layout = this.getLayout();
        if (!layout) return;
        if (open) before?.();
        layout.SetHasClassForPlayer(HOST_SLOT, panelId, "Hidden", !open);
        layout.SetInputCaptureEnabled(HOST_SLOT, open);
        if (open) after?.();
        this.refreshHints();
        Sounds.play("click");
    }
}

/** The message feed on the left (damage, flash, spotted, air time ...) and its history for the FEED page. */
class HudFeed {
    /** Parts per line (the layout has a label each); the one that can be a weapon icon instead. */
    private static readonly MAX_PARTS = 6;
    private static readonly ICON_SLOT = 4;
    /** The row's class per message type (its type icon). */
    private static readonly TYPE_CLASSES: Record<string, string> = {
        damage: "PuMessage--damage", spotted: "PuMessage--spotted", flash_hit: "PuMessage--flashHit",
        smoke: "PuMessage--smoke", flash: "PuMessage--flash", he: "PuMessage--he", molotov: "PuMessage--molotov", decoy: "PuMessage--decoy",
    };
    /** Messages on screen at most. */
    private static readonly MAX_MESSAGES = 20;
    /** Expired messages are looked for this often. */
    private static readonly EXPIRY_CHECK_SECONDS = 0.5;
    /** Messages the settings window's FEED page keeps. */
    private static readonly MAX_HISTORY = 200;
    /** A message added up within this many seconds of the last one with the same key is the same message. */
    private static readonly ADD_UP_SECONDS = 0.5;

    /** The replay time new messages are stamped with (null: no replay running). */
    activeReplayTime: number | null = null;
    /** The last MAX_HISTORY messages, oldest first. A message that is added up or replaced changes here too. */
    history: HudMessage[] = [];
    /** Goes up whenever `history` or one of its messages changes. */
    historyVersion = 0;
    /** The messages on screen, oldest first. */
    private messages: HudMessage[] = [];
    private nextMessageId = 0;
    /** The feed needs drawing. */
    private dirty = false;
    private lastExpiryCheckTime = 0;

    getWeaponIconClass(weapon: CSWeaponBase | null | undefined, inflictor: Entity | null | undefined): string {
        const weaponName = weapons.dataName(weapon) ?? "";
        if (weaponName.startsWith("weapon_")) return TextUtil.weaponIconClass(weaponName);
        if (players.isValidEnt(inflictor)) {
            const cls = inflictor.GetClassName();
            if (cls === "molotov_projectile" || cls === "incgrenade_projectile" || cls === "inferno") return "PuIcon--inferno";
            if (cls === "hegrenade_projectile") return "PuIcon--explosion";
            if (cls.includes("taser") || cls.includes("shock") || cls.includes("lightning")) return "PuIcon--taser";
            if (cls.includes("c4") || cls.includes("bomb")) return "PuIcon--explosion";
        }
        return "PuIcon--fall";
    }

    /** Everything is drawn again (a new layout entity starts from the layout's own state). */
    invalidate() { this.dirty = true; }

    private lastIndexWhere(test: (m: HudMessage) => boolean): number {
        for (let i = this.messages.length - 1; i >= 0; i--) if (test(this.messages[i])) return i;
        return -1;
    }

    /** The message at `i` gets new parts (replaced or added up) and counts as new again. */
    private updateMessage(i: number, parts: HudPart[], now: number, replayTime: number | null) {
        const m = this.messages[i];
        m.parts = parts;
        m.time = now;
        m.replayTime = replayTime;
        this.dirty = true;
        this.historyVersion++;
    }

    /**
     * `replaceKey`: replaces the last message with that key. `agg`: within ADD_UP_SECONDS of the last message of this type
     * and key, part `accum`'s number is added to it instead of a new message.
     */
    add(parts: string | HudPart[], type: string, agg?: { key: string, accum?: number | null } | null, replaceKey?: string) {
        if (typeof parts === "string") parts = [[parts, "default"]];
        const now = Instance.GetGameTime();
        const replayTime = this.activeReplayTime;
        if (replaceKey) {
            const i = this.lastIndexWhere(m => m.replaceKey === replaceKey);
            if (i !== -1) { this.updateMessage(i, parts, now, replayTime); return; }
        }
        const accum = agg?.accum;
        if (agg?.key && accum != null) {
            const i = this.lastIndexWhere(m => m.type === type && m.aggKey === agg.key);
            const m = this.messages[i];
            if (m && now - m.time < HudFeed.ADD_UP_SECONDS) {
                const value = (part: HudPart | undefined) => parseInt(part?.[0] || "0", 10) || 0;
                const added = m.parts.slice();
                added[accum] = [`${value(m.parts[accum]) + value(parts[accum])} `, parts[accum][1]];
                this.updateMessage(i, added, now, replayTime);
                return;
            }
        }
        const msg: HudMessage = { parts, type, time: now, replayTime, id: ++this.nextMessageId, aggKey: agg?.key || null, replaceKey: replaceKey || null };
        this.messages.push(msg);
        if (this.messages.length > HudFeed.MAX_MESSAGES) this.messages.shift();
        this.history.push(msg);
        if (this.history.length > HudFeed.MAX_HISTORY) this.history.shift();
        this.historyVersion++;
        this.dirty = true;
    }

    /** FEED's CLEAR: forgets the history (the messages on screen stay until their lifetime ends). */
    clearHistory() {
        this.history = [];
        this.historyVersion++;
    }

    /** A message as plain text (FEED's DUMP TO CONSOLE): an icon becomes its name (PuIcon--ak47 -> Ak47). */
    static plainText(m: HudMessage): string {
        const iconName = (cls: string) => cls.replace(/^PuIcon--/, "").replace(/^./, c => c.toUpperCase());
        const text = m.parts.map(p => p[2] ? ` ${iconName(p[2])} ` : (p[0] ?? "")).join("").replace(/\s+/g, " ").trim();
        return m.replayTime !== null ? `${m.replayTime.toFixed(2)}s ${text}` : text;
    }

    /** Without a known thrower (a replayed or rethrown grenade) the "[Thrown by ...]" part is left out. */
    reportGrenadeAirTime(className: string | null | undefined, spawnTime: number, ownerName: string | null, now: number) {
        const parts: HudPart[] = [["Air Time: ", "default"], [`${(now - spawnTime).toFixed(2)}s `, "yellow"]];
        if (ownerName) parts.push([`[Thrown by ${ownerName}]`, "grey"]);
        this.add(parts, GrenadeCatalog.iconTypeOf(className));
    }

    /** Row `i` from the top shows the `i`-th newest message. */
    private renderRow(layout: HudLayout, i: number) {
        const H = hudLayouts;
        const m = this.messages[this.messages.length - 1 - i];
        const rowId = `pu_message_row_${i}`;
        H.setCachedClass(layout, rowId, "Visible", !!m);
        H.setCachedClass(layout, rowId, "HasTime", m?.replayTime != null);
        if (m?.replayTime != null) H.setCachedText(layout, rowId, "message_time", `${m.replayTime.toFixed(2)}s`);
        HudFeed.renderLine(layout, m, rowId, `pu_message_img_${i}`, p => `message_part_${p}`);
    }

    /**
     * A message line, in the feed or on the settings window's FEED page. The row holds its parts' state, so they need no
     * ids (the layout takes only so many): its type (its icon), each part shown (HasPart<N>), its color
     * (PuMessage--part<N><Color>, none: default) and its text (dialog variable `partVariable(p)`); in the icon slot a
     * weapon icon instead (`imgId`).
     */
    static renderLine(layout: HudLayout, m: HudMessage | undefined, rowId: string, imgId: string, partVariable: (p: number) => string) {
        const H = hudLayouts;
        H.setCachedOneOf(layout, rowId, "type", m ? HudFeed.TYPE_CLASSES[m.type] ?? null : null);
        for (let p = 0; p < HudFeed.MAX_PARTS; p++) {
            const part = m?.parts[p];
            const icon = p === HudFeed.ICON_SLOT && part?.[2] ? part[2] : null;
            const text = !icon && part?.[0] ? part[0] : null;
            if (p === HudFeed.ICON_SLOT) {
                H.setCachedClass(layout, imgId, "Visible", icon !== null);
                H.setCachedOneOf(layout, imgId, "icon", icon);
                H.setCachedOneOf(layout, imgId, "size", icon ? TextUtil.weaponIconSize(icon) : null);
            }
            H.setCachedClass(layout, rowId, `HasPart${p}`, text !== null);
            if (text === null) continue;
            const color = part?.[1] || "default";
            H.setCachedText(layout, rowId, partVariable(p), text);
            const cls = color === "default" ? null : `PuMessage--part${p}${color[0].toUpperCase()}${color.slice(1)}`;
            H.setCachedOneOf(layout, rowId, `color${p}`, cls);
        }
    }

    /** Every tick: messages past their lifetime go (checked every EXPIRY_CHECK_SECONDS), and a change is drawn. */
    update() {
        const now = Instance.GetGameTime();
        if (now - this.lastExpiryCheckTime >= HudFeed.EXPIRY_CHECK_SECONDS) {
            this.lastExpiryCheckTime = now;
            const count = this.messages.length;
            this.messages = this.messages.filter(m => now - m.time < SETTINGS.message_lifetime.value);
            if (this.messages.length !== count) this.dirty = true;
        }
        if (!this.dirty) return;
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        this.dirty = false;
        for (let i = 0; i < HudFeed.MAX_MESSAGES; i++) this.renderRow(layout, i);
    }
}

/** MENDING: armor that took damage goes back to 100 at once (players and bots). */
class ArmorMending {
    onDamage(pawn: CSPlayerPawn | null | undefined) {
        if (!SETTINGS.mending.value || !players.isValidEnt(pawn)) return;
        const armor = pawn.GetArmor();
        if (armor > 0 && armor < 100) pawn.SetArmor(100);
    }
}

/** Floating damage numbers in the world: they rise for LIFESPAN_SECONDS, then go. */
class FloatingTexts {
    private static readonly LIFESPAN_SECONDS = 1.1;
    private static readonly RISE = 55;
    private static readonly HEIGHT_STANDING = 64;
    private static readonly HEIGHT_DUCKING = 48;
    private counter = 0;
    private texts: FloatingText[] = [];

    clear() {
        for (const text of this.texts) EntityUtil.killByName(text.name);
        this.texts = [];
    }

    spawnDamage(position: Vec3, damageAmount: number, isDucking: boolean = false) {
        const name = `pu_float_dmg_${++this.counter}`;
        const height = isDucking ? FloatingTexts.HEIGHT_DUCKING : FloatingTexts.HEIGHT_STANDING;
        const x = position.x + (Math.random() * 20 - 10);
        const y = position.y + (Math.random() * 20 - 10);
        const z = position.z + height + Math.random() * 8;
        Console.ServerCommand(`ent_create point_worldtext { targetname "${name}" message "${NBSP}${NBSP}${Math.floor(damageAmount)}${NBSP}" ` +
            `origin "${x} ${y} ${z}" color "${DAMAGE_COLORS[SETTINGS.floating_damage_color.value].rgb} 255" font_size 80 ` +
            `world_units_per_pixel 0.125 justify_horizontal 1 justify_vertical 1 reorient_mode 1 enabled 1 fullbright 1 ` +
            `spawnflags 1 angles "0 0 90" }`);
        this.texts.push({ name, startTime: Instance.GetGameTime(), startX: x, startY: y, startZ: z });
    }

    update() {
        if (this.texts.length === 0) return;
        const now = Instance.GetGameTime();
        this.texts = this.texts.filter(text => {
            const elapsed = now - text.startTime;
            if (elapsed >= FloatingTexts.LIFESPAN_SECONDS) {
                EntityUtil.killByName(text.name);
                return false;
            }
            const z = text.startZ + elapsed / FloatingTexts.LIFESPAN_SECONDS * FloatingTexts.RISE;
            EntityUtil.fireByName(text.name, "SetAbsOrigin", { value: `${text.startX} ${text.startY} ${z}` });
            return true;
        });
    }
}

/** Brute-force grenade lineup scanner: zones, scan queue, physics stepping and results. */
class LineupScanner {
    /** The scan's hint line ("Found n lineups") and the one after a scan without any. */
    static readonly HINT_NAME = "pu_scan_hint";
    static readonly EMPTY_HINT_NAME = "pu_scan_empty_hint";
    /** "No lineups found" stays this long. */
    private static readonly EMPTY_HINT_TICKS = 120;
    /** After a scan the sound comes back this much later (its grenades' sounds are stopped first). */
    private static readonly SOUND_STOP_DELAY_TICKS = 32;
    /** The scan's hint line is shown again this often (the game's hints fade). */
    private static readonly HINT_REFRESH_TICKS = 30;
    /** The game's grenade speed out of the hand by click (u/s) and its jump values: a matching reference throw's own win. */
    private static readonly THROW_SPEED_LEFT = 675.0;
    private static readonly THROW_SPEED_RIGHT = 202.5;
    private static readonly THROW_SPEED_BOTH = 438.75;
    private static readonly JUMP_HEIGHT = 25.90625;
    private static readonly JUMP_HEIGHT_DUCK = 26.21875;
    private static readonly JUMP_VEL_Z = 273.48783;
    private static readonly JUMP_VEL_Z_DUCK = 277.39408;
    private static readonly JUMP_FORWARD_OFFSET = 2.89310;
    private static readonly JUMP_FORWARD_VEL = 37.5;
    /** A thrown grenade spawns this far in front of the eye. */
    private static readonly ARM_REACH = 16.0;
    /** A scan grenade still flying after this long (game seconds) is checked where it is; after this many ticks it is dropped. */
    private static readonly MAX_GRENADE_SECONDS = 15.0;
    private static readonly MAX_GRENADE_TICKS = 800;
    /** The start of the scan grenades' names: real grenades are told apart by it. */
    static readonly SIM_PREFIX = "pu_scan_grenade_";
    private static readonly ZONE_REDRAW_TICKS = 8;

    /** The target zones (MAX_ZONES; empty until drawn in LINEUP > TARGET). */
    zones: Zone[] = LineupScanner.emptyZones();
    /** The last scan's lineups, quickest first. */
    lineups: Lineup[] = [];
    /** Where the host stood for the reference throw: every lineup is thrown from there. */
    origin: Vec3 | null = null;
    /** The scan setup is open: the host's next grenade is the reference throw. */
    isWaitingForReference = false;
    /** The scan setup's values: angles from -range to +range around the aim, `angleStep` apart (degrees). */
    yawRange = 5;
    pitchRange = 5;
    angleStep = 0.2;
    /** The reference throw's type (THROW_TYPE_RE) and click; the scan throws like it. */
    throwType = "stand";
    throwClick = "left";
    isScanning = false;
    private scanQueue: ScanNode[] = [];
    private activeProjectiles: ActiveProjectile[] = [];
    private totalScanAngles = 0;
    private scanStartRealMs = 0;
    /** The scan setup had hidden the toolbar: it comes back after the scan. */
    private hidToolbar = false;
    /** [INSPECT] during a scan: its grenades are invisible. */
    private hideGrenades = false;
    /** The progress panel's last values (it is only updated on change), and ticks to the next hint refresh. */
    private shownFound = -1;
    private shownSecond = -1;
    private hintTicks = 0;
    /** The reference grenade's projectile class: the scan throws that grenade. */
    private scannedGrenadeClass = "smokegrenade_projectile";
    /** The scan's grenade type, and its fuse if it can go off in mid-air. */
    private scanType: GrenadeType = CSGrenadeType.SMOKE;
    private scanFuseTicks: number | undefined;
    private scanTicksElapsed = 0;
    private scanEyePos: Vec3 | null = null;
    /** Players and settings before the scan (it kicks the bots and moves the host): put back after it. */
    private scanPreState: ScanPreState | null = null;
    /** What the reference throw measured (null: use the built-in values). */
    private refThrow: RefThrow = LineupScanner.emptyRefThrow();
    /** Grenades already there before the reference throw, and any thrown since by others. */
    private knownProjectiles = new Set<Entity>();
    /** The PIP preview and the grenade trails are off: from letting go of the reference throw to the end of its scan. */
    gameVisualsOff = false;

    private static emptyZones(): Zone[] { return Array.from({ length: MAX_ZONES }, () => ({ points: [], min: null, max: null })); }

    private static emptyRefThrow(): RefThrow {
        return { eyeZ: null, jumpVelZ: null, posOffset: null, fwdVel: null, worldPosX: null, worldPosY: null, worldVelX: null, worldVelY: null, throwType: null, throwClick: null };
    }

    private static armSpeedOf(click: string): number {
        return click === "right" ? LineupScanner.THROW_SPEED_RIGHT : click === "middle" ? LineupScanner.THROW_SPEED_BOTH : LineupScanner.THROW_SPEED_LEFT;
    }

    private static moveDirToYawOffset(moveDir: string): number {
        switch (moveDir) {
            case "wa": case "aw": return   45;
            case "wd": case "dw": return  -45;
            case "sa": case "as": return  135;
            case "sd": case "ds": return -135;
            case "a":             return   90;
            case "s":             return  180;
            case "d":             return  -90;
            default:              return    0;
        }
    }

    /** Angles from -`range` to +`range` around the aim, `step` apart: how many (the menu shows the same count). */
    static angleSteps(range: number, step: number): number { return Math.floor(2 * range / step + 1e-6) + 1; }

    /**
     * What doesn't depend on the aim, once per scan (`buildThrow` does the per-angle math). Values measured by a matching
     * reference throw win over the built-in ones.
     */
    private createThrowParams(eyePos: Vec3): ThrowParams {
        const info = ThrowTracker.parseThrowType(this.throwType);
        const isJump = info.isJump;
        const isDuck = info.isDuck;
        const isMoving = info.moveDir !== "" && isJump;
        const ref = this.refThrow;
        const refMatches = ref.eyeZ !== null && ref.throwType === this.throwType && ref.throwClick === this.throwClick;
        const useRefMoving = refMatches && isMoving;
        const useRefStanding = refMatches && !isMoving;
        let spawnEyeZ: number;
        if (refMatches) {
            spawnEyeZ = ref.eyeZ!;
        } else {
            const viewOffsetZ = this.throwClick === "middle" ? -6.0 : this.throwClick === "right" ? -12.0 : 0;
            spawnEyeZ = eyePos.z + viewOffsetZ + (isJump ? (isDuck ? LineupScanner.JUMP_HEIGHT_DUCK : LineupScanner.JUMP_HEIGHT) : 0);
        }
        const defaultJumpVelZ = isDuck ? LineupScanner.JUMP_VEL_Z_DUCK : LineupScanner.JUMP_VEL_Z;
        return {
            eyePos,
            spawnEyeZ,
            armSpeed: LineupScanner.armSpeedOf(this.throwClick),
            isMoving,
            moveYawOffset: LineupScanner.moveDirToYawOffset(info.moveDir),
            posOffset: useRefMoving && ref.posOffset !== null ? ref.posOffset : isMoving ? LineupScanner.JUMP_FORWARD_OFFSET : 0,
            forwardVel: useRefMoving && ref.fwdVel !== null ? ref.fwdVel : isMoving ? LineupScanner.JUMP_FORWARD_VEL : 0,
            worldPosX: useRefStanding && ref.worldPosX !== null ? ref.worldPosX : 0,
            worldPosY: useRefStanding && ref.worldPosY !== null ? ref.worldPosY : 0,
            worldVelX: useRefStanding && ref.worldVelX !== null ? ref.worldVelX : 0,
            worldVelY: useRefStanding && ref.worldVelY !== null ? ref.worldVelY : 0,
            jumpVelZ: isJump ? (refMatches && ref.jumpVelZ !== null ? ref.jumpVelZ : defaultJumpVelZ) : 0,
        };
    }

    /** Where a grenade thrown at `targetAngles` spawns and how fast it leaves the hand. */
    private buildThrow(targetAngles: { pitch: number, yaw: number }, t: ThrowParams): { spawn: Vec3, velocity: Vec3 } {
        const fwd = MathUtil.throwDirection(targetAngles.pitch, targetAngles.yaw);
        const moveRad = (targetAngles.yaw + t.moveYawOffset) * DEG2RAD;
        const throwOrigin = {
            x: t.eyePos.x + (t.isMoving ? Math.cos(moveRad) * t.posOffset : 0) + t.worldPosX,
            y: t.eyePos.y + (t.isMoving ? Math.sin(moveRad) * t.posOffset : 0) + t.worldPosY,
            z: t.spawnEyeZ,
        };
        const spawn = MathUtil.pointAhead(throwOrigin, fwd, LineupScanner.ARM_REACH);
        const velocity = {
            x: fwd.x * t.armSpeed + (t.isMoving ? Math.cos(moveRad) * t.forwardVel : 0) + t.worldVelX,
            y: fwd.y * t.armSpeed + (t.isMoving ? Math.sin(moveRad) * t.forwardVel : 0) + t.worldVelY,
            z: fwd.z * t.armSpeed + t.jumpVelZ,
        };
        return { spawn, velocity };
    }

    /** Every grenade in the world except the scan's own. */
    private static thrownGrenades(): Entity[] {
        return GRENADE_CLASSES.flatMap(cls => EntityUtil.findByClass(cls)).filter(e => !e.GetEntityName().startsWith(LineupScanner.SIM_PREFIX));
    }

    /** The scan setup waits for the reference throw: the grenades there now are not it. */
    prepareReferenceThrow() {
        this.refThrow = LineupScanner.emptyRefThrow();
        this.knownProjectiles = new Set(LineupScanner.thrownGrenades());
        this.isWaitingForReference = true;
    }

    /** The scan setup closes: no reference throw is waited for any more (one just caught starts its scan). */
    stopWaiting() {
        if (!this.isWaitingForReference) return;
        this.isWaitingForReference = false;
        if (this.gameVisualsOff) this.setGameVisuals(true);
    }

    private setGameVisuals(on: boolean) {
        this.gameVisualsOff = !on;
        cvars.applyGameVisuals(on);
    }

    /** `lineup_clear`: no zones, no lineups. */
    clear() {
        this.zones = LineupScanner.emptyZones();
        this.lineups = [];
    }

    /** How many angles the scan setup's values give. */
    scanCount(): number {
        return LineupScanner.angleSteps(this.yawRange, this.angleStep) * LineupScanner.angleSteps(this.pitchRange, this.angleStep);
    }

    /** A new grenade thrown by `thrower`; new grenades of others are only remembered. */
    private findNewGrenade(thrower: CSPlayerPawn): { ent: Entity, cls: string } | null {
        for (const e of this.knownProjectiles) if (!e.IsValid()) this.knownProjectiles.delete(e);
        for (const cls of GRENADE_CLASSES) {
            for (const ent of EntityUtil.findByClass(cls) as GrenadeProjectile[]) {
                if (this.knownProjectiles.has(ent)) continue;
                this.knownProjectiles.add(ent);
                if (ent.GetThrower() === thrower) return { ent, cls };
            }
        }
        return null;
    }

    /**
     * While the scan setup waits: the host's next grenade is the reference throw. It is measured, removed, and the scan
     * starts; a MOVING / UNKNOWN throw only gets the error sound.
     */
    catchReferenceThrow(pawn: CSPlayerPawn) {
        // Let go: PIP and trails off before the grenade comes (its PIP stayed through the scan); a new pin: on again.
        const record = throwTracker.throwRecords.get(HOST_SLOT);
        if (record?.pinPulled && this.gameVisualsOff) this.setGameVisuals(true);
        if (record?.release?.time === Instance.GetGameTime() && !this.gameVisualsOff) this.setGameVisuals(false);
        const found = this.findNewGrenade(pawn);
        if (!found || !found.ent.IsValid()) return;
        const engineSpawn = found.ent.GetAbsOrigin();
        const engineVel   = found.ent.GetAbsVelocity();
        found.ent.Kill();
        const thrown = throwTracker.classifyThrow(HOST_SLOT);
        if (thrown.status !== "ok") {
            Sounds.play("error");
            this.setGameVisuals(true);
            return;
        }
        this.scannedGrenadeClass = found.cls;
        this.throwClick = thrown.clickStr;
        this.throwType  = thrown.typeStr;
        const anchor = throwTracker.throwAnchor(HOST_SLOT, pawn);
        const angles = pawn.GetEyeAngles();
        const fwd = MathUtil.throwDirection(angles.pitch, angles.yaw);
        const armSpeed = LineupScanner.armSpeedOf(this.throwClick);
        const info = ThrowTracker.parseThrowType(this.throwType);
        const moveRad = (angles.yaw + LineupScanner.moveDirToYawOffset(info.moveDir)) * DEG2RAD;
        const eyeX = engineSpawn.x - fwd.x * LineupScanner.ARM_REACH;
        const eyeY = engineSpawn.y - fwd.y * LineupScanner.ARM_REACH;
        const velX = engineVel.x - fwd.x * armSpeed;
        const velY = engineVel.y - fwd.y * armSpeed;
        const moving = info.moveDir !== "";
        this.refThrow = {
            eyeZ:      engineSpawn.z - fwd.z * LineupScanner.ARM_REACH,
            jumpVelZ:  info.isJump ? engineVel.z - fwd.z * armSpeed : null,
            posOffset: moving ? (eyeX - anchor.eyePos.x) * Math.cos(moveRad) + (eyeY - anchor.eyePos.y) * Math.sin(moveRad) : null,
            fwdVel:    moving ? velX * Math.cos(moveRad) + velY * Math.sin(moveRad) : null,
            worldPosX: moving ? null : eyeX - anchor.eyePos.x,
            worldPosY: moving ? null : eyeY - anchor.eyePos.y,
            worldVelX: moving ? null : velX,
            worldVelY: moving ? null : velY,
            throwType: this.throwType,
            throwClick: this.throwClick,
        };
        this.origin = anchor.origin;
        this.scanEyePos = anchor.eyePos;
        this.isWaitingForReference = false;
        this.hidToolbar = lineupScanMenu.releaseToolbar();
        lineupScanMenu.closeMenu(false, false);
        this.startScan(pawn);
    }

    private captureScanPreState(): ScanPreState {
        const pawns: PawnSnapshot[] = [];
        for (const ctrl of players.getValidPlayers()) {
            const pawn = ctrl.GetPlayerPawn();
            if (!players.isValidEnt(pawn)) continue;
            const pos = pawn.GetAbsOrigin();
            const ang = pawn.GetEyeAngles();
            pawns.push({
                slot: ctrl.GetPlayerSlot(), isBot: ctrl.IsBot(), team: ctrl.GetTeamNumber(),
                x: pos.x, y: pos.y, z: pos.z, pitch: ang.pitch, yaw: ang.yaw, roll: ang.roll,
                ducking: players.isPawnDucking(pawn),
                weapon: weapons.dataName(pawn.GetActiveWeapon()),
            });
        }
        return { trajectoryTimeSpectator: Console.GetConvarNumber("sv_grenade_trajectory_time_spectator") ?? 0, pawns };
    }

    /** Shutdown: a running scan stops (its players, the game's speed and its sound come back). */
    reset() {
        if (this.isScanning) {
            this.stopScanning();
            this.restoreScanPreState();
            this.restoreSound();
        } else {
            this.scanPreState = null;
        }
    }

    /** The scan's grenades go; the game's speed, PIP and trails come back. */
    private stopScanning() {
        for (const p of this.activeProjectiles) if (p.ent.IsValid()) p.ent.Kill();
        EntityUtil.killByName(`${LineupScanner.SIM_PREFIX}*`);
        Console.SetConvar("host_timescale", 1.0);
        this.setGameVisuals(true);
        this.isScanning = false;
        this.scanQueue = [];
        this.activeProjectiles = [];
    }

    /** The scan was muted: the sound comes back once the last grenades' sounds are over. */
    private async restoreSound(): Promise<void> {
        await scheduler.waitForTicks(LineupScanner.SOUND_STOP_DELAY_TICKS);
        Console.ServerCommand(`stopsound`);
        Console.ServerCommand(`volume 1`);
    }

    /** After a scan: the bots come back, and everybody goes back where they were (the host to the reference spot). */
    private async restoreScanPreState() {
        const preState = this.scanPreState;
        this.scanPreState = null;
        if (!preState) return;
        Console.SetConvar("sv_grenade_trajectory_time_spectator", preState.trajectoryTimeSpectator);
        const humans     = preState.pawns.filter(p => !p.isBot && players.isPlayableTeam(p.team));
        const tBotSnaps  = preState.pawns.filter(p => p.isBot && p.team === TEAM_T);
        const ctBotSnaps = preState.pawns.filter(p => p.isBot && p.team === TEAM_CT);
        botManager.add([...tBotSnaps.map((): PlayableTeam => TEAM_T), ...ctBotSnaps.map((): PlayableTeam => TEAM_CT)]);
        // Up to 60 ticks until every human is alive again and the bots are back, then 2 more.
        const pawnOf = (slot: number) => Instance.GetPlayerController(slot)?.GetPlayerPawn();
        const expectedBots = tBotSnaps.length + ctBotSnaps.length;
        const everybodyBack = () => players.getBots().length === expectedBots
            && humans.every(p => { const pawn = pawnOf(p.slot); return players.isValidEnt(pawn) && pawn.IsAlive(); });
        if (!everybodyBack()) await scheduler.waitUntil(everybodyBack, 59);
        await scheduler.waitForTicks(2);
        const placePawn = (pawn: CSPlayerPawn, snap: PawnSnapshot, pos: Vec3 = snap) => {
            positions.teleport(pawn, { x: pos.x, y: pos.y, z: pos.z, pitch: snap.pitch, yaw: snap.yaw, ducking: snap.ducking, weapon: snap.weapon }, false);
        };
        for (const p of humans) {
            const pawn = pawnOf(p.slot);
            if (players.isValidEnt(pawn)) placePawn(pawn, p, p.slot === HOST_SLOT && this.origin ? this.origin : p);
        }
        const allBots = players.getBots();
        const placeBots = (team: PlayableTeam, snaps: PawnSnapshot[]) => {
            const ctrls = allBots.filter(b => b.GetTeamNumber() === team);
            for (let i = 0; i < snaps.length && i < ctrls.length; i++) {
                const pawn = ctrls[i].GetPlayerPawn();
                if (!players.isValidEnt(pawn)) continue;
                placePawn(pawn, snaps[i]);
                if (snaps[i].ducking) bots.buttons.duck.set(pawn, ctrls[i], true);
            }
        };
        placeBots(TEAM_T, tBotSnaps);
        placeBots(TEAM_CT, ctBotSnaps);
        glow.updateAll(true);
        markers.syncTriangles();
    }

    /** A throw per angle around the host's aim, run at lineup_scan_speed: muted, without bots, keypress overlay, strafe graph and impact dots. */
    private startScan(pawn: CSPlayerPawn) {
        this.scanPreState = this.captureScanPreState();
        Console.SetConvar("sv_grenade_trajectory_time_spectator", 0);
        botManager.kickAll();
        keypressDisplay.hide();
        strafeGraphs.removeLayouts();
        impacts.clear();
        const step = this.angleStep;
        const ang = pawn.GetEyeAngles();
        const yawCount = LineupScanner.angleSteps(this.yawRange, step);
        const pitchCount = LineupScanner.angleSteps(this.pitchRange, step);
        this.lineups = [];
        this.scanQueue = [];
        this.activeProjectiles = [];
        this.scanTicksElapsed = 0;
        throwTracker.airTimes.clear();
        const throwParams = this.createThrowParams(this.scanEyePos!);
        for (let yi = 0; yi < yawCount; yi++) {
            const yaw = ang.yaw - this.yawRange + yi * step;
            for (let pi = 0; pi < pitchCount; pi++) {
                const pitch = ang.pitch - this.pitchRange + pi * step;
                const r = this.buildThrow({ pitch, yaw }, throwParams);
                this.scanQueue.push({ pitch, yaw, spawn: r.spawn, velocity: r.velocity });
            }
        }
        this.totalScanAngles = this.scanQueue.length;
        this.scanType = GrenadeCatalog.typeOfClass(this.scannedGrenadeClass);
        this.scanFuseTicks = GrenadeCatalog.defByType(this.scanType)?.fuseTicks;
        this.scanStartRealMs = Date.now();
        this.showProgress();
        this.setGameVisuals(false);
        Console.SetConvar("host_timescale", SETTINGS.lineup_scan_speed.value);
        Console.ServerCommand(`volume 0`);
        Console.Log(`> Scan [${ThrowTracker.formatThrowName(this.throwType, this.throwClick)}]: ${this.totalScanAngles} projections.`);
        this.isScanning = true;
        // Not updated during the scan (GameLoop.runTick): hidden instead of standing still.
        targetHints.hideAll();
        hudLayouts.refreshHints();
    }

    async finishScan(aborted: boolean): Promise<void> {
        const done = this.totalScanAngles - this.scanQueue.length - this.activeProjectiles.length;
        this.stopScanning();
        hudLayouts.refreshHints();
        Console.Log(aborted
            ? `> Scan aborted — ${done}/${this.totalScanAngles} angles, ${this.lineups.length} lineups.`
            : `> Scan done: ${this.lineups.length} valid paths.`);
        this.hideProgress();
        await this.restoreScanPreState();
        const hidToolbar = this.hidToolbar;
        this.hidToolbar = false;
        if (this.lineups.length > 0) {
            this.lineups.sort((a, b) => a.duration - b.duration);
            lineupResultMenu.openMenu({ click: false, hidToolbar });
        } else if (aborted) {
            if (hidToolbar) lineupScanMenu.showToolbarAtButton();
        } else {
            hudLayouts.showHint(LineupScanner.EMPTY_HINT_NAME, "No lineups found");
            scheduler.waitForTicks(LineupScanner.EMPTY_HINT_TICKS).then(() => {
                hudLayouts.closeHint(LineupScanner.EMPTY_HINT_NAME);
                if (hidToolbar) lineupScanMenu.showToolbarAtButton();
            });
        }
        await this.restoreSound();
        Sounds.play(aborted && this.lineups.length === 0 ? "error" : "success");
    }

    /** The scan's progress panel (count, time, estimate) and its hint line with the lineups found so far. */
    private showProgress() {
        hudLayouts.setClass("pu_scan_status", "Hidden", false);
        this.shownFound = -1;
        this.shownSecond = -1;
        this.hintTicks = 0;
        hudLayouts.showHint(LineupScanner.HINT_NAME, "Found 0 lineups");
        this.updateProgress();
    }

    private hideProgress() {
        hudLayouts.setClass("pu_scan_status", "Hidden", true);
        hudLayouts.closeHint(LineupScanner.HINT_NAME);
    }

    private updateProgress() {
        if (++this.hintTicks >= LineupScanner.HINT_REFRESH_TICKS) {
            this.hintTicks = 0;
            EntityUtil.fireByName(LineupScanner.HINT_NAME, "ShowHudHint", { activator: players.getHostPawn() ?? undefined });
        }
        const elapsed = (Date.now() - this.scanStartRealMs) / 1000;
        const second = Math.floor(elapsed);
        if (second === this.shownSecond) return;
        this.shownSecond = second;
        const layout = hudLayouts.getLayout();
        if (layout) {
            const total = this.totalScanAngles;
            const done = total - this.scanQueue.length - this.activeProjectiles.length;
            // The estimate needs a few seconds of progress to mean anything.
            const eta = done > 0 && elapsed >= 3 ? TextUtil.formatClock(Math.ceil(elapsed * (total - done) / done)) : "--:--";
            layout.SetDialogVariableString("pu_scan_status", "scan_progress", TextUtil.ofTotal(done, total));
            layout.SetDialogVariableString("pu_scan_status", "scan_elapsed", `${TextUtil.formatClock(second)} elapsed`);
            layout.SetDialogVariableString("pu_scan_status", "scan_eta", `~${eta} left`);
        }
        if (this.lineups.length !== this.shownFound) {
            this.shownFound = this.lineups.length;
            hudLayouts.showHint(LineupScanner.HINT_NAME, `Found ${this.lineups.length} lineups`);
        }
    }

    /**
     * Every tick of a scan: a grenade from the queue every second tick (at most lineup_max_projectiles in flight), and each
     * one that stopped, timed out or reached its fuse tick is checked against the zones and removed (a fused one is
     * removed on the tick a thrown one would go off, so the scan makes no blast, flash or fire).
     */
    update(now: number) {
        if (!this.isScanning) return;
        this.scanTicksElapsed++;
        this.updateProgress();
        // A grenade every other tick, as long as fewer than lineup_max_projectiles fly.
        if (this.scanTicksElapsed % 2 === 0 && this.scanQueue.length > 0 && this.activeProjectiles.length < SETTINGS.lineup_max_projectiles.value) {
            this.spawnNext(now);
        }
        for (let i = this.activeProjectiles.length - 1; i >= 0; i--) {
            const item = this.activeProjectiles[i];
            item.age++;
            const ent = item.ent;
            if (!players.isValidEnt(ent)) {
                // Gone by itself (a molotov going off on the floor): its fire goes too.
                for (const fire of EntityUtil.findByClass("inferno")) fire.Kill();
                if (item.path.length > 0) this.checkAndAddLineup(item, item.path[item.path.length - 1], now);
                this.activeProjectiles.splice(i, 1);
                continue;
            }
            const pos = ent.GetAbsOrigin();
            players.appendIfMoved(item.path, pos);
            if (item.age < 5) continue;
            const stopped  = MathUtil.vecMag(ent.GetAbsVelocity()) < 0.1;
            const timedOut = now - item.spawnGameTime >= LineupScanner.MAX_GRENADE_SECONDS;
            const fused    = this.scanFuseTicks !== undefined && item.age >= this.scanFuseTicks;
            if (stopped || timedOut || fused) this.checkAndAddLineup(item, pos, now);
            if (stopped || timedOut || fused || item.age > LineupScanner.MAX_GRENADE_TICKS) {
                EntityUtil.fireOn(ent, "Kill");
                this.activeProjectiles.splice(i, 1);
            }
        }
        if (this.scanQueue.length === 0 && this.activeProjectiles.length === 0) this.finishScan(false);
    }

    private spawnNext(now: number) {
        const node = this.scanQueue.shift()!;
        const spawned = GrenadeCatalog.spawnProjectile({ type: this.scanType, position: node.spawn, velocity: node.velocity }, false);
        if (!players.isValidEnt(spawned)) return;
        spawned.SetEntityName(`${LineupScanner.SIM_PREFIX}${this.totalScanAngles - this.scanQueue.length}`);
        EntityUtil.fireOn(spawned, "DisableShadow");
        if (this.hideGrenades) {
            EntityUtil.fireOn(spawned, "setscale", { value: "0" });
            EntityUtil.fireOn(spawned, "Alpha", { value: "0" });
        }
        this.activeProjectiles.push({ ent: spawned, pitch: node.pitch, yaw: node.yaw, age: 0, spawnGameTime: now, path: [] });
    }

    /** A grenade that ended in a zone is a lineup (the first zone that holds it). */
    private checkAndAddLineup(item: ActiveProjectile, pos: Vec3, now: number) {
        const zoneIndex = this.zones.findIndex(z => z.min && z.max && pos.x >= z.min.x && pos.x <= z.max.x
            && pos.y >= z.min.y && pos.y <= z.max.y && pos.z >= z.min.z && pos.z <= z.max.z);
        if (zoneIndex !== -1) this.lineups.push({ pitch: item.pitch, yaw: item.yaw, path: [...item.path], duration: now - item.spawnGameTime, zoneIndex });
    }

    /** The host's keys during a scan: [RELOAD] aborts it, [INSPECT] shows or hides its grenades. */
    input(pawn: CSPlayerPawn) {
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) this.finishScan(true);
        if (pawn.WasInputJustPressed(CSInputs.LOOK_AT_WEAPON)) this.hideGrenades = !this.hideGrenades;
    }

    /** Every tick outside a scan: the zone boxes, and a zone being drawn (1 or 2 points) following the crosshair. */
    drawZones(pawn: CSPlayerPawn | null | undefined) {
        this.drawZoneBoxes(DebugDraw.TICK_LINE_SECONDS);
        const index = this.zones.findIndex(z => z.points.length > 0 && z.points.length < 3);
        if (index === -1 || !pawn) return;
        const points = this.zones[index].points;
        const [r, g, b] = ZONE_COLORS[index];
        const sp = players.getAimTraceEnd(pawn);
        if (points.length === 1) {
            const p1 = points[0];
            const at = (x: number, y: number): Vec3 => ({ x, y, z: p1.z });
            DebugDraw.drawLine(p1, at(sp.x, sp.y), r, g, b);
            DebugDraw.drawLine(sp, at(sp.x, sp.y), Math.max(0, r - 55), Math.max(0, g - 55), Math.max(0, b - 55));
            DebugDraw.drawLine(at(p1.x, p1.y), at(sp.x, p1.y), r, g, b);
            DebugDraw.drawLine(at(sp.x, p1.y), at(sp.x, sp.y), r, g, b);
            DebugDraw.drawLine(at(sp.x, sp.y), at(p1.x, sp.y), r, g, b);
            DebugDraw.drawLine(at(p1.x, sp.y), at(p1.x, p1.y), r, g, b);
        } else {
            const [p1, p2] = points;
            DebugDraw.drawBoxEdges(
                { x: Math.min(p1.x, p2.x), y: Math.min(p1.y, p2.y), z: Math.min(p1.z, p2.z, sp.z) },
                { x: Math.max(p1.x, p2.x), y: Math.max(p1.y, p2.y), z: Math.max(p1.z, p2.z, sp.z) },
                r, g, b);
        }
    }

    /** During a scan the zones can't change: drawn every ZONE_REDRAW_TICKS ticks, with lines lasting one tick longer. */
    drawZonesWhileScanning() {
        // In game time (64 ticks a second), so host_timescale doesn't matter.
        if (this.scanTicksElapsed % LineupScanner.ZONE_REDRAW_TICKS === 0) this.drawZoneBoxes((LineupScanner.ZONE_REDRAW_TICKS + 1) / 64);
    }

    /** The boxes of all finished zones, in their colors; `duration` in game seconds. */
    private drawZoneBoxes(duration: number) {
        this.zones.forEach((z, i) => {
            const [r, g, b] = ZONE_COLORS[i];
            if (z.min && z.max) DebugDraw.drawBoxEdges(z.min, z.max, r, g, b, duration);
        });
    }
}

/** Throw inputs and their classification, air times, rethrows and the script's own grenades. */
class ThrowTracker {
    /** A throw type: the movement keys, stand / jump, duck ("wjumpduck"). */
    private static readonly THROW_TYPE_RE = /^(w|a|s|d|wa|aw|wd|dw|sa|as|sd|ds)?(stand|jump)(duck)?$/;
    /** The horizontal speed (units / s) of a W / A / S / D jump throw when the click is let go: the first tick of the key. */
    private static readonly WASD_RELEASE_SPEED = 30;
    /** How far the horizontal speed when the click is let go may be off 0 (standing) or WASD_RELEASE_SPEED. */
    private static readonly RELEASE_SPEED_TOLERANCE = 0.1;
    /**
     * Player slot -> the keys of its latest throw. A record starts when ATTACK or ATTACK2 goes down with a grenade in hand
     * (down and up in one tick counts too), collects every key until both are up again, and stays until the next throw,
     * so everything that asks about one throw gets the same keys (classifyThrow). Human players only.
     */
    throwRecords = new Map<number, ThrowRecord>();
    /** Flying grenade -> when it was thrown and who threw it (null: nobody), for its air-time message. */
    airTimes = new Map<Entity, { spawnTime: number, ownerName: string | null, className: string }>();
    lastGrenades: Record<string, GrenadeData | null> = { last: null, smoke: null, flash: null, he: null, molotov: null, decoy: null };
    /**
     * The script's own grenades (replays, rethrows). OnGrenadeThrow may report one while it is being spawned (the flag) or
     * later in the tick (the set): a grenade that is neither is a real throw.
     */
    private spawningOwnGrenade = false;
    private ownGrenades = new WeakSet<Entity>();

    /** The parts of a throw type (THROW_TYPE_RE); `valid` false: not a known type. */
    static parseThrowType(typeStr: string | null | undefined) {
        const m = (typeStr || "").match(ThrowTracker.THROW_TYPE_RE);
        if (!m) return { moveDir: "", isJump: false, isDuck: false, isStand: false, valid: false };
        return { moveDir: m[1] || "", isJump: m[2] === "jump", isDuck: !!m[3], isStand: m[2] === "stand", valid: true };
    }

    /** A throw type as shown: "LEFT-CLICK THROW", "RIGHT-CLICK DUCK S-A-JUMPTHROW", "LEFT+RIGHT-CLICK W-JUMPTHROW". */
    static formatThrowName(typeStr: string | null, clickStr: string | null): string {
        const info = ThrowTracker.parseThrowType(typeStr);
        if (!info.valid) return "THROW";
        const click = clickStr === "middle" ? "LEFT+RIGHT-CLICK" : clickStr === "right" ? "RIGHT-CLICK" : "LEFT-CLICK";
        const dir   = [...info.moveDir.toUpperCase()].map(key => `${key}-`).join("");
        return `${click}${info.isDuck ? " DUCK" : ""} ${dir}${info.isJump ? "JUMPTHROW" : "THROW"}`;
    }

    /** A classified throw as shown, with MOVING or UNKNOWN in front when its type isn't known ("UNKNOWN THROW": no keys seen). */
    static formatThrow(t: ThrowClass): string {
        const prefix = t.status === "moving" ? "MOVING " : t.status === "unknown" ? "UNKNOWN " : "";
        return prefix + ThrowTracker.formatThrowName(t.typeStr, t.clickStr);
    }

    isOwnGrenade(projectile: Entity): boolean { return this.spawningOwnGrenade || this.ownGrenades.has(projectile); }

    private static holdsGrenade(pawn: CSPlayerPawn): boolean {
        const active = pawn.GetActiveWeapon();
        return players.isValidEnt(active) && active.GetData()?.GetGearSlot() === CSGearSlot.GRENADES;
    }

    private static nameOf(pawn: CSPlayerPawn): string { return pawn.GetPlayerController()?.GetPlayerName() ?? "?"; }

    /** One tick of a player's throw record; returns the record to keep. */
    private captureThrowInputs(pawn: CSPlayerPawn, record: ThrowRecord | undefined) {
        const held     = pawn.IsInputPressed(CSInputs.ATTACK) || pawn.IsInputPressed(CSInputs.ATTACK2);
        const pressed  = pawn.WasInputJustPressed(CSInputs.ATTACK) || pawn.WasInputJustPressed(CSInputs.ATTACK2);
        const released = pawn.WasInputJustReleased(CSInputs.ATTACK) || pawn.WasInputJustReleased(CSInputs.ATTACK2);
        if (record?.pinPulled) {
            if (!held && !released) { record.pinPulled = false; return record; }
        } else {
            // Also a click that is up again in the same tick (a jumpthrow bind's +attack; -attack). The weapon is only
            // looked at then: this runs for every player each tick.
            if (!held && !pressed) return record;
            if (!ThrowTracker.holdsGrenade(pawn)) {
                if (pressed) ConsoleUtil.debug(`[throw] ${ThrowTracker.nameOf(pawn)}: click with ${pawn.GetActiveWeapon()?.GetClassName() ?? "nothing"} in hand, no throw`);
                return record;
            }
            record = { leftclick: false, rightclick: false, pinPulled: true, release: null };
            ConsoleUtil.debug(`[throw] ${ThrowTracker.nameOf(pawn)}: pin pulled`);
        }
        const inputs = readInputs(pawn);
        const down = (input: CSInputs) => (inputs & input) !== 0;
        if (down(CSInputs.ATTACK))  record.leftclick  = true;
        if (down(CSInputs.ATTACK2)) record.rightclick = true;
        if (held) return record;
        // Let go: how the pawn is now completes the record.
        record.pinPulled = false;
        const ahead = (down(CSInputs.FORWARD) ? 1 : 0) - (down(CSInputs.BACK)  ? 1 : 0);   // opposite keys cancel
        const side  = (down(CSInputs.LEFT)    ? 1 : 0) - (down(CSInputs.RIGHT) ? 1 : 0);
        const vel   = pawn.GetAbsVelocity();
        const inAir = pawn.GetGroundEntity() === undefined;
        const r = record.release = {
            move:   (ahead === 1 ? "w" : ahead === -1 ? "s" : "") + (side === 1 ? "a" : side === -1 ? "d" : ""),
            speed:  Math.hypot(vel.x, vel.y),
            inAir,
            rising: inAir && vel.z > 0,
            duck:   players.isPawnDucking(pawn),
            time:   Instance.GetGameTime(),
            angles: pawn.GetEyeAngles(),
        };
        ConsoleUtil.debug(`[throw] ${ThrowTracker.nameOf(pawn)}: let go: keys "${r.move}", ${r.speed.toFixed(2)} u/s, ` +
            `${inAir ? `in the air, z speed ${vel.z.toFixed(1)}` : "on the ground"}${r.duck ? ", crouched" : ""}`);
        return record;
    }

    /**
     * The type of player `slot`'s latest throw when the click was let go (the one place throws are classified). Click: both =
     * middle, else right / left. Jump: going up. Duck: crouched. Known: standing still, a jump throw without keys, or one with
     * W / A / S / D at WASD_RELEASE_SPEED; moving otherwise; unknown going down or before the release.
     */
    classifyThrow(slot: number): ThrowClass {
        const record = this.throwRecords.get(slot);
        if (!record) return { status: "unknown", typeStr: null, clickStr: null };
        const clickStr = (record.leftclick && record.rightclick) ? "middle" : (record.rightclick ? "right" : "left");
        const r = record.release;
        if (!r) return { status: "unknown", typeStr: "stand", clickStr };
        const jump     = r.rising;
        const near     = (target: number) => Math.abs(r.speed - target) <= ThrowTracker.RELEASE_SPEED_TOLERANCE;
        const wasdJump = jump && r.move !== "" && near(ThrowTracker.WASD_RELEASE_SPEED);
        const typeStr  = (wasdJump ? r.move : "") + (jump ? "jump" : "stand") + (r.duck ? "duck" : "");
        if (r.inAir && !jump) return { status: "unknown", typeStr, clickStr };
        if (near(0) || wasdJump || (jump && r.move === "")) return { status: "ok", typeStr, clickStr };
        return { status: "moving", typeStr, clickStr };
    }

    /** Where player `slot` threw from: its state a few ticks ago (a jump throw from the ground), else now. */
    throwAnchor(slot: number, pawn: CSPlayerPawn) {
        return players.stateHistoryOf(slot)[0] ?? {
            origin: pawn.GetAbsOrigin(),
            eyePos: pawn.GetEyePosition(),
            angles: pawn.GetEyeAngles(),
            ducking: players.isPawnDucking(pawn),
        };
    }

    update() {
        for (const ctrl of players.getValidPlayers()) {
            if (ctrl.IsBot()) continue;
            const pawn = ctrl.GetPlayerPawn();
            if (!players.isValidEnt(pawn)) continue;
            const slot = ctrl.GetPlayerSlot();
            const updated = this.captureThrowInputs(pawn, this.throwRecords.get(slot));
            if (updated) this.throwRecords.set(slot, updated);
        }
    }

    /** Spawns a saved grenade: without `thrower` it has no owner (rethrows), with one it is that bot's (replays). */
    spawnGrenade(g: GrenadeData, thrower: CSPlayerPawn | null = null) {
        const config = { type: g.type, position: g.position, angles: g.angles, velocity: g.velocity, angularVelocity: g.angularVelocity };
        this.spawningOwnGrenade = true;
        try {
            const projectile = GrenadeCatalog.spawnProjectile(thrower ? { ...config, thrower } : config);
            if (!projectile) return;
            this.ownGrenades.add(projectile);
            this.trackAirTime(projectile, thrower);
        } finally {
            this.spawningOwnGrenade = false;
        }
    }

    /** A replayed grenade (`thrower`: the bot), with its radio call when `withVoice` (the play-along of a recording). */
    spawnReplayGrenade(thrower: CSPlayerPawn | null, g: GrenadeData, withVoice: boolean = false) {
        this.spawnGrenade(g, thrower);
        if (!withVoice) return;
        const def = GrenadeCatalog.defByType(g.type);
        if (def) Sounds.play(def.voice);
    }

    rethrow(typeStr: string | null | undefined) {
        const key = typeStr ? typeStr.toLowerCase().trim() : "last";
        const rec = this.lastGrenades[key];
        if (!rec) { Feedback.error(`No recorded ${key} to rethrow.`); return; }
        this.spawnGrenade(rec);
        Sounds.play("click");
    }

    /** A grenade just thrown or spawned: its air time is reported (print_nade) when it stops or goes. */
    trackAirTime(projectile: Entity, thrower: CSPlayerPawn | null | undefined) {
        if (!SETTINGS.print_nade.value) return;
        const controller = thrower?.GetPlayerController();
        const ownerName = players.isValidEnt(controller) ? controller.GetPlayerName() : null;
        this.airTimes.set(projectile, { spawnTime: Instance.GetGameTime(), ownerName, className: projectile.GetClassName() });
    }

    /** Every tick: a tracked grenade that stopped or is gone gets its air-time message. */
    updateAirTimes(now: number) {
        for (const [ent, data] of this.airTimes) {
            if (ent.IsValid() && MathUtil.vecMag(ent.GetAbsVelocity()) >= 0.1) continue;
            if (SETTINGS.print_nade.value) hudFeed.reportGrenadeAirTime(data.className, data.spawnTime, data.ownerName, now);
            this.airTimes.delete(ent);
        }
    }
}

/**
 * Replay recordings: up to MAX_EXECUTE_SLOTS players (P1..P10), each a recording of movement frames, weapons and grenades.
 * Several players are recorded at once, one slot each; the earlier recordings play along meanwhile (their bots).
 */
class ReplayRecorder {
    private static readonly FRAME_FLOATS = ["x", "y", "z", "pitch", "yaw", "roll", "vx", "vy", "vz"] as const;
    private static readonly FRAME_FLAGS = ["duck", "defuser", "inputs"] as const;

    recordings = ReplayRecorder.emptySlots();
    /** The first slot being recorded, -1 while nothing is recorded. */
    activeRecordSlot = -1;
    /** Everybody recorded right now, in player-slot order. */
    activeRecords: RecordSession[] = [];
    recordReopenToolbar = false;
    recordStartTime = 0;
    /** LOOP: a replay starts over (without a countdown) when it ends or all its bots are dead; read when a run ends. */
    loopEnabled = false;
    /** "(0:39)": the length of the earlier recordings that play along; empty without any. */
    private recordPrevText = "";
    private lastRecordLabelRefresh = 0;
    /** Switched off in MANAGE: kept and exported, but not played. Per recording, so it moves along when slots move up. */
    private inactiveRecordings = new WeakSet<Recording>();
    /** A replay is being started: its bots are added and placed, or its countdown runs. */
    private replayStarting = false;
    /** Bumped by every replay start and abort: a start that was aborted meanwhile goes no further. */
    private replayToken = 0;

    private static emptySlots(): (Recording | null)[] { return new Array(MAX_EXECUTE_SLOTS).fill(null); }

    /** The REPLAY toolbar buttons and the REC panel. */
    refreshUi() {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        hudLayouts.setCachedClass(layout, "pu_record_status", "Hidden", this.activeRecordSlot === -1);
        // The toolbar is closed while recording: its record button only matters otherwise.
        if (this.activeRecordSlot === -1) {
            const plan = this.planRecording(this.getRecordablePlayers().length);
            // "RECORD P3", "REC P3-P5" for several (keeps the button narrow), "RECORD" for nobody.
            const label = !plan ? "RECORD"
                : plan.count <= 1 ? `RECORD ${this.slotRangeText(plan.start, plan.count)}`
                : `REC ${this.slotRangeText(plan.start, plan.count)}`;
            hudLayouts.setCachedText(layout, "pu_group_replay", "replay_record_text", label);
            hudLayouts.setCachedClass(layout, "pu_button_replay_record", "Unavailable", !plan);
        }
        const running = this.isReplayRunning();
        hudLayouts.setCachedText(layout, "pu_group_replay", "replay_start_text", running ? "ABORT" : "REPLAY");
        hudLayouts.setCachedClass(layout, "pu_button_replay_start", "Unavailable", !running && this.getPlayableRecordings().length === 0);
        // PAUSE only while a replay plays (not during its countdown).
        hudLayouts.setCachedText(layout, "pu_group_replay", "replay_pause_text", botPlayback.isPaused() ? "UNPAUSE" : "PAUSE");
        hudLayouts.setCachedClass(layout, "pu_button_replay_pause", "Unavailable", !botPlayback.canPause());
        hudLayouts.setCachedText(layout, "pu_group_replay", "replay_loop_value", TextUtil.onOff(this.loopEnabled));
        hudLayouts.setCachedClass(layout, "pu_button_replay_manage", "Unavailable", !this.hasRecordings());
        if (replayManageMenu.open) replayManageMenu.refresh();
    }

    /** "P3" for one slot, "P3-P5" for several. */
    private slotRangeText(start: number, count: number): string {
        return count <= 1 ? `P${start + 1}` : `P${start + 1}-P${start + count}`;
    }

    /** The players that get recorded: humans that are alive and not in noclip, in player-slot order. */
    getRecordablePlayers(): CSPlayerController[] {
        return players.getValidPlayers().filter(controller => {
            const pawn = controller.GetPlayerPawn();
            return !controller.IsBot() && players.isValidEnt(pawn) && pawn.IsAlive() && !pawn.IsNoclipping();
        }).sort((x, y) => x.GetPlayerSlot() - y.GetPlayerSlot());
    }

    /**
     * The next recording: the first free slot and how many players fit into the free slots from there (the first ones are
     * recorded if not all fit). Null without a player or a free slot: the record button is greyed out then.
     */
    private planRecording(playerCount: number): { start: number, count: number } | null {
        const start = this.recordings.findIndex(r => r === null);
        if (playerCount === 0 || start === -1) return null;
        let room = 1;
        while (start + room < MAX_EXECUTE_SLOTS && this.recordings[start + room] === null) room++;
        return { start, count: Math.min(playerCount, room) };
    }

    private static getRecordError(playerCount: number): string {
        return playerCount === 0 ? "No player available to record. (noclip)" : "All execute slots are full.";
    }

    /** The recording couldn't start after all; the toolbar the countdown closed comes back. */
    private startRecordingFailed(playerCount: number) {
        Feedback.error(ReplayRecorder.getRecordError(playerCount));
        this.refreshUi();
        this.restoreToolbarAfterRecording();
    }

    private restoreToolbarAfterRecording() {
        if (this.recordReopenToolbar) {
            this.recordReopenToolbar = false;
            toolbar.openAtButton("pu_category_replay", "pu_button_replay_record");
        } else {
            hudLayouts.refreshHints();
        }
    }

    /** The active recordings before slot `start`: they play along while the slots from `start` on are recorded. */
    private playAlongRecordings(start: number): Recording[] {
        return this.recordings.slice(0, start).filter((r): r is Recording => r !== null && this.isRecordingActive(r));
    }

    /** The longest of them as "(0:39)". */
    private previousLengthText(start: number): string {
        const longest = Math.max(0, ...this.playAlongRecordings(start).map(rec => rec.duration));
        return longest > 0 ? `(${TextUtil.formatClock(longest)})` : "";
    }

    /** The dimmed length of the earlier recordings behind the record time; REC is only widened for it when there is one. */
    setRecordPrev(layout: HudLayout) {
        layout.SetDialogVariableString("pu_record_prev", "record_prev", this.recordPrevText);
        layout.SetHasClass("pu_record_prev", "Hidden", this.recordPrevText === "");
        layout.SetHasClass("pu_record_status", "PuStatus--prev", this.recordPrevText !== "");
    }

    private startNewRecording() {
        this.stopAllPlayback();
        const recordable = this.getRecordablePlayers();
        const plan = this.planRecording(recordable.length);
        if (!plan) { this.startRecordingFailed(recordable.length); return; }
        this.recordPrevText = this.previousLengthText(plan.start);
        this.activeRecords = [];
        for (const controller of recordable.slice(0, plan.count)) {
            const pawn = controller.GetPlayerPawn();
            if (!players.isValidEnt(pawn)) continue;
            const rec: Recording = { grenades: [], weaponChanges: [], frames: [], plants: [], team: players.normalizeTeam(pawn.GetTeamNumber()), duration: 0 };
            const weapon = weapons.dataName(pawn.GetActiveWeapon());
            if (weapon) rec.weaponChanges.push({ time: 0, weapon });
            const slot = plan.start + this.activeRecords.length;   // no gap, even if a player is gone by now
            this.recordings[slot] = rec;
            this.activeRecords.push({ slot, controller, rec });
        }
        if (this.activeRecords.length === 0) { this.startRecordingFailed(0); return; }
        this.activeRecordSlot = plan.start;
        this.recordStartTime = Instance.GetGameTime();
        const layout = hudLayouts.getLayout();
        if (layout) this.setRecordPrev(layout);
        // The countdown has already closed the toolbar (and remembered that it comes back).
        this.recordReopenToolbar = toolbar.hideForMenu() || this.recordReopenToolbar;
        hudLayouts.refreshHints();
        const prevRecs = this.playAlongRecordings(plan.start);
        if (prevRecs.length > 0) botPlayback.startPlayAlong(prevRecs);
        this.refreshUi();
        const recorded = this.activeRecords.length;
        Feedback.success(`> Started recording ${this.slotRangeText(plan.start, recorded)}`);
        if (recorded < recordable.length) Console.Log(`> Only ${recorded} of ${recordable.length} players fit into the free slots: the others are not recorded.`);
    }

    /** The recording session of this pawn, null if it isn't recorded. */
    findRecordSession(pawn: Entity): RecordSession | null {
        return this.activeRecords.find(s => s.controller.IsValid() && s.controller.GetPlayerPawn() === pawn) ?? null;
    }

    /** Keeps the record button current while the toolbar is open (players join, die, switch noclip). */
    refreshRecordLabel(now: number) {
        if (now - this.lastRecordLabelRefresh < 0.25) return;
        this.lastRecordLabelRefresh = now;
        if (Menus.isOpen("toolbar")) this.refreshUi();
    }

    finishActiveRecording() { if (this.activeRecordSlot !== -1) this.finishRecording(); }

    /** Shutdown: an active recording is dropped as it is (not finished). */
    abandonRecording() {
        this.activeRecordSlot = -1;
        this.activeRecords = [];
        this.recordReopenToolbar = false;
    }

    /** Ends every playback: the replay (also one still being started) and the play-along of a recording. */
    stopAllPlayback() {
        this.cancelReplayStart();
        botPlayback.stopReplay();
        botPlayback.stopPlayAlong();
    }

    /** RECORD: starts a recording (after the countdown, with everybody to be recorded held still), or finishes it. */
    record() {
        if (this.activeRecordSlot !== -1) { this.finishRecording(); return; }
        const recordable = this.getRecordablePlayers();
        const plan = this.planRecording(recordable.length);
        if (!plan) { Feedback.error(ReplayRecorder.getRecordError(recordable.length)); return; }
        // A replay still being started would lose its countdown to this one: dropped. One that plays goes on until
        // the recording starts (startNewRecording stops it).
        this.cancelReplayStart();
        this.recordPrevText = this.previousLengthText(plan.start);
        if (!SETTINGS.exec_countdown.value) { this.startNewRecording(); return; }
        const freeze = recordable.flatMap(c => { const pawn = c.GetPlayerPawn(); return players.isValidEnt(pawn) ? [pawn] : []; });
        this.recordReopenToolbar = this.startCountdownClosingToolbar(this.startNewRecording.bind(this), { showIndicator: "rec", freeze }) || this.recordReopenToolbar;
    }

    private finishRecording() {
        for (const { slot, rec } of this.activeRecords) {
            rec.duration = Math.max(rec.frames[rec.frames.length - 1]?.t ?? 0, ...rec.grenades.map(g => g.time));
            if (rec.frames.length === 0 && rec.grenades.length === 0) {
                this.recordings[slot] = null;
                Console.Log(`> Execute P${slot + 1} was empty. Discarded.`);
            } else {
                Console.Log(`> Finished Execute P${slot + 1} (${rec.frames.length} frames, ${rec.grenades.length} nades, ${rec.duration.toFixed(1)}s)`);
            }
        }
        botPlayback.stopPlayAlong();
        this.activeRecordSlot = -1;
        this.activeRecords = [];
        this.refreshUi();   // first: the toolbar comes back with the right record button
        this.restoreToolbarAfterRecording();
    }

    /** The countdown in front of a recording; the toolbar closes at once. Returns whether it was open (it comes back). */
    private startCountdownClosingToolbar(onComplete: () => void, options: CountdownOptions): boolean {
        const toolbarWasOpen = toolbar.hideForMenu();
        countdown.start(onComplete, options);
        hudLayouts.refreshHints();
        return toolbarWasOpen;
    }

    /** The replay's status panel during its countdown and while it runs: REPLAY, or LOOP; paused with the pause icon. */
    refreshPlaybackIndicator() {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        const shown = botPlayback.replay.active || countdown.isFor("replay");
        const paused = botPlayback.isPaused();
        layout.SetHasClass("pu_replay_status", "Hidden", !shown || this.loopEnabled);
        layout.SetHasClass("pu_loop_status",   "Hidden", !shown || !this.loopEnabled);
        layout.SetHasClass("pu_replay_status", "Paused", paused);
        layout.SetHasClass("pu_loop_status",   "Paused", paused);
    }

    /** During the replay's countdown: "-:-- / 2:00" on both panels (switching LOOP meanwhile shows it too). */
    showCountdownIndicator(maxDuration: number) {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        const text = `-:-- / ${TextUtil.formatClock(maxDuration)}`;
        layout.SetDialogVariableString("pu_replay_timer", "replay_timer", text);
        layout.SetDialogVariableString("pu_loop_timer", "loop_timer", text);
        this.refreshPlaybackIndicator();
    }

    /** "0:12 / 0:39" on the panel that shows. */
    setPlaybackTimer(layout: HudLayout, elapsed: number, maxLen: number) {
        const text = `${TextUtil.formatClock(elapsed)} / ${TextUtil.formatClock(maxLen)}`;
        if (this.loopEnabled) layout.SetDialogVariableString("pu_loop_timer", "loop_timer", text);
        else layout.SetDialogVariableString("pu_replay_timer", "replay_timer", text);
    }

    hasRecordings(): boolean { return this.recordings.some(r => r !== null); }

    isRecordingActive(rec: Recording): boolean { return !this.inactiveRecordings.has(rec); }

    /** MANAGE: counts from the replay's next start (or loop restart). */
    setRecordingActive(rec: Recording, active: boolean) {
        if (active) this.inactiveRecordings.delete(rec);
        else this.inactiveRecordings.add(rec);
        this.refreshUi();
    }

    /** What a replay plays: the active recordings with movement, in slot order. */
    getPlayableRecordings(): Recording[] {
        return this.recordings.filter((r): r is Recording => r !== null && r.frames.length > 0 && this.isRecordingActive(r));
    }

    /** MANAGE: the recordings after it move up (P4 becomes P3 ...). A running replay keeps it until its next start. */
    deleteRecording(slot: number): boolean {
        const rec = this.recordings[slot];
        if (!rec) return false;
        this.finishActiveRecording();
        const rest = this.recordings.filter((r, i): r is Recording => r !== null && i !== slot);
        this.recordings = [...rest, ...new Array<Recording | null>(MAX_EXECUTE_SLOTS - rest.length).fill(null)];
        this.inactiveRecordings.delete(rec);
        Feedback.report(`> Deleted P${slot + 1}.${rest.length > slot ? " The players after it moved up." : ""}`, "cleared_replay");
        this.refreshUi();
        return true;
    }

    /** Fires every event of a time-sorted list from `index` on that is due at `elapsed`; returns the next index. */
    static fireDue<T extends { time: number }>(events: T[], index: number, elapsed: number, fire: (event: T) => void): number {
        while (index < events.length && events[index].time <= elapsed) fire(events[index++]);
        return index;
    }

    /** Replaces all recordings (`recs`: MAX_EXECUTE_SLOTS entries). */
    importRecordings(recs: (Recording | null)[]) {
        this.finishActiveRecording();
        this.stopAllPlayback();
        this.recordings = recs;
        this.refreshUi();
    }

    /** Being started (bots, countdown) or playing (also paused, or while its bots are handed out again). */
    isReplayRunning(): boolean { return this.replayStarting || botPlayback.replay.active; }

    /** REPLAY / ABORT. */
    replay() {
        if (!this.isReplayRunning()) { this.startReplay(); return; }
        this.stopAllPlayback();
        Feedback.click("> Replay aborted.");
    }

    private startReplay() {
        // Its completion would replace the record countdown's.
        if (Menus.isActive("recordCountdown")) { Feedback.error("Can't replay during the record countdown."); return; }
        this.finishActiveRecording();
        this.stopAllPlayback();
        const recs = this.getPlayableRecordings();
        if (recs.length === 0) {
            Feedback.error(this.hasRecordings() ? "All recorded players are inactive (MANAGE)." : "No recordings to play.");
            return;
        }
        const maxDuration = Math.max(...recs.map(r => r.duration));
        const token = ++this.replayToken;
        const isCurrent = () => token === this.replayToken;
        this.replayStarting = true;
        const begin = () => {
            if (!isCurrent()) return;
            this.replayStarting = false;
            botPlayback.startReplay(recs);
        };
        if (SETTINGS.exec_countdown.value) {
            // The bots stand on their start spots during the countdown.
            botPlayback.primeBots(recs, isCurrent).then((ok) => {
                if (!isCurrent()) return;
                if (!ok) {
                    this.replayStarting = false;
                    this.refreshUi();
                    Feedback.error("Couldn't prepare the bots for playback.");
                    return;
                }
                countdown.start(begin, { showIndicator: "replay", maxDuration });
                this.refreshUi();
            });
        } else {
            begin();
        }
        this.refreshUi();
    }

    /** Drops a replay start that hasn't reached its playback yet (bots being prepared, or its countdown). */
    private cancelReplayStart() {
        this.replayToken++;
        if (!this.replayStarting) return;
        this.replayStarting = false;
        if (countdown.isFor("replay")) countdown.stop();
        this.refreshPlaybackIndicator();
        this.refreshUi();
    }

    /** PAUSE / UNPAUSE, only while a replay plays. */
    pause() {
        if (!botPlayback.canPause()) return;
        const paused = botPlayback.togglePause();
        Feedback.click(paused ? "> Replay paused." : "> Replay unpaused.");
        this.refreshPlaybackIndicator();
        this.refreshUi();
    }

    /** LOOP ON / OFF (`execute_loop [on/off]`): a running replay loops, or ends after this run. */
    toggleLoop(argStr: string = "") {
        this.loopEnabled = TextUtil.parseToggleState(argStr, this.loopEnabled);
        Feedback.click(`> Loop ${TextUtil.onOff(this.loopEnabled)}.`);
        botPlayback.refreshTimer();
        this.refreshPlaybackIndicator();
        this.refreshUi();
    }

    clearLast() {
        this.finishActiveRecording();
        const last = this.recordings.map(r => r !== null).lastIndexOf(true);
        if (last !== -1) {
            this.recordings[last] = null;
            Feedback.report(`> Cleared Execute P${last + 1}`, "cleared_replay");
        }
        this.refreshUi();
    }

    clearAll() {
        this.finishActiveRecording();
        this.recordings = ReplayRecorder.emptySlots();
        Feedback.report("> Cleared all executes.", "cleared_replays");
        this.refreshUi();
    }

    /** Same body state (floats within 0.0001, flags exactly): such a frame isn't stored again. */
    private framesEqual(a: RecordingFrame | undefined, b: RecordingFrame): boolean {
        if (!a) return false;
        return ReplayRecorder.FRAME_FLOATS.every(k => Math.abs(a[k] - b[k]) < 0.0001) && ReplayRecorder.FRAME_FLAGS.every(k => a[k] === b[k]);
    }

    private captureRecordingFrame(pawn: CSPlayerPawn, rec: Recording, elapsed: number) {
        const pos = pawn.GetAbsOrigin();
        const ang = pawn.GetEyeAngles();
        const vel = pawn.GetAbsVelocity();
        const frame: RecordingFrame = {
            t: elapsed,
            x: pos.x, y: pos.y, z: pos.z,
            pitch: ang.pitch, yaw: ang.yaw, roll: ang.roll,
            vx: vel.x, vy: vel.y, vz: vel.z,
            // The body's stance, not the duck key: it is still ducked a moment after the key is let go.
            duck:    players.isPawnDucking(pawn) ? 1 : 0,
            defuser: pawn.HasDefuser() ? 1 : 0,
            inputs:  readInputs(pawn),
        };
        if (!this.framesEqual(rec.frames[rec.frames.length - 1], frame)) rec.frames.push(frame);
        const weapon = weapons.dataName(pawn.GetActiveWeapon());
        if (weapon && rec.weaponChanges[rec.weaponChanges.length - 1]?.weapon !== weapon) rec.weaponChanges.push({ time: elapsed, weapon });
    }

    /** The earlier recordings that play along while recording. */
    private playRecordingPreviews(now: number) {
        const preview = botPlayback.playAlong;
        const elapsed = now - preview.startTime;
        for (const session of preview.sessions) botPlayback.updateSession(session, elapsed, true);
    }

    /** One tick of a recording; it finishes by itself after exec_max_length. */
    private updateRecording(hostPawn: CSPlayerPawn | null, now: number, layout: HudLayout) {
        const elapsed = now - this.recordStartTime;
        if (elapsed >= SETTINGS.exec_max_length.value) {
            this.finishRecording();
        } else {
            for (const s of this.activeRecords) {
                const pawn = s.controller.IsValid() ? s.controller.GetPlayerPawn() : null;
                if (players.isValidEnt(pawn) && pawn.IsAlive()) this.captureRecordingFrame(pawn, s.rec, elapsed);
            }
            layout.SetDialogVariableString("pu_record_timer", "record_timer", TextUtil.formatClock(elapsed));
        }
        if (hostPawn) this.playRecordingPreviews(now);
    }

    update(pawn: CSPlayerPawn | null | undefined, now: number) {
        hudFeed.activeReplayTime = botPlayback.replayTime(now);
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        // A recording goes on without the host's pawn (others may be recorded); playback needs it.
        if (this.activeRecordSlot !== -1) this.updateRecording(pawn ?? null, now, layout);
        if (pawn) botPlayback.update(now);
    }
}

/** Bots that play recordings back: the replay, and the play-along of the earlier recordings while recording. */
class BotPlayback {
    private static readonly HELD_BUTTONS = ["duck", "shoot", "attack2", "use"] as const;
    private static readonly NO_HELD_BUTTONS: Readonly<HeldButtons> = { duck: false, shoot: false, attack2: false, use: false };
    /** A bot's plant is held on from this long before the recorded plant until this long after it (the bot plants late). */
    private static readonly PLANT_HOLD_BEFORE_SECONDS = 0.1;
    private static readonly PLANT_HOLD_AFTER_SECONDS = 0.5;
    /**
     * A bot presses 4 ticks and lets go 2 ticks after it is told (measured: `ent_create` 3 ticks, Kill 1, the bot's
     * sensor 0-1). So a button is held while the recording has it down in any frame RELEASE_LEAD_TICKS to PRESS_LEAD_TICKS
     * ahead; a gap of 1-2 ticks between presses is held through.
     */
    private static readonly PRESS_LEAD_TICKS = 4;
    private static readonly RELEASE_LEAD_TICKS = 2;
    /** Ticks a bot gets after an equip before its weapon is compared with the recording again. */
    private static readonly EQUIP_SETTLE_TICKS = 8;

    /**
     * The replay: `active` from its start until it ends or is aborted. `waiting`: its bots are being added and handed out
     * (start, or a loop restart after MANAGE changes); it doesn't advance meanwhile. Paused, its time stands at
     * `pausedAt - startTime`; unpausing moves `startTime` on by the pause.
     */
    replay: PlaybackSessions & { active: boolean, waiting: boolean, paused: boolean, pausedAt: number } = {
        active: false, waiting: false, paused: false, pausedAt: 0, sessions: [], startTime: 0, maxDuration: 0,
    };
    /** The play-along while recording. */
    playAlong: PlaybackSessions = { sessions: [], startTime: 0, maxDuration: 0 };
    /** Bumped when a replay starts or stops: bots that arrive for a replay that is over by then aren't used. */
    private generation = 0;

    isPaused(): boolean { return this.replay.active && this.replay.paused; }

    /** A replay plays (its bots are there): only then PAUSE does something. */
    canPause(): boolean { return this.replay.active && !this.replay.waiting; }

    /** The replay time (it stands while paused); null while no replay plays. */
    replayTime(now: number): number | null { return this.canPause() ? this.playbackElapsed(now) : null; }

    private playbackElapsed(now: number): number {
        const st = this.replay;
        return (st.paused ? st.pausedAt : now) - st.startTime;
    }

    /** Writes the replay's timer now (LOOP was switched: the other panel shows). */
    refreshTimer() {
        const st = this.replay;
        const layout = hudLayouts.getLayout();
        if (!layout || !st.active) return;
        const elapsed = st.waiting ? 0 : Math.max(0, this.playbackElapsed(Instance.GetGameTime()));
        replayRecorder.setPlaybackTimer(layout, elapsed, st.maxDuration);
    }

    /** Before the replay's countdown: a bot for each recording, on its start spot. Resolves whether any got one. */
    primeBots(recordings: Recording[], isCurrent: () => boolean): Promise<boolean> {
        if (recordings.length === 0) return Promise.resolve(false);
        return this.ensureBots(recordings).then((ok) => {
            if (!ok || !isCurrent()) return false;
            const { sessions } = this.buildSessions(recordings);
            for (const session of sessions) this.primeSession(session);
            return sessions.length > 0;
        });
    }

    /** The bot goes to the recording's first frame with its first weapon; false if it can't (dead, empty recording). */
    private primeSession(session: BotSession): boolean {
        const pawn = session.botPawn;
        const rec = session.recording;
        if (!players.isValidEnt(pawn) || !pawn.IsAlive() || rec.frames.length === 0) return false;
        const frame = rec.frames[0];
        const firstWeapon = rec.weaponChanges[0]?.time === 0 ? rec.weaponChanges[0].weapon : null;
        positions.teleport(pawn, { x: frame.x, y: frame.y, z: frame.z, pitch: frame.pitch, yaw: frame.yaw, ducking: !!frame.duck, weapon: firstWeapon }, false);
        session.frameIdx = 0;
        session.weaponIdx = 0;
        session.grenadeIdx = 0;
        session.initialized = true;
        session.held = { ...BotPlayback.NO_HELD_BUTTONS, duck: !!frame.duck };
        session.lastInspectState = false;
        session.lastDefuserState = !!frame.defuser;
        pawn.SetHasDefuser(!!frame.defuser);
        session.planting = false;
        session.finished = false;
        session.equipWaitTicks = BotPlayback.EQUIP_SETTLE_TICKS;
        session.plantInputsOffUntil = 0;
        return true;
    }

    private createSession(recording: Recording, controller: CSPlayerController, pawn: CSPlayerPawn): BotSession {
        return {
            recording, botController: controller, botPawn: pawn, frameIdx: 0, weaponIdx: 0, grenadeIdx: 0, initialized: false, dead: false,
            held: { ...BotPlayback.NO_HELD_BUTTONS }, lastInspectState: false, lastDefuserState: false, planting: false, finished: false, equipWaitTicks: 0,
            plantInputsOffUntil: 0,
        };
    }

    /** The bot may have respawned: the session takes its current pawn if alive. Whether the session has a living pawn. */
    private refreshBotPawn(session: BotSession): boolean {
        const ctrl = session.botController;
        const fresh = players.isValidEnt(ctrl) ? ctrl.GetPlayerPawn() : null;
        if (players.isValidEnt(fresh) && fresh.IsAlive()) session.botPawn = fresh;
        return players.isValidEnt(session.botPawn) && session.botPawn.IsAlive();
    }

    /** A bot per recording: one of its team, else any free one. */
    private buildSessions(recordings: Recording[]): { sessions: BotSession[], maxDuration: number } {
        const allBots = players.getBots();
        const used = new Set<CSPlayerController>();
        const sessions: BotSession[] = [];
        let maxDuration = 0;
        for (const rec of recordings) {
            const team = players.normalizeTeam(rec.team);
            const ctrl = allBots.find(b => b.GetTeamNumber() === team && !used.has(b)) ?? allBots.find(b => !used.has(b));
            if (!players.isValidEnt(ctrl)) continue;
            used.add(ctrl);
            const pawn = ctrl.GetPlayerPawn();
            if (!players.isValidEnt(pawn)) continue;
            sessions.push(this.createSession(rec, ctrl, pawn));
            maxDuration = Math.max(maxDuration, rec.duration);
        }
        return { sessions, maxDuration };
    }

    /** The play-along while recording (it starts once its bots are there, unless the recording is over by then). */
    startPlayAlong(recordings: Recording[]) {
        this.stopPlayAlong();
        if (recordings.length === 0) return;
        const expectedSlot = replayRecorder.activeRecordSlot;
        this.ensureBots(recordings).then((ok) => {
            if (!ok || replayRecorder.activeRecordSlot !== expectedSlot) return;
            const { sessions, maxDuration } = this.buildSessions(recordings);
            const primed = sessions.filter(s => this.primeSession(s));
            if (primed.length === 0) return;
            this.playAlong.sessions = primed;
            this.playAlong.startTime = Instance.GetGameTime();
            this.playAlong.maxDuration = maxDuration;
            Console.Log(`> Replaying ${primed.length} previous bot recording(s) during new recording.`);
        });
    }

    /** Frees the bots of `playback` (their buttons go up) and resets its timing. */
    private releasePlaybackSessions(playback: PlaybackSessions) {
        for (const session of playback.sessions) {
            const ctrl = session.botController;
            if (players.isValidEnt(ctrl)) bots.clearButtonsOf(ctrl.GetPlayerSlot());
        }
        playback.sessions = [];
        playback.startTime = 0;
        playback.maxDuration = 0;
    }

    stopPlayAlong() {
        this.releasePlaybackSessions(this.playAlong);
    }

    private ensureBots(recordings: Recording[]): Promise<boolean> {
        return botManager.ensure(recordings.map(rec => players.normalizeTeam(rec.team)), n => `> Spawning ${n} bot(s) for playback...`);
    }

    /** Starts the replay: it waits for its bots (added if needed), then plays from 0. */
    startReplay(recordings: Recording[]) {
        this.stopReplay();
        GrenadeCatalog.killAll();
        const st = this.replay;
        this.generation++;
        st.active = true;
        st.waiting = true;
        st.paused = false;
        st.sessions = [];
        st.startTime = Instance.GetGameTime();
        st.maxDuration = Math.max(0, ...recordings.map(r => r.duration));
        this.refreshTimer();
        replayRecorder.refreshPlaybackIndicator();
        replayRecorder.refreshUi();
        this.loadSessions(recordings, true);
    }

    /**
     * Hands out the bots once there are enough, puts them on their start spots and plays from 0. At the start a bot that
     * can't go there (dead) is left out; at a loop restart it joins once it is back.
     */
    private loadSessions(recordings: Recording[], firstRun: boolean) {
        const gen = this.generation;
        this.ensureBots(recordings).then((ok) => {
            const st = this.replay;
            if (gen !== this.generation || !st.active) return;
            if (!ok) {
                Feedback.error("Could not obtain the bots needed for playback.");
                this.stopReplay();
                return;
            }
            const { sessions, maxDuration } = this.buildSessions(recordings);
            const primed = sessions.filter(s => this.primeSession(s));
            if (sessions.length === 0 || (firstRun && primed.length === 0)) {
                Feedback.error(sessions.length === 0 ? "No usable bot available for playback." : "Could not prime any bot for playback.");
                this.stopReplay();
                return;
            }
            st.sessions = firstRun ? primed : sessions;
            st.maxDuration = maxDuration;
            st.startTime = Instance.GetGameTime();
            st.waiting = false;
            if (firstRun) Feedback.success(`> Playing ${primed.length} bot execute(s)${replayRecorder.loopEnabled ? " (LOOP)" : ""}...`);
            this.refreshTimer();
            replayRecorder.refreshUi();
        });
    }

    stopReplay() {
        const st = this.replay;
        if (!st.active) return;
        this.generation++;
        st.active = false;
        st.waiting = false;
        st.paused = false;
        this.releasePlaybackSessions(st);
        replayRecorder.refreshPlaybackIndicator();
        replayRecorder.refreshUi();
    }

    /** Every tick of a replay; when all bots are done (or dead) it loops or ends. Paused, the bots are held in place. */
    update(now: number) {
        const st = this.replay;
        if (!st.active || st.waiting) return;
        const elapsed = this.playbackElapsed(now);
        const layout = hudLayouts.getLayout();
        if (layout) replayRecorder.setPlaybackTimer(layout, elapsed, st.maxDuration);
        if (st.paused) {
            for (const session of st.sessions) this.holdPausedSession(session);
            return;
        }
        for (const session of st.sessions) this.updateSession(session, elapsed, false);
        const allDone = st.sessions.every(s => s.dead || (s.frameIdx >= s.recording.frames.length - 1 && s.grenadeIdx >= s.recording.grenades.length));
        if (!allDone && elapsed <= st.maxDuration + 1.0) return;
        if (replayRecorder.loopEnabled) this.restartLoop(now);
        else this.stopReplay();
    }

    /** LOOP: starts over without a countdown. If MANAGE changed which recordings play, the bots are handed out again. */
    private restartLoop(now: number) {
        const st = this.replay;
        GrenadeCatalog.killAll();
        const wanted = replayRecorder.getPlayableRecordings();
        if (wanted.length === 0) {
            Feedback.error("Loop stopped: no active recordings left.");
            this.stopReplay();
            return;
        }
        const unchanged = wanted.length === st.sessions.length && wanted.every(rec => st.sessions.some(s => s.recording === rec));
        if (!unchanged) {
            this.releasePlaybackSessions(st);
            st.waiting = true;
            st.maxDuration = Math.max(...wanted.map(r => r.duration));
            this.refreshTimer();
            Console.Log(`> Loop: playing ${wanted.length} active recording(s) from now on.`);
            this.loadSessions(wanted, false);
            return;
        }
        for (const session of st.sessions) {
            // What the bot still holds goes up first (a run cut off at its time limit can end with buttons down).
            if (players.isValidEnt(session.botController)) bots.clearButtonsOf(session.botController.GetPlayerSlot());
            session.held = { ...BotPlayback.NO_HELD_BUTTONS };
            session.dead = false;
            session.finished = false;
            session.initialized = false;   // primed once its bot is back if it can't be now
            this.refreshBotPawn(session);
            this.primeSession(session);
        }
        st.startTime = now;
    }

    /** Pauses / unpauses; returns whether it is paused now. */
    togglePause(): boolean {
        const st = this.replay;
        const now = Instance.GetGameTime();
        if (st.paused) {
            // It goes on where it stood; what the recording holds is pressed again on the next tick (applyHeld).
            st.startTime += now - st.pausedAt;
            st.paused = false;
        } else {
            st.paused = true;
            st.pausedAt = now;
            for (const session of st.sessions) this.releaseForPause(session);
        }
        return st.paused;
    }

    /**
     * Paused: attack / attack2 / use go up (a spraying bot stops), duck stays; a plant and a defuse go on. A grenade with
     * the pin pulled is thrown by this: OnGrenadeThrow removes it, `holdPausedSession` gives a new one.
     */
    private releaseForPause(session: BotSession) {
        if (session.dead || session.finished || !session.initialized) return;
        const pawn = session.botPawn;
        if (!players.isValidEnt(pawn) || !pawn.IsAlive()) return;
        const keepUse = session.held.use && BotPlayback.isDefusing(pawn);
        this.applyHeld(session, { duck: session.held.duck, shoot: false, attack2: false, use: keepUse }, session.planting);
    }

    private static isDefusing(pawn: CSPlayerPawn): boolean {
        return (EntityUtil.findByClass("planted_c4") as CSPlantedC4[]).some(c => c.IsValid() && c.GetDefuser() === pawn);
    }

    /** Every paused tick: the bot stays at its frame's spot and view with the recording's weapon (not while planting). */
    private holdPausedSession(session: BotSession) {
        if (session.dead || session.finished || !session.initialized) return;
        const pawn = session.botPawn;
        if (!players.isValidEnt(pawn) || !pawn.IsAlive()) { session.dead = true; return; }
        const frame = session.recording.frames[session.frameIdx];
        if (!frame) return;
        pawn.Move({ position: { x: frame.x, y: frame.y, z: frame.z }, angles: { pitch: 0, yaw: frame.yaw, roll: 0 }, velocity: { x: 0, y: 0, z: 0 } });
        pawn.SetEyeAngles({ pitch: frame.pitch, yaw: frame.yaw, roll: frame.roll });
        if (!session.planting) this.keepRecordedWeapon(session, pawn);
    }

    /** The running session this pawn plays back, if any. */
    private sessionOf(pawn: Entity): BotSession | undefined {
        for (const list of [this.replay.sessions, this.playAlong.sessions]) {
            const session = list.find(s => !s.dead && s.initialized && s.botPawn === pawn);
            if (session) return session;
        }
        return undefined;
    }

    isPlayingBack(pawn: Entity): boolean { return this.sessionOf(pawn) !== undefined; }

    /** OnBombPlantStart / OnBombPlantAbort of a replaying bot. */
    setPlanting(pawn: Entity, planting: boolean) {
        const session = this.sessionOf(pawn);
        if (session) session.planting = planting;
    }

    /**
     * OnBombPlant of a replaying bot. If the recording's plant is still to come (the bot planted on while paused), attack
     * and use stay up until then: the bot has its next weapon in hand by now, and the plant buttons would make it shoot.
     */
    onPlantCompleted(pawn: Entity) {
        const session = this.sessionOf(pawn);
        if (!session) return;
        session.planting = false;
        const now = Instance.GetGameTime();
        const elapsed = this.replay.sessions.includes(session) ? this.playbackElapsed(now) : now - this.playAlong.startTime;
        const recordedPlant = session.recording.plants.find(t => t >= elapsed - BotPlayback.PLANT_HOLD_BEFORE_SECONDS);
        if (recordedPlant === undefined || recordedPlant <= elapsed) return;
        session.plantInputsOffUntil = recordedPlant + BotPlayback.PLANT_HOLD_AFTER_SECONDS;
        this.applyHeld(session, { ...session.held, shoot: false, use: false });
    }

    /** The inputs the recording shows now for a replaying bot (null: it plays nothing back); paused, what it holds. */
    getPlaybackInputs(pawn: CSPlayerPawn): number | null {
        const session = this.sessionOf(pawn);
        if (!session) return null;
        if (this.isPaused() && this.replay.sessions.includes(session)) {
            const h = session.held;
            return (h.duck ? CSInputs.DUCK : 0) | (h.shoot ? CSInputs.ATTACK : 0) | (h.attack2 ? CSInputs.ATTACK2 : 0) | (h.use ? CSInputs.USE : 0);
        }
        return session.recording.frames[session.frameIdx]?.inputs ?? null;
    }

    /** One tick of a session; past its recording's end the bot lets go of everything while the others play on. */
    updateSession(session: BotSession, elapsed: number, playSounds: boolean = false) {
        if (session.finished) return;
        this.playSession(session, elapsed, playSounds);
        if (elapsed > session.recording.duration) {
            session.finished = true;
            if (!session.dead) this.applyHeld(session, BotPlayback.NO_HELD_BUTTONS);
        }
    }

    /** Each button where `want` differs from what the bot holds; with `holdPlant`, attack and use aren't let go. */
    private applyHeld(session: BotSession, want: Readonly<HeldButtons>, holdPlant = false) {
        const pawn = session.botPawn, ctrl = session.botController;
        const hasCtrl = players.isValidEnt(ctrl);
        for (const button of BotPlayback.HELD_BUTTONS) {
            const on = want[button];
            if (on === session.held[button]) continue;
            if (!on && holdPlant && (button === "shoot" || button === "use")) continue;
            if (hasCtrl) bots.buttons[button].set(pawn, ctrl, on);
            session.held[button] = on;
        }
    }

    /**
     * Keeps the bot on the recording's weapon: its own real throws use its grenades up and the game switches weapons by
     * itself. Never the C4 (a planted bomb must not come back).
     */
    private keepRecordedWeapon(session: BotSession, pawn: CSPlayerPawn) {
        if (session.equipWaitTicks > 0) { session.equipWaitTicks--; return; }
        const weapon = session.recording.weaponChanges[session.weaponIdx - 1]?.weapon;
        if (!weapon || weapon === "weapon_c4" || weapons.isHolding(pawn, weapon)) return;
        weapons.equip(pawn, weapon);
        session.equipWaitTicks = BotPlayback.EQUIP_SETTLE_TICKS;
    }

    private playSession(session: BotSession, elapsed: number, playSounds: boolean) {
        const rec = session.recording;
        if (session.dead) return;
        if (!players.isValidEnt(session.botPawn) || !session.botPawn.IsAlive()) {
            // A bot that dies stays out; one that wasn't there at the start joins once it is.
            if (session.initialized) { session.dead = true; return; }
            if (!this.refreshBotPawn(session)) return;
        }
        if (!session.initialized && !this.primeSession(session)) return;
        const pawn = session.botPawn;
        // The bot plants a few ticks behind the recording: while it plants around a recorded plant, what would cancel its
        // plant (another weapon, attack / use up) waits. A fake plant (none completed in the recording) is cancelled as recorded.
        const holdPlant = session.planting && rec.plants.some(t => elapsed >= t - BotPlayback.PLANT_HOLD_BEFORE_SECONDS && elapsed <= t + BotPlayback.PLANT_HOLD_AFTER_SECONDS);
        if (!holdPlant) {
            const weaponIdx = session.weaponIdx;
            session.weaponIdx = ReplayRecorder.fireDue(rec.weaponChanges, weaponIdx, elapsed, wc => weapons.equip(pawn, wc.weapon));
            if (session.weaponIdx !== weaponIdx) session.equipWaitTicks = BotPlayback.EQUIP_SETTLE_TICKS;
            else this.keepRecordedWeapon(session, pawn);
        }
        session.grenadeIdx = ReplayRecorder.fireDue(rec.grenades, session.grenadeIdx, elapsed, g => throwTracker.spawnReplayGrenade(pawn, g, playSounds));
        const frames = rec.frames;
        if (frames.length === 0) return;
        let frameIdx = session.frameIdx;
        while (frameIdx < frames.length - 1 && frames[frameIdx + 1].t <= elapsed) frameIdx++;
        const frame = frames[frameIdx];
        // Held buttons: the frames RELEASE_LEAD_TICKS to PRESS_LEAD_TICKS ahead.
        let aheadInputs = 0, aheadDuck = false;
        for (let k = BotPlayback.RELEASE_LEAD_TICKS, idx = frameIdx; k <= BotPlayback.PRESS_LEAD_TICKS; k++) {
            while (idx < frames.length - 1 && frames[idx + 1].t <= elapsed + k / 64) idx++;
            aheadInputs |= frames[idx].inputs;
            aheadDuck ||= !!frames[idx].duck;
        }
        const ahead = (input: CSInputs) => (aheadInputs & input) !== 0;
        const want: HeldButtons = { duck: aheadDuck, shoot: ahead(CSInputs.ATTACK), attack2: ahead(CSInputs.ATTACK2), use: ahead(CSInputs.USE) };
        // The bot's plant is done already (planted on while paused): the recording's plant buttons stay up.
        if (elapsed < session.plantInputsOffUntil) { want.shoot = false; want.use = false; }
        this.applyHeld(session, want, holdPlant);
        // The kit follows the recording's changes (bought, picked up ...).
        const wantDefuser = !!frame.defuser;
        if (wantDefuser !== session.lastDefuserState) {
            pawn.SetHasDefuser(wantDefuser);
            session.lastDefuserState = wantDefuser;
        }
        // Inspecting is one press: each new press in the recording is one inspect.
        const ctrl = session.botController;
        const wantInspect = (frame.inputs & CSInputs.LOOK_AT_WEAPON) !== 0;
        if (wantInspect && !session.lastInspectState && players.isValidEnt(ctrl)) bots.buttons.inspect.pressOnce(pawn, ctrl);
        session.lastInspectState = wantInspect;
        pawn.Move({ position: { x: frame.x, y: frame.y, z: frame.z }, angles: { pitch: 0, yaw: frame.yaw, roll: 0 }, velocity: { x: frame.vx, y: frame.vy, z: frame.vz } });
        pawn.SetEyeAngles({ pitch: frame.pitch, yaw: frame.yaw, roll: frame.roll });
        session.frameIdx = frameIdx;
    }
}

/** The countdown in front of a recording or a replay: a number in a ring, a beep a second; the players stand still. */
class Countdown {
    /** The ring around the number (pu_countdown_segment_0..23, clockwise from the top): it empties once per second. */
    private static readonly SEGMENTS = 24;

    isActive = false;
    /** Seconds (exec_countdown_seconds when it starts). */
    duration = 3;
    private startTime = 0;
    private onComplete: (() => void) | null = null;
    private options: CountdownOptions | null = null;
    private lastBeepSecond = -1;

    private showIndicator(options: CountdownOptions) {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        if (options.showIndicator === "rec") {
            layout.SetHasClass("pu_record_status", "Hidden", false);
            layout.SetDialogVariableString("pu_record_timer", "record_timer", "--:--");
            replayRecorder.setRecordPrev(layout);
        } else if (options.showIndicator === "replay") {
            replayRecorder.showCountdownIndicator(options.maxDuration ?? 0);
        }
    }

    /** The countdown runs in front of this: "rec" a recording, "replay" a replay. */
    isFor(indicator: string): boolean { return this.isActive && this.options?.showIndicator === indicator; }

    start(onComplete: () => void, options: CountdownOptions = {}) {
        const wasActive = this.isActive;
        this.isActive = true;
        this.startTime = Instance.GetGameTime();
        this.duration = SETTINGS.exec_countdown_seconds.value;
        this.onComplete = onComplete;
        this.lastBeepSecond = -1;
        this.options = options;
        if (!wasActive) players.toggleFreeze(true, options.freeze);
        this.showIndicator(options);
        this.render();
    }

    /** Returns what was to run after it. */
    stop({ finished = false }: { finished?: boolean } = {}): (() => void) | null {
        if (!this.isActive) return null;
        const onComplete = this.onComplete;
        this.isActive = false;
        this.onComplete = null;
        this.options = null;
        players.toggleFreeze(false);
        if (finished) Sounds.play("counter_beep_done");
        hudLayouts.setClass("pu_countdown", "Show", false);
        return onComplete;
    }

    private render() {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        const left = Math.max(0, this.duration - (Instance.GetGameTime() - this.startTime));
        const second = Math.ceil(left);
        layout.SetDialogVariableString("pu_countdown", "countdown_text", String(second));
        const lit = Math.ceil(Countdown.SEGMENTS * (left - second + 1));   // the part of this second that is left
        for (let i = 0; i < Countdown.SEGMENTS; i++) hudLayouts.setCachedClass(layout, `pu_countdown_segment_${i}`, "Off", i >= lit);
        layout.SetHasClass("pu_countdown", "Show", true);
    }

    update(now: number) {
        if (!this.isActive) return;
        const remaining = this.duration - (now - this.startTime);
        if (remaining <= 0) {
            this.stop({ finished: true })?.();
            return;
        }
        const second = Math.ceil(remaining);
        if (second !== this.lastBeepSecond) {
            Sounds.play("counter_beep");
            this.lastBeepSecond = second;
        }
        this.render();
    }
}

// ============================================================================
// SAVE DATA CODECS: compact binary packed into base64 strings
// ============================================================================
// Saved positions and the grenade history are one base64 string each per map (varints, zigzag for signed ones):
//   positions: version | string table (weapons) | count | (x | y | z | pitch | yaw | flags)*
//              flags = ducking | team << 1 | (weapon# + 1) << 3
//   grenades:  version | string table (names, throw labels) | count | (type | thrower# | throwLabel# | airTime+1 (0 =
//              unknown) | position | pitch | yaw | velocity | angularVelocity | throwYaw | throwPitch | throwerPos |
//              trail length | trail residuals)*
// Numbers are quantised first, so a decode gives the quantised values back exactly. Roll is always 0 and not stored. A
// trail point is stored as its difference to the linear extrapolation 2*p[n-1] - p[n-2]: 1-2 bytes per axis.
const POSITION_SAVE_VERSION = 1;
const GRENADE_SAVE_PRECISION = 10000;   // step of 0.0001 -> max rounding error 0.00005
const GRENADE_SAVE_VERSION = 2;         // bump whenever the layout or the precision changes
const GRENADE_SAVE_MAX_CHARS = 262144;  // soft cap per map; the oldest grenades are dropped first
const GRENADE_SAVE_MIN_INTERVAL_SECONDS = 1.0;  // between writes
const GRENADE_SAVE_MAX_PATH = 100000;   // sanity limit while decoding
const REPLAY_SAVE_VERSION = 4;          // replay export format; bump whenever the layout or the precision changes (older ones are not read)
const REPLAY_TIME_PRECISION = 16777216; // 2^24 per second: lossless for float32 game times (see RecordingCodec)
const REPLAY_POS_PRECISION = 1000;      // frame positions, step 0.001 units
const REPLAY_ANG_PRECISION = 1000;      // frame view angles, step 0.001 degrees
const REPLAY_VEL_PRECISION = 100;       // frame velocities, step 0.01 units/s
const REPLAY_MAX_ENTRIES = 1000000;     // sanity limit per list while decoding
const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const B64_LOOKUP: Record<string, number> = (() => {
    const map: Record<string, number> = {};
    for (let i = 0; i < B64_ALPHABET.length; i++) map[B64_ALPHABET[i]] = i;
    return map;
})();

class ByteWriter {
    readonly bytes: number[] = [];

    /** Unsigned LEB128 varint (7 bits per byte). */
    uint(n: number) {
        while (n >= 128) {
            this.bytes.push((n % 128) + 128);
            n = Math.floor(n / 128);
        }
        this.bytes.push(n);
    }

    /** Signed varint via zigzag: 0, -1, 1, -2, 2 -> 0, 1, 2, 3, 4. */
    int(n: number) { this.uint(ByteWriter.zigzag(n)); }

    /** A signed varint with a flag in its lowest bit: values from -31 to 31 still take one byte. */
    intAndFlag(n: number, flag: boolean) { this.uint(ByteWriter.zigzag(n) * 2 + (flag ? 1 : 0)); }

    private static zigzag(n: number): number { return n < 0 ? -2 * n - 1 : 2 * n; }

    static toBase64(bytes: number[]): string {
        const A = B64_ALPHABET;
        const out: string[] = [];
        let i = 0;
        for (; i + 2 < bytes.length; i += 3) {
            const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
            out.push(A[n >> 18] + A[(n >> 12) & 63] + A[(n >> 6) & 63] + A[n & 63]);
        }
        const rest = bytes.length - i;
        if (rest === 1) {
            const n = bytes[i] << 16;
            out.push(A[n >> 18] + A[(n >> 12) & 63]);
        } else if (rest === 2) {
            const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
            out.push(A[n >> 18] + A[(n >> 12) & 63] + A[(n >> 6) & 63]);
        }
        return out.join("");
    }
}

class ByteReader {
    private readonly bytes: number[];
    private pos = 0;
    constructor(bytes: number[]) { this.bytes = bytes; }

    static fromBase64(str: string): ByteReader {
        const out: number[] = [];
        let acc = 0;
        let bits = 0;
        for (let i = 0; i < str.length; i++) {
            const v = B64_LOOKUP[str[i]];
            if (v === undefined) throw new Error("invalid character in save data");
            acc = (acc << 6) | v;
            bits += 6;
            if (bits >= 8) {
                bits -= 8;
                out.push((acc >> bits) & 255);
                acc &= (1 << bits) - 1;
            }
        }
        return new ByteReader(out);
    }

    uint(): number {
        let result = 0;
        let mul = 1;
        for (let i = 0; i < 8; i++) {
            if (this.pos >= this.bytes.length) throw new Error("unexpected end of data");
            const b = this.bytes[this.pos++];
            result += (b & 127) * mul;
            if (b < 128) return result;
            mul *= 128;
        }
        throw new Error("varint too long");
    }

    int(): number { return ByteReader.unzigzag(this.uint()); }

    /** Reads what `ByteWriter.intAndFlag` wrote. */
    intAndFlag(): [value: number, flag: boolean] {
        const u = this.uint();
        const flag = u % 2 === 1;
        return [ByteReader.unzigzag((u - (flag ? 1 : 0)) / 2), flag];
    }

    private static unzigzag(u: number): number { return u % 2 === 1 ? -(u + 1) / 2 : u / 2; }
}

/** De-duplicates repeated strings: entries store a small index instead of the text. */
class StringTable {
    readonly list: string[] = [];
    private readonly index = new Map<string, number>();

    intern(s: string): number {
        let i = this.index.get(s);
        if (i === undefined) { i = this.list.length; this.list.push(s); this.index.set(s, i); }
        return i;
    }

    write(w: ByteWriter) {
        w.uint(this.list.length);
        for (const s of this.list) {
            w.uint(s.length);
            for (let i = 0; i < s.length; i++) w.uint(s.charCodeAt(i));
        }
    }

    static read(r: ByteReader): string[] {
        const list: string[] = [];
        const count = r.uint();
        for (let i = 0; i < count; i++) {
            const len = r.uint();
            let s = "";
            for (let j = 0; j < len; j++) s += String.fromCharCode(r.uint());
            list.push(s);
        }
        return list;
    }
}

class PositionCodec {
    static encode(entries: TeleportEntry[]): string {
        const P = POSITION_PRECISION;
        const q = (v: number) => Math.round(v * P) || 0;   // `|| 0` also turns NaN / -0 into 0
        const strings = new StringTable();
        const body = new ByteWriter();
        body.uint(entries.length);
        for (const e of entries) {
            body.int(q(e.x)); body.int(q(e.y)); body.int(q(e.z));
            body.int(q(e.pitch)); body.int(q(e.yaw));
            const weapon = e.weapon ? strings.intern(e.weapon) + 1 : 0;
            body.uint((e.ducking ? 1 : 0) | (((e.team ?? 0) & 3) << 1) | (weapon << 3));
        }
        const head = new ByteWriter();
        head.uint(POSITION_SAVE_VERSION);
        strings.write(head);
        return ByteWriter.toBase64(head.bytes.concat(body.bytes));
    }

    /** Unpacks a string made by `encode`. Damaged data yields the entries that could still be read. */
    static decode(packed: string): TeleportEntry[] {
        const P = POSITION_PRECISION;
        const out: TeleportEntry[] = [];
        try {
            const r = ByteReader.fromBase64(packed);
            if (r.uint() !== POSITION_SAVE_VERSION) return out;
            const strings = StringTable.read(r);
            const count = r.uint();
            for (let i = 0; i < count && out.length < MAX_SAVED_POSITIONS; i++) {
                const x = r.int() / P, y = r.int() / P, z = r.int() / P;
                const pitch = r.int() / P, yaw = r.int() / P;
                const flags = r.uint();
                const weaponIdx = Math.floor(flags / 8);
                out.push({
                    x, y, z, pitch, yaw,
                    ducking: (flags & 1) === 1,
                    team: (flags >> 1) & 3,
                    weapon: weaponIdx > 0 ? (strings[weaponIdx - 1] ?? null) : null,
                });
            }
        } catch (e) {
            Console.Log(`> Saved positions are truncated or damaged; recovered ${out.length} (${e}).`);
        }
        return out;
    }
}

class GrenadeHistoryCodec {
    /**
     * Each entry's bytes after its type and two strings (whose numbers depend on the other entries), made once and reused
     * by every later save while its trail and air time stay the same: they only change while the grenade still flies.
     */
    private static readonly tails = new WeakMap<GrenadeHistoryEntry, { pathLength: number, airTime: number | null, bytes: number[] }>();

    /** Encodes an entry ahead of a save (see tails), so the save itself only has to join. */
    static prepare(e: GrenadeHistoryEntry) { GrenadeHistoryCodec.tailOf(e); }

    private static tailOf(e: GrenadeHistoryEntry): number[] {
        const cached = GrenadeHistoryCodec.tails.get(e);
        if (cached && cached.pathLength === e.path.length && cached.airTime === e.airTime) return cached.bytes;

        const P = GRENADE_SAVE_PRECISION;
        const q = (v: number) => Math.round(v * P) || 0;
        const w = new ByteWriter();
        const vec = (v: Vec3) => { w.int(q(v.x)); w.int(q(v.y)); w.int(q(v.z)); };

        w.uint(e.airTime === null ? 0 : Math.max(0, q(e.airTime)) + 1);
        vec(e.position);
        w.int(q(e.angles.pitch)); w.int(q(e.angles.yaw));
        vec(e.velocity);
        vec(e.angularVelocity);
        w.int(q(e.yaw)); w.int(q(e.pitch));
        vec(e.throwerPos);

        // trail: p1 = previous point, p2 = the one before. The first point is predicted from the throw position.
        let p1x = q(e.position.x), p1y = q(e.position.y), p1z = q(e.position.z);
        let p2x = p1x, p2y = p1y, p2z = p1z;
        w.uint(e.path.length);
        for (const pt of e.path) {
            const x = q(pt.x), y = q(pt.y), z = q(pt.z);
            w.int(x - (2 * p1x - p2x));
            w.int(y - (2 * p1y - p2y));
            w.int(z - (2 * p1z - p2z));
            p2x = p1x; p2y = p1y; p2z = p1z;
            p1x = x;   p1y = y;   p1z = z;
        }
        GrenadeHistoryCodec.tails.set(e, { pathLength: e.path.length, airTime: e.airTime, bytes: w.bytes });
        return w.bytes;
    }

    /** Packs the history (newest first). If the result would exceed `maxChars`, the oldest entries are dropped. */
    static encode(entries: GrenadeHistoryEntry[], maxChars: number = Infinity): string {
        const strings = new StringTable();
        const encoded = entries.map(e => {
            const w = new ByteWriter();
            w.uint(e.type as number);
            w.uint(strings.intern(e.throwerName));
            w.uint(strings.intern(e.displayThrow));
            const tail = GrenadeHistoryCodec.tailOf(e);
            return { head: w.bytes, tail, length: w.bytes.length + tail.length };
        });

        const head = new ByteWriter();
        head.uint(GRENADE_SAVE_VERSION);
        strings.write(head);

        const maxBytes = Math.floor(maxChars * 3 / 4);
        let used = head.bytes.length + 5;                  // + room for the entry-count varint
        let keep = 0;
        while (keep < encoded.length && (keep === 0 || used + encoded[keep].length <= maxBytes)) {
            used += encoded[keep].length;
            keep++;
        }

        const body = new ByteWriter();
        body.uint(keep);
        const pieces = [body.bytes];
        for (let i = 0; i < keep; i++) pieces.push(encoded[i].head, encoded[i].tail);
        return ByteWriter.toBase64(head.bytes.concat(...pieces));
    }

    /** Unpacks a string made by `encode`. Truncated or damaged data yields the entries that could still be read. */
    static decode(packed: string): GrenadeHistoryEntry[] {
        const P = GRENADE_SAVE_PRECISION;
        const out: GrenadeHistoryEntry[] = [];
        try {
            const r = ByteReader.fromBase64(packed);
            if (r.uint() !== GRENADE_SAVE_VERSION) return out;
            const strings = StringTable.read(r);

            const vec = (): Vec3 => ({ x: r.int() / P, y: r.int() / P, z: r.int() / P });
            const count = r.uint();
            for (let n = 0; n < count; n++) {
                const type = r.uint() as GrenadeType;
                const throwerName = strings[r.uint()] ?? "Unknown";
                const displayThrow = strings[r.uint()] ?? "UNKNOWN THROW";
                const air = r.uint();
                const px = r.int(), py = r.int(), pz = r.int();
                const position = { x: px / P, y: py / P, z: pz / P };
                const angles = { pitch: r.int() / P, yaw: r.int() / P, roll: 0 };
                const velocity = vec();
                const angularVelocity = vec();
                const yaw = r.int() / P;
                const pitch = r.int() / P;
                const throwerPos = vec();

                const pathLen = r.uint();
                if (pathLen > GRENADE_SAVE_MAX_PATH) throw new Error("implausible trail length");
                const path: Vec3[] = [];
                let p1x = px, p1y = py, p1z = pz;
                let p2x = p1x, p2y = p1y, p2z = p1z;
                for (let i = 0; i < pathLen; i++) {
                    const x = r.int() + 2 * p1x - p2x;
                    const y = r.int() + 2 * p1y - p2y;
                    const z = r.int() + 2 * p1z - p2z;
                    path.push({ x: x / P, y: y / P, z: z / P });
                    p2x = p1x; p2y = p1y; p2z = p1z;
                    p1x = x;   p1y = y;   p1z = z;
                }

                const def = GrenadeCatalog.defByType(type);
                if (!def) continue;
                out.push({
                    type, grenadeKey: def.key, grenadeName: def.name ?? def.typeName,
                    position, angles, velocity, angularVelocity,
                    yaw, pitch, throwerName, throwerPos, displayThrow,
                    spawnTime: 0,                                   // game time is meaningless across sessions
                    airTime: air === 0 ? 0 : (air - 1) / P,
                    path,
                });
            }
        } catch (e) {
            Console.Log(`> Grenade history save data is truncated or damaged; recovered ${out.length} entries (${e}).`);
        }
        return out;
    }
}

/**
 * One recording in the replay export, encoded like the save data (URL-safe base64, safe in a console line): version |
 * weapon string table | team | duration | weapon changes | grenades | frames | plants (each list: count, then entries).
 * A frame's state (inputs bits 0-12, duck 13, kit 14) is written only when it changes. Times at 2^-24 s are exact for
 * float32 game times: a rounded time made playback stall one tick and skip a frame the next.
 */
class RecordingCodec {
    /** Bits a mask of `ALL_INPUTS` can use. */
    private static readonly INPUT_MASK_BITS = 13;
    /** The bits of a frame's state above its inputs. */
    private static readonly STATE_DUCK = 1 << RecordingCodec.INPUT_MASK_BITS;
    private static readonly STATE_KIT  = 1 << (RecordingCodec.INPUT_MASK_BITS + 1);

    private static frameState(f: RecordingFrame): number {
        return f.inputs | (f.duck ? RecordingCodec.STATE_DUCK : 0) | (f.defuser ? RecordingCodec.STATE_KIT : 0);
    }

    static encode(rec: Recording): string {
        const T = REPLAY_TIME_PRECISION, POS = REPLAY_POS_PRECISION, ANG = REPLAY_ANG_PRECISION;
        const VEL = REPLAY_VEL_PRECISION, G = GRENADE_SAVE_PRECISION;
        const q = (v: number, p: number) => Math.round(v * p) || 0;   // `|| 0` also turns NaN / -0 into 0
        const strings = new StringTable();
        const body = new ByteWriter();

        body.uint(rec.team);
        body.uint(Math.max(0, q(rec.duration, T)));

        body.uint(rec.weaponChanges.length);
        let prevT = 0;
        for (const w of rec.weaponChanges) {
            const t = q(w.time, T);
            body.int(t - prevT); prevT = t;
            body.uint(w.weapon ? strings.intern(w.weapon) + 1 : 0);
        }

        body.uint(rec.grenades.length);
        prevT = 0;
        for (const g of rec.grenades) {
            const t = q(g.time, T);
            body.int(t - prevT); prevT = t;
            body.uint(g.type as number);
            for (const v of [g.position, g.velocity, g.angularVelocity]) {
                body.int(q(v.x, G)); body.int(q(v.y, G)); body.int(q(v.z, G));
            }
            body.int(q(g.angles.pitch, G)); body.int(q(g.angles.yaw, G)); body.int(q(g.angles.roll, G));
        }

        body.uint(rec.frames.length);
        prevT = 0;
        let prevDt = 0;
        let p1 = [0, 0, 0], p2 = [0, 0, 0], ang = [0, 0, 0], vel = [0, 0, 0];
        let prevState = 0;
        rec.frames.forEach((f, i) => {
            const t = q(f.t, T);
            const state = RecordingCodec.frameState(f);
            body.intAndFlag((t - prevT) - prevDt, state !== prevState);   // time step relative to the previous step
            if (state !== prevState) { body.uint(state); prevState = state; }
            prevDt = t - prevT; prevT = t;

            const pos = [q(f.x, POS), q(f.y, POS), q(f.z, POS)];
            for (let k = 0; k < 3; k++) body.int(pos[k] - (i === 0 ? 0 : 2 * p1[k] - p2[k]));
            p2 = i === 0 ? pos : p1;
            p1 = pos;

            const a = [q(f.pitch, ANG), q(f.yaw, ANG), q(f.roll, ANG)];
            for (let k = 0; k < 3; k++) body.int(a[k] - ang[k]);
            ang = a;

            const v = [q(f.vx, VEL), q(f.vy, VEL), q(f.vz, VEL)];
            for (let k = 0; k < 3; k++) body.int(v[k] - vel[k]);
            vel = v;
        });

        body.uint(rec.plants.length);
        prevT = 0;
        for (const p of rec.plants) {
            const t = q(p, T);
            body.int(t - prevT); prevT = t;
        }

        const head = new ByteWriter();
        head.uint(REPLAY_SAVE_VERSION);
        strings.write(head);
        return ByteWriter.toBase64(head.bytes.concat(body.bytes));
    }

    private static readCount(r: ByteReader): number {
        const n = r.uint();
        if (n > REPLAY_MAX_ENTRIES) throw new Error("implausible entry count");
        return n;
    }

    /** Unpacks a string made by `encode`. Throws if the data is damaged (the importer reports that). */
    static decode(packed: string): Recording {
        const T = REPLAY_TIME_PRECISION, POS = REPLAY_POS_PRECISION, ANG = REPLAY_ANG_PRECISION;
        const VEL = REPLAY_VEL_PRECISION, G = GRENADE_SAVE_PRECISION;
        const r = ByteReader.fromBase64(packed);
        const version = r.uint();
        if (version !== REPLAY_SAVE_VERSION) throw new Error("unsupported replay version");
        const strings = StringTable.read(r);

        const team = players.normalizeTeam(r.uint());
        const duration = r.uint() / T;

        const weaponChanges: WeaponChange[] = [];
        let n = RecordingCodec.readCount(r);
        let t = 0;
        for (let i = 0; i < n; i++) {
            t += r.int();
            const idx = r.uint();
            weaponChanges.push({ time: t / T, weapon: idx > 0 ? (strings[idx - 1] ?? null) : null });
        }

        const grenades: RecordedGrenade[] = [];
        n = RecordingCodec.readCount(r);
        t = 0;
        for (let i = 0; i < n; i++) {
            t += r.int();
            const type = r.uint() as GrenadeType;
            if (!GrenadeCatalog.defByType(type)) throw new Error("unknown grenade type");
            const vec = (): Vec3 => ({ x: r.int() / G, y: r.int() / G, z: r.int() / G });
            const position = vec(), velocity = vec(), angularVelocity = vec();
            const angles = { pitch: r.int() / G, yaw: r.int() / G, roll: r.int() / G };
            grenades.push({ time: t / T, type, position, angles, velocity, angularVelocity });
        }

        const frames: RecordingFrame[] = [];
        n = RecordingCodec.readCount(r);
        t = 0;
        let prevDt = 0;
        let p1 = [0, 0, 0], p2 = [0, 0, 0], ang = [0, 0, 0], vel = [0, 0, 0];
        let state = 0;
        for (let i = 0; i < n; i++) {
            const [dtStep, stateChanged] = r.intAndFlag();
            if (stateChanged) {
                state = r.uint();
                if (state >= RecordingCodec.STATE_KIT * 2) throw new Error("implausible frame state");
            }
            prevDt += dtStep;
            t += prevDt;

            const pos = [0, 0, 0];
            for (let k = 0; k < 3; k++) pos[k] = r.int() + (i === 0 ? 0 : 2 * p1[k] - p2[k]);
            p2 = i === 0 ? pos : p1;
            p1 = pos;

            const a = [0, 0, 0];
            for (let k = 0; k < 3; k++) a[k] = ang[k] + r.int();
            ang = a;

            const v = [0, 0, 0];
            for (let k = 0; k < 3; k++) v[k] = vel[k] + r.int();
            vel = v;

            frames.push({
                t: t / T,
                x: pos[0] / POS, y: pos[1] / POS, z: pos[2] / POS,
                pitch: a[0] / ANG, yaw: a[1] / ANG, roll: a[2] / ANG,
                vx: v[0] / VEL, vy: v[1] / VEL, vz: v[2] / VEL,
                inputs: state & (RecordingCodec.STATE_DUCK - 1),
                duck: state & RecordingCodec.STATE_DUCK ? 1 : 0, defuser: state & RecordingCodec.STATE_KIT ? 1 : 0,
            });
        }

        const plants: number[] = [];
        n = RecordingCodec.readCount(r);
        t = 0;
        for (let i = 0; i < n; i++) { t += r.int(); plants.push(t / T); }

        return { grenades, weaponChanges, frames, plants, team, duration };
    }
}

/** The last MAX_GRENADE_HISTORY grenades thrown by anybody (newest first), with their trails; saved per map. */
class GrenadeHistory {
    entries: GrenadeHistoryEntry[] = [];
    /** Grenades still in the air -> their entry (trail and air time are filled in while they fly). */
    inFlight = new Map<Entity, GrenadeHistoryEntry>();
    /**
     * Saved in the same save data as the positions. A save takes two ticks, so no tick has both costs: one encodes
     * (pendingSave), the next has the game write it. Loaded entries are encoded ahead, one per tick (`unencoded`).
     */
    private loaded = false;
    private saveDirty = false;
    private lastSaveTime = -Infinity;
    private pendingSave: { map: string, packed: string | undefined } | null = null;
    private unencoded: GrenadeHistoryEntry[] = [];

    /** Loads the saved history once (again after `unload`). */
    ensureLoaded() {
        if (this.loaded) return;
        this.loaded = true;
        const packed = positions.readSaveData()[Instance.GetMapName()]?.grenades;
        if (!packed) return;
        this.entries = GrenadeHistoryCodec.decode(packed).slice(0, MAX_GRENADE_HISTORY);
        this.unencoded = [...this.entries];
    }

    /** Drops the history from memory (a save already encoded is written first); the saved copy loads on next use. */
    unload() {
        this.writePendingSave();
        this.entries = [];
        this.inFlight.clear();
        this.unencoded = [];
        this.loaded = false;
        this.saveDirty = false;
    }

    /** A grenade thrown by a player; null for an unknown grenade type. */
    add(projectile: GrenadeProjectile, thrower: CSPlayerPawn, controller: CSPlayerController): GrenadeHistoryEntry | null {
        this.ensureLoaded();
        const type = projectile.GetGrenadeType();
        const def = GrenadeCatalog.defByType(type);
        if (!def) return null;
        const slot = controller.GetPlayerSlot();
        const anchor = throwTracker.throwAnchor(slot, thrower);
        const displayThrow = ThrowTracker.formatThrow(throwTracker.classifyThrow(slot));
        ConsoleUtil.debug(`[throw] ${controller.GetPlayerName()}: ${displayThrow}${throwTracker.throwRecords.has(slot) ? "" : " (no record: no pin pull seen)"}`);
        const entry: GrenadeHistoryEntry = {
            type,
            grenadeKey: def.key,
            grenadeName: def.name ?? def.typeName,
            ...GrenadeCatalog.motionOf(projectile),
            yaw: anchor.angles.yaw,
            pitch: anchor.angles.pitch,
            throwerName: controller.GetPlayerName(),
            throwerPos: MathUtil.vecCopy(anchor.origin),
            displayThrow,
            spawnTime: Instance.GetGameTime(),
            airTime: null,
            path: [MathUtil.vecCopy(projectile.GetAbsOrigin())],
        };
        this.entries.unshift(entry);
        if (this.entries.length > MAX_GRENADE_HISTORY) this.entries.pop();
        this.inFlight.set(projectile, entry);
        this.saveDirty = true;
        grenadeHistoryMenu.onEntryAdded();
        return entry;
    }

    private hasGrenadeInFlight() {
        for (const entry of this.inFlight.values()) if (entry.airTime === null) return true;
        return false;
    }

    /** First tick of a save: encodes the history for the next tick to write. */
    private encodeSave() {
        this.saveDirty = false;
        this.lastSaveTime = Instance.GetGameTime();
        const start = Date.now();
        const packed = this.entries.length > 0 ? GrenadeHistoryCodec.encode(this.entries, GRENADE_SAVE_MAX_CHARS) : undefined;
        ConsoleUtil.debug(`[save] grenade history: ${this.entries.length} grenades, ${((packed?.length ?? 0) / 1024).toFixed(0)} KB, ` +
            `encoded in ${Date.now() - start} ms`);
        this.pendingSave = { map: Instance.GetMapName(), packed };
    }

    /** Second tick of a save: the game writes it, for the map it was made on. */
    private writePendingSave() {
        if (!this.pendingSave) return;
        positions.writeSaveData({ grenades: this.pendingSave.packed }, this.pendingSave.map);
        this.pendingSave = null;
    }

    /** Every tick: trails and air times of the grenades in flight, and saving (not while one flies). */
    update() {
        const now = Instance.GetGameTime();
        for (const [ent, entry] of this.inFlight) {
            if (!ent.IsValid()) {
                if (entry.airTime === null) entry.airTime = now - entry.spawnTime;
                this.inFlight.delete(ent);
                continue;
            }
            const trailLen = entry.path.length;
            players.appendIfMoved(entry.path, ent.GetAbsOrigin(), 2000);
            if (entry.path.length !== trailLen) this.saveDirty = true;
            if (entry.airTime === null && MathUtil.vecMag(ent.GetAbsVelocity()) < 0.1) entry.airTime = now - entry.spawnTime;
        }
        if (this.pendingSave) this.writePendingSave();
        else if (this.saveDirty && now - this.lastSaveTime >= GRENADE_SAVE_MIN_INTERVAL_SECONDS && !this.hasGrenadeInFlight()) this.encodeSave();
        else if (this.unencoded.length > 0) GrenadeHistoryCodec.prepare(this.unencoded.pop()!);
    }

    /** An entry's trail in its grenade's color, for one tick (drawn again every tick). */
    static drawTrail(entry: GrenadeHistoryEntry) {
        const [r, g, b] = GrenadeCatalog.defByType(entry.type)!.trail;
        for (let j = 0; j < entry.path.length - 1; j++) DebugDraw.drawLine(entry.path[j], entry.path[j + 1], r, g, b, 0.15);
    }

    /** Where an entry's grenade stopped (its trail's last point); null while it flies. */
    static landingOf(entry: GrenadeHistoryEntry): Vec3 | null {
        if (entry.airTime === null) return null;
        return entry.path.length > 0 ? entry.path[entry.path.length - 1] : entry.position;
    }

    /** "setpos x y z;setang pitch yaw 0", printpos style. */
    static setposLine(pos: Vec3, pitch: number, yaw: number): string {
        const r = roundPosition;
        return `setpos ${r(pos.x)} ${r(pos.y)} ${r(pos.z)};setang ${r(pitch)} ${r(yaw)} 0`;
    }

    /** "Position = [ x, y, z ]". */
    static positionLine(land: Vec3): string {
        const r = roundPosition;
        return `Position = [ ${r(land.x)}, ${r(land.y)}, ${r(land.z)} ]`;
    }

    /** Where the thrower stood (a few ticks before the throw, so not in mid-air after a jump throw) and looked. */
    static throwerSpot(entry: GrenadeHistoryEntry): TeleportEntry {
        return { x: entry.throwerPos.x, y: entry.throwerPos.y, z: entry.throwerPos.z, pitch: entry.pitch, yaw: entry.yaw, ducking: false };
    }
}

/** Saved positions (per map, in the script's save data), spawns, and teleporting players and bots. */
class Positions {
    /** Spawns added with `settings --addspawn`; empty: the map's own spawns. */
    customSpawns: Spawn[] = [];
    private saveCache: { raw: string | undefined, data: Record<string, MapSave> } | null = null;
    /**
     * BACK: where the host stood before its last teleport it picked (`rememberBack`: LOAD POS, TP, swap, markers, MANAGE,
     * the history's thrower spot, lineup results); not returns after scans, spectating, Follow nades or team switches.
     * BACK remembers too, so pressing it again goes back there.
     */
    private backSpot: TeleportEntry | null = null;

    /** Per-map save data. Anything not in the current format is ignored (and dropped on the next write). */
    readSaveData(): Record<string, MapSave> {
        const raw = Instance.GetSaveData();
        if (this.saveCache && this.saveCache.raw === raw) return this.saveCache.data;
        const clean: Record<string, MapSave> = {};
        try {
            const parsed = raw ? JSON.parse(raw) : {};
            for (const map of Object.keys(parsed)) {
                const entry: MapSave = {};
                if (typeof parsed[map]?.positions === "string" && parsed[map].positions) entry.positions = parsed[map].positions;
                if (typeof parsed[map]?.grenades === "string" && parsed[map].grenades) entry.grenades = parsed[map].grenades;
                if (entry.positions || entry.grenades) clean[map] = entry;
            }
        } catch { /* unreadable save data is treated as empty */ }
        this.saveCache = { raw, data: clean };
        return clean;
    }

    /**
     * Changes fields of a map's save data (`undefined` removes one) and writes it all back. Only this script writes its
     * save data, so the copy it last read or wrote is what is saved.
     */
    writeSaveData(patch: Partial<MapSave>, map = Instance.GetMapName()) {
        const start  = Date.now();
        const master = this.saveCache?.data ?? this.readSaveData();
        const entry: MapSave = { ...master[map], ...patch };
        if (!entry.positions) delete entry.positions;
        if (!entry.grenades) delete entry.grenades;
        const next: Record<string, MapSave> = { ...master };
        if (entry.positions || entry.grenades) next[map] = entry;
        else delete next[map];
        const json = JSON.stringify(next);
        const built = Date.now();
        Instance.SetSaveData(json);
        this.saveCache = { raw: json, data: next };
        ConsoleUtil.debug(`[save] save data (all maps): ${(json.length / 1024).toFixed(0)} KB, built in ${built - start} ms, ` +
            `written by the game in ${Date.now() - built} ms`);
    }

    /** The current map's saved positions, newest first (a fresh array each call). */
    loadPositions(): TeleportEntry[] {
        const packed = this.readSaveData()[Instance.GetMapName()]?.positions;
        return packed ? PositionCodec.decode(packed) : [];
    }

    savePositions(history: TeleportEntry[]) {
        this.writeSaveData({ positions: history.length > 0 ? PositionCodec.encode(history) : undefined });
        positionManageMenu.onPositionsChanged();
    }

    getSpawns(): Spawn[] {
        return this.customSpawns.length > 0 ? this.customSpawns : Positions.mapSpawns();
    }

    /** The map's T and CT spawns, on the floor below them. */
    private static mapSpawns(): Spawn[] {
        const teams = [
            { cls: "info_player_terrorist",        prefix: "T",  color: { r: 222, g: 155, b: 53, a: 100 } },
            { cls: "info_player_counterterrorist", prefix: "CT", color: { r: 93, g: 121, b: 174, a: 75 } },
        ];
        return teams.flatMap(team => EntityUtil.findByClass(team.cls).map((spawn, i): Spawn => {
            const floor = players.getFloorPosition(spawn.GetAbsOrigin());
            const angles = spawn.GetAbsAngles();
            return {
                label: `[${team.prefix}] Spawn ${i + 1}`,
                pos: { x: floor.x, y: floor.y, z: floor.z + 0.0000001 },
                ang: { yaw: angles.yaw, pitch: angles.pitch },
                color: team.color,
            };
        }));
    }

    /** SAVE POS: where the pawn stands and looks, its stance, weapon and team; the oldest goes beyond MAX_SAVED_POSITIONS. */
    savePosition(pawn: CSPlayerPawn) {
        const origin = pawn.GetAbsOrigin();
        const angles = pawn.GetEyeAngles();
        const history = this.loadPositions();
        const team = players.normalizeTeam(pawn.GetPlayerController()?.GetTeamNumber() ?? TEAM_UNASSIGNED, TEAM_UNASSIGNED);
        const entry: TeleportEntry = {
            x: roundPosition(origin.x), y: roundPosition(origin.y), z: roundPosition(origin.z),
            pitch: roundPosition(angles.pitch), yaw: roundPosition(angles.yaw),
            ducking: players.isPawnDucking(pawn),
            weapon: weapons.dataName(pawn.GetActiveWeapon()),
            team,
        };
        history.unshift(entry);
        if (history.length > MAX_SAVED_POSITIONS) history.pop();
        this.savePositions(history);
        const coords = `X: ${entry.x} Y: ${entry.y} Z: ${entry.z} Pitch: ${entry.pitch} Yaw: ${entry.yaw}`;
        Console.Log(`> Saved position [${players.teamLabel(team)}]: ${coords}${TextUtil.positionTags(entry)}; (Total Slots: ${history.length})`);
        markers.syncTriangles();
        Sounds.play("saved_position");
    }

    pawnToTeleportEntry(pawn: CSPlayerPawn): TeleportEntry {
        const p = pawn.GetAbsOrigin();
        const a = pawn.GetEyeAngles();
        return { x: p.x, y: p.y, z: p.z, pitch: a.pitch, yaw: a.yaw, ducking: players.isPawnDucking(pawn) };
    }

    /** A recent state of a player (where it stood, looked, whether it ducked) as a teleport target. */
    stateToTeleportEntry(state: PlayerState): TeleportEntry {
        return { x: state.origin.x, y: state.origin.y, z: state.origin.z, pitch: state.angles.pitch, yaw: state.angles.yaw, ducking: state.ducking };
    }

    /** A bot still in the air 4 ticks after a teleport is moved down onto its spot for 16 ticks. */
    private reseatFloatingBot(pawn: CSPlayerPawn, entry: TeleportEntry) {
        scheduler.waitForTicks(4).then(() => {
            if (!pawn.IsValid() || pawn.GetGroundEntity() !== undefined) return;
            ConsoleUtil.debug(`${pawn.GetPlayerController()?.GetPlayerName() ?? "A bot"} is floating: moved down onto its spot.`);
            const forceMove = (ticksLeft: number) => {
                if (ticksLeft <= 0 || !pawn.IsValid()) return;
                pawn.Move({ position: { x: entry.x, y: entry.y, z: ticksLeft > 1 ? entry.z + 2 : entry.z } });
                scheduler.waitForTicks(1).then(() => forceMove(ticksLeft - 1));
            };
            forceMove(16);
        });
    }

    teleportBack(pawn: CSPlayerPawn) {
        if (!this.backSpot) { Feedback.error("No teleport to go back from yet."); return; }
        this.teleport(pawn, this.backSpot, false, { rememberBack: true });
        Sounds.play("teleported");
    }

    /**
     * Puts the pawn on the entry: position, view (unless `keepAngle`), stance, weapon; full health. `velocity`: it moves
     * on with it (team switch), else it stops. `duckHint` (default true): "Press [Duck]" for a ducking entry.
     */
    teleport(targetPawn: CSPlayerPawn, entry: TeleportEntry, keepAngle: boolean, opts: { duckHint?: boolean, velocity?: Vec3, rememberBack?: boolean } = {}) {
        if (opts.rememberBack && players.getPawnSlot(targetPawn) === HOST_SLOT) this.backSpot = this.pawnToTeleportEntry(targetPawn);
        // On purpose: the negated angular velocity cancels the pawn's momentum; a zero velocity leaves the player sliding.
        const oldVelocity = targetPawn.GetAbsAngularVelocity();
        const moveConfig: { position: Vec3, velocity: Vec3, angles?: Ang3 } = {
            position: { x: entry.x, y: entry.y, z: entry.z },
            velocity: opts.velocity ?? { x: -oldVelocity.x, y: -oldVelocity.y, z: -oldVelocity.z },
        };
        if (!keepAngle) moveConfig.angles = { pitch: 0, yaw: entry.yaw, roll: 0 };
        targetPawn.Teleport(moveConfig);
        if (entry.weapon) weapons.equip(targetPawn, entry.weapon, { exactKnife: false });
        if (!keepAngle) targetPawn.SetEyeAngles({ pitch: entry.pitch, yaw: entry.yaw, roll: 0 });
        const controller = targetPawn.GetPlayerController();
        if (players.isValidEnt(controller)) {
            if (controller.IsBot()) {
                bots.buttons.duck.set(targetPawn, controller, !!entry.ducking);
                this.reseatFloatingBot(targetPawn, entry);
            } else {
                if (targetPawn.IsNoclipping()) players.setNoclip(targetPawn, false);
                if (entry.ducking && (opts.duckHint ?? true)) bots.showDuckHint(targetPawn);
            }
        }
        EntityUtil.fireOn(targetPawn, "SetHealth", { value: 100 });
    }

    /** `settings --addspawn { label "..." id "..." origin "x y z" angles "p y r" color "r g b a" [idangle ...] [idcolor ...] }` */
    addSpawn(argStr: string) {
        const parsed = TextUtil.parseBraceArgs(argStr);
        if (!parsed) {
            Console.Log("> Usage: settings --addspawn { label \"...\" id \"...\" origin \"x y z\" angles \"pitch yaw roll\" " +
                "color \"r g b a\" [idangle \"pitch yaw roll\"] [idcolor \"r g b a\"] }");
            return;
        }
        const { label, id, origin: originStr, angles: anglesStr, color: colorStr } = parsed;
        if (!label || !id || !originStr || !anglesStr || !colorStr) {
            Console.Log("> Missing required fields: label, id, origin, angles, color");
            return;
        }
        const origin = TextUtil.parseNumberList(originStr, 3);
        const angles = TextUtil.parseNumberList(anglesStr, 3);
        const color  = TextUtil.parseNumberList(colorStr, 4, parseInt);
        if (!origin || !angles || !color) {
            Console.Log("> Invalid format for origin (3 floats), angles (3 floats), or color (4 ints)");
            return;
        }
        if ([...origin, ...angles, ...color].some(n => isNaN(n))) {
            Console.Log("> Invalid numeric values.");
            return;
        }
        const [x, y, z] = origin;
        const [pitch, yaw, roll] = angles;
        const [r, g, b, a] = color;
        const idAngList   = parsed.idangle ? TextUtil.parseNumberList(parsed.idangle, 3) : null;
        const idColorList = parsed.idcolor ? TextUtil.parseNumberList(parsed.idcolor, 4, parseInt) : null;
        const idAng   = idAngList && !idAngList.some(n => isNaN(n)) ? { pitch: idAngList[0], yaw: idAngList[1], roll: idAngList[2] } : null;
        const idColor = idColorList && !idColorList.some(n => isNaN(n)) ? { r: idColorList[0], g: idColorList[1], b: idColorList[2], a: idColorList[3] } : null;
        const newSpawn: Spawn = {
            label, id: parseInt(id) || 0,
            pos: { x, y, z }, ang: { pitch, yaw, roll }, color: { r, g, b, a },
            idAng: idAng ?? { pitch: 0, yaw: 0, roll: 0 },
            idColor: idColor ?? { r: 255, g: 255, b: 255, a: Math.trunc(a * 0.5) },
        };
        const wasEmpty = this.customSpawns.length === 0;
        this.customSpawns.push(newSpawn);
        Console.Log(`> Added spawn '${label}' with id '${id}'.`);
        if (wasEmpty) markers.buildSquares();
        else markers.rebuildSquare(newSpawn, this.customSpawns.length - 1);
    }
}

/**
 * Spreads building marker entities over ticks: the create commands, then (once the entities exist) the moves that put
 * beams on their corners, then `onDone` (shows or hides what was built). Entries carry a tag, so those of a marker
 * removed meanwhile can be dropped (`cancel`). Console commands run after the tick, in order.
 */
class MarkerBuildQueue {
    /** Console commands per tick: so many entities at once would stall a tick. */
    private static readonly MAX_COMMANDS_PER_TICK = 10;
    private static readonly MAX_MOVES_PER_TICK = 15;
    private commands: { command: string, tag: string }[] = [];
    private moves: { name: string, position: Vec3, tag: string }[] = [];
    private waitingForCreate = false;
    private createDelay = 0;
    private moveDelay = 0;
    private donePending = false;

    constructor(private readonly onDone: () => void) {}

    addCommand(command: string, tag: string = "") {
        this.commands.push({ command, tag });
        this.donePending = true;
    }

    addMove(name: string, position: Vec3, tag: string = "") {
        this.moves.push({ name, position, tag });
        this.donePending = true;
    }

    /** Runs `onDone` once the queue is idle (also when nothing was queued). */
    requestDone() { this.donePending = true; }

    cancel(...tags: string[]) {
        this.commands = this.commands.filter(c => !tags.includes(c.tag));
        this.moves = this.moves.filter(m => !tags.includes(m.tag));
    }

    reset() {
        this.commands = [];
        this.moves = [];
        this.waitingForCreate = false;
        this.createDelay = 0;
        this.moveDelay = 0;
        this.donePending = false;
    }

    process() {
        if (this.commands.length > 0) {
            for (const { command } of this.commands.splice(0, MarkerBuildQueue.MAX_COMMANDS_PER_TICK)) Console.ServerCommand(command);
            if (this.commands.length === 0 && this.moves.length > 0) {
                this.waitingForCreate = true;
                this.createDelay = 5;
            }
            return;
        }
        if (this.waitingForCreate) {
            if (this.createDelay > 0) { this.createDelay--; return; }
            this.waitingForCreate = false;
        }
        if (this.moves.length > 0) {
            for (const { name, position: p } of this.moves.splice(0, MarkerBuildQueue.MAX_MOVES_PER_TICK)) {
                Console.ServerCommand(`ent_fire ${name} setabsorigin "${p.x} ${p.y} ${p.z}"`);
            }
            if (this.moves.length === 0) this.moveDelay = 1;
            return;
        }
        if (this.moveDelay > 0) { this.moveDelay--; return; }
        if (this.donePending) {
            this.donePending = false;
            this.onDone();
        }
    }
}

/**
 * World markers you can USE / ATTACK to teleport: squares at the spawns and triangles at the saved positions (beams;
 * the number labels 1..MAX_SAVED_POSITIONS exist once and move to the triangle with their number).
 */
class Markers {
    /** A spawn square can be used from this far away. */
    private static readonly SQUARE_REACH = 200;
    /** Corner i of a spawn square, in units of half the square size (relative to its center, before rotation). */
    private static readonly SQUARE_CORNER_SIGNS: [number, number][] = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
    private static readonly TRIANGLE_COLOR = { r: 255, g: 0, b: 0 };
    /** The position number lies flat in the triangle. Text lying flat reads along its yaw (top of the digits to the left of it), so -90 puts the top of the digits toward the first corner. */
    private static readonly TRIANGLE_LABEL_YAW_OFFSET = -90;
    private static readonly TRIANGLE_LABEL_FONT_SIZE = 128;
    private squareQueue = new MarkerBuildQueue(() => this.applySquareVisibility());
    private triangleQueue = new MarkerBuildQueue(() => this.applyTriangleVisibility());
    private squares: (SpawnSquare | null)[] = [];
    /** Beam helper points of rotated squares, by rotation (squareHelpers). */
    private squareHelperSets = new Map<string, string[]>();
    private triangles: PosTriangle[] = [];
    private triangleCount = 0;
    /** For each number label, the key of the triangle it was last moved to. */
    private placedLabels: string[] = [];

    /** Rounded for console commands (no exponent notation like 6.1e-15, no "-0"). */
    private static formatCoord(n: number): string { return String(Math.round(n * 1000) / 1000); }

    /** A beam is a fixed segment from its helper point to the anchor at 0 0 0: created there, then moved onto its corner. */
    private static beamCommand(name: string, helper: string, color: { r: number, g: number, b: number }): string {
        return `ent_create env_beam { targetname "${name}" origin "0 0 0" parentname ${BEAM_ANCHOR_NAME} ` +
            `LightningStart ${helper} LightningEnd ${BEAM_ANCHOR_NAME} rendercolor "${color.r} ${color.g} ${color.b}" renderamt 0 ` +
            `BoltWidth 1 life 0 texture "materials/effects/yellowflare.vmat" spawnflags 1 }`;
    }

    private static beamHelperCommand(name: string, x: number, y: number): string {
        return `ent_create info_target {targetname "${name}" origin "${Markers.formatCoord(x)} ${Markers.formatCoord(y)} 0" };`;
    }

    /** A ducking spot's hint: "<label>   ·   Press [Duck]" in one (two hints would replace each other). */
    private static duckHintName(hintName: string): string { return `${hintName}_duck`; }

    private static duckHintMessage(label: string): string {
        const gap = NBSP.repeat(3);
        return `${label}${gap}·${gap}Press [Duck]`;
    }

    private static triangleKey(entry: TeleportEntry): string { return `${entry.x}_${entry.y}_${entry.z}_${entry.yaw}`; }

    private static triangleLabelName(n: number): string { return `pu_triangle_label_${n}`; }

    private static triangleHintName(n: number): string { return `${Markers.triangleLabelName(n)}_hint`; }

    applySquareVisibility() {
        const enabled = SETTINGS.spawnsquares.value;
        Console.ServerCommand(`ent_fire pu_square_number_* ${enabled ? "Enable" : "Disable"}`);
        for (const sq of this.squares) {
            if (!sq) continue;
            for (const bn of sq.beamNames) Console.ServerCommand(`ent_fire ${bn} Alpha ${enabled ? sq.spawn.color.a : 0}`);
        }
    }

    /**
     * The 4 beam helper points of a square turned by `rot` radians (SQUARE_BEAM_OFFSETS). Unturned squares use the global
     * helpers made at start; turned ones share a set per rotation, made before the first beam that needs it.
     */
    private squareHelpers(rot: number): string[] {
        if (Math.abs(rot) < 1e-4) return SQUARE_BEAM_OFFSETS.map((_, i) => `${BEAM_HELPER_NAME}_${i}`);
        const key = String(Math.round(rot / DEG2RAD * 100)).replace("-", "m");     // rotation in 1/100 degree
        const known = this.squareHelperSets.get(key);
        if (known) return known;
        const cos = Math.cos(rot), sin = Math.sin(rot);
        const names = SQUARE_BEAM_OFFSETS.map(([x, y], i) => {
            const name = `${BEAM_HELPER_NAME}_sq${key}_${i}`;
            this.squareQueue.addCommand(Markers.beamHelperCommand(name, x * cos - y * sin, x * sin + y * cos));
            return name;
        });
        this.squareHelperSets.set(key, names);
        return names;
    }

    /** A spawn's square (turned like its number text, `idAng`), hint, and number for spawns that have one. */
    private buildSquare(spawn: Spawn, idx: number): SpawnSquare {
        const center = { x: spawn.pos.x, y: spawn.pos.y, z: spawn.pos.z + SQUARE_HEIGHT_OFFSET };
        const half = SQUARE_SIZE / 2;
        const rot = spawn.idAng ? MathUtil.flatRotationFromAngles(spawn.idAng) : 0;
        const cos = Math.cos(rot), sin = Math.sin(rot);
        const corners = Markers.SQUARE_CORNER_SIGNS.map(([sx, sy]) => ({
            x: center.x + sx * half * cos - sy * half * sin,
            y: center.y + sx * half * sin + sy * half * cos,
            z: center.z,
        }));
        const helpers = this.squareHelpers(rot);
        const label = spawn.id != null ? `${spawn.label} ${spawn.id}` : spawn.label;
        const hintName = `pu_square_hint_${idx}`;
        this.squareQueue.addCommand(EntityUtil.hudHintCommand(hintName, label));
        if (spawn.ducking) this.squareQueue.addCommand(EntityUtil.hudHintCommand(Markers.duckHintName(hintName), Markers.duckHintMessage(label)));
        const beamNames = corners.map((corner, i) => {
            const beamName = `pu_square_beam_${idx}_${i}`;
            this.squareQueue.addCommand(Markers.beamCommand(beamName, helpers[i], spawn.color));
            this.squareQueue.addMove(beamName, corner);
            return beamName;
        });
        if (spawn.id != null) {
            const idAng = spawn.idAng ?? { pitch: 0, yaw: 0, roll: 0 };
            const idColor = spawn.idColor ?? { r: 255, g: 255, b: 255, a: Math.trunc(spawn.color.a * 0.5) };
            const worldtextName = `pu_square_number_${idx + 1}`;
            this.squareQueue.addCommand(`ent_create point_worldtext { targetname "${worldtextName}" ` +
                `message "${NBSP}${NBSP}${spawn.id}${NBSP}" origin "${center.x} ${center.y} ${center.z}" enabled 0 fullbright 1 font_size 256 ` +
                `color "${idColor.r} ${idColor.g} ${idColor.b} ${idColor.a}" world_units_per_pixel 0.125 justify_horizontal 1 justify_vertical 1 ` +
                `texture "materials/effects/yellowflare.vmat" spawnflags 1 angles "${idAng.pitch} ${idAng.yaw} ${idAng.roll}" }`);
            this.squareQueue.addMove(worldtextName, center);
        }
        return { spawn, center, hintName, beamNames, rot };
    }

    private resetSquares() {
        this.squares = [];
        this.squareHelperSets.clear();
        this.squareQueue.reset();
    }

    /** Forgets every marker (their entities are destroyed elsewhere). */
    reset() {
        this.resetSquares();
        this.triangles = [];
        this.placedLabels = [];
        this.triangleQueue.reset();
    }

    buildSquares() {
        EntityUtil.killByName("pu_square_*");
        EntityUtil.killByName(`${BEAM_HELPER_NAME}_sq*`);     // helper points of turned squares (the global ones stay)
        this.resetSquares();
        this.squares = positions.getSpawns().map((spawn, idx) => this.buildSquare(spawn, idx));
    }

    rebuildSquare(spawn: Spawn, idx: number) {
        const old = this.squares[idx];
        if (old) {
            EntityUtil.killByName(old.hintName);
            EntityUtil.killByName(Markers.duckHintName(old.hintName));
            for (const bn of old.beamNames) EntityUtil.killByName(bn);
        }
        this.squares[idx] = this.buildSquare(spawn, idx);
    }

    /** Per tick: USE / ATTACK at a marker teleports there; queued markers are built. */
    update() {
        this.teleportOnUse();
        this.squareQueue.process();
        this.triangleQueue.process();
    }

    /** The square the view ray crosses (in its plane) within SQUARE_REACH. */
    aimedSquare(pawn: CSPlayerPawn): SpawnSquare | null {
        if (!SETTINGS.spawnsquares.value) return null;
        const eyePos  = pawn.GetEyePosition();
        const forward = players.getEyeForward(pawn);
        if (Math.abs(forward.z) < 0.0001) return null;
        const half = SQUARE_SIZE / 2;
        for (const sq of this.squares) {
            if (!sq) continue;
            const t = (sq.center.z - eyePos.z) / forward.z;
            if (t < 0 || t > Markers.SQUARE_REACH) continue;
            // into the square's own frame (its rotation undone), then an axis-aligned check
            const dx = eyePos.x + forward.x * t - sq.center.x, dy = eyePos.y + forward.y * t - sq.center.y;
            const cos = Math.cos(sq.rot), sin = Math.sin(sq.rot);
            if (Math.abs(dx * cos + dy * sin) <= half && Math.abs(-dx * sin + dy * cos) <= half) return sq;
        }
        return null;
    }

    /** The number labels (a world text and a hint each); once at start. */
    createTriangleLabels() {
        for (let n = 1; n <= MAX_SAVED_POSITIONS; n++) {
            this.triangleQueue.addCommand(`ent_create point_worldtext { targetname "${Markers.triangleLabelName(n)}" ` +
                `message "${NBSP}${NBSP}${n}${NBSP}" origin "0 0 0" enabled 0 fullbright 1 font_size ${Markers.TRIANGLE_LABEL_FONT_SIZE} ` +
                `color "255 255 255 75" world_units_per_pixel 0.125 justify_horizontal 1 justify_vertical 1 ` +
                `texture "materials/effects/yellowflare.vmat" spawnflags 1 }`);
            this.triangleQueue.addCommand(EntityUtil.hudHintCommand(Markers.triangleHintName(n), `Position ${n}`));
            this.triangleQueue.addCommand(EntityUtil.hudHintCommand(Markers.duckHintName(Markers.triangleHintName(n)), Markers.duckHintMessage(`Position ${n}`)));
        }
    }

    /** Shows or hides beams and labels; each label goes (flat, turned like its triangle) onto its triangle. */
    applyTriangleVisibility() {
        const enabled = SETTINGS.postriangles.value;
        for (const tri of this.triangles) {
            for (const bn of tri.beamNames) Console.ServerCommand(`ent_fire ${bn} Alpha ${enabled ? 255 : 0}`);
        }
        for (let n = 1; n <= MAX_SAVED_POSITIONS; n++) {
            const tri = this.triangles[n - 1];
            const name = Markers.triangleLabelName(n);
            const text = tri ? EntityUtil.findByName(name) : undefined;
            if (tri && text && this.placedLabels[n - 1] !== tri.key) {
                text.Teleport({ position: tri.center, angles: { pitch: 0, yaw: tri.entry.yaw + Markers.TRIANGLE_LABEL_YAW_OFFSET, roll: 0 } });
                this.placedLabels[n - 1] = tri.key;
            }
            Console.ServerCommand(`ent_fire ${name} ${enabled && tri ? "Enable" : "Disable"}`);
        }
    }

    /**
     * The triangles follow the saved positions: a triangle stays while its position (coordinates and yaw) is still saved,
     * wherever it moved in the list. They exist while the setting is off too, hidden.
     */
    syncTriangles() {
        const old = new Map(this.triangles.map(tri => [tri.key, tri]));
        const seen = new Map<string, number>();
        const next: PosTriangle[] = [];
        positions.loadPositions().forEach((entry, idx) => {
            const base = Markers.triangleKey(entry);
            const copy = seen.get(base) ?? 0;                   // the same position may be saved twice
            seen.set(base, copy + 1);
            const key = `${base}#${copy}`;
            const known = old.get(key);
            if (!known) { next.push(this.buildTriangle(entry, key, idx + 1)); return; }
            old.delete(key);
            known.entry = entry;
            known.label = idx + 1;
            next.push(known);
        });
        for (const gone of old.values()) this.destroyTriangle(gone);
        this.triangles = next;
        this.triangleQueue.requestDone();
    }

    private buildTriangle(entry: TeleportEntry, key: string, label: number): PosTriangle {
        const tag = `triangle_${++this.triangleCount}`;
        const center = { x: entry.x, y: entry.y, z: entry.z + POS_TRIANGLE_HEIGHT_OFFSET };
        const corners = [0, 1, 2].map(k => {
            const angle = (entry.yaw + k * 120) * DEG2RAD;      // corner 0 points the way the position was saved looking
            return { x: center.x + Math.cos(angle) * POS_TRIANGLE_RADIUS, y: center.y + Math.sin(angle) * POS_TRIANGLE_RADIUS, z: center.z };
        });
        const beamNames = corners.map((corner, k) => {
            const next = corners[(k + 1) % corners.length];
            const beamName = `pu_${tag}_beam_${k}`;
            const helperName = `${BEAM_HELPER_NAME}_${tag}_${k}`;
            // The beam spans (anchor - helper) from its corner to the next one: its helper sits at minus that side.
            this.triangleQueue.addCommand(Markers.beamHelperCommand(helperName, corner.x - next.x, corner.y - next.y), tag);
            this.triangleQueue.addCommand(Markers.beamCommand(beamName, helperName, Markers.TRIANGLE_COLOR), tag);
            this.triangleQueue.addMove(beamName, corner, tag);
            return beamName;
        });
        return { tag, key, entry, center, label, beamNames };
    }

    private destroyTriangle(tri: PosTriangle) {
        this.triangleQueue.cancel(tri.tag);
        EntityUtil.killByName(`pu_${tri.tag}_*`);                            // beams
        EntityUtil.killByName(`${BEAM_HELPER_NAME}_${tri.tag}_*`);
    }

    /** What USE / ATTACK would teleport to. */
    isAimingAtMarker(pawn: CSPlayerPawn): boolean {
        return !!(this.aimedSquare(pawn) || this.aimedTriangle(pawn));
    }

    /** The nearest triangle the view ray crosses (in its plane) within reach, with nothing solid in between. */
    aimedTriangle(pawn: CSPlayerPawn): PosTriangle | null {
        if (!SETTINGS.postriangles.value) return null;
        const eyePos  = pawn.GetEyePosition();
        const forward = players.getEyeForward(pawn);
        if (Math.abs(forward.z) < 0.0001) return null;
        const inradius = POS_TRIANGLE_RADIUS / 2;
        let best: PosTriangle | null = null;
        let bestDistance = SETTINGS.postriangles_reach.value;
        for (const tri of this.triangles) {
            const t = (tri.center.z - eyePos.z) / forward.z;
            if (t < 0 || t > bestDistance) continue;
            const dx = eyePos.x + forward.x * t - tri.center.x;
            const dy = eyePos.y + forward.y * t - tri.center.y;
            // inside when not beyond any side: their outward normals point 60, 180 and 300 degrees from the first corner
            const inside = [60, 180, 300].every(deg => {
                const a = (tri.entry.yaw + deg) * DEG2RAD;
                return dx * Math.cos(a) + dy * Math.sin(a) <= inradius;
            });
            if (!inside) continue;
            const tr = Instance.TraceLine({ start: eyePos, end: MathUtil.pointAhead(eyePos, forward, t), ignorePlayers: true, ignoreEntity: pawn });
            if (tr.didHit && tr.fraction < 0.98) continue;
            best = tri;
            bestDistance = t;
        }
        return best;
    }

    private teleportOnUse() {
        if (Menus.isActive("countdown")) return;
        for (const player of players.getValidPlayers()) {
            const pawn = player.GetPlayerPawn();
            if (!players.isValidEnt(pawn) || player.IsBot()) continue;
            // Only the host has menus.
            if (player.GetPlayerSlot() === HOST_SLOT && Menus.isBlocked("markerTeleport")) continue;
            if (!pawn.WasInputJustPressed(CSInputs.USE) && !pawn.WasInputJustPressed(CSInputs.ATTACK)) continue;
            const sq = this.aimedSquare(pawn);
            if (sq) {
                const { pos, ang } = sq.spawn;
                const entry = { x: pos.x, y: pos.y, z: pos.z, pitch: ang.pitch, yaw: ang.yaw, ducking: !!sq.spawn.ducking };
                this.teleportToMarker(player, pawn, entry, sq.hintName, SETTINGS.spawnsquares_keepangle.value);
                continue;
            }
            const tri = this.aimedTriangle(pawn);
            if (!tri) continue;
            // Keep Weapon: the position without its weapon, so the one in hand stays.
            const entry = SETTINGS.postriangles_keepweapon.value ? { ...tri.entry, weapon: null } : tri.entry;
            this.teleportToMarker(player, pawn, entry, Markers.triangleHintName(tri.label), SETTINGS.postriangles_keepangle.value);
        }
    }

    private teleportToMarker(controller: CSPlayerController, pawn: CSPlayerPawn, entry: TeleportEntry, hintName: string, keepAngle: boolean) {
        players.closeBuyMenu(controller.GetPlayerSlot());
        // A ducking spot shows the combined hint instead of the marker hint plus the duck hint.
        const duckHint = entry.ducking ? EntityUtil.findByName(Markers.duckHintName(hintName)) : undefined;
        const hint = duckHint ?? EntityUtil.findByName(hintName);
        if (hint) EntityUtil.fireOn(hint, "ShowHudHint", { activator: pawn });
        if (duckHint) bots.cancelDuckHintHide();   // a pending hide of an earlier duck hint must not take this one down
        positions.teleport(pawn, entry, keepAngle, { duckHint: !duckHint, rememberBack: true });
        if (controller.GetPlayerSlot() === HOST_SLOT) Sounds.play("teleported");
    }
}

/**
 * Player glow (xray, the teleport menu's target): per player slot two invisible copies of the pawn's model, bonemerged
 * onto it (a bridge, and the glowing proxy on that). Made on the first update, again on respawn.
 */
class Glow {
    /** Start of the glow entities' names. */
    static readonly NAME_PREFIX = "pu_glow_";
    private created = new Set<number>();

    private static names(slot: number) {
        return { bridge: `${Glow.NAME_PREFIX}bridge_${slot}`, proxy: `${Glow.NAME_PREFIX}${slot}` };
    }

    /** Removes the player's glow (made again on its next update). */
    remove(slot: number) {
        const { bridge, proxy } = Glow.names(slot);
        this.created.delete(slot);
        // ent_fire: queued before the ent_create of a rebuild, so only the old entities go.
        Console.ServerCommand(`ent_fire ${bridge} kill`);
        Console.ServerCommand(`ent_fire ${proxy} kill`);
    }

    update(controller: CSPlayerController, rebuild: boolean = false) {
        const slot = controller.GetPlayerSlot();
        if (rebuild) this.remove(slot);
        const { bridge, proxy } = Glow.names(slot);
        const isTarget = teleportMenu.highlightedController() === controller;
        // A spectating player's parked body must not show up anywhere.
        const glows = !spectator.isSpectating(slot) && (SETTINGS.xray.value || isTarget);
        const color = isTarget ? "255 0 0" : controller.GetTeamNumber() === TEAM_T ? "222 155 53" : "93 121 174";
        if (this.created.has(slot)) {
            const input = glows ? "TurnOn" : "TurnOff";
            EntityUtil.fireByName(bridge, input);
            EntityUtil.fireByName(proxy, input);
            if (glows) EntityUtil.fireByName(proxy, "SetGlowOverride", { value: color });
            return;
        }
        const pawn = controller.GetPlayerPawn();
        if (!players.isValidEnt(pawn)) return;
        this.created.add(slot);
        const model = pawn.GetModelName();
        const disabled = glows ? "" : "StartDisabled 1";
        Console.ServerCommand(`ent_create prop_dynamic { targetname ${bridge} model ${model} disableshadows 1 ` +
            `parentname ${players.ensurePawnName(pawn, slot)} parentAttachmentName !bonemerge rendercolor "255 255 255" renderamt 0 solid 0 ${disabled} }`);
        Console.ServerCommand(`ent_create prop_dynamic { targetname ${proxy} model ${model} glowstate 3 glowcolor "${color}" disableshadows 1 ` +
            `parentname ${bridge} parentAttachmentName !bonemerge rendercolor "255 255 255" renderamt 0 solid 0 ${disabled} }`);
    }

    updateAll(rebuild: boolean = false) {
        for (const controller of players.getValidPlayers()) this.update(controller, rebuild);
    }
}

/**
 * print_flash: who a flashbang blinded and for about how long (by distance and view angle). noblind: a solid, invisible
 * balloon travels with each flashbang, so its flash blinds nobody outside.
 */
class Flashbangs {
    static readonly BALLOON_MODEL = "models/props/de_overpass/balloon.vmdl";
    /** Start of the balloons' names. */
    static readonly BALLOON_PREFIX = "pu_noblind_";
    private static readonly MAX_DISTANCE = 1500;
    /** Blind times up to this (seconds) are not reported. */
    private static readonly MIN_REPORTED_SECONDS = 0.05;
    /** The longest blind time by the angle between the view and the flash (first match; wider: not blinded). */
    private static readonly ANGLE_TIERS = [
        { maxAngle: 53,  seconds: 4.0 },
        { maxAngle: 72,  seconds: 1.0 },
        { maxAngle: 101, seconds: 0.2 },
    ];
    /** The balloon stands this far below the flashbang, which then sits inside it. */
    private static readonly BALLOON_DROP = 210;
    /** The balloons' alpha in debug mode. */
    private static readonly BALLOON_DEBUG_ALPHA = 90;

    /** Flashbangs in the air, with their last position. */
    private flashes = new Map<Entity, Vec3 | null>();
    /** Flashbang -> its balloon's name. */
    private balloons = new Map<Entity, string>();
    private balloonCount = 0;

    /** The noblind setting changed: every balloon goes; while it is on, `update` gives each flashbang a new one. */
    removeBalloons() {
        EntityUtil.killByName(`${Flashbangs.BALLOON_PREFIX}*`);
        this.balloons.clear();
    }

    private static balloonSpot(pos: Vec3): Vec3 { return { x: pos.x, y: pos.y, z: pos.z - Flashbangs.BALLOON_DROP }; }

    private spawnBalloon(pos: Vec3): string {
        const name = `${Flashbangs.BALLOON_PREFIX}${++this.balloonCount}`;
        const at = Flashbangs.balloonSpot(pos);
        const alpha = SETTINGS.debugmode.value ? Flashbangs.BALLOON_DEBUG_ALPHA : 0;
        Console.ServerCommand(`ent_create prop_door_rotating { targetname "${name}" model "${Flashbangs.BALLOON_MODEL}" ` +
            `origin "${at.x} ${at.y} ${at.z}" solid 6 rendercolor "255 255 255" disableshadows 1 modelscale 2 renderamt ${alpha} }`);
        return name;
    }

    private static isGlass(ent: Entity): boolean {
        const cls = ent.GetClassName();
        if (cls === "func_breakable_surf" || cls === "func_breakable") return true;
        const model = (ent as ModelEntity).GetModelName?.().toLowerCase() ?? "";
        return model.includes("glass") || model.includes("window");
    }

    /** Whether the flash reaches the eye; up to 5 panes of glass do not block it. */
    private static reaches(eye: Vec3, flash: Vec3): boolean {
        const ignore: Entity[] = [];
        for (let pane = 0; pane < 5; pane++) {
            const tr = Instance.TraceLine({ start: eye, end: flash, ignorePlayers: true, ignoreEntity: ignore });
            if (tr.fraction >= 0.95) return true;
            if (!tr.hitEntity?.IsValid() || !Flashbangs.isGlass(tr.hitEntity)) return false;
            ignore.push(tr.hitEntity);
        }
        return false;
    }

    /** Feed color of a blind time: green for a long one (a good flash) down to red. */
    private static secondsColor(seconds: number): HudColor {
        return seconds >= 3 ? "green" : seconds >= 1.6 ? "yellow" : seconds >= 0.6 ? "orange" : "red";
    }

    /** A feed line for each player the flashbang that went off at `pos` blinded. */
    private report(pos: Vec3) {
        for (const controller of players.getValidPlayers()) {
            const pawn = controller.GetPlayerPawn();
            if (!players.isValidEnt(pawn)) continue;
            const eye = pawn.GetEyePosition();
            const toFlash = MathUtil.vecSub(pos, eye);
            const dist = MathUtil.vecMag(toFlash);
            if (dist > Flashbangs.MAX_DISTANCE || !Flashbangs.reaches(eye, pos)) continue;
            const cos = MathUtil.clamp(MathUtil.vecDot(players.getEyeForward(pawn), MathUtil.vecNorm(toFlash)), -1, 1);
            const angle = Math.acos(cos) / DEG2RAD;
            const tier = Flashbangs.ANGLE_TIERS.find(t => angle <= t.maxAngle);
            if (!tier) continue;
            const seconds = tier.seconds * (1 - dist / Flashbangs.MAX_DISTANCE);
            if (seconds <= Flashbangs.MIN_REPORTED_SECONDS) continue;
            hudFeed.add([
                [players.feedName(controller) + " ", "grey"],
                ["was flashed for ", "default"],
                [`${seconds.toFixed(2)}s `, Flashbangs.secondsColor(seconds)],
                [`(Dist: ${Math.round(dist)}u, Ang: ${Math.round(angle)}°)`, "grey"],
            ], "flash_hit");
        }
    }

    update() {
        if (lineupScanner.isScanning) return;
        const noblind = SETTINGS.noblind.value;
        if (!SETTINGS.print_flash.value && !noblind) { this.flashes.clear(); return; }
        for (const ent of EntityUtil.findByClass("flashbang_projectile")) {
            if (!this.flashes.has(ent)) this.flashes.set(ent, null);
        }
        for (const [ent, lastPos] of this.flashes) {
            const balloon = this.balloons.get(ent);
            if (ent.IsValid()) {
                const pos = ent.GetAbsOrigin();
                this.flashes.set(ent, pos);
                if (!noblind) continue;
                if (balloon) EntityUtil.findByName(balloon)?.Teleport({ position: Flashbangs.balloonSpot(pos) });
                else this.balloons.set(ent, this.spawnBalloon(pos));
                continue;
            }
            this.flashes.delete(ent);
            if (balloon) {
                EntityUtil.findByName(balloon)?.Kill();
                this.balloons.delete(ent);
            }
            if (SETTINGS.print_flash.value && lastPos) this.report(lastPos);
        }
    }
}

/**
 * print_spotted: who saw whom first. A pair is checked again when one of the two moved or turned: the view cone, then
 * traces to points on the body. The other one seeing back within PAIR_WINDOW_SECONDS adds the delay to the line.
 */
class SpottedDetector {
    private static readonly PAIR_WINDOW_SECONDS = 5;
    /** A pair seen within this long (seconds) is still seen: no new line. */
    private static readonly STICKY_SECONDS = 0.5;
    private static readonly MAX_DISTANCE = 8192;
    /** cos² of half the field of view (110 degrees). */
    private static readonly HALF_FOV_COS_SQ = Math.cos(55 * DEG2RAD) ** 2;
    /** The middle of the body above the feet, for the view cone. */
    private static readonly CENTER_HEIGHT_STAND = 36;
    private static readonly CENTER_HEIGHT_CROUCH = 27;
    /** Points on the body: forward, right, up from the feet (turned with the body), and whether the trace hits hitboxes. */
    private static readonly POINTS_STAND: [number, number, number, boolean][] = [
        [5.8,    0,    70.2,  false],
        [0,    -12,    62,    false],
        [0,      9,    62,    false],
        [9,    -10.2,  50.3,  false],
        [9,      8.8,  49.6,  false],
        [21,     1.6,  55.6,  true],
        [-10,   -6.5,  40,    false],
        [13.8,  -7.5,  21.5,  false],
        [-2,     9.6,  19.5,  false],
        [17.7,  -9,     3,    true],
        [-11,   10.9,   3,    false],
    ];
    private static readonly POINTS_CROUCH: [number, number, number, boolean][] = [
        [9.5,    0,    52.3,  false],
        [3,    -14.6,  46,    false],
        [3,      4.6,  46,    false],
        [11,   -12,    32.5,  true],
        [7,      7,    32.5,  false],
        [20.7,   1.6,  37.3,  true],
        [-15.3, -6.5,  25,    false],
        [12.6, -11.4,  22,    true],
        [-3.5,  12.4,  19.5,  false],
        [16.2, -11.9,   3,    true],
        [-11,   12,     2.8,  false],
    ];

    /** Per "viewer|target" slot pair: when the viewer last saw the target, and whether it sees it now. */
    private sightings = new Map<string, { time: number, visible: boolean }>();
    /** Per "lower|higher" slot pair: who saw the other one first, and when. */
    private firstSightings = new Map<string, { slot: number, name: string, time: number }>();
    /** Per player slot: where it stood and looked at the last check. */
    private poses = new Map<number, { x: number, y: number, z: number, pitch: number, yaw: number }>();

    private reset() {
        this.sightings.clear();
        this.firstSightings.clear();
        this.poses.clear();
    }

    /** A player left: its pairs go. */
    forget(slot: number) {
        const involves = (key: string) => key.startsWith(`${slot}|`) || key.endsWith(`|${slot}`);
        for (const key of this.sightings.keys()) if (involves(key)) this.sightings.delete(key);
        for (const key of this.firstSightings.keys()) if (involves(key)) this.firstSightings.delete(key);
        this.poses.delete(slot);
    }

    /** Whether the trace gets to the target, through the glow copies of players' models. */
    private static traceReaches(start: Vec3, end: Vec3, viewer: CSPlayerPawn, target: CSPlayerPawn, traceHitboxes: boolean): boolean {
        const ignore: Entity[] = [viewer];
        for (let step = 0; step < 4; step++) {
            const tr = Instance.TraceLine({ start, end, ignoreEntity: ignore, traceHitboxes });
            if (!tr.didHit) return false;
            if (tr.hitEntity === target) return true;
            if (!tr.hitEntity?.GetEntityName().startsWith(Glow.NAME_PREFIX)) return false;
            ignore.push(tr.hitEntity);
        }
        return false;
    }

    /** In debug mode every point is traced and drawn (green: reached). */
    private static canSee(viewer: CSPlayerPawn, target: CSPlayerPawn, debug: boolean): boolean {
        const eye = viewer.GetEyePosition();
        const forward = players.getEyeForward(viewer);
        const feet = target.GetAbsOrigin();
        const ducking = players.isPawnDucking(target);
        const dx = feet.x - eye.x, dy = feet.y - eye.y;
        const dz = feet.z + (ducking ? SpottedDetector.CENTER_HEIGHT_CROUCH : SpottedDetector.CENTER_HEIGHT_STAND) - eye.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < 1 || distSq > SpottedDetector.MAX_DISTANCE ** 2) return false;
        const dot = dx * forward.x + dy * forward.y + dz * forward.z;
        if (dot <= 0 || dot * dot < SpottedDetector.HALF_FOV_COS_SQ * distSq) return false;
        const start = MathUtil.pointAhead(eye, forward, 4);
        const yaw = target.GetAbsAngles().yaw * DEG2RAD;
        const cos = Math.cos(yaw), sin = Math.sin(yaw);
        const points = [{ pos: target.GetEyePosition(), hitboxes: false }];
        for (const [f, r, u, hitboxes] of ducking ? SpottedDetector.POINTS_CROUCH : SpottedDetector.POINTS_STAND) {
            points.push({ pos: { x: feet.x + cos * f + sin * r, y: feet.y + sin * f - cos * r, z: feet.z + u }, hitboxes });
        }
        let seen = false;
        for (const { pos, hitboxes } of points) {
            const reached = SpottedDetector.traceReaches(start, pos, viewer, target, hitboxes);
            if (reached) seen = true;
            if (debug) Instance.DebugSphere({ center: pos, radius: 1.2, color: reached ? { r: 0, g: 255, b: 0 } : { r: 255, g: 0, b: 0 }, duration: 0 });
            else if (seen) return true;
        }
        return seen;
    }

    /** A new sighting: the pair's first gets a line; the other one's within PAIR_WINDOW_SECONDS adds its delay to it. */
    private onSighting(viewer: CSPlayerController, target: CSPlayerController, now: number) {
        const a = viewer.GetPlayerSlot(), b = target.GetPlayerSlot();
        const pair = a < b ? `${a}|${b}` : `${b}|${a}`;
        const first = this.firstSightings.get(pair);
        if (!first || now - first.time >= SpottedDetector.PAIR_WINDOW_SECONDS) {
            const name = players.feedName(viewer);
            this.firstSightings.set(pair, { slot: a, name, time: now });
            hudFeed.add([
                [name, "green"], [" spotted ", "default"], [players.feedName(target), "lightRed"], [" first", "default"],
            ], "spotted", null, pair);
            return;
        }
        if (first.slot === a) return;
        hudFeed.add([
            [first.name, "green"], [" spotted ", "default"], [players.feedName(viewer), "lightRed"], [" first", "default"],
            [` [+${(now - first.time).toFixed(3)}s]`, "olive"],
        ], "spotted", null, pair);
        this.firstSightings.delete(pair);
    }

    update(now: number) {
        const debug = SETTINGS.debugmode.value;
        if (!SETTINGS.print_spotted.value && !debug) { this.reset(); return; }
        if (lineupScanner.isScanning) return;
        const alive: { ctrl: CSPlayerController, pawn: CSPlayerPawn, moved: boolean }[] = [];
        for (const ctrl of players.getValidPlayers()) {
            const pawn = ctrl.GetPlayerPawn();
            if (!players.isValidEnt(pawn) || !pawn.IsAlive() || pawn.IsNoclipping()) continue;
            const pos = pawn.GetAbsOrigin(), ang = pawn.GetEyeAngles();
            const last = this.poses.get(ctrl.GetPlayerSlot());
            const moved = !last || Math.abs(pos.x - last.x) > 0.1 || Math.abs(pos.y - last.y) > 0.1 || Math.abs(pos.z - last.z) > 0.1 ||
                Math.abs(ang.pitch - last.pitch) > 0.1 || Math.abs(ang.yaw - last.yaw) > 0.1;
            if (moved) this.poses.set(ctrl.GetPlayerSlot(), { x: pos.x, y: pos.y, z: pos.z, pitch: ang.pitch, yaw: ang.yaw });
            alive.push({ ctrl, pawn, moved });
        }
        for (const viewer of alive) {
            for (const target of alive) {
                if (viewer === target) continue;
                const key = `${viewer.ctrl.GetPlayerSlot()}|${target.ctrl.GetPlayerSlot()}`;
                const sighting = this.sightings.get(key);
                if (!viewer.moved && !target.moved && !debug) {
                    if (sighting?.visible) sighting.time = now;
                    continue;
                }
                if (!SpottedDetector.canSee(viewer.pawn, target.pawn, debug)) {
                    if (sighting) sighting.visible = false;
                    continue;
                }
                this.sightings.set(key, { time: now, visible: true });
                if (!sighting || now - sighting.time > SpottedDetector.STICKY_SECONDS) this.onSighting(viewer.ctrl, target.ctrl, now);
            }
        }
        for (const [key, sighting] of this.sightings) {
            if (now - sighting.time > SpottedDetector.STICKY_SECONDS) this.sightings.delete(key);
        }
        for (const [pair, first] of this.firstSightings) {
            if (now - first.time > SpottedDetector.PAIR_WINDOW_SECONDS) this.firstSightings.delete(pair);
        }
    }
}

/**
 * The 7-slot carousels of the bottom menus (teleport menu, lineup zone picker): slot 3 is the selected item. A move slides
 * the track one slot (ShiftLeft / ShiftRight), then snaps it back without a transition and shows the new labels.
 */
class Carousel {
    static readonly SLOTS = 7;
    static readonly CENTER = 3;
    private static readonly SLIDE_TICKS = 16;

    /** A slide is running: the menus ignore further moves until it is done. */
    static animating = false;

    /** Writes the labels around `selectedIndex` (wrapped into range, and returned) into `${varPrefix}0..6` of the track. */
    static fill<T>(layout: HudLayout, trackId: string, varPrefix: string, items: readonly T[], selectedIndex: number, getName: (item: T) => string, maxLen: number): number {
        const idx = items.length > 0 ? MathUtil.wrapIndex(selectedIndex, items.length) : selectedIndex;
        for (let i = 0; i < Carousel.SLOTS; i++) {
            const item = Carousel.itemAt(items, idx, i - Carousel.CENTER);
            const name = item !== null ? getName(item) : "";
            layout.SetDialogVariableString(trackId, `${varPrefix}${i}`, name ? TextUtil.truncateName(name, maxLen) : "");
        }
        return idx;
    }

    /** The item `offset` slots from the selected one (wrapping around); a single item is only shown in the center. */
    private static itemAt<T>(items: readonly T[], selectedIndex: number, offset: number): T | null {
        if (items.length === 0 || (items.length === 1 && offset !== 0)) return null;
        return items[MathUtil.wrapIndex(selectedIndex + offset, items.length)];
    }

    private static resetShift(layout: HudLayout, trackId: string) {
        layout.SetHasClass(trackId, "NoTransition", true);
        layout.SetHasClass(trackId, "ShiftLeft", false);
        layout.SetHasClass(trackId, "ShiftRight", false);
    }

    /** Slides the track one slot (`dir` > 0: to the left), then calls `onDone` to show the new labels (its menu may have closed). */
    static async animate(trackId: string, dir: number, onDone: () => void) {
        const layout = hudLayouts.getLayout();
        if (!layout) { onDone(); return; }
        Carousel.animating = true;
        Carousel.resetShift(layout, trackId);
        await scheduler.waitForTicks(1);
        const sliding = hudLayouts.getLayout();
        if (!sliding) { Carousel.animating = false; onDone(); return; }
        sliding.SetHasClass(trackId, "NoTransition", false);
        sliding.SetHasClass(trackId, dir > 0 ? "ShiftLeft" : "ShiftRight", true);
        Sounds.play("click");
        await scheduler.waitForTicks(Carousel.SLIDE_TICKS);
        const done = hudLayouts.getLayout();
        if (!done) { Carousel.animating = false; onDone(); return; }
        Carousel.resetShift(done, trackId);
        onDone();
        await scheduler.waitForTicks(1);
        hudLayouts.getLayout()?.SetHasClass(trackId, "NoTransition", false);
        Carousel.animating = false;
    }
}

/**
 * Teleport menu, three rows: who is teleported, to a player or a saved position, and which one. The player it points at
 * glows red; a position destination is shown by the glowing preview model.
 */
class TeleportMenu {
    /** The preview model stands this far below the position's feet. */
    private static readonly PREVIEW_DROP = 36.5;
    isOpen = false;
    /** 0: who, 1: player or position, 2: where. */
    private row = 0;
    private mode: "player" | "position" = "player";
    private sourceIndex = 0;
    private destIndex = 0;
    /** The toolbar was open: closing with [RELOAD] brings it back. */
    private reopenToolbar = false;
    private highlighted: CSPlayerController | null = null;

    private sources(): readonly CSPlayerController[] { return players.getValidPlayers(); }

    private destinations(): ({ name: string, controller: CSPlayerController } | { name: string, entry: TeleportEntry })[] {
        if (this.mode === "player") return this.sources().map(controller => ({ name: controller.GetPlayerName(), controller }));
        return positions.loadPositions().map((entry, i) => ({ name: `POS ${i + 1}`, entry }));
    }

    /** The player the menu points at: the one to teleport, or the player destination. */
    highlightedController(): CSPlayerController | null {
        if (!this.isOpen) return null;
        if (this.row === 0) return this.sources()[this.sourceIndex] ?? null;
        if (this.row === 2 && this.mode === "player") return this.sources()[this.destIndex] ?? null;
        return null;
    }

    private syncGlows() {
        const now = this.highlightedController();
        if (now === this.highlighted) return;
        const old = this.highlighted;
        this.highlighted = now;
        if (players.isValidEnt(old)) glow.update(old);
        if (players.isValidEnt(now)) glow.update(now);
    }

    private render() {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        hudLayouts.setFocusedRow(layout, "pu_teleport_row_", 3, this.row);
        const sources = this.sources();
        this.sourceIndex = Carousel.fill(layout, "pu_teleport_row_0_track", "teleport_row_0_", sources, this.sourceIndex, c => c.GetPlayerName(), 16);
        layout.SetHasClass("pu_teleport_mode_player", "Selected", this.mode === "player");
        layout.SetHasClass("pu_teleport_mode_position", "Selected", this.mode === "position");
        const dests = this.destinations();
        this.destIndex = Carousel.fill(layout, "pu_teleport_row_2_track", "teleport_row_2_", dests, this.destIndex, d => d.name, 20);
        // The title says what [USE] does in the end: who goes where.
        const who = sources[this.sourceIndex]?.GetPlayerName();
        const dest = dests[this.destIndex];
        hudLayouts.setCachedText(layout, "pu_teleport", "teleport_title",
            `TELEPORT  ·  ${TextUtil.truncateName(who, 20) || "-"}  ➔  ${TextUtil.truncateName(dest?.name, 20) || "-"}`);
        this.syncGlows();
        const preview = EntityUtil.findByName(POSITION_PREVIEW_NAME);
        if (this.row === 2 && dest && "entry" in dest) {
            preview?.Teleport({ position: { x: dest.entry.x, y: dest.entry.y, z: dest.entry.z - TeleportMenu.PREVIEW_DROP } });
            if (preview) EntityUtil.fireOn(preview, "TurnOn");
        } else if (preview) EntityUtil.fireOn(preview, "TurnOff");
    }

    open() {
        if (!Menus.requestOpen("teleport")) return;
        this.reopenToolbar = Menus.isOpen("toolbar");
        this.isOpen = true;
        this.row = 0;
        this.mode = "player";
        this.destIndex = 0;
        // The host is preselected as the one who is teleported.
        this.sourceIndex = Math.max(0, this.sources().findIndex(c => c.GetPlayerSlot() === HOST_SLOT));
        this.highlighted = null;
        if (!hudLayouts.getLayout()) return;
        toolbar.hideForMenu();
        hudLayouts.setHostClass("pu_teleport_titles", "Active", true);
        this.render();
        hudLayouts.setMenuPanel("pu_teleport", true);
    }

    toggle() { if (this.isOpen) this.close(); else this.open(); }

    close(reopenToolbar: boolean = this.reopenToolbar) {
        if (!this.isOpen) return;
        this.isOpen = false;
        if (players.isValidEnt(this.highlighted)) glow.update(this.highlighted);
        this.highlighted = null;
        EntityUtil.fireByName(POSITION_PREVIEW_NAME, "TurnOff");
        hudLayouts.setHostClass("pu_teleport_titles", "Active", false);
        hudLayouts.setMenuPanel("pu_teleport", false, {
            reopen: reopenToolbar ? () => toolbar.openAtButton("pu_category_pos", "pu_button_teleport") : undefined,
        });
    }

    move(dir: number) {
        if (!this.isOpen || Carousel.animating) return;
        if (this.row === 0) {
            const count = this.sources().length;
            if (count <= 1) return;
            this.sourceIndex = MathUtil.cycleIndex(this.sourceIndex, dir, count);
            Carousel.animate("pu_teleport_row_0_track", dir, () => { if (this.isOpen) this.render(); });
        } else if (this.row === 1) {
            this.mode = this.mode === "player" ? "position" : "player";
            this.destIndex = 0;
            this.render();
            Sounds.play("click");
        } else {
            const count = this.destinations().length;
            if (count <= 1) return;
            this.destIndex = MathUtil.cycleIndex(this.destIndex, dir, count);
            Carousel.animate("pu_teleport_row_2_track", dir, () => { if (this.isOpen) this.render(); });
        }
    }

    /** [USE]: the next row; on the last one, teleports. */
    activate() {
        if (!this.isOpen) return;
        if (this.row === 2) { this.teleport(); return; }
        if (this.row === 0 && this.sources().length === 0) { Sounds.play("error"); return; }
        this.row++;
        if (this.row === 2) this.destIndex = 0;
        this.render();
        Sounds.play("click");
    }

    input(pawn: CSPlayerPawn) {
        if (pawn.WasInputJustPressed(CSInputs.USE)) {
            this.activate();
            players.closeBuyMenuForPawn(pawn);
        }
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) this.back();
    }

    /** [RELOAD]: the row before; on the first one, closes. */
    back() {
        if (!this.isOpen) return;
        if (this.row === 0) { this.close(); return; }
        this.row--;
        this.render();
        Sounds.play("click");
    }

    private teleport() {
        const source = this.sources()[this.sourceIndex];
        const sourcePawn = source?.GetPlayerPawn();
        const dest = this.destinations()[this.destIndex];
        let entry: TeleportEntry | null = null;
        if (dest && "entry" in dest) entry = dest.entry;
        else if (dest && dest.controller !== source) {
            const destPawn = dest.controller.GetPlayerPawn();
            if (players.isValidEnt(destPawn)) entry = positions.pawnToTeleportEntry(destPawn);
        }
        if (!players.isValidEnt(sourcePawn) || !entry) { Sounds.play("error"); return; }
        positions.teleport(sourcePawn, entry, false, { rememberBack: true });
        Sounds.play("teleported");
    }
}

/**
 * A progress bar fill that eases toward its target. Panorama can't take a width from the script: the fill is a PuPct
 * width whose `transition` blends the steps. `show` as its panel shows, then `advance` once a tick.
 */
class SmoothBar {
    /** At least this much (percent) per tick. */
    private static readonly MIN_STEP = 0.6;
    /** The share of the remaining distance covered per tick. */
    private static readonly EASE = 0.18;
    /** No glide this many ticks after `show` (its fade-in): a hidden panel isn't updated, a stale width would glide away. */
    private static readonly SHOW_TICKS = 18;
    /** The fill in percent (fractional). */
    private percent = 0;
    private noGlideTicks = 0;

    constructor(private readonly panelId: string) {}

    /** Its panel shows: the fill starts at 0 at once. */
    show(layout: HudLayout | null) {
        this.percent = 0;
        this.noGlideTicks = SmoothBar.SHOW_TICKS;
        if (!layout) return;
        hudLayouts.setCachedClass(layout, this.panelId, "NoTransition", true);
        hudLayouts.setCachedPct(layout, this.panelId, 0);
    }

    /** Moves the fill toward `target` (0..100); true once it is there. A lower target (restart) snaps back. */
    advance(layout: HudLayout, target: number): boolean {
        if (this.noGlideTicks > 0 && --this.noGlideTicks === 0) hudLayouts.setCachedClass(layout, this.panelId, "NoTransition", false);
        target = MathUtil.clamp(target, 0, 100);
        if (this.percent > target) this.percent = target;
        else if (this.percent < target) this.percent = Math.min(target, this.percent + Math.max(SmoothBar.MIN_STEP, (target - this.percent) * SmoothBar.EASE));
        hudLayouts.setCachedPct(layout, this.panelId, Math.round(this.percent));
        return this.percent >= target;
    }
}

/**
 * REPLAY > EXPORT / IMPORT through the console (ConsoleFile): EXPORT writes the recordings a few lines per tick, IMPORT
 * reads the file named in the chat; RELOAD closes (aborting an import). File, as `practiceutils` commands:
 * `--recimport_start <map> <lines>`, per recording `--recimport p<n> start | <chunk> ... | end <checksum>`, `--recimport_end`.
 */
class ReplayTransfer {
    /** Below cfg/. */
    private static readonly DIR = "practiceutils/replays";
    private static readonly LINES_PER_TICK = 10;
    /** `echoln practiceutils --recimport p10 ` is 37 characters: with up to 7 merged from a tiny last chunk far below the limit. */
    private static readonly CHUNK_CHARS = 440;
    /** The full bar stays this long before the console opens (export) or the menu closes (import). */
    private static readonly EXPORT_HOLD_TICKS = 18;
    private static readonly IMPORT_HOLD_TICKS = 24;
    /** No new line for this long during an import: the file is incomplete. */
    private static readonly STALL_SECONDS = 5.0;
    /** A sanity limit for the line count in the file. */
    private static readonly MAX_LINES = 200000;

    exportOpen = false;
    importOpen = false;
    private reopenToolbar = false;
    /** EXPORT or IMPORT: selected when the toolbar comes back. */
    private reopenButton = "pu_button_replay_export";
    private tickCounter = 0;

    private exportLines: string[] = [];
    private exportIndex = 0;
    private exportDelayTicks = 0;
    private exportHoldTicks = 0;
    private exportConsoleOpened = false;
    private readonly exportBar = new SmoothBar("pu_replay_export_bar_fill");

    private importPhase: "idle" | "awaitName" | "awaitStart" | "loading" | "finishing" = "idle";
    private importFileName = "";
    private importStartDeadline = 0;
    private importLastLineTime = 0;
    private importTotal = 0;
    private importReceived = 0;
    private importPending = new Map<number, string[]>();
    private importDecoded: (Recording | null)[] = [];
    private importHoldTicks = 0;
    /** The progress bar shows (not the instructions). */
    private importBarShown = false;
    private readonly importBar = new SmoothBar("pu_replay_import_bar_fill");

    // ---- menus ----
    openExportMenu() {
        if (!replayRecorder.recordings.some(r => r !== null)) { Feedback.error("No replays to export."); return; }
        if (!Menus.requestOpen("replayExport")) return;
        let lines: string[];
        try {
            lines = ReplayTransfer.buildExportLines(replayRecorder.recordings);
        } catch (e) {
            Console.Log(`> Replay export failed: ${e}`);
            Feedback.error("Replay export failed!");
            return;
        }
        this.reopenToolbar = toolbar.hideForMenu();
        this.reopenButton = "pu_button_replay_export";
        this.exportOpen = true;
        this.exportLines = lines;
        this.exportIndex = 0;
        this.exportDelayTicks = ConsoleFile.CLEAR_DELAY_TICKS;
        this.exportHoldTicks = ReplayTransfer.EXPORT_HOLD_TICKS;
        this.exportConsoleOpened = false;
        this.exportBar.show(hudLayouts.getLayout());
        hudLayouts.setHostClass("pu_replay_export_bar", "Active", true);
        ConsoleFile.startWriting();
        hudLayouts.refreshHints();
        Sounds.play("click");
    }

    openImportMenu() {
        if (!Menus.requestOpen("replayImport")) return;
        this.reopenToolbar = toolbar.hideForMenu();
        this.reopenButton = "pu_button_replay_import";
        this.importOpen = true;
        this.resetImportSession();
        this.importBarShown = false;
        hudLayouts.setHostClass("pu_replay_import_bar", "Active", false);
        hudLayouts.setHostClass("pu_replay_import", "Active", true);
        this.refreshImportUi();
        hudLayouts.refreshHints();
        Sounds.play("click");
    }

    toggleExportMenu() { if (this.exportOpen) this.closeMenu(); else this.openExportMenu(); }

    toggleImportMenu() { if (this.importOpen) this.closeMenu(); else this.openImportMenu(); }

    /** Closes whichever menu is open; an import stops (the rest of its file is ignored). `quiet`: no click. */
    closeMenu(quiet: boolean = false, reopenToolbar: boolean = true) {
        if (!this.exportOpen && !this.importOpen) return;
        if (this.exportOpen) ConsoleFile.stopWriting();
        this.exportOpen = false;
        this.importOpen = false;
        this.exportLines = [];
        this.exportIndex = 0;
        this.importPhase = "idle";
        this.importPending.clear();
        this.importDecoded = [];
        for (const panel of ["pu_replay_export_bar", "pu_replay_export", "pu_replay_import_bar", "pu_replay_import"]) {
            hudLayouts.setHostClass(panel, "Active", false);
        }
        this.importBarShown = false;
        const reopen = this.reopenToolbar && reopenToolbar;
        this.reopenToolbar = false;
        if (reopen) toolbar.openAtButton("pu_category_replay", this.reopenButton);
        hudLayouts.refreshHints();
        if (!quiet) Sounds.play("click");
    }

    update(now: number) {
        this.tickCounter++;
        this.updateExport();
        this.updateImport(now);
    }

    // ---- export ----
    private updateExport() {
        if (!this.exportOpen || this.exportConsoleOpened) return;
        if (this.exportDelayTicks > 0) { this.exportDelayTicks--; return; }
        const total = this.exportLines.length;
        const end = Math.min(total, this.exportIndex + ReplayTransfer.LINES_PER_TICK);
        const lastLines = this.exportIndex < end && end === total;
        for (; this.exportIndex < end; this.exportIndex++) ConsoleFile.writeLine(this.exportLines[this.exportIndex]);
        if (lastLines) ConsoleFile.fillUp(total);
        const layout = hudLayouts.getLayout();
        const barFull = layout ? this.exportBar.advance(layout, 100 * this.exportIndex / Math.max(1, total)) : true;
        // Everything written and the bar full: it shows a moment, then the instructions and the console open.
        if (this.exportIndex >= total && barFull && --this.exportHoldTicks <= 0) {
            this.exportConsoleOpened = true;
            hudLayouts.setHostClass("pu_replay_export_bar", "Active", false);
            hudLayouts.setHostClass("pu_replay_export", "Active", true);
            ConsoleUtil.hostCommand("showconsole");
        }
    }

    /** The encoded text in console-sized chunks; a tiny last one (it could be taken for `start` / `end`) is merged. */
    private static splitChunks(data: string): string[] {
        const chunks: string[] = [];
        for (let i = 0; i < data.length; i += ReplayTransfer.CHUNK_CHARS) chunks.push(data.substring(i, i + ReplayTransfer.CHUNK_CHARS));
        if (chunks.length > 1 && chunks[chunks.length - 1].length < 8) {
            const tail = chunks.pop()!;
            chunks[chunks.length - 1] += tail;
        }
        return chunks;
    }

    private static buildExportLines(recs: (Recording | null)[]): string[] {
        const body: string[] = [];
        recs.forEach((rec, i) => {
            if (!rec) return;
            const tag = `p${i + 1}`;
            const data = RecordingCodec.encode(rec);
            body.push(`practiceutils --recimport ${tag} start`);
            for (const chunk of ReplayTransfer.splitChunks(data)) body.push(`practiceutils --recimport ${tag} ${chunk}`);
            body.push(`practiceutils --recimport ${tag} end ${TextUtil.checksum(data)}`);
        });
        body.push(`practiceutils --recimport_end`);
        const lines = [
            ConsoleFile.header("This replay", "Import it with REPLAY > IMPORT."),
            `practiceutils --recimport_start ${Instance.GetMapName()} ${body.length}`,
            ...body,
        ];
        if (lines.some(line => `echoln ${line}`.length > ConsoleUtil.MAX_COMMAND_LENGTH)) throw new Error("console line too long");
        return lines;
    }

    // ---- import ----
    private updateImport(now: number) {
        if (!this.importOpen) return;
        if (this.importPhase === "awaitStart" && this.tickCounter >= this.importStartDeadline) {
            this.failImport(`${this.importFileLabel()} not found!`);
            return;
        }
        if (this.importPhase === "loading" && now - this.importLastLineTime > ReplayTransfer.STALL_SECONDS) {
            this.failImport(`${this.importFileLabel()} is incomplete!`);
            return;
        }
        // Every tick: the bar eases toward the progress between the (bursty) lines of the file.
        const barFull = this.refreshImportUi();
        if (this.importPhase === "finishing" && barFull && --this.importHoldTicks <= 0) this.closeMenu(true);
    }

    private resetImportSession() {
        this.importPhase = this.importOpen ? "awaitName" : "idle";
        this.importFileName = "";
        this.importTotal = 0;
        this.importReceived = 0;
        this.importPending.clear();
        this.importDecoded = [];
    }

    /** `Replay File "name.log"`, for the error messages. */
    private importFileLabel(): string {
        return `Replay File "${this.importFileName}.log"`;
    }

    private failImport(message: string) {
        Feedback.error(message);
        this.resetImportSession();
        this.refreshImportUi();
    }

    /** "name", "name.log" or quoted; null unless plain file name characters (it goes into a quoted console command). */
    private static sanitizeFileName(text: string): string | null {
        let name = text.trim();
        if (name.length >= 2 && name.startsWith("\"") && name.endsWith("\"")) name = name.slice(1, -1).trim();
        name = name.replace(/\.log$/i, "").trim();
        if (!/^[A-Za-z0-9_.\- ]{1,100}$/.test(name) || name.includes("..")) return null;
        return name;
    }

    /** While the import waits for a file name, the host's next chat message is that name. */
    onChat(player: CSPlayerController | undefined, text: string) {
        if (!this.importOpen || this.importPhase !== "awaitName" || player?.GetPlayerSlot() !== HOST_SLOT) return;
        const name = ReplayTransfer.sanitizeFileName(text);
        if (!name) { Feedback.error("Invalid file name!"); return; }
        this.importFileName = name;
        this.importPhase = "awaitStart";
        this.importStartDeadline = this.tickCounter + ConsoleFile.READ_START_TIMEOUT_TICKS;
        this.refreshImportUi();
        ConsoleFile.read(`${ReplayTransfer.DIR}/${name}.log`);
    }

    /** `practiceutils --recimport...` lines of the file; false for anything else (the `practiceutils` help). */
    handleImportCommand(argStr: string): boolean {
        const args = TextUtil.splitArgs(argStr);
        if (args.length === 0 || !args[0].startsWith("--recimport")) return false;
        try {
            this.processImportLine(args);
        } catch (e) {
            Console.Log(`> Replay import error: ${e}`);
            if (this.importOpen && this.importPhase !== "idle") this.failImport(`${this.importFileLabel()} is corrupted!`);
        }
        return true;
    }

    private processImportLine(args: string[]) {
        if (args[0] === "--recimport_start") { this.onImportStart(args); return; }
        // After an abort or a failure the rest of the file still arrives for a moment: dropped.
        if (!this.importOpen || this.importPhase !== "loading") return;
        this.importReceived++;
        this.importLastLineTime = Instance.GetGameTime();
        if (args[0] === "--recimport_end") { this.onImportEnd(); return; }
        if (args[0] !== "--recimport") throw new Error(`unknown command ${args[0]}`);
        this.onImportRecordingLine(args);
    }

    private onImportStart(args: string[]) {
        if (!this.importOpen || this.importPhase !== "awaitStart") return;
        if (args[1] !== Instance.GetMapName()) {
            // The map name goes into a console command (HUD hint): plain characters only.
            const fileMap = (args[1] ?? "").replace(/[^A-Za-z0-9_.\-]/g, "").substring(0, 64) || "another map";
            this.failImport(`${this.importFileLabel()} is for ${fileMap}!`);
            return;
        }
        const total = parseInt(args[2] ?? "", 10);
        if (isNaN(total) || total < 1 || total > ReplayTransfer.MAX_LINES) throw new Error("bad line count");
        this.importPhase = "loading";
        this.importTotal = total;
        this.importReceived = 0;
        this.importPending.clear();
        this.importDecoded = new Array(MAX_EXECUTE_SLOTS).fill(null);
        this.importLastLineTime = Instance.GetGameTime();
        this.refreshImportUi();
    }

    private onImportRecordingLine(args: string[]) {
        const m = /^p(\d+)$/.exec(args[1] ?? "");
        const slot = m ? parseInt(m[1], 10) : 0;
        if (slot < 1 || slot > MAX_EXECUTE_SLOTS) throw new Error("bad player slot");
        const kind = args[2];
        if (args.length === 3 && kind === "start") {
            if (this.importPending.has(slot) || this.importDecoded[slot - 1]) throw new Error(`duplicate p${slot}`);
            this.importPending.set(slot, []);
            return;
        }
        const chunks = this.importPending.get(slot);
        if (!chunks) throw new Error(`p${slot} data without start`);
        if (args.length === 3) { chunks.push(kind); return; }
        if (args.length === 4 && kind === "end") {
            const data = chunks.join("");
            if (TextUtil.checksum(data) !== args[3]) throw new Error(`p${slot} checksum mismatch`);
            this.importDecoded[slot - 1] = RecordingCodec.decode(data);
            this.importPending.delete(slot);
            return;
        }
        throw new Error("malformed line");
    }

    private onImportEnd() {
        if (this.importReceived !== this.importTotal) throw new Error(`expected ${this.importTotal} lines, got ${this.importReceived}`);
        if (this.importPending.size > 0) throw new Error("unterminated recording");
        const count = this.importDecoded.filter(r => r !== null).length;
        if (count === 0) throw new Error("no recordings in file");
        replayRecorder.importRecordings(this.importDecoded);
        Feedback.success(`> Replay imported (${count} recording${count === 1 ? "" : "s"}).`);
        // The bar runs up to 100% first; updateImport closes the menu.
        this.importPhase = "finishing";
        this.importHoldTicks = ReplayTransfer.IMPORT_HOLD_TICKS;
    }

    /** The instructions until the import starts (and after a failure), then the bar, advanced; true once it is full. */
    private refreshImportUi(): boolean {
        const layout = hudLayouts.getLayout();
        if (!layout) return true;
        const wantBar = this.importPhase === "loading" || this.importPhase === "finishing";
        if (wantBar !== this.importBarShown) {
            this.importBarShown = wantBar;
            if (wantBar) this.importBar.show(layout);
            hudLayouts.setHostClass("pu_replay_import_bar", "Active", wantBar);
            hudLayouts.setHostClass("pu_replay_import", "Active", !wantBar);
        }
        const target = this.importPhase === "loading" ? 100 * this.importReceived / Math.max(1, this.importTotal)
            : this.importPhase === "finishing" ? 100 : 0;
        const barFull = this.importBar.advance(layout, target);
        if (!wantBar) {
            const text = this.importPhase === "awaitStart" ? `Looking for  ${this.importFileName}.log ...` : "Waiting for the file name...";
            hudLayouts.setCachedText(layout, "pu_replay_import", "replay_import_status", text);
        }
        return barFull;
    }
}

/** The practice toolbar: a row of categories over the selected category's buttons. */
class Toolbar {
    isOpen = false;
    /** The row the arrows move in. */
    focus: ToolbarSelection["focus"] = "category";
    categoryIndex = 0;
    buttonIndex = 0;
    /** ZOOM is on (fov_cs_debug ZOOM_FOV). */
    zoomOn = false;
    /** The button each category had selected when it was left. */
    private buttonIndexByCategory: Record<number, number> = {};
    /** The toolbar gave way to the game's buy menu: it comes back when that closes. */
    private hidForBuyMenu = false;

    /** A menu takes the toolbar's place: true if it was open (the menu then brings it back). */
    hideForMenu(): boolean {
        if (!this.isOpen) return false;
        this.isOpen = false;
        hudLayouts.setHostClass("pu_toolbar", "Hidden", true);
        return true;
    }

    /** The game's buy menu: the toolbar gives way while it is open and comes back as it was when it closes (if it may). */
    followBuyMenu(pawn: CSPlayerPawn | null) {
        const buying = pawn !== null && pawn.IsBuyMenuOpen();
        if (buying && this.isOpen) {
            this.hidForBuyMenu = this.hideForMenu();
            hudLayouts.refreshHints();
        } else if (!buying && this.hidForBuyMenu) {
            this.hidForBuyMenu = false;
            if (Menus.requestOpen("toolbar")) this.restore();
        }
    }

    /** Where the toolbar stands, to bring it back like that (`openWith`). */
    selection(): ToolbarSelection {
        return { category: this.categoryIndex, sub: this.buttonIndex, focus: this.focus };
    }

    /** Opens on this selection; the button row of a category without buttons (TEAM, weapon menu, settings) isn't focused. */
    openWith(selection: ToolbarSelection) {
        const hasButtons = (PU_TOOLBAR_CATEGORIES[selection.category]?.buttons.length ?? 0) > 0;
        this.categoryIndex = selection.category;
        this.buttonIndex = selection.sub;
        this.focus = selection.focus === "sub" && hasButtons ? "sub" : "category";
        this.restore();
    }

    /** Opens with this button selected and focused. */
    openAtButton(categoryId: string, buttonId: string) {
        const category = Math.max(0, PU_TOOLBAR_CATEGORIES.findIndex(c => c.id === categoryId));
        const sub = Math.max(0, PU_TOOLBAR_CATEGORIES[category].buttons.indexOf(buttonId));
        this.openWith({ category, sub, focus: "sub" });
    }

    /** Shows the toolbar again as it was left, after a menu that hid it. */
    restore() {
        this.isOpen = true;
        this.show();
        hudLayouts.refreshHints();
    }

    /** Brings every label up to date and shows the toolbar. */
    private show() {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        settings.refreshLayout();
        this.refreshValues();
        this.refreshSelection();
        replayRecorder.refreshUi();
        layout.SetHasClassForPlayer(HOST_SLOT, "pu_toolbar", "Hidden", false);
    }

    /** The values on the buttons that aren't settings. */
    refreshValues() {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        const pawn = players.getHostPawn();
        const target = TeamSwitcher.otherTeam(pawn?.GetTeamNumber());
        hudLayouts.setCachedText(layout, "pu_button_zoom", "zoom_value", TextUtil.onOff(this.zoomOn));
        hudLayouts.setCachedText(layout, "pu_category_team", "team_target", target === TEAM_T ? "T" : "CT");
        hudLayouts.setCachedText(layout, "pu_group_team", "team_hint", target === TEAM_T ? "Switch to Terrorist" : "Switch to Counter-Terrorist");
        hudLayouts.setCachedText(layout, "pu_button_noclip", "noclip_value", TextUtil.onOff(!!pawn?.IsNoclipping()));
        hudLayouts.setCachedText(layout, "pu_button_c4_damage", "c4_damage_value", ["OFF", "A", "B"][cvars.c4DamageMode]);
        hudLayouts.setCachedText(layout, "pu_button_impact", "impact_value", TextUtil.onOff(cvars.impactEnabled()));
        hudLayouts.setCachedText(layout, "pu_button_bot_mimic", "bot_mimic_value", TextUtil.onOff(cvars.botMimicOn()));
        hudLayouts.setCachedText(layout, "pu_button_mimic_yaw", "mimic_yaw_value", String(Math.round(cvars.mimicYawOffset() * 100) / 100));
    }

    /** The focused row, the selected category and button, and the help line about the selected one. */
    refreshSelection() {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        layout.SetHasClass("pu_toolbar_categories", "Focused", this.focus === "category");
        layout.SetHasClass("pu_toolbar_subcategories", "Focused", this.focus === "sub");
        PU_TOOLBAR_CATEGORIES.forEach((cat, i) => {
            const isCurrent = i === this.categoryIndex;
            layout.SetHasClass(cat.id, "Selected", isCurrent);
            layout.SetHasClass(cat.group, "Hidden", !isCurrent);
            cat.buttons.forEach((id, b) => layout.SetHasClass(id, "Selected", isCurrent && b === this.buttonIndex));
        });
        const cat = PU_TOOLBAR_CATEGORIES[this.categoryIndex];
        const selectedId = this.focus === "sub" && cat.buttons.length > 0 ? cat.buttons[this.buttonIndex] : cat.id;
        // Not while the weapon menu is open: the window reaches down to where the line is.
        const help = SETTINGS.toolbar_help.value && !weapons.isMenuOpen(HOST_SLOT) ? TOOLBAR_HELP[selectedId] ?? "" : "";
        hudLayouts.setCachedText(layout, "pu_toolbar_help", "toolbar_help", help);
        hudLayouts.setCachedClass(layout, "pu_toolbar_help", "Hidden", help === "");
    }

    /** menu_left / menu_right: the open menu's arrows, else the focused row's. */
    move(dir: number) {
        if (Menus.isOpen("teleport")) { teleportMenu.move(dir); return; }
        const submenu = TOOLBAR_SUBMENUS.find(m => m.open);
        if (submenu) { submenu.navigate(dir); return; }
        if (!this.isOpen || Menus.isOpen("settings")) return;
        if (this.focus === "category") {
            this.buttonIndexByCategory[this.categoryIndex] = this.buttonIndex;
            this.categoryIndex = MathUtil.cycleIndex(this.categoryIndex, dir, PU_TOOLBAR_CATEGORIES.length);
            this.buttonIndex = this.buttonIndexByCategory[this.categoryIndex] ?? 0;
        } else {
            const count = PU_TOOLBAR_CATEGORIES[this.categoryIndex].buttons.length;
            if (count > 0) this.buttonIndex = MathUtil.cycleIndex(this.buttonIndex, dir, count);
        }
        this.refreshSelection();
        Sounds.play("click");
    }

    /** menu_use and [USE]: the teleport menu's, else opens the selected category's buttons or presses the selected button. */
    activate() {
        if (Menus.isOpen("teleport")) { teleportMenu.activate(); return; }
        if (Menus.isBlocked("toolbarInput") || !this.isOpen || Menus.isOpen("settings")) return;
        const cat = PU_TOOLBAR_CATEGORIES[this.categoryIndex];
        if (this.focus === "sub") {
            const buttonId = cat.buttons[this.buttonIndex];
            if (!buttonId) return;
            hudLayouts.flash(buttonId, BUTTON_FLASH_TICKS);
            this.press(buttonId);
            return;
        }
        hudLayouts.flash(cat.id, BUTTON_FLASH_TICKS);
        if (cat.id === "pu_category_team") {
            const host = players.getHostPawn()?.GetPlayerController();
            if (players.isValidEnt(host)) teamSwitcher.switchTeam(host);
            else Feedback.error("Can't switch team: join a team first.");
        } else if (cat.id === "pu_category_weapon_menu") weapons.openMenu();
        else if (cat.id === "pu_category_settings") settings.openMenu();
        else {
            this.focus = "sub";
            this.refreshSelection();
            Sounds.play("click");
        }
    }

    private press(buttonId: string) {
        const action = TOOLBAR_BUTTONS.get(buttonId);
        if (action) { action(players.getHostPawn()); return; }
        const m = /^pu_toggle_(.+)$/.exec(buttonId);
        if (m && (PU_TOOLBAR_TOGGLES as readonly string[]).includes(m[1])) settings.toggle(m[1]);
        else if (m && (PU_TOOLBAR_CYCLES as readonly string[]).includes(m[1])) settings.cycle(m[1]);
    }

    /** prac_toolbar_focus: the other row. */
    toggleFocus() {
        if (!this.isOpen) return;
        this.focus = this.focus === "category" ? "sub" : "category";
        this.refreshSelection();
        Sounds.play("click");
    }

    open() {
        if (!Menus.requestOpen("toolbar")) return;
        this.isOpen = true;
        if (!hudLayouts.getLayout()) return;
        this.show();
        hudLayouts.refreshHints();
        Sounds.play("click");
    }

    close() {
        replayRecorder.finishActiveRecording();
        this.isOpen = false;
        if (!hudLayouts.getLayout()) return;
        hudLayouts.setHostClass("pu_toolbar", "Hidden", true);
        hudLayouts.refreshHints();
        Sounds.play("click");
    }

    /**
     * prac_toolbar: closes the menu in the toolbar's place (not the lineup menus, nor while recording), else the toolbar.
     * `on` (prac_toolbar 1 / 0): such a menu closes too, then the toolbar shows / stays closed (also once the buy menu closes).
     */
    toggle(on?: boolean) {
        if (Menus.isOpen("settings") || Menus.isOpen("weaponMenu")) return;
        const back = on !== false;
        const submenu = TOOLBAR_SUBMENUS.find(m => m.open);
        if (Menus.isAnyOpen("replay")) replayTransfer.closeMenu(false, back);
        else if (Menus.isActive("recording") || Menus.isAnyOpen("lineup")) return;
        else if (Menus.isOpen("teleport")) { if (back) teleportMenu.close(); else teleportMenu.close(false); }
        else if (submenu) submenu.closeMenu(back);
        else if (on === undefined) on = !this.isOpen;
        if (on === false) this.hidForBuyMenu = false;
        if (on === true && !this.isOpen) this.open();
        else if (on === false && this.isOpen) this.close();
    }

    /** The host's keys while no menu is open: [RELOAD] opens (reload_open_toolbar); on the toolbar [USE] presses, [RELOAD] goes up a row or closes. */
    input(pawn: CSPlayerPawn, slot: number) {
        if (!this.isOpen) {
            if (SETTINGS.reload_open_toolbar.value && pawn.WasInputJustPressed(CSInputs.RELOAD)) this.open();
            return;
        }
        // At a spawn square or position triangle USE teleports there: no toolbar button too.
        if (pawn.WasInputJustPressed(CSInputs.USE) && !markers.isAimingAtMarker(pawn)) {
            players.closeBuyMenu(slot);
            this.activate();
        }
        if (!pawn.WasInputJustPressed(CSInputs.RELOAD)) return;
        if (this.focus === "category") { this.close(); return; }
        this.focus = "category";
        this.refreshSelection();
        Sounds.play("click");
    }
}

/**
 * A menu that takes the toolbar's place while it is open (GRENADE VISUALS, REPLAY > MANAGE, POS UTIL > MANAGE, RETHROW > EXPORT
 * TO CSAFAP). Opening hides
 * the toolbar; closing brings it back on the button that opened the menu. [RELOAD] closes, [USE] and [INSPECT] are the menu's.
 */
abstract class ToolbarSubmenu {
    open = false;
    /** The menu hid the toolbar (or took that over from its opener): closing brings it back. */
    private hidToolbar = false;

    constructor(private readonly menuId: MenuId, private readonly panelId: string,
                private readonly returnTo: { category: string, button: string }) {}

    /** Asked before the menu opens: false keeps it closed (and says why). */
    protected canOpen(): boolean { return true; }
    /** Sets the rows up, after `open` is set and before the panel shows. */
    protected abstract onOpen(): void;
    /** Undoes what the menu changed while it was open, as it closes (`open` is false already, the panel still shows). */
    protected onClose(): void {}
    /** The arrows (menu_left / menu_right). */
    abstract navigate(dir: number): void;
    /** The host's keys while the menu is open. */
    abstract input(pawn: CSPlayerPawn): void;
    /** Every tick while the menu is open: what it draws in the world. */
    draw(): void {}

    /** `hidToolbar`: the opener had hidden the toolbar and hands bringing it back over to this menu. */
    openMenu({ click = true, hidToolbar = false }: { click?: boolean, hidToolbar?: boolean } = {}) {
        if (this.open || !this.canOpen() || !Menus.requestOpen(this.menuId)) return;
        this.hidToolbar = toolbar.hideForMenu() || hidToolbar;
        this.open = true;
        this.onOpen();
        hudLayouts.setMenuPanel(this.panelId, true, { click });
    }

    /** `reopenToolbar` false: closing everything (the toolbar stays hidden). */
    closeMenu(reopenToolbar: boolean = true, click: boolean = true) {
        if (!this.open) return;
        this.open = false;
        this.onClose();
        const reopen = reopenToolbar && this.hidToolbar;
        this.hidToolbar = false;
        hudLayouts.setMenuPanel(this.panelId, false, { click, reopen: reopen ? () => this.showToolbarAtButton() : undefined });
    }

    /** Hands bringing the toolbar back over to the caller: whether the menu had hidden it. */
    releaseToolbar(): boolean {
        const hid = this.hidToolbar;
        this.hidToolbar = false;
        return hid;
    }

    /** Opens the toolbar on the button that opens this menu. */
    showToolbarAtButton() { toolbar.openAtButton(this.returnTo.category, this.returnTo.button); }

    toggleMenu() { if (this.open) this.closeMenu(); else this.openMenu(); }

    /** [RELOAD] closes, [USE] / [INSPECT] run `onUse` / `onInspect`; a handled key also closes the buy menu it opened. */
    protected handleKeys(pawn: CSPlayerPawn, onUse: () => void, onInspect?: () => void) {
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) this.closeMenu();
        else if (pawn.WasInputJustPressed(CSInputs.USE)) onUse();
        else if (onInspect && pawn.WasInputJustPressed(CSInputs.LOOK_AT_WEAPON)) onInspect();
        else return;
        players.closeBuyMenuForPawn(pawn);
    }
}

/** The GRENADE VISUALS submenu: replaces the toolbar with one row of three toggles (opened by the GRENADES button of the VISUALS tab). */
class GrenadeVisualsMenu extends ToolbarSubmenu {
    private static readonly BUTTONS = [
        { id: "pu_toggle_pip_preview",   setting: "pip_preview" },
        { id: "pu_toggle_grenade_trails", setting: "grenade_trails" },
        { id: "pu_toggle_follow_nades",  setting: "follow_nades" },
    ] as const;

    private index = 0;

    constructor() { super("grenadeVisuals", "pu_grenade_visuals", { category: "pu_category_visuals", button: "pu_button_grenades" }); }

    protected onOpen() {
        this.index = 0;
        settings.refreshLayout();
        this.updateSelection();
    }

    navigate(dir: number) {
        this.index = MathUtil.cycleIndex(this.index, dir, GrenadeVisualsMenu.BUTTONS.length);
        this.updateSelection();
        Sounds.play("click");
    }

    /** [RELOAD] returns, [USE] switches the selected toggle. */
    input(pawn: CSPlayerPawn) {
        this.handleKeys(pawn, () => {
            const button = GrenadeVisualsMenu.BUTTONS[this.index];
            hudLayouts.flash(button.id, BUTTON_FLASH_TICKS);
            settings.toggle(button.setting);
        });
    }

    private updateSelection() {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        GrenadeVisualsMenu.BUTTONS.forEach((button, i) => layout.SetHasClass(button.id, "Selected", i === this.index));
    }
}

/** RETHROW HISTORY: browse the grenade history, rethrow one or go to its thrower's spot; its trail is drawn. */
class GrenadeHistoryMenu extends ToolbarSubmenu {
    /** The selected entry. */
    index = 0;

    constructor() { super("grenadeHistory", "pu_rethrow_history", { category: "pu_category_rethrow", button: "pu_button_rethrow_history" }); }

    protected canOpen(): boolean {
        grenadeHistory.ensureLoaded();
        if (grenadeHistory.entries.length > 0) return true;
        Feedback.error("No grenades in history.");
        return false;
    }

    protected onOpen() {
        this.index = 0;
        this.refresh();
    }

    /** A new grenade went in front: the selection stays on its entry. */
    onEntryAdded() {
        if (!this.open) return;
        this.index = Math.min(this.index + 1, grenadeHistory.entries.length - 1);
        this.refresh();
    }

    private selected(): GrenadeHistoryEntry | undefined { return grenadeHistory.entries[this.index]; }

    /** The selected entry's trail and air time (it counts while the grenade flies). */
    draw() {
        const entry = this.selected();
        if (!entry) return;
        GrenadeHistory.drawTrail(entry);
        const time = entry.airTime ?? Instance.GetGameTime() - entry.spawnTime;
        const layout = hudLayouts.getLayout();
        if (layout) hudLayouts.setCachedText(layout, "pu_rethrow_history_row_2", "rethrow_history_time", `${time.toFixed(2)}s`);
    }

    private refresh() {
        const layout = hudLayouts.getLayout();
        const entry = this.selected();
        if (!layout || !entry) return;
        const count = grenadeHistory.entries.length;
        layout.SetDialogVariableString("pu_rethrow_history_row_0", "rethrow_history_index", TextUtil.ofTotal(this.index + 1, count));
        for (let i = 0; i < MAX_GRENADE_HISTORY; i++) {   // one dot per grenade, the selected one a gold dash
            hudLayouts.setCachedClass(layout, `pu_rethrow_history_dot_${i}`, "Hidden", i >= count);
            hudLayouts.setCachedClass(layout, `pu_rethrow_history_dot_${i}`, "Current", i === this.index);
        }
        layout.SetDialogVariableString("pu_rethrow_history", "rethrow_history_title", entry.displayThrow);
        layout.SetDialogVariableString("pu_rethrow_history_row_0", "rethrow_history_grenade", entry.grenadeName);
        hudLayouts.setCachedOneOf(layout, "pu_rethrow_history_grenade", "grenade", GrenadeCatalog.cssClass(entry.grenadeKey));
        layout.SetDialogVariableString("pu_rethrow_history_row_2", "rethrow_history_thrower", entry.throwerName);
        layout.SetDialogVariableString("pu_rethrow_history_row_2", "rethrow_history_yaw",   `${entry.yaw.toFixed(3)}°`);
        layout.SetDialogVariableString("pu_rethrow_history_row_2", "rethrow_history_pitch", `${entry.pitch.toFixed(3)}°`);
        this.draw();
    }

    navigate(dir: number) {
        const count = grenadeHistory.entries.length;
        if (count <= 1) return;
        this.index = MathUtil.cycleIndex(this.index, dir, count);
        this.refresh();
        hudLayouts.flash(dir < 0 ? "pu_rethrow_history_left" : "pu_rethrow_history_right", ARROW_BLINK_TICKS);
        Sounds.play("click");
    }

    /** [RELOAD] closes, [USE] rethrows the selected grenade, [INSPECT] teleports to its thrower's spot. */
    input(pawn: CSPlayerPawn) {
        this.handleKeys(pawn, () => {
            const entry = this.selected();
            if (!entry) return;
            throwTracker.spawnGrenade(entry);
            // The throwing spot (printpos style) and where it landed.
            Console.Log(GrenadeHistory.setposLine(entry.throwerPos, entry.pitch, entry.yaw));
            const land = GrenadeHistory.landingOf(entry);
            Console.Log(land ? GrenadeHistory.positionLine(land) : "> Landing position not available yet: the grenade is still in flight.");
            Sounds.play("click");
        }, () => {
            const entry = this.selected();
            if (!entry) return;
            positions.teleport(pawn, GrenadeHistory.throwerSpot(entry), false, { rememberBack: true });
            Sounds.play("teleported");
        });
    }
}

/** LINEUP > TARGET: pick a zone and draw it with three aimed points (the scan's target: a padded box around them). */
class LineupTargetMenu extends ToolbarSubmenu {
    /** The selected zone. */
    zoneIndex = 0;
    /** 0: the zone picker, 1: placing the points. */
    private row = 0;
    /** The zone before it was redrawn: back if the new one is left unfinished. */
    private backup: Zone | null = null;

    constructor() { super("lineupTarget", "pu_lineup_target", { category: "pu_category_lineup", button: "pu_button_lineup_target" }); }

    /** Tints a label like the zone in the world (PuZone--green, PuZone--cyan ...). */
    static setZoneClass(layout: HudLayout, labelId: string, zoneIndex: number) {
        ZONE_NAMES.forEach((name, i) => layout.SetHasClass(labelId, `PuZone--${name.toLowerCase()}`, i === zoneIndex));
    }

    protected onOpen() {
        this.row = 0;
        this.backup = null;
        this.render();
    }

    protected onClose() {
        if (this.row === 1) this.abortEdit();
        this.row = 0;
    }

    /** An unfinished zone (under 3 points) gets back what it had before, or no points. */
    private abortEdit() {
        const zone = lineupScanner.zones[this.zoneIndex];
        const backup = this.backup;
        this.backup = null;
        if (zone.points.length >= 3) return;
        Object.assign(zone, backup ?? { points: [], min: null, max: null });
        Console.Log(`> Zone ${this.zoneIndex + 1} ${backup ? "restored" : "aborted"}.`);
    }

    private render() {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        this.zoneIndex = Carousel.fill(layout, "pu_lineup_target_zone_carousel", "lineup_target_zone_", ZONE_NAMES, this.zoneIndex, name => name.toUpperCase(), 16);
        for (let slot = 0; slot < Carousel.SLOTS; slot++) {
            LineupTargetMenu.setZoneClass(layout, `pu_lineup_target_zone_label_${slot}`, MathUtil.wrapIndex(this.zoneIndex + slot - Carousel.CENTER, MAX_ZONES));
        }
        layout.SetDialogVariableString("pu_lineup_target_row_1", "lineup_target_points", `[ ${lineupScanner.zones[this.zoneIndex].points.length} / 3 ] points defined`);
        hudLayouts.setFocusedRow(layout, "pu_lineup_target_row_", 2, this.row);
    }

    navigate(dir: number) {
        if (this.row !== 0 || Carousel.animating) return;
        this.zoneIndex = MathUtil.cycleIndex(this.zoneIndex, dir, MAX_ZONES);
        Carousel.animate("pu_lineup_target_zone_carousel", dir, () => { if (this.open) this.render(); });
    }

    private addPoint(pawn: CSPlayerPawn, zone: Zone) {
        const p = players.getAimTraceEnd(pawn);
        zone.points.push(p);
        Console.Log(`> Zone ${this.zoneIndex + 1} point ${zone.points.length}/3 at ${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.z)}`);
    }

    /** [RELOAD]: back to the picker (undoing an unfinished zone), or closes. [USE]: redraws the zone, a point per press. */
    input(pawn: CSPlayerPawn) {
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
            if (this.row === 1) {
                this.abortEdit();
                this.row = 0;
                this.render();
                Sounds.play("click");
            } else this.closeMenu();
            players.closeBuyMenuForPawn(pawn);
            return;
        }
        if (!pawn.WasInputJustPressed(CSInputs.USE)) return;
        const zone = lineupScanner.zones[this.zoneIndex];
        if (this.row === 0) {
            // The old zone is kept until the new one is complete.
            this.backup = zone.min ? { ...zone } : null;
            Object.assign(zone, { points: [], min: null, max: null });
            this.addPoint(pawn, zone);
            this.row = 1;
            Feedback.click(`> Editing zone ${this.zoneIndex + 1} (${ZONE_NAMES[this.zoneIndex]}).`);
            this.render();
            return;
        }
        this.addPoint(pawn, zone);
        Sounds.play("click");
        if (zone.points.length === 3) {
            const pad = SETTINGS.lineup_zone_padding.value;
            const along = (axis: "x" | "y" | "z") => zone.points.map(p => p[axis]);
            zone.min = { x: Math.min(...along("x")) - pad, y: Math.min(...along("y")) - pad, z: Math.min(...along("z")) - pad };
            zone.max = { x: Math.max(...along("x")) + pad, y: Math.max(...along("y")) + pad, z: Math.max(...along("z")) + pad };
            Sounds.play("success");
            Console.Log(`> Zone ${this.zoneIndex + 1} complete.`);
            this.row = 0;
            this.backup = null;
        }
        players.closeBuyMenuForPawn(pawn);
        this.render();
    }
}

/**
 * LINEUP > SCAN's aim window while it waits for the reference throw: a # of the yaw and pitch range's lines, gold while
 * their row is focused. On the crosshair (the scan is centred on the aim at the throw), shaped by the view's pitch. Its
 * numbers go as flags on pu_scan_area, nested frames add them up (gen_scan_area.py).
 */
class ScanArea {
    private static readonly PANEL = "pu_scan_area";
    /** HUD px per unit of tan at fov 90, at any aspect ratio (540 / tan(73.74° / 2)); at fov f: this / tan(f / 2). */
    private static readonly FOCAL_90 = 720;
    /** Angles go in 0.1° from -90°: the low FINE_BITS as flags, the rest as one of the codes with 4 of 9 flags (css). */
    private static readonly ANGLE_BASE = 900;
    private static readonly FINE_BITS = 4;
    private static readonly COARSE_CODES = MathUtil.codesWithOnes(9, 4);
    /** How far the lines run past the window's corners (px). */
    private static readonly OVER = 48;
    /** The HUD from its centre (px): half its height, at most half its width (32:9). The yaw lines' labels need TOP_ROOM. */
    private static readonly HUD_HALF_H = 540;
    private static readonly HUD_HALF_W = 1920;
    private static readonly TOP_ROOM = 32;
    /** Frame reach (px): y from -Y_BASE, x up to X_REACH (a yaw line there: hidden), the pitch lines' middle, a line. */
    private static readonly Y_BASE = 1024;
    private static readonly X_REACH = 2047;
    private static readonly PITCH_REACH = 2047;
    private static readonly LINE_REACH = 1600;
    /** A pitch line ends at the yaw line, or at its last point this near the crosshair (px), looked for in END_STEPS. */
    private static readonly END_REACH = 2000;
    private static readonly END_STEPS = 64;
    /** No line beyond what the view can look at (degrees above / below level). */
    private static readonly MAX_ELEVATION = 89;
    private static readonly PITCH_LINES = [["Up", 1], ["Down", -1]] as const;

    /** Each tick while LINEUP > SCAN is open; `row`: the menu's focused row (0 yaw, 1 pitch, 2 step). */
    update(pawn: CSPlayerPawn, row: number) {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        const S = ScanArea;
        const H = hudLayouts;
        const flags = (prefix: string, value: number) => H.setCachedFlags(layout, S.PANEL, prefix, value);
        const turn = (prefix: string, degrees: number) => {
            const code = Math.round(degrees * 10) + S.ANGLE_BASE;
            flags(`${prefix}Fine--b`, code & ((1 << S.FINE_BITS) - 1));
            flags(`${prefix}Coarse--b`, S.COARSE_CODES[code >> S.FINE_BITS]);
        };
        const focal = S.FOCAL_90 / Math.tan((toolbar.zoomOn ? ZOOM_FOV : 90) / 2 * DEG2RAD);
        const up = -pawn.GetEyeAngles().pitch;
        const upRad = up * DEG2RAD;
        const yaw = Math.min(lineupScanner.yawRange, 89.9);
        const pitch = lineupScanner.pitchRange;
        // Pitch lines: each half straight from (0, -/+ middle) to the yaw line and on; the label left of the left end.
        const middle = Math.round(Math.min(focal * Math.tan(pitch * DEG2RAD), S.PITCH_REACH));
        flags("PuScanPitch--b", middle);
        for (const [line, sign] of S.PITCH_LINES) {
            const end = S.lineEnd(up, up + sign * pitch, yaw, focal);
            H.setCachedClass(layout, S.PANEL, `PuScanArea--no${line}`, end === null);
            if (!end) continue;
            const dy = end.y + sign * middle;
            const tilt = Math.atan2(dy, end.x);
            const length = Math.round(Math.min(Math.hypot(end.x, dy) + S.OVER, S.LINE_REACH));
            turn(`PuScan${line}Tilt`, tilt / DEG2RAD);
            flags(`PuScan${line}Length--b`, length);
            flags(`PuScan${line}LabelX--b`, Math.round(length * Math.cos(tilt)));
            flags(`PuScan${line}LabelY--b`, Math.round(MathUtil.clamp(-sign * middle + length * Math.sin(tilt), -S.Y_BASE, S.Y_BASE - 1)) + S.Y_BASE);
        }
        // Yaw lines: through (±edge, 0), leaning to v (straight above / below); each hangs from its top end, cut to the HUD.
        const tanYaw = Math.tan(yaw * DEG2RAD);
        const t = tanYaw * Math.sin(upRad);
        const edge = focal * tanYaw * Math.cos(upRad);
        const stretch = Math.hypot(1, t);
        const corner = (sign: number) => Math.abs(up + sign * pitch) > S.MAX_ELEVATION ? null : S.toScreen(-yaw, up + sign * pitch, up, focal);
        const above = corner(1), below = corner(-1);
        let top = Math.max(above ? above.y - S.OVER / stretch : -Infinity, -S.HUD_HALF_H + S.TOP_ROOM);
        let bottom = Math.min(below ? below.y + S.OVER / stretch : Infinity, S.HUD_HALF_H);
        if (upRad > 0) top = Math.max(top, -focal / Math.tan(upRad));
        if (upRad < 0) bottom = Math.min(bottom, -focal / Math.tan(upRad));
        if (t > 0) bottom = Math.min(bottom, (S.HUD_HALF_W - edge) / t);
        if (t < 0) top = Math.max(top, (S.HUD_HALF_W - edge) / t);
        const shown = top < bottom && edge + top * t <= S.HUD_HALF_W;
        flags("PuScanTopX--b", shown ? Math.round(edge + top * t) : S.X_REACH);
        flags("PuScanTopY--b", shown ? Math.round(top) + S.Y_BASE : S.Y_BASE);
        flags("PuScanYawLength--b", shown ? Math.round(Math.min((bottom - top) * stretch, S.LINE_REACH)) : 0);
        turn("PuScanLean", Math.atan(t) / DEG2RAD);
        H.setCachedClass(layout, S.PANEL, "PuScanArea--yawFocused", row === 0);
        H.setCachedClass(layout, S.PANEL, "PuScanArea--pitchFocused", row === 1);
        H.setCachedText(layout, S.PANEL, "scan_yaw", `${lineupScanner.yawRange}°`);
        H.setCachedText(layout, S.PANEL, "scan_pitch_up", `+${pitch}°`);
        H.setCachedText(layout, S.PANEL, "scan_pitch_down", `-${pitch}°`);
        H.setCachedHostClass(layout, S.PANEL, "Active", true);
    }

    hide() {
        const layout = hudLayouts.getLayout();
        if (layout) hudLayouts.setCachedHostClass(layout, ScanArea.PANEL, "Active", false);
    }

    /** The right end of the line at `elevation` (degrees above level): at the yaw line, or its last point near enough; null: none. */
    private static lineEnd(up: number, elevation: number, yaw: number, focal: number): { x: number, y: number } | null {
        const S = ScanArea;
        if (Math.abs(elevation) > S.MAX_ELEVATION) return null;
        let end: { x: number, y: number } | null = null;
        for (let k = 1; k <= S.END_STEPS; k++) {
            const p = S.toScreen(-yaw * k / S.END_STEPS, elevation, up, focal);
            if (!p || Math.abs(p.x) > S.END_REACH || Math.abs(p.y) > S.END_REACH) break;
            end = p;
        }
        return end;
    }

    /** A direction (yaw from the aim, + left; degrees above level) on the HUD, from the crosshair, y down; null: behind. */
    private static toScreen(yaw: number, elevation: number, up: number, focal: number): { x: number, y: number } | null {
        const [y, e, u] = [yaw * DEG2RAD, elevation * DEG2RAD, up * DEG2RAD];
        const dx = Math.cos(e) * Math.cos(y), dy = Math.cos(e) * Math.sin(y), dz = Math.sin(e);
        const ahead = dx * Math.cos(u) + dz * Math.sin(u);
        if (ahead <= 1e-6) return null;
        return { x: -focal * dy / ahead, y: -focal * (dz * Math.cos(u) - dx * Math.sin(u)) / ahead };
    }
}

/** LINEUP > SCAN: the scan's yaw and pitch range and step; the host's next grenade is the reference throw and starts it. */
class LineupScanMenu extends ToolbarSubmenu {
    /** What one press of the arrows changes, and the limits (degrees). */
    private static readonly YAW_CHANGE = 1;
    private static readonly PITCH_CHANGE = 1;
    private static readonly ANGLE_STEP_CHANGE = 0.02;
    private static readonly MIN_YAW = 1;
    private static readonly MAX_YAW = 90;
    private static readonly MIN_PITCH = 1;
    private static readonly MAX_PITCH = 90;
    private static readonly MIN_ANGLE_STEP = 0.02;
    private static readonly MAX_ANGLE_STEP = 5;
    private row = 0;

    constructor() { super("lineupScanSetup", "pu_lineup_scan", { category: "pu_category_lineup", button: "pu_button_lineup_scan" }); }

    protected canOpen(): boolean {
        if (lineupScanner.zones.some(z => z.min !== null)) return true;
        Feedback.error("Define at least one target zone first.");
        return false;
    }

    protected onOpen() {
        this.row = 0;
        lineupScanner.prepareReferenceThrow();
        this.render();
    }

    protected onClose() {
        lineupScanner.stopWaiting();
        scanArea.hide();
    }

    /** The aim window on the HUD. */
    draw() {
        const pawn = players.getHostPawn();
        if (pawn) scanArea.update(pawn, this.row);
    }

    private render() {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        layout.SetDialogVariableString("pu_lineup_scan_row_0", "lineup_scan_yaw", String(lineupScanner.yawRange));
        layout.SetDialogVariableString("pu_lineup_scan_row_1", "lineup_scan_pitch", String(lineupScanner.pitchRange));
        layout.SetDialogVariableString("pu_lineup_scan_row_2", "lineup_scan_step", lineupScanner.angleStep.toFixed(2));
        layout.SetDialogVariableString("pu_lineup_scan", "lineup_scan_title", `SCANS: ${lineupScanner.scanCount()} - THROW A NADE TO START`);
        hudLayouts.setFocusedRow(layout, "pu_lineup_scan_row_", 3, this.row);
    }

    navigate(dir: number) {
        if (this.row === 0) lineupScanner.yawRange = MathUtil.clamp(lineupScanner.yawRange + dir * LineupScanMenu.YAW_CHANGE, LineupScanMenu.MIN_YAW, LineupScanMenu.MAX_YAW);
        else if (this.row === 1) lineupScanner.pitchRange = MathUtil.clamp(lineupScanner.pitchRange + dir * LineupScanMenu.PITCH_CHANGE, LineupScanMenu.MIN_PITCH, LineupScanMenu.MAX_PITCH);
        else lineupScanner.angleStep = MathUtil.clamp(+(lineupScanner.angleStep + dir * LineupScanMenu.ANGLE_STEP_CHANGE).toFixed(2), LineupScanMenu.MIN_ANGLE_STEP, LineupScanMenu.MAX_ANGLE_STEP);
        this.render();
        hudLayouts.flash(`pu_lineup_scan_row_${this.row}_${dir < 0 ? "left" : "right"}`, ARROW_BLINK_TICKS);
        Sounds.play("click");
    }

    /** [RELOAD]: the row before, or closes. [USE]: the next row (not at a marker: USE teleports there). [INSPECT]: a desubticked W-JT. */
    input(pawn: CSPlayerPawn) {
        if (pawn.WasInputJustPressed(CSInputs.LOOK_AT_WEAPON)) {
            desubtickedJumpThrow.press();
            return;
        }
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
            if (this.row === 0) this.closeMenu();
            else {
                this.row--;
                this.render();
                Sounds.play("click");
            }
            players.closeBuyMenuForPawn(pawn);
            return;
        }
        if (!pawn.WasInputJustPressed(CSInputs.USE) || markers.isAimingAtMarker(pawn)) return;
        this.row = (this.row + 1) % 3;
        this.render();
        Sounds.play("click");
        players.closeBuyMenuForPawn(pawn);
    }
}

/**
 * LINEUP > SCAN's [INSPECT]: the host does a desubticked W jumpthrow (its throw starts the scan). W is let go once [INSPECT]
 * is, whatever is open by then. Sent like the CSAFAP crouch: each command as an alias that runs itself in the host's game.
 */
class DesubtickedJumpThrow {
    private static readonly PRESS = ["+attack", "+jump", "+forward", "jump -999 0 0", "attack -999 0 0", "attack2 -999 0 0"];
    private static readonly RELEASE = ["forward -999 0 0"];
    private held = false;

    press() {
        for (const command of DesubtickedJumpThrow.PRESS) ConsoleUtil.hostCommand(command);
        this.held = true;
    }

    /** Every tick, a scan running or not: [INSPECT] up (or no host pawn): W up. */
    update(pawn: CSPlayerPawn | null) {
        if (!this.held || pawn?.IsInputPressed(CSInputs.LOOK_AT_WEAPON)) return;
        this.held = false;
        for (const command of DesubtickedJumpThrow.RELEASE) ConsoleUtil.hostCommand(command);
    }
}

/** LINEUP > RESULTS: the last scan's lineups, quickest first; [USE] puts the player on the scan spot, aiming at one. */
class LineupResultMenu extends ToolbarSubmenu {
    private index = 0;

    constructor() { super("lineupResult", "pu_lineup_result", { category: "pu_category_lineup", button: "pu_button_lineup_menu" }); }

    protected canOpen(): boolean {
        if (lineupScanner.lineups.length > 0) return true;
        Feedback.error("No lineups.");
        return false;
    }

    protected onOpen() {
        this.index = 0;
        this.render();
    }

    private render() {
        const layout = hudLayouts.getLayout();
        const lineup = lineupScanner.lineups[this.index];
        if (!layout || !lineup) return;
        layout.SetDialogVariableString("pu_lineup_result_row_0", "lineup_result_index", TextUtil.ofTotal(this.index + 1, lineupScanner.lineups.length));
        layout.SetDialogVariableString("pu_lineup_result", "lineup_result_title", ThrowTracker.formatThrowName(lineupScanner.throwType, lineupScanner.throwClick));
        layout.SetDialogVariableString("pu_lineup_result_row_2", "lineup_result_time", `${lineup.duration.toFixed(2)}s`);
        layout.SetDialogVariableString("pu_lineup_result_row_2", "lineup_result_zone", ZONE_NAMES[lineup.zoneIndex].toUpperCase());
        LineupTargetMenu.setZoneClass(layout, "pu_lineup_result_zone", lineup.zoneIndex);
        layout.SetDialogVariableString("pu_lineup_result_row_2", "lineup_result_yaw", `${lineup.yaw.toFixed(3)}°`);
        layout.SetDialogVariableString("pu_lineup_result_row_2", "lineup_result_pitch", `${lineup.pitch.toFixed(3)}°`);
    }

    navigate(dir: number) {
        if (lineupScanner.lineups.length <= 1) return;
        this.index = MathUtil.cycleIndex(this.index, dir, lineupScanner.lineups.length);
        this.render();
        hudLayouts.flash(dir < 0 ? "pu_lineup_result_left" : "pu_lineup_result_right", ARROW_BLINK_TICKS);
        Sounds.play("click");
    }

    input(pawn: CSPlayerPawn) {
        this.handleKeys(pawn, () => {
            const lineup = lineupScanner.lineups[this.index];
            if (!lineupScanner.origin || !lineup) return;
            positions.teleport(pawn, { ...lineupScanner.origin, pitch: lineup.pitch, yaw: lineup.yaw }, false, { rememberBack: true });
            Sounds.play("teleported");
        });
    }

    /** The selected lineup's flight path, lighter than its zone's color. */
    draw() {
        const path = lineupScanner.lineups[this.index]?.path;
        if (!path || path.length < 2) return;
        const [r, g, b] = ZONE_COLORS[lineupScanner.lineups[this.index].zoneIndex].map(c => Math.min(255, c + 100));
        for (let i = 0; i < path.length - 1; i++) DebugDraw.drawLine(path[i], path[i + 1], r, g, b, 0.15);
    }
}

/**
 * REPLAY > MANAGE: a row per recorded player (timeline with its throws); [USE] switches it on / off, [INSPECT] deletes it.
 * The paths are drawn in the rows' colors: the selected one opaque, the other active ones see-through. A running replay
 * keeps its line-up until its next start.
 */
class ReplayManageMenu extends ToolbarSubmenu {
    /** REPLAY MANAGE timeline: grenade marks per row (pu_replay_manage_mark_<row>_0..N-1); a recording's later grenades are not marked. */
    private static readonly TIMELINE_MARKS = 12;
    /**
     * REPLAY MANAGE timeline: its full width is TIMELINE_INTERVALS steps of whole seconds, just enough for the longest
     * recording; the header has a tick at every step (pu_replay_manage_ticks: replay_manage_tick_0..4).
     */
    private static readonly TIMELINE_INTERVALS = 4;
    /** The marks of the throw spots (smaller than a start's MANAGE_MARK_*), and the path's height over the floor. */
    private static readonly THROW_MARK_RADIUS = 12;
    private static readonly THROW_MARK_ARROW = 12;
    private static readonly THROW_MARK_ARROW_HEAD = 5;
    private static readonly PATH_LIFT = 2;
    /** How far (units) the simplified path may leave the recorded one: a straight walk becomes one line. */
    private static readonly PATH_TOLERANCE = 2;
    /** Recorded points closer together than this are merged before the path is simplified. */
    private static readonly PATH_MIN_STEP = 4;
    /** Faster than this between two frames (units/s) is a teleport: the path is not drawn across it. */
    private static readonly PATH_MAX_SPEED = 3500;

    /** The selected row: its slot index (P1 = 0). */
    private slot = 0;
    /** Each recording's path and marks. Recordings do not change once finished: worked out once. */
    private paths = new WeakMap<Recording, WorldLine[]>();
    private readonly worldLines = new ManageLines();

    constructor() { super("replayManage", "pu_replay_manage", { category: "pu_category_replay", button: "pu_button_replay_manage" }); }

    protected canOpen() {
        if (!replayRecorder.hasRecordings()) { Feedback.error("No recordings to manage."); return false; }
        return true;
    }

    protected onOpen() {
        this.slot = this.filledSlots()[0] ?? 0;
        this.refresh();
    }

    private filledSlots(): number[] {
        const slots: number[] = [];
        replayRecorder.recordings.forEach((rec, i) => { if (rec) slots.push(i); });
        return slots;
    }

    /** menu_left: the row above, menu_right: the row below (wrapping around). */
    navigate(dir: number) {
        const slots = this.filledSlots();
        if (slots.length <= 1) return;
        const pos = Math.max(0, slots.indexOf(this.slot));
        this.slot = slots[MathUtil.cycleIndex(pos, dir, slots.length)];
        this.refresh();
        Sounds.play("click");
    }

    /** [RELOAD] returns, [USE] switches the selected player on / off, [INSPECT] deletes it. */
    input(pawn: CSPlayerPawn) {
        this.handleKeys(pawn, () => this.toggleSelected(), () => this.deleteSelected());
    }

    private toggleSelected() {
        const rec = replayRecorder.recordings[this.slot];
        if (!rec) return;
        const active = !replayRecorder.isRecordingActive(rec);
        const later = replayRecorder.isReplayRunning() ? " (from the next start of the replay)" : "";
        Feedback.click(`> P${this.slot + 1} is ${active ? "ACTIVE" : "INACTIVE"}${later}.`);
        replayRecorder.setRecordingActive(rec, active);   // refreshes the rows
        hudLayouts.flash(`pu_replay_manage_row_${this.slot}`, BUTTON_FLASH_TICKS);
    }

    private deleteSelected() {
        replayRecorder.deleteRecording(this.slot);   // refreshes the rows (and closes the menu after the last one)
    }

    /** Brings the rows up to date. Called by `recorder.refreshUi` while the menu is open; closes it once nothing is left. */
    refresh() {
        const slots = this.filledSlots();
        if (slots.length === 0) { this.closeMenu(); return; }
        // After a delete the next player has moved into the selected row; after the last one the row above is selected.
        if (!slots.includes(this.slot)) this.slot = slots.filter(s => s < this.slot).pop() ?? slots[0];

        const layout = hudLayouts.getLayout();
        if (!layout) return;
        let active = 0;
        for (let i = 0; i < MAX_EXECUTE_SLOTS; i++) {
            const rec = replayRecorder.recordings[i];
            const rowId = `pu_replay_manage_row_${i}`;
            hudLayouts.setCachedClass(layout, rowId, "Hidden", !rec);
            hudLayouts.setCachedClass(layout, `pu_replay_manage_bg_${i}`, "Hidden", !rec);
            if (!rec) continue;
            const on = replayRecorder.isRecordingActive(rec);
            if (on) active++;
            hudLayouts.setCachedClass(layout, rowId, "Focused", i === this.slot);
            hudLayouts.setCachedClass(layout, rowId, "Inactive", !on);
            hudLayouts.setCachedOneOf(layout, rowId, "team", players.teamClass(rec.team));
            hudLayouts.setCachedText(layout, rowId, `replay_manage_team_${i}`, players.teamLabel(rec.team));
            hudLayouts.setCachedText(layout, rowId, `replay_manage_length_${i}`, TextUtil.formatClock(rec.duration));
            hudLayouts.setCachedText(layout, rowId, `replay_manage_status_${i}`, TextUtil.onOff(on));
        }
        this.showTimeline(layout, replayRecorder.recordings);
        const info = replayRecorder.isReplayRunning() ? "APPLIES ON NEXT START" : `${TextUtil.ofTotal(active, slots.length)} ACTIVE`;
        hudLayouts.setCachedText(layout, "pu_replay_manage", "replay_manage_title", `MANAGE REPLAY  ·  ${info}`);
    }

    /**
     * The TIMELINE column: its full width is TIMELINE_INTERVALS steps of whole seconds, the fewest that hold the
     * longest recording (2:07 -> 4 x 0:32 = 2:08), with a tick in the header at every step. Each row's span is as long as its recording; its first
     * TIMELINE_MARKS grenades get a mark at the time they were thrown, tinted like their trail.
     */
    private showTimeline(layout: HudLayout, recs: readonly (Recording | null | undefined)[]) {
        const longest = Math.max(...recs.map(rec => rec?.duration ?? 0));
        const step = Math.max(1, Math.ceil(longest / ReplayManageMenu.TIMELINE_INTERVALS));
        const full = step * ReplayManageMenu.TIMELINE_INTERVALS;
        const pct = (t: number) => Math.round(MathUtil.clamp(t / full, 0, 1) * 100);
        for (let k = 0; k <= ReplayManageMenu.TIMELINE_INTERVALS; k++) hudLayouts.setCachedText(layout, "pu_replay_manage_ticks", `replay_manage_tick_${k}`, TextUtil.formatClock(k * step));
        recs.forEach((rec, i) => {
            if (!rec) return;
            hudLayouts.setCachedPct(layout, `pu_replay_manage_span_${i}`, pct(rec.duration));
            for (let j = 0; j < ReplayManageMenu.TIMELINE_MARKS; j++) {
                const id = `pu_replay_manage_mark_${i}_${j}`;
                const grenade = rec.grenades[j];
                const def = grenade ? GrenadeCatalog.defByType(grenade.type) : undefined;
                hudLayouts.setCachedClass(layout, id, "Hidden", !def);
                if (!grenade || !def) continue;
                hudLayouts.setCachedPct(layout, id, pct(grenade.time));
                hudLayouts.setCachedOneOf(layout, id, "grenade", GrenadeCatalog.cssClass(def.key));
            }
        });
    }

    /** The active players' paths; the selected one's even if it is switched off. New ones are worked out one a tick. */
    draw() {
        const { recordings } = replayRecorder;
        const unbuilt = recordings.find(rec => rec && !this.paths.has(rec));
        if (unbuilt) this.paths.set(unbuilt, ReplayManageMenu.buildPath(unbuilt));
        const pathOf = (rec: Recording | null) => rec && this.paths.get(rec) || null;
        const active = recordings.map(rec => rec && replayRecorder.isRecordingActive(rec) ? pathOf(rec) : null);
        this.worldLines.draw(active, this.slot, pathOf(recordings[this.slot]));
    }

    /**
     * The recorded feet positions (lifted a little, so the floor does not swallow them), split where the player was teleported,
     * thinned out and simplified; plus a mark at the start (like a saved position's in POS UTIL > MANAGE) and a smaller one at
     * every throw spot, both pointing the way the player looked there.
     */
    private static buildPath(rec: Recording): WorldLine[] {
        const lift = (f: RecordingFrame): Vec3 => ({ x: f.x, y: f.y, z: f.z + ReplayManageMenu.PATH_LIFT });
        const lines: WorldLine[] = [];
        let run: Vec3[] = [];
        const endRun = () => {
            const points = ReplayManageMenu.simplify(run, ReplayManageMenu.PATH_TOLERANCE);
            for (let i = 0; i < points.length - 1; i++) lines.push([points[i], points[i + 1]]);
            run = [];
        };
        let prev: RecordingFrame | null = null;
        for (const f of rec.frames) {
            if (prev) {
                const dt = Math.max(f.t - prev.t, 1 / 64);
                const dist = Math.hypot(f.x - prev.x, f.y - prev.y, f.z - prev.z);
                if (dist > ReplayManageMenu.PATH_MAX_SPEED * dt + 64) endRun();
            }
            const p = lift(f);
            const last = run[run.length - 1];
            if (!last || Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) >= ReplayManageMenu.PATH_MIN_STEP) run.push(p);
            prev = f;
        }
        // The last recorded spot always ends the path.
        const lastFrame = rec.frames[rec.frames.length - 1];
        if (lastFrame && run.length > 0) {
            const end = lift(lastFrame), tail = run[run.length - 1];
            if (end.x !== tail.x || end.y !== tail.y || end.z !== tail.z) run.push(end);
        }
        endRun();

        const start = rec.frames[0];
        if (start) lines.push(...DebugDraw.viewTriangle(lift(start), start.yaw, MANAGE_MARK_RADIUS, MANAGE_MARK_ARROW, MANAGE_MARK_ARROW_HEAD));
        for (const g of rec.grenades) {
            const f = ReplayManageMenu.frameAt(rec.frames, g.time);
            if (f) lines.push(...DebugDraw.viewTriangle(lift(f), f.yaw, ReplayManageMenu.THROW_MARK_RADIUS, ReplayManageMenu.THROW_MARK_ARROW, ReplayManageMenu.THROW_MARK_ARROW_HEAD));
        }
        return lines;
    }

    /** The frame that plays at time `t` (the last one that starts at or before it). */
    private static frameAt(frames: RecordingFrame[], t: number): RecordingFrame | null {
        if (frames.length === 0) return null;
        let lo = 0, hi = frames.length - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (frames[mid].t <= t) lo = mid; else hi = mid - 1;
        }
        return frames[lo];
    }

    /** Ramer-Douglas-Peucker (iterative): drops the points that lie within `tolerance` of the line through their neighbours. */
    private static simplify(points: Vec3[], tolerance: number): Vec3[] {
        if (points.length <= 2) return points;
        const keep: boolean[] = new Array(points.length).fill(false);
        keep[0] = keep[points.length - 1] = true;
        const stack: [number, number][] = [[0, points.length - 1]];
        while (stack.length > 0) {
            const [a, b] = stack.pop()!;
            let worst = -1, worstDist = tolerance;
            for (let i = a + 1; i < b; i++) {
                const d = ReplayManageMenu.distanceToSegment(points[i], points[a], points[b]);
                if (d > worstDist) { worst = i; worstDist = d; }
            }
            if (worst === -1) continue;
            keep[worst] = true;
            stack.push([a, worst], [worst, b]);
        }
        return points.filter((_, i) => keep[i]);
    }

    private static distanceToSegment(p: Vec3, a: Vec3, b: Vec3): number {
        const ab = MathUtil.vecSub(b, a), ap = MathUtil.vecSub(p, a);
        const len2 = MathUtil.vecDot(ab, ab);
        const t = len2 === 0 ? 0 : MathUtil.clamp(MathUtil.vecDot(ap, ab) / len2, 0, 1);
        return MathUtil.vecMag(MathUtil.vecSub(ap, { x: ab.x * t, y: ab.y * t, z: ab.z * t }));
    }
}

/**
 * POS UTIL > MANAGE: a row per saved position of this map (Position 1 = the newest); [USE] teleports there like LOAD POS,
 * [INSPECT] deletes it. Each position is marked in the world in its row's color, the selected one opaque.
 */
class PositionManageMenu extends ToolbarSubmenu {
    /** The marks float as high as the position triangles. */
    private static readonly MARK_LIFT = POS_TRIANGLE_HEIGHT_OFFSET;
    /** Short weapon names (by class name), shown where a weapon has no icon; anything else shows its class name without "weapon_". */
    private static readonly WEAPON_NAMES: Record<string, string> = {
        weapon_glock: "GLOCK-18", weapon_usp_silencer: "USP-S", weapon_hkp2000: "P2000", weapon_p250: "P250",
        weapon_fiveseven: "FIVE-SEVEN", weapon_tec9: "TEC-9", weapon_cz75a: "CZ75", weapon_deagle: "DEAGLE",
        weapon_revolver: "R8", weapon_elite: "BERETTAS",
        weapon_mac10: "MAC-10", weapon_mp9: "MP9", weapon_mp7: "MP7", weapon_mp5sd: "MP5-SD", weapon_ump45: "UMP-45",
        weapon_p90: "P90", weapon_bizon: "PP-BIZON",
        weapon_nova: "NOVA", weapon_xm1014: "XM1014", weapon_sawedoff: "SAWED-OFF", weapon_mag7: "MAG-7",
        weapon_m249: "M249", weapon_negev: "NEGEV",
        weapon_galilar: "GALIL AR", weapon_famas: "FAMAS", weapon_ak47: "AK-47", weapon_m4a1: "M4A4",
        weapon_m4a1_silencer: "M4A1-S", weapon_sg556: "SG 553", weapon_aug: "AUG", weapon_ssg08: "SSG 08",
        weapon_awp: "AWP", weapon_g3sg1: "G3SG1", weapon_scar20: "SCAR-20",
        weapon_smokegrenade: "SMOKE", weapon_flashbang: "FLASH", weapon_hegrenade: "HE", weapon_molotov: "MOLOTOV",
        weapon_incgrenade: "INC", weapon_decoy: "DECOY",
        weapon_c4: "C4", weapon_taser: "ZEUS", weapon_healthshot: "HEALTHSHOT",
    };

    /** The selected row (0 = Position 1). */
    private index = 0;
    /** The saved positions as the rows show them (newest first). Kept up to date by `onPositionsChanged`, so drawing does not decode the save data every tick. */
    private entries: TeleportEntry[] = [];
    /** Each entry's mark. */
    private marks: WorldLine[][] = [];
    private readonly worldLines = new ManageLines();

    constructor() { super("positionManage", "pu_pos_manage", { category: "pu_category_pos", button: "pu_button_pos_manage" }); }

    protected canOpen() {
        if (positions.loadPositions().length === 0) { Feedback.error("No saved positions on this map."); return false; }
        return true;
    }

    protected onOpen() {
        this.index = 0;
        this.refresh();
    }

    /** The saved positions changed (saved, deleted, cleared): the toolbar button, and the rows while the menu is open. */
    onPositionsChanged() {
        this.updateToolbarButton();
        if (this.open) this.refresh();
    }

    /** POS UTIL > MANAGE is greyed out while nothing is saved on this map (it answers with an error then). */
    updateToolbarButton() {
        const layout = hudLayouts.getLayout();
        if (layout) hudLayouts.setCachedClass(layout, "pu_button_pos_manage", "Unavailable", positions.loadPositions().length === 0);
    }

    /** menu_left: the row above, menu_right: the row below (wrapping around). */
    navigate(dir: number) {
        if (this.entries.length <= 1) return;
        this.index = MathUtil.cycleIndex(this.index, dir, this.entries.length);
        this.refresh();
        Sounds.play("click");
    }

    /** [RELOAD] returns, [USE] teleports the host to the selected position, [INSPECT] deletes it. */
    input(pawn: CSPlayerPawn) {
        this.handleKeys(pawn, () => this.teleportSelected(pawn), () => this.deleteSelected());
    }

    /**
     * Like LOAD POS: the saved view angle and the saved weapon (the position triangles' keep settings do not apply). No
     * "Press [Duck]" hint: the row says CROUCH already.
     */
    private teleportSelected(pawn: CSPlayerPawn) {
        const entry = this.entries[this.index];
        if (!entry) return;
        if (!pawn.IsAlive()) { Feedback.error("You need to be alive to teleport."); return; }
        positions.teleport(pawn, entry, false, { duckHint: false, rememberBack: true });
        Sounds.play("teleported");
        hudLayouts.flash(`pu_pos_manage_row_${this.index}`, BUTTON_FLASH_TICKS);
    }

    private deleteSelected() {
        const index = this.index;   // the refresh below may move the selection
        const history = positions.loadPositions();
        if (index >= history.length) return;
        history.splice(index, 1);
        const moved = history.length > index ? " The positions after it moved up." : "";
        positions.savePositions(history);   // refreshes the rows (and closes the menu after the last one)
        markers.syncTriangles();
        Feedback.report(`> Deleted position ${index + 1}.${moved}`, "cleared_position");
    }

    /** Brings the rows up to date; closes the menu once nothing is left. */
    refresh() {
        this.entries = positions.loadPositions();
        this.marks = this.entries.map(PositionManageMenu.markOf);
        const count = this.entries.length;
        if (count === 0) { this.closeMenu(); return; }
        // After a delete the next position has moved into the selected row; after the last one the row above is selected.
        if (this.index >= count) this.index = count - 1;

        const layout = hudLayouts.getLayout();
        if (!layout) return;
        const fmt = PositionManageMenu.formatNumber;
        for (let i = 0; i < MAX_SAVED_POSITIONS; i++) {
            const entry = this.entries[i];
            const rowId = `pu_pos_manage_row_${i}`;
            hudLayouts.setCachedClass(layout, rowId, "Hidden", !entry);
            hudLayouts.setCachedClass(layout, `pu_pos_manage_bg_${i}`, "Hidden", !entry);
            if (!entry) continue;
            hudLayouts.setCachedClass(layout, rowId, "Focused", i === this.index);
            hudLayouts.setCachedClass(layout, rowId, "Crouched", !!entry.ducking);
            hudLayouts.setCachedOneOf(layout, rowId, "team", players.teamClass(entry.team));
            hudLayouts.setCachedText(layout, rowId, `pos_manage_team_${i}`, players.teamLabel(entry.team));
            const icon = PositionManageMenu.weaponIcon(entry.weapon);
            hudLayouts.setCachedClass(layout, rowId, "HasIcon", icon !== null);
            hudLayouts.setCachedOneOf(layout, `pu_pos_manage_weapon_icon_${i}`, "icon", icon);
            hudLayouts.setCachedText(layout, rowId, `pos_manage_stance_${i}`, entry.ducking ? "CROUCH" : "STAND");
            hudLayouts.setCachedText(layout, rowId, `pos_manage_weapon_${i}`, PositionManageMenu.weaponName(entry.weapon));
            hudLayouts.setCachedText(layout, rowId, `pos_manage_x_${i}`, fmt(entry.x));
            hudLayouts.setCachedText(layout, rowId, `pos_manage_y_${i}`, fmt(entry.y));
            hudLayouts.setCachedText(layout, rowId, `pos_manage_z_${i}`, fmt(entry.z));
            hudLayouts.setCachedText(layout, rowId, `pos_manage_yaw_${i}`, `${fmt(entry.yaw)}°`);
            hudLayouts.setCachedText(layout, rowId, `pos_manage_pitch_${i}`, `${fmt(entry.pitch)}°`);
        }
        hudLayouts.setCachedText(layout, "pu_pos_manage", "pos_manage_title", `MANAGE POSITIONS  ·  ${TextUtil.ofTotal(count, MAX_SAVED_POSITIONS)} SAVED`);
    }

    /** Three decimals, always ("123.400"); no "-0.000". */
    private static formatNumber(n: number): string {
        const rounded = Math.round(n * 1000) / 1000;
        return (rounded === 0 ? 0 : rounded).toFixed(3);
    }

    /** The weapon's icon class (PuIcon--*): every weapon of WEAPON_NAMES and the knives have one; anything else shows its name. */
    private static weaponIcon(weapon: string | null | undefined): string | null {
        if (!weapon) return null;
        return Weapons.isKnifeName(weapon) || PositionManageMenu.WEAPON_NAMES[weapon] ? TextUtil.weaponIconClass(weapon) : null;
    }

    private static weaponName(weapon: string | null | undefined): string {
        if (!weapon) return "-";
        const known = PositionManageMenu.WEAPON_NAMES[weapon];
        if (known) return known;
        if (Weapons.isKnifeName(weapon)) return "KNIFE";
        return weapon.replace(/^weapon_/, "").toUpperCase();
    }

    draw() { this.worldLines.draw(this.marks, this.index, this.marks[this.index]); }

    /**
     * A triangle around the spot's position triangle (same height and direction, sides MANAGE_MARK_GAP units further out),
     * with an arrow on its front corner in the saved view direction.
     */
    private static markOf(entry: TeleportEntry): WorldLine[] {
        const center = { x: entry.x, y: entry.y, z: entry.z + PositionManageMenu.MARK_LIFT };
        return DebugDraw.viewTriangle(center, entry.yaw, MANAGE_MARK_RADIUS, MANAGE_MARK_ARROW, MANAGE_MARK_ARROW_HEAD);
    }
}

/**
 * RETHROW > EXPORT TO CSAFAP: a checklist for one lineup on csafap (CSAFAP_STEPS). REFERENCE THROW takes the host's next
 * throw ([INSPECT]: the last one); its line-up is where the host last stood still with the release's aim (`findLineup`).
 * A picture step sets the shot up and starts photo mode for F12 (`startPhoto`); POSITION prints the setpos lines. The
 * progress stays while the map runs; a new reference throw starts the list again.
 */
class CsafapExportMenu extends ToolbarSubmenu {
    /** the line-up spot is looked for in this many seconds before the release of the reference throw. */
    private static readonly LINEUP_SECONDS = 10;
    /** standing still is on the ground and at most this fast (u/s). */
    private static readonly STILL_SPEED = 0.1;
    /** from the line-up to the release the aim stays this close to the aim at the release (degrees, pitch and yaw). */
    private static readonly AIM_TOLERANCE = 0.05;
    /** two spots further apart than this (units) are different spots. */
    private static readonly SPOT_TOLERANCE = 1;
    /** photo mode ends this long after screenshot_callback (seconds), so the HUD is not back in the screenshot. */
    private static readonly AFTER_SCREENSHOT_SECONDS = 0.5;
    /** RESULT rethrows only these grenades (the projectile classes), the others show their trail only. */
    private static readonly RESULT_RETHROWN = new Set(["smokegrenade_projectile", "molotov_projectile", "incgrenade_projectile"]);
    /** STAND HERE without a wall next to the line-up spot looks straight down. */
    private static readonly FEET_PITCH = 89;
    /** STAND HERE: a wall this close to the middle of the feet (units, level) is next to the line-up spot. */
    private static readonly WALL_RANGE = 40;
    /** STAND HERE: the walls are looked for with this many level traces all around, this high above the feet. */
    private static readonly WALL_RAYS = 16;
    private static readonly WALL_TRACE_HEIGHT = 32;
    /** STAND HERE: a surface whose normal points up or down more than this (its z) is no wall. */
    private static readonly WALL_MAX_NORMAL_Z = 0.7;
    /** STAND HERE: hits whose normals are closer than 20 degrees are the same wall. */
    private static readonly SAME_WALL_COS = Math.cos(20 * DEG2RAD);
    /** STAND HERE: two walls make a corner when they meet at 45 to 135 degrees. */
    private static readonly CORNER_COS = Math.cos(45 * DEG2RAD);
    /** STAND HERE: the standing eye above the feet (units). */
    private static readonly EYE_HEIGHT = 64;
    /**
     * EXPORT TO CSAFAP: the crosshair in photo mode, the zoomed one at fov ZOOM_FOV (CLOSE-UP, RELEASE HERE). The same cvars
     * as CROSSHAIR_CVARS. The screen height has to come last: the sizes change it to the screen's.
     */
    private static readonly CROSSHAIR = "cl_crosshairstyle 4;cl_crosshair_drawoutline 0;cl_crosshair_gap 2;cl_crosshair_length 4;cl_crosshair_thickness 2;cl_crosshair_recoil 0;cl_crosshair_t 0;cl_crosshairdot 0;cl_crosshaircolor_r 0;cl_crosshaircolor_g 255;cl_crosshaircolor_b 0;cl_crosshaircolor_a 255;cl_crosshairoutline_r 0;cl_crosshairoutline_g 0;cl_crosshairoutline_b 0;cl_crosshairoutline_a 255;cl_crosshair_screen_height 1024";
    private static readonly CROSSHAIR_ZOOM = "cl_crosshairstyle 4;cl_crosshair_drawoutline 1;cl_crosshair_gap 5;cl_crosshair_length 10;cl_crosshair_thickness 4;cl_crosshair_recoil 0;cl_crosshair_t 0;cl_crosshairdot 0;cl_crosshaircolor_r 0;cl_crosshaircolor_g 255;cl_crosshaircolor_b 0;cl_crosshaircolor_a 255;cl_crosshairoutline_r 0;cl_crosshairoutline_g 0;cl_crosshairoutline_b 0;cl_crosshairoutline_a 255;cl_crosshair_screen_height 1024";
    /** [INSPECT] in photo mode: the color of CROSSHAIR(_ZOOM) red instead. */
    private static readonly CROSSHAIR_RED = "cl_crosshaircolor_b 0;cl_crosshaircolor_r 255;cl_crosshaircolor_g 0";
    /** The detail of a picture step while it runs. */
    private static readonly PHASE_TEXT = { waitingForPop: "WAITING FOR THE POP", photo: "PRESS F12" } as const;

    /** The selected step (CSAFAP_STEPS). */
    private index = 0;
    /** The host's ticks, oldest first: LINEUP_SECONDS and one more (the grenade appears a little after the release). */
    private samples: LineupSample[] = [];
    /** The host's latest throw: a reference, or why it is none. */
    private lastThrow: CsafapReference | string | null = null;
    private reference: CsafapReference | null = null;
    /** Why the throw made while REFERENCE THROW is selected is no reference ("": none so far). */
    private rejected = "";
    /** Per step: "" to do, TAKEN or PRINTED (REFERENCE THROW is done when there is a reference). */
    private done: string[] = CSAFAP_STEPS.map(() => "");
    /** The selected picture: RESULT waiting to start photo mode (waitingForPop), photo mode (photo). */
    private phase: "idle" | "waitingForPop" | "photo" = "idle";
    /** When photo mode starts (waitingForPop) or started (photo), and its ticks played so far. */
    private photoAt = 0;
    private ticksPlayed = 0;
    /** When screenshot_callback arrived in photo mode (null: not yet): photo mode ends AFTER_SCREENSHOT_SECONDS later. */
    private screenshotAt: number | null = null;
    /**
     * r_show_build_info when the menu opened, given back when photo mode ends. The script can't read client cvars: `toggle`
     * passes it to pu_build_info (`onBuildInfo`); on (the game's default) until that arrives.
     */
    private buildInfoShown = true;
    /** The host's crosshair, read when the menu opens; null until then, or if it couldn't be read completely. */
    private hostCrosshair: CvarValues | null = null;
    /** The host's crosshair while photo mode shows CROSSHAIR(_ZOOM): its end sets it back. */
    private ownCrosshair: CvarValues | null = null;
    /** Photo mode's crosshair red (CROSSHAIR_RED), toggled by [INSPECT] in photo mode; not saved. */
    private redCrosshair = false;
    /** RESULT's photo mode: cl_drawhud 0 and r_drawviewmodel 0 until it ends. */
    private hudOff = false;
    /** RESULT's photo mode: the host's pawn at alpha 254 (`hideHost`). */
    private hiddenPawn: CSPlayerPawn | null = null;
    /** What the set-up changed: its end undoes that. */
    private zoomed = false;
    private noclipped = false;
    private ducked = false;
    /** Changes with every set-up and its end: a delayed step of an older set-up does nothing. */
    private setupToken = 0;
    /** The menu is open: the PIP preview and the game's grenade trails are off (`syncGameVisuals`). */
    gameVisualsOff = false;

    constructor() { super("csafapExport", "pu_csafap", { category: "pu_category_rethrow", button: "pu_button_csafap" }); }

    /**
     * The PIP preview and the game's grenade trails off until the menu closes. The host's crosshair and r_show_build_info are
     * read every time (quietly, with CvarReader): photo mode sets them back.
     */
    protected onOpen() {
        this.syncGameVisuals();
        this.readCrosshair();
        this.buildInfoShown = true;
        // While the reader keeps the Console channel quiet. toggle goes to the value after the current one: ";pu_build_info
        // <current>" (the cvar itself is only printed). "1" first: the game's default is found before an entry that isn't a bool.
        Console.ServerCommand('toggle r_show_build_info "1" ";pu_build_info true" "0" ";pu_build_info false"');
        this.refresh();
    }

    private readCrosshair() {
        this.hostCrosshair = null;
        recoilCrosshair.setBack();
        cvarReader.readCrosshair((crosshair) => {
            this.hostCrosshair = crosshair;
            if (!crosshair) Console.Log("> EXPORT TO CSAFAP: your crosshair could not be read completely, so the pictures keep it.");
        });
    }

    protected onClose() {
        this.leaveStep();
        this.syncGameVisuals();
    }

    /** Forgets the progress and the host's throws (-practiceutils). */
    reset() {
        this.samples = [];
        this.lastThrow = null;
        this.reference = null;
        this.done.fill("");
        this.index = 0;
    }

    /** REFERENCE THROW is selected: the host's next throw is taken. */
    get waitingForThrow(): boolean { return this.open && CSAFAP_STEPS[this.index].key === "reference"; }

    /** From the pin to the throw while waiting for it: the menu navigation is off then, so every bind (a jump on the mouse wheel) works. */
    get pinPulledWhileWaiting(): boolean { return this.waitingForThrow && throwTracker.throwRecords.get(HOST_SLOT)?.pinPulled === true; }

    // ---- the reference throw ----
    /** Once per tick, after the state histories and before the throw inputs (the tick of the release is in then). */
    sampleHost(now: number) {
        const pawn = players.getHostPawn();
        const state = players.stateHistoryOf(HOST_SLOT).at(-1);
        if (!pawn || !pawn.IsAlive() || !state) { this.samples.length = 0; return; }
        this.samples.push({ t: now, state, speed: MathUtil.vecMag(pawn.GetAbsVelocity()), onGround: pawn.GetGroundEntity() !== undefined });
        while (this.samples[0].t < now - CsafapExportMenu.LINEUP_SECONDS - 1) this.samples.shift();
    }

    /**
     * The line-up spot of a throw let go like `release` (see the class comment), or why there is none. Debug mode prints
     * what decided it: the tick that broke a rule (how long before the release, on the ground or not, speed, how far the aim
     * was off the aim at the release).
     */
    private findLineup(release: ThrowRelease): CsafapSpot | string {
        const aimOff = (s: LineupSample) => [Math.abs(s.state.angles.pitch - release.angles.pitch), Math.abs(MathUtil.angleDelta(s.state.angles.yaw, release.angles.yaw))];
        const aimed = (s: LineupSample) => aimOff(s).every(off => off <= CsafapExportMenu.AIM_TOLERANCE);
        const still = (s: LineupSample) => s.onGround && s.speed <= CsafapExportMenu.STILL_SPEED;
        const describe = (s: LineupSample) => `${(release.time - s.t).toFixed(3)} s before the release: ${s.onGround ? "on the ground" : "in the air"}, ` +
            `${s.speed.toFixed(3)} u/s, aim ${aimOff(s).map(off => off.toFixed(3)).join("° / ")}° off (pitch / yaw)`;
        const debug = (text: string) => ConsoleUtil.debug(`[csafap] ${text}`);
        debug(`release: pitch ${release.angles.pitch.toFixed(3)}°, yaw ${release.angles.yaw.toFixed(3)}°, ${release.inAir ? "in the air" : "on the ground"}`);
        let lineup: LineupSample | null = null;
        let slowest: LineupSample | null = null;
        for (let i = this.samples.length - 1; i >= 0; i--) {
            const s = this.samples[i];
            if (s.t > release.time) continue;
            if (s.t < release.time - CsafapExportMenu.LINEUP_SECONDS) break;
            if (!lineup) {
                // Back from the release to the last tick of standing still: the aim may not differ on the way.
                if (!aimed(s)) { debug(`AIM MOVED, ${describe(s)}`); return "AIM MOVED"; }
                if (still(s)) lineup = s;
                else if (s.onGround && (!slowest || s.speed < slowest.speed)) slowest = s;
            } else {
                // The stretch goes on back while the host stands still on the same spot with that aim.
                if (!still(s) || !aimed(s) || MathUtil.vecMag(MathUtil.vecSub(s.state.origin, lineup.state.origin)) > CsafapExportMenu.SPOT_TOLERANCE) {
                    debug(`before the line-up, ${describe(s)}`);
                    break;
                }
                lineup = s;
            }
        }
        if (!lineup) {
            debug(`NO STANDSTILL, slowest on the ground: ${slowest ? describe(slowest) : `none (never on the ground in ${CsafapExportMenu.LINEUP_SECONDS} s)`}`);
            return `NO STANDSTILL IN ${CsafapExportMenu.LINEUP_SECONDS} S`;
        }
        debug(`line-up, ${describe(lineup)}`);
        const { origin, angles, ducking } = lineup.state;
        return { origin: MathUtil.vecCopy(origin), pitch: angles.pitch, yaw: angles.yaw, ducking: !!ducking };
    }

    /** The host's throw that made `entry`, as a reference; or why it is none. */
    private checkThrow(entry: GrenadeHistoryEntry): CsafapReference | string {
        const release = throwTracker.throwRecords.get(HOST_SLOT)?.release;
        if (!release) return "NO RELEASE SEEN";
        const lineup = this.findLineup(release);
        if (typeof lineup === "string") return lineup;
        const thrown = throwTracker.classifyThrow(HOST_SLOT);
        const def = GrenadeCatalog.defByType(entry.type);
        // RELEASE HERE: one tick before the click was let go.
        let before: LineupSample | undefined;
        for (const s of this.samples) if (s.t < release.time) before = s;
        const releaseSpot = before
            ? { origin: MathUtil.vecCopy(before.state.origin), pitch: before.state.angles.pitch, yaw: before.state.angles.yaw,
                ducking: !!before.state.ducking, inAir: !before.onGround }
            : { ...lineup, inAir: release.inAir };
        return {
            entry,
            title: `${entry.grenadeName} · ${entry.displayThrow}`,
            weapon: def ? `weapon_${def.cls.replace(/_projectile$/, "")}` : null,
            inspectable: thrown.status === "ok" && ThrowTracker.parseThrowType(thrown.typeStr).moveDir === "",
            rethrown: def !== undefined && CsafapExportMenu.RESULT_RETHROWN.has(def.cls),
            lineup,
            release: releaseSpot,
            releaseNeeded: releaseSpot.ducking !== lineup.ducking
                || MathUtil.vecMag(MathUtil.vecSub(releaseSpot.origin, lineup.origin)) > CsafapExportMenu.SPOT_TOLERANCE,
        };
    }

    /** A grenade the host threw (`entry`: its RETHROW HISTORY entry). While REFERENCE THROW is selected it is the next reference, if it can be one. */
    onHostThrow(entry: GrenadeHistoryEntry | null) {
        if (!entry) return;
        this.lastThrow = this.checkThrow(entry);
        if (this.waitingForThrow) {
            if (typeof this.lastThrow === "string") { this.rejected = this.lastThrow; Sounds.play("error"); }
            else this.takeReference(this.lastThrow);
        }
        if (this.open) this.refresh();
    }

    /** [INSPECT] on REFERENCE THROW: the last throw, if it can be a reference, may be taken after the throw and is not the reference already. */
    private takeableLastThrow(): CsafapReference | null {
        const last = this.lastThrow;
        return last !== null && typeof last !== "string" && last.inspectable && last !== this.reference ? last : null;
    }

    /** A new reference: the list starts again at LINE-UP. */
    private takeReference(ref: CsafapReference) {
        this.reference = ref;
        this.done.fill("");
        this.select(CSAFAP_STEPS.findIndex(step => step.key === "lineup"));
        Feedback.success(`> EXPORT TO CSAFAP: reference throw ${ref.title}.`);
    }

    /** A row that is shown: RELEASE HERE only when it is needed (or before there is a reference). */
    private shown(i: number): boolean {
        return CSAFAP_STEPS[i].key !== "release" || !this.reference || this.reference.releaseNeeded;
    }

    /** Selects row `i`: the step that was selected is left (its set-up ends). */
    private select(i: number) {
        this.leaveStep();
        this.index = i;
    }

    /** Leaving the selected step: its set-up ends, the reason of a rejected throw goes. */
    private leaveStep() {
        this.endSetup();
        this.rejected = "";
    }

    // ---- keys ----
    /** menu_left: the shown step above, menu_right: the one below (wrapping around). Not in photo mode. */
    navigate(dir: number) {
        if (this.phase === "photo") return;
        let i = this.index;
        do i = MathUtil.cycleIndex(i, dir, CSAFAP_STEPS.length); while (!this.shown(i));
        this.select(i);
        this.refresh();
        Sounds.play("click");
    }

    /**
     * [RELOAD] returns, or cancels a picture that runs (the failed sound, the row stays); [USE] and [INSPECT]: see `hint`.
     * [INSPECT] in a photo mode with CROSSHAIR(_ZOOM) toggles its color red.
     */
    input(pawn: CSPlayerPawn) {
        if (this.phase === "idle") { this.handleKeys(pawn, () => this.use(pawn), () => this.inspect()); return; }
        if (this.ownCrosshair && pawn.WasInputJustPressed(CSInputs.LOOK_AT_WEAPON)) this.toggleRedCrosshair();
        if (!pawn.WasInputJustPressed(CSInputs.RELOAD)) return;
        this.failPicture();
        players.closeBuyMenuForPawn(pawn);
    }

    private use(pawn: CSPlayerPawn) {
        const step = CSAFAP_STEPS[this.index];
        const ref = this.reference;
        if (step.key === "reference") return;
        if (!ref) { Feedback.error("Throw a reference grenade first."); return; }
        if (step.key === "position" ? !this.printPosition(ref) : !this.takePicture(pawn, step, ref)) return;
        hudLayouts.flash(`pu_csafap_row_${this.index}`, BUTTON_FLASH_TICKS);
        this.refresh();
    }

    /** [INSPECT] on REFERENCE THROW: the last thrown grenade, if it can be taken. */
    private inspect() {
        const last = CSAFAP_STEPS[this.index].key === "reference" ? this.takeableLastThrow() : null;
        if (!last) return;
        hudLayouts.flash(`pu_csafap_row_${this.index}`, BUTTON_FLASH_TICKS);
        this.takeReference(last);
        this.refresh();
    }

    /** The hint line: the keys of the selected step in its state. */
    hint(): string {
        if (this.phase !== "idle") return "[RELOAD] Cancel";
        const step = CSAFAP_STEPS[this.index];
        const keys: string[] = [];
        if (step.key === "reference") {
            if (this.takeableLastThrow()) keys.push("[INSPECT] Take Last Thrown Grenade");
        } else if (this.reference) {
            keys.push(step.key === "position" ? "[USE] Dump Position to Console"
                : step.key === "result" && this.reference.rethrown ? "[USE] Rethrow & Photo Mode" : "[USE] Photo Mode");
        }
        keys.push("[RELOAD] Return");
        return keys.join("   ·   ");
    }

    // ---- pictures ----
    /** [USE] on a picture: sets it up (see the class comment) and starts photo mode (RESULT's: when the rethrown grenade pops); false: it can't. */
    private takePicture(pawn: CSPlayerPawn, step: CsafapStep, ref: CsafapReference): boolean {
        if (step.key === "result") {
            if (ref.entry.airTime === null) { Feedback.error("The grenade has not landed yet."); return false; }
            this.endSetup();
            if (!ref.rethrown) { this.startPhoto(); return true; }
            throwTracker.spawnGrenade(ref.entry);
            this.phase = "waitingForPop";
            this.photoAt = Instance.GetGameTime() + ref.entry.airTime;
            return true;
        }
        if (!pawn.IsAlive()) { Feedback.error("You need to be alive to teleport."); return false; }
        this.endSetup();
        const spot = step.key === "release" ? ref.release
            : step.key === "stand" ? { ...ref.lineup, ...CsafapExportMenu.feetView(ref.lineup), ducking: false } : ref.lineup;
        this.placeHost(pawn, spot, step.key === "stand" ? null : ref.weapon);
        if (spot.ducking) this.setDuck(true);
        if (step.key === "closeup" || step.key === "release") this.setZoom(true);
        if (step.key === "release" && ref.release.inAir) this.holdInAir(pawn, ref.release);
        this.startPhoto();
        return true;
    }

    /**
     * STAND HERE's view of the line-up spot: next to two walls that make a corner it looks into the corner, next to one wall
     * at that wall, both at where they meet the floor (in front of the feet); next to no wall straight down, the line-up's
     * way. The walls: WALL_RAYS level traces out to WALL_RANGE, grouped by their normals, the nearest first.
     */
    private static feetView(spot: CsafapSpot): { pitch: number, yaw: number } {
        const start = { x: spot.origin.x, y: spot.origin.y, z: spot.origin.z + CsafapExportMenu.WALL_TRACE_HEIGHT };
        /** Per wall: its level normal (towards the spot) and its distance from the spot. */
        const walls: { normal: Vec3, dist: number }[] = [];
        for (let k = 0; k < CsafapExportMenu.WALL_RAYS; k++) {
            const a = (k / CsafapExportMenu.WALL_RAYS) * 2 * Math.PI;
            const end = { x: start.x + Math.cos(a) * CsafapExportMenu.WALL_RANGE, y: start.y + Math.sin(a) * CsafapExportMenu.WALL_RANGE, z: start.z };
            const tr = Instance.TraceLine({ start, end, ignorePlayers: true });
            if (!tr.didHit || tr.startedInSolid || Math.abs(tr.normal.z) > CsafapExportMenu.WALL_MAX_NORMAL_Z) continue;
            const normal = MathUtil.vecNorm({ x: tr.normal.x, y: tr.normal.y, z: 0 });
            const dist = MathUtil.vecDot(MathUtil.vecSub(start, tr.end), normal);
            const same = walls.find(w => MathUtil.vecDot(w.normal, normal) > CsafapExportMenu.SAME_WALL_COS);
            if (!same) walls.push({ normal, dist });
            else if (dist < same.dist) same.dist = dist;
        }
        walls.sort((p, q) => p.dist - q.dist);
        const first = walls[0];
        if (!first) return { pitch: CsafapExportMenu.FEET_PITCH, yaw: spot.yaw };
        const second = walls.find(w => Math.abs(MathUtil.vecDot(w.normal, first.normal)) < CsafapExportMenu.CORNER_COS);
        // Where to look, level with the feet: the corner (both walls' lines crossing) or the foot of the wall in front.
        let target = { x: start.x - first.normal.x * first.dist, y: start.y - first.normal.y * first.dist };
        if (second) {
            const [a1, b1, c1] = [first.normal.x, first.normal.y, first.normal.x * target.x + first.normal.y * target.y];
            const foot2 = { x: start.x - second.normal.x * second.dist, y: start.y - second.normal.y * second.dist };
            const [a2, b2, c2] = [second.normal.x, second.normal.y, second.normal.x * foot2.x + second.normal.y * foot2.y];
            const det = a1 * b2 - a2 * b1;
            target = { x: (c1 * b2 - c2 * b1) / det, y: (a1 * c2 - a2 * c1) / det };
        }
        const dx = target.x - start.x, dy = target.y - start.y;
        const pitch = Math.min(CsafapExportMenu.FEET_PITCH, Math.atan2(CsafapExportMenu.EYE_HEIGHT, Math.hypot(dx, dy)) / DEG2RAD);
        return { pitch, yaw: Math.atan2(dy, dx) / DEG2RAD };
    }

    private placeHost(pawn: CSPlayerPawn, spot: CsafapSpot, weapon: string | null) {
        const { x, y, z } = spot.origin;
        positions.teleport(pawn, { x, y, z, pitch: spot.pitch, yaw: spot.yaw, ducking: spot.ducking, weapon }, false, { rememberBack: true, duckHint: false });
        Sounds.play("teleported");
    }

    /**
     * A release in the air: noclip holds the host there. The host's noclip starts after this tick, so it is put back on the
     * spot once noclip is on (it may have dropped a little before).
     */
    private holdInAir(pawn: CSPlayerPawn, spot: CsafapSpot) {
        players.setNoclip(pawn, true);
        this.noclipped = true;
        const token = this.setupToken;
        scheduler.waitForTicks(2).then(() => {
            if (token !== this.setupToken || !players.isValidEnt(pawn)) return;
            pawn.Teleport({ position: MathUtil.vecCopy(spot.origin), velocity: { x: 0, y: 0, z: 0 } });
            pawn.SetEyeAngles({ pitch: spot.pitch, yaw: spot.yaw, roll: 0 });
        });
    }

    /** fov ZOOM_FOV for a picture; off again: back to the toolbar's ZOOM. */
    private setZoom(on: boolean) {
        this.zoomed = on;
        ConsoleUtil.hostCommand(`fov_cs_debug ${on || toolbar.zoomOn ? ZOOM_FOV : 0}`);
    }

    /** A crouched spot: the host crouches (+duck) until the picture is over. */
    private setDuck(on: boolean) {
        this.ducked = on;
        ConsoleUtil.hostCommand(on ? "+duck" : "-duck");
    }

    /**
     * Photo mode: PracticeUtils' HUD and the game's hidden (cl_draw_only_deathnotices keeps the crosshair, r_show_build_info 0),
     * the csafap crosshair (CROSSHAIR(_ZOOM); the host's own back after it), +photomode (for the player's cfg). RESULT's
     * also hides the crosshair, the weapon and the host's legs. `update` ticks every second and ends it.
     */
    private startPhoto() {
        this.phase = "photo";
        this.photoAt = Instance.GetGameTime();
        this.ticksPlayed = 0;
        this.screenshotAt = null;
        hudLayouts.setPhotoHidden(true);
        ConsoleUtil.hostCommand("cl_draw_only_deathnotices 1");
        ConsoleUtil.hostCommand("r_show_build_info 0");
        if (SETTINGS.show_spread.value) cvars.applyShowSpread(false);
        recoilCrosshair.setBack();
        this.hudOff = CSAFAP_STEPS[this.index].key === "result";
        if (this.hudOff) {
            for (const command of ["cl_drawhud 0", "r_drawviewmodel 0"]) ConsoleUtil.hostCommand(command);
            this.hideHost();
        }
        this.ownCrosshair = this.hudOff ? null : this.hostCrosshair;
        if (this.ownCrosshair) CsafapExportMenu.setCrosshair(this.photoCrosshair());
        Console.ServerCommand("+photomode");
    }

    /** RESULT's photo mode: the host's legs out of the picture, the pawn at alpha 254. */
    private hideHost() {
        const pawn = players.getHostPawn();
        if (!pawn) return;
        this.hiddenPawn = pawn;
        EntityUtil.fireOn(pawn, "Alpha", { value: 254 });
    }

    /** `hideHost` undone: alpha 255. */
    private showHost() {
        if (this.hiddenPawn?.IsValid()) EntityUtil.fireOn(this.hiddenPawn, "Alpha", { value: 255 });
        this.hiddenPawn = null;
    }

    /** `name value` commands, in this order (the screen height last). */
    private static setCrosshair(commands: string[]) {
        for (const command of commands) ConsoleUtil.hostCommand(command);
    }

    /** Photo mode's crosshair: CROSSHAIR(_ZOOM), its color from CROSSHAIR_RED if `redCrosshair`. */
    private photoCrosshair(): string[] {
        const commands = (this.zoomed ? CsafapExportMenu.CROSSHAIR_ZOOM : CsafapExportMenu.CROSSHAIR).split(";");
        if (!this.redCrosshair) return commands;
        const red = new Map(CsafapExportMenu.CROSSHAIR_RED.split(";").map(c => c.split(" ") as [string, string]));
        return commands.map(c => { const name = c.split(" ")[0]; return red.has(name) ? `${name} ${red.get(name)}` : c; });
    }

    /** [INSPECT] in photo mode: the crosshair's color red (CROSSHAIR_RED) or back to CROSSHAIR(_ZOOM)'s. */
    private toggleRedCrosshair() {
        this.redCrosshair = !this.redCrosshair;
        const color = CsafapExportMenu.CROSSHAIR_RED.split(";").map(c => c.split(" ")[0]);
        CsafapExportMenu.setCrosshair(this.redCrosshair ? CsafapExportMenu.CROSSHAIR_RED.split(";")
            : this.photoCrosshair().filter(c => color.includes(c.split(" ")[0])));
    }

    /** Photo mode ends after screenshot_callback: the success sound, the row is TAKEN, its set-up undone and the next shown row selected. */
    private finishPhoto() {
        Sounds.play("success");
        this.done[this.index] = "TAKEN";
        let next = this.index;
        while (next < CSAFAP_STEPS.length - 1 && !this.shown(++next));
        this.select(next);
        this.refresh();
    }

    /** A picture that ends without a screenshot (timeout, [RELOAD]): the failed sound, its set-up undone, the row stays as it was. */
    private failPicture() {
        Sounds.play("error");
        this.endSetup();
        this.refresh();
    }

    /** Photo mode is over: the HUD, the build info, the crosshair (as they were) and RESULT's weapon and legs are back, -photomode. */
    private leavePhoto() {
        hudLayouts.setPhotoHidden(false);
        ConsoleUtil.hostCommand("cl_draw_only_deathnotices 0");
        ConsoleUtil.hostCommand(`r_show_build_info ${this.buildInfoShown ? 1 : 0}`);
        if (SETTINGS.show_spread.value) cvars.applyShowSpread(true);
        const own = this.ownCrosshair;
        if (own) CsafapExportMenu.setCrosshair(Object.values(CROSSHAIR_CVARS).map(cvar => `${cvar.name} ${own.get(cvar)}`));
        this.ownCrosshair = null;
        if (this.hudOff) {
            for (const command of ["cl_drawhud 1", "r_drawviewmodel 1"]) ConsoleUtil.hostCommand(command);
            this.showHost();
        }
        this.hudOff = false;
        Console.ServerCommand("-photomode");
    }

    /** Undoes what the selected picture set up (photo mode, RESULT's wait, fov, noclip, crouch). TAKEN stays. */
    private endSetup() {
        this.setupToken++;
        if (this.phase === "photo") this.leavePhoto();
        this.phase = "idle";
        if (this.zoomed) this.setZoom(false);
        if (this.ducked) this.setDuck(false);
        if (this.noclipped) {
            this.noclipped = false;
            const pawn = players.getHostPawn();
            if (pawn) players.setNoclip(pawn, false);
        }
    }

    /** POSITION; false: the grenade is still in flight. */
    private printPosition(ref: CsafapReference): boolean {
        const land = GrenadeHistory.landingOf(ref.entry);
        if (!land) { Feedback.error("The grenade has not landed yet."); return false; }
        Console.Log(`> EXPORT TO CSAFAP · ${Instance.GetMapName()} · ${ref.title}`);
        // The lines to copy, between two rule lines as long as the longer one: echoln (no [cs_script] in front), quoted (else
        // setpos;setang would run).
        const lines = [GrenadeHistory.setposLine(ref.lineup.origin, ref.lineup.pitch, ref.lineup.yaw), GrenadeHistory.positionLine(land)];
        const rule = "=".repeat(Math.max(...lines.map(line => line.length)));
        for (const line of [rule, ...lines, rule]) Console.ServerCommand(`echoln "${line}"`);
        ConsoleUtil.hostCommand("showconsole");
        this.done[this.index] = "PRINTED";
        Sounds.play("click");
        return true;
    }

    // ---- RESULT and photo mode ----
    /** RESULT is selected (with a reference). */
    private get onResult(): boolean {
        return this.open && this.reference !== null && CSAFAP_STEPS[this.index].key === "result";
    }

    /**
     * When the menu opens and closes: while it is open the PIP preview and the game's grenade trails are off (the settings stay
     * as they are; Cvars leaves them alone meanwhile), back as set when it closes.
     */
    private syncGameVisuals() {
        const off = this.open;
        if (off === this.gameVisualsOff) return;
        this.gameVisualsOff = off;
        cvars.applyGameVisuals(!off);
    }

    /** pu_build_info false/true: r_show_build_info as it was when the menu opened (`onOpen`). */
    onBuildInfo(value: string) {
        if (value === "true" || value === "false") this.buildInfoShown = value === "true";
    }

    /** screenshot_callback: in photo mode the screenshot is taken, photo mode ends AFTER_SCREENSHOT_SECONDS later (`update`). */
    onScreenshot() {
        if (this.phase === "photo" && this.screenshotAt === null) this.screenshotAt = Instance.GetGameTime();
    }

    /** RESULT selected: the reference's trail, like in the RETHROW HISTORY. */
    draw() {
        if (this.onResult) GrenadeHistory.drawTrail(this.reference!.entry);
    }

    /**
     * Every tick: the menu navigation (off from the pin to the throw), photo mode: its start at RESULT's pop, a tick every
     * second up to csafap_photo_timeout (none once the screenshot is taken), its end (screenshot or timeout).
     */
    update(now: number) {
        menuInput.updateNav();
        if (!this.open) return;
        if (this.phase === "waitingForPop" && now >= this.photoAt) { this.startPhoto(); this.refresh(); }
        if (this.phase !== "photo") return;
        if (this.screenshotAt !== null) {
            if (now >= this.screenshotAt + CsafapExportMenu.AFTER_SCREENSHOT_SECONDS) this.finishPhoto();
            return;
        }
        const elapsed = now - this.photoAt;
        if (elapsed >= SETTINGS.csafap_photo_timeout.value) { this.failPicture(); return; }
        if (elapsed >= this.ticksPlayed + 1) { this.ticksPlayed++; Sounds.play("counter_beep"); }
    }

    // ---- rows ----
    /** Brings the rows and the hint line up to date. */
    private refresh() {
        const layout = hudLayouts.getLayout();
        if (layout) {
            CSAFAP_STEPS.forEach((step, i) => this.showStep(layout, step, i));
            hudLayouts.setCachedText(layout, "pu_csafap", "csafap_title", "EXPORT TO CSAFAP");
        }
        hudLayouts.refreshHints();
    }

    /** One row: shown or not, the dot (to do, done, running, invalid), the detail and OPTIONAL / RECOMMENDED. */
    private showStep(layout: HudLayout, step: CsafapStep, i: number) {
        const rowId = `pu_csafap_row_${i}`;
        const ref = this.reference;
        const selected = i === this.index;
        const waiting = selected && step.key === "reference";
        const state = this.done[i];
        let detail: string = step.detail;
        if (waiting) detail = this.rejected ? `INVALID: ${this.rejected} · THROW AGAIN` : "THROW YOUR GRENADE NOW";
        else if (step.key === "reference" && ref) detail = ref.title;
        else if (selected && this.phase !== "idle") detail = CsafapExportMenu.PHASE_TEXT[this.phase];
        else if (state) detail = state;
        const recommended = step.key === "release" && ref !== null;
        if (step.key === "release") {
            hudLayouts.setCachedClass(layout, rowId, "Hidden", !this.shown(i));
            hudLayouts.setCachedClass(layout, `pu_csafap_bg_${i}`, "Hidden", !this.shown(i));
        }
        hudLayouts.setCachedClass(layout, rowId, "Focused", selected);
        hudLayouts.setCachedClass(layout, rowId, "Locked", step.key !== "reference" && !ref);
        hudLayouts.setCachedClass(layout, rowId, "Optional", step.optional);
        hudLayouts.setCachedClass(layout, rowId, "Done", step.key === "reference" ? ref !== null : state === "TAKEN" || state === "PRINTED");
        hudLayouts.setCachedClass(layout, rowId, "Running", waiting || (selected && this.phase !== "idle"));
        hudLayouts.setCachedClass(layout, rowId, "Invalid", waiting && this.rejected !== "");
        hudLayouts.setCachedClass(layout, rowId, "Recommended", recommended);
        hudLayouts.setCachedText(layout, rowId, `csafap_detail_${i}`, detail);
        hudLayouts.setCachedText(layout, rowId, `csafap_tag_${i}`, recommended ? "RECOMMENDED" : step.optional ? "OPTIONAL" : "");
    }
}

type GrenadeFollowSession = {
    pawn: CSPlayerPawn,
    camera: ReturnType<CSPlayerPawn["GetCustomCamera"]>,
    projectile: GrenadeProjectile,
    /** Game time the current grenade was thrown. */
    since: number,
    /** Where the thrower is put back at the end: the spot the grenade history teleports to. */
    saved: TeleportEntry,
};

/**
 * follow_nades: a human's view follows its hand-thrown grenade until it lands (per the grenade history), then the player is
 * put back on the throw spot; the body is frozen meanwhile, [RELOAD] cancels, a new throw takes the view over. The
 * script's own grenades are not followed.
 */
class GrenadeFollow {
    /** Safety net: a grenade that never lands does not keep the view for ever. */
    private static readonly MAX_SECONDS = 30;
    private static readonly CAMERA_BACK = 100;
    private static readonly CAMERA_UP = 8;

    private sessions = new Map<number, GrenadeFollowSession>();
    /** Slots whose [RELOAD] ended a session this tick: the menu input must not read that press again. */
    private cancelled = new Set<number>();

    /** True while the slot's controls belong to the follow (a session runs, or its [RELOAD] was just used). */
    ownsInput(slot: number): boolean { return this.sessions.has(slot) || this.cancelled.has(slot); }

    isFollowing(slot: number): boolean { return this.sessions.has(slot); }

    start(pawn: CSPlayerPawn, projectile: GrenadeProjectile) {
        if (!pawn.IsValid() || !pawn.IsAlive() || !projectile.IsValid()) return;
        const controller = pawn.GetPlayerController();
        if (!players.isValidEnt(controller) || controller.IsBot()) return;
        const slot = controller.GetPlayerSlot();
        // A body in noclip cannot be frozen (toggleFreeze skips it), and it would fly on while the view follows the grenade.
        if (spectator.isSpectating(slot) || pawn.IsNoclipping()) return;

        // A throw while another grenade is followed switches to the new one (the frozen body and the saved view stay as they were).
        const running = this.sessions.get(slot);
        if (running) { this.attach(running, projectile); return; }

        // The view goes back to where the history puts the thrower of this grenade (the entry is made by the throw hook before this runs).
        const entry = grenadeHistory.inFlight.get(projectile);
        if (!entry) return;

        const camera = pawn.GetCustomCamera();
        const session: GrenadeFollowSession = {
            pawn, camera, projectile,
            since: 0,
            saved: GrenadeHistory.throwerSpot(entry),
        };
        this.attach(session, projectile);
        camera.SetMode(CustomCameraMode.FOLLOW_POSITION);
        players.toggleFreeze(true, [pawn]);
        this.sessions.set(slot, session);
        if (slot === HOST_SLOT) hudLayouts.refreshHints();
    }

    update(now: number) {
        this.cancelled.clear();
        if (this.sessions.size === 0) return;
        for (const [slot, s] of [...this.sessions]) {
            if (!s.pawn.IsValid() || !s.pawn.IsAlive() || !s.camera.IsValid()) { this.stop(slot, s); continue; }
            if (s.pawn.WasInputJustPressed(CSInputs.RELOAD)) {
                this.cancelled.add(slot);
                this.stop(slot, s);
                continue;
            }
            const tracked = grenadeHistory.inFlight.get(s.projectile);
            const landed = !s.projectile.IsValid() || !tracked || tracked.airTime !== null;
            if (landed || now - s.since > GrenadeFollow.MAX_SECONDS) this.stop(slot, s);
        }
    }

    stopAll() {
        for (const [slot, s] of [...this.sessions]) this.stop(slot, s);
    }

    /** Points the session's camera at a grenade (the first one, or the one thrown after it). */
    private attach(s: GrenadeFollowSession, projectile: GrenadeProjectile) {
        s.projectile = projectile;
        s.since = Instance.GetGameTime();
        s.camera.SetFollowConfig({
            followEntity: projectile,
            followOffset: { x: 0, y: 0, z: GrenadeFollow.CAMERA_UP },
            cameraOffset: { x: -GrenadeFollow.CAMERA_BACK, y: 0, z: GrenadeFollow.CAMERA_UP },
            // With noblind on, a flash carries a solid balloon that would pull a clipped camera in, so its view is not clipped.
            clipCameraOffset: !(SETTINGS.noblind.value && projectile.GetGrenadeType() === CSGrenadeType.FLASHBANG),
            cameraOffsetReturnStrength: 0.2,
        });
    }

    private stop(slot: number, s: GrenadeFollowSession) {
        this.sessions.delete(slot);
        if (s.camera.IsValid()) s.camera.SetMode(CustomCameraMode.DISABLED);
        if (s.pawn.IsValid()) {
            players.toggleFreeze(false, [s.pawn]);
            if (s.pawn.IsAlive()) positions.teleport(s.pawn, s.saved, false);
        }
        if (slot === HOST_SLOT) hudLayouts.refreshHints();
    }
}

/** Routes input to whichever menu is currently open. */
class MenuInput {
    /** +menu_nav is on (the arrow binds go to the menus). */
    private navActive = false;

    /** Off while EXPORT TO CSAFAP's reference throw is under way (pin pulled): it may need every key and the mouse wheel (jump binds). */
    private wantsNav() {
        if (Menus.isActive("scanning") || Menus.isActive("recording") || csafapExportMenu.pinPulledWhileWaiting) return false;
        return Menus.isAnyOpen("all");
    }

    /** Map start: the binds go back to the game. */
    resetNav() {
        this.navActive = false;
        Console.ServerCommand("-menu_nav");
    }

    updateNav() {
        const active = this.wantsNav();
        if (active === this.navActive) return;
        this.navActive = active;
        Console.ServerCommand(active ? "+menu_nav" : "-menu_nav");
    }

    /** The host's keys go to what has them: a scan, MOVE positioning, a recording, the open menu, else the toolbar. */
    dispatch(pawn: CSPlayerPawn) {
        const playerSlot = players.getPawnSlot(pawn);
        if (playerSlot === -1) return;

        if (grenadeFollow.ownsInput(playerSlot)) return;

        if (lineupScanner.isScanning) {
            lineupScanner.input(pawn);
            return;
        }

        if (Menus.isActive("positioning")) {
            overlayMover.handleInput(pawn);
            return;
        }

        if (Menus.isActive("recording")) {
            if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
                replayRecorder.record();
                players.closeBuyMenu(playerSlot);
            }
            return;
        }

        if (Menus.isAnyOpen("replay")) {
            if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
                replayTransfer.closeMenu();
                players.closeBuyMenu(playerSlot);
            }
            return;
        }

        if (Menus.isOpen("settings")) {
            // [RELOAD] closes the export bar first, then the window.
            if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
                if (settingsTransfer.exportOpen) settingsTransfer.closeExport();
                else settings.closeMenu();
            }
            if (pawn.WasInputJustPressed(CSInputs.USE)) players.closeBuyMenu(playerSlot);
            return;
        }

        if (Menus.isOpen("weaponMenu")) {
            if (pawn.WasInputJustPressed(CSInputs.RELOAD)) weapons.closeMenu();
            return;
        }

        if (teleportMenu.isOpen) {
            teleportMenu.input(pawn);
            return;
        }

        const submenu = TOOLBAR_SUBMENUS.find(m => m.open);
        if (submenu) submenu.input(pawn);
        else toolbar.input(pawn, playerSlot);
    }
}

/** Routes clicks on the custom HUD layout (settings window, weapon menu, toolbar buttons). */
class HudClickRouter {
    static register() {
        Instance.OnCustomHudClicked(({ player, layout, buttonId }) => {
            if (!hudLayouts.isLayout(layout) || !players.isValidEnt(player)) return;
            HudClickRouter.route(buttonId, player.GetPlayerSlot());
        });
    }

    private static route(buttonId: string, slot: number) {
        // Every player has its own weapon menu; everything else is the host's.
        if (buttonId === "pu_weapon_menu_close") { weapons.closeMenu(slot); return; }
        if (buttonId.startsWith("pu_weapon_menu_")) {
            weapons.handleMenuClick(buttonId.substring("pu_weapon_menu_".length), slot);
            return;
        }
        if (slot !== HOST_SLOT) return;
        if (buttonId === KeypressDisplay.BOX_PANEL || buttonId === StrafeGraph.BOX_PANEL || buttonId === OverlayMover.CATCHER_PANEL) {
            overlayMover.handleClick();
            return;
        }
        if (buttonId === "pu_settings_close") { settings.closeMenu(); return; }
        settingsWindow.handleClick(buttonId);
    }
}

/** A client cvar CvarReader reads: the whole numbers it may have and the command that answers (one character keeps the lines short). */
type ClientCvar = { readonly name: string, readonly values: readonly number[], readonly answer: string };
type CvarValues = ReadonlyMap<ClientCvar, number>;
type CvarRead = {
    cvars: readonly ClientCvar[], done: (values: CvarValues) => void, values: Map<ClientCvar, number>,
    /** Lines to send, answers to come, ticks until those that don't come are given up. */
    lines: string[], answersLeft: number, ticksLeft: number,
    /** Asked for every value, not only for those seen before. */
    isInFull: boolean,
};

/**
 * Reads client cvars of the host. Scripts can't, but `toggle <cvar> ";<miss>" 0 ";<answer> 0" 1 ";<answer> 1" ...` runs the entry
 * after the current value as a command, or the first one if the value isn't listed. Numbers in answers are base 36 (shorter). A cvar
 * is asked for the values it had in earlier reads first: one line instead of up to 137.
 */
class CvarReader {
    static readonly MISS_COMMAND = "ɭ";
    /** Arguments a console line holds at most. */
    private static readonly MAX_ARGS = 64;
    /** The game ran the first 33,155 bytes of a tick's lines and dropped the rest: about half of that per tick. */
    private static readonly BATCH_BYTES = 16000;
    /** Without all answers this long after the last line, what came back is all there is. */
    private static readonly TIMEOUT_TICKS = 32;
    /** The Console log channel is quiet (ConsoleUtil.setLogQuiet) until this long after the last line. */
    private static readonly QUIET_TICKS = 8;
    /** The first one runs, the others wait. */
    private readonly reads: CvarRead[] = [];
    /** The values each cvar had so far. */
    private readonly seen = new Map<ClientCvar, Set<number>>();
    private quietTicksLeft = 0;

    /** `done` gets the values some ticks later, without those that aren't listed. */
    read(cvars: readonly ClientCvar[], done: (values: CvarValues) => void) {
        this.reads.push({ cvars, done, values: new Map(), lines: [], answersLeft: 0, ticksLeft: 0, isInFull: false });
        if (this.reads.length === 1) this.ask(cvars);
    }

    /** The host's crosshair; null if one of its values isn't listed (`missing`: the cvars' names). */
    readCrosshair(done: (crosshair: CvarValues | null, missing: string[]) => void) {
        const cvars = Object.values(CROSSHAIR_CVARS);
        this.read(cvars, (values) => {
            const missing = cvars.filter(cvar => !values.has(cvar)).map(cvar => cvar.name);
            done(missing.length === 0 ? values : null, missing);
        });
    }

    /** Sends the lines about `cvars` for the first read. */
    private ask(cvars: readonly ClientCvar[]) {
        const read = this.reads[0];
        read.lines = cvars.flatMap(cvar => CvarReader.linesOf(cvar, (read.isInFull ? undefined : this.seen.get(cvar)) ?? cvar.values));
        read.answersLeft = read.lines.length;
        read.ticksLeft = CvarReader.TIMEOUT_TICKS;
        this.sendBatch();
    }

    private static linesOf(cvar: ClientCvar, values: Iterable<number>): string[] {
        // An on/off cvar has both its values listed, and the game prints an error for what it can't take as one.
        const isSwitch = cvar.values.length === 2;
        const start = isSwitch ? `toggle ${cvar.name}` : `toggle ${cvar.name} ";${CvarReader.MISS_COMMAND}"`;
        const startBytes = TextUtil.byteLength(start);
        const lines: string[] = [];
        let line = start, bytes = startBytes, args = 3;
        for (const value of isSwitch ? cvar.values : values) {
            const pair = ` ${value} ";${cvar.answer} ${value.toString(36)}"`;
            const pairBytes = TextUtil.byteLength(pair);
            if (args + 2 > CvarReader.MAX_ARGS || bytes + pairBytes > ConsoleUtil.MAX_COMMAND_LENGTH) {
                lines.push(line);
                line = start;
                bytes = startBytes;
                args = 3;
            }
            line += pair;
            bytes += pairBytes;
            args += 2;
        }
        return [...lines, line];
    }

    /** The first read's next lines, up to BATCH_BYTES. */
    private sendBatch() {
        if (this.quietTicksLeft === 0) ConsoleUtil.setLogQuiet(true);
        this.quietTicksLeft = CvarReader.QUIET_TICKS;
        const { lines } = this.reads[0];
        for (let bytes = 0; lines.length > 0 && bytes + ConsoleUtil.MAX_COMMAND_LENGTH <= CvarReader.BATCH_BYTES;) {
            const line = lines.shift()!;
            bytes += TextUtil.byteLength(line);
            Console.ServerCommand(line);
        }
    }

    /** A line's answer: the cvar has this value; without one (MISS_COMMAND): it isn't in that line. */
    onAnswer(cvar?: ClientCvar, value = "") {
        const read = this.reads[0];
        if (!read) return;
        read.answersLeft--;
        if (!cvar) return;
        const n = parseInt(value, 36);
        read.values.set(cvar, n);
        this.seen.set(cvar, (this.seen.get(cvar) ?? new Set()).add(n));
    }

    /** Once per tick. */
    update() {
        if (this.quietTicksLeft > 0 && --this.quietTicksLeft === 0) ConsoleUtil.setLogQuiet(false);
        const read = this.reads[0];
        if (!read) return;
        if (read.lines.length > 0) { this.sendBatch(); return; }
        if (read.answersLeft > 0 && --read.ticksLeft > 0) return;
        const changed = read.isInFull ? [] : read.cvars.filter(cvar => !read.values.has(cvar) && this.seen.has(cvar));
        if (changed.length > 0) {
            read.isInFull = true;
            this.ask(changed);
            return;
        }
        this.reads.shift();
        if (this.reads.length > 0) this.ask(this.reads[0].cvars);
        ConsoleUtil.debug(`[cvars] ${read.cvars.map(cvar => `${cvar.name} ${read.values.get(cvar) ?? "(not read)"}`).join("; ")}`);
        read.done(read.values);
    }
}

/** cl_crosshairstyle: only a dot. */
const DOT_STYLE = 6;
/**
 * The cvars of the host's crosshair (fill: its bars and dot, line: their outline). Sizes are pixels of a `height` high screen, the
 * game scales them to the host's. EXPORT TO CSAFAP sets all back in this order: the sizes change the height, so it comes last.
 */
const CROSSHAIR_CVARS = {
    outline:   { name: "cl_crosshair_drawoutline",   values: [0, 1, 2],                 answer: "ɒ" },
    gap:       { name: "cl_crosshair_gap",           values: MathUtil.range(-100, 100), answer: "ɘ" },
    length:    { name: "cl_crosshair_length",        values: MathUtil.range(0, 255),    answer: "ɚ" },
    recoil:    { name: "cl_crosshair_recoil",        values: [0, 1],                    answer: "ɜ" },
    tStyle:    { name: "cl_crosshair_t",             values: [0, 1],                    answer: "ɝ" },
    thickness: { name: "cl_crosshair_thickness",     values: MathUtil.range(0, 32),     answer: "ɞ" },
    fillAlpha: { name: "cl_crosshaircolor_a",        values: MathUtil.range(0, 255),    answer: "ɟ" },
    fillBlue:  { name: "cl_crosshaircolor_b",        values: MathUtil.range(0, 255),    answer: "ɡ" },
    fillGreen: { name: "cl_crosshaircolor_g",        values: MathUtil.range(0, 255),    answer: "ɢ" },
    fillRed:   { name: "cl_crosshaircolor_r",        values: MathUtil.range(0, 255),    answer: "ɤ" },
    dot:       { name: "cl_crosshairdot",            values: [0, 1],                    answer: "ɥ" },
    lineAlpha: { name: "cl_crosshairoutline_a",      values: MathUtil.range(0, 255),    answer: "ɦ" },
    lineBlue:  { name: "cl_crosshairoutline_b",      values: MathUtil.range(0, 255),    answer: "ɧ" },
    lineGreen: { name: "cl_crosshairoutline_g",      values: MathUtil.range(0, 255),    answer: "ɪ" },
    lineRed:   { name: "cl_crosshairoutline_r",      values: MathUtil.range(0, 255),    answer: "ɫ" },
    style:     { name: "cl_crosshairstyle",          values: MathUtil.range(0, 9),      answer: "ɬ" },
    height:    { name: "cl_crosshair_screen_height", values: MathUtil.range(240, 4320), answer: "ɐ" },
} satisfies Record<string, ClientCvar>;

/** A copy of the host's crosshair in the middle of the screen (css: gen_crosshair.py): a dot if it is one, else a static cross whatever its style is. */
class CrosshairCopy {
    private static readonly PANEL = "pu_crosshair";
    private static readonly HUD_HEIGHT = 1080;
    /** css: the last step of the gap and the length, of the thickness, of its part left of the middle, of a color channel, of the opacity. */
    private static readonly LAST_SIZE = 127;
    private static readonly LAST_THICKNESS = 63;
    private static readonly LAST_BEFORE = 31;
    private static readonly LAST_COLOR = 31;
    private static readonly LAST_FADE = 15;

    show(layout: HudLayout, shown: boolean) { hudLayouts.setCachedHostClass(layout, CrosshairCopy.PANEL, "Hidden", !shown); }

    /** `screenHeight`: of the host's screen, in pixels. */
    draw(layout: HudLayout, values: CvarValues, screenHeight: number) {
        const C = CrosshairCopy;
        const get = (key: keyof typeof CROSSHAIR_CVARS) => values.get(CROSSHAIR_CVARS[key])!;
        const flags = (panelId: string, name: string, step: number, last: number) =>
            hudLayouts.setCachedHostFlags(layout, panelId, `PuCrosshair${name}--b`, MathUtil.clamp(step, 0, last));
        const onScreen = (key: "gap" | "length" | "thickness") => Math.round(get(key) * screenHeight / get("height"));
        // Twice the HUD pixels: whole ones if the game rounds them to this many pixels again, else a third more (one step).
        const steps = (pixels: number) => {
            const size = pixels * C.HUD_HEIGHT / screenHeight, whole = Math.round(size);
            return Math.round(whole * screenHeight / C.HUD_HEIGHT) === pixels ? 2 * whole : 2 * Math.floor(size) + 1;
        };
        const isNone = get("thickness") === 0, thickness = Math.max(1, onScreen("thickness")), length = onScreen("length");
        // The middle of an odd one is the pixel left of and over the middle of the screen. The gap counts from the middle, the bars never overlap.
        const before = Math.ceil(thickness / 2);
        flags(C.PANEL, "Thickness", steps(thickness), C.LAST_THICKNESS);
        flags(C.PANEL, "Before", steps(before), C.LAST_BEFORE);
        flags(C.PANEL, "Gap", steps(Math.max(onScreen("gap"), before)), C.LAST_SIZE);
        flags(C.PANEL, "Length", steps(length), C.LAST_SIZE);
        const isDot = get("style") === DOT_STYLE;
        const classes = {
            Odd: thickness % 2 === 1,
            Fine: steps(1) === 1,
            NoLine: get("outline") === 0,
            HalfLine: get("outline") === 2,
            NoBars: isNone || isDot || length === 0,
            NoDot: isNone || (!isDot && get("dot") === 0),
            NoTop: get("tStyle") === 1,
        };
        for (const [cls, on] of Object.entries(classes)) hudLayouts.setCachedHostClass(layout, C.PANEL, cls, on);
        for (const layer of ["fill", "line"] as const) {
            const panelId = `${C.PANEL}_${layer}`;
            flags(panelId, "Fade", Math.round((1 - get(`${layer}Alpha`) / 255) * C.LAST_FADE), C.LAST_FADE);
            for (const color of ["Red", "Green", "Blue"] as const) {
                flags(`${panelId}_${color.toLowerCase()}`, color, Math.round(get(`${layer}${color}`) * C.LAST_COLOR / 255), C.LAST_COLOR);
            }
        }
    }
}

/**
 * show_spread: while the host shoots, its crosshair follows the recoil, and with it the game's spread circle; the crosshair itself is
 * hidden and the HUD shows a copy of it in the center. The game saves the crosshair's cvars in the host's config: they are only changed
 * from the first shot until HOLD_TICKS after the last one, and what is set back is read right before.
 */
class RecoilCrosshair {
    /** Until the recoil has settled: after half of it the circle would still jump 40 px to the center. */
    private static readonly HOLD_TICKS = 32;
    /** The HUD shows a change this many ticks after a cvar does: the copy comes before the crosshair goes, and goes after it is back. */
    private static readonly HUD_DELAY_TICKS = 3;
    /** Off every screen. `crosshair 0` hides the spread circle too. */
    private static readonly HIDDEN_GAP = 3840;
    /** In the order they are set back: the gap changes the height to the screen's. */
    private static readonly CHANGED = [CROSSHAIR_CVARS.gap, CROSSHAIR_CVARS.recoil, CROSSHAIR_CVARS.height];
    private readonly copy = new CrosshairCopy();
    private wasOn = false;
    /** The host's crosshair as it was read last; null: not read, or one of its values isn't listed. */
    private crosshair: CvarValues | null = null;
    /** The host's screen's, read once the gap has changed; null: not yet, the one the crosshair was made for is taken. */
    private screenHeight: number | null = null;
    /** starting: the copy is there, the crosshair still too. ending: it is back, the copy still there. */
    private phase: "rest" | "starting" | "changed" | "ending" = "rest";
    private phaseTick = 0;
    private lastShotTick = 0;
    /** The host's values of CHANGED, read at the first shot. */
    private own: CvarValues | null = null;

    /** Not in EXPORT TO CSAFAP's photo mode: it has a crosshair of its own. */
    private get isOn(): boolean { return SETTINGS.show_spread.value && !hudLayouts.photoHidden; }

    private enter(phase: typeof this.phase) {
        this.phase = phase;
        this.phaseTick = StrafeGraph.tickNow();
    }

    /** The settings window opens, or the setting was switched on: the copy will show the crosshair as it is now. */
    read() {
        this.setBack();
        if (!this.isOn) return;
        cvarReader.readCrosshair((crosshair, missing) => {
            this.crosshair = crosshair;
            if (!crosshair) Console.Log(`> Show spread: your crosshair can't be copied (${missing.join(", ")}), the circle stays around it.`);
        });
    }

    /** Sniper rifles and scopes have no crosshair to copy. */
    onGunFire(weapon: CSWeaponBase) {
        const pawn = players.getHostPawn();
        if (!pawn || weapon.GetOwner() !== pawn || !this.isOn || !this.crosshair) return;
        if (pawn.IsScoped() || weapon.GetData().GetType() === CSWeaponType.SNIPER_RIFLE) return;
        this.lastShotTick = StrafeGraph.tickNow();
        if (this.phase !== "rest" && this.phase !== "ending") return;
        this.enter("starting");
        this.drawCopy();
        this.own = null;
        cvarReader.read(RecoilCrosshair.CHANGED, (values) => { this.own = values; });
    }

    /** Once per tick, during a lineup scan too. */
    update() {
        const layout = hudLayouts.getLayout();
        if (!layout) {
            this.setBack();
            return;
        }
        if (this.isOn && !this.wasOn) this.read();
        this.wasOn = this.isOn;
        const now = StrafeGraph.tickNow();
        const isOver = now - this.lastShotTick >= RecoilCrosshair.HOLD_TICKS;
        const isShownByNow = now - this.phaseTick >= RecoilCrosshair.HUD_DELAY_TICKS;
        if (this.phase === "starting" && isOver) this.enter("rest");
        else if (this.phase === "starting" && isShownByNow && this.own?.size === RecoilCrosshair.CHANGED.length) this.hide();
        else if (this.phase === "changed" && isOver) this.setBack();
        else if (this.phase === "ending" && isShownByNow) this.enter("rest");
        this.copy.show(layout, this.phase !== "rest");
    }

    /** The host gets its own crosshair back, if it is changed. */
    setBack() {
        if (this.phase === "starting") this.enter("rest");
        if (this.phase !== "changed") return;
        for (const cvar of RecoilCrosshair.CHANGED) ConsoleUtil.hostCommand(`${cvar.name} ${this.own!.get(cvar)!}`);
        this.enter("ending");
    }

    /** Only the copy is left, and the circle follows the recoil. */
    private hide() {
        ConsoleUtil.hostCommand(`${CROSSHAIR_CVARS.gap.name} ${RecoilCrosshair.HIDDEN_GAP}`);
        ConsoleUtil.hostCommand(`${CROSSHAIR_CVARS.recoil.name} 1`);
        this.enter("changed");
        cvarReader.read([CROSSHAIR_CVARS.height], (values) => {
            const height = values.get(CROSSHAIR_CVARS.height);
            if (height === undefined || height === this.screenHeight) return;
            this.screenHeight = height;
            this.drawCopy();
        });
    }

    private drawCopy() {
        const layout = hudLayouts.getLayout();
        if (layout) this.copy.draw(layout, this.crosshair!, this.screenHeight ?? this.crosshair!.get(CROSSHAIR_CVARS.height)!);
    }
}

/** Registers every console command, grouped by topic. Handlers are small static methods. */
class ConsoleCommands {
    /** placebots uses the newest positions, at most this many (a bot each). */
    private static readonly MAX_PLACED_BOTS = 9;
    static registerAll() {
        ConsoleCommands.registerLineupCommands();
        ConsoleCommands.registerRethrowCommands();
        ConsoleCommands.registerPositionCommands();
        ConsoleCommands.registerMarkerCommands();
        ConsoleCommands.registerBotCommands();
        ConsoleCommands.registerToggleCommands();
        ConsoleCommands.registerExecuteCommands();
        ConsoleCommands.registerSettingsCommand();
        ConsoleCommands.registerCvarAnswers();
        ConsoleCommands.registerUiCommands();
        ConsoleCommands.registerCleanupCommands();
        ConsoleCommands.registerHelpCommand();
    }

    private static registerLineupCommands() {
        commands.registerCommand("lineup_target", ConsoleCommands.lineupTarget);
        commands.registerMenuCommand("lineup_scan", () => lineupScanMenu.open, () => lineupScanMenu.toggleMenu());
        commands.registerCommand("lineup_abort", ConsoleCommands.lineupAbort);
        commands.registerMenuCommand("lineup_menu", () => lineupResultMenu.open, () => lineupResultMenu.toggleMenu());
        commands.registerCommand("lineup_dump", ConsoleCommands.lineupDump);
        commands.registerCommand("lineup_clear", ConsoleCommands.lineupClear);
    }

    private static registerRethrowCommands() {
        commands.registerMenuCommand("rethrow_history", () => grenadeHistoryMenu.open, () => grenadeHistoryMenu.toggleMenu());
        commands.registerMenuCommand("csafap_export", () => csafapExportMenu.open, () => csafapExportMenu.toggleMenu());
        commands.registerCommand("screenshot_callback", () => csafapExportMenu.onScreenshot());
        commands.registerCommand("pu_build_info", (argStr) => csafapExportMenu.onBuildInfo(argStr.trim()));
        commands.registerCommand("rethrow", (argStr) => {
            if (players.getHostPawn()) throwTracker.rethrow(argStr);
        });
    }

    private static registerPositionCommands() {
        commands.registerCommand("loadpos", ConsoleCommands.loadPos);
        commands.registerCommand("savepos", ConsoleCommands.savePos);
        commands.registerCommand("backpos", ConsoleCommands.backPos);
        commands.registerCommand("listpos", ConsoleCommands.listPos);
        commands.registerCommand("printpos", ConsoleCommands.printPos);
        commands.registerCommand("printplayerpos", ConsoleCommands.printPlayerPos);
        commands.registerCommand("clearpos", ConsoleCommands.clearPos);
        commands.registerMenuCommand("managepos", () => positionManageMenu.open, () => positionManageMenu.toggleMenu());
        commands.registerCommand("listspawns", ConsoleCommands.listSpawns);
        commands.registerCommand("swap", ConsoleCommands.swapPositions);
        commands.registerCommand("tp", ConsoleCommands.teleportTo);
    }

    private static registerMarkerCommands() {
        commands.registerToggleCommand("spawnsquares", "spawnsquares", "Spawn squares");
        commands.registerToggleCommand("postriangles", "postriangles", "Position triangles");
    }

    private static registerBotCommands() {
        commands.registerCommand("placebots", ConsoleCommands.placeBots);
        commands.registerBotStateCommand("bot_duck",   bots.buttons.duck,  "now ducking",  "no longer ducking");
        commands.registerBotStateCommand("bot_attack", bots.buttons.shoot, "now shooting", "no longer shooting");
        commands.registerBotStateCommand("bot_attack2", bots.buttons.attack2, "now holding attack2", "no longer holding attack2");
        commands.registerBotStateCommand("bot_use",     bots.buttons.use,     "now holding use",     "no longer holding use");
        commands.registerBotPressCommand("bot_attack2_tap", bots.buttons.attack2, "pressed attack2 once");
        commands.registerBotPressCommand("bot_inspect",     bots.buttons.inspect, "inspects its weapon");
        commands.registerCommand("bot_place2", ConsoleCommands.botPlace);
        commands.registerCommand("bot_weapon", ConsoleCommands.botWeapon);
        commands.registerCommand("banish", ConsoleCommands.banish);
        commands.registerCommand("spectate", (argStr) => {
            const host = players.getHostController();
            if (host) spectator.request(host, argStr.trim() || undefined);
        });
        commands.registerCommand("spectate_stop", ConsoleCommands.spectateStop);
        commands.registerCommand("kickbots", ConsoleCommands.kickBots);
    }

    private static registerToggleCommands() {
        commands.registerToggleCommand("noblind", "noblind", "Noblind");
        commands.registerToggleCommand("xray",      "xray",      "X-Ray (Global)");
        commands.registerToggleCommand("godmode",   "godmode",   "Godmode");
        commands.registerToggleCommand("autoregen", "autoregen", "AutoRegen");
        commands.registerToggleCommand("mending",   "mending",   "Mending");
        commands.registerToggleCommand("autorepair_props", "autorepair_props", "Autorepair Props");
        commands.registerToggleCommand("printflash",   "print_flash",   "Print Flash");
        commands.registerToggleCommand("printnade",    "print_nade",    "Print Nade flight time");
        commands.registerToggleCommand("printdamage",  "print_damage",  "Print Damage (OnPlayerDamage)");
        commands.registerToggleCommand("printspotted", "print_spotted", "Print Spotted");
        commands.registerToggleCommand("strafegraph", "strafe_graph", "Strafe graph");
    }

    private static registerExecuteCommands() {
        commands.registerCommand("execute_record",     () => replayRecorder.record());
        commands.registerCommand("execute_play",       () => replayRecorder.replay());
        commands.registerCommand("execute_pause",      () => replayRecorder.pause());
        commands.registerMenuCommand("execute_manage", () => replayManageMenu.open, () => replayManageMenu.toggleMenu());
        commands.registerMenuCommand("execute_import", () => replayTransfer.importOpen, () => replayTransfer.toggleImportMenu());
        commands.registerMenuCommand("execute_export", () => replayTransfer.exportOpen, () => replayTransfer.toggleExportMenu());
        commands.registerCommand("execute_clear_last", () => replayRecorder.clearLast());
        commands.registerCommand("execute_clear_all",  () => replayRecorder.clearAll());
        // `execute_loop` toggles, `execute_loop on` / `off` sets it.
        commands.registerCommand("execute_loop", (argStr) => replayRecorder.toggleLoop(argStr));
    }

    private static registerUiCommands() {
        commands.registerCommand("prac_toolbar",       (argStr) => toolbar.toggle(TextUtil.parseOnOff(argStr)));
        commands.registerMenuCommand("prac_settings",  () => Menus.isOpen("settings"), () => settings.toggleMenu());
        commands.registerCommand("menu_left",          () => toolbar.move(-1));
        commands.registerCommand("menu_right",         () => toolbar.move(1));
        commands.registerCommand("menu_use",           () => toolbar.activate());
        commands.registerCommand("prac_toolbar_focus", () => toolbar.toggleFocus());
        commands.registerMenuCommand("prac_teleport",  () => teleportMenu.isOpen, () => teleportMenu.toggle());
        for (const alias of ["weaponmenu", "wmenu", "prac_weaponmenu"]) {
            commands.registerMenuCommand(alias, () => weapons.isMenuOpen(HOST_SLOT), () => weapons.toggleMenu());
        }
        // Fired many times per tick by the cfg-remapped mouse axes (+remapmouse); the first argument is the movement.
        commands.registerCommand("pu_mouse_x", (argStr) => overlayMover.addMouseDelta(parseFloat(TextUtil.splitArgs(argStr)[0] ?? ""), 0));
        commands.registerCommand("pu_mouse_y", (argStr) => overlayMover.addMouseDelta(0, parseFloat(TextUtil.splitArgs(argStr)[0] ?? "")));
    }

    private static registerSettingsCommand() {
        commands.registerCommand("settings", ConsoleCommands.settingsCommand);
    }

    /** What CvarReader's toggles run. */
    private static registerCvarAnswers() {
        commands.registerCommand(CvarReader.MISS_COMMAND, () => cvarReader.onAnswer());
        for (const cvar of [Cvars.SPREAD, Cvars.DECALS, ...Object.values(CROSSHAIR_CVARS)]) {
            commands.registerCommand(cvar.answer, (argStr) => cvarReader.onAnswer(cvar, argStr));
        }
    }

    private static registerCleanupCommands() {
        commands.registerCommand("clearnades", ConsoleCommands.clearNades);
        commands.registerCommand("repair_props", () => propRestorer.repairProps());
        commands.registerCommand("list_props", (argStr) => propRestorer.listProps(argStr));
        commands.registerCommand("-prac_hud", ConsoleCommands.closeHud);
        commands.registerCommand("-practiceutils", ConsoleCommands.shutdown);
    }

    private static registerHelpCommand() {
        commands.registerCommand("practiceutils", ConsoleCommands.practiceutilsCommand);
    }

    // ---- command handlers ----------------------------------------------------

    private static lineupTarget(argStr: string) {
        if (lineupTargetMenu.open) { lineupTargetMenu.closeMenu(); return; }
        const n = parseInt(argStr);
        if (n >= 1 && n <= MAX_ZONES) lineupTargetMenu.zoneIndex = n - 1;
        lineupTargetMenu.openMenu();
    }

    private static lineupAbort() {
        if (lineupScanner.isScanning) {
            lineupScanner.finishScan(true);
            Console.Log("> Scan aborted.");
        } else Console.Log("> No scan in progress.");
    }

    private static lineupDump() {
        const origin = lineupScanner.origin;
        if (lineupScanner.lineups.length === 0 || !origin) {
            Console.Log("> No lineups to dump. Run lineup_scan first.");
            return;
        }
        Console.Log(`\n> ══════ LINEUP DUMP (${lineupScanner.lineups.length}) ══════`);
        for (const lu of lineupScanner.lineups) Console.Log(`;${players.setPosCommand(origin, { pitch: lu.pitch, yaw: lu.yaw, roll: 0 })};`);
        Console.Log(`> ═══════════════════════════════════`);
        ConsoleUtil.hostCommand("showconsole");
    }

    private static lineupClear() {
        if (lineupResultMenu.open) lineupResultMenu.closeMenu();
        lineupScanner.clear();
        lineupTargetMenu.zoneIndex = 0;
        Console.Log("> Cleared all zones and lineups.");
    }

    private static loadPos(argStr: string) {
        let posIndex: number | null = null, playerName: string | null = null;
        for (const { key, raw } of settings.parseArgs(argStr)) {
            if (key.toLowerCase() === "pos") {
                const n = parseInt(raw ?? "");
                if (!(n >= 1 && n <= MAX_SAVED_POSITIONS)) { Console.Log(`> Invalid position index. Must be 1-${MAX_SAVED_POSITIONS}.`); return; }
                posIndex = n - 1;
            } else if (key.toLowerCase() === "player") playerName = raw || "me";
            else { Console.Log(`> Unknown argument: --${key}`); return; }
        }
        if (posIndex === null || playerName === null) {
            Console.Log(`> Usage: loadpos --pos <1-${MAX_SAVED_POSITIONS}> --player <name|me>`);
            Console.Log("> For interactive selection, use the TP menu (prac_teleport).");
            return;
        }
        const target = playerName.toLowerCase() === "me" ? players.getHostController() : players.findPlayerByName(playerName);
        if (!players.isValidEnt(target)) { Console.Log(`> Could not find player: ${playerName}`); return; }
        const history = positions.loadPositions();
        const entry = history[posIndex];
        if (!entry) { Console.Log(`> Position ${posIndex + 1} does not exist (${history.length} saved).`); return; }
        const pawn = target.GetPlayerPawn();
        if (!players.isValidEnt(pawn)) { Console.Log("> Target player has no pawn."); return; }
        positions.teleport(pawn, entry, false, { rememberBack: true });
        Sounds.play("teleported");
    }

    private static savePos() {
        const pawn = players.getHostPawn();
        if (pawn) positions.savePosition(pawn);
    }

    private static backPos() {
        const pawn = players.getHostPawn();
        if (pawn) positions.teleportBack(pawn);
    }

    private static listPos() {
        const history = positions.loadPositions();
        Console.Log(`> Total saved positions: ${history.length}`);
        history.forEach((entry, i) => {
            Console.Log(
                `> [${i + 1}] [${players.teamLabel(entry.team)}] ;${players.setPosCommand(entry, entry)}${TextUtil.positionTags(entry)}`
            );
        });
    }

    private static printPos() {
        const pawn = players.getHostPawn();
        if (pawn) Console.Log(players.setPosCommand(pawn.GetAbsOrigin(), pawn.GetEyeAngles()));
    }

    private static printPlayerPos() {
        const connected = players.getValidPlayers();
        if (connected.length === 0) { Console.Log("> No players connected."); return; }
        for (const controller of connected) {
            const pawn = controller.GetPlayerPawn();
            if (!players.isValidEnt(pawn)) continue;
            const pos = pawn.GetAbsOrigin();
            const ang = pawn.GetEyeAngles();
            const team = controller.GetTeamNumber();
            Console.Log(`[${players.teamLabel(team, "SPEC")}] ${controller.GetPlayerName()}: ${players.setPosCommand(pos, ang)}`);
        }
    }

    private static clearPos(argStr: string) {
        const history = positions.loadPositions();
        if (history.length === 0) {
            Console.Log("> No positions saved for this map.");
            return;
        }
        const val = argStr.trim();
        if (val === "") {
            positions.savePositions([]);
            Feedback.report("> Cleared ALL saved positions for this map.", "cleared_positions");
        } else {
            const index = parseInt(val, 10) - 1;
            if (!(index >= 0 && index < history.length)) {
                Console.Log(`> Invalid index. Please provide a number between 1 and ${history.length}.`);
                return;
            }
            history.splice(index, 1);
            positions.savePositions(history);
            Feedback.report(`> Cleared position [${index + 1}].`, "cleared_position");
        }
        markers.syncTriangles();
    }

    private static listSpawns() {
        const spawns = positions.getSpawns();
        if (spawns.length === 0) { Console.Log("> No spawns found for this map."); return; }
        Console.Log(`> Spawns for ${Instance.GetMapName()}:`);
        spawns.forEach((sp, i) => {
            const pos = `pos(${sp.pos.x.toFixed(1)}, ${sp.pos.y.toFixed(1)}, ${sp.pos.z.toFixed(1)})`;
            const ang = `ang(pitch=${sp.ang.pitch.toFixed(1)}, yaw=${sp.ang.yaw.toFixed(1)})`;
            const color = `color(${sp.color.r},${sp.color.g},${sp.color.b},${sp.color.a})`;
            Console.Log(`> [${i+1}] ${sp.label} : ${pos} ${ang} ${color}`);
        });
    }

    private static swapPositions(argStr: string) {
        const hostPawn = players.getHostPawn();
        if (!hostPawn) return;
        const arg = argStr.trim();
        const targetPawn = (arg !== "" ? players.findPlayerByName(arg) : bots.findAimedPlayer(hostPawn))?.GetPlayerPawn();
        if (!players.isValidEnt(targetPawn)) {
            Console.Log(arg !== "" ? `> Swap failed: Could not find player/bot named '${arg}'.` : "> Swap failed: No player directly in crosshair.");
            return;
        }
        const hostEntry   = positions.pawnToTeleportEntry(hostPawn);
        const targetEntry = positions.pawnToTeleportEntry(targetPawn);
        positions.teleport(hostPawn, targetEntry, false, { rememberBack: true });
        positions.teleport(targetPawn, hostEntry, false);
        Feedback.report("> Swapped positions.", "swapped_positions");
    }

    private static teleportTo(argStr: string) {
        const args = TextUtil.splitArgs(argStr);
        if (args.length === 0) { Console.Log("> Usage: tp <target> OR tp <source> <target>"); return; }
        const sourceStr = args.length > 1 ? args[0] : null;
        const targetStr = args.length > 1 ? args[1] : args[0];
        const targetController = players.findPlayerByName(targetStr);
        if (!targetController) { Console.Log(`> Could not find target player: ${targetStr}`); return; }
        const targetPawn = targetController.GetPlayerPawn();
        if (!players.isValidEnt(targetPawn)) { Console.Log(`> Target ${targetStr} has no valid pawn.`); return; }
        const sourceController = sourceStr ? players.findPlayerByName(sourceStr) : players.getHostController();
        if (!sourceController) { Console.Log(`> Could not find source player: ${sourceStr}`); return; }
        const sourcePawn = sourceController.GetPlayerPawn();
        if (!players.isValidEnt(sourcePawn)) { Console.Log("> Source player has no pawn."); return; }
        positions.teleport(sourcePawn, positions.pawnToTeleportEntry(targetPawn), false, { rememberBack: true });
        Feedback.report(`> Teleported to ${targetController.GetPlayerName()}.`, "teleported");
    }

    private static placeBots(argStr: string) {
        const history = positions.loadPositions();
        if (history.length === 0) { Console.Log("> No positions saved for this map."); return; }
        const arg = argStr.trim().toUpperCase();
        let teamFilter: PlayableTeam | null = null;
        if (arg === "T") teamFilter = TEAM_T;
        else if (arg === "CT") teamFilter = TEAM_CT;
        else if (arg !== "") { Console.Log("> Usage: placebots [T/CT]"); return; }
        // Every saved position is played by a bot of the team it was saved for; `placebots T` / `placebots CT` only
        // uses the positions saved for that team.
        const entries = history.slice(0, ConsoleCommands.MAX_PLACED_BOTS).filter(e => teamFilter === null || e.team === teamFilter);
        if (entries.length === 0) { Console.Log(`> No positions saved for ${arg}.`); return; }

        // Teamless positions (saved while unassigned / spectating) take any bot that no T / CT position needs.
        const needs = entries.map(e => players.isPlayableTeam(e.team ?? 0) ? e.team as PlayableTeam : null);
        botManager.ensure(needs, n => `> Adding ${n} bot(s), waiting for spawn...`).then(() => bots.placeOnPositions(entries));
    }

    private static botPlace() {
        Console.Log("> Adding bot for placement...");
        botManager.add([null]).then((ok) => {
            if (ok) {
                Console.ServerCommand("bot_place");
                Sounds.play("placed_bot");
            } else {
                Feedback.error("Failed to spawn bot.");
            }
        });
    }

    private static botWeapon(argStr: string) {
        const host = players.getHostController();
        if (host) bots.giveWeaponCommand(host, argStr);
    }

    /**
     * The player or bot in the crosshair: a bot is kicked, a player is moved to the spectators watching the host (a spectate
     * session like [TAB]: the player can switch whom it watches, and SPACE brings it back to its spot).
     */
    private static banish() {
        const hostPawn = players.getHostPawn();
        if (!hostPawn) return;
        const found = bots.findAimedPlayer(hostPawn);
        if (!found) { Feedback.error("Banish failed: No player in crosshair."); return; }
        const name = found.GetPlayerName();
        if (found.IsBot()) {
            botManager.kick(found);
            Console.Log(`> Banished bot: ${name}`);
        } else {
            const host = hostPawn.GetPlayerController();
            if (!host || !spectator.banish(found, host)) return;
            Console.Log(`> Banished ${name} to the spectators.`);
        }
        Sounds.play("banished");
    }

    private static spectateStop() {
        if (!spectator.hasSessions()) { Console.Log("> Nobody is spectating."); return; }
        spectator.stopAll("command");
    }

    private static clearNades() {
        GrenadeCatalog.killAll();
        Feedback.report("> Cleared all grenades.", "feedback");
    }

    private static kickBots() {
        bots.clearAllButtons();
        botManager.kickAll();
        Feedback.report("> Kicked all bots.", "kicked_bots");
    }

    private static settingsCommand(argStr: string) {
        const trimmed = argStr.trim();
        if (trimmed.startsWith("--addspawn")) {
            positions.addSpawn(trimmed.substring("--addspawn".length).trim());
            return;
        }
        if (trimmed.startsWith("--clearspawns")) {
            positions.customSpawns = [];
            Console.Log(`> Cleared custom spawns for this map.`);
            markers.buildSquares();
            return;
        }
        // While TEST reads settings.log, its lines are only compared (SettingsTransfer), not applied.
        if (settingsTransfer.captureSettingsLine(argStr)) return;
        const pairs = settings.parseArgs(argStr);
        if (pairs.length === 0) { settings.printHelp(); return; }
        for (const { key, raw } of pairs) {
            const canonical = settings.keyOf(key);
            if (!canonical) { Console.Log(`> ✗ Unknown setting: "${key}".`); continue; }
            const result = settings.parseValue(canonical, raw);
            if (result.error) { Console.Log(result.error); continue; }
            if (result.value === undefined) continue;
            settings.assign(canonical, result.value);
            Console.Log(`> ✓ ${canonical} = ${result.value}`);
            if (isBoolSettingKey(canonical) && typeof result.value === "boolean") settings.applyEffect(canonical, result.value);
        }
    }

    /** `-prac_hud`: every menu closes, the settings window and the toolbar too. */
    private static closeHud() {
        ConsoleCommands.closeMenus(false);
        settings.closeMenu(false);
        toolbar.close();
    }

    /** `-practiceutils`: closes every menu, stops playback/scans and removes all entities the script created. */
    private static shutdown() {
        spectator.stopAll("shutdown");
        targetHints.hideAll();
        ConsoleCommands.closeMenus(true);
        ConsoleCommands.stopPlaybackAndRecording();
        ConsoleCommands.hideToolbarAndSettings();
        lineupScanner.reset();
        ConsoleCommands.resetGrenadeHistory();
        ConsoleCommands.destroyScriptEntities();
        bots.clearAllButtons();
        floatingTexts.clear();
        hudLayouts.removeLayout();
        strafeGraphs.removeLayouts();
        if (SETTINGS.show_spread.value) cvars.applyShowSpread(false);
        if (!SETTINGS.show_game_decals.value) cvars.applyGameDecals(true);
        recoilCrosshair.setBack();
        impacts.clear();
        markers.reset();

        menuInput.updateNav();
    }

    /** Every menu but the settings window and the toolbar; none of them brings the toolbar back. `quiet`: no messages (shutdown). */
    private static closeMenus(quiet: boolean) {
        overlayMover.abort(false);
        replayTransfer.closeMenu(quiet, false);
        for (const submenu of TOOLBAR_SUBMENUS) submenu.closeMenu(false);
        teleportMenu.close(false);
        if (Menus.isOpen("weaponMenu")) weapons.closeMenu();
    }

    private static stopPlaybackAndRecording() {
        replayRecorder.stopAllPlayback();
        countdown.stop();

        replayRecorder.abandonRecording();
    }

    private static hideToolbarAndSettings() {
        toolbar.hideForMenu();
        if (settings.isOpen) {
            settings.isOpen = false;
            hudLayouts.setHostClass("pu_settings", "Hidden", true);
        }
    }

    private static resetGrenadeHistory() {
        grenadeHistory.unload();
        throwTracker.throwRecords.clear();
        csafapExportMenu.reset();
    }

    /** Everything the script made in the world (the HUD layout goes last, in `shutdown`). */
    private static destroyScriptEntities() {
        const names = [
            "pu_triangle_*", "pu_square_*", POSITION_PREVIEW_NAME, BEAM_ANCHOR_NAME, `${BEAM_HELPER_NAME}*`,
            `${Glow.NAME_PREFIX}*`, `${Flashbangs.BALLOON_PREFIX}*`, ...bots.allButtons.map(a => `${a.prefix}_*`),
            LineupScanner.HINT_NAME, LineupScanner.EMPTY_HINT_NAME, "pu_duck_hint", "pu_error_hint",
        ];
        for (const name of names) EntityUtil.killByName(name);
    }

    /**
     * `practiceutils` prints the help; `practiceutils --recimport...` lines are the replay import (see ReplayTransfer),
     * `practiceutils --settings_begin / --settings_end` frame settings.log (see SettingsTransfer).
     */
    private static practiceutilsCommand(argStr: string) {
        if (replayTransfer.handleImportCommand(argStr)) return;
        if (settingsTransfer.handleCommand(argStr)) return;
        ConsoleCommands.printHelp();
    }

    private static printHelp() {
        Console.Log(`\n> ═══════════════════════════════════════`);
        Console.Log(`> Available practiceutils commands:`);
        Console.Log(`> ═══════════════════════════════════════`);
        for (const [command, description] of COMMAND_HELP) Console.Log(`> ${command.padEnd(34)} ${description}`);
        Console.Log(`> ═══════════════════════════════════════`);
    }
}

/**
 * MOVE in a settings row with `ui.move` (the keypress overlay, the strafe graph): the settings window closes and the overlay
 * shows with a box around it. A click on the box picks the overlay up (+remapmouse: the mouse axes run pu_mouse_x /
 * pu_mouse_y), a click anywhere (the full-screen catcher) drops it; [USE] keeps the position, [RELOAD] puts the old one back.
 * Meanwhile the overlay draws itself at `positionOf`, its box On (Selected while carried).
 */
class OverlayMover {
    static readonly CATCHER_PANEL = "pu_move_catcher";
    /** Overlay pixels per pu_mouse_x / pu_mouse_y unit (negative: that axis inverted). */
    private static readonly DRAG_SCALE_X = 1;
    private static readonly DRAG_SCALE_Y = 1;
    /** The overlay being placed: its position settings and its name in messages (its row's label); null: none. */
    private target: { x: NumberSettingKey, y: NumberSettingKey, name: string } | null = null;
    /** The overlay is picked up and follows the mouse. */
    private carrying = false;
    /** The settings window had hidden the toolbar: it comes back with the window (confirm / abort). */
    private reopenToolbar = false;
    /** The position while it is dragged (fractional: slow mouse movement is not lost), and before (back on abort). */
    private dragX = 0;
    private dragY = 0;
    private startX = 0;
    private startY = 0;
    /** pu_mouse_x / pu_mouse_y fire several times per tick: summed, applied on the next tick. */
    private mouseDx = 0;
    private mouseDy = 0;

    get isPositioning(): boolean { return this.target !== null; }

    get isCarrying(): boolean { return this.carrying; }

    /** The overlay with the x setting `xKey` is being placed. */
    isMoving(xKey: NumberSettingKey): boolean { return this.target?.x === xKey; }

    /** Where an overlay is: where it is dragged to while it is placed, else its settings. */
    positionOf(xKey: NumberSettingKey, yKey: NumberSettingKey): [x: number, y: number] {
        const moving = this.isMoving(xKey);
        return [OverlayMover.clamp(xKey, moving ? this.dragX : SETTINGS[xKey].value), OverlayMover.clamp(yKey, moving ? this.dragY : SETTINGS[yKey].value)];
    }

    /** The text in the box of the overlay being placed. */
    label(): string {
        if (!this.target) return "";
        const [x, y] = this.positionOf(this.target.x, this.target.y);
        return `X ${x}   Y ${y}`;
    }

    private static clamp(key: NumberSettingKey, value: number): number {
        return Math.round(MathUtil.clamp(value, SETTINGS[key].min, SETTINGS[key].max));
    }

    addMouseDelta(dx: number, dy: number) {
        if (!this.carrying) return;
        if (Number.isFinite(dx)) this.mouseDx += dx;
        if (Number.isFinite(dy)) this.mouseDy += dy;
    }

    /** MOVE in the row of `key`: places the overlay of its `ui.move` settings. */
    start(key: SettingKey) {
        const ui = SETTINGS[key].ui;
        const [x, y] = ui?.move ?? [];
        if (this.target || !ui || x === undefined || y === undefined || !isNumberSettingKey(x) || !isNumberSettingKey(y)) return;
        if (Menus.isActive("scanning") || Menus.isActive("recording") || Menus.isActive("countdown")) {
            Feedback.error(`> Cannot change the ${ui.label.toLowerCase()} position right now.`);
            return;
        }
        this.startX = this.dragX = OverlayMover.clamp(x, SETTINGS[x].value);
        this.startY = this.dragY = OverlayMover.clamp(y, SETTINGS[y].value);
        this.carrying = false;
        this.mouseDx = 0;
        this.mouseDy = 0;
        this.reopenToolbar = settings.closeMenu(false);
        this.target = { x, y, name: ui.label };
        hudLayouts.getLayout()?.SetInputCaptureEnabled(HOST_SLOT, true);
        hudLayouts.refreshHints();
    }

    /** A click on a box (pick up / drop) or on the catcher (drop). */
    handleClick() {
        if (this.target) this.setCarrying(!this.carrying);
    }

    private setCarrying(on: boolean) {
        if (on === this.carrying) return;
        this.carrying = on;
        this.mouseDx = 0;
        this.mouseDy = 0;
        Console.ServerCommand(on ? "+remapmouse" : "-remapmouse");
    }

    /** From the menu input dispatch while an overlay is placed: [USE] keeps the position, [RELOAD] puts the old one back. */
    handleInput(pawn: CSPlayerPawn) {
        if (pawn.WasInputJustPressed(CSInputs.USE)) this.finish(true, true);
        else if (pawn.WasInputJustPressed(CSInputs.RELOAD)) this.finish(false, true);
    }

    /** Script shutdown / closing every menu: the old position back, without reopening the settings window. */
    abort(reopenSettings: boolean) { this.finish(false, reopenSettings); }

    private finish(confirm: boolean, reopenSettings: boolean) {
        const target = this.target;
        if (!target) return;
        this.setCarrying(false);
        this.target = null;
        hudLayouts.getLayout()?.SetInputCaptureEnabled(HOST_SLOT, false);
        const x = OverlayMover.clamp(target.x, confirm ? this.dragX : this.startX);
        const y = OverlayMover.clamp(target.y, confirm ? this.dragY : this.startY);
        SETTINGS[target.x].value = x;
        SETTINGS[target.y].value = y;
        if (confirm) Console.Log(`> ✓ ${target.name} position saved. To keep it: settings --${target.x} ${x} --${target.y} ${y}`);
        else Console.Log(`> ${target.name} position unchanged.`);
        const restoreToolbar = this.reopenToolbar;
        this.reopenToolbar = false;
        hudLayouts.refreshHints();
        if (reopenSettings) settings.openMenu(restoreToolbar);
    }

    /** Once per tick, before the overlays draw: the mouse movement since the last tick, and the catcher while one is carried. */
    update() {
        if (this.target && this.carrying) {
            this.dragX = MathUtil.clamp(this.dragX + this.mouseDx * OverlayMover.DRAG_SCALE_X, SETTINGS[this.target.x].min, SETTINGS[this.target.x].max);
            this.dragY = MathUtil.clamp(this.dragY + this.mouseDy * OverlayMover.DRAG_SCALE_Y, SETTINGS[this.target.y].min, SETTINGS[this.target.y].max);
        }
        this.mouseDx = 0;
        this.mouseDy = 0;
        const layout = hudLayouts.getLayout();
        if (layout) hudLayouts.setCachedClass(layout, OverlayMover.CATCHER_PANEL, "On", this.carrying);
    }
}

/**
 * keypresses (off / spec-only / on): the host's held keys, speed and position on the HUD keys; a spectator sees the watched
 * player's (a replaying bot's come from its recording). Only the player who sees an overlay is sent it. A key stays lit
 * RELEASE_HOLD_TICKS after its release. The host's position (keypresses_x / _y) is binary: spacer panels pu_keys_x_bit_0..12 /
 * y_bit_0..12 of 1, 2, 4 ... px. MOVE drags it (OverlayMover).
 */
class KeypressDisplay {
    /** The keys the keypress overlay shows: its panel per input. */
    private static readonly KEYS: readonly { panelId: string, input: CSInputs }[] = [
        { panelId: "pu_key_w",     input: CSInputs.FORWARD },
        { panelId: "pu_key_a",     input: CSInputs.LEFT },
        { panelId: "pu_key_s",     input: CSInputs.BACK },
        { panelId: "pu_key_d",     input: CSInputs.RIGHT },
        { panelId: "pu_key_space", input: CSInputs.JUMP },
        { panelId: "pu_key_shift", input: CSInputs.WALK },
        { panelId: "pu_key_ctrl",  input: CSInputs.DUCK },
        { panelId: "pu_key_mouse1",    input: CSInputs.ATTACK },
        { panelId: "pu_key_mouse2",    input: CSInputs.ATTACK2 },
    ];
    private static readonly ROOT_PANEL = "pu_keys";
    static readonly BOX_PANEL = "pu_keys_box";
    /** Everything is sent again this often, so a re-created HUD layout can't stay out of sync. */
    private static readonly RESYNC_TICKS = 64;
    /** The position bits (keypresses_x / _y go up to 8191: the screen size is unknown to the script). */
    private static readonly POSITION_BITS = 13;
    private static readonly RELEASE_HOLD_TICKS = 4;
    /** Decimals of the X / Y / Z readout: "-9999.99" is the widest the cell right of W holds. */
    private static readonly COORD_DECIMALS = 2;

    /** The host's overlay: its own keys, or those of whom it spectates. */
    private readonly hostView = new KeyOverlayView(HOST_SLOT);
    /** Per slot of another player who spectates: its overlay. */
    private readonly viewerViews = new Map<number, KeyOverlayView>();
    private ticksSinceSync = 0;

    /** Sets a class on a panel for a view's player (and remembers it: only changes are sent). */
    private setClass(layout: HudLayout, view: KeyOverlayView, panelId: string, cls: string, on: boolean) {
        const key = `${panelId}.${cls}`;
        if (view.sent.get(key) === on) return;
        view.sent.set(key, on);
        layout.SetHasClassForPlayer(view.slot, panelId, cls, on);
    }

    private setText(layout: HudLayout, view: KeyOverlayView, panelId: string, varName: string, text: string) {
        const key = `${panelId}.${varName}`;
        if (view.texts.get(key) === text) return;
        view.texts.set(key, text);
        layout.SetDialogVariableStringForPlayer(view.slot, panelId, varName, text);
    }

    /** Left of W: the horizontal speed (u/s); right of it: X / Y / Z. */
    private syncSpeedAndPosition(layout: HudLayout, view: KeyOverlayView, pawn: CSPlayerPawn | null) {
        const v = pawn?.GetAbsVelocity();
        this.setText(layout, view, KeypressDisplay.ROOT_PANEL, "keys_speed", v ? String(Math.round(Math.hypot(v.x, v.y))) : "0");
        const pos = pawn?.GetAbsOrigin();
        for (const axis of ["x", "y", "z"] as const) {
            this.setText(layout, view, KeypressDisplay.ROOT_PANEL, `keys_${axis}`, pos ? KeypressDisplay.formatCoord(pos[axis]) : "--");
        }
    }

    /** No "-0.00". */
    private static formatCoord(value: number): string {
        const text = value.toFixed(KeypressDisplay.COORD_DECIMALS);
        return Number(text) === 0 ? text.replace("-", "") : text;
    }

    /** The host's position and the positioning box. */
    private syncPosition(layout: HudLayout) {
        const view = this.hostView;
        const moving = overlayMover.isMoving("keypresses_x");
        const [x, y] = overlayMover.positionOf("keypresses_x", "keypresses_y");
        for (let bit = 0; bit < KeypressDisplay.POSITION_BITS; bit++) {
            this.setClass(layout, view, `pu_keys_x_bit_${bit}`, "On", ((x >> bit) & 1) === 1);
            this.setClass(layout, view, `pu_keys_y_bit_${bit}`, "On", ((y >> bit) & 1) === 1);
        }
        this.setClass(layout, view, KeypressDisplay.BOX_PANEL, "On", moving);
        this.setClass(layout, view, KeypressDisplay.BOX_PANEL, "Selected", moving && overlayMover.isCarrying);
        this.setText(layout, view, KeypressDisplay.BOX_PANEL, "move_pos", moving ? overlayMover.label() : "");
    }

    /** Shows the speed, position and keys of `pawn` in one view. A bot that plays a recording back shows the recording's keys. */
    private renderView(layout: HudLayout, view: KeyOverlayView, pawn: CSPlayerPawn | null) {
        this.syncSpeedAndPosition(layout, view, pawn);
        const inputs = pawn ? botPlayback.getPlaybackInputs(pawn) ?? readInputs(pawn) : 0;
        for (const { panelId, input } of KeypressDisplay.KEYS) {
            const down = (inputs & input) !== 0;
            const left = view.holdLeft.get(panelId) ?? 0;
            view.holdLeft.set(panelId, down ? KeypressDisplay.RELEASE_HOLD_TICKS : Math.max(0, left - 1));
            this.setClass(layout, view, panelId, "Pressed", down || left > 0);
        }
    }

    /** While the host spectates, its overlay is only there once it watches somebody (`watched`). */
    private updateHost(layout: HudLayout, pawn: CSPlayerPawn | null, watched: CSPlayerPawn | undefined) {
        const isOn = spectator.isSpectating(HOST_SLOT) ? watched !== undefined
            : SETTINGS.keypresses.value === KEYPRESS_ON || overlayMover.isMoving("keypresses_x");
        // It would shine through the settings window.
        const isShown = isOn && !Menus.isOpen("settings");
        this.setClass(layout, this.hostView, KeypressDisplay.ROOT_PANEL, "Hidden", !isShown);
        this.syncPosition(layout);
        if (isShown) this.renderView(layout, this.hostView, watched ?? pawn);
        else this.hostView.holdLeft.clear();
    }

    /** The overlays of the other players who spectate: only there while they watch somebody. */
    private updateViewers(layout: HudLayout, watching: { slot: number, pawn: CSPlayerPawn }[]) {
        for (const slot of this.viewerViews.keys()) {
            if (watching.some(w => w.slot === slot)) continue;
            this.clearViewer(layout, slot);
            this.viewerViews.delete(slot);
        }
        for (const { slot, pawn } of watching) {
            let view = this.viewerViews.get(slot);
            if (!view) {
                view = new KeyOverlayView(slot);
                this.viewerViews.set(slot, view);
            }
            this.setClass(layout, view, KeypressDisplay.ROOT_PANEL, "Hidden", false);
            this.renderView(layout, view, pawn);
        }
    }

    /** A lineup scan starts: the overlay closes for everybody (`update` opens it again after the scan). */
    hide() {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        for (const view of [this.hostView, ...this.viewerViews.values()]) this.setClass(layout, view, KeypressDisplay.ROOT_PANEL, "Hidden", true);
    }

    /** Takes back everything `updateViewers` set for one player (no value: back to the layout's own state). */
    private clearViewer(layout: HudLayout, slot: number) {
        for (const key of KeypressDisplay.KEYS) layout.SetHasClassForPlayer(slot, key.panelId, "Pressed");
        for (const name of ["keys_speed", "keys_x", "keys_y", "keys_z"]) {
            layout.SetDialogVariableStringForPlayer(slot, KeypressDisplay.ROOT_PANEL, name);
        }
        layout.SetHasClassForPlayer(slot, KeypressDisplay.ROOT_PANEL, "Hidden");
    }

    update(pawn: CSPlayerPawn | null) {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        if (++this.ticksSinceSync >= KeypressDisplay.RESYNC_TICKS) {
            this.ticksSinceSync = 0;
            this.hostView.resend();
            for (const view of this.viewerViews.values()) view.resend();
        }
        const watching = SETTINGS.keypresses.value !== KEYPRESS_OFF ? spectator.getWatched() : [];
        this.updateHost(layout, pawn, watching.find(w => w.slot === HOST_SLOT)?.pawn);
        this.updateViewers(layout, watching.filter(w => w.slot !== HOST_SLOT));
    }
}

/** What one player's overlay shows and what was last sent for it, so only changes go to the HUD. */
class KeyOverlayView {
    /** The class states and texts last sent, by "panel.class" / "panel.variable". */
    readonly sent = new Map<string, boolean>();
    readonly texts = new Map<string, string>();
    /** Per key: ticks left until it shows released (RELEASE_HOLD_TICKS again on every tick it is down). */
    readonly holdLeft = new Map<string, number>();

    constructor(readonly slot: number) {}

    /** Forgets what was sent, so that everything is sent again. */
    resend() {
        this.sent.clear();
        this.texts.clear();
    }
}

/** One sample of the strafe graph. */
type StrafeSample = {
    speed: number,
    /** Its height, 0..LEVELS: under LIMIT_LEVEL while at most the limit, over it while faster. */
    level: number,
    /** The gun in hand has a limit (only then is a shot marked). */
    limited: boolean,
    /** Slow enough, on the ground and not just landed: a shot would be accurate. */
    accurate: boolean,
    onGround: boolean,
};
/** A sample's events: a shot, whether it hit a player; a jump, its caret's class (hopOf; "" white, null: no jump). */
type StrafeEvents = { shot: boolean, hit: boolean, jump: string | null };

/** One of the graph's two versions: its layout, and how often it is drawn. */
type GraphVersion = {
    layout: LayoutEntity,
    /** Ticks a column stands for (a divisor of CHUNK). */
    columnTicks: number,
    /** A column is drawn this many ticks before it slides into view (css). */
    lag: number,
};

/**
 * One player's strafe graph (StrafeGraphs): a speed over the last 5.5 s with its shots and jumps, in a layout of its own, since
 * its ids, class names and pairs would count against the main HUD's. The line is CHUNKS chunks of CHUNK ticks in nested
 * columns, sliding left a chunk at a time. Numbers go as on/off flags (setFlags): a layout takes only so many class names and
 * keeps every panel/class pair it was sent.
 */
class StrafeGraph {
    /** The MOVE box's click target: in the main layout (where clicks go), invisible; it is drawn in the graph's. */
    static readonly BOX_PANEL = "pu_strafe_graph_box";
    private static readonly MOVER_PANEL = "pu_sg_mover";
    private static readonly DRAWN_BOX_PANEL = "pu_sg_box";
    private static readonly HUD_PANEL = "pu_sg_hud";
    private static readonly ROOT_PANEL = "pu_strafe_graph";
    private static readonly BAR_PANEL = "pu_sg_bar";
    private static readonly MAX_PANEL = "pu_sg_max";
    private static readonly GUN_PANEL = "pu_sg_gun";
    private static readonly STEPS_PANEL = "pu_sg_steps";
    private static readonly TICKS_PER_SECOND = 64;
    /** Ticks per chunk (0.5 s) and chunks (css Chunk--at0..14); ticks in view (5.5 s: the max is of them). */
    private static readonly CHUNK = 32;
    private static readonly CHUNKS = 15;
    private static readonly VIEW = 352;
    /** The place of the chunk being drawn; the next waits at the place after it, the oldest leaps to the last place. */
    private static readonly DRAWN_AT = 12;
    /** The bar, its number and the state are set every this many samples (the bar glides in between, css 31 ms). */
    private static readonly READOUT_EVERY = 2;
    /** Heights 0..LEVELS: CAP_SPEED at the top, the gun's top speed at TOP_LEVEL, its limit at LIMIT_LEVEL (heightOf). */
    private static readonly LEVELS = 125;
    private static readonly TOP_LEVEL = 94;
    private static readonly LIMIT_LEVEL = 32;
    private static readonly CAP_SPEED = 350;
    /** From this speed (u/s) steps can be heard: the blue line (strafe_graph_footsteps). */
    private static readonly STEP_SPEED = 135;
    /** The blue line's number goes where it is this many levels or fewer from the top speed's (Crowded). */
    private static readonly CROWDED_LEVELS = 14;
    /** hopOf: a hop jumps up to MISSED_HOP_TICKS after landing; HOP_CAP is sv_enablebunnyhopping 0's speed cap. */
    private static readonly MISSED_HOP_TICKS = 20;
    private static readonly KEPT_SHARE = 0.97;
    private static readonly HOP_CAP = 286;
    private static readonly GAIN = 1;
    /** A hop that gained speed (green): a perf. */
    private static readonly HOP_GAIN = "PuStrafeGraph__Jump--gain";
    /** overlapsToolbar (HUD pixels, as the css): the graph's size, the toolbar's min-width, bottom and help line's top. */
    private static readonly GRAPH_W = 840;
    private static readonly GRAPH_H = 171;
    private static readonly TOOLBAR_W = 810;
    private static readonly TOOLBAR_BOTTOM = 85;
    private static readonly TOOLBAR_TOP = 181;
    /** strafe_graph_pause: after this many samples on the ground under STILL_SPEED (u/s), without shot or jump, it stops. */
    private static readonly PAUSE_AFTER = 32;
    private static readonly STILL_SPEED = 1;
    /** A column's height change at most; a bigger one is made up by the next columns. */
    private static readonly SLOPE = 40;
    /** Flags of a column's change (css PuGraphSlope<C>--b0..6). */
    private static readonly SLOPE_FLAGS = 7;
    /** Each change's code (index: change + SLOPE): the smaller the change, the fewer flags (css the same). */
    private static readonly SLOPE_CODES = StrafeGraph.slopeCodes();
    /** Marks per chunk (past the last: no mark). */
    private static readonly MARKS = 8;
    /** A shot in a chunk's first SPILL ticks is marked in the older chunk: on top there, it would cover the mark. */
    private static readonly SPILL = 5;
    /** Missed samples drawn at most (with the newest value); after a longer gap the line starts over. */
    private static readonly MAX_CATCH_UP = 16;
    /** Bits of strafe_graph_x / _y without the sign (css .PuStrafeGraph__Shift--0..10). */
    private static readonly SHIFT_BITS = 11;
    /** Accurate up to this share of the top speed. Crouching moves at exactly that share: the slack keeps it accurate. */
    private static readonly ACCURATE_SHARE = 0.34;
    private static readonly ACCURATE_SLACK = 0.01;
    /** The heights' top speed without a limit (knife, grenades, Zeus, C4): the weapon data's, else NO_LIMIT_TOP_SPEED. */
    private static readonly NO_LIMIT_TOP_SPEED = 250;
    private static readonly NO_LIMIT_TOP_SPEEDS: Readonly<Record<string, number>> = {
        weapon_hegrenade: 245, weapon_flashbang: 245, weapon_smokegrenade: 245, weapon_molotov: 245, weapon_incgrenade: 245,
        weapon_decoy: 245, weapon_taser: 230,
    };
    /** The weapon data's top speed (u/s) of each gun with a limit (the script can't read it); SCOPED: zoomed in, if slower. */
    private static readonly TOP_SPEEDS: Readonly<Record<string, number>> = {
        weapon_ak47: 215, weapon_m4a1: 225, weapon_m4a1_silencer: 225, weapon_famas: 220, weapon_galilar: 215, weapon_aug: 220,
        weapon_sg556: 210, weapon_awp: 200, weapon_ssg08: 230, weapon_scar20: 215, weapon_g3sg1: 215,
        weapon_deagle: 230, weapon_revolver: 220, weapon_glock: 240, weapon_hkp2000: 240, weapon_usp_silencer: 240, weapon_p250: 240,
        weapon_fiveseven: 240, weapon_tec9: 240, weapon_cz75a: 240, weapon_elite: 240,
        weapon_mp9: 240, weapon_mac10: 240, weapon_mp7: 220, weapon_mp5sd: 235, weapon_ump45: 230, weapon_p90: 230, weapon_bizon: 240,
        weapon_nova: 220, weapon_xm1014: 215, weapon_mag7: 225, weapon_sawedoff: 210, weapon_m249: 195, weapon_negev: 150,
    };
    private static readonly SCOPED_TOP_SPEEDS: Readonly<Record<string, number>> = {
        weapon_awp: 100, weapon_scar20: 120, weapon_g3sg1: 120, weapon_aug: 150, weapon_sg556: 150,
    };
    /** Inaccurate this long (s) after any landing: the weapon data's m_flRecoveryTimeStand (also used crouched). */
    private static readonly LAND_RECOVERY: Readonly<Record<string, number>> = {
        weapon_ak47: 0.368, weapon_m4a1: 0.338941, weapon_m4a1_silencer: 0.338941, weapon_famas: 0.25, weapon_galilar: 0.3,
        weapon_aug: 0.429727, weapon_sg556: 0.452886, weapon_awp: 0.34539, weapon_ssg08: 0.142096, weapon_scar20: 0.544331,
        weapon_g3sg1: 0.544331, weapon_deagle: 0.8112, weapon_revolver: 0.9, weapon_glock: 0.2, weapon_hkp2000: 0.349532,
        weapon_usp_silencer: 0.349532, weapon_p250: 0.345388, weapon_fiveseven: 0.2, weapon_tec9: 0.391, weapon_cz75a: 0.2425,
        weapon_elite: 0.524989, weapon_mp9: 0.25789, weapon_mac10: 0.399729, weapon_mp7: 0.437491, weapon_mp5sd: 0.437491,
        weapon_ump45: 0.349993, weapon_p90: 0.372098, weapon_bizon: 0.331572, weapon_nova: 0.460517, weapon_xm1014: 0.506569,
        weapon_mag7: 0.399729, weapon_sawedoff: 0.460517, weapon_m249: 0.828931, weapon_negev: 0.3,
    };
    /** The gun's icon (css PuIcon--<name>) as flags PuGraphGun--b0..7: codes with 4 of the 8, so none is part of another. */
    private static readonly GUN_ICONS = ["ak47", "aug", "awp", "bizon", "c4", "cz75a", "deagle", "decoy", "elite", "famas", "fiveseven",
        "flashbang", "g3sg1", "galilar", "glock", "healthshot", "hegrenade", "hkp2000", "incgrenade", "m249", "m4a1", "m4a1Silencer", "mac10",
        "mag7", "melee", "molotov", "mp5sd", "mp7", "mp9", "negev", "nova", "p250", "p90", "revolver", "sawedoff", "scar20", "sg556",
        "smokegrenade", "ssg08", "taser", "tec9", "ump45", "uspSilencer", "xm1014"];
    private static readonly GUN_CODES = StrafeGraph.gunCodes();

    private readonly normal: GraphVersion;
    /** strafe_graph_low_fps. */
    private readonly lowFps: GraphVersion;
    /** Its layout is there while the graph is on or placed. */
    private version: GraphVersion;
    /** What was sent to the layout, by key (the set* helpers). */
    private readonly sent = new Map<string, string | number | boolean | null>();
    /** The pawn shown; null: the graph is hidden. */
    private subject: CSPlayerPawn | null = null;
    /** The game's sample number (its tick) drawn last; null: the next one starts the line over. */
    private lastSample: number | null = null;
    /** The graph's sample numbers start at a chunk: graph sample = game sample - base. */
    private base = 0;
    /** The chunk of the last sample drawn; -1: none since the layout was made. */
    private lastChunk = -1;
    /** The height the line has reached, the next column's start (null: the line starts). */
    private drawnLevel: number | null = null;
    /** The newest samples as drawn (VIEW and the version's lag): the readout shows the one at the plot's edge, the max is of those in view. */
    private readonly recent: StrafeSample[] = [];
    /** The shot and the jump of the column that isn't full yet. */
    private columnShot: { sample: StrafeSample, hit: boolean } | null = null;
    private columnJump: string | null = null;
    /** Per chunk slot: the shot marks in use, its jump mark in use, hidden until drawn over (Stale). */
    private readonly marksUsed = new Array<number>(StrafeGraph.CHUNKS).fill(0);
    private readonly jumpUsed = new Array<boolean>(StrafeGraph.CHUNKS).fill(false);
    private readonly stale = new Array<boolean>(StrafeGraph.CHUNKS).fill(false);
    /** The MOVE box's click target was shown for placing (it goes back to the XML's state when that ends). */
    private boxShown = false;
    /** The subject's shot since the last sample: the next sample takes its speed (the line runs through its mark). */
    private pendingShot: { speed: number, onGround: boolean, landing: boolean, hit: boolean } | null = null;
    /** The tick the subject's last hit on a player came, for a shot whose OnGunFire comes after it. */
    private hitAt: number | null = null;
    /** Green hops in a row; the last run's count stays until a green hop starts a new run. */
    private perfs = 0;
    private perfRunOver = false;
    /** The subject's jump since the last sample (since: ticks after its landing; null: none since the jump before). */
    private pendingJump: { since: number | null } | null = null;
    /** The ticks of the subject's last landing and jump (null: none seen). */
    private landedAt: number | null = null;
    private jumpedAt: number | null = null;
    /** The subject's speed at its last sample in the air, at its last landing, after its last jump (null: none). */
    private airSpeed = 0;
    private landSpeed = 0;
    private jumpSpeed: number | null = null;
    /** The previous sample's scale (the heights' top speed): a sample where it changed is drawn on it. */
    private prevScale: number | null = null;
    /** strafe_graph_pause: samples in a row standing still; the graph stands still (Paused). */
    private stillSamples = 0;
    private paused = false;

    /** `slot`: the player who sees it. */
    constructor(private readonly slot: number) {
        const layout = (name: string, file: string) => new LayoutEntity(`${name}_${slot}`, `cfg/practiceutils/${file}.vxml_c`, () => this.invalidate());
        this.normal = { layout: layout("pu_graph_layout", "practiceutils_graph"), columnTicks: 1, lag: 4 };
        this.lowFps = { layout: layout("pu_graph_lowfps_layout", "practiceutils_graph_lowfps"), columnTicks: 2, lag: 5 };
        this.version = this.normal;
    }

    private get isHosts(): boolean { return this.slot === HOST_SLOT; }

    /** Once per tick. `subject`: whose speed (null: nobody's, it hides). */
    update(subject: CSPlayerPawn | null) {
        const main = hudLayouts.getLayout();
        const moving = this.isHosts && overlayMover.isMoving("strafe_graph_x");
        if (main && this.isHosts) this.drawHitBox(main, moving);      // also while off: the click target goes when placing ends
        const version = SETTINGS.strafe_graph_low_fps.value ? this.lowFps : this.normal;
        const isOff = !main || (!SETTINGS.strafe_graph.value && !moving);
        if (isOff || version !== this.version) {
            if (!this.removeLayout()) return;
            this.version = version;
            if (isOff) return;
        }
        const layout = this.version.layout.get();
        if (!layout) {
            this.version.layout.create();
            return;
        }
        this.version.layout.books.update(Instance.GetGameTime());
        this.setVariant(layout, StrafeGraph.ROOT_PANEL, "hidden", subject ? "" : "Hidden", "Hidden");
        this.setFlag(layout, StrafeGraph.HUD_PANEL, "PhotoHidden", this.isHosts && hudLayouts.photoHidden);
        if (subject !== this.subject) {
            this.subject = subject;
            this.forgetSubject();
        }
        if (!subject) return;
        this.drawPlacement(layout, moving);
        this.drawBox(layout, moving);
        const sample = StrafeGraph.tickNow();
        const last = this.lastSample;
        if (sample === last) return;
        const gun = weapons.dataName(subject.GetActiveWeapon());
        const top = StrafeGraph.topOf(subject, gun);
        this.drawGun(layout, top, gun);
        const fresh = last === null || sample < last || sample - last > StrafeGraph.MAX_CATCH_UP;
        const now = this.readSample(subject, top, gun, sample, fresh);
        const jump = this.readHop(subject);
        this.countPerf(jump);
        if (fresh) this.startOver(layout, sample);
        else if (this.standsStill(now, jump)) {
            this.base += sample - last;      // the next sample goes on from the last one drawn
            this.lastSample = sample;
            this.setFlag(layout, StrafeGraph.ROOT_PANEL, "Paused", !moving);   // placing: the MOVE box's X / Y are there
            return;
        }
        else for (let n = last + 1; n < sample; n++) this.drawSample(layout, n - this.base, now.sample, null);
        this.setFlag(layout, StrafeGraph.ROOT_PANEL, "Paused", false);
        this.drawSample(layout, sample - this.base, now.sample, { shot: now.shot, hit: now.hit, jump });
        this.lastSample = sample;
        if (sample % StrafeGraph.READOUT_EVERY === 0) this.drawReadout(layout);
    }

    /** strafe_graph_pause: it stops once its chunk is full (stopped mid-chunk, the slide would show undrawn columns). */
    private standsStill(now: { sample: StrafeSample, shot: boolean }, jump: string | null): boolean {
        const s = now.sample;
        const still = SETTINGS.strafe_graph_pause.value && s.onGround && s.speed < StrafeGraph.STILL_SPEED && !now.shot && jump === null;
        this.stillSamples = still ? this.stillSamples + 1 : 0;
        if (!still) this.paused = false;
        else if (this.stillSamples >= StrafeGraph.PAUSE_AFTER && (this.lastSample! + 1 - this.base) % StrafeGraph.CHUNK === 0) this.paused = true;
        return this.paused;
    }

    /** A new subject (or none): what was kept of the last one goes, the line starts over. */
    private forgetSubject() {
        this.lastSample = null;
        this.perfs = 0;
        this.perfRunOver = false;
        this.pendingShot = null;
        this.pendingJump = null;
        this.landedAt = null;
        this.jumpedAt = null;
        this.airSpeed = 0;
        this.landSpeed = 0;
        this.jumpSpeed = null;
    }

    /** The jump since the last sample: its caret's class (hopOf; null: none), by the speed now. */
    private readHop(subject: CSPlayerPawn): string | null {
        const speed = StrafeGraph.speedOf(subject);
        const pending = this.pendingJump;
        this.pendingJump = null;
        const hop = pending ? this.hopOf(pending.since, speed) : null;
        if (pending) this.jumpSpeed = speed;
        // A landing takes the last sample's speed in the air: by its event the game may have clamped the speed.
        if (subject.GetGroundEntity() === undefined) this.airSpeed = speed;
        return hop;
    }

    /** A hop (null: no jump): a green one adds to the perfs, any other ends their run (its count stays until the next green one). */
    private countPerf(hop: string | null) {
        if (hop === null) return;
        if (hop !== StrafeGraph.HOP_GAIN) { this.perfRunOver = true; return; }
        this.perfs = this.perfRunOver ? 1 : this.perfs + 1;
        this.perfRunOver = false;
    }

    /** A jump's caret class ("" white): `since` ticks after landing (null: none since the jump before), `speed` after it. */
    private hopOf(since: number | null, speed: number): string {
        const S = StrafeGraph;
        if (since === null || since > S.MISSED_HOP_TICKS) return "";
        if (speed < S.KEPT_SHARE * Math.min(this.landSpeed, S.HOP_CAP)) return "PuStrafeGraph__Jump--lost";
        return this.jumpSpeed !== null && speed >= this.jumpSpeed + S.GAIN ? S.HOP_GAIN : "PuStrafeGraph__Jump--kept";
    }

    /** The game's tick: a sample's number. */
    static tickNow(): number { return Math.round(Instance.GetGameTime() * StrafeGraph.TICKS_PER_SECOND); }

    /** Whether a landing at tick `landedAt` (null: none) is less than the gun's recovery time before `tick` (LAND_RECOVERY). */
    private static isLanding(gun: string | null, landedAt: number | null, tick: number): boolean {
        const recovery = gun ? StrafeGraph.LAND_RECOVERY[gun] ?? 0 : 0;
        return landedAt !== null && tick - landedAt < recovery * StrafeGraph.TICKS_PER_SECOND;
    }

    /** Slow enough for an accurate shot. `top`: the gun's top speed. */
    private static isSlow(speed: number, top: number): boolean {
        return speed <= top * StrafeGraph.ACCURATE_SHARE + StrafeGraph.ACCURATE_SLACK;
    }

    /** Whether a shot is accurate, as the graph marks it (null: a gun without a limit, no mark). `landedAt`: the tick the shooter landed last. */
    static rateShot(shooter: CSPlayerPawn, weapon: CSWeaponBase, landedAt: number | null): boolean | null {
        const gun = weapons.dataName(weapon);
        const top = StrafeGraph.topOf(shooter, gun);
        if (top === null) return null;
        return StrafeGraph.isSlow(StrafeGraph.speedOf(shooter), top) && shooter.GetGroundEntity() !== undefined
            && !StrafeGraph.isLanding(gun, landedAt, StrafeGraph.tickNow());
    }

    /** A shot of the subject with a gun that has a limit: kept for the next sample, which gets its mark. */
    onGunFire(weapon: CSWeaponBase) {
        const subject = this.subject;
        if (!subject || this.pendingShot || weapon.GetOwner() !== subject) return;
        const name = weapons.dataName(weapon);
        if (!name || StrafeGraph.TOP_SPEEDS[name] === undefined) return;
        const tick = StrafeGraph.tickNow();
        this.pendingShot = {
            speed: StrafeGraph.speedOf(subject),
            onGround: subject.GetGroundEntity() !== undefined,
            landing: StrafeGraph.isLanding(name, this.landedAt, tick),
            hit: this.hitAt === tick,
        };
    }

    /** OnPlayerDamage: the subject's shot since the last sample hit a player (`attacker`: for bullets the gun's owner). */
    onPlayerDamage(attacker: Entity | undefined) {
        if (!this.subject || attacker !== this.subject) return;
        this.hitAt = StrafeGraph.tickNow();
        if (this.pendingShot) this.pendingShot.hit = true;
    }

    /** OnPlayerJump: the subject's jump is kept for the next sample's mark, with the ticks since its landing. */
    onPlayerJump(pawn: CSPlayerPawn) {
        if (pawn !== this.subject) return;
        const tick = StrafeGraph.tickNow();
        const landed = this.landedAt;
        const since = landed !== null && (this.jumpedAt === null || landed > this.jumpedAt) ? tick - landed : null;
        this.jumpedAt = tick;
        this.pendingJump = { since };
    }

    /** OnPlayerLand: inaccurate for a while; on the tick of a jump not drawn yet, that jump's landing. */
    onPlayerLand(pawn: CSPlayerPawn) {
        if (pawn !== this.subject) return;
        const tick = StrafeGraph.tickNow();
        this.landedAt = tick;
        this.landSpeed = this.airSpeed;
        if (this.jumpedAt === tick && this.pendingJump !== null) this.pendingJump = { since: 0 };
    }

    /** Off, the other version, a scan or shutdown: the graph's layout goes; false: not yet (LayoutEntity.remove). */
    removeLayout(): boolean {
        this.subject = null;
        this.forgetSubject();
        return this.version.layout.remove();
    }

    /** A new layout entity shows the XML's state: everything is sent again and the line starts over. */
    invalidate() {
        this.sent.clear();
        this.lastSample = null;
        this.lastChunk = -1;
        this.marksUsed.fill(0);
        this.jumpUsed.fill(false);
        this.stale.fill(false);
    }

    /** Icon class -> its code, in GUN_ICONS' order (the css has the same). */
    private static gunCodes(): Map<string, number> {
        const codes = MathUtil.codesWithOnes(8, 4);
        return new Map(StrafeGraph.GUN_ICONS.map((name, i) => [`PuIcon--${name}`, codes[i]]));
    }

    private static slopeCodes(): number[] {
        const ones = MathUtil.ones;
        const byOnes = [...Array(1 << StrafeGraph.SLOPE_FLAGS).keys()].sort((a, b) => ones(a) - ones(b) || a - b);
        const S = StrafeGraph.SLOPE;
        return [...Array(2 * S + 1).keys()].map(i => byOnes[i > S ? 2 * (i - S) - 1 : 2 * (S - i)]);
    }

    private static speedOf(pawn: CSPlayerPawn): number {
        const v = pawn.GetAbsVelocity();
        return Math.hypot(v.x, v.y);
    }

    /** The gun's top speed (`name`: its data name; zoomed in: SCOPED's); null: no limit (knife, grenades ...). */
    private static topOf(pawn: CSPlayerPawn, name: string | null): number | null {
        if (!name) return null;
        return (pawn.IsScoped() ? StrafeGraph.SCOPED_TOP_SPEEDS[name] : undefined) ?? StrafeGraph.TOP_SPEEDS[name] ?? null;
    }

    /** The heights' top speed: the gun's (`top`), without a limit the item's (`gun`: its data name). */
    private static scaleOf(top: number | null, gun: string | null): number {
        return top ?? (gun ? StrafeGraph.NO_LIMIT_TOP_SPEEDS[gun] : undefined) ?? StrafeGraph.NO_LIMIT_TOP_SPEED;
    }

    /** A speed's height, not rounded: `top` (the scale's top speed) at TOP_LEVEL, faster squeezed in up to CAP_SPEED at LEVELS. */
    private static heightOf(speed: number, top: number): number {
        const T = StrafeGraph.TOP_LEVEL;
        if (speed <= top) return speed / top * T;
        return T + (Math.min(speed, StrafeGraph.CAP_SPEED) - top) / (StrafeGraph.CAP_SPEED - top) * (StrafeGraph.LEVELS - T);
    }

    /** A sample's height: a slow speed (at most the limit) never on or over LIMIT_LEVEL, any other never on or under it. */
    private static levelOf(speed: number, top: number, slow: boolean): number {
        const L = StrafeGraph.LIMIT_LEVEL;
        const level = MathUtil.clamp(Math.round(StrafeGraph.heightOf(speed, top)), 0, StrafeGraph.LEVELS);
        return slow ? Math.min(level, L - 1) : Math.max(level, L + 1);
    }

    /** The speed now, or at the shot since the last sample; after a gun switch on the old scale (the speed lags a tick). */
    private readSample(subject: CSPlayerPawn, top: number | null, gun: string | null, tick: number, fresh: boolean):
        { sample: StrafeSample, shot: boolean, hit: boolean } {
        const shot = this.pendingShot;
        this.pendingShot = null;
        const speed = shot ? shot.speed : StrafeGraph.speedOf(subject);
        const onGround = shot ? shot.onGround : subject.GetGroundEntity() !== undefined;
        const landing = shot ? shot.landing : StrafeGraph.isLanding(gun, this.landedAt, tick);
        const scale = StrafeGraph.scaleOf(top, gun);
        const drawScale = fresh ? scale : this.prevScale ?? scale;
        this.prevScale = scale;
        const slow = StrafeGraph.isSlow(speed, drawScale);
        const level = StrafeGraph.levelOf(speed, drawScale, slow);
        const limited = top !== null;
        const accurate = (slow || !limited) && onGround && !landing;
        return { sample: { speed, level, limited, accurate, onGround }, shot: shot !== null, hit: shot?.hit ?? false };
    }

    /** Where a chunk slot is while `chunk` is drawn: 0 the oldest (left) ... DRAWN_AT the one drawn, then waiting, then leapt. */
    private static positionOf(slot: number, chunk: number): number {
        return MathUtil.wrapIndex(slot - chunk + StrafeGraph.DRAWN_AT, StrafeGraph.CHUNKS);
    }

    /** The line starts again at the next chunk; the others stay hidden until drawn over (an old line, undrawn columns). */
    private startOver(layout: HudLayout, sample: number) {
        const chunk = this.lastChunk + 1;
        this.base = sample - chunk * StrafeGraph.CHUNK;
        for (let slot = 0; slot < StrafeGraph.CHUNKS; slot++) {
            if (slot !== chunk % StrafeGraph.CHUNKS) this.setStale(layout, slot, true);
        }
        this.drawnLevel = null;
        this.columnShot = null;
        this.columnJump = null;
        this.recent.length = 0;
        this.stillSamples = 0;
        this.paused = false;
    }

    /** A new chunk is drawn: every chunk moves one place left, the oldest to the last place (hidden there, then drawn over). */
    private step(layout: HudLayout, chunk: number) {
        for (let slot = 0; slot < StrafeGraph.CHUNKS; slot++) {
            const at = StrafeGraph.positionOf(slot, chunk);
            const id = `pu_sg_${slot}`;
            this.setVariant(layout, id, "at", `PuStrafeGraph__Chunk--at${at}`, `PuStrafeGraph__Chunk--at${StrafeGraph.positionOf(slot, 0)}`);
            if (at === StrafeGraph.CHUNKS - 1) this.clearChunk(layout, slot);
            else if (at === StrafeGraph.DRAWN_AT) this.setStale(layout, slot, false);
        }
    }

    private setStale(layout: HudLayout, slot: number, on: boolean) {
        this.setFlag(layout, `pu_sg_${slot}`, "Stale", on);
        this.stale[slot] = on;
    }

    /** A chunk that leapt to the last place: its marks go (its columns are drawn over before they come into view). */
    private clearChunk(layout: HudLayout, slot: number) {
        for (let i = 0; i < this.marksUsed[slot]; i++) this.setVariant(layout, `pu_sg_${slot}_m${i}`, "kind", "");
        this.marksUsed[slot] = 0;
        if (this.jumpUsed[slot]) {
            this.setFlag(layout, `pu_sg_${slot}_j`, "On", false);
            this.setVariant(layout, `pu_sg_${slot}_j`, "hop", "");
        }
        this.jumpUsed[slot] = false;
    }

    /** Graph sample `n` (events null: a missed one again). The last tick of a column draws it. */
    private drawSample(layout: HudLayout, n: number, s: StrafeSample, events: StrafeEvents | null) {
        const chunk = Math.floor(n / StrafeGraph.CHUNK);
        const slot = chunk % StrafeGraph.CHUNKS;
        if (chunk !== this.lastChunk) this.step(layout, chunk);
        this.lastChunk = chunk;
        if (events?.shot && s.limited) this.columnShot = { sample: s, hit: events.hit };
        if (events && events.jump !== null) this.columnJump = events.jump;
        const tick = n % StrafeGraph.CHUNK;
        const isColumnFull = (tick + 1) % this.version.columnTicks === 0;
        this.recent.push(isColumnFull ? { ...s, level: this.drawColumn(layout, slot, tick, s) } : s);
        if (this.recent.length > StrafeGraph.VIEW + this.version.lag) this.recent.shift();
    }

    /** The column that ends at `tick` of its chunk: its height change, SLOPE at most, and its marks; returns the height reached. */
    private drawColumn(layout: HudLayout, slot: number, tick: number, last: StrafeSample): number {
        const { columnTicks } = this.version;
        const shot = this.columnShot;
        const s = shot?.sample ?? last;      // the line runs through the shot's mark
        const from = this.drawnLevel ?? s.level;
        if (tick < columnTicks) this.setFlags(layout, `pu_sg_${slot}_r`, "PuGraphLevel--b", MathUtil.grayCode(from));
        const change = MathUtil.clamp(s.level - from, -StrafeGraph.SLOPE, StrafeGraph.SLOPE);
        const level = from + change;
        const col = Math.floor(tick / columnTicks);
        this.setFlags(layout, `pu_sg_${slot}_${col}`, `PuGraphSlope${col}--b`, StrafeGraph.SLOPE_CODES[change + StrafeGraph.SLOPE]);
        if (shot) this.addMark(layout, slot, tick, level, s.accurate, shot.hit);
        if (this.columnJump !== null) this.addJump(layout, slot, tick, this.columnJump);
        this.columnShot = null;
        this.columnJump = null;
        this.drawnLevel = level;
        return level;
    }

    /** Where a mark at a tick goes: its chunk, or in its first SPILL ticks the older one (x: CHUNK ticks further). */
    private markPlace(slot: number, tick: number): { into: number, x: number } {
        const older = (slot + StrafeGraph.CHUNKS - 1) % StrafeGraph.CHUNKS;
        const spill = tick < StrafeGraph.SPILL && !this.stale[older];
        return spill ? { into: older, x: tick + StrafeGraph.CHUNK } : { into: slot, x: tick };
    }

    /** A shot's mark on the line: an accurate one that hit a player is a + (Mark--hit). */
    private addMark(layout: HudLayout, slot: number, tick: number, level: number, accurate: boolean, hit: boolean) {
        const { into, x } = this.markPlace(slot, tick);
        const i = this.marksUsed[into];
        if (i >= StrafeGraph.MARKS) return;
        this.marksUsed[into] = i + 1;
        const mark = `pu_sg_${into}_m${i}`;
        this.setFlags(layout, mark, "PuGraphX--b", x);
        this.setFlags(layout, mark, "PuGraphLevel--b", MathUtil.grayCode(level));
        this.setVariant(layout, mark, "kind", !accurate ? "PuStrafeGraph__Mark--miss" : hit ? "PuStrafeGraph__Mark--hit" : "PuStrafeGraph__Mark--ok");
    }

    /** A jump's caret under the data (no tint there: no spill), one a chunk; `hop` its class ("" white). */
    private addJump(layout: HudLayout, slot: number, tick: number, hop: string) {
        if (this.jumpUsed[slot]) return;
        this.jumpUsed[slot] = true;
        this.setFlags(layout, `pu_sg_${slot}_j`, "PuGraphX--b", tick);
        this.setVariant(layout, `pu_sg_${slot}_j`, "hop", hop);
        this.setFlag(layout, `pu_sg_${slot}_j`, "On", true);
    }

    /** The gun in hand: whether it has a limit, the lines' numbers, the footsteps' line and the icon. */
    private drawGun(layout: HudLayout, top: number | null, gun: string | null) {
        const scale = StrafeGraph.scaleOf(top, gun);
        this.setFlag(layout, StrafeGraph.ROOT_PANEL, "NoLimit", top === null);
        this.setText(layout, StrafeGraph.ROOT_PANEL, "sg_limit", String(Math.round(scale * StrafeGraph.ACCURATE_SHARE)));
        this.setText(layout, StrafeGraph.ROOT_PANEL, "sg_top", String(Math.round(scale)));
        const steps = Math.round(StrafeGraph.heightOf(StrafeGraph.STEP_SPEED, scale));
        this.setFlags(layout, StrafeGraph.STEPS_PANEL, "PuGraphLevel--b", MathUtil.grayCode(steps));
        this.setFlag(layout, StrafeGraph.STEPS_PANEL, "Crowded", Math.abs(steps - StrafeGraph.TOP_LEVEL) <= StrafeGraph.CROWDED_LEVELS);
        this.setFlag(layout, StrafeGraph.STEPS_PANEL, "Hidden", !SETTINGS.strafe_graph_footsteps.value);
        this.setFlags(layout, StrafeGraph.GUN_PANEL, "PuGraphGun--b", gun ? StrafeGraph.GUN_CODES.get(TextUtil.weaponIconClass(gun)) ?? 0 : 0);
    }

    /** The bar, number and state of the sample the line's visible end heads for; the top speed in view (its height's colour), the perfs. */
    private drawReadout(layout: HudLayout) {
        const S = StrafeGraph;
        const end = this.recent.length - 1 - Math.min(this.recent.length - 1, this.version.lag - S.READOUT_EVERY);
        const s = this.recent[end];
        this.setFlags(layout, S.BAR_PANEL, "PuGraphLevel--b", MathUtil.grayCode(s.level));
        this.setText(layout, S.ROOT_PANEL, "sg_speed", String(Math.round(s.speed)));
        this.setFlag(layout, S.ROOT_PANEL, "Inaccurate", !s.accurate);
        let max = s;
        for (let i = Math.max(0, end - S.VIEW + 1); i < end; i++) {
            const r = this.recent[i];
            if (r.speed > max.speed || (r.speed === max.speed && r.level > max.level)) max = r;     // equal: the highest drawn (a spike the line lags)
        }
        this.setFlags(layout, S.MAX_PANEL, "PuGraphLevel--b", MathUtil.grayCode(max.level));
        this.setText(layout, S.ROOT_PANEL, "sg_max", String(Math.round(max.speed)));
        this.setText(layout, S.ROOT_PANEL, "sg_perfs", String(this.perfs));
    }

    /** The MOVE box while the graph is placed (in the graph's layout). */
    private drawBox(layout: HudLayout, moving: boolean) {
        this.setFlag(layout, StrafeGraph.DRAWN_BOX_PANEL, "On", moving);
        this.setFlag(layout, StrafeGraph.DRAWN_BOX_PANEL, "Selected", moving && overlayMover.isCarrying);
        this.setText(layout, StrafeGraph.DRAWN_BOX_PANEL, "move_pos", moving ? overlayMover.label() : "");
    }

    /** The MOVE box's click target, at the graph's place while it is placed (else nothing is sent, but the step back). */
    private drawHitBox(main: HudLayout, moving: boolean) {
        if (!moving && !this.boxShown) return;
        this.boxShown = moving;
        const H = hudLayouts;
        H.setCachedHostOverride(main, StrafeGraph.MOVER_PANEL, "Hidden", moving ? false : null);
        H.setCachedHostClass(main, StrafeGraph.BOX_PANEL, "On", moving);
        if (!moving) return;
        const [x, y] = overlayMover.positionOf("strafe_graph_x", "strafe_graph_y");
        H.setCachedHostClass(main, StrafeGraph.MOVER_PANEL, "ToolbarPlace", SETTINGS.strafe_graph_share_toolbar.value);
        StrafeGraph.drawOffset(x, y, StrafeGraph.MOVER_PANEL, `${StrafeGraph.MOVER_PANEL}_shift_`, (id, cls, on) => H.setCachedHostClass(main, id, cls, on));
    }

    /** The place (ToolbarPlace), whether anything covers the graph (Uncovered) and, only the host's, the offset. */
    private drawPlacement(layout: HudLayout, moving: boolean) {
        this.setFlag(layout, StrafeGraph.ROOT_PANEL, "ToolbarPlace", SETTINGS.strafe_graph_share_toolbar.value);
        this.setFlag(layout, StrafeGraph.ROOT_PANEL, "Uncovered", moving || !this.isCovered());
        if (!this.isHosts) return;
        const [x, y] = overlayMover.positionOf("strafe_graph_x", "strafe_graph_y");
        StrafeGraph.drawOffset(x, y, StrafeGraph.ROOT_PANEL, "pu_sg_shift_", (id, cls, on) => this.setFlag(layout, id, cls, on));
    }

    /** A window is open over it, or a menu in its place. Of these, the other players only have the weapon menu. */
    private isCovered(): boolean {
        if (weapons.isMenuOpen(this.slot)) return true;
        if (!this.isHosts) return false;
        const x = SETTINGS.strafe_graph_x.value, y = SETTINGS.strafe_graph_y.value;
        const menuThere = x === 0 && y === 0
            && (Menus.isOpen("teleport") || Menus.isAnyOpen("lineupAndHistory") || Menus.isAnyOpen("replay"));
        const underToolbar = SETTINGS.strafe_graph_share_toolbar.value && toolbar.isOpen && StrafeGraph.overlapsToolbar(x, y);
        return Menus.isOpen("settings") || menuThere || underToolbar;
    }

    /** An offset as classes: its sign on `root` (NegX / NegY), its bits (X / Y) on the whole-screen panels `${shiftPrefix}<bit>`. */
    private static drawOffset(x: number, y: number, root: string, shiftPrefix: string, set: (panelId: string, cls: string, on: boolean) => void) {
        set(root, "NegX", x < 0);
        set(root, "NegY", y < 0);
        for (let bit = 0; bit < StrafeGraph.SHIFT_BITS; bit++) {
            set(`${shiftPrefix}${bit}`, "X", ((Math.abs(x) >> bit) & 1) === 1);
            set(`${shiftPrefix}${bit}`, "Y", ((Math.abs(y) >> bit) & 1) === 1);
        }
    }

    /** Whether the graph in the toolbar's place, offset by x / y (y down), overlaps the toolbar with its help line. */
    private static overlapsToolbar(x: number, y: number): boolean {
        const S = StrafeGraph;
        const bottom = S.TOOLBAR_BOTTOM - y;
        return Math.abs(x) < (S.GRAPH_W + S.TOOLBAR_W) / 2 && bottom < S.TOOLBAR_TOP && bottom + S.GRAPH_H > S.TOOLBAR_BOTTOM;
    }

    // Everything goes to the graph's player only: what was sent to everybody cost the others fps, though they don't see it.

    /** `cls` as the panel's class of `group` ("" none): only a class other than the XML's (`xmlCls`) is held. */
    private setVariant(layout: HudLayout, panelId: string, group: string, cls: string, xmlCls = "") {
        const key = `${panelId}|${group}`;
        const old = (this.sent.get(key) as string | undefined) ?? xmlCls;
        if (old === cls) return;
        if (old) {
            if (old === xmlCls) layout.SetHasClassForPlayer(this.slot, panelId, old, false);
            else layout.SetHasClassForPlayer(this.slot, panelId, old);
        }
        if (cls) {
            if (cls === xmlCls) layout.SetHasClassForPlayer(this.slot, panelId, cls);
            else layout.SetHasClassForPlayer(this.slot, panelId, cls, true);
        }
        this.sent.set(key, cls);
    }

    /** A number as the flags `${prefix}0..` on a panel: only the ones that differ from what was sent (off: reverted). */
    private setFlags(layout: HudLayout, panelId: string, prefix: string, code: number) {
        const key = `${panelId}|${prefix}`;
        const old = (this.sent.get(key) as number | undefined) ?? 0;
        for (let bit = 0, diff = old ^ code; diff; bit++, diff >>= 1) {
            if (!(diff & 1)) continue;
            if ((code >> bit) & 1) layout.SetHasClassForPlayer(this.slot, panelId, `${prefix}${bit}`, true);
            else layout.SetHasClassForPlayer(this.slot, panelId, `${prefix}${bit}`);
        }
        this.sent.set(key, code);
    }

    /** A class the XML doesn't have: set, or reverted. */
    private setFlag(layout: HudLayout, panelId: string, cls: string, on: boolean) {
        const key = `${panelId}.${cls}`;
        if ((this.sent.get(key) ?? false) === on) return;
        if (on) layout.SetHasClassForPlayer(this.slot, panelId, cls, true);
        else layout.SetHasClassForPlayer(this.slot, panelId, cls);
        this.sent.set(key, on);
    }

    /** A text (a new layout's are empty). */
    private setText(layout: HudLayout, panelId: string, varName: string, text: string) {
        const key = `${panelId}:${varName}`;
        if ((this.sent.get(key) ?? "") === text) return;
        layout.SetDialogVariableStringForPlayer(this.slot, panelId, varName, text);
        this.sent.set(key, text);
    }
}

/**
 * strafe_graph: a graph for everybody but the bots, of the player's own speed or, while it spectates, the watched player's. The
 * settings are the host's for everybody; only the place (strafe_graph_x / _y) is just the host's own graph's.
 */
class StrafeGraphs {
    /** By player slot. */
    private readonly graphs = new Map<number, StrafeGraph>();

    /** Once per tick, not during a lineup scan (the gap after it starts the lines over). */
    update() {
        const viewers = new Map(players.getValidPlayers().filter(c => !c.IsBot()).map(c => [c.GetPlayerSlot(), c]));
        for (const slot of viewers.keys()) if (!this.graphs.has(slot)) this.graphs.set(slot, new StrafeGraph(slot));
        for (const [slot, graph] of this.graphs) {
            const viewer = viewers.get(slot);
            if (viewer) graph.update(StrafeGraphs.findSubject(viewer));
            else if (graph.removeLayout()) this.graphs.delete(slot);
        }
    }

    /** The viewer's pawn, or while it spectates the pawn it watches (none while it joins or comes back). */
    private static findSubject(viewer: CSPlayerController): CSPlayerPawn | null {
        const slot = viewer.GetPlayerSlot();
        if (spectator.isSpectating(slot)) return spectator.getWatched().find(w => w.slot === slot)?.pawn ?? null;
        const pawn = viewer.GetPlayerPawn();
        return players.isValidEnt(pawn) && pawn.IsAlive() ? pawn : null;
    }

    forEach(call: (graph: StrafeGraph) => void) { this.graphs.forEach(graph => call(graph)); }

    /** A lineup scan starts, or shutdown. */
    removeLayouts() { this.forEach(graph => graph.removeLayout()); }
}

/** Where a shot hit. */
/** The hits that get a dot. */
type Shot = { hits: Vec3[], accurate: boolean, onPlayer: boolean };
type Rgb = readonly [r: number, g: number, b: number];

/**
 * A glowing dot in the world: everybody sees it, also through walls. It is the game's player ping effect with another picture, so it
 * needs no files of our own. The game draws that effect with one picture at a time: all dots have to use the same.
 */
class ImpactDot {
    private static readonly EFFECT = "particles/overhead_icon_fx/player_ping_flash_outline.vpcf";
    private static readonly PICTURE = "materials/particle/particle_flares/particle_flare_001.vtex";
    /** Loaded for everybody at the map start: the effect, and one that brings PICTURE along. */
    static readonly RESOURCES: readonly string[] = [ImpactDot.EFFECT, "particles/ambient_fx/aircraft_navgreen.vpcf"];
    /** The effect draws it this far above its entity (u). */
    private static readonly ABOVE = 9;
    /** It starts 2 ticks after its move (START_DELAY, s): by then the players' games know its new place. */
    private static readonly START_TICKS = 2;
    private static readonly START_DELAY = 0.03;
    private static readonly TICKS_PER_SECOND = 64;
    private static readonly MIN_TICKS_BETWEEN = 4.5;
    private static made = 0;
    private readonly name = `pu_impact_${ImpactDot.made++}`;
    /** Looked up again when it is gone. */
    private entity: Entity | undefined;
    /** null: it is off. */
    private color: Rgb | null = null;
    private brightness = 0;
    private fullTicksLeft = 0;
    private fadeTicks = 0;

    /** None while it is on its way (ent_create), and after a new round. */
    find(): Entity | undefined {
        if (!players.isValidEnt(this.entity)) this.entity = EntityUtil.findByName(this.name);
        return this.entity;
    }

    create() {
        this.color = null;
        Console.ServerCommand(`ent_create env_particle_glow { targetname "${this.name}" effect_name "${ImpactDot.EFFECT}" effect_textureOverride "${ImpactDot.PICTURE}" start_active 0 }`);
    }

    show({ x, y, z }: Vec3, color: Rgb) {
        const entity = this.find();
        if (!entity) return;
        this.stop();
        entity.Teleport({ position: { x, y, z: z - ImpactDot.ABOVE } });
        this.color = color;
        this.brightness = 1;
        this.fullTicksLeft = ImpactDot.START_TICKS + SETTINGS.impact_stay.value * ImpactDot.TICKS_PER_SECOND;
        this.fadeTicks = SETTINGS.impact_fade.value * ImpactDot.TICKS_PER_SECOND;
        this.sendColor(color, ImpactDot.START_DELAY);
        this.send("Start", undefined, ImpactDot.START_DELAY);
    }

    /** So many a player needs: with the fastest guns, a bullet hits every MIN_TICKS_BETWEEN ticks while the older dots still fade out. */
    static countNeeded(): number {
        const busyTicks = ImpactDot.START_TICKS + SETTINGS.impact_trail.value * ImpactDot.TICKS_PER_SECOND + 1;
        return 1 + Math.ceil(busyTicks / ImpactDot.MIN_TICKS_BETWEEN);
    }

    /** The next bullet has hit: it fades out from when that one's dot is there. */
    giveWay() {
        this.fullTicksLeft = Math.min(this.fullTicksLeft, ImpactDot.START_TICKS);
        this.fadeTicks = SETTINGS.impact_trail.value * ImpactDot.TICKS_PER_SECOND;
    }

    /** Once per tick. */
    update() {
        if (!this.color) return;
        if (this.fullTicksLeft >= 1) {
            this.fullTicksLeft--;
            return;
        }
        this.brightness -= 1 / this.fadeTicks;
        if (this.brightness > 0.01) this.sendColor(this.color);
        else this.stop();
    }

    remove() { this.send("Kill"); }

    private stop() {
        if (this.color) this.send("DestroyImmediately");
        this.color = null;
    }

    /** The effect only adds light: a darker dot is a fainter one. */
    private sendColor(color: Rgb, delay?: number) { this.send("SetControlPoint", `1: ${color.map(c => Math.round(c * this.brightness)).join(" ")}`, delay); }

    private send(input: string, value?: string, delay?: number) { EntityUtil.fireByName(this.name, input, { value, delay }); }
}

/**
 * A player's or bot's dots, where its bullets hit: green for an accurate shot, red for an inaccurate one. The last one stays
 * (impact_stay), then it fades out (impact_fade). When the next bullet hits first, it fades out from there on, over impact_trail.
 */
class PlayerImpacts {
    private static readonly GREEN: Rgb = [12, 255, 30];
    private static readonly RED: Rgb = [255, 18, 18];
    /** The effects are looked up this often: a new round removes them. Sooner when their number changes, but not before they are there. */
    private static readonly LOOKUP_SECONDS = 1;
    private static readonly RESIZE_SECONDS = 0.1;
    /** impact_mode ALL: enough dots for this many hits a shot (walls), one after the other; or for all pellets of a shotgun's. */
    private static readonly HITS_PER_SHOT = 4;
    /** They take turns, the last shot's first. */
    private readonly dots: ImpactDot[] = [];
    private lookedUpAt = -Infinity;
    /** The shot since the last tick. */
    private shot: Shot | null = null;
    /** The tick of the last landing (null: none seen). */
    private landedAt: number | null = null;

    /** Double brightness: two dots in the same place, their light adds up. */
    private static dotsPerHit(): number { return SETTINGS.impact_double_brightness.value ? 2 : 1; }
    private static mode() { return IMPACT_MODES[SETTINGS.impact_mode.value]; }

    private static countNeeded(): number {
        const hits = PlayerImpacts.mode() === "ALL" ? PlayerImpacts.HITS_PER_SHOT : 1;
        return PlayerImpacts.dotsPerHit() * hits * ImpactDot.countNeeded();
    }

    /** Time to look the effects up again. */
    isDue(): boolean {
        const seconds = this.dots.length === PlayerImpacts.countNeeded() ? PlayerImpacts.LOOKUP_SECONDS : PlayerImpacts.RESIZE_SECONDS;
        return Instance.GetGameTime() - this.lookedUpAt >= seconds;
    }

    /** Makes the missing effects and removes those too many. */
    lookUp() {
        const count = PlayerImpacts.countNeeded();
        this.lookedUpAt = Instance.GetGameTime();
        for (const dot of this.dots.splice(count)) dot.remove();
        while (this.dots.length < count) this.dots.push(new ImpactDot());
        for (const dot of this.dots) if (!dot.find()) dot.create();
    }

    /** Once per tick. */
    update() {
        if (this.shot) {
            const { hits, accurate } = this.shot, perHit = PlayerImpacts.dotsPerHit();
            for (const dot of this.dots) dot.giveWay();
            for (const hit of hits.slice(0, this.dots.length / perHit)) {
                const next = this.dots.splice(-perHit);
                for (const dot of next) dot.show(hit, accurate ? PlayerImpacts.GREEN : PlayerImpacts.RED);
                this.dots.unshift(...next);
            }
            this.shot = null;
        }
        for (const dot of this.dots) dot.update();
    }

    remove() { for (const dot of this.dots) dot.remove(); }

    /** A shot can have several (through a wall, a shotgun), in this order. FIRST: the first one, or the first on a player. */
    onBulletImpact(shooter: CSPlayerPawn, weapon: CSWeaponBase, position: Vec3, onPlayer: boolean) {
        const { shot } = this, mode = PlayerImpacts.mode();
        if (!shot) {
            const accurate = StrafeGraph.rateShot(shooter, weapon, this.landedAt);
            if (accurate !== null) this.shot = { hits: [position], accurate, onPlayer };
        } else if (mode === "ALL") {
            shot.hits.push(position);
        } else if (mode === "LAST" || (onPlayer && !shot.onPlayer)) {
            this.shot = { ...shot, hits: [position], onPlayer };
        }
    }

    onPlayerLand() { this.landedAt = StrafeGraph.tickNow(); }
}

/** show_impacts: the dots of every player and bot. They are in the world: everybody sees everybody's. */
class Impacts {
    /** By player slot. */
    private readonly shooters = new Map<number, PlayerImpacts>();

    /** Once per tick, not during a lineup scan. EXPORT TO CSAFAP's photos have none. */
    update() {
        const isOn = SETTINGS.show_impacts.value && hudLayouts.getLayout() !== null && !hudLayouts.photoHidden;
        const slots = isOn ? players.getValidPlayers().map(c => c.GetPlayerSlot()) : [];
        for (const slot of slots) if (!this.shooters.has(slot)) this.shooters.set(slot, new PlayerImpacts());
        for (const [slot, shooter] of this.shooters) {
            if (slots.includes(slot)) continue;
            shooter.remove();
            this.shooters.delete(slot);
        }
        // One a tick: the console drops commands when everybody's effects are made at once.
        [...this.shooters.values()].find(shooter => shooter.isDue())?.lookUp();
        for (const shooter of this.shooters.values()) shooter.update();
    }

    onBulletImpact(weapon: CSWeaponBase, position: Vec3, hitEntity: Entity | undefined) {
        const pawn = weapon.GetOwner();
        if (pawn) this.shooters.get(players.getPawnSlot(pawn))?.onBulletImpact(pawn, weapon, position, players.isPawn(hitEntity));
    }

    onPlayerLand(pawn: CSPlayerPawn) { this.shooters.get(players.getPawnSlot(pawn))?.onPlayerLand(); }

    /** A lineup scan starts, or shutdown. */
    clear() {
        for (const shooter of this.shooters.values()) shooter.remove();
        this.shooters.clear();
    }
}

/** What a player carries (see Weapons.loadoutOf): kept over a respawn by spectating and by the team switch. */
type Loadout = {
    /** Rifle, pistol and grenades, by weapon name. */
    weapons: string[],
    /** The knife's exact subclass (the host's custom knife), or null. */
    knife: string | null,
    /** The gear slot in hand. */
    active: CSGearSlot | undefined,
    health: number, armor: number, helmet: boolean, defuser: boolean,
};
type SpectatePhase = "joining" | "watching" | "returning";
type SpectateSession = {
    viewer: CSPlayerController,
    /** Who the view starts on: the [TAB] target, the host for a banished player; null = whoever the observer already watches. */
    target: CSPlayerController | null,
    /**
     * Team menu and banish: the player was put into the spectators rather than asking to watch someone, so when the target
     * can't be watched the view falls back to any living player, and with nobody to watch it stays a spectator (a [TAB]
     * session goes back to play instead).
     */
    staysSpectator: boolean,
    /** Who hears that joining failed: the viewer, for a banish the host. */
    reportTo: number,
    /** The pawn the player had: joining the spectators leaves it behind in the level. */
    body: CSPlayerPawn,
    bodyHidden: boolean,
    phase: SpectatePhase,
    /** Game time the phase began. */
    since: number,
    /** While returning: the viewer's new pawn was seen alive on its team on the tick before. */
    pawnSeen: boolean,
    /** Ticks in which a mode other than IN_EYE is still taken for "not applied yet". */
    graceTicks: number,
    /** The last player pawn the view was on (the dead body does not count): the next one is picked after it. */
    lastTarget: Entity | undefined,
    /** Which way the player cycles through the others: +1 up the slot numbers, -1 down. */
    direction: 1 | -1,
    /** Jumps over the dead body in a row, without a normal view in between (a loop breaker). */
    bodyJumps: number,
    /** The team class last put on the hint line (the color of its side lines). */
    hintTeam: number,
    team: PlayableTeam,
    /** Where the viewer stood and what it carried: joining the spectators removes the pawn, the respawn starts from scratch. */
    saved: TeleportEntry,
    /** The viewer was noclipping: it is again when it is back (the respawn ends noclip). */
    noclip: boolean,
    /** null: unknown (the player switched itself and its pawn had nothing left), so the respawn loadout is kept. */
    kit: Loadout | null,
    /** The host's toolbar as it was when the spectate hid it (category, button and focused row); null: it was closed. */
    reopenToolbar: ToolbarSelection | null,
    hintTicks: number,
};

/**
 * [TAB] at a player or bot (within MAX_DISTANCE), `spectate`, banish or the team menu: the viewer joins the spectators
 * watching it in first person, its old pawn parked out of sight. Leaving (SPACE, spectate_stop, picking a team) rejoins
 * the old team and puts the player back on its spot with its loadout. Per player slot; the host's toolbar is hidden meanwhile.
 */
class Spectator {
    /** How close the target must be (also decides when the hint under the target text shows). */
    static readonly MAX_DISTANCE = 2500;
    /** Where the old pawn waits, far outside the map. */
    static readonly PARK_POSITION: Vec3 = { x: 50000, y: 50000, z: -50000 };
    private static readonly ZERO: Vec3 = { x: 0, y: 0, z: 0 };
    /** The observer view may take a while after the team change: given up after this long. */
    private static readonly JOIN_TIMEOUT_SECONDS = 1.5;
    private static readonly RETURN_TIMEOUT_SECONDS = 5;
    /** Ticks to wait at most, after a player's death, for the game to move it to the spectators it picked in the team menu. */
    private static readonly SPECTATOR_WAIT_TICKS = 128;
    /** Jumps over the viewer's body in a row (no normal view between) before the session gives up. */
    private static readonly MAX_BODY_JUMPS = 4;
    private static readonly HINT_RESYNC_TICKS = 64;
    private static readonly HINT_PANEL = "pu_hint";
    /** Blurred, dotted background behind the hint text (a separate panel, like the game's own blurred panels). */
    private static readonly HINT_BG_PANEL = "pu_hint_background";
    /** Replaces the game's own spectator hint line at the bottom of the screen. */
    private static readonly HINT_TEXT = "[SPACE] Return to Play    ·    [MOUSE1] Next    ·    [MOUSE2] Previous    ·    [X] Names     ·    [CTRL] Map    ·    [H] Loadout";

    private sessions = new Map<number, SpectateSession>();

    /** True from the request until the viewer is back (or the attempt was given up). */
    isSpectating(slot: number): boolean { return this.sessions.has(slot); }

    hasSessions(): boolean { return this.sessions.size > 0; }

    /** The pawn each player is looking at right now (only players that are watching): the keypress overlay shows that pawn's keys. */
    getWatched(): { slot: number, pawn: CSPlayerPawn }[] {
        const out: { slot: number, pawn: CSPlayerPawn }[] = [];
        for (const [slot, s] of this.sessions) {
            if (s.phase !== "watching" || !s.lastTarget) continue;
            const watched = players.getValidPlayers().find(c => c.GetPlayerPawn() === s.lastTarget)?.GetPlayerPawn();
            if (players.isValidEnt(watched) && watched.IsAlive()) out.push({ slot, pawn: watched });
        }
        return out;
    }

    /** Once per tick. */
    update(now: number) {
        for (const [slot, session] of [...this.sessions]) this.tickSession(slot, session, now);
        this.startRequestedSessions(now);
    }

    onDisconnect(slot: number) {
        const own = this.sessions.get(slot);
        if (own) this.finish(slot, own, "viewer-disconnected");
    }

    /** Everybody goes back (script shutdown, `spectate_stop`). */
    stopAll(reason: string) {
        for (const slot of [...this.sessions.keys()]) this.leave(slot, reason);
    }

    // ---- starting -------------------------------------------------------------------------
    private startRequestedSessions(now: number) {
        if (!SETTINGS.tab_spectate.value) return;
        for (const controller of players.getValidPlayers()) {
            if (controller.IsBot() || this.sessions.has(controller.GetPlayerSlot())) continue;
            const pawn = controller.GetPlayerPawn();
            if (!players.isValidEnt(pawn) || !pawn.IsAlive()) continue;
            if (!pawn.WasInputJustPressed(CSInputs.SHOW_SCORES)) continue;
            // SHOW_SCORES is also the scoreboard key: without a target in reach it is not a request, so nothing is reported.
            const target = bots.findAimedPlayer(pawn, Spectator.MAX_DISTANCE);
            if (target && target !== controller) this.tryStart(controller, pawn, target, false, now);
        }
    }

    /** Banish: the player goes to the spectators watching `watch` (the host), and stays there even if nobody can be watched. */
    banish(viewer: CSPlayerController, watch: CSPlayerController): boolean {
        const pawn = viewer.GetPlayerPawn();
        if (!players.isValidEnt(pawn) || !pawn.IsAlive() || this.sessions.has(viewer.GetPlayerSlot())) return false;
        return this.tryStart(viewer, pawn, watch, true, Instance.GetGameTime(), HOST_SLOT);
    }

    /**
     * The `spectate` command and `.spectate` in the chat (they work with tab_spectate off too): the player spectates `name`,
     * or without a name the player or bot in its crosshair within reach. While it spectates, the same leaves again.
     */
    request(viewer: CSPlayerController, name?: string) {
        const slot = viewer.GetPlayerSlot();
        if (this.sessions.has(slot)) { this.leave(slot, "command"); return; }
        const pawn = viewer.GetPlayerPawn();
        if (!players.isValidEnt(pawn) || !pawn.IsAlive()) { Feedback.toPlayer(slot, "Can't spectate: you are not alive.", "error"); return; }
        const target = name ? players.findPlayerByName(name) : bots.findAimedPlayer(pawn, Spectator.MAX_DISTANCE);
        if (!target || target === viewer) {
            Feedback.toPlayer(slot, name ? `Can't spectate: no player named '${name}'.` : "Can't spectate: aim at a player or bot within reach, or name one.", "error");
            return;
        }
        this.tryStart(viewer, pawn, target, false, Instance.GetGameTime());
    }

    /**
     * Moves a living player to the spectators, watching `target`. `staysSpectator`: see SpectateSession. Returns whether it
     * began. Why it could not begin goes to `reportTo` (the viewer, the host for a banish).
     */
    private tryStart(viewer: CSPlayerController, pawn: CSPlayerPawn, target: CSPlayerController, staysSpectator: boolean, now: number,
                     reportTo = viewer.GetPlayerSlot()): boolean {
        const slot = viewer.GetPlayerSlot();
        const team = viewer.GetTeamNumber();
        const fail = (message: string) => { Feedback.toPlayer(reportTo, message, "error"); return false; };
        const targetPawn = target.GetPlayerPawn();
        if (!players.isValidEnt(targetPawn) || !targetPawn.IsAlive()) return fail("Can't spectate: target is dead.");
        if (!players.isPlayableTeam(team)) return fail("Can't spectate: join a team first.");
        // Everybody who is about to be recorded is frozen in place, so nobody may leave their body now.
        if (Menus.isActive("recordCountdown")) return fail("Can't spectate during the record countdown.");
        // Only the host has menus; they must be closed (the toolbar is closed by the spectate itself).
        if (slot === HOST_SLOT && Menus.isBlocked("spectateEnter")) return fail("Can't spectate: close the menu first.");

        // A replay countdown keeps running while spectating; its freeze (the body is parented to the world) must not follow the body.
        if (slot === HOST_SLOT && Menus.isActive("countdown")) players.toggleFreeze(false, [pawn]);
        // Registered before the team change, so every way out below goes through finish().
        this.beginSession(viewer, pawn, target, staysSpectator, team, positions.pawnToTeleportEntry(pawn), weapons.loadoutOf(pawn), now, reportTo);
        ConsoleUtil.debug(`[spectate] ${viewer.GetPlayerName()} -> ${target.GetPlayerName()}: joining the spectators (team ${team})`);
        // The switch kills the pawn, and the death sound and animation belong to the place it dies at: it is moved out of
        // earshot and sight first. (The position to come back to was saved above.)
        pawn.Teleport({ position: Spectator.PARK_POSITION, velocity: Spectator.ZERO });
        viewer.JoinTeam(TEAM_SPECTATOR);
        return true;
    }

    /**
     * A player who joins the spectators through the team menu gets a session too. The game kills the pawn first and moves the
     * player later (the team event isn't reliable), so a human on the spectators shortly after dying has joined them. Spot from
     * the state history, loadout from the last tick alive (the body is stripped before the death is reported).
     */
    onPlayerKill(body: CSPlayerPawn) {
        const viewer = body.GetOriginalPlayerController();
        const oldTeam = body.GetTeamNumber();
        if (!players.isValidEnt(viewer) || viewer.IsBot() || !players.isPlayableTeam(oldTeam)) return;
        const slot = viewer.GetPlayerSlot();
        // The script's own team changes ([TAB], banish) already belong to a session.
        if (this.sessions.has(slot)) return;
        const last = players.stateHistoryOf(slot).at(-1);
        const saved = last ? positions.stateToTeleportEntry(last) : positions.pawnToTeleportEntry(body);
        const kit = weapons.lastLoadoutOf(slot);
        // An ordinary death ends with the respawn instead.
        const moved = () => !viewer.IsValid() || viewer.GetTeamNumber() !== oldTeam || body.IsAlive();
        scheduler.waitUntil(moved, Spectator.SPECTATOR_WAIT_TICKS).then(() => {
            if (!viewer.IsValid() || this.sessions.has(slot) || viewer.GetTeamNumber() !== TEAM_SPECTATOR) return;
            ConsoleUtil.debug(`[spectate] ${viewer.GetPlayerName()}: joined the spectators itself (team ${oldTeam})`);
            this.beginSession(viewer, body, null, true, oldTeam, saved, kit, Instance.GetGameTime());
        });
    }

    /** Registers a session for a viewer that is joining (or has just joined) the spectators. */
    private beginSession(viewer: CSPlayerController, body: CSPlayerPawn, target: CSPlayerController | null, staysSpectator: boolean,
                         team: PlayableTeam, saved: TeleportEntry, kit: Loadout | null, now: number, reportTo = viewer.GetPlayerSlot()) {
        const slot = viewer.GetPlayerSlot();
        const toolbarWasOpen = slot === HOST_SLOT && toolbar.hideForMenu();
        const session: SpectateSession = {
            viewer, target, staysSpectator, reportTo,
            body, bodyHidden: false,
            phase: "joining", since: now, pawnSeen: false, graceTicks: 1, lastTarget: undefined, direction: 1, bodyJumps: 0, hintTeam: -1,
            team, saved, kit, noclip: body.IsAlive() && body.IsNoclipping(),
            reopenToolbar: toolbarWasOpen ? toolbar.selection() : null,
            hintTicks: 0,
        };
        this.sessions.set(slot, session);
        hudLayouts.refreshHints();
        glow.update(viewer);
    }

    /** The team change did not happen, so the pawn is still alive: back to where it was taken from. */
    private unpark(s: SpectateSession) {
        if (s.body.IsValid() && s.body.IsAlive()) positions.teleport(s.body, s.saved, false);
    }

    // ---- running --------------------------------------------------------------------------
    private tickSession(slot: number, s: SpectateSession, now: number) {
        if (!s.viewer.IsValid() || !s.viewer.IsConnected()) { this.finish(slot, s, "viewer-left"); return; }
        if (s.phase === "joining") this.tickJoining(slot, s, now);
        else if (s.phase === "watching") this.tickWatching(slot, s, now);
        else this.tickReturning(slot, s, now);
    }

    private tickJoining(slot: number, s: SpectateSession, now: number) {
        const observer = s.viewer.GetObserverPawn();
        if (s.viewer.GetTeamNumber() === TEAM_SPECTATOR) {
            this.hideBody(s);
            const watched = players.isValidEnt(observer) ? this.aim(s, observer) : null;
            if (watched) {
                s.phase = "watching";
                s.since = now;
                this.showHint(slot, s);
                Console.Log(`> Spectating ${watched.GetPlayerController()?.GetPlayerName() ?? "a player"}. Switch the observer mode (SPACE) to leave, or run spectate_stop.`);
                return;
            }
        }
        if (now - s.since <= Spectator.JOIN_TIMEOUT_SECONDS) return;
        if (s.viewer.GetTeamNumber() !== TEAM_SPECTATOR) {
            // Nothing changed for the player: no pawn was lost, so there is nothing to put back.
            Feedback.toPlayer(s.reportTo, "Can't join the spectators.", "error");
            if (s.reportTo === HOST_SLOT) Console.Log("> Check mp_spectators_max and mp_allowspectators.");
            this.unpark(s);
            this.finish(slot, s, "join-refused");
            return;
        }
        // A player who joined the spectators itself stays there when nobody can be watched (only the session ends).
        if (s.staysSpectator) { this.finish(slot, s, "nobody-to-watch"); return; }
        Feedback.toPlayer(s.reportTo, "Can't spectate this target.", "error");
        this.leave(slot, "observe-failed");
    }

    private tickWatching(slot: number, s: SpectateSession, now: number) {
        const team = s.viewer.GetTeamNumber();
        if (team !== TEAM_SPECTATOR) {
            // The player picked a team itself (team menu): nothing to join, only the old spot to go back to.
            if (!players.isPlayableTeam(team)) { this.finish(slot, s, "team-changed"); return; }
            s.team = team;
            this.beginReturn(slot, s, now, false, "team-changed");
            return;
        }
        const observer = s.viewer.GetObserverPawn();
        if (players.isValidEnt(observer) && !this.keepViewing(slot, s, observer)) return;
        // The game's own hint line comes back with a layout reload: say it again now and then.
        if (++s.hintTicks % Spectator.HINT_RESYNC_TICKS === 0) this.showHint(slot, s);
    }

    private tickReturning(slot: number, s: SpectateSession, now: number) {
        const pawn = s.viewer.GetPlayerPawn();
        if (players.isValidEnt(pawn) && pawn.IsAlive() && s.viewer.GetTeamNumber() === s.team) {
            // One tick after it appeared, so the spawn's own setup is done.
            if (!s.pawnSeen) { s.pawnSeen = true; return; }
            this.restore(s, pawn);
            this.finish(slot, s, "restored");
            return;
        }
        s.pawnSeen = false;
        if (now - s.since <= Spectator.RETURN_TIMEOUT_SECONDS) return;
        Feedback.toPlayer(slot, "Not respawned: pick a team to play again.", "error");
        this.finish(slot, s, "respawn-timeout");
    }

    /**
     * Checks what the observer looks at. The dead body of the viewer is no view (it has no first person): the view jumps
     * over it, in the direction the player is cycling. Any other change of the observer mode ends the session.
     * Returns false when it ended.
     */
    private keepViewing(slot: number, s: SpectateSession, observer: CSObserverPawn): boolean {
        // The grace counts ticks, not mode changes: a mode set a tick ago may not read back yet.
        const inGrace = s.graceTicks > 0;
        if (inGrace) s.graceTicks--;

        const watched = observer.GetObserverTarget();
        if (watched && (watched === s.body || watched === s.viewer.GetPlayerPawn())) return this.jumpOverBody(slot, s, observer);
        s.bodyJumps = 0;
        if (watched) this.setHintTeam(slot, s, watched.GetTeamNumber());

        if (observer.GetObserverMode() === CSObserverMode.IN_EYE) {
            if (watched && watched !== s.lastTarget) {
                s.direction = this.directionOfChange(s, s.lastTarget, watched) ?? s.direction;
                s.lastTarget = watched;
            }
            return true;
        }
        if (inGrace) {
            observer.SetObserverMode(CSObserverMode.IN_EYE);
            return true;
        }
        this.leave(slot, "mode-changed");
        return false;
    }

    private jumpOverBody(slot: number, s: SpectateSession, observer: CSObserverPawn): boolean {
        const others = this.livingPawns(s);
        if (others.length === 0 || ++s.bodyJumps > Spectator.MAX_BODY_JUMPS) {
            this.leave(slot, others.length === 0 ? "no-player-left" : "view-loop");
            return false;
        }
        // The body sits at the viewer's own slot in the cycle: next to the last view, up or down, it says which way the player went.
        if (s.bodyJumps === 1) s.direction = this.directionOntoBody(s) ?? s.direction;
        const at = s.lastTarget ? others.findIndex(pawn => pawn === s.lastTarget) : -1;
        const index = at === -1
            ? (s.direction === 1 ? 0 : others.length - 1)
            : (at + s.direction + others.length) % others.length;
        const next = others[index];
        observer.SetObserverTarget(next);
        observer.SetObserverMode(CSObserverMode.IN_EYE);
        s.lastTarget = next;
        s.graceTicks = 1;
        ConsoleUtil.debug(`[spectate] the view was on the dead body: moved ${s.direction === 1 ? "up" : "down"}`);
        return true;
    }

    /** +1 / -1 when the body is right after / before the last view in slot order, else null. */
    private directionOntoBody(s: SpectateSession): 1 | -1 | null {
        if (!s.lastTarget) return null;
        const slotOf = (pawn: CSPlayerPawn) => pawn.GetPlayerController()?.GetPlayerSlot() ?? -1;
        const ring = [...this.livingPawns(s).map(pawn => ({ pawn, slot: slotOf(pawn) })), { pawn: s.body, slot: s.viewer.GetPlayerSlot() }]
            .sort((a, b) => a.slot - b.slot);
        const n = ring.length;
        const i = ring.findIndex(e => e.pawn === s.lastTarget);
        const b = ring.findIndex(e => e.pawn === s.body);
        if (n < 3 || i === -1 || b === -1) return null;
        if ((i + 1) % n === b) return 1;
        if ((b + 1) % n === i) return -1;
        return null;
    }

    /** +1 / -1 when the view went from one living pawn to the next one up / down the slots, else null (unclear). */
    private directionOfChange(s: SpectateSession, from: Entity | undefined, to: Entity): 1 | -1 | null {
        const others = this.livingPawns(s);
        const n = others.length;
        const i = from ? others.findIndex(pawn => pawn === from) : -1;
        const j = others.findIndex(pawn => pawn === to);
        if (n < 3 || i === -1 || j === -1) return null;
        if ((i + 1) % n === j) return 1;
        if ((j + 1) % n === i) return -1;
        return null;
    }

    /** The living players other than the viewer, by slot. */
    private livingPawns(s: SpectateSession): CSPlayerPawn[] {
        return players.getValidPlayers()
            .filter(c => c !== s.viewer)
            .sort((a, b) => a.GetPlayerSlot() - b.GetPlayerSlot())
            .map(c => c.GetPlayerPawn())
            .filter((pawn): pawn is CSPlayerPawn => players.isValidEnt(pawn) && pawn.IsAlive() && pawn !== s.body);
    }

    /**
     * Points the observer view at the target in first person (the start only). A player who joined the spectators itself
     * falls back to whoever its observer already watches, else the first living player. Returns the pawn now watched, or null.
     */
    private aim(s: SpectateSession, observer: CSObserverPawn): CSPlayerPawn | null {
        const current = observer.GetObserverTarget();
        let targetPawn = s.target?.GetPlayerPawn();
        if (s.staysSpectator && !(players.isValidEnt(targetPawn) && targetPawn.IsAlive())) {
            const living = this.livingPawns(s);
            targetPawn = living.find(pawn => pawn === current) ?? living[0];
        }
        if (!players.isValidEnt(targetPawn) || !targetPawn.IsAlive()) return null;
        const accepted = current === targetPawn || observer.SetObserverTarget(targetPawn);
        if (accepted) s.lastTarget = targetPawn;
        if (observer.GetObserverMode() !== CSObserverMode.IN_EYE) observer.SetObserverMode(CSObserverMode.IN_EYE);
        return accepted ? targetPawn : null;
    }

    /**
     * The old pawn stays in the level when its player joins the spectators. It must NOT be removed (the controller still points
     * at it and the game reuses it: removing it crashed on rejoin), so it is parked far away, frozen, until the player rejoins.
     */
    private hideBody(s: SpectateSession) {
        if (s.bodyHidden || !s.body.IsValid()) return;
        s.bodyHidden = true;
        s.body.Teleport({ position: Spectator.PARK_POSITION, velocity: Spectator.ZERO });
        // Teleport first, parent second: a parented entity's position is relative to its parent.
        if (players.isValidEnt(players.worldEntity)) s.body.SetParent(players.worldEntity);
    }

    /** The respawn reuses the pawn, so what was done to it has to be undone first. */
    private showBody(s: SpectateSession) {
        if (!s.bodyHidden) return;
        s.bodyHidden = false;
        if (s.body.IsValid()) s.body.SetParent(undefined);
    }

    // ---- leaving --------------------------------------------------------------------------
    leave(slot: number, reason: string) {
        const s = this.sessions.get(slot);
        if (!s || s.phase === "returning") return;
        this.beginReturn(slot, s, Instance.GetGameTime(), true, reason);
    }

    private beginReturn(slot: number, s: SpectateSession, now: number, joinTeam: boolean, reason: string) {
        s.phase = "returning";
        s.since = now;
        s.pawnSeen = false;
        this.showBody(s);
        this.hideHint(slot);
        ConsoleUtil.debug(`[spectate] ${s.viewer.GetPlayerName()}: leaving (${reason})`);
        if (joinTeam && s.viewer.GetTeamNumber() !== s.team) s.viewer.JoinTeam(s.team);
    }

    /** Ends the session for good. Safe to call whatever state it is in. */
    private finish(slot: number, s: SpectateSession, reason: string) {
        this.hideHint(slot);
        this.showBody(s);
        // The glow was off while the viewer spectated.
        if (s.viewer.IsValid()) glow.update(s.viewer);
        if (this.sessions.get(slot) === s) this.sessions.delete(slot);
        ConsoleUtil.debug(`[spectate] slot ${slot}: session ended (${reason})`);
        if (s.reopenToolbar && s.viewer.IsValid()) {
            // Back exactly as it was left: the focus too (it used to land on the button row every time).
            toolbar.openWith(s.reopenToolbar);
            s.reopenToolbar = null;
        }
        hudLayouts.refreshHints();
    }

    private restore(s: SpectateSession, pawn: CSPlayerPawn) {
        positions.teleport(pawn, s.saved, false);
        if (s.kit) weapons.giveLoadout(pawn, s.kit);
        if (s.noclip) players.setNoclip(pawn, true);
    }

    // ---- hint line (per player) -------------------------------------------------------------
    /**
     * Our own line sits on the game's spectator hint at the bottom edge and covers it. The `Spectating` class gives it the
     * width of the game's player bar, whose team colored side lines it continues; `PuTeam--t` switches them to the T color.
     */
    private showHint(slot: number, s: SpectateSession) {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        layout.SetDialogVariableStringForPlayer(slot, Spectator.HINT_PANEL, "hint_text", Spectator.HINT_TEXT);
        layout.SetHasClassForPlayer(slot, Spectator.HINT_PANEL, "Spectating", true);
        layout.SetHasClassForPlayer(slot, Spectator.HINT_BG_PANEL, "Spectating", true);
        s.hintTeam = -1;
        this.setHintTeam(slot, s, (s.lastTarget ?? s.target?.GetPlayerPawn())?.GetTeamNumber() ?? TEAM_CT);
    }

    private setHintTeam(slot: number, s: SpectateSession, team: number) {
        if (s.hintTeam === team) return;
        s.hintTeam = team;
        const layout = hudLayouts.getLayout();
        if (layout) layout.SetHasClassForPlayer(slot, Spectator.HINT_BG_PANEL, "PuTeam--t", team === TEAM_T);
    }

    private hideHint(slot: number) {
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        // No value: back to the all-player state.
        layout.SetDialogVariableStringForPlayer(slot, Spectator.HINT_PANEL, "hint_text");
        layout.SetHasClassForPlayer(slot, Spectator.HINT_PANEL, "Spectating");
        layout.SetHasClassForPlayer(slot, Spectator.HINT_BG_PANEL, "Spectating");
        layout.SetHasClassForPlayer(slot, Spectator.HINT_BG_PANEL, "PuTeam--t");
    }
}

/**
 * The lines under the game's "Enemy: ..." text: what the player or bot in the crosshair offers ([TAB] spectate, [USE] give
 * a bot the held weapon), each only with its setting on (tab_spectate, use_equip_weapon).
 */
class TargetHints {
    private static readonly PANEL = "pu_target_hint";
    /**
     * The same target this long in the crosshair shows the text, this long out of it hides it: the game's own "Enemy: ..."
     * text, measured (25 and 6 ticks, in game time; a bit under, since the script runs on ticks).
     */
    private static readonly SHOW_DELAY_SECONDS = 0.385;
    private static readonly HIDE_DELAY_SECONDS = 0.086;
    /** The layout can be reloaded without telling the script: everything is sent again now and then. */
    private static readonly RESYNC_TICKS = 128;

    private ticks = 0;
    /** What the panel of each player was last told. */
    private shown = new Map<number, { show: boolean, spectate: boolean, bot: boolean }>();
    /** Since when each player has had the same target in the crosshair. */
    private aiming = new Map<number, { target: number, since: number }>();
    /** Since when each player has had nobody in the crosshair (only while the text is still up). */
    private lost = new Map<number, number>();

    /** The delays are counted here (not a CSS transition-delay): CSS only slides the text in and out. */
    update() {
        this.ticks++;
        const layout = hudLayouts.getLayout();
        if (!layout) return;
        if (this.ticks % TargetHints.RESYNC_TICKS === 0) this.shown.clear();
        const now = Instance.GetGameTime();

        const seen = new Set<number>();
        for (const controller of players.getValidPlayers()) {
            if (controller.IsBot()) continue;
            const slot = controller.GetPlayerSlot();
            seen.add(slot);
            const state = this.stateFor(controller, slot);
            const last = this.shown.get(slot);

            let show = false;
            if (state.target !== null) {
                this.lost.delete(slot);
                let aim = this.aiming.get(slot);
                if (!aim || aim.target !== state.target) {
                    aim = { target: state.target, since: now };
                    this.aiming.set(slot, aim);
                }
                show = now - aim.since >= TargetHints.SHOW_DELAY_SECONDS;
            } else {
                this.aiming.delete(slot);
                if (last?.show) {
                    let lostAt = this.lost.get(slot);
                    if (lostAt === undefined) { lostAt = now; this.lost.set(slot, lostAt); }
                    show = now - lostAt < TargetHints.HIDE_DELAY_SECONDS;
                } else {
                    this.lost.delete(slot);
                }
            }
            // While it fades out the lines stay as they were (a bot's second line must not vanish first).
            const spectate = state.target !== null ? state.spectate : (last?.spectate ?? false);
            const bot = state.target !== null ? state.bot : (last?.bot ?? false);

            if (last && last.show === show && last.spectate === spectate && last.bot === bot) continue;
            this.shown.set(slot, { show, spectate, bot });
            if (!last || last.show !== show) layout.SetHasClassForPlayer(slot, TargetHints.PANEL, "Show", show);
            if (!last || last.spectate !== spectate) layout.SetHasClassForPlayer(slot, TargetHints.PANEL, "Spectate", spectate);
            if (!last || last.bot !== bot) layout.SetHasClassForPlayer(slot, TargetHints.PANEL, "Bot", bot);
        }
        for (const slot of [...this.shown.keys()]) {
            if (seen.has(slot)) continue;
            this.shown.delete(slot);
            this.aiming.delete(slot);
            this.lost.delete(slot);
        }
    }

    /** Script shutdown and lineup scans: back to the all-player state (hidden). They come back with the next update. */
    hideAll() {
        const layout = hudLayouts.getLayout();
        if (layout) {
            for (const slot of this.shown.keys()) {
                layout.SetHasClassForPlayer(slot, TargetHints.PANEL, "Show");
                layout.SetHasClassForPlayer(slot, TargetHints.PANEL, "Spectate");
                layout.SetHasClassForPlayer(slot, TargetHints.PANEL, "Bot");
            }
        }
        this.shown.clear();
        this.aiming.clear();
        this.lost.clear();
    }

    /**
     * The slot of the player or bot this player could act on right now (null: nobody), whether TAB would spectate it and
     * whether it is a bot that takes weapons (each only with its setting on).
     */
    private stateFor(controller: CSPlayerController, slot: number): { target: number | null, spectate: boolean, bot: boolean } {
        const none = { target: null, spectate: false, bot: false };
        const spectateOn = SETTINGS.tab_spectate.value, equipOn = SETTINGS.use_equip_weapon.value;
        if (!spectateOn && !equipOn) return none;
        if (spectator.isSpectating(slot) || !players.isPlayableTeam(controller.GetTeamNumber())) return none;
        const pawn = controller.GetPlayerPawn();
        if (!players.isValidEnt(pawn) || !pawn.IsAlive()) return none;
        // Only offered where it would work: the same checks as the actions themselves (menus exist for the host only).
        const host = slot === HOST_SLOT;
        if (host && Menus.isBlocked("spectateEnter")) return none;
        const target = bots.findAimedPlayer(pawn, Spectator.MAX_DISTANCE);
        if (!target || target === controller) return none;
        const targetPawn = target.GetPlayerPawn();
        if (!players.isValidEnt(targetPawn) || !targetPawn.IsAlive()) return none;
        const bot = equipOn && target.IsBot() && !(host && Menus.isBlocked("botWeaponEquip"));
        if (!spectateOn && !bot) return none;
        return { target: target.GetPlayerSlot(), spectate: spectateOn, bot };
    }
}

/** The per-tick think function. */
class GameLoop {
    static register() {
        Instance.SetThink(GameLoop.tick);
    }

    /**
     * The think function. An error thrown anywhere in a tick would otherwise skip `SetNextThink` and stop the whole script
     * until it is reloaded: it is logged instead, and the next tick runs as usual.
     */
    private static tick() {
        try {
            GameLoop.runTick();
        } catch (e) {
            Console.Log(`> PracticeUtils tick error: ${e}`);
        }
        Instance.SetNextThink(Instance.GetGameTime());
    }

    private static runTick() {
        // First, before anything reacts to an input (a [TAB] spectate swaps the pawn away in this same tick).
        if (SETTINGS.debugmode.value) GameLoop.logInputs();
        scheduler.update();
        const pawn = players.getHostPawn();
        const now = Instance.GetGameTime();

        countdown.update(now);
        replayTransfer.update(now);
        settingsTransfer.update(now);
        cvarReader.update();
        recoilCrosshair.update();
        spectator.update(now);
        hudLayouts.logBooks(now);
        grenadeFollow.update(now);
        desubtickedJumpThrow.update(pawn);

        if (lineupScanner.isScanning) {
            GameLoop.tickWhileScanning(pawn, now);
        } else {
            targetHints.update();
            GameLoop.tickNormally(pawn, now);
        }
        // Not during a scan, nor on the tick it starts (it closed the overlays; they open here again after it).
        if (!lineupScanner.isScanning) {
            overlayMover.update();
            keypressDisplay.update(pawn);
            strafeGraphs.update();
        }
    }

    /** While a lineup scan runs only the scan itself (with its progress panel), the state history and menu input are serviced. */
    private static tickWhileScanning(pawn: CSPlayerPawn | null, now: number) {
        hudFeed.activeReplayTime = null;
        players.updateStateHistories();
        if (pawn) menuInput.dispatch(pawn);
        lineupScanner.drawZonesWhileScanning();
        lineupScanner.update(now);
    }

    private static tickNormally(pawn: CSPlayerPawn | null, now: number) {
        replayRecorder.update(pawn, now);
        replayRecorder.refreshRecordLabel(now);
        players.updateStateHistories();
        csafapExportMenu.sampleHost(now);
        weapons.update(now);
        throwTracker.update();
        floatingTexts.update();
        impacts.update();
        grenadeHistory.update();

        if (pawn && lineupScanner.isWaitingForReference) lineupScanner.catchReferenceThrow(pawn);

        throwTracker.updateAirTimes(now);
        flashbangs.update();
        spottedDetector.update(now);
        toolbar.followBuyMenu(pawn);
        if (pawn) menuInput.dispatch(pawn);
        lineupScanner.drawZones(pawn);
        for (const submenu of TOOLBAR_SUBMENUS) if (submenu.open) submenu.draw();
        csafapExportMenu.update(now);
        lineupScanner.update(now);

        markers.update();
        bots.update();

        cvars.update();

        settings.update();
        hudFeed.update();
        settingsWindow.update();
    }

    private static readonly LOGGED_INPUTS: [CSInputs, string][] = [
        [CSInputs.FORWARD, "FORWARD"], [CSInputs.BACK, "BACK"], [CSInputs.LEFT, "LEFT"], [CSInputs.RIGHT, "RIGHT"],
        [CSInputs.WALK, "WALK"], [CSInputs.DUCK, "DUCK"], [CSInputs.JUMP, "JUMP"], [CSInputs.USE, "USE"],
        [CSInputs.ATTACK, "ATTACK"], [CSInputs.ATTACK2, "ATTACK2"], [CSInputs.RELOAD, "RELOAD"],
        [CSInputs.SHOW_SCORES, "SHOW_SCORES"], [CSInputs.LOOK_AT_WEAPON, "LOOK_AT_WEAPON"],
    ];

    /**
     * Debug mode: every press (+) and release (-) of every player and bot, in the console (WasInputJustPressed /
     * WasInputJustReleased of each pawn). A spectator has no player pawn, so its inputs are not seen.
     */
    private static logInputs() {
        for (const controller of players.getValidPlayers()) {
            const pawn = controller.GetPlayerPawn();
            if (!players.isValidEnt(pawn)) continue;
            for (const [input, name] of GameLoop.LOGGED_INPUTS) {
                if (pawn.WasInputJustPressed(input))  ConsoleUtil.debug(`[input] ${controller.GetPlayerName()}: +${name}`);
                if (pawn.WasInputJustReleased(input)) ConsoleUtil.debug(`[input] ${controller.GetPlayerName()}: -${name}`);
            }
        }
    }

}

/** One map prop as it was when the script started: everything `Entities.Spawn` needs to put an identical copy back. */
type PropSnapshot = {
    /** Position in the snapshot, shown by `list_props`. */
    index: number,
    className: string, name: string, model: string,
    origin: Vec3, angles: Ang3, scale: number, color: Color4 | null,
    /** The prop standing at this spot right now: the original, or the latest copy the script placed. */
    entity: Entity,
    /** How many copies the script has placed on this spot so far (0 = `entity` is the original). */
    copies: number,
    /** A copy for this spot is queued or not placed yet: nothing else may spawn one. */
    pending: boolean,
    /** Double doors: the other door of the pair (found by position at startup). A pair is always respawned together. */
    partner: PropSnapshot | null,
    /** Double doors: this copy is spawned with `slavename` = the partner's name, so the engine links the two again. */
    isMaster: boolean,
};
/** A single prop, or both doors of a pair: spawned in one `Entities.Spawn` call. */
type PropSpawnJob = { snaps: PropSnapshot[], resolve: (result: { placed: number, failed: number }) => void };
type SpawnKeyValues = Parameters<typeof Entities.Spawn>[0][number];

/**
 * Brings back destroyed map props (Nuke's windows, breakable doors) without a new round, from a record of the map's
 * prop_dynamic / prop_door_rotating taken once at the first activation: "Repair Props" respawns every recorded prop that is
 * gone and has no stand-in on its spot, autorepair_props one as soon as it dies. Double doors are respawned as a pair.
 */
class PropRestorer {
    /**
     * What differs per tracked class:
     *  - `spawn`:   extra keyvalues for `Entities.Spawn`
     *  - `disable`: inputs fired right after the spawn (the copy must not collide / move / show before it is placed)
     *  - `enable`:  inputs fired after the teleport onto the recorded spot
     */
    private static readonly CLASS_RULES: Record<string, { spawn: { [key: string]: number | boolean }, disable: string[], enable: string[] }> = {
        prop_dynamic: {
            spawn: { solid: 6, StartDisabled: true },   // VPhysics collision like the map's own props, switched on in `place`
            disable: ["Disable", "DisableCollision"],
            enable: ["Enable", "EnableCollision"],
        },
        prop_dynamic_override: {
            spawn: { solid: 6, StartDisabled: true },
            disable: ["Disable", "DisableCollision"],
            enable: ["Enable", "EnableCollision"],
        },
        /**
         * A script cannot read a door's settings back from the map, so a copied door gets fixed values: closed, 90 degrees
         * both ways, speed 200, "Use closes", never closes by itself, lever hardware. Sound overrides are not copied either.
         */
        prop_door_rotating: {
            spawn: { spawnpos: 0, distance: 90, speed: 200, opendir: 0, returndelay: -1, spawnflags: 8192, hardware: 1 },
            disable: ["Disable", "DisableCollision"],
            enable: ["Enable", "EnableCollision"],
        },
    };
    private static readonly CLASSES = Object.keys(PropRestorer.CLASS_RULES);
    /** How close (units) a prop of the same model has to stand to count as "the prop at this location". */
    private static readonly MATCH_DISTANCE = 2;
    /** Props the script makes itself (position preview, glow bridges / proxies, noblind balloons): never recorded. */
    private static readonly SCRIPT_NAME_PREFIXES = [POSITION_PREVIEW_NAME, Glow.NAME_PREFIX, Flashbangs.BALLOON_PREFIX];
    /**
     * Double door detection (a script cannot read `slavename`): two prop_door_rotating with the same model, hinges at the
     * same height and at most PAIR_MAX_DISTANCE apart, facing opposite ways (yaw 180 +- PAIR_YAW_TOLERANCE apart), and the line
     * between the hinges running along the door panels (at most PAIR_MAX_ALIGNMENT = |cos| between it and the doors' facing).
     */
    private static readonly PAIR_MAX_DISTANCE = 160;
    private static readonly PAIR_MAX_HEIGHT_DIFFERENCE = 1;
    private static readonly PAIR_YAW_TOLERANCE = 5;
    private static readonly PAIR_MAX_ALIGNMENT = 0.25;

    private snapshot: PropSnapshot[] | null = null;
    private queue: PropSpawnJob[] = [];
    /** Copies already spawned (disabled), waiting for the next tick to be placed. */
    private placing: { job: PropSpawnJob, ents: Entity[] }[] = [];
    private pumping = false;

    /** Records the map's props. Only the first call counts: later activations keep the original snapshot. */
    captureSnapshot() {
        if (this.snapshot) return;
        const snapshot: PropSnapshot[] = [];
        for (const ent of this.findAllProps()) {
            const snap = this.snapshotOf(ent, snapshot.length);
            if (!snap) continue;
            snapshot.push(snap);
            this.watchBreak(snap, ent);
        }
        const pairs = PropRestorer.pairDoors(snapshot);
        this.snapshot = snapshot;
        ConsoleUtil.debug(`> PropRestorer: recorded ${snapshot.length} props, ${pairs} double door${pairs === 1 ? "" : "s"}.`);
    }

    /** "Repair Props": respawns every recorded prop that is gone and has no stand-in. */
    repairProps() {
        if (!this.snapshot) { Feedback.error("No props recorded yet."); return; }

        // Every prop standing right now, by model: a recorded prop with a same-model prop on its spot needs nothing.
        const standing = new Map<string, Vec3[]>();
        for (const ent of this.findAllProps()) {
            const model = PropRestorer.modelOf(ent);
            if (!model) continue;
            let list = standing.get(model);
            if (!list) standing.set(model, list = []);
            list.push(ent.GetAbsOrigin());
        }

        const missing = this.snapshot.filter(s => !s.pending && !s.entity.IsValid() && !this.hasStandIn(s, standing));
        const inFlight = this.snapshot.filter(s => s.pending).length;
        if (missing.length === 0) {
            Feedback.click(inFlight > 0
                ? `> Repair Props: ${PropRestorer.plural(inFlight)} already being restored.`
                : "> Repair Props: nothing to restore, all props are intact.");
            return;
        }

        // One job per prop, or per double door (both doors in it, even if only one of them is missing).
        const jobs: PropSnapshot[][] = [];
        const taken = new Set<PropSnapshot>();
        for (const s of missing) {
            if (taken.has(s)) continue;
            const group = PropRestorer.groupOf(s);
            if (group.some(g => g.pending)) continue;
            for (const g of group) taken.add(g);
            jobs.push(group);
        }

        Promise.all(jobs.map(group => this.enqueue(group))).then(results => {
            const placed = results.reduce((n, r) => n + r.placed, 0);
            const failed = results.reduce((n, r) => n + r.failed, 0);
            if (failed === 0) Feedback.report(`> Repair Props: restored ${PropRestorer.plural(placed)}.`, "repaired_props");
            else Feedback.error(`Repair Props: restored ${PropRestorer.plural(placed)}, ${PropRestorer.plural(failed)} did not spawn.`);
        });
    }

    /**
     * `list_props [filter]`: one console line per recorded prop. The optional filter keeps only the lines that contain it
     * (case-insensitive), e.g. `list_props broken`, `list_props door`, `list_props glass`.
     */
    listProps(argStr: string = "") {
        if (!this.snapshot) { Feedback.error("No props recorded yet."); return; }
        const filter = argStr.trim().toLowerCase();
        const counts = { orig: 0, copy: 0, pending: 0, broken: 0 };
        const lines: string[] = [];
        for (const s of this.snapshot) {
            const status = PropRestorer.statusOf(s);
            counts[status.kind]++;
            const line = PropRestorer.formatLine(s, status.text);
            if (!filter || line.toLowerCase().includes(filter)) lines.push(line);
        }
        Console.Log(
            `> Tracked props: ${this.snapshot.length} (${counts.orig} original, ${counts.copy} copy, ` +
            `${counts.pending} restoring, ${counts.broken} broken) | Autorepair ${TextUtil.onOff(SETTINGS.autorepair_props.value)}` +
            (filter ? ` | filter "${filter}": ${lines.length} shown` : "")
        );
        Console.Log(
            `  ${"#".padStart(4)} ${"STATUS".padEnd(7)} ${"CLASS".padEnd(24)} ${"MODEL".padEnd(36)} ` +
            `${"ORIGIN".padEnd(26)} ${"ANGLES".padEnd(20)} ${"SCALE".padEnd(5)} ${"RGBA".padEnd(15)} ${"PAIR".padEnd(6)} NAME`
        );
        for (const line of lines) Console.Log(line);
    }

    /**
     * Autorepair trigger: OnKilled fires when the prop itself dies. (OnBreak is not used: it also fires when only a PART of a
     * prop breaks, e.g. one of a door's destructible pieces, while the prop stays.)
     */
    private watchBreak(snap: PropSnapshot, ent: Entity) {
        EntityUtil.onOutput(ent, "OnKilled", () => {
            if (!SETTINGS.autorepair_props.value) return;
            if (snap.pending || snap.entity !== ent) return;   // already handled, or an outdated copy
            const group = PropRestorer.groupOf(snap);
            if (group.some(g => g.pending)) return;
            const repair = () => this.enqueue(group).then(r => {
                if (r.placed > 0) ConsoleUtil.debug(`> Autorepair Props: restored #${snap.index} ${snap.model}${snap.partner ? ` (+ partner #${snap.partner.index})` : ""}.`);
            });
            const delay = Math.max(0, Math.round(SETTINGS.autorepair_delay.value));
            if (delay === 0) { repair(); return; }
            // Repaired `autorepair_delay` ticks later. The spot is reserved right away, so nothing queues it twice during the wait.
            for (const g of group) g.pending = true;
            scheduler.waitForTicks(delay).then(() => {
                if (!SETTINGS.autorepair_props.value) { for (const g of group) g.pending = false; return; }
                repair();
            });
        });
    }

    private enqueue(snaps: PropSnapshot[]): Promise<{ placed: number, failed: number }> {
        for (const s of snaps) s.pending = true;
        return new Promise(resolve => {
            this.queue.push({ snaps, resolve });
            this.pump().catch(e => Console.Log(`> PropRestorer error: ${e}`));
        });
    }

    /**
     * Runs while there is work. Each round removes what still stands of the queued jobs and waits a tick (a door copy must
     * not link to the old partner by name), spawns every job DISABLED, and a tick later teleports each copy onto its
     * recorded spot (the spawn may push it up) and enables it.
     */
    private async pump() {
        if (this.pumping) return;
        this.pumping = true;
        try {
            // Let the caller finish queueing: everything one Repair Props press queues is spawned in the same tick.
            await Promise.resolve();
            while (this.queue.length > 0 || this.placing.length > 0) {
                const jobs = this.queue.splice(0);
                let removed = false;
                for (const job of jobs) for (const s of job.snaps) {
                    if (s.entity.IsValid()) { s.entity.Kill(); removed = true; }
                }
                if (removed) await scheduler.waitForTicks(1);

                for (const job of jobs) {
                    const ents = PropRestorer.spawnGroup(job.snaps);
                    if (ents) { this.placing.push({ job, ents }); continue; }
                    for (const s of job.snaps) Console.Log(`> Repair Props: copy of #${s.index} ${s.model} did not spawn.`);
                    PropRestorer.finish(job, 0);
                }
                if (this.placing.length === 0) continue;

                await scheduler.waitForTicks(1);

                for (const { job, ents } of this.placing.splice(0)) {
                    let placed = 0;
                    job.snaps.forEach((s, i) => {
                        const ent = ents[i];
                        if (!ent.IsValid()) {
                            Console.Log(`> Repair Props: copy of #${s.index} ${s.model} was removed before it could be placed.`);
                            return;
                        }
                        this.place(ent, s);
                        placed++;
                    });
                    PropRestorer.finish(job, placed);
                }
            }
        } finally {
            this.pumping = false;
        }
    }

    private static finish(job: PropSpawnJob, placed: number) {
        for (const s of job.snaps) s.pending = false;
        job.resolve({ placed, failed: job.snaps.length - placed });
    }

    /**
     * Spawns disabled copies of `snaps` in ONE `Entities.Spawn` call (they carry the original targetnames; a door pair is
     * linked by the master's `slavename`). Returns the copies in the order of `snaps`, or null if not all of them spawned.
     */
    private static spawnGroup(snaps: PropSnapshot[]): Entity[] | null {
        const spawned = Entities.Spawn(snaps.map(s => PropRestorer.spawnKeyValues(s))).filter(e => e.IsValid());
        // Match by name where it is unique within the group (a door pair has two different names), otherwise by order.
        const ents: Entity[] = [];
        const used = new Set<Entity>();
        for (let i = 0; i < snaps.length; i++) {
            const s = snaps[i];
            const byName = s.name && snaps.filter(o => o.name === s.name).length === 1
                ? spawned.find(e => !used.has(e) && e.GetEntityName() === s.name) : undefined;
            const ent = byName ?? spawned.find(e => !used.has(e));
            if (!ent) {
                for (const e of spawned) e.Kill();
                return null;
            }
            used.add(ent);
            ents.push(ent);
        }
        snaps.forEach((s, i) => { for (const input of PropRestorer.rulesOf(s).disable) EntityUtil.fireOn(ents[i], input); });
        return ents;
    }

    /** Puts a freshly spawned (disabled) copy exactly where the original stood, then switches it on and makes it solid. */
    private place(ent: Entity, s: PropSnapshot) {
        ent.Teleport({
            position: { x: s.origin.x, y: s.origin.y, z: s.origin.z },
            angles: { pitch: s.angles.pitch, yaw: s.angles.yaw, roll: s.angles.roll },
            velocity: { x: 0, y: 0, z: 0 },
            angularVelocity: { x: 0, y: 0, z: 0 },
        });
        const rules = PropRestorer.rulesOf(s);
        for (const input of rules.enable) EntityUtil.fireOn(ent, input);
        s.entity = ent;
        s.copies++;
        this.watchBreak(s, ent);
    }

    private static spawnKeyValues(s: PropSnapshot): SpawnKeyValues {
        const kv: SpawnKeyValues = {
            classname: s.className,
            origin: { x: s.origin.x, y: s.origin.y, z: s.origin.z },
            angles: { pitch: s.angles.pitch, yaw: s.angles.yaw, roll: s.angles.roll },
            model: s.model,
        };
        // The copy keeps the original targetname, so map logic still reaches it.
        if (s.name) kv.targetname = s.name;
        // Double door: the master copy links the partner copy (spawned in the same call) again.
        if (s.isMaster && s.partner && s.partner.name) kv.slavename = s.partner.name;
        const rules = PropRestorer.rulesOf(s);
        Object.assign(kv, rules.spawn);
        if (Math.abs(s.scale - 1) > 1e-4) kv.modelscale = s.scale;
        if (s.color) {
            kv.rendercolor = `${s.color.r} ${s.color.g} ${s.color.b}`;
            kv.renderamt = s.color.a;
        }
        return kv;
    }

    private findAllProps(): Entity[] {
        const seen = new Set<Entity>();
        for (const cls of PropRestorer.CLASSES) for (const ent of EntityUtil.findByClass(cls)) if (ent.IsValid()) seen.add(ent);
        return Array.from(seen);
    }

    private snapshotOf(ent: Entity, index: number): PropSnapshot | null {
        // A parented prop moves with its parent (and the glow proxies are bone-merged onto pawns): no fixed spot to restore it to.
        if (ent.GetParent()) return null;
        const name = ent.GetEntityName() || "";
        if (PropRestorer.SCRIPT_NAME_PREFIXES.some(p => name.startsWith(p))) return null;
        const model = PropRestorer.modelOf(ent);
        if (!model || model === Flashbangs.BALLOON_MODEL) return null;
        const m = ent as ModelEntity;
        const o = ent.GetAbsOrigin();
        const a = ent.GetAbsAngles();
        return {
            index,
            className: ent.GetClassName() || "prop_dynamic",
            name, model,
            origin: { x: o.x, y: o.y, z: o.z },
            angles: { pitch: a.pitch, yaw: a.yaw, roll: a.roll },
            scale: m.GetModelScale?.() ?? 1,
            color: m.GetColor?.() ?? null,
            entity: ent,
            copies: 0,
            pending: false,
            partner: null,
            isMaster: false,
        };
    }

    /** The props that are always restored together with `s`: the prop itself, plus its partner door. */
    private static groupOf(s: PropSnapshot): PropSnapshot[] { return s.partner ? [s, s.partner] : [s]; }

    /**
     * Finds the double doors among the recorded prop_door_rotating (see PAIR_*): every candidate pair, closest first, each
     * door in at most one pair. The master is the door whose partner has a name (its copy gets `slavename` = that name);
     * if neither door has a name, the two are still restored together, but cannot be linked. Returns the number of pairs.
     */
    private static pairDoors(snapshot: PropSnapshot[]): number {
        const doors = snapshot.filter(s => s.className === "prop_door_rotating");
        const candidates: { a: PropSnapshot, b: PropSnapshot, dist: number }[] = [];
        for (let i = 0; i < doors.length; i++) {
            for (let j = i + 1; j < doors.length; j++) {
                const a = doors[i], b = doors[j];
                if (a.model !== b.model) continue;
                if (Math.abs(a.origin.z - b.origin.z) > PropRestorer.PAIR_MAX_HEIGHT_DIFFERENCE) continue;
                const dx = b.origin.x - a.origin.x, dy = b.origin.y - a.origin.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < 1 || dist > PropRestorer.PAIR_MAX_DISTANCE) continue;
                const yawDiff = ((b.angles.yaw - a.angles.yaw) % 360 + 360) % 360;
                if (Math.abs(yawDiff - 180) > PropRestorer.PAIR_YAW_TOLERANCE) continue;
                const yaw = a.angles.yaw * DEG2RAD;
                const align = Math.abs((Math.cos(yaw) * dx + Math.sin(yaw) * dy) / dist);
                if (align > PropRestorer.PAIR_MAX_ALIGNMENT) continue;
                candidates.push({ a, b, dist });
            }
        }
        candidates.sort((p, q) => p.dist - q.dist);
        let pairs = 0;
        for (const { a, b } of candidates) {
            if (a.partner || b.partner) continue;
            a.partner = b;
            b.partner = a;
            if (b.name) a.isMaster = true;
            else if (a.name) b.isMaster = true;
            pairs++;
        }
        return pairs;
    }

    private hasStandIn(s: PropSnapshot, standing: Map<string, Vec3[]>): boolean {
        const list = standing.get(s.model);
        if (!list) return false;
        const maxSq = PropRestorer.MATCH_DISTANCE * PropRestorer.MATCH_DISTANCE;
        return list.some(p => {
            const dx = p.x - s.origin.x, dy = p.y - s.origin.y, dz = p.z - s.origin.z;
            return dx * dx + dy * dy + dz * dz <= maxSq;
        });
    }

    private static rulesOf(s: PropSnapshot) {
        return PropRestorer.CLASS_RULES[s.className] ?? PropRestorer.CLASS_RULES.prop_dynamic;
    }

    private static statusOf(s: PropSnapshot): { kind: "orig" | "copy" | "pending" | "broken", text: string } {
        if (s.pending) return { kind: "pending", text: "RESTORE" };
        if (!s.entity.IsValid()) return { kind: "broken", text: "BROKEN" };
        if (s.copies > 0) return { kind: "copy", text: `COPY${s.copies}` };
        return { kind: "orig", text: "ORIG" };
    }

    /** `#12 BROKEN  prop_dynamic  glass_window_01  -1234.5 567.8 -90.1  0 90 0  1  255 255 255 255  name` */
    private static formatLine(s: PropSnapshot, status: string): string {
        const n = (v: number) => (Math.round(v * 10) / 10).toString();
        const model = s.model.replace(/^.*\//, "").replace(/\.vmdl$/, "");
        const origin = `${n(s.origin.x)} ${n(s.origin.y)} ${n(s.origin.z)}`;
        const angles = `${n(s.angles.pitch)} ${n(s.angles.yaw)} ${n(s.angles.roll)}`;
        const rgba = s.color ? `${s.color.r} ${s.color.g} ${s.color.b} ${s.color.a}` : "-";
        // M#12 = master of door #12 (its copy links #12 via slavename), S#12 = slave of door #12, P#12 = paired, unlinked
        const pair = s.partner ? `${s.isMaster ? "M" : s.partner.isMaster ? "S" : "P"}#${s.partner.index}` : "-";
        return `  ${String(s.index).padStart(4)} ${status.padEnd(7)} ${s.className.padEnd(24)} ${model.padEnd(36)} ` +
            `${origin.padEnd(26)} ${angles.padEnd(20)} ${n(s.scale).padEnd(5)} ${rgba.padEnd(15)} ${pair.padEnd(6)} ${s.name || "-"}`;
    }

    private static plural(n: number): string { return `${n} prop${n === 1 ? "" : "s"}`; }

    private static modelOf(ent: Entity): string { return (ent as ModelEntity).GetModelName?.() ?? ""; }
}

/** What is put back on a player's pawn on its new team (see TeamSwitcher). */
type TeamSwitchRestore = {
    spot: TeleportEntry,
    velocity?: Vec3,
    loadout: Loadout | null,
    /** The player was noclipping: it is again on the new team (the respawn ends noclip). */
    noclip?: boolean,
    /** The bots before the switch: one the game adds instead of a removed one is kicked again. */
    botsBefore: Set<CSPlayerController>,
};
/** A switch started by the script (button, `.switch`): waiting for the player's pawn on `team`. */
type PendingTeamSwitch = TeamSwitchRestore & { controller: CSPlayerController, team: PlayableTeam };

/**
 * A team switch (toolbar, `.switch`, or the game's team menu) keeps the player's spot, view and duck state
 * (teamswitch_keepposition) and loadout (teamswitch_keepweapon): put back on the respawn on the new team. Bots stay: one the
 * game removes for the team limit is gone, none joins instead.
 */
class TeamSwitcher {
    /** Ticks to wait at most for the player's pawn on the new team (script switches). */
    private static readonly RESPAWN_WAIT_TICKS = 192;
    /** Per player slot: the script's switch in progress. */
    private pending = new Map<number, PendingTeamSwitch>();
    /** Per human player slot: the bots at its last death, until it is alive again (the game kills the pawn for a team menu switch). */
    private botsAtDeath = new Map<number, Set<CSPlayerController>>();

    /** The playable team a player of `team` switches to. */
    static otherTeam(team: number | undefined): PlayableTeam { return team === TEAM_T ? TEAM_CT : TEAM_T; }

    /** The toolbar's team button and `.switch`: the player joins the other team. */
    switchTeam(controller: CSPlayerController) {
        const slot = controller.GetPlayerSlot();
        const pawn = controller.GetPlayerPawn();
        if (!players.isValidEnt(pawn) || !pawn.IsAlive() || !players.isPlayableTeam(pawn.GetTeamNumber())) {
            Feedback.toPlayer(slot, "Can't switch team: join a team first.", "error"); return;
        }
        if (Menus.isActive("recording") || Menus.isActive("recordCountdown")) { Feedback.toPlayer(slot, "Can't switch team while recording.", "error"); return; }

        const p: PendingTeamSwitch = {
            controller, team: TeamSwitcher.otherTeam(pawn.GetTeamNumber()),
            spot: positions.pawnToTeleportEntry(pawn), velocity: pawn.GetAbsVelocity(), loadout: weapons.loadoutOf(pawn),
            noclip: pawn.IsNoclipping(), botsBefore: new Set(players.getBots()),
        };
        this.pending.set(slot, p);
        controller.JoinTeam(p.team);
        // Normally onPlayerReset takes it within a tick; this only catches a respawn that never happens.
        scheduler.waitUntil(() => this.pending.get(slot) !== p, TeamSwitcher.RESPAWN_WAIT_TICKS).then(done => {
            if (done) return;
            this.pending.delete(slot);
            Feedback.toPlayer(slot, "Team switch failed.", "error");
        });
    }

    /** OnPlayerKill: the bots before a human player's death, in case the game killed it for a team switch (see onPlayerReset). */
    onPlayerKill(body: CSPlayerPawn) {
        const controller = body.GetOriginalPlayerController();
        if (!players.isValidEnt(controller) || controller.IsBot()) return;
        ConsoleUtil.debug(`[teamswitch] ${controller.GetPlayerName()} died (team ${body.GetTeamNumber()})`);
        this.botsAtDeath.set(controller.GetPlayerSlot(), new Set(players.getBots()));
    }

    onDisconnect(slot: number) {
        this.pending.delete(slot);
        this.botsAtDeath.delete(slot);
    }

    /**
     * OnPlayerReset: the player's pawn on its new team. It is put back in the same tick, after all thinks (the spawn's own
     * setup is done by then), so the spawn point is never shown.
     */
    onPlayerReset(pawn: CSPlayerPawn) {
        const controller = pawn.GetPlayerController();
        if (!players.isValidEnt(controller) || controller.IsBot() || !pawn.IsAlive()) return;
        const slot = controller.GetPlayerSlot();
        const team = pawn.GetTeamNumber();
        const p = this.pending.get(slot);
        const last = players.stateHistoryOf(slot).at(-1);
        // Still where the player stood: the body's own reset for the team change, before the respawn.
        const stoodAt = p?.spot ?? last?.origin;
        if (stoodAt && MathUtil.vecMag(MathUtil.vecSub(pawn.GetAbsOrigin(), stoodAt)) < 1) return;
        const botsBefore = this.botsAtDeath.get(slot);
        this.botsAtDeath.delete(slot);
        if (p) {
            if (p.controller !== controller || team !== p.team) return;
            this.pending.delete(slot);
            this.restore(pawn, slot, team, p);
            return;
        }
        // A team menu switch: alive again, on the other playable team than in the last tick it was alive.
        ConsoleUtil.debug(`[teamswitch] ${controller.GetPlayerName()} reset (team ${team}, last seen alive on team ${last?.team ?? "-"})`);
        if (!last || last.team === team || !players.isPlayableTeam(team) || !players.isPlayableTeam(last.team)) return;
        // Back from spectating: Spectator puts the player back itself.
        if (spectator.isSpectating(slot)) return;
        this.restore(pawn, slot, team, {
            spot: positions.stateToTeleportEntry(last), loadout: weapons.lastLoadoutOf(slot),
            botsBefore: botsBefore ?? new Set(players.getBots()),
        });
    }

    private restore(pawn: CSPlayerPawn, slot: number, team: number, r: TeamSwitchRestore) {
        Instance.QueueAfterThinks(() => {
            if (!pawn.IsValid() || !pawn.IsAlive()) return;
            if (SETTINGS.teamswitch_keepposition.value) positions.teleport(pawn, r.spot, false, { velocity: r.velocity });
            if (SETTINGS.teamswitch_keepweapon.value && r.loadout) weapons.giveLoadout(pawn, r.loadout);
            if (r.noclip) players.setNoclip(pawn, true);
            // No bot may join for one the game removed: newcomers go again, and the quota follows the bots that are left.
            for (const bot of players.getBots()) if (!r.botsBefore.has(bot)) botManager.kick(bot);
            botManager.requestSync();
            Feedback.toPlayer(slot, `> Switched to ${team === TEAM_T ? "Terrorist" : "Counter-Terrorist"}.`, "success");
        });
    }
}

/**
 * A bomb site takes one plant per round and nothing resets it, but a new site is fresh: after every explosion or defuse the
 * sites are spawned again from a record taken once (in their recorded order: the game names them A / B by entity index).
 */
class BombSiteRestorer {
    private snapshot: { name: string, model: string, origin: Vec3, angles: Ang3 }[] | null = null;

    /** Records the map's bomb sites. Only the first call counts: later activations keep the original record. */
    captureSnapshot() {
        if (this.snapshot) return;
        this.snapshot = EntityUtil.findByClass("func_bomb_target").map(site => ({
            name: site.GetEntityName() || "",
            model: (site as ModelEntity).GetModelName?.() || "",
            origin: site.GetAbsOrigin(),
            angles: site.GetAbsAngles(),
        })).filter(s => s.model !== "");
        ConsoleUtil.debug(`> BombSiteRestorer: recorded ${this.snapshot.length} bomb site(s).`);
    }

    respawnSites() {
        const snapshot = this.snapshot;
        if (!snapshot || snapshot.length === 0) return;
        // A tick later: the bomb finishes its explosion / defuse with the sites it knows.
        scheduler.waitForTicks(1).then(() => {
            Console.ServerCommand("clear_bombs");
            for (const site of EntityUtil.findByClass("func_bomb_target")) site.Remove();
            Entities.Spawn(snapshot.map(s => ({ classname: "func_bomb_target", targetname: s.name, model: s.model, origin: s.origin, angles: s.angles })));
        });
    }
}

/** Registers the game event callbacks (activation, grenades, player lifecycle, damage, chat, bomb sites). */
class GameEvents {
    /** The teleport menu's preview of a position destination (scaled up, glowing). */
    private static readonly POSITION_PREVIEW_MODEL = "models/props/de_nuke/hr_nuke/metal_pipe_001/metal_pipe_001c_valve_handle_low.vmdl";
    static registerAll() {
        GameEvents.registerActivate();
        GameEvents.registerGrenadeThrow();
        GameEvents.registerPlayerLifecycle();
        GameEvents.registerPlayerDamage();
        GameEvents.registerShotsAndJumps();
        GameEvents.registerChat();
        GameEvents.registerBomb();
    }

    // ---- bomb: recorded plants, replaying bots' plants, bomb sites ------------------------
    private static registerBomb() {
        Instance.OnBombPlantStart(({ planter }) => botPlayback.setPlanting(planter, true));
        Instance.OnBombPlantAbort(({ planter }) => botPlayback.setPlanting(planter, false));
        Instance.OnBombPlant(({ plantedC4 }) => {
            const pawn = plantedC4.GetPlanter();
            if (!pawn) return;
            botPlayback.onPlantCompleted(pawn);
            replayRecorder.findRecordSession(pawn)?.rec.plants.push(Instance.GetGameTime() - replayRecorder.recordStartTime);
        });
        // Bomb sites are usable again after every bomb (warmup has no new round).
        Instance.OnBombExplode(() => bombSiteRestorer.respawnSites());
        Instance.OnBombDefuse(() => bombSiteRestorer.respawnSites());
    }

    // ---- shots, jumps and landings: the strafe graphs, the crosshair of Show spread, the impact dots ----
    private static registerShotsAndJumps() {
        Instance.OnGunFire(({ weapon }) => {
            strafeGraphs.forEach(graph => graph.onGunFire(weapon));
            recoilCrosshair.onGunFire(weapon);
        });
        Instance.OnBulletImpact(({ weapon, position, hitEntity }) => impacts.onBulletImpact(weapon, position, hitEntity));
        Instance.OnPlayerJump(({ player }) => strafeGraphs.forEach(graph => graph.onPlayerJump(player)));
        Instance.OnPlayerLand(({ player }) => {
            strafeGraphs.forEach(graph => graph.onPlayerLand(player));
            impacts.onPlayerLand(player);
        });
    }

    // ---- chat: commands for every player; the replay import takes its file name from here ----
    private static registerChat() {
        chatCommands.register([".weaponsmenu", ".weaponmenu"], (player) => weapons.toggleMenu(player.GetPlayerSlot()));
        chatCommands.register([".switch"], (player) => teamSwitcher.switchTeam(player));
        chatCommands.register([".spectate"], (player, args) => spectator.request(player, args || undefined));
        chatCommands.register([".equip"], (player, args) => bots.giveWeaponCommand(player, args));
        Instance.OnPlayerChat(({ player, text }) => {
            chatCommands.dispatch(player, text);
            replayTransfer.onChat(player, text);
        });
    }

    // ---- map / script activation ------------------------------------------------
    private static registerActivate() {
        Instance.OnActivate(GameEvents.onActivate);
    }

    private static onActivate() {
        const mapName = Instance.GetMapName();

        // First thing: the map's own props, before the script spawns any prop_dynamic of its own.
        propRestorer.captureSnapshot();
        bombSiteRestorer.captureSnapshot();

        GameEvents.precacheResources();

        players.worldEntity = EntityUtil.findByClass("worldent")[0];
        glow.updateAll(true);
        GameEvents.createHelperEntities();
        GameEvents.applyConvarDefaults();

        hudLayouts.ensureLayout();
        scheduler.waitForTicks(5).then(() => {
            settings.refreshLayout();
            toolbar.refreshValues();
            for (const ctrl of players.getValidPlayers()) hudLayouts.showWelcomeText(ctrl.GetPlayerSlot());
        });

        menuInput.resetNav();
        Console.ServerCommand("-remapmouse");

        positions.customSpawns = [];
        grenadeHistory.ensureLoaded();
        Console.ServerCommand(`OnActivateCallback; execifexists practiceutils/maps/${mapName}.cfg; execifexists ${SettingsTransfer.FILE}`);
        markers.buildSquares();
        markers.createTriangleLabels();
        markers.syncTriangles();
    }

    private static precacheResources() {
        Instance.Precache({
            resources: [Flashbangs.BALLOON_MODEL, ...Sounds.customResources()],
            entities: Object.keys(KNIFE_SUBCLASSES),
        });
        Instance.Precache({ resources: [...ImpactDot.RESOURCES] });
    }

    /** Hidden helper entities the script relies on (position preview, beam anchors, duck hint). */
    private static createHelperEntities() {
        Console.ServerCommand(
            `ent_create prop_dynamic { targetname "${POSITION_PREVIEW_NAME}" ` +
            `model "${GameEvents.POSITION_PREVIEW_MODEL}" ` +
            `disableshadows 1 modelscale 5 solid 0 rendercolor "255 0 0" glowstate 3 glowcolor "255 0 0" StartDisabled 1 }`
        );
        Console.ServerCommand(
            `ent_create env_beam { targetname "${BEAM_ANCHOR_NAME}" origin "0 0 0" rendercolor "255 0 0" renderamt 0 ` +
            `BoltWidth 1 life 0 texture "materials/effects/yellowflare.vmat" spawnflags 1 }`
        );
        SQUARE_BEAM_OFFSETS.forEach(([x, y], i) => {
            Console.ServerCommand(`ent_create info_target {targetname "${BEAM_HELPER_NAME}_${i}" origin "${x} ${y} 0" };`);
        });

        Console.ServerCommand(EntityUtil.hudHintCommand("pu_duck_hint", "Press [Duck]"));
    }

    private static applyConvarDefaults() {
        cvars.applyAutoregen(SETTINGS.autoregen.value);
        cvars.applyGameVisuals(true);
    }

    // ---- grenades & guns ------------------------------------------------------------
    private static registerGrenadeThrow() {
        Instance.OnGrenadeThrow(({ projectile }) => {
            if (lineupScanner.isScanning) return;
            // Only real throws by humans count. The script's own grenades are skipped: replays and rethrows have no owner
            // or a replaying bot as thrower.
            const thrower = projectile.GetThrower();
            if (!players.isValidEnt(thrower)) return;
            const throwerController = thrower.GetPlayerController();
            if (!players.isValidEnt(throwerController)) return;
            if (throwerController.IsBot()) {
                // A replaying bot really throws (for the animation), but its grenade flies from the recorded spot at the
                // recorded time: that one is spawned by the replay, the real one goes. Other bot throws (bot_attack) stay.
                if (!throwTracker.isOwnGrenade(projectile) && botPlayback.isPlayingBack(thrower)) projectile.Remove();
                else throwTracker.trackAirTime(projectile, thrower);
                return;
            }
            throwTracker.trackAirTime(projectile, thrower);
            const type = projectile.GetGrenadeType();
            const typeStr = GrenadeCatalog.keyOfType(type);

            const grenadeData: GrenadeData = { type, ...GrenadeCatalog.motionOf(projectile) };
            const hostPawn = players.getHostPawn();
            if (thrower === hostPawn) {
                throwTracker.lastGrenades[typeStr] = grenadeData;
                throwTracker.lastGrenades.last = grenadeData;
            }
            // Only throws of a player who is being recorded go into a recording.
            const recordSession = replayRecorder.findRecordSession(thrower);
            if (recordSession) {
                recordSession.rec.grenades.push({ time: Instance.GetGameTime() - replayRecorder.recordStartTime, ...grenadeData });
            }

            const entry = grenadeHistory.add(projectile, thrower, throwerController);
            if (thrower === hostPawn) csafapExportMenu.onHostThrow(entry);

            // A recording needs the player's own body, so a recorded throw is not followed.
            if (SETTINGS.follow_nades.value && !recordSession) grenadeFollow.start(thrower, projectile);
        });
    }

    // ---- player lifecycle --------------------------------------------------------------
    private static registerPlayerLifecycle() {
        // The bot count only changes when somebody connects or disconnects: that is when bot_quota is checked.
        botManager.requestSync();
        Instance.OnPlayerConnect(() => {
            players.refreshValidPlayers();
            botManager.requestSync();
        });
        Instance.OnPlayerTeamChanged(({ player }) => {
            // The team button names the other team: on the next tick the controller reports the new one.
            if (player?.GetOriginalPlayerController()?.GetPlayerSlot() === HOST_SLOT) scheduler.waitForTicks(1).then(() => toolbar.refreshValues());
        });
        Instance.OnPlayerKill(({ player }) => {
            if (!player?.IsValid()) return;
            spectator.onPlayerKill(player);
            teamSwitcher.onPlayerKill(player);
        });
        Instance.OnPlayerActivate(({ player }) => hudLayouts.showWelcomeText(player.GetPlayerSlot()));
        Instance.OnPlayerReset(({ player }) => {
            if (!player.IsValid()) return;
            teamSwitcher.onPlayerReset(player);
            const controller = player.GetPlayerController();
            if (!players.isValidEnt(controller)) return;
            bots.clearButtonsOf(controller.GetPlayerSlot());
            // The glow is made again on the new pawn.
            scheduler.waitForTicks(3).then(() => { if (controller.IsValid()) glow.update(controller, true); });
        });
        Instance.OnPlayerDisconnect(({ playerSlot: slot }) => {
            players.refreshValidPlayers();
            botManager.requestSync();
            spectator.onDisconnect(slot);
            weapons.onDisconnect(slot);
            teamSwitcher.onDisconnect(slot);
            hudLayouts.forgetPlayer(slot);
            players.clearStateHistory(slot);
            bots.clearButtonsOf(slot);
            spottedDetector.forget(slot);
            throwTracker.throwRecords.delete(slot);
            glow.remove(slot);
        });
    }

    // ---- damage ---------------------------------------------------------------------------
    private static registerPlayerDamage() {
        Instance.OnPlayerDamage(({ player, damage, inflictor, weapon, hitGroup }) => {
            if (!player) return;
            strafeGraphs.forEach(graph => graph.onPlayerDamage(inflictor));
            if (SETTINGS.godmode.value) player.SetHealth(100);
            armorMending.onDamage(player);

            if (SETTINGS.floating_damage_text.value) floatingTexts.spawnDamage(player.GetAbsOrigin(), damage, players.isPawnDucking(player));
            if (!SETTINGS.print_damage.value) return;
            const targetName = players.feedName(player.GetPlayerController());
            const weaponIcon = hudFeed.getWeaponIconClass(weapon, inflictor);
            const hitGroupName = hitGroup !== CSHitGroup.INVALID ? CSHitGroup[hitGroup] ?? "" : "";
            const parts: HudPart[] = [
                [targetName, "grey"],
                [" received ", "default"],
                [`${Math.floor(damage)} `, "red"],
                ["damage:", "default"],     // no trailing space: the gap to the icon is the icon's left margin
                [null, null, weaponIcon],
                [hitGroupName ? `(${hitGroupName})` : "", "olive"],
            ];
            // Fire damage adds up in one line per player.
            if (weaponIcon === "PuIcon--inferno") hudFeed.add(parts, "damage", { key: `fire|${targetName}`, accum: 2 });
            else hudFeed.add(parts, "damage");
        });
    }
}

class Bootstrap {
    static start(): void {
        HudClickRouter.register();
        ConsoleCommands.registerAll();
        GameLoop.register();
        GameEvents.registerAll();
        Instance.SetNextThink(Instance.GetGameTime());
    }
}

// ============================================================================
// COMPOSITION ROOT
// ============================================================================
const scheduler = new Scheduler();
const players = new Players();
const commands = new Commands();
const chatCommands = new ChatCommands();
const settings = new Settings();
const settingsWindow = new SettingsWindow();
const settingsTransfer = new SettingsTransfer();
const cvars = new Cvars();
const weapons = new Weapons();
const botManager = new BotManager();
const bots = new Bots();
const hudLayouts = new HudLayouts();
const overlayMover = new OverlayMover();
const keypressDisplay = new KeypressDisplay();
const strafeGraphs = new StrafeGraphs();
const impacts = new Impacts();
const hudFeed = new HudFeed();
const floatingTexts = new FloatingTexts();
const armorMending = new ArmorMending();
const lineupScanner = new LineupScanner();
const throwTracker = new ThrowTracker();
const replayRecorder = new ReplayRecorder();
const botPlayback = new BotPlayback();
const countdown = new Countdown();
const grenadeHistory = new GrenadeHistory();
const grenadeHistoryMenu = new GrenadeHistoryMenu();
const positions = new Positions();
const markers = new Markers();
const glow = new Glow();
const flashbangs = new Flashbangs();
const spottedDetector = new SpottedDetector();
const teleportMenu = new TeleportMenu();
const lineupTargetMenu = new LineupTargetMenu();
const lineupScanMenu = new LineupScanMenu();
const scanArea = new ScanArea();
const desubtickedJumpThrow = new DesubtickedJumpThrow();
const lineupResultMenu = new LineupResultMenu();
const toolbar = new Toolbar();
const menuInput = new MenuInput();
const replayTransfer = new ReplayTransfer();
const spectator = new Spectator();
const grenadeVisualsMenu = new GrenadeVisualsMenu();
const replayManageMenu = new ReplayManageMenu();
const positionManageMenu = new PositionManageMenu();
const csafapExportMenu = new CsafapExportMenu();
/** The menus in the toolbar's place, in the order they get the keys. */
const TOOLBAR_SUBMENUS: readonly ToolbarSubmenu[] = [
    lineupTargetMenu, lineupScanMenu, lineupResultMenu, grenadeHistoryMenu, grenadeVisualsMenu, replayManageMenu, positionManageMenu, csafapExportMenu,
];
const cvarReader = new CvarReader();
const recoilCrosshair = new RecoilCrosshair();
const grenadeFollow = new GrenadeFollow();
const targetHints = new TargetHints();
const propRestorer = new PropRestorer();
const bombSiteRestorer = new BombSiteRestorer();
const teamSwitcher = new TeamSwitcher();

Bootstrap.start();