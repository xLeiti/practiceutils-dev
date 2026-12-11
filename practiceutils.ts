import { Instance, Entities, Console, CSInputs, CSHitGroup, CSGrenadeType, CSGearSlot, Entity, CSPlayerPawn, CSPlayerController, CSWeaponBase, CSPlantedC4, CSObserverMode, CustomCameraMode, CSMoveType } from 'cs_script/point_script';

// ============================================================================
// TYPES
// ============================================================================
type GrenadeProjectile = Parameters<Parameters<typeof Instance.OnGrenadeThrow>[0]>[0]['projectile'];
type GrenadeType = ReturnType<GrenadeProjectile['GetGrenadeType']>;
type Vec3 = { x: number, y: number, z: number };
type Ang3 = { pitch: number, yaw: number, roll: number };
type Color4 = { r: number, g: number, b: number, a: number };
type HudLayout = Entity & {
    SetHasClass(panelId: string, cls: string, on: boolean): void,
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
type GrenadeDef = { cls: string, match: string, typeName: string, name?: string, key: string, voice: string, trail: [r: number, g: number, b: number], fuseTicks?: number };
type NadeData = { type: GrenadeType, position: Vec3, angles: Ang3, velocity: Vec3, angularVelocity: Vec3 };
type RecordedGrenade = NadeData & { time: number };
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
type ScanNode = { pitch: number, yaw: number, vx: number, vy: number, vz: number, spawn: Vec3 };
type ActiveProjectile = { id: string, ent: Entity, pitch: number, yaw: number, vx: number, vy: number, vz: number, age: number, spawnGameTime: number | null, path: Vec3[] };
type PawnSnapshot = { slot: number, isBot: boolean, team: number, x: number, y: number, z: number, pitch: number, yaw: number, roll: number, ducking: boolean, weapon: string | null };
type ScanPreState = { trajectoryTimeSpectator: number, pawns: PawnSnapshot[] };
type RefThrow = {
    [key: string]: number | string | null,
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
 * One throw of a player (ThrowTracker.pawnThrowInputTracker): the mouse buttons pressed while the pin was pulled, and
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
    nadeKey: string,
    nadeName: string,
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
type ActiveFlash = { ent: Entity, lastPos: Vec3 | null };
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
/** `plants`: times the recorded player completed a bomb plant (a replaying bot's plant is held on until it completes too). */
/**
 * The buttons a replaying bot holds as recorded. Attack with a grenade in hand really pulls the pin and throws (the
 * animation; its grenade is removed in OnGrenadeThrow, the recorded one is spawned at the recorded time instead). Older
 * recordings stored only the press of attack2: a single press.
 */
type HeldButtons = { duck: boolean, shoot: boolean, attack2: boolean, use: boolean };
const HELD_BUTTONS = ["duck", "shoot", "attack2", "use"] as const;
const NO_HELD_BUTTONS: Readonly<HeldButtons> = { duck: false, shoot: false, attack2: false, use: false };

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
/** A spot on a replay path that gets a mark: where the player stood (at the path's height) and the way they looked (yaw, degrees). */
type PathMark = { pos: Vec3, yaw: number };
/** What the MANAGE menu draws for one recording: its path (split where the player was teleported), the start and every throw spot. */
type RecordingPath = { runs: Vec3[][], start: PathMark | null, throws: PathMark[] };
/** `freeze`: the bodies that are held in place during the countdown (default: the host's). */
type CountdownOptions = { showIndicator?: string, maxDuration?: number, freeze?: CSPlayerPawn[] };
type HudPart = [text: string | null, color: string | null, icon?: string];
type HudMessage = { parts: HudPart[], type: string, time: number, replayTime: number | null, id: number, aggKey: string | null, replaceKey: string | null };
type FloatingText = { name: string, startTime: number, startX: number, startY: number, startZ: number };
/** Angle-independent parameters of a scan's reference throw (see LineupScanner.createThrowParams). */
type ThrowParams = {
    eyePos: Vec3, spawnEyeZ: number, armSpeed: number,
    isMoving: boolean, moveYawOffset: number, posOffset: number, forwardVel: number,
    worldPosX: number, worldPosY: number, worldVelX: number, worldVelY: number, jumpVelZ: number,
};
type BotAnchorState = ReturnType<BotService['createBotAnchorState']>;
/** A toolbar position: category index, button index in it, and the focused row ("category" = top row, "sub" = button row). */
type ToolbarSelection = { category: number, sub: number, focus: string };
type ToolbarState = {
    settingsOpen: boolean,
    toolbarOpen: boolean,
    focus: string,
    selectedCategoryIndex: number,
    selectedSubIndex: number,
    categorySubIndices: Record<number, number>,
};
type FireInputOptions = Omit<Parameters<typeof Entities.FireInput>[0], "name" | "input">;
type OutputCallback = Parameters<typeof Entities.ConnectOutput>[0]["callback"];

// ============================================================================
// CONSTANTS
// ============================================================================
const SOUNDS: Record<string, string> = {
    click:            "sounds/ui/buttonrollover.vsnd",
    success:          "sounds/ui/armsrace_level_up.vsnd",
    error:            "sounds/ui/lobby_notification_left.vsnd",
    teleported:       "practiceutils/sounds/teleported.vsnd",
    saved_position:   "practiceutils/sounds/saved_position.vsnd",
    cleared_position: "practiceutils/sounds/cleared_position.vsnd",
    cleared_all:      "practiceutils/sounds/cleared_positions.vsnd",
    placed_bots:      "practiceutils/sounds/placed_bots.vsnd",
    vo_he:            "sounds/vo/agents/balkan/t_grenade01.vsnd_c",
    vo_flash:         "sounds/vo/agents/balkan/t_flashbang01.vsnd_c",
    vo_smoke:         "sounds/vo/agents/balkan/t_smoke01.vsnd_c",
    vo_decoy:         "sounds/vo/agents/balkan/t_decoy02.vsnd_c",
    vo_molotov:       "sounds/vo/agents/balkan/t_molotov01.vsnd_c",
    vo_incendiary:    "sounds/vo/agents/fbi/ct_molotov01.vsnd_c",
    counter_beep:     "sounds/ui/counter_beep.vsnd",
    counter_beep_done:"sounds/ui/counter_beep_done.vsnd",
};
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
    /** The keypress overlay: a MOVE button in front of the choices, which sets these x / y settings (keypresses_x / _y). */
    move?: readonly [x: string, y: string],
    /**
     * A second (number) setting shown in this row as colour swatches in front of the choices, its value the index of the
     * colour (floating_damage_color, DAMAGE_COLORS).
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
/** Where the keypress overlay is for everybody but the host (the host's own position is the `keypresses_x` / `keypresses_y` setting). */
const KEYPRESS_DEFAULT_X = 5;
const KEYPRESS_DEFAULT_Y = 690;
/**
 * The colours of the floating damage numbers (setting floating_damage_color is the index; red is what they always were).
 * The settings window shows one swatch per colour in the Floating damage row: css .PuSetColor0..5 have the same colours.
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
    mending:                boolSetting(true, "Kevlar doesn't take damage (gets imediately restored again when it drops).",
        { page: "misc", section: "Player", label: "Mending" }),
    teamswitch_keepposition: boolSetting(true, "Team switch between T and CT: restore your previous position instead of a spawning at the new team's spawn.",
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
    floating_damage_color:  numberSetting("int", 0, 0, DAMAGE_COLORS.length - 1, `Colour of the floating damage numbers: ${DAMAGE_COLORS.map((c, i) => `${i} ${c.name}`).join(", ")}.`),
    tab_spectate:           boolSetting(true, "Aim at a player or bot and press TAB to spectate them. If tuned off, the spectate command and .spectate in the chat still work.",
        { page: "visuals", section: "World", label: "[TAB] Spectate" }),
    use_equip_weapon:       boolSetting(true, "Aim at a bot and press USE to give it the weapon in your hand.  If tuned off, the bot_weapon command and .equip in the chat still work.",
        { page: "visuals", section: "World", label: "[USE] Equip Weapon" }),
    pip_preview:            boolSetting(true, "Show grenade preview Picture-In-Picture camera.",
        { page: "visuals", section: "Grenades", label: "Nade PIP-cam" }),
    grenade_trails:         boolSetting(true, "Show grenade flight trails (sv_grenade_trajectory_prac_trailtime 0/8).",
        { page: "visuals", section: "Grenades", label: "Nade trails" }),
    follow_nades:           boolSetting(false, "Fullscreen Camera follows the grenade throw.",
        { page: "visuals", section: "Grenades", label: "Follow nades" }),
    keypresses:             numberSetting("int", KEYPRESS_SPEC_ONLY, KEYPRESS_OFF, KEYPRESS_ON, "Keypress/Speed/Pos overlay: off, spec-only or on.",
        { page: "visuals", section: "HUD", label: "Keypress overlay", choices: ["OFF", "SPEC", "ON"], move: ["keypresses_x", "keypresses_y"] }),
    keypresses_x:           numberSetting("int", KEYPRESS_DEFAULT_X, 0, 8191, "Keypress overlay: distance from the left screen edge in HUD pixels."),
    keypresses_y:           numberSetting("int", KEYPRESS_DEFAULT_Y, 0, 8191, "Keypress overlay: distance from the top screen edge in HUD pixels."),
    toolbar_help:           boolSetting(true, "Show a line above the toolbar about the selected category or button.",
        { page: "visuals", section: "HUD", label: "Toolbar help line" }),
    // ---- SOUNDS ----
    play_sounds:            boolSetting(true, "Play UI sound effects (clicks, confirmations, teleport, etc.).",
        { page: "sounds", section: "Sound", label: "UI sounds" }),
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
    print_counterstrafe:    boolSetting(false, "Print the speed of the first shot of each burst, and how long before it you stopped, to the message feed.",
        { page: "logging", section: "Message box", label: "Counter-strafe" }),
    message_lifetime:       numberSetting("int", 8, 1, 60, "Seconds a message stays in the message feed.",
        { page: "logging", section: "Message box", label: "Message lifetime", unit: "s" }),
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
/** The settings window's tabs that list settings, in order (the toolbar's categories and SOUNDS), and the HUD button of each. */
const SETTINGS_PAGES: readonly { id: SettingsPageId, tab: string }[] = [
    { id: "pos",     tab: "pu_set_tab_pos" },
    { id: "misc",    tab: "pu_set_tab_misc" },
    { id: "replay",  tab: "pu_set_tab_replay" },
    { id: "lineup",  tab: "pu_set_tab_lineup" },
    { id: "visuals", tab: "pu_set_tab_visuals" },
    { id: "sounds",  tab: "pu_set_tab_sounds" },
    { id: "logging", tab: "pu_set_tab_logging" },
];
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
 * written into exported files. The CHANGELOG page lists up to CHANGELOG_MAX_VERSIONS versions with up to
 * CHANGELOG_MAX_LINES lines each (a NEW / CHANGED / FIXED heading counts as a line).
 */
const CHANGELOG: readonly ChangelogEntry[] = [
    {
        version: "2.0.0-beta1",
        date: "[ToBeAnnoucned]",
        new: ["PracticeUtils v2. Too many changes from v1 to list them here."],
        changed: [],
        fixed: [],
    },
];
const PU_VERSION = CHANGELOG[0].version;
const CHANGELOG_MAX_VERSIONS = 10;
const CHANGELOG_MAX_LINES = 40;
/** HOME page: the welcome line, the headline in the middle of the page. */
const HOME_INTRO = "Welcome to PracticeUtils - the only practice sandbox you need.";
/** HOME page: the text about the script under the welcome line (it wraps). Empty: no text. */
const HOME_ABOUT = "PracticeUtils turns any map into your own practice server. Save positions and jump between them, place and control bots, rethrow every grenade from a rolling grenade history, record whole executes with up to ten players and play them back, or let LineupFinder search for throws that land exactly where you want them to land. Further QoL improvements include NoBlind, QuickSpectate, QuickTeamSwitsch, RestoreProps, a Keypress-Overlay and an extensive grenade and damage logging.";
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
"Type 'practiceutils' into the console to see all aviliable commands, which you can directly bind to keys.",
"'get_pos2' fixes the wrong height of 'get_pos' and the wrong angle from 'getpos_exact'.",
"In multiplayer multiple roles can be recorded at the same time. Ony player that is not nocliping gets recorded.",
"Invite friends and enable PositionTriangles to teach them lineups.",
"You can export a replay the save it for future sessions or to share the file.",
"Share your favorite lineups on CSAFAP HUB.",
"Enable SPOTTED to see how map geometry and clever positioning affects peeking."
];
/**
 * HOME page > Links (up to 4, two per row). Each is a pill: the name, `text` (a line or two about it) and under it the
 * address, which is `url` without "https://" and "www.". Clicking prints `url` to the console.
 */
const HOME_LINKS: readonly { name: string, text: string, url: string }[] = [
    { name: "DISCORD", text: "For discussions and questions about PracticeUtils join the CSAFAP discord server. Read the rules and behave.", url: "https://discord.com/invite/FdRTp3XaCG" },
    { name: "YOUTUBE", text: "Here you can see new WIP features before they get officially released to PracticeUtils.",                                    url: "https://www.youtube.com/@xLeiti" },
    { name: "CSAFAP HUB", text: "The all-in-one CS2 library for meta nades, strategies, instant cheat sheets, gameplay guides and much more.",                                    url: "https://csafap.com" },
];
/** HOME page > Shoutouts (up to 6): at the bottom of the page under their heading, stops on one line, the name above, the text below. */
const HOME_SHOUTOUTS: readonly { name: string, text: string }[] = [
    { name: ".FNScence", text: "Check out the 'CSAFAP HUB' website and his youtube channel for hundreds of grenade lineups and advanced strategies! His work brought me into cs2 configs." },
    { name: "SneakyBikiMeh", text: "Helped a lot with feedback, ideas and styling. Watch out for 'Pragwee' - another cfg + cs_script project pushing the limits of what's possible." },
    { name: "Mii Fanboy", text: "Check out his cs_script tutorial series on youtube. Episode 10 'Run your scripts in any map easily' inspired me to create PracticeUtils." },
    { name: "ValveResourceFormat", text: "Thanks to all the people working on the 'Source 2 Viewer'. Developing this script wouldn't be possible without their amazing work." },
    { name: "Aveyo", text: "I learned some advanced console tech from his cfgs. The logflag toggle is stolen from his benchmark config." },
    { name: "LLMs", text: "Deepseek and Claude were used to speed up the Development. Kokoro was used to generate the AI voices." },
];
const HOME_MAX_LINKS = 4;
const HOME_MAX_SHOUTOUTS = 6;
/** Words `settings --keypresses` accepts besides the numbers (true / false keep working for old configs). */
const KEYPRESS_MODE_WORDS: Record<string, number> = {
    off: KEYPRESS_OFF, false: KEYPRESS_OFF, no: KEYPRESS_OFF,
    spec: KEYPRESS_SPEC_ONLY, "spec-only": KEYPRESS_SPEC_ONLY, specs: KEYPRESS_SPEC_ONLY,
    on: KEYPRESS_ON, true: KEYPRESS_ON, yes: KEYPRESS_ON,
};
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
const LONG_WEAPONS = new Set([
    "IconAk47", "IconAwp", "IconM4a1", "IconM4a1Silencer", "IconM4a1SilencerOff", "IconSg556",
    "IconAug", "IconGalilar", "IconFamas", "IconScar20", "IconG3sg1", "IconSsg08",
    "IconM249", "IconNegev", "IconNova", "IconXm1014", "IconSawedoff",
]);
const MEDIUM_WEAPONS = new Set([
    "IconMp9", "IconMp7", "IconMp5sd", "IconUmp45", "IconP90", "IconBizon",
    "IconMac10", "IconMag7",
]);
const SHORT_WEAPONS = new Set([
    "IconGlock", "IconUspSilencer", "IconUspSilencerOff", "IconHkp2000", "IconP250", "IconDeagle",
    "IconRevolver", "IconElite", "IconFiveseven", "IconTec9", "IconCz75a", "IconFall", "IconMelee",
]);
const KILL_ALL_GRENADES_CMD = [...GRENADE_CLASSES, "inferno"].map(cls => `ent_fire ${cls} kill;`).join("");
const THROW_TYPE_RE = /^(w|a|s|d|wa|aw|wd|dw|sa|as|sd|ds)?(stand|jump)(duck)?$/;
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
const ARMOR_STATES: ArmorState[] = ["none", "kevlar", "helmet"];
const ARMOR_STATE_NAME: Record<ArmorState, string> = { none: "No armor", kevlar: "Kevlar", helmet: "Kevlar + Helmet" };
const ARMOR_STATE_CLASS: Record<ArmorState, string> = { none: "ArmorNone", kevlar: "ArmorKevlar", helmet: "ArmorHelmet" };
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
const KNIFE_KEY_SET = new Set(KNIFE_KEYS);
const WEAPON_MENU_TILE_KEYS = [...WEAPON_MENU_ITEMS, ...KNIFE_KEYS];
const NBSP = "\u00A0";
const MAX_ZONES = 6;
const ZONE_COLORS = [[0, 255, 0], [0, 255, 255], [255, 255, 0], [255, 128, 0], [255, 0, 255], [255, 80, 80]];
const ZONE_NAMES = ["Green", "Cyan", "Yellow", "Orange", "Magenta", "Red"];
const SCAN_YAW_STEP = 1;
const SCAN_PITCH_STEP = 1;
const SCAN_STEP_STEP = 0.02;
const SCAN_YAW_MIN = 1;
const SCAN_YAW_MAX = 90;
const SCAN_PITCH_MIN = 1;
const SCAN_PITCH_MAX = 90;
const SCAN_STEP_MIN = 0.02;
const SCAN_STEP_MAX = 5;
/** Grenades the RETHROW HISTORY keeps; its top row has one dot per grenade (pu_rh_dot_0..29 in the layout). */
const MAX_GRENADE_HISTORY = 30;
const MAX_EXECUTE_SLOTS = 10;
/** REPLAY MANAGE timeline: grenade marks per row (pu_rm_mark_<row>_0..N-1); a recording's later grenades are not marked. */
const MANAGE_TIMELINE_MARKS = 12;
/**
 * REPLAY MANAGE timeline: its full width is MANAGE_TIMELINE_INTERVALS steps of whole seconds, just enough for the longest
 * recording; the header has a tick at every step (pu_rm_ticks: rm_tick_0..4).
 */
const MANAGE_TIMELINE_INTERVALS = 4;
/**
 * The colour of each row of the two MANAGE menus (REPLAY: P1..P10, POS UTIL: positions 1..10): its swatch / number badge
 * and what is drawn for it in the world (path, triangle), see-through unless its row is selected. The css swatch classes
 * PuTable__Swatch--1..10 (section 7g) use the same values.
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
/** MANAGE menus: alpha (0-255) of what is drawn for the rows that are not selected (see-through, so the selected one stands out). */
const MANAGE_OTHER_ALPHA = 35;
/**
 * MANAGE menus: how long a see-through line lasts: exactly one tick (1/64 s, exact in float), and it is drawn again every tick.
 * So there is always the same number of copies on top of each other. Lines that outlive the next draw (as the opaque ones do)
 * would double up for a moment at every draw: invisible when opaque, a flicker when see-through.
 */
const MANAGE_SEE_THROUGH_LINE_SECONDS = 1 / 64;
const MAX_MESSAGES = 20;
const HUD_SYNC_RATE = 3;
const WEAPON_MENU_REFRESH_INTERVAL = 0.5;
// --- Inputs ------------------------------------------------------------------------------
/** Every input a pawn reports. Each `CSInputs` value is one bit, so a set of inputs is a bit mask of them. */
const ALL_INPUTS: readonly CSInputs[] = [
    CSInputs.FORWARD, CSInputs.BACK, CSInputs.LEFT, CSInputs.RIGHT, CSInputs.WALK, CSInputs.DUCK, CSInputs.JUMP,
    CSInputs.USE, CSInputs.ATTACK, CSInputs.ATTACK2, CSInputs.RELOAD, CSInputs.SHOW_SCORES, CSInputs.LOOK_AT_WEAPON,
];
/** Bits a mask of `ALL_INPUTS` can use. */
const INPUT_MASK_BITS = 13;

/**
 * The inputs a pawn has down this tick, as a `CSInputs` bit mask: held at the end of the tick, or pressed at some point during
 * it. That is what subtick acts on: a tap that starts and ends within one tick still counts (a click shorter than a tick fires).
 */
function readInputs(pawn: CSPlayerPawn): number {
    let inputs = 0;
    for (const input of ALL_INPUTS) if (pawn.IsInputPressed(input) || pawn.WasInputJustPressed(input)) inputs |= input;
    return inputs;
}

/** The keys the keypress overlay shows: its panel per input. */
const KEYPRESS_KEYS: readonly { panelId: string, input: CSInputs }[] = [
    { panelId: "pu_key_w",     input: CSInputs.FORWARD },
    { panelId: "pu_key_a",     input: CSInputs.LEFT },
    { panelId: "pu_key_s",     input: CSInputs.BACK },
    { panelId: "pu_key_d",     input: CSInputs.RIGHT },
    { panelId: "pu_key_space", input: CSInputs.JUMP },
    { panelId: "pu_key_shift", input: CSInputs.WALK },
    { panelId: "pu_key_ctrl",  input: CSInputs.DUCK },
    { panelId: "pu_key_m1",    input: CSInputs.ATTACK },
    { panelId: "pu_key_m2",    input: CSInputs.ATTACK2 },
];

// --- Teams (values of `GetTeamNumber()`) -----------------------------------------------
const HOST_SLOT = 0;
const TEAM_UNASSIGNED = 0;
const TEAM_SPECTATOR = 1;
const TEAM_T = 2;
const TEAM_CT = 3;
type PlayableTeam = typeof TEAM_T | typeof TEAM_CT;

// --- Timing & limits -----------------------------------------------------------
const DUCK_HINT_TICKS = 240;                // how long the "Press [Duck]" hint stays up
const WELCOME_TEXT_TICKS = 256;             // how long the welcome banner stays up
const LINEUP_EMPTY_HINT_TICKS = 120;        // "No lineups found" popup duration
const SCAN_SOUND_STOP_DELAY_TICKS = 32;     // grace period before restoring audio after a scan
const SCAN_HINT_KEEPALIVE_TICKS = 30;       // how often the scan hud-hint is re-shown
const SETTINGS_SYNC_INTERVAL_TICKS = 30;    // how often settings are pushed to the HUD
const HUD_LAYOUT_CACHE_SECONDS = 1.0;
const MAX_PLAYER_STATE_HISTORY = 15;
const MAX_SAVED_POSITIONS = 10;
const POSITION_PRECISION = 100000;          // saved coordinates/angles are rounded to 5 decimal places
const roundPosition = (n: number) => Math.round(n * POSITION_PRECISION) / POSITION_PRECISION;
const MAX_PLACED_BOTS = 9;

// --- Floating damage text --------------------------------------------------------
const FLOATING_TEXT_LIFESPAN = 1.1;
const FLOATING_TEXT_RISE = 55;
const FLOATING_TEXT_HEIGHT_STANDING = 64;
const FLOATING_TEXT_HEIGHT_DUCKING = 48;

// --- Flashbang exposure ------------------------------------------------------------
const FLASH_MAX_DISTANCE = 1500;
const FLASH_REPORT_THRESHOLD = 0.05;        // exposures shorter than this are not reported
const FLASH_MIN_DURATION = 0.05;            // used when the flash is behind the player
/** Maximum blind time by the angle between the player's view and the flash (first match wins). */
const FLASH_ANGLE_TIERS = [
    { maxAngle: 53,  duration: 4.0 },
    { maxAngle: 72,  duration: 1.0 },
    { maxAngle: 101, duration: 0.2 },
];

// --- Spotted detection ---------------------------------------------------------------
const SPOTTED_PAIR_WINDOW_SECONDS = 5;      // second spotter counts only within this window
const SPOTTED_TARGET_HEIGHT_CROUCH = 27;
const SPOTTED_TARGET_HEIGHT_STAND = 36;

const EXPIRY_CHECK_INTERVAL = 0.5;
const MASTER_POSVIS_NAME = "prac_master_posvis";
const BEAM_ANCHOR_NAME = "prac_beam_anchor";
const BEAM_HELPER_NAME = "prac_beam_helper";
const CVAR_READ_INTERVAL = 1.0;
const DEG2RAD = Math.PI / 180;
const MAX_MSG_PARTS = 6;
const MSG_ICON_SLOT = 4;
const HUD_TYPE_CLASSES: Record<string, string> = {
    damage: "Damage", spotted: "Spotted", flash_hit: "FlashHit", strafe: "Strafe",
    smoke: "Smoke", flash: "Flash", he: "HE", molotov: "Molotov", decoy: "Decoy",
};
/**
 * The settings window's FEED page: the message feed's last FEED_HISTORY_MAX messages (HudMessageFeed.history), newest first,
 * FEED_PAGE_ROWS per page. One filter at a time (its button pu_feed_f_<id>): the message types it shows, null = all.
 */
const FEED_HISTORY_MAX = 200;
const FEED_PAGE_ROWS = 20;
const FEED_FILTERS: readonly { id: string, name: string, types: readonly string[] | null }[] = [
    { id: "all",     name: "ALL",      types: null },
    { id: "damage",  name: "DAMAGE",   types: ["damage"] },
    { id: "flash",   name: "FLASH",    types: ["flash_hit"] },
    { id: "airtime", name: "AIR TIME", types: GRENADE_DEFS.map(d => d.key) },
    { id: "spotted", name: "SPOTTED",  types: ["spotted"] },
    { id: "strafe",  name: "COUNTER-STRAFE", types: ["strafe"] },
];
/**
 * PrintCounterStrafe (CounterStrafeReporter). A shot is accurate while the player moves at most COUNTER_STRAFE_ACCURATE of the
 * weapon's top speed (the usual rule, still to check in the game). Green: stopped at most COUNTER_STRAFE_GOOD_MS before the
 * shot; orange: earlier; stopped more than COUNTER_STRAFE_MAX_MS before: standing still, no line. A shot within
 * COUNTER_STRAFE_BURST_GAP seconds of the player's last one belongs to the same burst: only the first is reported. The speeds
 * are kept for COUNTER_STRAFE_HISTORY seconds (longer than COUNTER_STRAFE_MAX_MS).
 */
const COUNTER_STRAFE_ACCURATE = 0.34;
const COUNTER_STRAFE_GOOD_MS = 100;
const COUNTER_STRAFE_MAX_MS = 500;
const COUNTER_STRAFE_BURST_GAP = 0.4;
const COUNTER_STRAFE_HISTORY = 0.6;
/**
 * Running speed (units / s) with each gun in hand, `scoped` while zoomed in. The game does not give the script these: they
 * are the weapon data's max player speed, still to check in the game. A weapon not listed (knife, grenades, Zeus, C4) is
 * never reported.
 */
const WEAPON_TOP_SPEEDS: Readonly<Record<string, { run: number, scoped?: number }>> = {
    weapon_glock: { run: 240 }, weapon_hkp2000: { run: 240 }, weapon_usp_silencer: { run: 240 }, weapon_elite: { run: 240 },
    weapon_p250: { run: 240 }, weapon_fiveseven: { run: 240 }, weapon_tec9: { run: 240 }, weapon_cz75a: { run: 240 },
    weapon_deagle: { run: 230 }, weapon_revolver: { run: 220 },
    weapon_nova: { run: 220 }, weapon_xm1014: { run: 215 }, weapon_sawedoff: { run: 210 }, weapon_mag7: { run: 225 },
    weapon_m249: { run: 195 }, weapon_negev: { run: 150 },
    weapon_mac10: { run: 240 }, weapon_mp9: { run: 240 }, weapon_mp7: { run: 220 }, weapon_mp5sd: { run: 235 },
    weapon_ump45: { run: 230 }, weapon_p90: { run: 230 }, weapon_bizon: { run: 240 },
    weapon_galilar: { run: 215 }, weapon_famas: { run: 220 }, weapon_ak47: { run: 215 }, weapon_m4a1: { run: 225 },
    weapon_m4a1_silencer: { run: 225 }, weapon_ssg08: { run: 230, scoped: 230 }, weapon_aug: { run: 220, scoped: 150 },
    weapon_sg556: { run: 210, scoped: 150 }, weapon_awp: { run: 200, scoped: 100 }, weapon_g3sg1: { run: 215, scoped: 120 },
    weapon_scar20: { run: 215, scoped: 120 },
};
const PRIMARY_WEAPON_NAMES = new Set([...SMG_NAMES, ...HEAVY_NAMES, ...RIFLE_NAMES]);
const SECONDARY_WEAPON_NAMES = new Set(PISTOL_NAMES);
const MOLOTOV_NAMES = new Set(["weapon_molotov", "weapon_incgrenade"]);
const THROW_SPEED_LEFT = 675.0;
const THROW_SPEED_RIGHT = 202.5;
const THROW_SPEED_BOTH = 438.75;
/** The horizontal speed (units / s) of a W / A / S / D jump throw when the click is let go: the first tick of the key. */
const THROW_WASD_RELEASE_SPEED = 30;
/** How far the horizontal speed when the click is let go may be off 0 (standing) or THROW_WASD_RELEASE_SPEED. */
const THROW_RELEASE_SPEED_TOLERANCE = 0.1;
/** fov_cs_debug of the toolbar's ZOOM and of the EXPORT TO CSAFAP pictures CLOSE-UP and RELEASE HERE. */
const ZOOM_FOV = 40;
/** EXPORT TO CSAFAP: the line-up spot is looked for in this many seconds before the release of the reference throw. */
const CSAFAP_LINEUP_SECONDS = 10;
/** EXPORT TO CSAFAP: standing still is on the ground and at most this fast (u/s). */
const CSAFAP_STILL_SPEED = 0.1;
/** EXPORT TO CSAFAP: from the line-up to the release the aim stays this close to the aim at the release (degrees, pitch and yaw). */
const CSAFAP_AIM_TOLERANCE = 0.05;
/** EXPORT TO CSAFAP: two spots further apart than this (units) are different spots. */
const CSAFAP_SPOT_TOLERANCE = 1;
/** EXPORT TO CSAFAP: photo mode ends this long after screenshot_callback (seconds), so the HUD is not back in the screenshot. */
const CSAFAP_AFTER_SCREENSHOT = 0.5;
/** EXPORT TO CSAFAP: RESULT rethrows only these grenades (the projectile classes), the others show their trail only. */
const CSAFAP_RESULT_RETHROWN = new Set(["smokegrenade_projectile", "molotov_projectile", "incgrenade_projectile"]);
/** EXPORT TO CSAFAP: STAND HERE without a wall next to the line-up spot looks straight down. */
const CSAFAP_FEET_PITCH = 89;
/** EXPORT TO CSAFAP, STAND HERE: a wall this close to the middle of the feet (units, level) is next to the line-up spot. */
const CSAFAP_WALL_RANGE = 40;
/** EXPORT TO CSAFAP, STAND HERE: the walls are looked for with this many level traces all around, this high above the feet. */
const CSAFAP_WALL_RAYS = 16;
const CSAFAP_WALL_TRACE_HEIGHT = 32;
/** EXPORT TO CSAFAP, STAND HERE: a surface whose normal points up or down more than this (its z) is no wall. */
const CSAFAP_WALL_MAX_NORMAL_Z = 0.7;
/** EXPORT TO CSAFAP, STAND HERE: hits whose normals are closer than 20 degrees are the same wall. */
const CSAFAP_SAME_WALL_COS = Math.cos(20 * DEG2RAD);
/** EXPORT TO CSAFAP, STAND HERE: two walls make a corner when they meet at 45 to 135 degrees. */
const CSAFAP_CORNER_COS = Math.cos(45 * DEG2RAD);
/** EXPORT TO CSAFAP, STAND HERE: the standing eye above the feet (units). */
const CSAFAP_EYE_HEIGHT = 64;
/**
 * The EXPORT TO CSAFAP checklist, one row each in this order (pu_ce_row_N; the names and photo icons are in the layout).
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
const JUMP_HEIGHT = 25.90625;
const JUMP_HEIGHT_DUCK = 26.21875;
const JUMP_VEL_Z = 273.48783;
const JUMP_VEL_Z_DUCK = 277.39408;
const JUMP_FORWARD_OFFSET = 2.89310;
const JUMP_FORWARD_VEL = 37.5;
const ARM_REACH_DISTANCE = 16.0;
const GRENADE_MAX_LIFETIME_G = 15.0;
const MAX_SCAN_TICKS = 800;
const MAX_SPAWN_COMMANDS_PER_TICK = 10;
const MAX_TELEPORT_COMMANDS_PER_TICK = 15;
const MAX_EXPORT_COMMANDS_PER_TICK = 10;          // replay export: console lines written per tick
const MAX_CONSOLE_COMMAND_LENGTH = 510;           // cs2 console commands may not be longer than this
// `echoln practiceutils --recimport p10 ` is 37 chars; 440 data chars (+ up to 7 merged from a tiny last chunk) stay far below the limit
const REPLAY_EXPORT_CHUNK_CHARS = 440;
/** Between "clear" and the console's first new line: settings export, replay export. */
const CONSOLE_CLEAR_DELAY_TICKS = 3;
const REPLAY_EXPORT_CONSOLE_HOLD_TICKS = 18;      // the full export bar stays visible this long before the console opens
const REPLAY_IMPORT_FINISH_HOLD_TICKS = 24;       // the full import bar stays visible this long before the menu closes
const REPLAY_BAR_STEPS = 100;                     // progress bar fill classes P0..P100 = 1% steps (see css, section 7f)
const REPLAY_BAR_MIN_STEP = 0.6;                  // progress bar: minimum fill speed in % per tick
const REPLAY_BAR_EASE = 0.18;                     // progress bar: share of the remaining distance covered per tick
// Engine log channels are silenced while the export menu is open, so "Save to Log" only contains the export lines.
const REPLAY_LOG_QUIET_COMMANDS = [
    `log_flags General -donotecho`,
    `log_flags Console InputService Developer DeveloperVerbose VScript BuildSparseShadowTree stringtables +donotecho`,
    `log_flags SignonState SteamNetSockets NetSteamConn Networking Client Server Host HostStateManager +donotecho`,
    `log_flags ResourceSystem MaterialSystem RenderSystem WorldRenderer SceneSystem SceneFileCache AnimResource +donotecho`,
    `log_flags SteamAudio SndOperators SoundSystem SoundSystemLowLevel EngineServiceManager CS2BombDamage +donotecho`,
    `log_flags "SV CommandQueue" "CL CommandQueue" "Command Queue Events" "Command Queue SAMPLES" "Localization System" +donotecho`,
    `log_flags Prediction Shooting Missions RenderPipelineCsgo +donotecho`,
];
// Run when the export menu closes (restore the log_flags).
const REPLAY_LOG_RESTORE_COMMANDS = [
    `log_flags "Command Queue SAMPLES" "Command Queue Events" "SV CommandQueue" "CL CommandQueue" -donotecho`,
    `log_flags Prediction Shooting Missions +donotecho`,
    `log_flags SteamAudio SndOperators SoundSystem SoundSystemLowLevel EngineServiceManager CS2BombDamage -donotecho`,
    `log_flags ResourceSystem MaterialSystem RenderSystem WorldRenderer SceneSystem SceneFileCache AnimResource -donotecho`,
    `log_flags SignonState SteamNetSockets NetSteamConn Networking Client Server Host HostStateManager -donotecho`,
    `log_flags InputService Developer DeveloperVerbose VScript BuildSparseShadowTree stringtables Console General -donotecho`,
];
const REPLAY_IMPORT_START_TIMEOUT_TICKS = 32;    // no `--recimport_start` this soon after exec_async -> file not found
const REPLAY_IMPORT_STALL_SECONDS = 5.0;          // no new line for this long mid-import -> file is incomplete
const REPLAY_MAX_IMPORT_LINES = 200000;           // sanity limit for the line count in the file header
const REPLAY_DIR = "practiceutils/replays";       // below cfg/
const SQUARE_SIZE = 40;
const SQUARE_HEIGHT_OFFSET = 12;
/** Corner i of a spawn square, in units of half the square size (relative to its center, before rotation). */
const SQUARE_CORNER_SIGNS: [number, number][] = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
/** Beam i is a fixed segment from its helper point to the anchor (0 0 0): the vector from corner i to corner i+1 is
 *  (anchor - helper), so helper i sits at minus that side vector. The beam is created at 0 0 0 and then teleported
 *  onto corner i. Rotating a square means rotating these offsets (see getSpawnSquareHelpers). */
const SQUARE_BEAM_OFFSETS: [number, number][] = [[0, -SQUARE_SIZE], [-SQUARE_SIZE, 0], [0, SQUARE_SIZE], [SQUARE_SIZE, 0]];
/** Position triangles are equilateral with the side of a spawn square; their first corner points the way the position was saved looking. */
const POS_TRIANGLE_RADIUS = SQUARE_SIZE / Math.sqrt(3);       // center to corner
const POS_TRIANGLE_HEIGHT_OFFSET = SQUARE_HEIGHT_OFFSET;
const POS_TRIANGLE_COLOR = { r: 255, g: 0, b: 0 };
/** The position number lies flat in the triangle. Text lying flat reads along its yaw (top of the digits to the left of it), so -90 puts the top of the digits toward the first corner. */
const POS_TRIANGLE_LABEL_YAW_OFFSET = -90;
const POS_TRIANGLE_LABEL_FONT_SIZE = 128;
/**
 * MANAGE menus, what they draw in the world (see DebugDraw.drawViewTriangle): a saved position (POS UTIL) and the start of a
 * recorded player (REPLAY) get a triangle around the spot, like a position triangle but with its sides MANAGE_MARK_GAP units
 * further out (so it lies just around the position triangle of the same spot), with an arrow on the front corner in the view
 * direction. The spots a grenade was thrown from get a smaller one. The position marks float as high over the feet position
 * as the position triangles (MANAGE_MARK_LIFT); the replay paths and their marks lie low, just over the floor (MANAGE_PATH_LIFT).
 */
const MANAGE_MARK_GAP = 2;
const MANAGE_MARK_RADIUS = POS_TRIANGLE_RADIUS + 2 * MANAGE_MARK_GAP;     // center to corner (twice the inradius)
const MANAGE_MARK_ARROW = 16;
const MANAGE_MARK_ARROW_HEAD = 6;
const MANAGE_THROW_RADIUS = 12;
const MANAGE_THROW_ARROW = 12;
const MANAGE_THROW_ARROW_HEAD = 5;
const MANAGE_MARK_LIFT = POS_TRIANGLE_HEIGHT_OFFSET;
const MANAGE_PATH_LIFT = 2;
const SPOTTED_FOV_DEG = 110;
const SPOTTED_HALF_FOV_COS = Math.cos((SPOTTED_FOV_DEG / 2) * DEG2RAD);
const SPOTTED_HALF_FOV_COS_SQ = SPOTTED_HALF_FOV_COS * SPOTTED_HALF_FOV_COS;
const SPOTTED_CHECK_INTERVAL = 1;
const SPOTTED_STICKY_SECONDS = 0.5;
const SPOTTED_MAX_DISTANCE = 8192;
const SPOTTED_MAX_DIST_SQ = SPOTTED_MAX_DISTANCE * SPOTTED_MAX_DISTANCE;
const SPOTTED_POINTS_CROUCH: [number, number, number, boolean][] = [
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
const SPOTTED_POINTS_STAND: [number, number, number, boolean][] = [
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
const BALLOON_MODEL = "models/props/de_overpass/balloon.vmdl";
/** The noblind balloon stands this far below what it protects, which then sits inside it. */
const NOBLIND_BALLOON_DROP = 210;
/** How visible the balloons are in debug mode (0-255). */
const NOBLIND_BALLOON_DEBUG_ALPHA = 90;
const POSVIS_MODEL = "models/props/de_nuke/hr_nuke/metal_pipe_001/metal_pipe_001c_valve_handle_low.vmdl";
const HUD_LAYOUT_NAME = "practiceutils_layout";
const HUD_LAYOUT_PATH = "cfg/practiceutils/practiceutils.vxml_c";
const PU_TOOLBAR_CATEGORIES = [
    { id: "cat_pos", group: "pu_group_pos", buttons: [
            "pu_btn_savepos", "pu_btn_loadpos", "pu_btn_back", "pu_btn_pos_manage", "pu_btn_clear_all",
            "pu_btn_tp", "pu_btn_swap", "pu_btn_banish",
            "pu_btn_placebots", "pu_btn_kickbots",
        ]},
    { id: "cat_bots", group: "pu_group_bots", buttons: [
            "pu_btn_attack", "pu_btn_attack2", "pu_btn_use", "pu_btn_duck", "pu_btn_bot_mimic_tb", "pu_btn_mimic_yaw_tb",
            "pu_btn_place",
            "pu_btn_banish_b", "pu_btn_placebots_b", "pu_btn_kickbots_b",
        ]},
    { id: "cat_misc", group: "pu_group_misc", buttons: [
            "pu_btn_noclip", "pu_btn_clear_nades", "pu_toggle_godmode_tb", "pu_toggle_autoregen_tb",
            "pu_toggle_mending_tb", "pu_btn_repair_props", "pu_toggle_autorepair_props_tb",
        ]},
    { id: "cat_rethrow", group: "pu_group_rethrow", buttons: [
            "pu_btn_rethrow_last", "pu_btn_rethrow_smoke", "pu_btn_rethrow_flash",
            "pu_btn_rethrow_he", "pu_btn_rethrow_molotov", "pu_btn_rethrow_decoy",
            "pu_btn_rethrow_history", "pu_btn_csafap",
        ]},
    { id: "cat_execute", group: "pu_group_execute", buttons: [
            "pu_btn_exec_record", "pu_btn_exec_replay", "pu_btn_exec_pause", "pu_btn_exec_loop",
            "pu_btn_exec_manage", "pu_btn_exec_clear_all",
            "pu_toggle_exec_countdown_tb", "pu_btn_exec_import", "pu_btn_exec_export",
        ]},
    { id: "cat_lineup", group: "pu_group_lineup", buttons: [
            "pu_btn_lineup_target", "pu_btn_lineup_scan", "pu_btn_lineup_menu",
            "pu_btn_lineup_dump", "pu_btn_lineup_clear",
        ]},
    { id: "cat_visuals", group: "pu_group_visuals", buttons: [
            "pu_btn_zoom", "pu_toggle_xray_tb", "pu_toggle_spawnsquares_tb", "pu_toggle_postriangles_tb",
            "pu_toggle_noblind_tb", "pu_btn_grenades", "pu_btn_impact_tb", "pu_btn_c4_dmg_tb",
        ]},
    { id: "cat_logging", group: "pu_group_logging", buttons: [
            "pu_toggle_print_damage_tb", "pu_toggle_print_flash_tb", "pu_toggle_print_nade_tb",
            "pu_toggle_print_spotted_tb", "pu_toggle_print_counterstrafe_tb",
        ]},
    { id: "cat_team", group: "pu_group_team", buttons: [] },
    { id: "cat_weaponmenu", group: "pu_group_weaponmenu", buttons: [] },
    { id: "cat_settings", group: "pu_group_settings", buttons: [] },
];
/**
 * The line above the toolbar about the selected category (while the category row has the focus) or button: one entry per
 * id in PU_TOOLBAR_CATEGORIES, with the toolbar's label in the comment. An empty text shows no line, and the setting
 * toolbar_help switches the line off.
 */
const TOOLBAR_HELP: Readonly<Record<string, string>> = {
    // categories
    cat_pos:                       "MANIPULATE PAWN POSITIONS",   // POS UTIL
    cat_bots:                      "MANIPULATE BOTS",   // BOTS UTIL
    cat_misc:                      "MISCELLANEOUS FEATURES",   // MISC
    cat_rethrow:                   "RETHROW GRENADES",   // RETHROW
    cat_execute:                   "RECORD AND EXECUTE REPLAYS",   // REPLAY
    cat_lineup:                    "AUTOMATICALLY FIND LINEUPS",   // LINEUPFINDER
    cat_visuals:                   "CHANGE VISUALS",   // VISUALS
    cat_logging:                   "CHANGE LOGGING IN THE MESSAGE FEED",   // LOGGING
    cat_team:                      "QUICKSWITCH TEAMS",   // CT / T (switch team)
    cat_weaponmenu:                "OPEN WEAPONS MENU",   // weapon menu (shop icon)
    cat_settings:                  "OPEN ADVANCED SETTINGS",   // settings (gear icon)
    // POS UTIL
    pu_btn_savepos:                "SAVE YOUR CURRENT POSITION",   // Save Pos
    pu_btn_loadpos:                "LOAD YOUR LAST SAVED POSITION",   // Load Pos
    pu_btn_back:                   "RETURN TO WHERE YOU WERE BEFORE YOUR LAST TELEPORT",   // Back
    pu_btn_pos_manage:             "MANAGE ALL SAVED POSTIONS",   // Manage
    pu_btn_clear_all:              "CLEAR ALL SAVED POSITIONS",   // Clear All
    pu_btn_tp:                     "TELEPORT ANY PAWN TO ANY PAWN OR POSITION",   // TP
    pu_btn_swap:                   "SWAP YOUR POSITION WITH THE PAWN YOU ARE LOOKING AT",   // Swap
    pu_btn_banish:                 "BANISH THE PAWN YOU ARE LOOKING",   // Banish
    pu_btn_placebots:              "PLACE BOTS ON ALL SAVED POSITIONS",   // Place Bots
    pu_btn_kickbots:               "KICK ALL BOTS",   // Kick Bots
    // BOTS UTIL
    pu_btn_attack:                 "TOGGLE ATTACK FOR THE BOT YOU ARE LOOKING AT",   // Attack
    pu_btn_attack2:                "TAP ATTACK2 FOR THE BOT YOU ARE LOOKING AT",   // Attack2
    pu_btn_use:                    "TOGGLE USE FOR THE BOT YOU ARE LOOKING AT",   // Use
    pu_btn_duck:                   "TOGGLE DUCK FOR THE BOT YOU ARE LOOKING AT",   // Duck
    pu_btn_bot_mimic_tb:           "TOGGLE BOT MIMIC",   // Mimic
    pu_btn_mimic_yaw_tb:           "TOGGLE BETWEEN A YAW MIMI OFFSET OF '0' AND '180'",   // Mimic Yaw
    pu_btn_place:                  "ADD AND PLACE A BOT WHERE YOU ARE LOOKING AT",   // Place
    pu_btn_banish_b:               "BANISH THE PAWN YOU ARE LOOKING",   // Banish
    pu_btn_placebots_b:            "PLACE BOTS ON ALL SAVED POSITIONS",   // Place Bots
    pu_btn_kickbots_b:             "KICK ALL BOTS",   // Kick Bots
    // MISC
    pu_btn_noclip:                 "TOGGLE NOCLIP",   // NoClip
    pu_btn_clear_nades:            "CLEAR ALL GRENADES",   // Clear Nades
    pu_toggle_godmode_tb:          "TOGGLE GODMODE",   // God
    pu_toggle_autoregen_tb:        "TOGGLE AUTOREGEN",   // Regen
    pu_toggle_mending_tb:          "TOGGLE KEVLAR-MENDING",   // Mending
    pu_btn_repair_props:           "RESTORE ALL BROKEN PROP_DYNAMIC ABD PROP_DOOR_ROTATING",   // Repair Props
    pu_toggle_autorepair_props_tb: "AUTORESTORE PROPS WHEN THEY BREAK",   // Autorepair Props
    // RETHROW
    pu_btn_rethrow_last:           "RETHROW YOUR LAST THROWN GRENADE",   // Last
    pu_btn_rethrow_smoke:          "RETHROW YOUR LAST THROWN SMOKE",   // Smoke
    pu_btn_rethrow_flash:          "RETHROW YOUR LAST THROWN FLASHBANG",   // Flash
    pu_btn_rethrow_he:             "RETHROW YOUR LAST THROWN HE-GRENADE",   // HE
    pu_btn_rethrow_molotov:        "RETHROW YOUR LAST THROWN MOLOTOV OR INCENDIARY",   // Molotov
    pu_btn_rethrow_decoy:          "RETHROW YOUR LAST THROWN DECOY",   // Decoy
    pu_btn_rethrow_history:        "HISTORY OF THE LAST 30 GRENADES THROWN BY ANY PLAYER",   // History
    pu_btn_csafap:                 "GUIDES YOU THROUGH CREATING A CSAFAP LINEUP",   // Export to CSAFAP
    // REPLAY
    pu_btn_exec_record:            "RECORD A NEW ROLE",   // Record
    pu_btn_exec_replay:            "START / ABORT A REPLAY",   // Replay
    pu_btn_exec_pause:             "PAUSE / UNPAUSE A REPLAY",   // Pause
    pu_btn_exec_loop:              "TOGGLE LOOP",   // Loop
    pu_btn_exec_manage:            "MANAGE ALL RECORDED ROLES",   // Manage
    pu_btn_exec_clear_all:         "CLEAR ALL RECORDED ROLES",   // Clear All
    pu_toggle_exec_countdown_tb:   "TOGGLE COUNTDOWN",   // Countdown
    pu_btn_exec_import:            "IMPORT A REPLAY",   // IMPORT
    pu_btn_exec_export:            "EXPORT A REPLAY",   // EXPORT
    // LINEUPFINDER
    pu_btn_lineup_target:          "DEFINE THE TARTGET ZONES",   // Target
    pu_btn_lineup_scan:            "START A SCAN",   // Scan
    pu_btn_lineup_menu:            "SCAN RESULTS",   // Results
    pu_btn_lineup_dump:            "DUMP SCAN RESULTS TO CONSOLE",   // Dump
    pu_btn_lineup_clear:           "CLEAR ALL ZONES AND SCAN RESULTS",   // Clear
    // VISUALS
    pu_btn_zoom:                   "TOGGLE ZOOM",   // Zoom
    pu_toggle_xray_tb:             "TOGGLE XRAY (SEE PAWNS THROUGH WALLS)",   // X-Ray
    pu_toggle_spawnsquares_tb:     "TOGGLE INTERACTABLE SPAWN-SQUARES",   // Spawns
    pu_toggle_postriangles_tb:     "TOGGLE INTERACTABLE POSITION-TRIANGLES",   // Pos
    pu_toggle_noblind_tb:          "TOGGLE NOBLIND (PREVENT FLASHBANHGS FROM BLINDING ANYONE)",   // NoBlind
    pu_btn_grenades:               "GRENADE VISUALS",   // Grenades
    pu_btn_impact_tb:              "TOGGLE WALLBANG IMPACT INFORMATION",   // Impact
    pu_btn_c4_dmg_tb:              "TOGGLE C4 DAMAGE PREVIEW",   // C4 DMG
    // LOGGING
    pu_toggle_print_damage_tb:     "TOGGLE DAMAGE LOGGING",   // Damage
    pu_toggle_print_flash_tb:      "TOGGLE FLASH DURATION LOGGING",   // Flash
    pu_toggle_print_nade_tb:       "TOGGLE GRENADE AIRTIME LOGGING",   // Throw
    pu_toggle_print_spotted_tb:    "TOGGLE SPOTTED LOGGING (SEE WHO SAW WHO FIRST)",   // Spotted
    pu_toggle_print_counterstrafe_tb: "TOGGLE COUNTER-STRAFE LOGGING (SPEED AT THE FIRST SHOT OF A BURST)",   // Strafe
};
const PU_TOOLBAR_TOGGLES: BoolSettingKey[] = [
    "xray", "postriangles", "spawnsquares", "noblind", "print_damage", "print_flash", "print_nade",
    "print_spotted", "print_counterstrafe", "godmode", "autoregen", "mending", "autorepair_props", "pip_preview", "grenade_trails", "follow_nades", "exec_countdown",
];
const ARROW_BLINK_TICKS = 20;
const BUTTON_FLASH_TICKS = 14;
const TOOLBAR_COMMAND_BUTTONS = new Map([
    ["pu_btn_loadpos",        ["loadpos", "--pos 1 --player me"]],
    ["pu_btn_back",           ["backpos"]],
    ["pu_btn_clear_all",      ["clearpos", ""]],
    ["pu_btn_swap",           ["swap"]],
    ["pu_btn_banish",         ["banish"]],
    ["pu_btn_banish_b",       ["banish"]],
    ["pu_btn_placebots",      ["placebots"]],
    ["pu_btn_placebots_b",    ["placebots"]],
    ["pu_btn_kickbots",       ["kickbots"]],
    ["pu_btn_kickbots_b",     ["kickbots"]],
    ["pu_btn_duck",           ["bot_duck"]],
    ["pu_btn_attack",         ["bot_attack"]],
    ["pu_btn_attack2",        ["bot_attack2_tap"]],
    ["pu_btn_use",            ["bot_use"]],
    ["pu_btn_place",          ["bot_place2"]],
    ["pu_btn_rethrow_last",   ["rethrow"]],
    ["pu_btn_rethrow_smoke",  ["rethrow", "smoke"]],
    ["pu_btn_rethrow_flash",  ["rethrow", "flash"]],
    ["pu_btn_rethrow_he",     ["rethrow", "he"]],
    ["pu_btn_rethrow_molotov",["rethrow", "molotov"]],
    ["pu_btn_rethrow_decoy",  ["rethrow", "decoy"]],
    ["pu_btn_lineup_menu",    ["lineup_menu"]],
    ["pu_btn_lineup_dump",    ["lineup_dump"]],
    ["pu_btn_lineup_clear",   ["lineup_clear"]],
]);
const TOOLBAR_ACTION_BUTTONS: Map<string, (pawn: CSPlayerPawn | null | undefined) => void> = new Map<string, (pawn: CSPlayerPawn | null | undefined) => void>([
    ["pu_btn_savepos", (pawn) => { if (pawn) positions.savePawnPosition(pawn); }],
    ["pu_btn_tp",      () => teleportMenu.openTeleportMenu()],
    ["pu_btn_pos_manage", () => positionManager.openMenu()],
    ["pu_btn_noclip", (pawn) => {
        if (!pawn) return;
        const on = !pawn.IsNoclipping();
        playersService.setNoclip(pawn, on);
        Feedback.click(`> Noclip ${on ? "ON" : "OFF"}.`);
    }],
    ["pu_btn_clear_nades", () => {
        GrenadeCatalog.killAllGrenades();
        Feedback.click("> Cleared all grenades.");
    }],
    ["pu_btn_repair_props", () => propRestorer.repairProps()],
    ["pu_btn_zoom", (pawn) => {
        if (!pawn) return;
        toolbar.zoomState = !toolbar.zoomState;
        TextUtil.hostCommand(`fov_cs_debug ${toolbar.zoomState ? ZOOM_FOV : 0}`);
        Feedback.click(`> Zoom ${toolbar.zoomState ? `ON (fov ${ZOOM_FOV})` : "OFF (fov 0)"}.`);
    }],
    ["pu_btn_c4_dmg_tb", () => cvars.toggleC4Dmg()],
    ["pu_btn_impact_tb", () => cvars.toggleImpact()],
    ["pu_btn_bot_mimic_tb", () => cvars.toggleBotMimic()],
    ["pu_btn_mimic_yaw_tb", () => cvars.toggleMimicYaw()],
    ["pu_btn_grenades", () => grenadeVisuals.openMenu()],
    ["pu_btn_rethrow_history", () => grenadeHistoryService.openGrenadeHistoryMenu()],
    ["pu_btn_csafap",          () => csafap.openMenu()],
    ["pu_btn_exec_record",     () => recorder.handleRecordAction()],
    ["pu_btn_exec_replay",     () => recorder.handleReplayAction()],
    ["pu_btn_exec_pause",      () => recorder.handlePauseAction()],
    ["pu_btn_exec_loop",       () => recorder.handleLoopAction()],
    ["pu_btn_exec_manage",     () => replayManager.openMenu()],
    ["pu_btn_exec_clear_all",  () => recorder.handleClearAllAction()],
    ["pu_btn_exec_import",     () => replayTransfer.openImportMenu()],
    ["pu_btn_exec_export",     () => replayTransfer.openExportMenu()],
    ["pu_btn_lineup_target",   () => lineupMenus.openTargetMenu()],
    ["pu_btn_lineup_scan",     () => lineupMenus.openScanSetupMenu()],
]);

/**
 * The host's crosshair cvars a static cross (cl_crosshairstyle 4) uses, read when EXPORT TO CSAFAP opens (CrosshairReader),
 * in this order, and the whole numbers each is read for. The style 2 ones (cl_crosshair_dynamic_*) don't change a static cross.
 */
const CROSSHAIR_CVARS: [name: string, min: number, max: number][] = [
    ["cl_crosshair_screen_height", 240, 4320],
    ["cl_crosshair_drawoutline", 0, 2],
    ["cl_crosshair_gap", 0, 100],               // below 0 looks like 0, above 100 makes no sense: not found, 0 is used
    ["cl_crosshair_length", 0, 255],
    ["cl_crosshair_recoil", 0, 1],
    ["cl_crosshair_t", 0, 1],
    ["cl_crosshair_thickness", 0, 32],
    ["cl_crosshaircolor_a", 0, 255],
    ["cl_crosshaircolor_b", 0, 255],
    ["cl_crosshaircolor_g", 0, 255],
    ["cl_crosshaircolor_r", 0, 255],
    ["cl_crosshairdot", 0, 1],
    ["cl_crosshairoutline_a", 0, 255],
    ["cl_crosshairoutline_b", 0, 255],
    ["cl_crosshairoutline_g", 0, 255],
    ["cl_crosshairoutline_r", 0, 255],
    ["cl_crosshairstyle", 0, 9],
];

/**
 * EXPORT TO CSAFAP: the crosshair in photo mode, the zoomed one at fov ZOOM_FOV (CLOSE-UP, RELEASE HERE). The same cvars
 * as CROSSHAIR_CVARS; the host's own are set back in this order. The screen height has to come first.
 */
const CSAFAP_CROSSHAIR = "cl_crosshair_screen_height 1024;cl_crosshairstyle 4;cl_crosshair_drawoutline 0;cl_crosshair_gap 2;cl_crosshair_length 4;cl_crosshair_thickness 2;cl_crosshair_recoil 0;cl_crosshair_t 0;cl_crosshairdot 0;cl_crosshaircolor_r 0;cl_crosshaircolor_g 255;cl_crosshaircolor_b 0;cl_crosshaircolor_a 255;cl_crosshairoutline_r 0;cl_crosshairoutline_g 0;cl_crosshairoutline_b 0;cl_crosshairoutline_a 255";
const CSAFAP_CROSSHAIR_ZOOM = "cl_crosshair_screen_height 1024;cl_crosshairstyle 4;cl_crosshair_drawoutline 1;cl_crosshair_gap 5;cl_crosshair_length 10;cl_crosshair_thickness 4;cl_crosshair_recoil 0;cl_crosshair_t 0;cl_crosshairdot 0;cl_crosshaircolor_r 0;cl_crosshaircolor_g 255;cl_crosshaircolor_b 0;cl_crosshaircolor_a 255;cl_crosshairoutline_r 0;cl_crosshairoutline_g 0;cl_crosshairoutline_b 0;cl_crosshairoutline_a 255";
/** [INSPECT] in photo mode: the colour of CSAFAP_CROSSHAIR(_ZOOM) red instead. */
const CSAFAP_CROSSHAIR_RED = "cl_crosshaircolor_b 0;cl_crosshaircolor_r 255;cl_crosshaircolor_g 0";

const COMMAND_HELP: [command: string, description: string][] = [
    ["practiceutils", "Show this help."],
    ["lineup_target [1-6]", "Open target zone editor (optionally preselects zone)."],
    ["lineup_scan", "Open scan setup (yaw/pitch/step). Throw a grenade to begin."],
    ["lineup_abort", "Abort a running scan (console command — use while scanning)."],
    ["lineup_menu", "Open/close the lineup results menu."],
    ["lineup_dump", "Print all found lineups into the console."],
    ["lineup_clear", "Clear all zones and lineup results."],
    ["rethrow_history", "Open/close the grenade rethrow history menu."],
    ["screenshot_callback", "Bind it together with your screenshot key, e.g. bind f12 \"<what f12 runs now>; screenshot_callback\": EXPORT TO CSAFAP's photo mode then ends half a second after the screenshot."],
    ["loadpos --pos <n> --player <name>", "Teleport a player to a saved position (use TP menu for interactive selection)."],
    ["backpos", "Teleport back to where you were before your last teleport (again: back there)."],
    ["spawnsquares [on/off] [keepangle]", "Toggle spawn squares (optional keepAngle)."],
    ["postriangles [on/off] [keepangle]", "Toggle position triangles (optional keepAngle)."],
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
    ["printspotted [on/off]", "Print a chat message when a player spots an enemy."],
    ["printcounterstrafe [on/off]", "Toggle counter-strafe reporting (speed at the first shot of a burst)."],
    ["clearpos [index]", "Clear saved position(s). Without index clears all."],
    ["managepos", "Open/close the position MANAGE menu: teleport to saved positions, delete them, see where they are."],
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
    ["execute_record", "Start/stop recording an execute."],
    ["execute_play", "Start the replay of the active recordings, or abort the running one (also its countdown)."],
    ["execute_pause", "Pause / unpause the running replay."],
    ["execute_loop [on/off]", "Toggle LOOP: the replay starts over when it ends or all its bots are dead."],
    ["execute_manage", "Open/close the MANAGE menu: switch recorded players on/off, delete them, see their paths."],
    ["execute_clear_last", "Clear the last recorded execute."],
    ["execute_clear_all", "Clear all recorded executes."],
    ["settings [--setting value ...]", "View or change settings."],
    ["settings --addspawn { ... }", "Add/update a custom spawn."],
    ["settings --clearspawns", "Remove all custom spawns for this map."],
    ["prac_toolbar", "Toggle the on-screen toolbar (bind to a key!)."],
    ["menu_left",  "Navigate left / select previous item in the active menu."],
    ["menu_right", "Navigate right / select next item in the active menu."],
    ["menu_use",   "Activate the selected item in the active menu."],
    ["prac_toolbar_focus", "Toggle toolbar focus row."],
    ["prac_teleport", "Open/close the Teleport menu directly."],
    ["prac_settings", "Toggle the fullscreen settings window."],
    ["-prac_hud", "Close the toolbar and settings window."],
    ["-practiceutils", "Clean up all entities created by the script."],
    ["weaponmenu / wmenu", "Open/close the weapon/buy menu. Every player can open its own with .weaponsmenu in the chat."],
];

// ============================================================================
// CLASSES
// ============================================================================
/** Plays UI/feedback sounds and lists the sound resources to precache. */
class Sounds {
    /** Plays a UI sound for ONE player (a client command, so only that player hears it). Default: the host. */
    static playSound(name: string, slot: number = HOST_SLOT) {
        if (!SETTINGS.play_sounds.value) return;
        const path = SOUNDS[name];
        if (!path) return;
        Console.ClientCommand(slot, `play ${Sounds.resolveSoundPath(path)}`);
    }

    private static resolveSoundPath(path: string): string { return path.startsWith("sounds/") ? path : `cfg/${path}`; }

    static getCustomSoundResources() {
        return Object.values(SOUNDS).filter(p => !p.startsWith("sounds/")).map(Sounds.resolveSoundPath);
    }
}

/** Static lookup tables for grenade types, classes, icons and voice lines. */
class GrenadeCatalog {
    /** Where a grenade is and how it moves: what a rethrow needs to spawn it again. */
    static motionOf(projectile: Entity): Omit<NadeData, "type"> {
        return {
            position: projectile.GetAbsOrigin(),
            angles: projectile.GetAbsAngles(),
            velocity: projectile.GetAbsVelocity(),
            angularVelocity: projectile.GetAbsAngularVelocity(),
        };
    }

    static killAllGrenades() { Console.ServerCommand(KILL_ALL_GRENADES_CMD); }

    private static grenadeDefByClass(className: string | null | undefined): GrenadeDef | undefined { return className ? GRENADE_DEFS.find(d => className.includes(d.match)) : undefined; }

    static grenadeDefByType(type: GrenadeType): GrenadeDef | undefined { return GRENADE_DEFS.find(d => CSGrenadeType[d.typeName as keyof typeof CSGrenadeType] === type); }

    /** The css class that tints by grenade (GrenadeDef.key): NadeSmoke / NadeHe / NadeDecoy / NadeFlash / NadeMolotov. */
    static cssClass(key: string): string { return `Nade${key.charAt(0).toUpperCase()}${key.slice(1)}`; }

    private static grenadeTypeOf(def: GrenadeDef) { return CSGrenadeType[def.typeName as keyof typeof CSGrenadeType]; }

    static getGrenadeIconType(className: string | null | undefined) { return GrenadeCatalog.grenadeDefByClass(className)?.key ?? "message"; }

    static getGrenadeTypeString(type: GrenadeType) { return GrenadeCatalog.grenadeDefByType(type)?.key ?? "last"; }

    /**
     * Every script-spawned grenade goes through here. A grenade spawned by the script lives one tick longer than
     * a hand-thrown one, so a fused one (flash, HE, molotov, incendiary) would detonate a tick too late, one
     * step further along its flight. It is detonated on the tick a hand-thrown one would be.
     * `detonateOnFuse` is off for the lineup scan, which ends its grenades itself on that tick.
     */
    static spawnProjectile(config: Parameters<typeof Instance.SpawnGrenadeProjectile>[0], detonateOnFuse: boolean = true) {
        const projectile = Instance.SpawnGrenadeProjectile(config);
        const fuseTicks = GrenadeCatalog.grenadeDefByType(config.type)?.fuseTicks;
        if (detonateOnFuse && projectile && fuseTicks) {
            scheduler.waitForTicks(fuseTicks - 1).then(() => { if (projectile.IsValid()) projectile.Detonate(); });
        }
        return projectile;
    }

    static getIconSizeClass(iconClass: string) {
        if (LONG_WEAPONS.has(iconClass)) return "Long";
        if (MEDIUM_WEAPONS.has(iconClass)) return "Medium";
        if (SHORT_WEAPONS.has(iconClass)) return "Short";
        return "Square";
    }

    static parseThrowType(typeStr: string | null | undefined) {
        const m = (typeStr || "").match(THROW_TYPE_RE);
        if (!m) return { moveDir: "", isJump: false, isDuck: false, isStand: false, valid: false };
        return {
            moveDir: m[1] || "",
            isJump: m[2] === "jump",
            isDuck: !!m[3],
            isStand: m[2] === "stand",
            valid: true,
        };
    }

    /** A throw type as shown: "LEFT-CLICK THROW", "RIGHT-CLICK DUCK S-A-JUMPTHROW", "LEFT+RIGHT-CLICK W-JUMPTHROW". */
    static formatThrowName(typeStr: string | null, clickStr: string | null): string {
        const info = GrenadeCatalog.parseThrowType(typeStr);
        if (!info.valid) return "THROW";
        const click = clickStr === "middle" ? "LEFT+RIGHT-CLICK" : clickStr === "right" ? "RIGHT-CLICK" : "LEFT-CLICK";
        const dir   = [...info.moveDir.toUpperCase()].map(key => `${key}-`).join("");
        return `${click}${info.isDuck ? " DUCK" : ""} ${dir}${info.isJump ? "JUMPTHROW" : "THROW"}`;
    }

    /** A classified throw as shown: its type, after MOVING or UNKNOWN when it is no known type ("UNKNOWN THROW": no keys seen). */
    static formatThrow(t: ThrowClass): string {
        const prefix = t.status === "moving" ? "MOVING " : t.status === "unknown" ? "UNKNOWN " : "";
        return prefix + GrenadeCatalog.formatThrowName(t.typeStr, t.clickStr);
    }

    // LINEUP: GRENADE HELPERS
    static grenadeClassToType(className: string | null | undefined) {
        const def = GrenadeCatalog.grenadeDefByClass(className);
        return def ? GrenadeCatalog.grenadeTypeOf(def) : CSGrenadeType.SMOKE;
    }
}

/** Stateless vector / angle / index math helpers. */
class MathUtil {
    static vecCopy(v: Vec3): Vec3 { return { x: v.x, y: v.y, z: v.z }; }

    static wrapIndex(i: number, n: number) { return ((i % n) + n) % n; }

    static pointAhead(origin: Vec3, dir: Vec3, dist: number): Vec3 {
        return { x: origin.x + dir.x * dist, y: origin.y + dir.y * dist, z: origin.z + dir.z * dist };
    }

    static clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }

    static cycleIndex(cur: number, d: number, tot: number) { return tot === 0 ? 0 : MathUtil.wrapIndex(cur + d, tot); }

    /** `a` - `b` in degrees, the short way round (-180 to 180): 359 and 1 are 2 apart. */
    static angleDelta(a: number, b: number): number { return MathUtil.wrapIndex(a - b + 180, 360) - 180; }

    static qAngleToForward(q: { pitch: number, yaw: number }): Vec3 {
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
     * Rotation around the vertical axis (radians, counter-clockwise seen from above, normalised to [-45, 45) degrees)
     * of something lying flat on the ground when placed with these entity angles, e.g. the spawn number text.
     * The local axis that points most vertically is the flat thing's normal. The other two lie in the ground plane, and
     * because a square looks the same every 90 degrees, the direction of either one gives the rotation. Angles that
     * don't lay anything flat (e.g. 0 0 0 with the normal already vertical) simply give their yaw.
     */
    static flatRotationFromAngles(ang: { pitch: number, yaw: number, roll?: number }): number {
        const p = ang.pitch * DEG2RAD, y = ang.yaw * DEG2RAD, r = (ang.roll ?? 0) * DEG2RAD;
        const sp = Math.sin(p), cp = Math.cos(p), sy = Math.sin(y), cy = Math.cos(y), sr = Math.sin(r), cr = Math.cos(r);
        // forward / right / up of the angles (same convention as the engine's AngleVectors)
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

    // LINEUP: PHYSICS HELPERS
    static getAdjustedForward(pitch: number, yaw: number): Vec3 {
        let p = pitch;
        if (p <= 90.0) { if (p < -90.0) p += 360.0; } else { p -= 360.0; }
        p -= (90.0 - Math.abs(p)) * 10.0 / 90.0;
        return MathUtil.qAngleToForward({ pitch: p, yaw });
    }

    // PRACTICE: FLASHBANG TRACKING
    static getSeverityColor(value: number, min: number, max: number, invert: boolean = false): string {
        let t = MathUtil.clamp((value - min) / (max - min), 0, 1);
        if (invert) t = 1.0 - t;
        if (t >= 0.75) return "Green";
        if (t >= 0.40) return "Yellow";
        if (t >= 0.15) return "Orange";
        return "Red";
    }
}

/** Stateless argument parsing and text formatting helpers. */
class TextUtil {
    static splitArgs(argStr: string | null | undefined): string[] { return (argStr ?? "").toString().trim().split(/\s+/).filter(Boolean); }

    static printToConsole(text: string) { Console.Log(text); }

    /**
     * A command for the host's own game (showconsole, clear, fov_cs_debug, ...): sent the way these work from the script, as an
     * alias that runs itself.
     */
    static hostCommand(command: string) {
        const alias = `pu_${command.split(" ")[0]}`;
        Console.ServerCommand(`alias ${alias} ${command}; ${alias}`);
    }

    static printToConsoleDebug(text: string) { 
        if(SETTINGS.debugmode.value)
            Console.Log(text); 
    }

    /** `m:ss`, the way the status panels show times. */
    static formatClock(totalSeconds: number) {
        const total = Math.max(0, Math.floor(totalSeconds));
        return `${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, '0')}`;
    }

    /** true / false for the usual on / off words, undefined for anything else. */
    static parseBool(raw: string | null | undefined): boolean | undefined {
        const val = (raw ?? "").toString().trim().toLowerCase();
        if (/^(true|1|on|yes)$/.test(val)) return true;
        if (/^(false|0|off|no)$/.test(val)) return false;
        return undefined;
    }

    /** No argument toggles the current state; otherwise on/true/1/yes switch on and everything else off. */
    static parseToggleState(argStr: string | null | undefined, currentState: boolean): boolean {
        if ((argStr ?? "").toString().trim() === "") return !currentState;
        return TextUtil.parseBool(argStr) === true;
    }

    static truncateName(name: string | null | undefined, max: number = 16): string {
        if (!name) return "";
        return name.length > max ? name.slice(0, max - 1) + "…" : name;
    }

    static boolText(v: boolean): string { return v ? "On" : "Off"; }

    /**
     * "n / total" with `n` padded by non-breaking spaces to the digits of `total` ("\u00a09 / 35", "10 / 35"): in a mono font the
     * "/" stays where it is while `n` changes.
     */
    static ofTotal(n: number, total: number): string {
        return `${String(n).padStart(String(total).length, "\u00a0")} / ${total}`;
    }

    /** The css icon class of a weapon class name (css section 4): weapon_m4a1_silencer -> IconM4a1Silencer, every knife -> IconMelee. */
    static weaponIconClass(weaponClass: string): string {
        if (WeaponService.isKnifeName(weaponClass)) return "IconMelee";
        const pascal = weaponClass.replace(/^weapon_/, "").split('_').filter(p => p.length > 0)
            .map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join('');
        return `Icon${pascal}`;
    }

    /** " [DUCK]" and/or " [weapon_name]" suffix used when printing saved positions. */
    static positionTags(entry: { ducking?: boolean, weapon?: string | null }): string {
        return `${entry.ducking ? " [DUCK]" : ""}${entry.weapon ? ` [${entry.weapon}]` : ""}`;
    }

    static parseNumberList(str: string, count: number, parseFn: (s: string) => number = parseFloat): number[] | null {
        const parts = str.trim().split(/\s+/);
        return parts.length === count ? parts.map(p => parseFn(p)) : null;
    }

    static parseAddSpawnArgs(argStr: string): Record<string, string> | null {
        const start = argStr.indexOf('{');
        const end = argStr.lastIndexOf('}');
        if (start === -1 || end === -1 || end <= start) return null;
        const content = argStr.substring(start+1, end).trim();
        const tokens = [];
        let current = '';
        let inQuotes = false;
        for (let i = 0; i < content.length; i++) {
            const ch = content[i];
            if (ch === '"') { inQuotes = !inQuotes; continue; }
            if (!inQuotes && ch === ' ') { if (current.length > 0) {
                    tokens.push(current);
                    current = '';
                } continue; }
            current += ch;
        }
        if (current.length > 0) tokens.push(current);
        const result: Record<string, string> = {};
        for (let i = 0; i < tokens.length; i+=2) {
            const key = tokens[i].toLowerCase();
            const value = tokens[i+1];
            if (key && value !== undefined) result[key] = value;
        }
        return result;
    }
}

/** A console message paired with the matching UI sound; used wherever an action reports its outcome. */
class Feedback {
    static report(message: string, sound: string) {
        TextUtil.printToConsole(message);
        Sounds.playSound(sound);
    }

    static error(message: string) { 
        Feedback.report(message, "error"); 
        hudLayouts.refreshHud("ErrorFeedback", `${message}`);
    }

    static click(message: string) { Feedback.report(message, "click"); }

    static success(message: string) { Feedback.report(message, "success"); }

    /** For any player: the host gets the console message and the sound, another player only the sound (the console is the host's). */
    static toPlayer(slot: number, message: string, sound: "click" | "success" | "error") {
        if (slot !== HOST_SLOT) Sounds.playSound(sound, slot);
        else if (sound === "error") Feedback.error(message);
        else Feedback.report(message, sound);
    }
}

/** Thin wrappers around the debug line / box drawing calls. */
class DebugDraw {
    /** How long a line lasts that is drawn again every tick (a little over one tick, 1/64 s). */
    static readonly TICK_LINE_SECONDS = 0.05;

    /** `alpha` (0-255): left out, the line is opaque as before. */
    static drawLine(v1: Vec3, v2: Vec3, r: number, g: number, b: number, dur: number = DebugDraw.TICK_LINE_SECONDS, alpha?: number) {
        Instance.DebugLine({ start: v1, end: v2, duration: dur, color: alpha === undefined ? { r, g, b } : { r, g, b, a: alpha } });
    }

    static drawBoxEdges(mn: Vec3, mx: Vec3, r: number, g: number, b: number, dur: number = DebugDraw.TICK_LINE_SECONDS, alpha?: number) {
        const c = [
            {x:mn.x,y:mn.y,z:mn.z}, {x:mx.x,y:mn.y,z:mn.z},
            {x:mx.x,y:mx.y,z:mn.z}, {x:mn.x,y:mx.y,z:mn.z},
            {x:mn.x,y:mn.y,z:mx.z}, {x:mx.x,y:mn.y,z:mx.z},
            {x:mx.x,y:mx.y,z:mx.z}, {x:mn.x,y:mx.y,z:mx.z},
        ];
        for (const [a, b2] of DebugDraw.BOX_EDGES) DebugDraw.drawLine(c[a], c[b2], r, g, b, dur, alpha);
    }

    /**
     * "Someone stands here and looks that way": a flat equilateral triangle around `center` with its first corner pointing
     * along `yaw` (degrees), like the position triangles, and an arrow that goes on from that corner, `arrow` units long with
     * a head of `head` units, in the same direction.
     */
    static drawViewTriangle(center: Vec3, yaw: number, radius: number, arrow: number, head: number,
                            r: number, g: number, b: number, dur: number = DebugDraw.TICK_LINE_SECONDS, alpha?: number) {
        const rad = yaw * DEG2RAD;
        const fx = Math.cos(rad), fy = Math.sin(rad);    // forward (the view direction on the ground)
        const sx = -fy, sy = fx;                         // sideways
        const at = (forward: number, side: number): Vec3 =>
            ({ x: center.x + fx * forward + sx * side, y: center.y + fy * forward + sy * side, z: center.z });
        const corners = [0, 120, 240].map(deg => {
            const a = deg * DEG2RAD;
            return at(Math.cos(a) * radius, Math.sin(a) * radius);
        });
        for (let k = 0; k < 3; k++) DebugDraw.drawLine(corners[k], corners[(k + 1) % 3], r, g, b, dur, alpha);
        const tipAt = radius + arrow;
        const tip = at(tipAt, 0);
        DebugDraw.drawLine(corners[0], tip, r, g, b, dur, alpha);
        DebugDraw.drawLine(tip, at(tipAt - head, head * 0.6), r, g, b, dur, alpha);
        DebugDraw.drawLine(tip, at(tipAt - head, -head * 0.6), r, g, b, dur, alpha);
    }

    /** Bottom ring, top ring, verticals (corner indices of `drawBoxEdges`). */
    private static readonly BOX_EDGES: readonly [number, number][] = [
        [0, 1], [1, 2], [2, 3], [3, 0],
        [4, 5], [5, 6], [6, 7], [7, 4],
        [0, 4], [1, 5], [2, 6], [3, 7],
    ];
}

/**
 * Thin wrappers over the non-deprecated entity APIs (`Entities.*` and `Entity.FireInput`).
 * Replaces the old `Instance.EntFireAtName / EntFireAtTarget / FindEntity* / ConnectOutput` calls.
 */
class EntityUtil {
    /** Fires `input` on every entity with this targetname (a trailing `*` wildcard is allowed). */
    static fireByName(name: string, input: string, options: FireInputOptions = {}) {
        Entities.FireInput({ name, input, ...options });
    }

    /** Shorthand for the `Kill` input. (A few legacy call sites keep the lowercase `"kill"` spelling via `fireByName`.) */
    static killByName(name: string) { EntityUtil.fireByName(name, "Kill"); }

    static fireOn(target: Entity, input: string, options: FireInputOptions = {}) {
        target.FireInput({ input, ...options });
    }

    static findByName(name: string): Entity | undefined { return Entities.FindByName(name)[0]; }

    static findByClass(className: string): Entity[] { return Entities.FindByClass(className); }

    static findFirstByClass(className: string): Entity | undefined { return Entities.FindByClass(className)[0]; }

    static onOutput(target: Entity, output: string, callback: OutputCallback): number | undefined {
        return Entities.ConnectOutput({ target, output, callback });
    }

    /** `ent_create` command for a HUD hint (`message` must not contain a `"`). */
    static hudHintCommand(name: string, message: string): string {
        return `ent_create env_hudhint { "message" "${message}" "targetname" "${name}" }`;
    }
}

/** Tick-based task queue (waitForTicks / waitUntil). */
class Scheduler {
    private tickTasks: { ticksRemaining: number, callback: (value?: void) => void }[] = [];

    waitForTicks(n: number): Promise<void> {
        return new Promise(r => this.tickTasks.push({ ticksRemaining: n, callback: r }));
    }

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

    /** Resolves every task that is due, in the order the tasks were scheduled (their continuations run after this tick's code). */
    runSchedulerTick() {
        const due: (() => void)[] = [];
        this.tickTasks = this.tickTasks.filter(task => {
            if (--task.ticksRemaining > 0) return true;
            due.push(task.callback);
            return false;
        });
        for (const resolve of due) resolve();
    }
}

/** Finds and validates players, bots and the host pawn; tracks the host position history. */
class PlayerService {
    worldEntity: Entity | null | undefined = null;

    /** Per human player slot: its state over the last MAX_PLAYER_STATE_HISTORY ticks, oldest first. */
    private stateHistories = new Map<number, PlayerState[]>();

    private _cachedHostPawn: CSPlayerPawn | null | undefined = null;

    private _cachedHostPawnTime = -1;

    getHostController(): CSPlayerController | undefined {
        const controller = Instance.GetPlayerController(HOST_SLOT);
        return this.isValidEnt(controller) ? controller : undefined;
    }

    getHostPawn() {
        const now = Instance.GetGameTime();
        if (this._cachedHostPawnTime === now) return this._cachedHostPawn;
        this._cachedHostPawnTime = now;
        const pawn = this.getHostController()?.GetPlayerPawn();
        this._cachedHostPawn = this.isValidEnt(pawn) ? pawn : null;
        return this._cachedHostPawn;
    }

    getValidPlayers() {
        return Instance.GetAllPlayerControllers().filter(p => p.IsValid() && p.IsConnected());
    }

    getBots() { return this.getValidPlayers().filter(c => c.IsBot()); }

    isValidEnt<T extends { IsValid(): boolean }>(e: T | null | undefined): e is NonNullable<T> { return !!(e && e.IsValid()); }

    isPawnDucking(pawn: CSPlayerPawn) { return pawn.IsDucking() || pawn.IsDucked(); }

    isPlayableTeam(team: number): team is PlayableTeam { return team === TEAM_T || team === TEAM_CT; }

    /** The team itself if it is T or CT, otherwise `fallback` (default: T). */
    normalizeTeam(team: number): PlayableTeam;
    normalizeTeam<F extends number>(team: number, fallback: F): PlayableTeam | F;
    normalizeTeam(team: number, fallback: number = TEAM_T): number { return this.isPlayableTeam(team) ? team : fallback; }

    teamLabel(team: number | undefined, other: string = "-") { return team === TEAM_T ? "T" : (team === TEAM_CT ? "CT" : other); }

    /** The css class that colours a team (TeamT / TeamCt); none for the others. */
    teamClass(team: number | undefined): string | null { return team === TEAM_T ? "TeamT" : (team === TEAM_CT ? "TeamCt" : null); }

    botAddCommand(team: PlayableTeam | null) { return team === TEAM_T ? "bot_add_t" : (team === TEAM_CT ? "bot_add_ct" : "bot_add"); }

    // Console snippet that puts a player at `pos` looking along `ang`, ready to paste into the console.
    setPosCommand(pos: Vec3, ang: { pitch: number, yaw: number, roll?: number }) {
        return `setpos ${pos.x} ${pos.y} ${pos.z}; setang ${ang.pitch} ${ang.yaw} ${ang.roll ?? 0}`;
    }

    /** The first player (or only bot, with `botsOnly`) whose name contains `nameFragment`, case-insensitive. */
    findPlayerByName(nameFragment: string | null | undefined, botsOnly: boolean = false): CSPlayerController | null {
        if (!nameFragment) return null;
        const searchStr = nameFragment.toString().toLowerCase();
        return this.getValidPlayers().find(p => (!botsOnly || p.IsBot()) && p.GetPlayerName().toLowerCase().includes(searchStr)) ?? null;
    }

    /**
     * Noclip on or off (the toolbar's NOCLIP; a teleport ends it). The host gets the game's `noclip` command (through an
     * alias; it takes effect after this tick), every other player SetMoveType.
     */
    setNoclip(pawn: CSPlayerPawn, on: boolean) {
        // By the controller, not the cached host pawn: right after a respawn the cache may still hold the pawn before it.
        if (pawn.GetPlayerController()?.GetPlayerSlot() === HOST_SLOT) TextUtil.hostCommand(`noclip ${on ? 1 : 0}`);
        else pawn.SetMoveType(on ? CSMoveType.NOCLIP : CSMoveType.WALK);
        // The host's command runs after this tick: the toolbar's NOCLIP ON / OFF follows then.
        scheduler.waitForTicks(2).then(() => toolbar.updateDynamicToolbarStates());
    }

    appendIfMoved(path: Vec3[], pos: Vec3, maxLen: number = Infinity) {
        const last = path[path.length - 1];
        if (last && last.x === pos.x && last.y === pos.y && last.z === pos.z) return;
        if (path.length < maxLen) path.push(MathUtil.vecCopy(pos));
    }

    getPawnSlot(pawn: CSPlayerPawn) {
        const pc = pawn.GetPlayerController();
        if (!this.isValidEnt(pc)) return -1;
        return pc.GetPlayerSlot();
    }

    closeBuyMenu(slot: number) {
        if (!Number.isInteger(slot) || slot < 0) return;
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

    getAimTraceEnd(pawn: CSPlayerPawn): Vec3 {
        const eye = pawn.GetEyePosition();
        const fwd = this.getEyeForward(pawn);
        const far = MathUtil.pointAhead(eye, fwd, 100);
        const hit = Instance.TraceLine({ start: eye, end: far, ignorePlayers: true });
        return hit.didHit ? hit.end : far;
    }

    /** The bodies that are held in place right now (parented to the world): the countdown's freeze. */
    private frozenPawns: CSPlayerPawn[] = [];

    /**
     * Holds the given bodies (default: the host's) in place, or lets them go again. Letting go without a list releases
     * everybody that is frozen. A body in noclip is not frozen.
     */
    togglePlayerFreeze(freeze: boolean, pawns?: CSPlayerPawn[]) {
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

    /** The slot's recent states, oldest first (empty for bots and players without a living pawn so far). */
    stateHistoryOf(slot: number): readonly PlayerState[] { return this.stateHistories.get(slot) ?? []; }

    /** Once per tick: the eye position, origin, view angles and duck state of every living human player. */
    updateStateHistories() {
        for (const controller of this.getValidPlayers()) {
            if (controller.IsBot()) continue;
            const pawn = controller.GetPlayerPawn();
            if (!this.isValidEnt(pawn) || !pawn.IsAlive()) continue;
            const slot = controller.GetPlayerSlot();
            let history = this.stateHistories.get(slot);
            if (!history) this.stateHistories.set(slot, history = []);
            history.push({ eyePos: pawn.GetEyePosition(), origin: pawn.GetAbsOrigin(), angles: pawn.GetEyeAngles(), ducking: this.isPawnDucking(pawn), team: pawn.GetTeamNumber() });
            if (history.length > MAX_PLAYER_STATE_HISTORY) history.shift();
        }
    }

    clearStateHistory(slot: number) { this.stateHistories.delete(slot); }

    getEyeForward(pawn: CSPlayerPawn): Vec3 { return MathUtil.qAngleToForward(pawn.GetEyeAngles()); }
}

/** Registers console commands and dispatches them by name. */
class CommandRegistry {
    private CheatCommandRegistry: Record<string, (argStr: string) => void> = {};

    registerCommand(name: string, callback: (argStr: string) => void) {
        this.CheatCommandRegistry[name] = callback;
        Console.RegisterCheatCommand(name, callback);
    }

    // HUD UI: TOOLBAR BUTTON ACTIONS
    invokeCommand(name: string, arg: string = "") {
        const handler = this.CheatCommandRegistry[name];
        if (handler) handler(arg);
    }

    registerToggleCommand(cmdName: string, settingKey: BoolSettingKey, label: string, { feedback = false }: { feedback?: boolean } = {}) {
        this.registerCommand(cmdName, (argStr) => {
            const s = SETTINGS[settingKey];
            s.value = TextUtil.parseToggleState(argStr, s.value);
            TextUtil.printToConsole(`> ${label} is now ${s.value ? "ON" : "OFF"}.`);
            settings.applySettingEffect(settingKey, s.value);
            if (feedback) {
                settings.updateSettingsLayout();
                Sounds.playSound("click");
            }
        });
    }

    registerMarkerToggleCommand(cmdName: string, settingKey: BoolSettingKey, keepAngleKey: BoolSettingKey, label: string, refresh: () => void) {
        this.registerCommand(cmdName, (argStr) => {
            const setting = SETTINGS[settingKey];
            const args = TextUtil.splitArgs(argStr);
            setting.value = TextUtil.parseToggleState(args[0], setting.value);
            if (args[1]?.toLowerCase() === "keepangle") SETTINGS[keepAngleKey].value = true;
            TextUtil.printToConsole(`> ${label} ${setting.value ? "ON" : "OFF"}${SETTINGS[keepAngleKey].value ? " (keepAngle)" : ""}.`);
            refresh();
        });
    }

    registerBotStateCommand(name: string, anchorState: BotAnchorState, onText: string, offText: string) {
        this.registerCommand(name, (argStr) => {
            const t = bots.resolveBotFlagTarget(argStr);
            if (!t) return;
            const value = TextUtil.parseToggleState(t.flag, anchorState.isActive(t.controller));
            anchorState.set(t.pawn, t.controller, value);
            Feedback.click(`> Bot ${t.controller.GetPlayerName()} ${value ? onText : offText}.`);
        });
    }

    /** A one-press bot command (crosshair or by name): the button goes down until the bot has pressed it, then up. */
    registerBotPressCommand(name: string, anchorState: BotAnchorState, text: string) {
        this.registerCommand(name, (argStr) => {
            const t = bots.resolveBotFlagTarget(argStr);
            if (!t) return;
            anchorState.pressOnce(t.pawn, t.controller);
            Feedback.click(`> Bot ${t.controller.GetPlayerName()} ${text}.`);
        });
    }
}

/** The chat commands every player can use (`.switch`, `.spectate`, ...): the message's first word picks one, any case. */
class ChatCommands {
    private handlers = new Map<string, (player: CSPlayerController, args: string) => void>();

    register(names: string[], handler: (player: CSPlayerController, args: string) => void) {
        for (const name of names) this.handlers.set(name, handler);
    }

    /** A message that is not a command is left alone. `args`: the rest of the message. */
    dispatch(player: CSPlayerController | undefined, text: string) {
        if (!playersService.isValidEnt(player)) return;
        const [first, ...rest] = text.trim().split(/\s+/);
        this.handlers.get(first.toLowerCase())?.(player, rest.join(" "));
    }
}

// ============================================================================
// MENU RULES: the single place that defines which menus/activities block which
// ============================================================================

/** Every menu / panel the script can show. */
type MenuId =
    | "toolbar" | "settings" | "weaponMenu" | "teleport"
    | "lineupTarget" | "lineupScanSetup" | "lineupResult" | "grenadeHistory"
    | "grenadeVisuals" | "replayManage" | "positionManage" | "csafapExport" | "replayExport" | "replayImport";

/** Not menus, but they block menus or interactions while they run. */
type ActivityId = "countdown" | "recordCountdown" | "recording" | "scanning" | "keypositioning" | "spectating" | "followingNade";

type StateId = MenuId | ActivityId;

/** Named sets of menus that are always treated together. */
type MenuGroup = "lineup" | "lineupAndHistory" | "modal" | "replay" | "all";

/** Things a player can do in the world that menus can suppress. */
type InteractionId = "botWeaponEquip" | "markerTeleport" | "toolbarInput" | "spectateEnter";

/** Menus that another menu may close automatically when it opens. */
type AutoClosableMenu = "settings" | "weaponMenu";

/** Where each state lives. The compiler requires an entry for every StateId. */
const STATE_ACCESSORS: Record<StateId, () => boolean> = {
    toolbar:         () => toolbar.PU_STATE.toolbarOpen,
    settings:        () => toolbar.PU_STATE.settingsOpen,
    weaponMenu:      () => weapons.isWeaponMenuOpen(HOST_SLOT),
    teleport:        () => teleportMenu.TP_STATE.open,
    lineupTarget:    () => lineupMenus.LU_UI.targetOpen,
    lineupScanSetup: () => lineupMenus.LU_UI.scanSetupOpen,
    lineupResult:    () => lineupMenus.LU_UI.resultOpen,
    grenadeHistory:  () => grenadeHistoryService.GH_UI.open,
    grenadeVisuals:  () => grenadeVisuals.open,
    replayManage:    () => replayManager.open,
    positionManage:  () => positionManager.open,
    csafapExport:    () => csafap.open,
    replayExport:    () => replayTransfer.exportOpen,
    replayImport:    () => replayTransfer.importOpen,
    countdown:       () => countdown.COUNTDOWN_STATE.active,
    /** The countdown in front of a recording (the one in front of a replay is "countdown" only). */
    recordCountdown: () => countdown.COUNTDOWN_STATE.active && countdown.COUNTDOWN_STATE.options?.showIndicator === "rec",
    recording:       () => recorder.activeRecordSlot !== -1,
    scanning:        () => scanner.isScanning,
    keypositioning:  () => keypresses.isPositioning,
    spectating:      () => spectator.isSpectating(HOST_SLOT),
    followingNade:   () => nadeFollow.isFollowing(HOST_SLOT),
};

const MENU_GROUPS: Record<MenuGroup, readonly MenuId[]> = {
    lineup:           ["lineupTarget", "lineupScanSetup", "lineupResult"],
    /** The menus that replace the toolbar and are navigated like it (the grenade visuals submenu, both MANAGE menus and EXPORT TO CSAFAP count as ones). */
    lineupAndHistory: ["lineupTarget", "lineupScanSetup", "lineupResult", "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport"],
    /** Menus that take over the player's controls (toolbar and lineup/history menus are handled separately). */
    modal:            ["teleport", "settings", "weaponMenu"],
    /** Replace the toolbar while open. Not part of "all": they have no menu navigation (the chat must stay usable). */
    replay:           ["replayExport", "replayImport"],
    all:              ["toolbar", "settings", "weaponMenu", "teleport",
                       "lineupTarget", "lineupScanSetup", "lineupResult", "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport"],
};

/** How an autoclosable menu is closed. */
const MENU_CLOSERS: Record<AutoClosableMenu, () => void> = {
    settings:   () => settings.closeSettingsMenu(),
    weaponMenu: () => weapons.closeWeaponMenu(),
};

type OpenRule = {
    /** Closed first (if open), even when opening is then refused. */
    closes?: readonly AutoClosableMenu[],
    /** Opening is refused while any of these is open/active. */
    blockedBy: readonly StateId[],
};

/**
 * Opening rules, one entry per menu.
 * NOTE: the rules are deliberately NOT symmetric; they reproduce the original behaviour exactly.
 * e.g. the teleport menu may open on top of settings/weapon menus, but the lineup menus may not.
 */
const OPEN_RULES: Record<MenuId, OpenRule> = {
    toolbar:         { blockedBy: ["keypositioning", ...MENU_GROUPS.lineupAndHistory, ...MENU_GROUPS.replay] },
    settings:        { closes: ["weaponMenu"], blockedBy: ["keypositioning", ...MENU_GROUPS.lineupAndHistory] },
    weaponMenu:      { closes: ["settings"],   blockedBy: ["keypositioning", ...MENU_GROUPS.lineupAndHistory] },
    teleport:        { blockedBy: ["keypositioning", "teleport", ...MENU_GROUPS.lineupAndHistory] },
    lineupTarget:    { blockedBy: ["keypositioning", ...MENU_GROUPS.modal, "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport"] },
    lineupScanSetup: { blockedBy: ["keypositioning", ...MENU_GROUPS.modal, "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport"] },
    lineupResult:    { blockedBy: ["keypositioning"] },
    grenadeHistory:  { blockedBy: ["keypositioning", ...MENU_GROUPS.modal, ...MENU_GROUPS.lineup, "grenadeVisuals", "replayManage", "positionManage", "csafapExport"] },
    grenadeVisuals:  { blockedBy: ["keypositioning", ...MENU_GROUPS.modal, ...MENU_GROUPS.lineup, "grenadeHistory", "replayManage", "positionManage", "csafapExport"] },
    /** Not while recording (the recording that is being made has no final path yet) or scanning. */
    replayManage:    { blockedBy: ["keypositioning", "recording", "recordCountdown", "scanning", ...MENU_GROUPS.modal, ...MENU_GROUPS.lineup,
                                   "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport", ...MENU_GROUPS.replay] },
    /** Not while scanning (its host is moved around by the scan). */
    positionManage:  { blockedBy: ["keypositioning", "scanning", ...MENU_GROUPS.modal, ...MENU_GROUPS.lineup,
                                   "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport", ...MENU_GROUPS.replay] },
    /** Like POS UTIL > MANAGE: its pictures move the host. */
    csafapExport:    { blockedBy: ["keypositioning", "scanning", ...MENU_GROUPS.modal, ...MENU_GROUPS.lineup,
                                   "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport", ...MENU_GROUPS.replay] },
    replayExport:    { blockedBy: ["keypositioning", ...MENU_GROUPS.lineupAndHistory, ...MENU_GROUPS.modal, ...MENU_GROUPS.replay, "recording", "countdown"] },
    replayImport:    { blockedBy: ["keypositioning", ...MENU_GROUPS.lineupAndHistory, ...MENU_GROUPS.modal, ...MENU_GROUPS.replay, "recording", "countdown"] },
};

/**
 * What suppresses each in-world interaction.
 * NOTE: also intentionally uneven (kept from the original), e.g. clicking a spawn square or position triangle is not
 * suppressed by the scan-setup, settings or weapon menus.
 */
const INTERACTION_BLOCKERS: Record<InteractionId, readonly StateId[]> = {
    /** USE on a bot copies its weapon (not blocked by the weapon menu). */
    botWeaponEquip:      ["countdown", "keypositioning", ...MENU_GROUPS.lineupAndHistory, "settings", "teleport", "toolbar"],
    /** USE / ATTACK at a spawn square or position triangle. */
    markerTeleport:      ["countdown", "keypositioning", "teleport", "lineupTarget", "lineupResult", "grenadeHistory", "grenadeVisuals", "replayManage", "positionManage", "csafapExport"],
    /** Selecting / activating toolbar buttons. */
    toolbarInput:        [...MENU_GROUPS.lineupAndHistory],
    /** SHOW_SCORES at a pawn. The toolbar is not listed: it is closed by the spectate itself and comes back after. */
    /** The countdown in front of a replay does not block it (watch the replay from a bot), the one in front of a recording does: the recording needs the player's own body. */
    spectateEnter:       ["recordCountdown", "keypositioning", "recording", "scanning", "spectating", "followingNade",
                          ...MENU_GROUPS.lineupAndHistory, ...MENU_GROUPS.modal, ...MENU_GROUPS.replay],
};

/** Bottom hint line: the first active state wins, so the order is the priority. A function: the hint changes with the menu's state. */
const HINTS_BY_PRIORITY: readonly (readonly [StateId, string | (() => string)])[] = [
    ["keypositioning"  , "[USE] Confirm Position   ·   [RELOAD] Abort   ·   Click the Box to Pick It Up, Move the Mouse, Click Again to Drop"],
    ["countdown"       , "Get ready..."],
    ["recording"       , "[RELOAD] Finish Recording"],
    ["followingNade"   , "[RELOAD] Stop Following"],
    ["scanning"        , "[RELOAD] Abort   ·   [INSPECT] Toggle Visibility"],
    ["weaponMenu"      , "[RELOAD] Close Weapons Menu"],
    ["teleport"        , "[USE] Select/Confirm   ·   [RELOAD] Return/Close"],
    ["lineupTarget"    , "[USE] Select/Add Point   ·   [RELOAD] Return/Close/Abort"],
    ["lineupScanSetup" , "[USE] Next Row   ·   [RELOAD] Return/Close"],
    ["lineupResult"    , "[USE] Teleport to Lineup   ·   [RELOAD] Close"],
    ["grenadeHistory"  , "[USE] Rethrow   ·   [INSPECT] Teleport   ·   [RELOAD] Close"],
    ["grenadeVisuals"  , "[USE] Toggle   ·   [RELOAD] Return"],
    ["replayManage"    , "[USE] Toggle Role ON/OFF   ·   [INSPECT] Delete Role   ·   [RELOAD] Return"],
    ["positionManage"  , "[USE] Teleport   ·   [INSPECT] Delete Position   ·   [RELOAD] Return"],
    ["csafapExport"    , () => csafap.hint()],
    ["replayExport"    , "[RELOAD] Close"],
    ["replayImport"    , "[RELOAD] Abort"],
    ["toolbar"         , "[USE] Select/Execute/Toggle   ·   [RELOAD] Return/Close"],
];
const DEFAULT_HINT = "[RELOAD] Enable PracticeUtils Toolbar";

/** Read access to menu/activity state plus the opening and blocking rules above. */
class Menus {
    static isOpen(menu: MenuId): boolean { return STATE_ACCESSORS[menu](); }

    static isActive(activity: ActivityId): boolean { return STATE_ACCESSORS[activity](); }

    static isAnyOpen(group: MenuGroup): boolean {
        return MENU_GROUPS[group].some(menu => STATE_ACCESSORS[menu]());
    }

    /**
     * Call at the top of every `openXxx()`. Closes menus that must give way, then returns
     * `false` if something still blocks opening `menu`.
     */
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
        return DEFAULT_HINT;
    }

    /** A hint that names a key bind ("[RELOAD] ...") only means something to the player who has the menus: the host. */
    private static namesBind(text: string): boolean { return text.includes("["); }

    /** The hint line for everybody: the active hint without a key bind (the countdown's "Get ready..."), else nothing. */
    static publicHint(): string {
        for (const [state, hint] of HINTS_BY_PRIORITY) {
            if (!STATE_ACCESSORS[state]()) continue;
            const text = Menus.hintText(hint);
            if (!Menus.namesBind(text)) return text;
        }
        return "";
    }

    /** The hint line for the host: the current hint if it names a key bind (the others are on the public line). */
    static hostHint(): string {
        const text = Menus.currentHint();
        return Menus.namesBind(text) ? text : "";
    }
}

/** Side effects of changing a boolean setting. Keys are checked against the settings table by the compiler. */
const SETTING_EFFECTS: Partial<Record<BoolSettingKey, (value: boolean) => void>> = {
    xray:                  () => glow.updateAllGlows(),
    toolbar_help:          () => toolbar.updateToolbarSelection(),
    postriangles:          () => markers.applyPosTriangleVisibility(),
    spawnsquares:          () => markers.applySpawnSquareVisibility(),
    noblind:               () => flashbangs.resetNoblindBalloons(),
    autoregen:             (on) => cvars.applyAutoregen(on),
    no_ambient_sound:      (on) => {
        if (!on) return;
        for (const soundscape of EntityUtil.findByClass("env_soundscape")) soundscape.Remove();
        TextUtil.hostCommand("stopsoundscape");
    },
    pip_preview:           (on) => cvars.applyPipPreview(on),
    grenade_trails:        (on) => cvars.applyGrenadeTrails(on),
    follow_nades:          (on) => { if (!on) nadeFollow.stopAll(); },
    floating_damage_text:  (on) => { if (!on) floatingTexts.clearFloatingTexts(); },
    print_damage:          (on) => { if (on) cvars.applyRadioRelaxation(); },
    print_flash:           (on) => { if (on) cvars.applyRadioRelaxation(); },
    print_nade:            (on) => { if (on) cvars.applyRadioRelaxation(); },
    print_spotted:         (on) => { if (on) cvars.applyRadioRelaxation(); else spottedService.spottedLastSeen.clear(); },
};

/** Practice settings: parsing, toggling, stepping, persistence of values and the settings menu. */
class SettingsService {
    parseSettingsArgs(argStr: string | null | undefined): { key: string, raw: string | undefined }[] {
        const tokens = (argStr?.toString().trim().split(/\s+/) ?? []).filter(t => t.length > 0);
        const pairs = [];
        for (let i = 0; i < tokens.length; i++) {
            const tok = tokens[i];
            if (!tok.startsWith("--")) continue;
            const key = tok.slice(2);
            if (key === "") continue;
            const next = tokens[i + 1];
            if (next !== undefined && !next.startsWith("--")) {
                pairs.push({ key, raw: next });
                i++;
            } else {
                pairs.push({ key, raw: undefined });
            }
        }
        return pairs;
    }

    // HUD UI: SETTINGS WINDOW (the pages themselves are SettingsWindow)
    /** A number setting's value as text ("3", "2.5"); choice settings show their name. */
    formatValue(name: SettingKey, value: boolean | number = SETTINGS[name].value): string {
        const s: SettingDef = SETTINGS[name];
        if (s.type === "bool") return value ? "ON" : "OFF";
        const n = Number(value);
        const choice = s.ui?.choices?.[n];
        if (choice !== undefined) return choice;
        if (s.type === "int") return String(n);
        return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    }

    updateSettingsLayout() {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        for (const name of PU_TOOLBAR_TOGGLES) {
            layout.SetDialogVariableString(`pu_toggle_${name}_tb`, `${name}_value_tb`, TextUtil.boolText(SETTINGS[name].value));
        }
        settingsWindow.render();
    }

    /** The toolbar was open when the settings menu opened: it is hidden meanwhile (the window covers it) and comes back on close. */
    private toolbarHidden = false;

    /** `toolbarWasOpen`: the toolbar was hidden for this menu before (keypress positioning hands it back), so it comes back on close. */
    openSettingsMenu(toolbarWasOpen = false) {
        if (!Menus.requestOpen("settings")) {
            if (toolbarWasOpen) toolbar.restoreToolbar();
            return;
        }
        this.toolbarHidden = toolbar.hideToolbarForMenu() || toolbarWasOpen;
        hudLayouts.setOverlayPanel("settingsOpen", "pu_settings", true, {
            before() {
                settingsWindow.showPage(settingsWindow.page);
                settings.updateSettingsLayout();
            },
        });
    }

    /**
     * Closes the settings menu and shows the toolbar again if the menu had hidden it. With `reopenToolbar` false it stays
     * hidden (closing everything; keypress positioning takes it over). Returns whether the toolbar was hidden and still is.
     */
    closeSettingsMenu(reopenToolbar = true): boolean {
        const toolbarHidden = this.toolbarHidden;
        this.toolbarHidden = false;
        settingsTransfer.closeExport(true);
        hudLayouts.setOverlayPanel("settingsOpen", "pu_settings", false);
        if (!toolbarHidden || !reopenToolbar) return toolbarHidden;
        toolbar.restoreToolbar();
        return false;
    }

    toggleSettingsMenu() { if (Menus.isOpen("settings")) this.closeSettingsMenu(); else this.openSettingsMenu(); }

    /** Runs the side effect (if any) of a boolean setting having been changed. */
    applySettingEffect(name: BoolSettingKey, value: boolean) {
        SETTING_EFFECTS[name]?.(value);
    }

    /** Stores a value that `parseSettingValue` has already validated for this setting's type. */
    assignSetting(name: SettingKey, value: boolean | number) {
        const s: SettingDef = SETTINGS[name];
        if (s.type === "bool") { if (typeof value === "boolean") s.value = value; }
        else if (typeof value === "number") s.value = value;
    }

    /** Sets a setting from a click (settings window, toolbar): stores it, runs its side effect, refreshes the HUD. */
    changeSetting(name: SettingKey, value: boolean | number) {
        this.changeSettings([[name, value]]);
    }

    /** Like changeSetting for several settings at once (the keypress overlay's x and y): one refresh and one click for all. */
    changeSettings(changes: readonly (readonly [SettingKey, boolean | number])[]) {
        const todo = changes.filter(([name, value]) => SETTINGS[name].value !== value);
        if (todo.length === 0) return;
        for (const [name, value] of todo) {
            this.assignSetting(name, value);
            TextUtil.printToConsole(`> ✓ ${name} = ${value}`);
            if (isBoolSettingKey(name) && typeof value === "boolean") this.applySettingEffect(name, value);
        }
        this.updateSettingsLayout();
        Sounds.playSound("click");
    }

    /** A toolbar ON/OFF button (`pu_toggle_<name>_tb`). */
    handleToggleSetting(name: string) {
        if (isBoolSettingKey(name)) this.changeSetting(name, !SETTINGS[name].value);
    }

    /** - / + on a number setting: by its `ui.step` (default 1), kept within its range. */
    handleStepSetting(name: string, direction: number) {
        if (!isNumberSettingKey(name)) return;
        const s: NumberSetting = SETTINGS[name];
        let v = s.value + direction * (s.ui?.step ?? 1);
        v = s.type === "int" ? Math.round(v) : Math.round(v * 100) / 100;
        v = Math.min(Math.max(v, s.min), s.max);
        this.changeSetting(name, v);
    }

    private LastSettingsSnapshot = "";

    private settingsSyncTickCounter = 0;

    tickSettingsSync() {
        if (++this.settingsSyncTickCounter < SETTINGS_SYNC_INTERVAL_TICKS) return;
        this.settingsSyncTickCounter = 0;
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        let snap = "";
        for (const key of SETTING_KEYS) snap += key + "=" + String(SETTINGS[key].value) + ";";
        if (snap !== this.LastSettingsSnapshot) {
            this.LastSettingsSnapshot = snap;
            this.updateSettingsLayout();
        }
        hudLayouts.updatePersistentOverlay();
        recorder.updateExecuteUI();
        positionManager.updateToolbarButton();
        toolbar.updateDynamicToolbarStates();
    }

    printSettingsHelp() {
        TextUtil.printToConsole(`\n> ══════ SETTINGS ══════`);
        for (const [key, s] of Object.entries(SETTINGS)) TextUtil.printToConsole(`> --${key} ${s.value}   (${s.type}) ${s.desc}`);
        TextUtil.printToConsole(`> ═══════════════════════`);
        TextUtil.printToConsole(`> Usage:    settings --setting value [--setting value ...]`);
        TextUtil.printToConsole(`> ═══════════════════════`);
        TextUtil.printToConsole(`> Spawns:   settings --addspawn { ... }`);
        TextUtil.printToConsole(`>           settings --clearspawns`);
    }

    parseSettingValue(canonical: SettingKey, s: SettingDef, raw: string | undefined): { value?: boolean | number, error?: string } {
        if (s.type === "bool") {
            if (raw === undefined) return { value: true };
            const value = TextUtil.parseBool(raw);
            return value === undefined ? { error: `> ✗ --${canonical} expects true/false.` } : { value };
        }
        if (raw === undefined) return { error: `> ✗ --${canonical} requires a numeric value.` };
        if (canonical === "keypresses" && Object.prototype.hasOwnProperty.call(KEYPRESS_MODE_WORDS, raw.toLowerCase())) {
            return { value: KEYPRESS_MODE_WORDS[raw.toLowerCase()] };
        }
        const n = s.type === "int" ? parseInt(raw, 10) : parseFloat(raw);
        if (isNaN(n)) return { error: `> ✗ --${canonical} expects a number.` };
        if (n < s.min) return { error: `> ✗ --${canonical} must be ≥ ${s.min}.` };
        if (n > s.max) return { error: `> ✗ --${canonical} must be ≤ ${s.max}.` };
        return { value: n };
    }
}

/** One row of a settings page: a section heading or a setting. */
type SettingsWindowRow = { kind: "head", title: string } | { kind: "row", key: SettingKey };

/**
 * The settings window (`pu_settings`): HOME, one page per toolbar category, FEED, CHANGELOG, the footer with EXPORT
 * SETTINGS and the export bar (SettingsTransfer). Nothing on the pages is written in the layout: the setting pages are built
 * from SETTINGS (each setting's `ui` says page, section and label, `desc` is the grey line under it) into the generic rows
 * `pu_set_slot_<i>`, FEED from the message feed's history into `pu_feed_row_<i>`, CHANGELOG from CHANGELOG into
 * `pu_cl_ver_<i>` / `pu_cl_line_<i>`, HOME from HOME_INTRO, HOME_ABOUT, HOME_TIPS, HOME_LINKS and HOME_SHOUTOUTS.
 *
 * A setting row shows its value as buttons (OFF / ON, or one per `ui.choices` name) or as - value + (numbers), and on the
 * right its default; while the value differs from the default that becomes a gold "reset" button. Every setting can
 * always be changed (nothing is greyed out).
 */
class SettingsWindow {
    static readonly MAX_ROWS = 15;
    static readonly MAX_CHOICES = 3;
    /** Colour swatches per row (pu_set_N_sw0..5): one per DAMAGE_COLORS entry. */
    static readonly MAX_SWATCHES = 6;

    /** The setting a row shows as colour swatches (its `ui.swatches`), if any. */
    private static swatchesOf(key: SettingKey): NumberSettingKey | null {
        const sw = SETTINGS[key].ui?.swatches;
        return sw !== undefined && isNumberSettingKey(sw) ? sw : null;
    }

    /**
     * The settings a row sets besides its own: its swatches' colour, its MOVE button's x / y. The second reset button at the
     * end of its DEFAULT column puts them back to their defaults.
     */
    private static extrasOf(key: SettingKey): SettingKey[] {
        const ui = SETTINGS[key].ui;
        const names: string[] = ui?.swatches !== undefined ? [ui.swatches] : ui?.move ? [...ui.move] : [];
        return names.filter(isSettingKey);
    }

    /** The page a setting is shown on: its own row, or the row that sets it besides its own (extrasOf). */
    private static pageOf(key: SettingKey): SettingsPageId | undefined {
        return SETTINGS[key].ui?.page ?? SETTINGS[SETTING_KEYS.find(k => SettingsWindow.extrasOf(k).includes(key)) ?? key].ui?.page;
    }

    page: SettingsWindowPage = "home";
    private rows: SettingsWindowRow[] = [];
    private changelogIndex = 0;
    /** FEED: the selected filter (index in FEED_FILTERS), the page of messages shown, and the history version it shows. */
    private feedFilter = 0;
    private feedPage = 0;
    private feedVersionShown = -1;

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

    /** Flipped on every page change: swaps the list page between two identical slide animations (see .PuSetPage.SlideA). */
    private slideFlip = false;

    showPage(page: SettingsWindowPage) {
        if (page !== this.page) this.slideFlip = !this.slideFlip;
        this.page = page;
        this.rows = SettingsWindow.isSettingsPage(page) ? SettingsWindow.pageRows(page) : [];
        this.render();
    }

    // ---- rendering ----
    render() {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        const H = hudLayouts;
        const unsaved = new Set(settingsTransfer.unsavedKeys());
        H.setCachedText(layout, "pu_settings", "pu_version", PU_VERSION);
        H.setCachedClass(layout, "pu_set_tab_home", "Selected", this.page === "home");
        H.setCachedClass(layout, "pu_set_tab_feed", "Selected", this.page === "feed");
        H.setCachedClass(layout, "pu_set_tab_changelog", "Selected", this.page === "changelog");
        for (const p of SETTINGS_PAGES) {
            H.setCachedClass(layout, p.tab, "Selected", this.page === p.id);
            H.setCachedClass(layout, p.tab, "Unsaved", SETTING_KEYS.some(k => SettingsWindow.pageOf(k) === p.id && unsaved.has(k)));
        }
        const listPage = SettingsWindow.isSettingsPage(this.page);
        H.setCachedClass(layout, "pu_set_page_home", "Active", this.page === "home");
        H.setCachedClass(layout, "pu_set_page_feed", "Active", this.page === "feed");
        H.setCachedClass(layout, "pu_set_page_changelog", "Active", this.page === "changelog");
        H.setCachedClass(layout, "pu_set_page_list", "Active", listPage);
        H.setCachedClass(layout, "pu_set_page_list", "SlideA", this.slideFlip);
        H.setCachedClass(layout, "pu_set_page_list", "SlideB", !this.slideFlip);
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
            const id = `pu_set_slot_${i}`;
            const row = this.rows[i];
            H.setCachedClass(layout, id, "Hidden", !row);
            if (!row) continue;
            H.setCachedClass(layout, id, "Head", row.kind === "head");
            if (row.kind === "head") {
                H.setCachedText(layout, id, "set_head", row.title);
                continue;
            }
            const s: SettingDef = SETTINGS[row.key];
            const ui = s.ui!;
            const def = SETTING_DEFAULTS[row.key];
            const choices = s.type === "bool" ? ["OFF", "ON"] : ui.choices;
            H.setCachedText(layout, id, "set_label", ui.label);
            H.setCachedText(layout, id, "set_desc", s.desc);
            H.setCachedText(layout, id, "set_default", settings.formatValue(row.key, def));
            const sw = SettingsWindow.swatchesOf(row.key);
            H.setCachedClass(layout, id, "Modified", s.value !== def);
            H.setCachedClass(layout, id, "Modified2", SettingsWindow.extrasOf(row.key).some(k => SETTINGS[k].value !== SETTING_DEFAULTS[k]));
            H.setCachedClass(layout, id, "KindChoice", !!choices);
            H.setCachedClass(layout, id, "KindStep", !choices);
            H.setCachedClass(layout, id, "HasMove", !!ui.move);
            H.setCachedClass(layout, id, "HasSwatches", sw !== null);
            if (sw !== null) {
                for (let c = 0; c < SettingsWindow.MAX_SWATCHES; c++) H.setCachedClass(layout, `pu_set_${i}_sw${c}`, "Selected", SETTINGS[sw].value === c);
                H.setCachedOneOf(layout, `pu_set_${i}_chip`, "colour", `PuSetColor${SETTING_DEFAULTS[sw]}`);   // the default colour
            }
            if (choices) {
                for (let c = 0; c < SettingsWindow.MAX_CHOICES; c++) {
                    const btn = `pu_set_${i}_c${c}`;
                    H.setCachedClass(layout, btn, "Hidden", c >= choices.length);
                    if (c >= choices.length) continue;
                    H.setCachedText(layout, id, `set_c${c}`, choices[c]);
                    H.setCachedClass(layout, btn, "Selected", s.type === "bool" ? s.value === (c === 1) : s.value === c);
                }
            } else {
                H.setCachedText(layout, id, "set_value", settings.formatValue(row.key));
                H.setCachedText(layout, id, "set_unit", ui.unit ?? "");
            }
        }
    }

    private renderHome(layout: HudLayout) {
        const H = hudLayouts;
        // The export bar is taller than the footer: the links make room for the rest of the page while it is open.
        H.setCachedClass(layout, "pu_set_page_home", "ExportOpen", settingsTransfer.exportOpen);
        H.setCachedText(layout, "pu_set_page_home", "home_intro", HOME_INTRO);
        H.setCachedText(layout, "pu_set_page_home", "home_about", HOME_ABOUT);
        H.setCachedClass(layout, "pu_home_about", "Hidden", false);
        const tip = SettingsWindow.tipOfTheDay();
        H.setCachedText(layout, "pu_set_page_home", "home_tip", tip);
        H.setCachedClass(layout, "pu_home_tip", "Hidden", tip === "");
        for (let i = 0; i < HOME_MAX_LINKS; i++) {
            const link = HOME_LINKS[i];
            H.setCachedClass(layout, `pu_home_link_${i}`, "Hidden", !link);
            if (!link) continue;
            H.setCachedText(layout, `pu_home_link_${i}`, "link_name", link.name);
            H.setCachedText(layout, `pu_home_link_${i}`, "link_text", link.text);
            H.setCachedText(layout, `pu_home_link_${i}`, "link_url", link.url.replace(/^https?:\/\//, "").replace(/^www\./, ""));
        }
        for (let i = 0; i < HOME_MAX_SHOUTOUTS; i++) {
            const shout = HOME_SHOUTOUTS[i];
            H.setCachedClass(layout, `pu_home_shout_${i}`, "Hidden", !shout);
            if (!shout) continue;
            H.setCachedText(layout, `pu_home_shout_${i}`, "shout_name", shout.name);
            H.setCachedText(layout, `pu_home_shout_${i}`, "shout_text", shout.text);
        }
    }

    /** One of HOME_TIPS per day, in order. The day is the local one if the game tells the script its time zone, else UTC. */
    private static tipOfTheDay(): string {
        if (HOME_TIPS.length === 0) return "";
        const now = new Date();
        const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000);
        return HOME_TIPS[day % HOME_TIPS.length];
    }

    /** The lines of a version: a NEW / CHANGED / FIXED heading before each non-empty group, then its items. */
    private static changelogLines(entry: ChangelogEntry): { group: "New" | "Changed" | "Fixed", text: string, head: boolean }[] {
        const lines: { group: "New" | "Changed" | "Fixed", text: string, head: boolean }[] = [];
        const groups = [["New", entry.new], ["Changed", entry.changed], ["Fixed", entry.fixed]] as const;
        for (const [group, items] of groups) {
            if (!items || items.length === 0) continue;
            lines.push({ group, text: group.toUpperCase(), head: true });
            for (const text of items) lines.push({ group, text, head: false });
        }
        return lines.slice(0, CHANGELOG_MAX_LINES);
    }

    private renderChangelog(layout: HudLayout) {
        const H = hudLayouts;
        const index = Math.min(this.changelogIndex, CHANGELOG.length - 1);
        for (let i = 0; i < CHANGELOG_MAX_VERSIONS; i++) {
            const id = `pu_cl_ver_${i}`;
            const entry = CHANGELOG[i];
            H.setCachedClass(layout, id, "Hidden", !entry);
            if (!entry) continue;
            H.setCachedText(layout, id, "cl_ver", entry.version);
            H.setCachedText(layout, id, "cl_date", entry.date);
            H.setCachedClass(layout, id, "Selected", i === index);
            H.setCachedClass(layout, id, "Latest", i === 0);
        }
        const entry = CHANGELOG[index];
        H.setCachedText(layout, "pu_set_page_changelog", "cl_title", entry.version);
        H.setCachedText(layout, "pu_set_page_changelog", "cl_title_date", entry.date);
        const lines = SettingsWindow.changelogLines(entry);
        for (let i = 0; i < CHANGELOG_MAX_LINES; i++) {
            const id = `pu_cl_line_${i}`;
            const line = lines[i];
            H.setCachedClass(layout, id, "Hidden", !line);
            if (!line) continue;
            H.setCachedText(layout, id, "cl_text", line.text);
            H.setCachedClass(layout, id, "Head", line.head);
            for (const g of ["New", "Changed", "Fixed"]) H.setCachedClass(layout, id, `Group${g}`, line.group === g);
        }
    }

    /** The FEED page's messages under the selected filter, oldest first. */
    private feedMessages(): HudMessage[] {
        const types = FEED_FILTERS[this.feedFilter].types;
        return types ? hudFeed.history.filter(m => types.includes(m.type)) : hudFeed.history;
    }

    /** FEED: the filters, the count, the pager and one row per message of the page, newest first, drawn like the message feed. */
    private renderFeed(layout: HudLayout) {
        const H = hudLayouts;
        this.feedVersionShown = hudFeed.historyVersion;
        FEED_FILTERS.forEach((f, i) => {
            H.setCachedText(layout, `pu_feed_f_${f.id}`, "feed_f", f.name);
            H.setCachedClass(layout, `pu_feed_f_${f.id}`, "Selected", i === this.feedFilter);
        });
        const list = this.feedMessages();
        const total = hudFeed.history.length;
        const pages = Math.max(1, Math.ceil(list.length / FEED_PAGE_ROWS));
        this.feedPage = Math.min(this.feedPage, pages - 1);
        const count = list.length === 0 ? (total === 0 ? "No messages yet" : "No messages of this kind")
            : `${list.length} ${list.length === 1 ? "message" : "messages"}${list.length < total ? ` of ${total}` : ""} · newest first`;
        H.setCachedText(layout, "pu_set_page_feed", "feed_count", count);
        H.setCachedText(layout, "pu_set_page_feed", "feed_page", TextUtil.ofTotal(this.feedPage + 1, pages));
        H.setCachedClass(layout, "pu_feed_pager", "Hidden", pages <= 1);
        for (let i = 0; i < FEED_PAGE_ROWS; i++) {
            const id = `pu_feed_row_${i}`;
            const m = list[list.length - 1 - (this.feedPage * FEED_PAGE_ROWS + i)];
            H.setCachedClass(layout, id, "Hidden", !m);
            if (!m) continue;
            H.setCachedText(layout, id, "feed_clock", TextUtil.formatClock(m.time));
            H.setCachedClass(layout, `pu_feed_rt_${i}`, "Hidden", m.replayTime === null);
            if (m.replayTime !== null) H.setCachedText(layout, id, "feed_rt", `${m.replayTime.toFixed(2)}s`);
            H.setCachedOneOf(layout, `pu_feed_icon_${i}`, "type", HUD_TYPE_CLASSES[m.type] ?? null);
            for (let p = 0; p < MAX_MSG_PARTS; p++) this.renderFeedPart(layout, i, p, m.parts[p]);
        }
    }

    /** One part of a FEED row, as the message feed draws it: text in its colour, or (in the icon slot) a weapon icon. */
    private renderFeedPart(layout: HudLayout, row: number, p: number, part: HudPart | undefined) {
        const H = hudLayouts;
        const icon = p === MSG_ICON_SLOT && part?.[2] ? part[2] : null;
        const text = !icon && part?.[0] ? part[0] : null;
        if (p === MSG_ICON_SLOT) {
            const imgId = `pu_feed_p${p}_${row}_img`;
            H.setCachedClass(layout, imgId, "Visible", icon !== null);
            H.setCachedOneOf(layout, imgId, "icon", icon);
            H.setCachedOneOf(layout, imgId, "size", icon ? GrenadeCatalog.getIconSizeClass(icon) : null);
        }
        const labelId = `pu_feed_p${p}_${row}`;
        H.setCachedClass(layout, labelId, "Hidden", text === null);
        if (text === null) return;
        H.setCachedText(layout, `pu_feed_row_${row}`, `feed_p${p}`, text);
        H.setCachedOneOf(layout, labelId, "colour", part?.[1] || "Default");
    }

    /** The FEED page follows the feed while it is shown: redrawn when a message came, was added up, or the history was cleared. */
    tickFeed() {
        if (this.page !== "feed" || !Menus.isOpen("settings") || hudFeed.historyVersion === this.feedVersionShown) return;
        const layout = hudLayouts.getHudLayout();
        if (layout) this.renderFeed(layout);
    }

    private renderFooter(layout: HudLayout, unsavedCount: number) {
        const H = hudLayouts;
        const changedFromDefault = SETTING_KEYS.some(k => SETTINGS[k].value !== SETTING_DEFAULTS[k]);
        const text = unsavedCount > 0 ? `${unsavedCount} ${unsavedCount === 1 ? "change" : "changes"} not exported yet`
            : changedFromDefault ? "Everything is exported to settings.log" : "All settings are at their default";
        H.setCachedText(layout, "pu_set_footer", "set_status", text);
        H.setCachedClass(layout, "pu_set_footer", "Unsaved", unsavedCount > 0);
        H.setCachedClass(layout, "pu_set_footer", "Saved", unsavedCount === 0 && changedFromDefault);
    }

    // ---- clicks ----
    /** A click in the settings window. Returns false if `buttonId` is not one of its buttons. */
    handleClick(buttonId: string): boolean {
        if (buttonId === "pu_set_tab_home") { this.clickPage("home"); return true; }
        if (buttonId === "pu_set_tab_feed") { this.clickPage("feed"); return true; }
        if (buttonId === "pu_set_tab_changelog" || buttonId === "pu_home_version") { this.clickPage("changelog"); return true; }
        const tab = SETTINGS_PAGES.find(p => p.tab === buttonId);
        if (tab) { this.clickPage(tab.id); return true; }
        if (buttonId === "pu_set_export_btn") { settingsTransfer.openExport(); return true; }
        if (buttonId === "pu_set_export_back") { settingsTransfer.closeExport(); return true; }
        if (buttonId === "pu_set_test") { settingsTransfer.runTest(); return true; }
        if (buttonId === "pu_feed_prev" || buttonId === "pu_feed_next") { this.turnFeedPage(buttonId === "pu_feed_prev" ? -1 : 1); return true; }
        if (buttonId === "pu_feed_dump") { this.dumpFeed(); return true; }
        if (buttonId === "pu_feed_clear") { this.clearFeed(); return true; }
        const filter = FEED_FILTERS.findIndex(f => `pu_feed_f_${f.id}` === buttonId);
        if (filter !== -1) { this.selectFeedFilter(filter); return true; }

        let m = /^pu_set_(\d+)_(c\d|sw\d|dec|inc|reset2?|move)$/.exec(buttonId);
        if (m) { this.clickRow(parseInt(m[1], 10), m[2]); return true; }
        m = /^pu_cl_ver_(\d+)$/.exec(buttonId);
        if (m) {
            const i = parseInt(m[1], 10);
            if (i < CHANGELOG.length && i !== this.changelogIndex) {
                this.changelogIndex = i;
                this.render();
                Sounds.playSound("click");
            }
            return true;
        }
        m = /^pu_home_link_(\d+)$/.exec(buttonId);
        if (m) {
            const link = HOME_LINKS[parseInt(m[1], 10)];
            if (link) {
                TextUtil.printToConsole(`> ${link.name}: ${link.url}`);
                TextUtil.hostCommand("showconsole");
                Sounds.playSound("click");
            }
            return true;
        }
        return false;
    }

    private clickPage(page: SettingsWindowPage) {
        if (page === this.page) return;
        this.showPage(page);
        Sounds.playSound("click");
    }

    private selectFeedFilter(index: number) {
        if (index === this.feedFilter) return;
        this.feedFilter = index;
        this.feedPage = 0;
        this.render();
        Sounds.playSound("click");
    }

    private turnFeedPage(dir: number) {
        const pages = Math.max(1, Math.ceil(this.feedMessages().length / FEED_PAGE_ROWS));
        const page = MathUtil.clamp(this.feedPage + dir, 0, pages - 1);
        if (page === this.feedPage) return;
        this.feedPage = page;
        this.render();
        Sounds.playSound("click");
    }

    /** DUMP TO CONSOLE: the messages under the filter, oldest first, one line each with its time; then opens the console. */
    private dumpFeed() {
        const list = this.feedMessages();
        TextUtil.printToConsole(`> ══════ FEED · ${FEED_FILTERS[this.feedFilter].name} · ${list.length} ══════`);
        for (const m of list) TextUtil.printToConsole(`[${TextUtil.formatClock(m.time)}] ${HudMessageFeed.plainText(m)}`);
        TextUtil.hostCommand("showconsole");
        Sounds.playSound("click");
    }

    private clearFeed() {
        hudFeed.clearHistory();
        this.feedPage = 0;
        this.render();
        Sounds.playSound("click");
    }

    private clickRow(index: number, action: string) {
        const row = this.rows[index];
        if (!row || row.kind !== "row") return;
        const key = row.key;
        const s: SettingDef = SETTINGS[key];
        if (action === "dec" || action === "inc") { settings.handleStepSetting(key, action === "dec" ? -1 : 1); return; }
        if (action === "reset") { settings.changeSetting(key, SETTING_DEFAULTS[key]); return; }
        if (action === "reset2") { settings.changeSettings(SettingsWindow.extrasOf(key).map(k => [k, SETTING_DEFAULTS[k]] as const)); return; }
        if (action === "move") { keypresses.startPositioning(); return; }
        if (action.startsWith("sw")) {
            const sw = SettingsWindow.swatchesOf(key);
            const colour = parseInt(action.substring(2), 10);
            if (sw !== null && colour <= SETTINGS[sw].max) settings.changeSetting(sw, colour);
            return;
        }
        const choice = parseInt(action.substring(1), 10);
        if (s.type === "bool") settings.changeSetting(key, choice === 1);
        else if (s.ui?.choices && choice < s.ui.choices.length) settings.changeSetting(key, choice);
    }
}

/**
 * settings.log (csgo/cfg/practiceutils/): the settings that differ from their default. It is run like a config at every
 * map start, so the settings come back; a setting it does not list keeps its default.
 *
 * EXPORT SETTINGS (settings window footer) silences the engine log channels, clears the console, writes the file's lines
 * into it (`echoln`) and opens it; the export bar at the bottom of the window explains how to "Save to Log". BACK /
 * [RELOAD] closes the bar and restores the log channels. File layout (every line one console command, max 510 chars):
 *
 *   // settings.log was generated by PracticeUtils <version>. ...       (comment lines: skipped when it runs)
 *   practiceutils --settings_begin <number of settings> <checksum>
 *   settings --name value --name value ...                               (as many lines as needed)
 *   practiceutils --settings_end
 *
 * TEST runs the file again (exec_async) while `readMode` is "verify": its `settings` lines are then only collected and
 * compared with the current settings, nothing changes. The footer's "N changes not exported yet" compares the current
 * settings with what settings.log holds as far as the script knows (`fileValues`): what was loaded at map start, what
 * was exported last, or what TEST read.
 */
class SettingsTransfer {
    static readonly FILE = "practiceutils/settings.log";        // below cfg/
    /** No `--settings_end` this long after the last line of the file: it is cut off. */
    private static readonly STALL_SECONDS = 2.0;

    exportOpen = false;
    private exportLines: string[] = [];
    private exportDelayTicks = 0;
    private exportCount = 0;
    private tickCounter = 0;

    /** What settings.log holds as far as the script knows (the default for a setting it does not list). */
    private fileValues: Record<SettingKey, boolean | number> = { ...SETTING_DEFAULTS };

    // ---- reading the file: at map start ("load") or by TEST ("verify") ----
    private readPhase: "idle" | "awaitBegin" | "reading" = "idle";
    private readMode: "load" | "verify" = "load";
    private readDeadline = 0;
    private readLastLineTime = 0;
    private readExpected = 0;
    private readChecksum = "";
    private readPairs: { key: string, raw: string | undefined }[] = [];

    /** The last TEST's result (idle: none yet). While a TEST reads the file the line keeps what it showed. */
    private testState: "idle" | "ok" | "fail" = "idle";
    private testMessage = "";

    /** Settings whose value is not the one settings.log holds. */
    unsavedKeys(): SettingKey[] {
        return SETTING_KEYS.filter(k => SETTINGS[k].value !== this.fileValues[k]);
    }

    // ---- export ----
    private static changedKeys(): SettingKey[] {
        return SETTING_KEYS.filter(k => SETTINGS[k].value !== SETTING_DEFAULTS[k]);
    }

    /** `name=value;` for every pair, in file order: what the checksum of `--settings_begin` is made of. */
    private static checksumText(pairs: { key: string, raw: string | undefined }[]): string {
        return pairs.map(p => `${p.key}=${p.raw ?? ""};`).join("");
    }

    private static buildExportLines(): string[] {
        const pairs = SettingsTransfer.changedKeys().map(key => ({ key: key as string, raw: String(SETTINGS[key].value) }));
        const body: string[] = [];
        let line = "settings";
        for (const p of pairs) {
            const add = ` --${p.key} ${p.raw}`;
            if (line !== "settings" && `echoln ${line}${add}`.length > MAX_CONSOLE_COMMAND_LENGTH) {
                body.push(line);
                line = "settings";
            }
            line += add;
        }
        if (line !== "settings") body.push(line);
        return [
            ...generatedFileComment("settings.log", "Change settings in the settings menu, then export again."),
            `// Only settings that differ from the default are listed. It loads at every map start.`,
            `practiceutils --settings_begin ${pairs.length} ${RecordingCodec.checksum(SettingsTransfer.checksumText(pairs))}`,
            ...body,
            `practiceutils --settings_end`,
        ];
    }

    openExport() {
        if (this.exportOpen || !Menus.isOpen("settings")) return;
        this.exportLines = SettingsTransfer.buildExportLines();
        this.exportCount = SettingsTransfer.changedKeys().length;
        this.exportDelayTicks = CONSOLE_CLEAR_DELAY_TICKS;
        this.exportOpen = true;
        this.testState = "idle";
        // What was just written is what settings.log will hold once it is saved: the footer counts no changes now.
        this.fileValues = Object.fromEntries(SETTING_KEYS.map(k => [k, SETTINGS[k].value])) as Record<SettingKey, boolean | number>;
        for (const cmd of REPLAY_LOG_QUIET_COMMANDS) Console.ServerCommand(cmd);
        TextUtil.hostCommand("clear");
        settingsWindow.render();
        Sounds.playSound("click");
    }

    closeExport(quiet = false) {
        if (!this.exportOpen) return;
        this.exportOpen = false;
        this.exportLines = [];
        for (const cmd of REPLAY_LOG_RESTORE_COMMANDS) Console.ServerCommand(cmd);
        settingsWindow.render();
        if (!quiet) Sounds.playSound("click");
    }

    renderExportBar(layout: HudLayout) {
        const H = hudLayouts;
        H.setCachedClass(layout, "pu_set_export", "Active", this.exportOpen);
        H.setCachedClass(layout, "pu_set_footer", "Hidden", this.exportOpen);
        const n = this.exportCount;
        H.setCachedText(layout, "pu_set_export", "export_count", n === 0 ? "every setting is at its default, so the file stays empty"
            : n === 1 ? "only the 1 setting that differs from its default is saved"
            : `only the ${n} settings that differ from their default are saved`);
        const message = this.testState === "idle" ? "Reads settings.log back to check if it was saved correctly." : this.testMessage;
        H.setCachedText(layout, "pu_set_export", "test_result", message);
        for (const [cls, state] of [["TestOk", "ok"], ["TestFail", "fail"]] as const) {
            H.setCachedClass(layout, "pu_set_export", cls, this.testState === state);
        }
    }

    // ---- per tick ----
    update(now: number) {
        this.tickCounter++;
        if (this.exportOpen && this.exportDelayTicks > 0 && --this.exportDelayTicks === 0) {
            // A comment line is quoted: unquoted, the console would take its "//" for a comment and print nothing.
            for (const line of this.exportLines) Console.ServerCommand(line.startsWith("//") ? `echoln "${line}"` : `echoln ${line}`);
            TextUtil.hostCommand("showconsole");
        }
        if (this.readPhase === "awaitBegin" && this.tickCounter >= this.readDeadline) {
            this.readPhase = "idle";
            this.finishTest(false, "✗ settings.log was not found in csgo/cfg/practiceutils.");
        } else if (this.readPhase === "reading" && now - this.readLastLineTime > SettingsTransfer.STALL_SECONDS) {
            this.readPhase = "idle";
            if (this.readMode === "verify") this.finishTest(false, "✗ settings.log is incomplete or damaged. Save it again, then test.");
            else Console.Log("> settings.log is incomplete or damaged.");
        }
    }

    // ---- TEST ----
    runTest() {
        if (!this.exportOpen || this.readPhase !== "idle") return;
        this.readMode = "verify";
        this.readPhase = "awaitBegin";
        this.readDeadline = this.tickCounter + REPLAY_IMPORT_START_TIMEOUT_TICKS;
        // The console is still open from the export: closed, so the result can be seen (nothing happens if it is closed).
        TextUtil.hostCommand("hideconsole");
        Console.ServerCommand(`exec_async "${SettingsTransfer.FILE}"`);
        Sounds.playSound("click");
    }

    private finishTest(ok: boolean, message: string) {
        if (this.readMode !== "verify") return;
        this.readMode = "load";
        this.testState = ok ? "ok" : "fail";
        this.testMessage = message;
        settingsWindow.render();
        Sounds.playSound(ok ? "success" : "error");
    }

    // ---- lines coming out of the file ----
    /** `practiceutils --settings_begin / --settings_end`. Returns false if `argStr` is neither. */
    handleCommand(argStr: string): boolean {
        const args = TextUtil.splitArgs(argStr);
        if (args[0] === "--settings_begin") { this.onBegin(args); return true; }
        if (args[0] === "--settings_end") { this.onEnd(); return true; }
        return false;
    }

    private onBegin(args: string[]) {
        // TEST waits for it; at map start (nothing waiting) it is the file being loaded.
        if (this.readPhase === "awaitBegin") this.readMode = "verify";
        else if (this.readPhase === "idle") this.readMode = "load";
        else return;
        this.readPhase = "reading";
        this.readExpected = parseInt(args[1] ?? "", 10);
        this.readChecksum = args[2] ?? "";
        this.readPairs = [];
        this.readLastLineTime = Instance.GetGameTime();
    }

    /**
     * A `settings` line while the file is read. Its pairs are collected; returns true if the line must not change the
     * settings (TEST), false if it is applied as usual (loading at map start).
     */
    captureSettingsLine(argStr: string): boolean {
        if (this.readPhase !== "reading") return false;
        this.readPairs.push(...settings.parseSettingsArgs(argStr));
        this.readLastLineTime = Instance.GetGameTime();
        return this.readMode === "verify";
    }

    private onEnd() {
        if (this.readPhase !== "reading") return;
        this.readPhase = "idle";
        const intact = this.readPairs.length === this.readExpected
            && RecordingCodec.checksum(SettingsTransfer.checksumText(this.readPairs)) === this.readChecksum;
        if (!intact) {
            if (this.readMode === "verify") this.finishTest(false, "✗ settings.log is incomplete or damaged. Save it again, then test.");
            else Console.Log("> settings.log is incomplete or damaged.");
            return;
        }
        // What the file holds: its pairs over the defaults.
        const values = { ...SETTING_DEFAULTS };
        const lookup = new Map<string, SettingKey>(SETTING_KEYS.map(k => [k.toLowerCase(), k]));
        for (const { key, raw } of this.readPairs) {
            const canonical = lookup.get(key.toLowerCase());
            if (!canonical) continue;
            const parsed = settings.parseSettingValue(canonical, SETTINGS[canonical], raw);
            if (parsed.value !== undefined) values[canonical] = parsed.value;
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

/**
 * The comment lines at the top of a file the script generates (settings.log, replay exports). The game skips `//` lines
 * when it runs the file.
 */
function generatedFileComment(file: string, hint: string): string[] {
    return [`// ${file} was generated by PracticeUtils ${PU_VERSION}. ${hint}`];
}

/** Syncs script settings with engine convars and applies their side effects. */
class CvarService {
    c4DmgMode = 0;

    private lastCvarReadTime = 0;

    syncCvarsFromEngine() {
        const now = Instance.GetGameTime();
        if (now - this.lastCvarReadTime < CVAR_READ_INTERVAL) return;
        this.lastCvarReadTime = now;
        if (scanner.isScanning) return;

        const regen = Console.GetConvarBoolean("sv_regeneration_force_on");
        if (regen !== undefined && regen !== SETTINGS.autoregen.value) SETTINGS.autoregen.value = regen;

        // EXPORT TO CSAFAP turns both off while its menu is open: that is no change of the settings.
        if (csafap.gameVisualsOff) return;

        const pip = Console.GetConvarBoolean("sv_grenade_trajectory_prac_pipreview");
        if (pip !== undefined && pip !== SETTINGS.pip_preview.value) SETTINGS.pip_preview.value = pip;

        const trailsNum = Console.GetConvarNumber("sv_grenade_trajectory_prac_trailtime");
        if (trailsNum !== undefined) {
            const hasTrails = trailsNum > 0;
            if (hasTrails !== SETTINGS.grenade_trails.value) SETTINGS.grenade_trails.value = hasTrails;
        }
    }

    applyAutoregen(value: boolean | number | undefined) { Console.SetConvar("sv_regeneration_force_on", value ? 1 : 0); }

    applyPipPreview(value: boolean | number | undefined) { Console.SetConvar("sv_grenade_trajectory_prac_pipreview", value ? 1 : 0); }

    applyGrenadeTrails(value: boolean | number | undefined) { Console.SetConvar("sv_grenade_trajectory_prac_trailtime", value ? 8 : 0); }

    /** bot_mimic is a plain cvar (not a setting): the toolbar button shows and switches its current value. */
    botMimicOn(): boolean { return (Console.GetConvarNumber("bot_mimic") ?? 0) > 0; }

    toggleBotMimic() {
        const value = !this.botMimicOn();
        Console.ServerCommand(`bot_mimic ${value ? 1 : 0}`);
        TextUtil.printToConsole(`> bot_mimic ${value ? 1 : 0}`);
        toolbar.updateDynamicToolbarStates();
        Sounds.playSound("click");
    }

    applyRadioRelaxation() {
        Console.SetConvar("sv_playerradio_use_allowlist", false);
        Console.SetConvar("sv_radio_throttle_window", 0);
    }

    /** Only sv_showimpacts_penetration is switched (0/1); sv_showimpacts itself is left as it is. */
    impactOn = false;

    impactEnabled(): boolean {
        const value = Console.GetConvarNumber("sv_showimpacts_penetration");
        return value !== undefined ? value > 0 : this.impactOn;
    }

    /** bot_mimic_yaw_offset, kept within 0..180: a value outside is clamped into it (and written back). */
    mimicYawOffset(): number {
        const raw = Console.GetConvarNumber("bot_mimic_yaw_offset") ?? 0;
        const value = MathUtil.clamp(Number.isFinite(raw) ? raw : 0, 0, 180);
        if (value !== raw) Console.SetConvar("bot_mimic_yaw_offset", value);
        return value;
    }

    /** Toolbar "Mimic Yaw": 0 <-> 180 (any other value goes to the farther of the two). */
    toggleMimicYaw() {
        const value = this.mimicYawOffset() < 90 ? 180 : 0;
        Console.SetConvar("bot_mimic_yaw_offset", value);
        TextUtil.printToConsole(`> bot_mimic_yaw_offset ${value}`);
        toolbar.updateDynamicToolbarStates();
        Sounds.playSound("click");
    }

    toggleImpact() {
        this.impactOn = !this.impactEnabled();
        Console.SetConvar("sv_showimpacts_penetration", this.impactOn ? 1 : 0);
        TextUtil.printToConsole(`> Impact penetration: ${this.impactOn ? "ON" : "OFF"}`);
        toolbar.updateDynamicToolbarStates();
        Sounds.playSound("click");
    }

    toggleC4Dmg() {
        this.c4DmgMode = (this.c4DmgMode + 1) % 3;
        TextUtil.hostCommand(`cl_bake_bomb_damage_debug ${this.c4DmgMode}`);
        TextUtil.printToConsole(`> C4 damage debug: ${["OFF", "A", "B"][this.c4DmgMode]}`);
        toolbar.updateDynamicToolbarStates();
        Sounds.playSound("click");
    }
}

/**
 * The one place that adds and kicks bots, and the owner of `bot_quota`.
 *
 * With `bot_quota_mode normal` the game keeps the number of bots at `bot_quota`: as long as there are fewer bots than that and
 * a team has a free spot (a player goes to the spectators, a team changes size...), it adds a bot on its own. `bot_add_*` raises
 * the quota by one and `bot_kick` lowers it, so every add that never turns into a bot on the expected team leaves the quota too
 * high, and the game later fills the gap with a bot nobody asked for.
 *
 * So the quota never drifts: bots are only added through `add`, and the quota is set to the number of bots there are when an
 * add is done and whenever somebody connects or disconnects (the only times the bot count changes). The game then never has a
 * missing bot to fill in.
 */
class BotManager {
    /** How long an add waits for its bots (ticks). */
    private static readonly ADD_TIMEOUT_TICKS = 90;

    /** Adds in progress: the quota is above the bot count on purpose until they are done. */
    private addsRunning = 0;
    private syncQueued = false;

    /**
     * Adds one bot per entry of `teams` (T, CT, or null = the team the game picks).
     * Resolves true once that many new bots are on a team, false after a timeout. The quota is put right either way.
     */
    async add(teams: (PlayableTeam | null)[]): Promise<boolean> {
        if (teams.length === 0) return true;
        const before = new Set(playersService.getBots().map(b => b.GetPlayerSlot()));
        const arrived = () => playersService.getBots()
            .filter(b => !before.has(b.GetPlayerSlot()) && playersService.isPlayableTeam(b.GetTeamNumber())).length;

        // bot_add raises bot_quota itself, but not reliably by one (with one human in the game 7 adds left it at 8). The game
        // adds the bot that seems to be missing one tick later, on the smaller team, before the script could correct it.
        // So the exact quota is queued right behind the adds: the command buffer runs it before the game checks the quota.
        this.syncQuota();
        const target = playersService.getBots().length + teams.length;
        this.addsRunning++;
        try {
            for (const team of teams) Console.ServerCommand(playersService.botAddCommand(team));
            Console.ServerCommand(`bot_quota ${target}`);
            TextUtil.printToConsoleDebug(`[bots] adding ${teams.length}: bot_quota -> ${target}`);
            return await scheduler.waitUntil(() => arrived() >= teams.length, BotManager.ADD_TIMEOUT_TICKS, 2);
        } finally {
            this.addsRunning--;
            this.syncQuota();
        }
    }

    /**
     * Makes sure there is one bot per entry of `needs`: T / CT entries want a bot of that team, null entries take any bot the
     * T / CT entries leave over. Adds the bots that are missing (printing `message(count)` first) and resolves true once every
     * need is met.
     */
    ensure(needs: (PlayableTeam | null)[], message: (count: number) => string): Promise<boolean> {
        const missing = BotManager.missingBots(needs);
        if (missing.length === 0) return Promise.resolve(true);
        TextUtil.printToConsole(message(missing.length));
        return this.add(missing).then(() => BotManager.missingBots(needs).length === 0);
    }

    /** The bots `ensure` still has to add for `needs`, one entry (team or null) per bot. */
    private static missingBots(needs: (PlayableTeam | null)[]): (PlayableTeam | null)[] {
        const bots = playersService.getBots();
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

    /** Kicks one bot (the game lowers the quota with it). */
    kick(bot: CSPlayerController) {
        if (!playersService.isValidEnt(bot) || !bot.IsBot()) return;
        Console.ServerCommand(`bot_kick "${bot.GetPlayerName()}"`);
    }

    /** Kicks every bot (quota 0). */
    kickAll() {
        Console.ServerCommand("bot_kick");
    }

    /**
     * Somebody connected or disconnected (also called once at start). The quota is put right on the next tick, when the player
     * list shows the change; several events in the same tick lead to one check.
     */
    requestSync() {
        if (this.syncQueued) return;
        this.syncQueued = true;
        scheduler.waitForTicks(1).then(() => {
            this.syncQueued = false;
            this.syncQuota();
        });
    }

    /** Sets the quota to the number of bots. Skipped while an add runs: its `finally` does it once the bots are in. */
    private syncQuota() {
        if (this.addsRunning > 0) return;
        const bots = playersService.getBots().length;
        const quota = Console.GetConvarNumber("bot_quota");
        if (quota === bots) return;
        Console.SetConvar("bot_quota", bots);
        TextUtil.printToConsoleDebug(`[bots] bot_quota ${quota} -> ${bots}`);
    }
}

/** Bot lookup, per-bot flag state (duck/attack2/...) and bot placement helpers. */
class BotService {
    private duckHintToken = 0;

    /** Ticks a release waits at most for the bot to be seen pressing the button (then the anchor goes anyway). */
    private static readonly PRESS_CONFIRM_TICKS = 30;

    // BOT BUTTON STATES (duck, attack, attack2, use, inspect)
    /**
     * A button of the bots' behavior tree (scripts/ai/practice/practiceutils.kv3): while an `entityClass` entity is parented to
     * a bot, the bot's sensor branch for it presses the button. With `input` (the button the branch presses), a release waits
     * until the bot was seen pressing it: the sensor needs a few ticks to notice a new anchor, so a press shorter than that
     * (a tap in a replay, a one-shot) would otherwise be lost. A release then also stops right after the first press.
     */
    private createBotAnchorState(prefix: string, entityClass: string, input?: CSInputs) {
        /** Slot -> name of the anchor entity that exists (or is being created) for it. */
        const anchors = new Map<number, string>();
        /** Slots whose anchor is meant to exist right now. */
        const wanted = new Set<number>();
        /** Slot -> game time its anchor was requested (`ent_create` runs after the tick: until then it can't be found). */
        const requestedAt = new Map<number, number>();
        /** Slot -> token of its release waiting for the press (a new press or release replaces it). */
        const pendingRelease = new Map<number, number>();
        let releaseToken = 0;
        const pressedNow = (pawn: CSPlayerPawn) => !!input && (pawn.IsInputPressed(input) || pawn.WasInputJustPressed(input));
        /**
         * `ent_create` is a console command: it runs after the script's tick, not inside `set`. A kill that comes right behind it
         * (a shot of only a few ticks) finds nothing, and the anchor then appears and stays: the bot keeps shooting until the
         * next kill. So every kill is repeated a few ticks later, unless the anchor is wanted again by then.
         */
        const killLater = (slot: number, name: string) => {
            for (const ticks of [1, 2, 4]) {
                scheduler.waitForTicks(ticks).then(() => { if (!wanted.has(slot)) EntityUtil.killByName(name); });
            }
        };
        const removeNow = (slot: number) => {
            const anchorName = `${prefix}_${slot}`;
            pendingRelease.delete(slot);
            wanted.delete(slot);
            anchors.delete(slot);
            EntityUtil.killByName(anchorName);
            killLater(slot, anchorName);
        };
        return {
            prefix,
            anchors,
            set(pawn: CSPlayerPawn, controller: CSPlayerController, enabled: boolean | number) {
                if (!playersService.isValidEnt(pawn) || !playersService.isValidEnt(controller)) return;
                const slot = controller.GetPlayerSlot();
                if (!enabled) {
                    if (!wanted.has(slot) || !input || pressedNow(pawn)) { removeNow(slot); return; }
                    // Not pressed yet: the anchor stays until the bot is seen pressing (or the wait runs out).
                    const token = ++releaseToken;
                    pendingRelease.set(slot, token);
                    let ticks = 0;
                    const poll = () => {
                        if (pendingRelease.get(slot) !== token) return;
                        if (!pawn.IsValid() || pressedNow(pawn) || ++ticks >= BotService.PRESS_CONFIRM_TICKS) { removeNow(slot); return; }
                        scheduler.waitForTicks(1).then(poll);
                    };
                    scheduler.waitForTicks(1).then(poll);
                    return;
                }
                // Pressed again before a pending release: the anchor that is still there keeps the button down.
                pendingRelease.delete(slot);
                const anchorName = `${prefix}_${slot}`;
                if (wanted.has(slot) && anchors.has(slot)) {
                    // Still there (or still being created): nothing to do. Gone with a dead pawn: created again below.
                    const justRequested = Instance.GetGameTime() - (requestedAt.get(slot) ?? -Infinity) < 0.1;
                    if (justRequested || playersService.isValidEnt(EntityUtil.findByName(anchorName))) return;
                }
                EntityUtil.killByName(anchorName);
                wanted.add(slot);
                const pawnName = weapons.ensurePawnName(pawn, slot);
                Console.ServerCommand(
                    `ent_create ${entityClass} { targetname "${anchorName}" parentname "${pawnName}" parentAttachmentName weapon_center }`
                );
                anchors.set(slot, anchorName);
                requestedAt.set(slot, Instance.GetGameTime());
            },
            /** One press: on now, released as soon as the bot has pressed (inspect). */
            pressOnce(pawn: CSPlayerPawn, controller: CSPlayerController) {
                this.set(pawn, controller, true);
                this.set(pawn, controller, false);
            },
            /** Removes the anchor at once (cleanup: no waiting for a press). */
            clear(slot: number) {
                if (!anchors.has(slot)) return;
                removeNow(slot);
            },
            isActive(controller: CSPlayerController | null | undefined) {
                if (!playersService.isValidEnt(controller)) return false;
                const slot = controller.GetPlayerSlot();
                if (pendingRelease.has(slot)) return false;
                const anchorName = anchors.get(slot);
                if (anchorName === undefined) return false;
                const anchor = EntityUtil.findByName(anchorName);
                if (!playersService.isValidEnt(anchor)) { anchors.delete(slot); return false; }
                return true;
            },
        };
    }

    /** The entity classes must match the sensors in practiceutils.kv3. */
    BotAnchors = {
        duck:    this.createBotAnchorState("pu_duckhelper",    "info_choreo_anchor"),
        shoot:   this.createBotAnchorState("pu_shoothelper",   "info_target_choreo",           CSInputs.ATTACK),
        attack2: this.createBotAnchorState("pu_attack2helper", "info_data",                    CSInputs.ATTACK2),
        use:     this.createBotAnchorState("pu_usehelper",     "info_dynamic_shadow_hint_box", CSInputs.USE),
        inspect: this.createBotAnchorState("pu_inspecthelper", "info_dynamic_shadow_hint",     CSInputs.LOOK_AT_WEAPON),
    };

    ALL_BOT_ANCHORS = Object.values(this.BotAnchors);

    clearBotStatesForSlot(slot: number) { for (const a of this.ALL_BOT_ANCHORS) a.clear(slot); }

    clearAllBotStates() {
        for (const a of this.ALL_BOT_ANCHORS) for (const slot of Array.from(a.anchors.keys())) a.clear(slot);
    }

    /** Drops the pending auto-hide of the last "Press [Duck]" hint. */
    cancelDuckHintHide() { ++this.duckHintToken; }

    showDuckHint(pawn: CSPlayerPawn) {
        EntityUtil.fireByName("pu_duck_hint", "ShowHudHint", { activator: pawn });
        const token = ++this.duckHintToken;
        scheduler.waitForTicks(DUCK_HINT_TICKS).then(() => {
            if (token === this.duckHintToken) EntityUtil.fireByName("pu_duck_hint", "HideHudHint");
        });
    }

    findAimedPlayer(pawn: CSPlayerPawn, maxDistance: number = 8192): CSPlayerController | null {
        const eyePos = pawn.GetEyePosition();
        const end = MathUtil.pointAhead(eyePos, playersService.getEyeForward(pawn), maxDistance);
        const tr = Instance.TraceLine({ start: eyePos, end, ignoreEntity: pawn, traceHitboxes: true });
        if (!tr.didHit || !tr.hitEntity || !tr.hitEntity.IsValid()) return null;
        const hitPawn = tr.hitEntity;
        return playersService.getValidPlayers().find(c => c.GetPlayerPawn() === hitPawn) || null;
    }

    private findAimedBot(pawn: CSPlayerPawn, maxDistance: number = 8192): CSPlayerController | null {
        const controller = this.findAimedPlayer(pawn, maxDistance);
        return controller && controller.IsBot() ? controller : null;
    }

    findAimedBotOrReport(hostPawn: CSPlayerPawn): CSPlayerController | null {
        const controller = this.findAimedBot(hostPawn);
        if (!controller) { Feedback.error("No bot in crosshair."); }
        return controller;
    }

    findBotByNameOrReport(name: string | null | undefined): CSPlayerController | null {
        const controller = playersService.findPlayerByName(name, true);
        if (!controller) { Feedback.error(`No bot named '${name}'.`); }
        return controller;
    }

    /** USE on a bot in reach gives it the weapon in the player's hand (use_equip_weapon). Works for every player, not only the host. */
    processBotWeaponEquip() {
        if (!SETTINGS.use_equip_weapon.value) return;
        for (const viewer of playersService.getValidPlayers()) {
            if (viewer.IsBot()) continue;
            const slot = viewer.GetPlayerSlot();
            // Only the host has menus; nothing can be open for the others.
            if (slot === HOST_SLOT && Menus.isBlocked("botWeaponEquip")) continue;
            if (spectator.isSpectating(slot)) continue;
            const pawn = viewer.GetPlayerPawn();
            if (!playersService.isValidEnt(pawn) || !pawn.IsAlive()) continue;
            if (!pawn.WasInputJustPressed(CSInputs.USE)) continue;
            if (markers.isAimedAtMarker(pawn)) continue;
            const bot = this.findAimedBot(pawn, ObserverSpectator.MAX_DISTANCE);
            const weaponName = weapons.getWeaponDataName(pawn.GetActiveWeapon());
            if (bot && weaponName) this.giveWeapon(viewer, pawn, bot, weaponName);
        }
    }

    /**
     * `bot_weapon [bot name] [weapon]` (the host) and `.equip [bot name] [weapon]` in the chat (any player; both work with
     * use_equip_weapon off too). The bot: by name, else the one in the player's crosshair; the weapon: as given (with or
     * without "weapon_"), else the one in the player's hand.
     */
    giveWeaponCommand(viewer: CSPlayerController, argStr: string) {
        const slot = viewer.GetPlayerSlot();
        const fail = (message: string) => Feedback.toPlayer(slot, message, "error");
        const args = TextUtil.splitArgs(argStr);
        const weaponArg = args.length >= 2 || args[0]?.toLowerCase().startsWith("weapon_") ? args.pop() : undefined;
        const name = args[0];
        const pawn = viewer.GetPlayerPawn();
        const alive = playersService.isValidEnt(pawn) && pawn.IsAlive() && !spectator.isSpectating(slot);
        // Aiming and the weapon in hand need the player's own body.
        if ((!name || !weaponArg) && !alive) { fail("Can't give a weapon: you are not alive."); return; }
        const bot = name ? playersService.findPlayerByName(name, true) : this.findAimedBot(pawn!);
        if (!bot) { fail(name ? `No bot named '${name}'.` : "No bot in crosshair."); return; }
        const weaponName = !weaponArg ? weapons.getWeaponDataName(pawn!.GetActiveWeapon())
            : weaponArg.toLowerCase().startsWith("weapon_") ? weaponArg : `weapon_${weaponArg}`;
        if (!weaponName) { fail("You have no weapon in your hand."); return; }
        if (!this.giveWeapon(viewer, alive ? pawn : undefined, bot, weaponName)) fail(`Failed to give ${weaponName} to ${bot.GetPlayerName()}.`);
    }

    /** `viewer` gives `bot` the weapon (USE on a bot and the commands). `pawn`: the viewer's body, whose buy menu closes. */
    private giveWeapon(viewer: CSPlayerController, pawn: CSPlayerPawn | undefined, bot: CSPlayerController, weaponName: string): boolean {
        const botPawn = bot.GetPlayerPawn();
        if (!playersService.isValidEnt(botPawn) || !weapons.equipWeaponOnPawn(botPawn, weaponName)) return false;
        if (pawn) playersService.closeBuyMenuForPawn(pawn);
        // `play` is a client command: the player who gave the weapon hears the click (not the host).
        Sounds.playSound("click", viewer.GetPlayerSlot());
        TextUtil.printToConsole(`> ${viewer.GetPlayerName()} gave ${weaponName} to ${bot.GetPlayerName()}.`);
        return true;
    }

    /**
     * Puts one bot on every entry. A position saved as T gets a T bot, one saved as CT gets a CT bot (never a bot
     * of the other team). Positions without a team (saved while unassigned / spectating) take any bot that is left.
     */
    placeBotsOnHistory(entries: TeleportEntry[]) {
        const allBots = playersService.getBots();
        if (allBots.length === 0) { TextUtil.printToConsole("> No bots available to place."); return; }
        const used = new Set();
        let placed = 0;
        let skipped = 0;
        const placeEntry = (entry: TeleportEntry, bot: CSPlayerController | undefined) => {
            if (!bot) { skipped++; return; }
            used.add(bot);
            const botPawn = bot.GetPlayerPawn();
            if (!botPawn) { skipped++; return; }
            positions.doTeleport(botPawn, entry, false);
            placed++;
        };
        // Team-bound positions first, so teamless ones can't take a bot that a T / CT position still needs.
        for (const entry of entries) {
            const team = entry.team ?? 0;
            if (!playersService.isPlayableTeam(team)) continue;
            placeEntry(entry, allBots.find(b => !used.has(b) && b.GetTeamNumber() === team));
        }
        for (const entry of entries) {
            if (playersService.isPlayableTeam(entry.team ?? 0)) continue;
            placeEntry(entry, allBots.find(b => !used.has(b)));
        }
        Sounds.playSound("placed_bots");
        TextUtil.printToConsole(`> Placed ${placed} bot(s) on saved positions (team-matched).` + (skipped > 0 ? ` ${skipped} position(s) skipped: no bot of the saved team.` : ""));
    }

    resolveBotFlagTarget(argStr: string | null | undefined): { controller: CSPlayerController, pawn: CSPlayerPawn, flag: string | null } | null {
        const args = TextUtil.splitArgs(argStr);
        const hostPawn = playersService.getHostPawn();
        if (!hostPawn) return null;
        let controller, flag = null;
        if (args.length === 0) {
            controller = this.findAimedBotOrReport(hostPawn);
        } else if (args.length === 1) {
            if (args[0] === "0" || args[0] === "1") {
                controller = this.findAimedBotOrReport(hostPawn);
                flag = args[0];
            }
            else controller = this.findBotByNameOrReport(args[0]);
        } else {
            controller = this.findBotByNameOrReport(args[0]);
            flag = args[1].toLowerCase();
        }
        if (!controller) return null;
        const pawn = controller.GetPlayerPawn();
        if (!playersService.isValidEnt(pawn)) { Feedback.error("Bot has no pawn."); return null; }
        return { controller, pawn, flag };
    }
}

/** Weapon equipping, knife handling and the weapon menu. */
class WeaponService {  
    /** The weapon's data name (it tells knife / weapon subclasses apart), else its class name. */
    getWeaponDataName(weapon: CSWeaponBase | null | undefined): string | null {
        if (!playersService.isValidEnt(weapon)) return null;
        return weapon.GetData()?.GetName() || weapon.GetClassName();
    }

    /** The slot a primary / secondary goes into (they are looked up by slot: variants that share a class can't be found by name). */
    private static gearSlotOf(fullName: string): CSGearSlot | null {
        if (PRIMARY_WEAPON_NAMES.has(fullName)) return CSGearSlot.RIFLE;
        if (SECONDARY_WEAPON_NAMES.has(fullName)) return CSGearSlot.PISTOL;
        return null;
    }

    /** Removes what `fullName` would replace: the weapon in its slot, the other fire grenade, or an old copy of the item. */
    private clearSameSlotFor(pawn: CSPlayerPawn, fullName: string) {
        const slot = WeaponService.gearSlotOf(fullName);
        const old = slot !== null ? [pawn.FindWeaponBySlot(slot)]
            : MOLOTOV_NAMES.has(fullName) ? Array.from(MOLOTOV_NAMES, name => pawn.FindWeapon(name))
            : [pawn.FindWeapon(fullName)];
        for (const w of old) {
            if (!playersService.isValidEnt(w)) continue;
            TextUtil.printToConsoleDebug(`Destroying ${this.getWeaponDataName(w)} to make room for ${fullName}.`);
            pawn.DestroyWeapon(w);
        }
    }

    // Gives the pawn an entity name (needed for parentname lookups) if it has none yet.
    ensurePawnName(pawn: CSPlayerPawn, slot: number, prefix: string = "pu_botpawn"): string {
        let pawnName = pawn.GetEntityName();
        if (!pawnName || pawnName === "") {
            pawnName = `${prefix}_${slot}`;
            pawn.SetEntityName(pawnName);
        }
        return pawnName;
    }

    private switchToWeaponSafe(pawn: CSPlayerPawn, weapon: CSWeaponBase | null | undefined) {
        if (playersService.isValidEnt(weapon)) pawn.SwitchToWeapon(weapon);
    }

    // Freshly created weapons only exist on the next tick, so the switch has to wait for it.
    private switchToKnifeDelayed(pawn: CSPlayerPawn) {
        scheduler.waitForTicks(5).then(() => {
            if (!playersService.isValidEnt(pawn)) return;
            this.switchToWeaponSafe(pawn, pawn.FindWeaponBySlot(CSGearSlot.KNIFE));
        });
    }

    /** Whether `equipWeaponOnPawn(pawn, fullName)` would have nothing to do: that item is in hand (any knife for a knife). */
    isHoldingRecordedWeapon(pawn: CSPlayerPawn, fullName: string): boolean {
        const active = this.getWeaponDataName(pawn.GetActiveWeapon());
        return WeaponService.isKnifeName(fullName) ? WeaponService.isKnifeName(active) : active === fullName;
    }

    static isKnifeName(fullName: string | null | undefined): boolean {
        return !!fullName && (fullName.startsWith("weapon_knife") || fullName === "weapon_bayonet");
    }

    // The pawn's copy of exactly this item (compared by weapon data name, so m4a1 != m4a1_silencer), or null.
    private findOwnedWeapon(pawn: CSPlayerPawn, fullName: string): CSWeaponBase | null {
        const slot = WeaponService.gearSlotOf(fullName);
        const candidate = slot !== null ? pawn.FindWeaponBySlot(slot) : pawn.FindWeapon(fullName);
        return this.getWeaponDataName(candidate) === fullName ? candidate! : null;
    }

    /** The pawn's copy of exactly this weapon menu item (by subclass: m4a1 != m4a1_silencer, each knife its own), or null. */
    private findMenuItem(pawn: CSPlayerPawn, fullName: string): CSWeaponBase | null {
        if (!WeaponService.isKnifeName(fullName)) return this.findOwnedWeapon(pawn, fullName);
        const knife = this.findKnife(pawn);
        return knife && this.getWeaponDataName(knife) === fullName ? knife : null;
    }

    // The pawn's knife (any subclass), or null. The knife slot can also hold the Zeus, so the name is checked.
    private findKnife(pawn: CSPlayerPawn): CSWeaponBase | null {
        const knife = pawn.FindWeaponBySlot(CSGearSlot.KNIFE);
        return WeaponService.isKnifeName(this.getWeaponDataName(knife)) ? knife! : null;
    }

    // Switches to a weapon the pawn already owns (no-op if it's already in hand).
    private switchToOwned(pawn: CSPlayerPawn, weapon: CSWeaponBase) {
        const active = pawn.GetActiveWeapon();
        if (playersService.isValidEnt(active) && active === weapon) return;
        this.switchToWeaponSafe(pawn, weapon);
    }

    /**
     * Equips an item on the pawn. If the pawn already owns this exact item it is only switched to,
     * never destroyed and given again.
     * @param opts.exactKnife knives only: `true` = the pawn needs this exact knife subclass,
     *                        `false` = any knife the pawn already has is fine (default).
     */
    equipWeaponOnPawn(pawn: CSPlayerPawn, weaponName: string | null | undefined, opts: { exactKnife?: boolean } = {}): boolean {
        if (!weaponName) return false;
        const fullName = weaponName.startsWith("weapon_") || weaponName.startsWith("item_") ? weaponName : `weapon_${weaponName}`;

        if (WeaponService.isKnifeName(fullName)) {
            return this.equipKnifeForPawn(pawn, fullName, opts.exactKnife ?? false);
        }

        // Already own this exact item: just take it out.
        const owned = this.findOwnedWeapon(pawn, fullName);
        if (owned) {
            this.switchToOwned(pawn, owned);
            return true;
        }

        this.clearSameSlotFor(pawn, fullName);

        try {
            pawn.GiveNamedItem(fullName, true);
            scheduler.waitForTicks(1).then(() => {
                if (!playersService.isValidEnt(pawn)) return;
                this.switchToWeaponSafe(pawn, pawn.FindWeapon(fullName));
            });
            return true;
        } catch (e) {
            return false;
        }
    }

    /**
     * @param exactSubclass `true` = the pawn must end up with exactly `fullName` (weapon menu);
     *                      `false` = any knife the pawn already has is fine (position teleports).
     *                      Without a knife, `fullName` is given either way. Bots always get a plain knife.
     */
    private equipKnifeForPawn(pawn: CSPlayerPawn, fullName: string, exactSubclass: boolean) {
        const controller = pawn.GetPlayerController();
        if (!playersService.isValidEnt(controller)) return false;

        const oldKnife = this.findKnife(pawn);

        // Only the host can get a custom knife (the workaround below gives it through the host's own `give`): bots and the
        // other players get their own knife taken out, or a plain one.
        const slot = controller.GetPlayerSlot();
        if (controller.IsBot() || slot !== HOST_SLOT) {
            if (!oldKnife) {
                pawn.GiveNamedItem("weapon_knife", true);
                this.switchToKnifeDelayed(pawn);
            } else {
                this.switchToOwned(pawn, oldKnife);
            }
            return true;
        }

        // The knife we have is good enough: just take it out.
        if (oldKnife && (!exactSubclass || this.getWeaponDataName(oldKnife) === fullName)) {
            this.switchToOwned(pawn, oldKnife);
            this.refreshWeaponMenuState(slot);
            return true;
        }

        if (oldKnife) pawn.DestroyWeapon(oldKnife);

        // Workaround for custom knives (better than ent_create): give the host a plain knife, then change the subclass of
        // every weapon_knife to the wanted one, refresh the skins, and put every other player's knife back to its own subclass.
        const otherKnives = EntityUtil.findByClass("weapon_knife") as CSWeaponBase[];
        Console.ServerCommand("give weapon_knife");
        Console.ServerCommand(`subclass_change ${fullName} weapon_knife`);
        TextUtil.hostCommand("regenerate_weapon_skins");
        for (const knife of otherKnives) EntityUtil.fireOn(knife, "ChangeSubclass", { value: `${this.getWeaponDataName(knife)}` });
        this.switchToKnifeDelayed(pawn);
        this.refreshWeaponMenuState(slot);
        return true;
    }

    // ---- loadout (kept over a respawn: spectating, team switch) --------------------------------
    private static readonly LOADOUT_GRENADES = ["weapon_flashbang", "weapon_hegrenade", "weapon_smokegrenade", "weapon_molotov", "weapon_incgrenade", "weapon_decoy"];
    /** A new knife is taken out 5 ticks after it is given (switchToKnifeDelayed): the weapon in hand comes after that. */
    private static readonly KNIFE_SETTLE_TICKS = 6;

    /** What the pawn carries: rifle, pistol, grenades, knife subclass, the slot in hand, health, armor, helmet and kit. */
    loadoutOf(pawn: CSPlayerPawn): Loadout {
        const carried = [
            this.getWeaponDataName(pawn.FindWeaponBySlot(CSGearSlot.RIFLE)),
            this.getWeaponDataName(pawn.FindWeaponBySlot(CSGearSlot.PISTOL)),
            ...WeaponService.LOADOUT_GRENADES.filter(name => pawn.FindWeapon(name)),
        ].filter((name): name is string => !!name);
        const active = pawn.GetActiveWeapon();
        return {
            weapons: carried,
            knife: this.getWeaponDataName(this.findKnife(pawn)),
            active: playersService.isValidEnt(active) ? active.GetData()?.GetGearSlot() : undefined,
            health: pawn.GetHealth(), armor: pawn.GetArmor(), helmet: pawn.HasHelmet(), defuser: pawn.HasDefuser(),
        };
    }

    /**
     * Per human player slot: its loadout in the last normal tick it was alive. A switch through the team menu (to the other
     * team or to the spectators) kills the pawn, and the game strips it before the death is reported.
     */
    private lastLoadouts = new Map<number, Loadout>();

    /** Each tick outside lineup scans: the loadout of every living human player. */
    updateLastLoadouts() {
        for (const controller of playersService.getValidPlayers()) {
            if (controller.IsBot()) continue;
            const pawn = controller.GetPlayerPawn();
            if (playersService.isValidEnt(pawn) && pawn.IsAlive()) this.lastLoadouts.set(controller.GetPlayerSlot(), this.loadoutOf(pawn));
        }
    }

    /** What the player carried in the last tick it was alive (null: not seen alive yet). */
    lastLoadoutOf(slot: number): Loadout | null { return this.lastLoadouts.get(slot) ?? null; }

    /** Replaces what the (respawned) pawn carries by the loadout. */
    giveLoadout(pawn: CSPlayerPawn, kit: Loadout) {
        for (const slot of [CSGearSlot.RIFLE, CSGearSlot.PISTOL]) {
            const w = pawn.FindWeaponBySlot(slot);
            if (playersService.isValidEnt(w)) pawn.DestroyWeapon(w);
        }
        for (const name of WeaponService.LOADOUT_GRENADES) {
            const held = pawn.FindWeapon(name);
            if (playersService.isValidEnt(held) && !kit.weapons.includes(name)) pawn.DestroyWeapon(held);
        }
        // The flashbang goes last: given first, the fifth grenade after it can be refused.
        const last = (name: string) => name === "weapon_flashbang" ? 1 : 0;
        for (const name of [...kit.weapons].sort((a, b) => last(a) - last(b))) {
            if (!WeaponService.LOADOUT_GRENADES.includes(name) || !pawn.FindWeapon(name)) pawn.GiveNamedItem(name, false);
        }
        // The respawn brings the default knife: the saved subclass again (only the host gets a custom one).
        const knifeChanged = !!kit.knife && this.getWeaponDataName(this.findKnife(pawn)) !== kit.knife;
        if (knifeChanged) this.equipWeaponOnPawn(pawn, kit.knife, { exactKnife: true });
        // A body that was already dead has no health to give back.
        if (kit.health > 0) pawn.SetHealth(kit.health);
        pawn.SetArmor(kit.armor);
        pawn.SetHasHelmet(kit.helmet);
        pawn.SetHasDefuser(kit.defuser);
        // Freshly created weapons only exist on the next tick (a new knife even takes it out later itself).
        scheduler.waitForTicks(knifeChanged ? WeaponService.KNIFE_SETTLE_TICKS : 1).then(() => {
            if (!playersService.isValidEnt(pawn) || kit.active === undefined) return;
            const active = pawn.FindWeaponBySlot(kit.active);
            if (playersService.isValidEnt(active)) pawn.SwitchToWeapon(active);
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

    // HUD UI: WEAPON MENU
    /** Player slots with the weapon menu open. Every player has its own; the host's is also the "weaponMenu" menu. */
    private weaponMenuSlots = new Set<number>();

    isWeaponMenuOpen(slot: number): boolean { return this.weaponMenuSlots.has(slot); }

    /** The reduced weapon menu of the other players (no knives: only the host can get a custom knife). */
    private isGuestMenu(slot: number): boolean { return slot !== HOST_SLOT; }

    openWeaponMenu(slot: number = HOST_SLOT) {
        if (this.weaponMenuSlots.has(slot)) return;
        if (slot === HOST_SLOT && !Menus.requestOpen("weaponMenu")) return;
        this.weaponMenuSlots.add(slot);
        this.showWeaponMenu(slot, true);
    }

    closeWeaponMenu(slot: number = HOST_SLOT) {
        if (!this.weaponMenuSlots.delete(slot)) return;
        this.showWeaponMenu(slot, false);
    }

    toggleWeaponMenu(slot: number = HOST_SLOT) {
        if (this.weaponMenuSlots.has(slot)) this.closeWeaponMenu(slot); else this.openWeaponMenu(slot);
    }

    /** The window and the mouse cursor (input capture) for one player. */
    private showWeaponMenu(slot: number, open: boolean) {
        const layout = hudLayouts.getHudLayout();
        if (layout) {
            layout.SetHasClassForPlayer(slot, "pu_weaponmenu", "Hidden", !open);
            if (open) layout.SetHasClassForPlayer(slot, "pu_weaponmenu", "NoKnives", this.isGuestMenu(slot));
            layout.SetInputCaptureEnabled(slot, open);
            if (open) this.refreshWeaponMenuState(slot);
        }
        if (slot === HOST_SLOT) {
            hudLayouts.updatePersistentOverlay();
            toolbar.updateToolbarSelection();
        }
        Sounds.playSound("click", slot);
    }

    refreshOpenWeaponMenus() { for (const slot of this.weaponMenuSlots) this.refreshWeaponMenuState(slot); }

    onDisconnect(slot: number) {
        this.weaponMenuSlots.delete(slot);
        this.lastLoadouts.delete(slot);
    }

    /** One player's weapon menu: owned / in-hand tiles, armor and kit (only what changed is sent). */
    refreshWeaponMenuState(slot: number = HOST_SLOT) {
        if (!this.weaponMenuSlots.has(slot)) return;
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        const pawn = Instance.GetPlayerController(slot)?.GetPlayerPawn();
        if (!playersService.isValidEnt(pawn)) return;

        const activeName = this.getWeaponDataName(pawn.GetActiveWeapon());
        for (const key of this.isGuestMenu(slot) ? WEAPON_MENU_ITEMS : WEAPON_MENU_TILE_KEYS) {
            const tileId = `pu_wm_${key}`;
            const owned = key === "item_defuser" ? pawn.HasDefuser() : this.findMenuItem(pawn, key) !== null;
            hudLayouts.setCachedPlayerClass(layout, slot, tileId, "Equipped", owned);
            hudLayouts.setCachedPlayerClass(layout, slot, tileId, "Active",   key === activeName);
        }

        // Armor tile: icon, step dots and name follow the current state; gold ("Equipped") while any armor is worn.
        const armor = this.getArmorState(pawn);
        for (const state of ARMOR_STATES) {
            hudLayouts.setCachedPlayerClass(layout, slot, "pu_wm_armor_cycle", ARMOR_STATE_CLASS[state], armor === state);
            hudLayouts.setCachedPlayerClass(layout, slot, `pu_wm_armor_dot_${state}`, "Active", armor === state);
        }
        hudLayouts.setCachedPlayerClass(layout, slot, "pu_wm_armor_cycle", "Equipped", armor !== "none");
        hudLayouts.setCachedPlayerText(layout, slot, "pu_wm_armor_cycle", "armor_name", ARMOR_STATE_NAME[armor]);
    }

    /** Destroys the weapon; if it was in hand, the next one (rifle, pistol, knife) is taken out instead. */
    private removeWeapon(pawn: CSPlayerPawn, weapon: CSWeaponBase) {
        const wasActive = pawn.GetActiveWeapon() === weapon;
        pawn.DestroyWeapon(weapon);
        if (!wasActive) return;
        const next = [CSGearSlot.RIFLE, CSGearSlot.PISTOL, CSGearSlot.KNIFE]
            .map(gearSlot => pawn.FindWeaponBySlot(gearSlot))
            .find(w => w !== weapon && playersService.isValidEnt(w));
        this.switchToWeaponSafe(pawn, next);
    }

    /** A tile clicked by the player in `slot`: it acts on that player's own pawn. */
    handleWeaponMenuClick(itemKey: string, slot: number = HOST_SLOT) {
        const pawn = Instance.GetPlayerController(slot)?.GetPlayerPawn();
        if (!playersService.isValidEnt(pawn)) return;
        if (itemKey === "armor_cycle") {
            // no armor -> kevlar -> kevlar + helmet -> no armor
            const next = ARMOR_STATES[MathUtil.cycleIndex(ARMOR_STATES.indexOf(this.getArmorState(pawn)), 1, ARMOR_STATES.length)];
            this.setArmorState(pawn, next);
            Feedback.toPlayer(slot, `> Armor: ${ARMOR_STATE_NAME[next]}.`, "click");
        } else if (itemKey === "item_defuser") {
            // The kit is not a weapon but a flag of the player: on / off.
            const has = !pawn.HasDefuser();
            pawn.SetHasDefuser(has);
            Feedback.toPlayer(slot, `> Defuse kit: ${has ? "ON" : "OFF"}.`, "click");
        } else {
            if (this.isGuestMenu(slot) && KNIFE_KEY_SET.has(itemKey)) return;
            // An item the player already has (this exact subclass) is taken away again; otherwise it is given.
            const owned = this.findMenuItem(pawn, itemKey);
            if (owned) {
                this.removeWeapon(pawn, owned);
                Feedback.toPlayer(slot, `> Removed ${itemKey}.`, "click");
            } else {
                const ok = this.equipWeaponOnPawn(pawn, itemKey, { exactKnife: true });
                Feedback.toPlayer(slot, ok ? `> Gave ${itemKey}.` : `Failed to give ${itemKey}.`, ok ? "click" : "error");
            }
        }
        this.refreshWeaponMenuState(slot);
    }
}

/** Access to the custom HUD layout entity and panel class/text helpers. */
class HudLayouts {
    refreshHud(name: string, msg: string) {
        const lines = msg.split('\n');
        const maxLen = lines.reduce((max, line) => Math.max(max, line.length), 0);
        const paddedLines = lines.map(line => {
            const pad = maxLen - line.length;
            const left = Math.floor(pad / 2);
            const right = pad - left;
            return ' '.repeat(left) + line + ' '.repeat(right);
        });
        const combined = paddedLines.join('\n');
        // The text is embedded in a quoted console argument: a `"` would end it early.
        const s = combined.replace(/"/g, "'").replace(/ /g, NBSP).replace(/\n/g, " ");
        EntityUtil.killByName(name);
        Console.ServerCommand(EntityUtil.hudHintCommand(name, s));
        scheduler.waitForTicks(5).then(() => {
            EntityUtil.fireByName(name, "ShowHudHint", { activator: playersService.getHostPawn() ?? undefined });
        });
    }

    closeHud(name: string) {
        Console.ServerCommand(`ent_fire ${name} HideHudHint`);
        Console.ServerCommand(`ent_fire_delay ${name} kill 1`);
    }

    showWelcomeText(slot: number) {
        const layout = this.getHudLayout();
        if (!layout) return;
        layout.SetHasClassForPlayer(slot, "pu_welcome", "Show", true);
        scheduler.waitForTicks(WELCOME_TEXT_TICKS).then(() => {
            const l = this.getHudLayout();
            if (l) l.SetHasClassForPlayer(slot, "pu_welcome", "Show", false);
        });
    }

    /** What was last sent per panel class / dialog variable, so unchanged values are not sent again every tick. */
    private uiCache = new Map<string, string | boolean>();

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

    /** Gives the panel one class out of a group (a P-step, a grenade, an icon) and takes away the one it got before; null: none. */
    setCachedOneOf(layout: HudLayout, panelId: string, group: string, cls: string | null) {
        const key = `${panelId}|=${group}`;
        const old = this.uiCache.get(key);
        if (old === (cls ?? "")) return;
        if (typeof old === "string" && old) layout.SetHasClass(panelId, old, false);
        if (cls) layout.SetHasClass(panelId, cls, true);
        this.uiCache.set(key, cls ?? "");
    }

    setCachedPlayerText(layout: HudLayout, slot: number, panelId: string, varName: string, text: string) {
        this.sendIfChanged(`${slot}|${panelId}|${varName}`, text, () => layout.SetDialogVariableStringForPlayer(slot, panelId, varName, text));
    }

    setCachedPlayerClass(layout: HudLayout, slot: number, panelId: string, cls: string, on: boolean) {
        this.sendIfChanged(`${slot}|${panelId}|.${cls}`, on, () => layout.SetHasClassForPlayer(slot, panelId, cls, on));
    }

    setCachedHostText(layout: HudLayout, panelId: string, varName: string, text: string) { this.setCachedPlayerText(layout, HOST_SLOT, panelId, varName, text); }

    setCachedHostClass(layout: HudLayout, panelId: string, cls: string, on: boolean) { this.setCachedPlayerClass(layout, HOST_SLOT, panelId, cls, on); }

    /** A player left: what was sent to its slot no longer holds for the next player there. */
    forgetPlayer(slot: number) {
        for (const key of [...this.uiCache.keys()]) if (key.startsWith(`${slot}|`)) this.uiCache.delete(key);
    }

    private CachedLayout: HudLayout | null = null;

    private CachedLayoutTime = -1;

    // HUD UI: LAYOUT HELPERS
    getHudLayout() {
        const now = Instance.GetGameTime();
        if (playersService.isValidEnt(this.CachedLayout) && now - this.CachedLayoutTime < HUD_LAYOUT_CACHE_SECONDS) return this.CachedLayout;
        this.CachedLayout = (EntityUtil.findByName(HUD_LAYOUT_NAME) as HudLayout | undefined) ?? null;
        this.CachedLayoutTime = now;
        return this.CachedLayout;
    }

    ensureHudLayout() {
        if (!EntityUtil.findByName(HUD_LAYOUT_NAME)) {
            Console.ServerCommand(`ent_create custom_hud_layout { targetname "${HUD_LAYOUT_NAME}" layout "${HUD_LAYOUT_PATH}" }`);
            this.CachedLayout = null;
            hudFeed.clearLayoutCache();
        }
    }

    setHudClass(panelId: string, cls: string, on: boolean) {
        const layout = this.getHudLayout();
        if (layout) layout.SetHasClass(panelId, cls, on);
    }

    /**
     * Like `setHudClass`, but for the host only. The menus (and the keypress overlay) are drawn for the host: they are only ever
     * operated by the host, so the other players keep the layout's own state, which is "closed".
     */
    setHostHudClass(panelId: string, cls: string, on: boolean) {
        const layout = this.getHudLayout();
        if (layout) layout.SetHasClassForPlayer(HOST_SLOT, panelId, cls, on);
    }

    /**
     * Shows or hides one of the host's bottom menus (`Active` class), refreshes the hint line and plays the click.
     * `reopen` (closing: bring the toolbar back) runs before the hint line is refreshed, so the menu navigation is not
     * switched off and on again within the tick.
     */
    setMenuPanel(panelId: string, active: boolean, { click = true, reopen }: { click?: boolean, reopen?: () => void } = {}) {
        this.setHostHudClass(panelId, "Active", active);
        reopen?.();
        this.updatePersistentOverlay();
        if (click) Sounds.playSound("click");
    }

    // Marks exactly one of the numbered rows `${rowPrefix}0..N-1` as "Focused".
    setFocusedRow(layout: HudLayout, rowPrefix: string, rowCount: number, focusedRow: number) {
        for (let row = 0; row < rowCount; row++) layout.SetHasClass(`${rowPrefix}${row}`, "Focused", focusedRow === row);
    }

    flashHudElement(elementId: string, ticks: number) {
        const layout = this.getHudLayout();
        if (!layout) return;
        layout.SetHasClass(elementId, "Activated", true);
        scheduler.waitForTicks(ticks).then(() => {
            const l = this.getHudLayout();
            if (l) l.SetHasClass(elementId, "Activated", false);
        });
    }

    // HUD UI: PERSISTENT OVERLAY (hint line, modal panels)
    updatePersistentOverlay() {
        const layout = this.getHudLayout();
        if (!layout) return;
        // Hints that name a key bind are for the host, the only one with menus ("pu_hint_host"); the others get just the hints
        // without one (the countdown's "Get ready...") on "pu_hint", which is also the line the spectators' own hint replaces.
        const menuCoversHint = Menus.isOpen("settings");
        this.setCachedHostClass(layout, "pu_hint", "Hidden", menuCoversHint);
        this.setCachedHostClass(layout, "pu_hint_host", "Hidden", menuCoversHint || Menus.isActive("spectating"));
        this.setCachedText(layout, "pu_hint", "hint_text", Menus.publicHint());
        this.setCachedHostText(layout, "pu_hint_host", "hint_text", Menus.hostHint());

        menuInput.updateMenuNav();
    }

    setOverlayPanel(stateKey: 'settingsOpen' | 'toolbarOpen', panelId: string, open: boolean, { before, after }: { before?: () => void, after?: () => void } = {}) {
        toolbar.PU_STATE[stateKey] = open;
        const layout = this.getHudLayout();
        if (!layout) return;
        if (open && before) before();
        layout.SetHasClassForPlayer(HOST_SLOT, panelId, "Hidden", !open);
        layout.SetInputCaptureEnabled(HOST_SLOT, open);
        if (open && after) after();
        this.updatePersistentOverlay();
        Sounds.playSound("click");
    }
}

/** The scrolling HUD message feed (damage, flash, spotted, air-time messages). */
class HudMessageFeed {
    activeReplayTime: number | null = null;

    private hudMessages: HudMessage[] = [];

    /**
     * The last FEED_HISTORY_MAX messages, oldest first, for the settings window's FEED page. A message that is added up or
     * replaced is the same object, so it changes here too.
     */
    history: HudMessage[] = [];

    /** Goes up whenever `history` or one of its messages changes: the FEED page redraws when it differs from what it showed. */
    historyVersion = 0;

    private nextMsgId = 0;

    private hudDirty = false;

    private structuralDirty = false;

    private dirtyCells: Set<string> = new Set();

    private hudTickCounter = 0;

    private lastHudSyncTick = 0;

    private lastExpiryCheckTime = 0;

    private layoutCache = {
        rowsVisible: Array(MAX_MESSAGES).fill(null),
        icons:       Array(MAX_MESSAGES).fill(null),
        times:       Array(MAX_MESSAGES).fill(null),
        parts:       Array(MAX_MESSAGES).fill(null).map(() => Array(MAX_MSG_PARTS).fill(null)),
    };

    clearLayoutCache() {
        this.layoutCache.rowsVisible.fill(null);
        this.layoutCache.icons.fill(null);
        this.layoutCache.times.fill(null);
        for (let i = 0; i < MAX_MESSAGES; i++) this.layoutCache.parts[i].fill(null);
    }

    getWeaponIconClass(weapon: CSWeaponBase | null | undefined, inflictor: Entity | null | undefined): string {
        if (playersService.isValidEnt(weapon)) {
            const cls = weapons.getWeaponDataName(weapon) || "";

            if (cls.startsWith("weapon_")) return TextUtil.weaponIconClass(cls);
        }
        if (playersService.isValidEnt(inflictor)) {
            const cls = inflictor.GetClassName() || "";
            if (cls === "molotov_projectile" || cls === "incgrenade_projectile" || cls === "inferno") return "IconInferno";
            if (cls === "hegrenade_projectile") return "IconExplosion";
            if (cls.indexOf("taser") !== -1 || cls.indexOf("shock") !== -1 || cls.indexOf("lightning") !== -1) return "IconTaser";
            if (cls.indexOf("c4") !== -1 || cls.indexOf("bomb") !== -1) return "IconExplosion";
        }
        return "IconFall";
    }

    private markDirtyCell(row: number, part: number) {
        this.dirtyCells.add(row + "_" + part);
        this.hudDirty = true;
    }

    private markDirtyRow(row: number) { this.markDirtyCell(row, -1); }

    /** The message at `i` gets new parts (a replace or an added-up value) and counts as new again. */
    private updateMessage(i: number, parts: HudPart[], now: number, replayTime: number | null) {
        const m = this.hudMessages[i];
        m.parts = parts;
        m.time = now;
        m.replayTime = replayTime;
        this.markDirtyRow(this.hudMessages.length - 1 - i);
        this.historyVersion++;
    }

    addHudMessage(parts: string | HudPart[], type: string, agg?: { key: string, accum?: number | null } | null, replaceKey?: string) {
        if (typeof parts === "string") parts = [[parts, "Default"]];
        const now = Instance.GetGameTime();
        const replayTime = this.activeReplayTime;

        if (replaceKey) {
            for (let i = this.hudMessages.length - 1; i >= 0; i--) {
                const m = this.hudMessages[i];
                if (m.replaceKey === replaceKey) { this.updateMessage(i, parts, now, replayTime); return; }
            }
        }

        if (agg && agg.key && agg.accum != null) {
            for (let i = this.hudMessages.length - 1; i >= 0; i--) {
                const m = this.hudMessages[i];
                if (m.type === type && m.aggKey === agg.key) {
                    if (now - m.time < 0.5) {
                        const prevVal = parseInt(String(m.parts[agg.accum]?.[0] || "0"), 10) || 0;
                        const newVal  = parseInt(String(parts[agg.accum]?.[0] || "0"), 10) || 0;
                        const newParts = m.parts.slice();
                        newParts[agg.accum] = [(prevVal + newVal) + " ", parts[agg.accum][1]];
                        this.updateMessage(i, newParts, now, replayTime);
                        return;
                    }
                    break;
                }
            }
        }
        const msg: HudMessage = {
            parts, type, time: now, replayTime,
            id: ++this.nextMsgId,
            aggKey: agg?.key || null,
            replaceKey: replaceKey || null,
        };
        this.hudMessages.push(msg);
        if (this.hudMessages.length > MAX_MESSAGES) this.hudMessages.shift();
        this.history.push(msg);
        if (this.history.length > FEED_HISTORY_MAX) this.history.shift();
        this.historyVersion++;
        this.structuralDirty = true;
        this.hudDirty = true;
    }

    /** The FEED page's CLEAR: forgets the history (the messages on screen stay until their lifetime ends). */
    clearHistory() {
        this.history = [];
        this.historyVersion++;
    }

    /** A message as one line of plain text (FEED page > DUMP TO CONSOLE): an icon becomes its name (IconAk47 -> Ak47). */
    static plainText(m: HudMessage): string {
        const text = m.parts.map(p => p[2] ? ` ${p[2].replace(/^Icon/, "")} ` : (p[0] ?? "")).join("").replace(/\s+/g, " ").trim();
        return m.replayTime !== null ? `${m.replayTime.toFixed(2)}s ${text}` : text;
    }

    reportGrenadeAirTime(className: string | null | undefined, spawnTime: number, ownerName: string, now: number) {
        const iconType = GrenadeCatalog.getGrenadeIconType(className);
        const flightTime = now - spawnTime;
        // Without a known thrower (e.g. a replayed or rethrown grenade) the "[Thrown by ...]" part is left out.
        const parts: HudPart[] = [
            ["Air Time: ", "Default"],
            [`${flightTime.toFixed(2)}s `, "Yellow"],
        ];
        if (ownerName !== "Unknown") parts.push([`[Thrown by ${ownerName}]`, "Grey"]);
        this.addHudMessage(parts, iconType);
    }

    private renderPart(layout: HudLayout, i: number, p: number, part: HudPart | null | undefined) {
        const cached = this.layoutCache.parts[i][p];
        const hasImgPanel = (p === MSG_ICON_SLOT);
        const rawIsIcon = !!(part && part[2]);
        const isIcon = rawIsIcon && hasImgPanel;
        const isText = !rawIsIcon && !!(part && part[0] != null && part[0] !== "");

        if (cached) {
            if (cached.isIcon === isIcon && cached.isText === isText) {
                if (isIcon && cached.iconClass === part[2]) return;
                if (isText && cached.text === part[0] && cached.color === part[1]) return;
                if (!isIcon && !isText) return;
            }
        }

        const labelId = `pu_msg_p${p}_${i}`;
        const imgId   = `pu_msg_p${p}_${i}_img`;

        if (cached) {
            if (cached.color) layout.SetHasClass(labelId, cached.color, false);
            if (hasImgPanel) {
                if (cached.iconClass) layout.SetHasClass(imgId, cached.iconClass, false);
                if (cached.sizeClass) layout.SetHasClass(imgId, cached.sizeClass, false);
            }
        }

        if (isIcon) {
            const sizeClass = GrenadeCatalog.getIconSizeClass(part[2] as string);
            layout.SetHasClass(imgId, part[2] as string, true);
            layout.SetHasClass(imgId, sizeClass, true);
            layout.SetHasClass(imgId, "Visible", true);
            layout.SetHasClass(labelId, "Hidden", true);
            this.layoutCache.parts[i][p] = { isIcon: true, isText: false, iconClass: part[2], sizeClass, text: null, color: null };
        } else if (isText) {
            if (!cached || cached.text !== part[0]) layout.SetDialogVariableString(labelId, `msg_p${p}_${i}`, part[0] as string);
            const color = part[1] || "Default";
            layout.SetHasClass(labelId, color, true);
            layout.SetHasClass(labelId, "Hidden", false);
            if (hasImgPanel) layout.SetHasClass(imgId, "Visible", false);
            this.layoutCache.parts[i][p] = { isIcon: false, isText: true, text: part[0], color, iconClass: null, sizeClass: null };
        } else {
            layout.SetHasClass(labelId, "Hidden", true);
            if (hasImgPanel) layout.SetHasClass(imgId, "Visible", false);
            this.layoutCache.parts[i][p] = { isIcon: false, isText: false, text: null, color: null, iconClass: null, sizeClass: null };
        }
    }

    private renderRow(layout: HudLayout, i: number) {
        const msg = this.hudMessages[this.hudMessages.length - 1 - i];
        const rowId = `pu_msg_${i}`;
        if (!msg) {
            if (this.layoutCache.rowsVisible[i] !== false) {
                layout.SetHasClass(rowId, "Visible", false);
                this.layoutCache.rowsVisible[i] = false;
            }
            if (this.layoutCache.times[i] !== false) {
                layout.SetHasClass(`pu_msg_time_${i}`, "Hidden", true);
                this.layoutCache.times[i] = false;
            }
            for (let p = 0; p < MAX_MSG_PARTS; p++) this.renderPart(layout, i, p, null);
            return;
        }
        if (this.layoutCache.rowsVisible[i] !== true) {
            layout.SetHasClass(rowId, "Visible", true);
            this.layoutCache.rowsVisible[i] = true;
        }
        const iconId = `pu_msg_icon_${i}`;
        const typeClass = HUD_TYPE_CLASSES[msg.type] ?? "";
        if (this.layoutCache.icons[i] !== typeClass) {
            if (this.layoutCache.icons[i]) layout.SetHasClass(iconId, this.layoutCache.icons[i], false);
            if (typeClass)            layout.SetHasClass(iconId, typeClass, true);
            this.layoutCache.icons[i] = typeClass;
        }

        const timeLabelId = `pu_msg_time_${i}`;
        const hasTime = (msg.replayTime !== null && msg.replayTime !== undefined);
        if (this.layoutCache.times[i] !== hasTime) {
            layout.SetHasClass(timeLabelId, "Hidden", !hasTime);
            this.layoutCache.times[i] = hasTime;
        }
        if (hasTime) {
            layout.SetDialogVariableString(timeLabelId, `msg_time_${i}`, `${msg.replayTime!.toFixed(2)}s`);
        }

        for (let p = 0; p < MAX_MSG_PARTS; p++) this.renderPart(layout, i, p, msg.parts[p]);
    }

    updateHudMessages() {
        this.hudTickCounter++;
        const now = Instance.GetGameTime();
        if (now - this.lastExpiryCheckTime >= EXPIRY_CHECK_INTERVAL) {
            this.lastExpiryCheckTime = now;
            const initialLen = this.hudMessages.length;
            this.hudMessages = this.hudMessages.filter(m => now - m.time < SETTINGS.message_lifetime.value);
            if (this.hudMessages.length !== initialLen) {
                this.structuralDirty = true;
                this.hudDirty = true;
            }
        }
        if (!this.hudDirty) return;
        if (!this.structuralDirty) {
            const sinceLast = this.hudTickCounter - this.lastHudSyncTick;
            if (sinceLast < HUD_SYNC_RATE) return;
        }
        this.lastHudSyncTick = this.hudTickCounter;
        this.hudDirty = false;
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        if (this.structuralDirty) {
            this.structuralDirty = false;
            this.dirtyCells.clear();
            for (let i = 0; i < MAX_MESSAGES; i++) this.renderRow(layout, i);
        } else {
            for (const key of this.dirtyCells) {
                const sep = key.indexOf("_");
                const i = parseInt(key.slice(0, sep), 10);
                const p = parseInt(key.slice(sep + 1), 10);
                if (p === -1) this.renderRow(layout, i);
                else {
                    const msg = this.hudMessages[this.hudMessages.length - 1 - i];
                    this.renderPart(layout, i, p, msg ? msg.parts[p] : null);
                }
            }
            this.dirtyCells.clear();
        }
    }
}

/** MENDING: armor that took damage is put back to 100 right away (players and bots). Runs from the damage event only. */
class ArmorMending {
    onDamage(pawn: CSPlayerPawn | null | undefined) {
        if (!SETTINGS.mending.value) return;
        if (!playersService.isValidEnt(pawn)) return;
        const armor = pawn.GetArmor();
        if (armor > 0 && armor < 100) pawn.SetArmor(100);
    }
}

/** Floating damage numbers in the world. */
class FloatingTexts {
    private floatingTextCounter = 0;

    private activeFloatingTexts: FloatingText[] = [];

    clearFloatingTexts() {
        for (const text of this.activeFloatingTexts) EntityUtil.killByName(text.name);
        this.activeFloatingTexts = [];
    }

    spawnFloatingDamageText(position: Vec3, damageAmount: number, isDucking: boolean = false) {
        const id = ++this.floatingTextCounter;
        const textName = `pu_float_dmg_${id}`;
        const heightOffset = isDucking ? FLOATING_TEXT_HEIGHT_DUCKING : FLOATING_TEXT_HEIGHT_STANDING;
        const spawnPos = {
            x: position.x + (Math.random() * 20 - 10),
            y: position.y + (Math.random() * 20 - 10),
            z: position.z + heightOffset + (Math.random() * 8),
        };
        const dmgStr = Math.floor(damageAmount).toString();
        Console.ServerCommand(
            `ent_create point_worldtext { ` +
            `targetname "${textName}" ` +
            `message "${NBSP}${NBSP}${dmgStr}${NBSP}" ` +
            `origin "${spawnPos.x} ${spawnPos.y} ${spawnPos.z}" ` +
            `color "${(DAMAGE_COLORS[SETTINGS.floating_damage_color.value] ?? DAMAGE_COLORS[0]).rgb} 255" ` +
            `font_size 80 ` +
            `world_units_per_pixel 0.125 ` +
            `justify_horizontal 1 justify_vertical 1 ` +
            `reorient_mode 1 ` +
            `enabled 1 ` +
            `fullbright 1 ` +
            `spawnflags 1 ` +
            `angles "0 0 90" }`
        );
        this.activeFloatingTexts.push({
            name: textName,
            startTime: Instance.GetGameTime(),
            startX: spawnPos.x, startY: spawnPos.y, startZ: spawnPos.z,
        });
    }

    updateFloatingTexts() {
        if (this.activeFloatingTexts.length === 0) return;
        const now = Instance.GetGameTime();
        for (let i = this.activeFloatingTexts.length - 1; i >= 0; i--) {
            const text = this.activeFloatingTexts[i];
            const elapsed = now - text.startTime;
            if (elapsed >= FLOATING_TEXT_LIFESPAN) {
                EntityUtil.killByName(text.name);
                this.activeFloatingTexts.splice(i, 1);
                continue;
            }
            const progress = elapsed / FLOATING_TEXT_LIFESPAN;
            const newZ = text.startZ + progress * FLOATING_TEXT_RISE;
            EntityUtil.fireByName(text.name, "SetAbsOrigin", { value: `${text.startX} ${text.startY} ${newZ}` });
        }
    }
}

/** Brute-force grenade lineup scanner: zones, scan queue, physics stepping and results. */
class LineupScanner {
    throwType = "stand";

    throwClick = "left";

    isScanning = false;

    scanQueue: ScanNode[] = [];

    activeProjectiles: ActiveProjectile[] = [];

    private scanTicksElapsed = 0;

    scanEyePos: Vec3 | null = null;

    totalScanAngles = 0;

    scanStartRealMs = 0;

    scannedGrenadeClass = "smokegrenade_projectile";

    scanPreState: ScanPreState | null = null;

    refThrow: RefThrow = {
        eyeZ: null, jumpVelZ: null, posOffset: null, fwdVel: null,
        worldPosX: null, worldPosY: null, worldVelX: null, worldVelY: null,
        throwType: null, throwClick: null,
    };

    resetRefThrow() { for (const k of Object.keys(this.refThrow)) this.refThrow[k] = null; }

    getThrowArmSpeed(click: string): number {
        return click === "right" ? THROW_SPEED_RIGHT : click === "middle" ? THROW_SPEED_BOTH : THROW_SPEED_LEFT;
    }

    moveDirToYawOffset(moveDir: string): number {
        switch (moveDir) {
            case "wa": case "aw": return   45;
            case "wd": case "dw": return  -45;
            case "sa": case "as": return  135;
            case "sd": case "ds": return -135;
            case "w":             return    0;
            case "a":             return   90;
            case "s":             return  180;
            case "d":             return  -90;
            default:              return    0;
        }
    }

    /**
     * Everything about the reference throw that does NOT depend on the aim angle.
     * Computed once per scan; `buildThrow` then only does the per-angle math.
     * When a reference throw was captured (`refThrow`) its measured values win over the built-in constants.
     */
    private createThrowParams(eyePos: Vec3): ThrowParams {
        const info = GrenadeCatalog.parseThrowType(this.throwType);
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
            let viewOffsetZ = 0;
            if (this.throwClick === "middle") viewOffsetZ -= 6.0;
            if (this.throwClick === "right")  viewOffsetZ -= 12.0;
            spawnEyeZ = eyePos.z + viewOffsetZ + (isJump ? (isDuck ? JUMP_HEIGHT_DUCK : JUMP_HEIGHT) : 0);
        }

        const defaultJumpVelZ = isDuck ? JUMP_VEL_Z_DUCK : JUMP_VEL_Z;
        const jumpVelZ = isJump ? (refMatches && ref.jumpVelZ !== null ? ref.jumpVelZ : defaultJumpVelZ) : 0;

        const defaultPosOffset = isMoving ? JUMP_FORWARD_OFFSET : 0;
        const defaultForwardVel = isMoving ? JUMP_FORWARD_VEL : 0;

        return {
            eyePos,
            spawnEyeZ,
            armSpeed: this.getThrowArmSpeed(this.throwClick),
            isMoving,
            moveYawOffset: this.moveDirToYawOffset(info.moveDir),
            posOffset: useRefMoving && ref.posOffset !== null ? ref.posOffset : defaultPosOffset,
            forwardVel: useRefMoving && ref.fwdVel !== null ? ref.fwdVel : defaultForwardVel,
            worldPosX: useRefStanding && ref.worldPosX !== null ? ref.worldPosX : 0,
            worldPosY: useRefStanding && ref.worldPosY !== null ? ref.worldPosY : 0,
            worldVelX: useRefStanding && ref.worldVelX !== null ? ref.worldVelX : 0,
            worldVelY: useRefStanding && ref.worldVelY !== null ? ref.worldVelY : 0,
            jumpVelZ,
        };
    }

    /** Where a grenade thrown at `targetAngles` spawns and how fast it leaves the hand. */
    private buildThrow(targetAngles: { pitch: number, yaw: number }, t: ThrowParams): { spawn: Vec3, velocity: Vec3 } {
        const fwd = MathUtil.getAdjustedForward(targetAngles.pitch, targetAngles.yaw);
        const moveRad = (targetAngles.yaw + t.moveYawOffset) * DEG2RAD;

        const throwOrigin = {
            x: t.eyePos.x + (t.isMoving ? Math.cos(moveRad) * t.posOffset : 0) + t.worldPosX,
            y: t.eyePos.y + (t.isMoving ? Math.sin(moveRad) * t.posOffset : 0) + t.worldPosY,
            z: t.spawnEyeZ,
        };
        const spawn = MathUtil.pointAhead(throwOrigin, fwd, ARM_REACH_DISTANCE);
        const velocity = {
            x: fwd.x * t.armSpeed + (t.isMoving ? Math.cos(moveRad) * t.forwardVel : 0) + t.worldVelX,
            y: fwd.y * t.armSpeed + (t.isMoving ? Math.sin(moveRad) * t.forwardVel : 0) + t.worldVelY,
            z: fwd.z * t.armSpeed + t.jumpVelZ,
        };
        return { spawn, velocity };
    }

    getAllGrenades() {
        const a = [];
        for (const cls of GRENADE_CLASSES) {
            for (const e of EntityUtil.findByClass(cls)) {
                const name = e.GetEntityName() || "";
                if (name.startsWith("sim_nade_")) continue;
                a.push(e);
            }
        }
        return a;
    }

    snapshotAllGrenades() { return new Set(this.getAllGrenades()); }

    // LINEUP: SCAN PRE-STATE CAPTURE / RESTORE
    private captureScanPreState() {
        const snapshot: ScanPreState = {
            trajectoryTimeSpectator: Console.GetConvarNumber("sv_grenade_trajectory_time_spectator") ?? 0,
            pawns: [],
        };
        for (const ctrl of playersService.getValidPlayers()) {
            const pawn = ctrl.GetPlayerPawn();
            if (!playersService.isValidEnt(pawn)) continue;
            const pos = pawn.GetAbsOrigin();
            const ang = pawn.GetEyeAngles();
            const active = pawn.GetActiveWeapon();
            snapshot.pawns.push({
                slot: ctrl.GetPlayerSlot(),
                isBot: ctrl.IsBot(),
                team: ctrl.GetTeamNumber(),
                x: pos.x, y: pos.y, z: pos.z,
                pitch: ang.pitch, yaw: ang.yaw, roll: ang.roll,
                ducking: playersService.isPawnDucking(pawn),
                weapon: (playersService.isValidEnt(active)) ? active.GetClassName() : null,
            });
        }
        return snapshot;
    }

    async restoreScanPreState() {
        const preState = this.scanPreState;
        this.scanPreState = null;
        if (!preState) return;

        Console.SetConvar("sv_grenade_trajectory_time_spectator", preState.trajectoryTimeSpectator);

        const humans   = preState.pawns.filter(p => !p.isBot && playersService.isPlayableTeam(p.team));
        const tBotSnaps  = preState.pawns.filter(p => p.isBot && p.team === TEAM_T);
        const ctBotSnaps = preState.pawns.filter(p => p.isBot && p.team === TEAM_CT);

        botManager.add([...tBotSnaps.map((): PlayableTeam => TEAM_T), ...ctBotSnaps.map((): PlayableTeam => TEAM_CT)]);

        // Wait (up to 60 ticks) until every human has a living pawn again and the bots are back, then 2 ticks more.
        const pawnOf = (slot: number) => Instance.GetPlayerController(slot)?.GetPlayerPawn();
        const expectedBots = tBotSnaps.length + ctBotSnaps.length;
        const everybodyBack = () => playersService.getBots().length === expectedBots
            && humans.every(p => { const pawn = pawnOf(p.slot); return playersService.isValidEnt(pawn) && pawn.IsAlive(); });
        if (!everybodyBack()) await scheduler.waitUntil(everybodyBack, 59);
        await scheduler.waitForTicks(2);

        const placePawn = (pawn: CSPlayerPawn, snap: PawnSnapshot, pos: Vec3 = snap) => {
            positions.doTeleport(pawn, {
                x: pos.x, y: pos.y, z: pos.z,
                pitch: snap.pitch, yaw: snap.yaw,
                ducking: snap.ducking,
                weapon: snap.weapon,
            }, false);
        };

        for (const p of humans) {
            const pawn = pawnOf(p.slot);
            if (!playersService.isValidEnt(pawn)) continue;
            placePawn(pawn, p, (p.slot === HOST_SLOT && lineupMenus.scanOrigin) ? lineupMenus.scanOrigin : p);
        }

        const allBots = playersService.getBots();
        const placeBots = (team: PlayableTeam, snaps: PawnSnapshot[]) => {
            const ctrls = allBots.filter(b => b.GetTeamNumber() === team);
            for (let i = 0; i < snaps.length && i < ctrls.length; i++) {
                const ctrl = ctrls[i];
                const pawn = ctrl.GetPlayerPawn();
                if (!playersService.isValidEnt(pawn)) continue;
                placePawn(pawn, snaps[i]);
                if (snaps[i].ducking) bots.BotAnchors.duck.set(pawn, ctrl, true);
            }
        };
        placeBots(TEAM_T, tBotSnaps);
        placeBots(TEAM_CT, ctBotSnaps);

        glow.updateAllGlows(true);
        markers.syncPosTriangles();
    }

    // LINEUP: SCAN ENGINE
    startScanExecution(params: { yawRange: number, pitchRange: number, stepSize: number }) {
        const pawn = playersService.getHostPawn();
        if (!pawn) return;

        this.scanPreState = this.captureScanPreState();

        Console.SetConvar("sv_grenade_trajectory_time_spectator", 0);
        botManager.kickAll();

        const yR = params.yawRange;
        const pR = params.pitchRange;
        let   st = params.stepSize;
        if (st < 0.01) st = 0.01;
        const ang  = pawn.GetEyeAngles();
        const sy = ang.yaw   - yR, ey = ang.yaw   + yR;
        const sp = ang.pitch - pR, ep = ang.pitch + pR;
        const numY = ((ey - sy) / st) + 1;
        const numP = ((ep - sp) / st) + 1;
        lineupMenus.foundLineups = [];
        this.scanQueue = [];
        this.activeProjectiles = [];
        this.scanTicksElapsed = 0;
        throws.grenadeTracker.clear();
        throws.knownProjectileEntities = this.snapshotAllGrenades();
        const throwParams = this.createThrowParams(this.scanEyePos!);
        for (let yi = 0; yi < numY; yi++) {
            const y = sy + yi * st;
            for (let pi = 0; pi < numP; pi++) {
                const p = sp + pi * st;
                const r = this.buildThrow({ pitch: p, yaw: y }, throwParams);
                this.scanQueue.push({ pitch: p, yaw: y, vx: r.velocity.x, vy: r.velocity.y, vz: r.velocity.z, spawn: r.spawn });
            }
        }
        this.totalScanAngles  = this.scanQueue.length;
        this.scanStartRealMs  = Date.now();
        lineupMenus.showScanProgressPanel();
        cvars.applyPipPreview(false);
        cvars.applyGrenadeTrails(false);
        Console.SetConvar("host_timescale", SETTINGS.lineup_scan_speed.value);
        Console.ServerCommand(`volume 0`);
        TextUtil.printToConsole(`> Scan [${GrenadeCatalog.formatThrowName(this.throwType, this.throwClick)}]: ${this.totalScanAngles} projections.`);
        this.isScanning = true;
        // Not updated during the scan (see GameLoop.runTick): hidden instead of staying up.
        targetHints.hideAll();
        hudLayouts.updatePersistentOverlay();
    }

    async finalizeScan(wasAborted: boolean): Promise<void> {
        for (const p of this.activeProjectiles) if (p.ent.IsValid()) p.ent.Kill();
        Console.ServerCommand(`ent_fire sim_nade_* kill`);
        Console.SetConvar("host_timescale", 1.0);
        cvars.applyPipPreview(SETTINGS.pip_preview.value);
        cvars.applyGrenadeTrails(SETTINGS.grenade_trails.value);
        const done = this.totalScanAngles - this.scanQueue.length - this.activeProjectiles.length;
        this.isScanning = false;
        this.scanQueue = [];
        this.activeProjectiles = [];
        hudLayouts.updatePersistentOverlay();

        TextUtil.printToConsole(wasAborted
            ? `> Scan aborted — ${done}/${this.totalScanAngles} angles, ${lineupMenus.foundLineups.length} lineups.`
            : `> Scan done: ${lineupMenus.foundLineups.length} valid paths.`);

        lineupMenus.hideScanProgressPanel();

        await this.restoreScanPreState();

        if (lineupMenus.foundLineups.length > 0) {
            lineupMenus.foundLineups.sort((a, b) => a.duration - b.duration);
            lineupMenus.openResultMenu(2);
        } else if (wasAborted) {
            if (lineupMenus.LU_UI.scanReopenToolbar) toolbar.reopenToolbarAtLineup(lineupMenus.LU_UI.scanReopenSubIdx);
        } else {
            hudLayouts.refreshHud("LineupEmptyUI", "No lineups found");
            scheduler.waitForTicks(LINEUP_EMPTY_HINT_TICKS).then(() => {
                hudLayouts.closeHud("LineupEmptyUI");
                if (lineupMenus.LU_UI.scanReopenToolbar) toolbar.reopenToolbarAtLineup(lineupMenus.LU_UI.scanReopenSubIdx);
            });
        }

        await scheduler.waitForTicks(SCAN_SOUND_STOP_DELAY_TICKS);
        Console.ServerCommand(`stopsound`);
        Console.ServerCommand(`volume 1`);
        Sounds.playSound(wasAborted && lineupMenus.foundLineups.length === 0 ? "error" : "success");
    }

    processScanPhysics(now: number) {
        if (!this.isScanning) return;
        this.scanTicksElapsed++;
        lineupMenus.updateScanProgressPanel();

        const nadeType    = GrenadeCatalog.grenadeClassToType(this.scannedGrenadeClass);
        const fuseTicks   = GrenadeCatalog.grenadeDefByType(nadeType)?.fuseTicks;
        const maxInFlight = SETTINGS.lineup_max_projectiles.value;

        const spawnThisTick = (this.scanTicksElapsed % 2) === 0;
        if (spawnThisTick && this.scanQueue.length > 0 && this.activeProjectiles.length < maxInFlight) {
            const node = this.scanQueue.shift()!;
            const id   = `sim_nade_${this.scanTicksElapsed}_${this.activeProjectiles.length}_${this.scanQueue.length}`;
            let spawned = null;
            try {
                spawned = GrenadeCatalog.spawnProjectile({
                    type: nadeType,
                    position: node.spawn,
                    velocity: { x: node.vx, y: node.vy, z: node.vz },
                }, false);
            } catch (e) {
                Console.Log(`> Scan grenade spawn failed: ${e}`);
            }
            if (playersService.isValidEnt(spawned)) {
                spawned.SetEntityName(id);
                EntityUtil.fireOn(spawned, "DisableShadow");
                if (menuInput.hideScanGrenade) {
                    EntityUtil.fireOn(spawned, "setscale", { value: "0" });
                    EntityUtil.fireOn(spawned, "Alpha", { value: "0" });
                }
                this.activeProjectiles.push({
                    id, ent: spawned,
                    pitch: node.pitch, yaw: node.yaw,
                    vx: node.vx, vy: node.vy, vz: node.vz,
                    age: 0, spawnGameTime: now, path: [],
                });
            }
        }

        for (let i = this.activeProjectiles.length - 1; i >= 0; i--) {
            const item = this.activeProjectiles[i];
            item.age++;
            const ent = item.ent;
            if (playersService.isValidEnt(ent)) {
                if (item.spawnGameTime !== null) playersService.appendIfMoved(item.path, ent.GetAbsOrigin());
                if (item.age < 5) continue;
                const stopped  = MathUtil.vecMag(ent.GetAbsVelocity()) < 0.1;
                const timedOut = item.spawnGameTime !== null && (now - item.spawnGameTime) >= GRENADE_MAX_LIFETIME_G;
                // The tick a hand-thrown fused grenade is last seen on: where it would detonate. It is removed here
                // instead of detonating, so the scan creates no blast, flash or fire effects.
                const fused    = fuseTicks !== undefined && item.age >= fuseTicks;
                if (stopped || timedOut || fused) {
                    this.checkAndAddLineup(item, ent.GetAbsOrigin(), now);
                    EntityUtil.fireOn(ent, "kill");
                    this.activeProjectiles.splice(i, 1);
                } else if (item.age > MAX_SCAN_TICKS) {
                    EntityUtil.fireOn(ent, "kill");
                    this.activeProjectiles.splice(i, 1);
                }
            } else if (item.spawnGameTime !== null) {
                EntityUtil.fireByName("inferno", "kill");
                if (item.path.length > 0) this.checkAndAddLineup(item, item.path[item.path.length - 1], now);
                this.activeProjectiles.splice(i, 1);
            } else if (item.age > 10) {
                this.activeProjectiles.splice(i, 1);
            }
        }
        if (this.scanQueue.length === 0 && this.activeProjectiles.length === 0) this.finalizeScan(false);
    }

    private checkAndAddLineup(item: ActiveProjectile, pos: Vec3, now: number) {
        for (let i = 0; i < MAX_ZONES; i++) {
            const z = lineupMenus.zones[i];
            if (!z.min || !z.max) continue;
            if (pos.x >= z.min.x && pos.x <= z.max.x &&
                pos.y >= z.min.y && pos.y <= z.max.y &&
                pos.z >= z.min.z && pos.z <= z.max.z) {
                const airTime = item.spawnGameTime !== null ? (now - item.spawnGameTime) : 0;
                lineupMenus.foundLineups.push({ pitch: item.pitch, yaw: item.yaw, path: [...item.path], duration: airTime, zoneIndex: i });
                return;
            }
        }
    }

    // LINEUP: ZONE RENDERING
    /** Every tick outside a scan: the zone boxes, and the zone being defined following the crosshair. */
    drawTargetZone(pawn: CSPlayerPawn | null | undefined) {
        this.drawZoneBoxes(DebugDraw.TICK_LINE_SECONDS);
        const focusIdx = (Menus.isOpen("lineupTarget") && lineupMenus.LU_UI.targetRow === 1) ? lineupMenus.LU_UI.targetZoneIdx : lineupMenus.activeZoneIndex;
        const z = lineupMenus.zones[focusIdx];
        if (!z || z.points.length === 0 || z.points.length >= 3 || !pawn) return;
        const [r, g, b] = ZONE_COLORS[focusIdx];
        const sp = playersService.getAimTraceEnd(pawn);
        if (z.points.length === 1) {
            const p1 = z.points[0];
            DebugDraw.drawLine(p1, {x:sp.x,y:sp.y,z:p1.z}, r, g, b);
            DebugDraw.drawLine(sp, {x:sp.x,y:sp.y,z:p1.z}, Math.max(0, r-55), Math.max(0, g-55), Math.max(0, b-55));
            DebugDraw.drawLine({x:p1.x,y:p1.y,z:p1.z},{x:sp.x,y:p1.y,z:p1.z}, r, g, b);
            DebugDraw.drawLine({x:sp.x,y:p1.y,z:p1.z},{x:sp.x,y:sp.y,z:p1.z}, r, g, b);
            DebugDraw.drawLine({x:sp.x,y:sp.y,z:p1.z},{x:p1.x,y:sp.y,z:p1.z}, r, g, b);
            DebugDraw.drawLine({x:p1.x,y:sp.y,z:p1.z},{x:p1.x,y:p1.y,z:p1.z}, r, g, b);
        } else {
            const [p1, p2] = z.points;
            const zLo = Math.min(p1.z, p2.z, sp.z);
            const zHi = Math.max(p1.z, p2.z, sp.z);
            DebugDraw.drawBoxEdges(
                { x: Math.min(p1.x,p2.x), y: Math.min(p1.y,p2.y), z: zLo },
                { x: Math.max(p1.x,p2.x), y: Math.max(p1.y,p2.y), z: zHi },
                r, g, b
            );
        }
    }

    private static readonly ZONE_REDRAW_TICKS = 8;

    /**
     * During a scan the zones cannot change: their boxes are only drawn every ZONE_REDRAW_TICKS ticks, with lines that last
     * one tick longer than that (so there is no gap between two draws).
     */
    drawZonesWhileScanning() {
        if (this.scanTicksElapsed % LineupScanner.ZONE_REDRAW_TICKS === 0) {
            // In game time, like the ticks (64 per second), so host_timescale does not matter.
            this.drawZoneBoxes((LineupScanner.ZONE_REDRAW_TICKS + 1) / 64);
        }
    }

    /** The boxes of all finished zones, in their colours; `duration` in game seconds. */
    private drawZoneBoxes(duration: number) {
        for (let i = 0; i < MAX_ZONES; i++) {
            const z = lineupMenus.zones[i];
            const [r, g, b] = ZONE_COLORS[i];
            if (z.min && z.max) DebugDraw.drawBoxEdges(z.min, z.max, r, g, b, duration);
        }
    }

    // LINEUP: RENDERING OVERLAYS
    drawLineupOverlay() {
        if (!Menus.isOpen("lineupResult") || !lineupMenus.foundLineups.length) return;
        const lu = lineupMenus.foundLineups[lineupMenus.LU_UI.resultIndex];
        if (lu?.path?.length > 1) {
            const baseColor = ZONE_COLORS[lu.zoneIndex ?? 0];
            const r = Math.min(255, baseColor[0] + 100);
            const g = Math.min(255, baseColor[1] + 100);
            const b = Math.min(255, baseColor[2] + 100);

            for (let j = 0; j < lu.path.length - 1; j++) {
                DebugDraw.drawLine(lu.path[j], lu.path[j+1], r, g, b, 0.15);
            }
        }
    }

    computeScanCount() {
        const numY = Math.floor((2 * lineupMenus.LU_UI.scanYawRange) / lineupMenus.LU_UI.scanStepSize) + 1;
        const numP = Math.floor((2 * lineupMenus.LU_UI.scanPitchRange) / lineupMenus.LU_UI.scanStepSize) + 1;
        return numY * numP;
    }
}

/** Tracks player throw inputs and grenades, re-throws and recorded grenade spawning. */
class ThrowTracker {
    knownProjectileEntities: Set<Entity> = new Set();


    /**
     * Player slot -> the keys of that player's latest throw. A record starts when ATTACK or ATTACK2 goes down with a grenade
     * in hand (the pin is pulled; down and up again in one tick counts too), collects every key seen until both are up
     * again (the tick they are let go included) and stays until the next throw starts, so everything that asks about one
     * throw gets the same keys (classifyThrow). Clicks with any other weapon leave it alone. Only for human players: bot
     * throws are never classified.
     */
    pawnThrowInputTracker = new Map<number, ThrowRecord>();

    /** Live grenade -> when it was first seen and who threw it, for the air-time message. */
    grenadeTracker = new Map<Entity, { spawnTime: number, ownerName: string, className: string, reported: boolean }>();

    lastGrenades: Record<string, NadeData | null> = { last: null, smoke: null, flash: null, he: null, molotov: null, decoy: null };

    /**
     * The script's own grenades (replays, rethrows). OnGrenadeThrow may report one while it is being spawned (the flag) or
     * later in the tick (the set), so both are checked: a grenade that is neither is a real throw.
     */
    private spawningOwnNade = false;
    private ownNades = new WeakSet<Entity>();

    isOwnNade(projectile: Entity): boolean { return this.spawningOwnNade || this.ownNades.has(projectile); }

    // THROW TYPE
    private static holdsGrenade(pawn: CSPlayerPawn): boolean {
        const active = pawn.GetActiveWeapon();
        return playersService.isValidEnt(active) && active.GetData()?.GetGearSlot() === CSGearSlot.GRENADES;
    }

    private static nameOf(pawn: CSPlayerPawn): string { return pawn.GetPlayerController()?.GetPlayerName() ?? "?"; }

    /** One tick of a player's throw record (pawnThrowInputTracker); returns the record to keep. */
    private captureThrowInputs(pawn: CSPlayerPawn, record: ThrowRecord | undefined) {
        const held     = pawn.IsInputPressed(CSInputs.ATTACK) || pawn.IsInputPressed(CSInputs.ATTACK2);
        const pressed  = pawn.WasInputJustPressed(CSInputs.ATTACK) || pawn.WasInputJustPressed(CSInputs.ATTACK2);
        const released = pawn.WasInputJustReleased(CSInputs.ATTACK) || pawn.WasInputJustReleased(CSInputs.ATTACK2);
        if (record?.pinPulled) {
            if (!held && !released) { record.pinPulled = false; return record; }
        } else {
            // A click that went down: also one that is up again in the same tick (a jumpthrow bind's +attack; -attack).
            // The weapon is only looked at then: this runs for every player each tick.
            if (!held && !pressed) return record;
            if (!ThrowTracker.holdsGrenade(pawn)) {
                if (pressed) TextUtil.printToConsoleDebug(`[throw] ${ThrowTracker.nameOf(pawn)}: click with ${pawn.GetActiveWeapon()?.GetClassName() ?? "nothing"} in hand, no throw`);
                return record;
            }
            record = { leftclick: false, rightclick: false, pinPulled: true, release: null };
            TextUtil.printToConsoleDebug(`[throw] ${ThrowTracker.nameOf(pawn)}: pin pulled`);
        }
        const inputs = readInputs(pawn);
        const down = (input: CSInputs) => (inputs & input) !== 0;
        if (down(CSInputs.ATTACK))  record.leftclick  = true;
        if (down(CSInputs.ATTACK2)) record.rightclick = true;
        if (!held) {   // let go: how the pawn is now completes the record of this throw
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
                duck:   playersService.isPawnDucking(pawn),
                time:   Instance.GetGameTime(),
                angles: pawn.GetEyeAngles(),
            };
            TextUtil.printToConsoleDebug(`[throw] ${ThrowTracker.nameOf(pawn)}: let go: keys "${r.move}", ${r.speed.toFixed(2)} u/s, ` +
                `${inAir ? `in the air, z speed ${vel.z.toFixed(1)}` : "on the ground"}${r.duck ? ", crouched" : ""}`);
        }
        return record;
    }

    /**
     * The type of the throw that player `slot` has just made, from its record: all of it as it was the moment the click was
     * let go. The one place throws are classified (RETHROW HISTORY, the lineup finder's reference throw).
     *   click: both buttons pressed while the pin was pulled = middle, else right or left.
     *   jump:  in the air and going up. A jump that has landed again before, or a ceiling or slope hit after, does not
     *          matter.
     *   duck:  crouched (or crouching).
     *   W / A / S / D: only on a W / A / S / D jump throw: the keys held (W / S first, opposite keys cancel).
     * Known (ok) when the pawn stood still (0 u/s, the keys do not count then), or moved at THROW_WASD_RELEASE_SPEED with
     * W / A / S / D held in a jump throw (both give or take THROW_RELEASE_SPEED_TOLERANCE). A jump throw without
     * W / A / S / D held is known at any speed. Anything else: MOVING. UNKNOWN: in the air on the way down (walked off a
     * ledge, let go late in a jump), or the click not let go yet.
     */
    classifyThrow(slot: number): ThrowClass {
        const record = this.pawnThrowInputTracker.get(slot);
        if (!record) return { status: "unknown", typeStr: null, clickStr: null };
        const clickStr = (record.leftclick && record.rightclick) ? "middle" : (record.rightclick ? "right" : "left");
        const r = record.release;
        if (!r) return { status: "unknown", typeStr: "stand", clickStr };
        const jump     = r.rising;
        const near     = (target: number) => Math.abs(r.speed - target) <= THROW_RELEASE_SPEED_TOLERANCE;
        const wasdJump = jump && r.move !== "" && near(THROW_WASD_RELEASE_SPEED);
        const typeStr  = (wasdJump ? r.move : "") + (jump ? "jump" : "stand") + (r.duck ? "duck" : "");
        if (r.inAir && !jump) return { status: "unknown", typeStr, clickStr };
        if (near(0) || wasdJump || (jump && r.move === "")) return { status: "ok", typeStr, clickStr };
        return { status: "moving", typeStr, clickStr };
    }

    /** Where player `slot` (`pawn`) threw from: its state a few ticks ago (so a jump throw is saved from the ground), or now. */
    throwAnchor(slot: number, pawn: CSPlayerPawn) {
        return playersService.stateHistoryOf(slot)[0] ?? {
            origin: pawn.GetAbsOrigin(),
            eyePos: pawn.GetEyePosition(),
            angles: pawn.GetEyeAngles(),
            ducking: playersService.isPawnDucking(pawn),
        };
    }

    updateAllPawnThrowInputs() {
        for (const ctrl of playersService.getValidPlayers()) {
            if (ctrl.IsBot()) continue;
            const pawn = ctrl.GetPlayerPawn();
            if (!playersService.isValidEnt(pawn)) continue;
            const slot = ctrl.GetPlayerSlot();
            if (slot === -1) continue;
            const prev = this.pawnThrowInputTracker.get(slot);
            const updated = this.captureThrowInputs(pawn, prev);
            if (updated) this.pawnThrowInputTracker.set(slot, updated);
        }
    }

    // LINEUP: PREVIEW / REFERENCE
    /** A new grenade thrown by `thrower`; other new grenades (bots, replays, other players) are only remembered. */
    private findNewGrenadeProjectile(thrower: CSPlayerPawn) {
        for (const cls of GRENADE_CLASSES) {
            for (const ent of EntityUtil.findByClass(cls) as GrenadeProjectile[]) {
                if (this.knownProjectileEntities.has(ent)) continue;
                this.knownProjectileEntities.add(ent);
                if (ent.GetThrower() === thrower) return { ent, cls };
            }
        }
        return null;
    }

    /** The lineup finder's reference throw: the host's next grenade, if it is a known type (MOVING / UNKNOWN: an error sound, and wait on). */
    trackAndCatchReferenceThrow(pawn: CSPlayerPawn) {
        const found = this.findNewGrenadeProjectile(pawn);
        if (!found || !found.ent.IsValid()) return;

        const engineSpawn = found.ent.GetAbsOrigin();
        const engineVel   = found.ent.GetAbsVelocity();
        found.ent.Kill();

        const thrown = this.classifyThrow(HOST_SLOT);
        if (thrown.status !== "ok") {
            Sounds.playSound("error");
            return;
        }

        scanner.scannedGrenadeClass = found.cls;
        scanner.throwClick = thrown.clickStr;
        scanner.throwType  = thrown.typeStr;

        const anchor = this.throwAnchor(HOST_SLOT, pawn);
        const currentAngles = pawn.GetEyeAngles();
        const fwdRef      = MathUtil.getAdjustedForward(currentAngles.pitch, currentAngles.yaw);
        const armSpeedRef = scanner.getThrowArmSpeed(scanner.throwClick);

        const info       = GrenadeCatalog.parseThrowType(scanner.throwType);
        const isMoveRef  = info.moveDir !== "";
        const moveRadRef = (currentAngles.yaw + scanner.moveDirToYawOffset(info.moveDir)) * DEG2RAD;

        const eyeX = engineSpawn.x - fwdRef.x * ARM_REACH_DISTANCE;
        const eyeY = engineSpawn.y - fwdRef.y * ARM_REACH_DISTANCE;
        const velX = engineVel.x   - fwdRef.x * armSpeedRef;
        const velY = engineVel.y   - fwdRef.y * armSpeedRef;

        scanner.refThrow.eyeZ     = engineSpawn.z - fwdRef.z * ARM_REACH_DISTANCE;
        scanner.refThrow.jumpVelZ = info.isJump ? (engineVel.z - fwdRef.z * armSpeedRef) : null;

        if (isMoveRef) {
            scanner.refThrow.posOffset = (eyeX - anchor.eyePos.x) * Math.cos(moveRadRef) + (eyeY - anchor.eyePos.y) * Math.sin(moveRadRef);
            scanner.refThrow.fwdVel    = velX * Math.cos(moveRadRef) + velY * Math.sin(moveRadRef);
            scanner.refThrow.worldPosX = scanner.refThrow.worldPosY = scanner.refThrow.worldVelX = scanner.refThrow.worldVelY = null;
        } else {
            scanner.refThrow.posOffset = null;
            scanner.refThrow.fwdVel    = null;
            scanner.refThrow.worldPosX = eyeX - anchor.eyePos.x;
            scanner.refThrow.worldPosY = eyeY - anchor.eyePos.y;
            scanner.refThrow.worldVelX = velX;
            scanner.refThrow.worldVelY = velY;
        }
        scanner.refThrow.throwType  = scanner.throwType;
        scanner.refThrow.throwClick = scanner.throwClick;
        lineupMenus.scanOrigin = anchor.origin;
        scanner.scanEyePos = anchor.eyePos;

        lineupMenus.isWaitingForReference = false;
        lineupMenus.closeScanSetupMenu(false);
        scanner.startScanExecution({
            yawRange:  lineupMenus.LU_UI.scanYawRange,
            pitchRange: lineupMenus.LU_UI.scanPitchRange,
            stepSize:  lineupMenus.LU_UI.scanStepSize,
        });
    }

    /** Forgets projectiles that are gone. */
    pruneDeadEntities() {
        for (const e of this.knownProjectileEntities) if (!e.IsValid()) this.knownProjectileEntities.delete(e);
    }

    /**
     * Spawns a saved grenade. Without `thrower` it has no owner (rethrows); with one it is that bot's (replays).
     * OnGrenadeThrow ignores both: no owner, or a bot (bots never throw on their own).
     */
    spawnRecordedGrenade(g: NadeData, thrower: CSPlayerPawn | null = null) {
        const config = { type: g.type, position: g.position, angles: g.angles, velocity: g.velocity, angularVelocity: g.angularVelocity };
        this.spawningOwnNade = true;
        try {
            const projectile = GrenadeCatalog.spawnProjectile(thrower ? { ...config, thrower } : config);
            if (projectile) this.ownNades.add(projectile);
        } finally {
            this.spawningOwnNade = false;
        }
    }

    /** A replayed grenade (`thrower` = the bot that throws it), with its radio call when `withVoice` (the play-along during a recording). */
    spawnGrenadeWithRadio(thrower: CSPlayerPawn | null, g: NadeData, withVoice: boolean = false) {
        this.spawnRecordedGrenade(g, thrower);
        if (!withVoice) return;
        const def = GrenadeCatalog.grenadeDefByType(g.type);
        if (def) Sounds.playSound(def.voice);
    }

    doRethrow(pawn: CSPlayerPawn, typeStr: string | null | undefined) {
        const key = typeStr ? typeStr.toLowerCase().trim() : "last";
        const rec = this.lastGrenades[key];
        if (!rec) { Feedback.error(`No recorded ${key} to rethrow.`); return; }
        this.spawnRecordedGrenade(rec);
        Sounds.playSound("click");
    }

    processGrenades(now: number) {
        if (scanner.isScanning) return;

        if (!SETTINGS.print_nade.value && this.grenadeTracker.size === 0) return;

        const currentNades = scanner.getAllGrenades();
        const currentSet = new Set(currentNades);

        for (const [ent, data] of this.grenadeTracker) {
            if (!currentSet.has(ent) || !ent.IsValid()) {
                if (SETTINGS.print_nade.value && !data.reported) {
                    hudFeed.reportGrenadeAirTime(data.className, data.spawnTime, data.ownerName, now);
                }
                this.grenadeTracker.delete(ent);
            }
        }

        for (const ent of currentNades) {
            if (!ent.IsValid()) continue;
            const existing = this.grenadeTracker.get(ent);
            if (existing) {
                if (!existing.reported && SETTINGS.print_nade.value) {
                    const vel = ent.GetAbsVelocity();
                    if (MathUtil.vecMag(vel) < 0.1) {
                        hudFeed.reportGrenadeAirTime(existing.className, existing.spawnTime, existing.ownerName, now);
                        existing.reported = true;
                    }
                }
                continue;
            }

            // With print_nade off a grenade is only tracked so it is not reported later; it counts as reported.
            const report = SETTINGS.print_nade.value;
            let ownerName = "Unknown";
            const owner = report ? ent.GetOwner() : undefined;
            if (playersService.isValidEnt(owner)) {
                const controller = (owner as CSPlayerPawn).GetPlayerController();
                if (playersService.isValidEnt(controller)) ownerName = controller.GetPlayerName();
            }
            this.grenadeTracker.set(ent, { spawnTime: now, ownerName, className: ent.GetClassName(), reported: !report });
        }
    }
}

/** Records and replays execute sequences (movement frames, weapons, grenades). */
class ExecuteRecorder {
    private newExecuteRecordings(): (Recording | null)[] { return new Array(MAX_EXECUTE_SLOTS).fill(null); }

    executeRecordings = this.newExecuteRecordings();

    /** The first slot being recorded, -1 while nothing is recorded. The slots of all players being recorded are in `activeRecords`. */
    activeRecordSlot = -1;

    /** "(0:39)": the length of the earlier recordings that play along while the next one is made. Empty: there are none. */
    private recordPrevText = "";

    /** Everybody who is recorded right now (several players are recorded at the same time, one slot each, in player-slot order). */
    activeRecords: RecordSession[] = [];

    private lastRecordLabelRefresh = 0;

    recordReopenToolbar = false;

    recordStartTime = 0;

    /**
     * LOOP ON/OFF (toolbar): a replay starts over when it ends or all its bots are dead, without a countdown. Off by default.
     * It is read when a run ends, so switching it during a replay counts for that replay.
     */
    loopEnabled = false;

    /**
     * Recordings switched off in the MANAGE menu: kept (and exported), but neither replayed nor played along while recording.
     * Kept per recording object, so the flag moves along when the slots are renumbered; an import brings everybody back active.
     */
    private inactiveRecordings = new WeakSet<Recording>();

    /** A replay is being started: its bots are added and put on their start spots, or its countdown runs. */
    private replayStarting = false;

    /** Bumped by every replay start and abort: a start that was aborted meanwhile sees an outdated token and goes no further. */
    private replayToken = 0;

    updateExecuteUI() {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;

        hudLayouts.setCachedClass(layout, "pu_rec_status", "Hidden", this.activeRecordSlot === -1);

        // The toolbar is closed (and cannot be opened) while recording, so its record button only matters otherwise.
        if (this.activeRecordSlot === -1) {
            const plan = this.planRecording(this.getRecordablePlayers().length);
            // "RECORD P3" for one player, "REC P3-P5" for several (shorter, so the button stays narrow), "RECORD" for nobody.
            const label = !plan ? "RECORD"
                : plan.count <= 1 ? `RECORD ${this.slotRangeText(plan.start, plan.count)}`
                : `REC ${this.slotRangeText(plan.start, plan.count)}`;
            hudLayouts.setCachedText(layout, "pu_group_execute", "exec_record_text", label);
            hudLayouts.setCachedClass(layout, "pu_btn_exec_record", "Unavailable", !plan);
        }
        const running = this.isReplayRunning();
        hudLayouts.setCachedText(layout, "pu_group_execute", "exec_replay_text", running ? "ABORT" : "REPLAY");
        hudLayouts.setCachedClass(layout, "pu_btn_exec_replay", "Unavailable", !running && this.getPlayableRecordings().length === 0);
        // PAUSE only does something while a replay plays (not during its countdown): greyed out otherwise.
        hudLayouts.setCachedText(layout, "pu_group_execute", "exec_pause_text", botPlayback.isPaused() ? "UNPAUSE" : "PAUSE");
        hudLayouts.setCachedClass(layout, "pu_btn_exec_pause", "Unavailable", !botPlayback.canPause());
        hudLayouts.setCachedText(layout, "pu_group_execute", "exec_loop_value_tb", TextUtil.boolText(this.loopEnabled));
        hudLayouts.setCachedClass(layout, "pu_btn_exec_manage", "Unavailable", !this.hasRecordings());

        if (replayManager.open) replayManager.refresh();
    }

    /** "P3" for one slot, "P3-P5" for several (`start` is the index of the first one). */
    private slotRangeText(start: number, count: number): string {
        return count <= 1 ? `P${start + 1}` : `P${start + 1}-P${start + count}`;
    }

    /**
     * The players that get recorded: humans (no bots) that are alive and not in noclip, in player-slot order. Their recordings take
     * the next free slots one after the other, so with 3 recordings and 2 such players the new ones are P4 and P5.
     */
    getRecordablePlayers(): CSPlayerController[] {
        const players: CSPlayerController[] = [];
        for (const controller of playersService.getValidPlayers()) {
            if (controller.IsBot()) continue;
            const pawn = controller.GetPlayerPawn();
            if (!playersService.isValidEnt(pawn) || !pawn.IsAlive() || pawn.IsNoclipping()) continue;
            players.push(controller);
        }
        return players.sort((x, y) => x.GetPlayerSlot() - y.GetPlayerSlot());
    }

    /**
     * Where the next recording goes: the first free slot, and how many of the players fit into the free slots that follow it
     * (the first players, in player-slot order, are recorded when there are not enough). Null when nothing can be recorded:
     * there is no player or no free slot. The toolbar button is greyed out (and reads just "Record") exactly then.
     */
    private planRecording(playerCount: number): { start: number, count: number } | null {
        const start = this.executeRecordings.findIndex(r => r === null);
        if (playerCount === 0 || start === -1) return null;
        let room = 1;
        while (start + room < MAX_EXECUTE_SLOTS && this.executeRecordings[start + room] === null) room++;
        return { start, count: Math.min(playerCount, room) };
    }

    /** The error for a recording that cannot start (`planRecording` returned null). */
    private static getRecordError(playerCount: number): string {
        return playerCount === 0 ? "No player available to record. (noclip)" : "All execute slots are full.";
    }

    /** The recording could not start after all (the countdown may have closed the toolbar: it comes back). */
    private startRecordingFailed(playerCount: number) {
        Feedback.error(ExecuteRecorder.getRecordError(playerCount));
        this.updateExecuteUI();
        this.restoreToolbarAfterRecording();
    }

    /** The record button hid the toolbar: it comes back (else only the overlay is brought up to date). */
    private restoreToolbarAfterRecording() {
        if (this.recordReopenToolbar) {
            this.recordReopenToolbar = false;
            toolbar.reopenToolbarAtExecute(0);
        } else {
            hudLayouts.updatePersistentOverlay();
        }
    }

    /** The active recordings in the slots before `start`: they play along while the slots from `start` on are recorded. */
    private playAlongRecordings(start: number): Recording[] {
        return this.executeRecordings.slice(0, start).filter((r): r is Recording => r !== null && this.isRecordingActive(r));
    }

    /** The longest recording that plays along while recording from `start` on, as "(0:39)". */
    private previousLengthText(start: number): string {
        let longest = 0;
        for (const rec of this.playAlongRecordings(start)) longest = Math.max(longest, rec.duration);
        return longest > 0 ? `(${TextUtil.formatClock(longest)})` : "";
    }

    /** Shows the dimmed length of the earlier recordings behind the record time (no earlier recording: nothing). */
    setRecordPrev(layout: HudLayout) {
        layout.SetDialogVariableString("pu_rec_prev", "rec_prev", this.recordPrevText);
        layout.SetHasClass("pu_rec_prev", "Hidden", this.recordPrevText === "");
        // REC is only widened for the "(0:39)" when there is one.
        layout.SetHasClass("pu_rec_status", "PuStatus--prev", this.recordPrevText !== "");
    }

    private startNewRecording() {
        this.stopAllPlayback();

        const players = this.getRecordablePlayers();
        const plan = this.planRecording(players.length);
        if (!plan) { this.startRecordingFailed(players.length); return; }
        this.recordPrevText = this.previousLengthText(plan.start);
        this.activeRecords = [];
        for (let i = 0; i < plan.count; i++) {
            const controller = players[i];
            const pawn = controller.GetPlayerPawn();
            if (!playersService.isValidEnt(pawn)) continue;
            const rec: Recording = {
                grenades: [],
                weaponChanges: [],
                frames: [],
                plants: [],
                team: playersService.normalizeTeam(pawn.GetTeamNumber()),
                duration: 0,
            };
            const active = pawn.GetActiveWeapon();
            if (playersService.isValidEnt(active)) {
                // GetWeaponDataName also reports knife/weapon subclasses correctly
                rec.weaponChanges.push({ time: 0, weapon: weapons.getWeaponDataName(active) });
            }
            const slot = plan.start + this.activeRecords.length;   // no gap, even if a player is gone by now
            this.executeRecordings[slot] = rec;
            this.activeRecords.push({ slot, controller, rec });
        }
        if (this.activeRecords.length === 0) { this.startRecordingFailed(0); return; }
        this.activeRecordSlot = plan.start;
        this.recordStartTime = Instance.GetGameTime();
        const recLayout = hudLayouts.getHudLayout();
        if (recLayout) this.setRecordPrev(recLayout);

        // The countdown has already closed the toolbar (and remembered that it has to come back).
        this.recordReopenToolbar = toolbar.hideToolbarForMenu() || this.recordReopenToolbar;
        hudLayouts.updatePersistentOverlay();

        // The active recordings before the new ones play along (their bots).
        const prevRecs = this.playAlongRecordings(plan.start);
        if (prevRecs.length > 0) botPlayback.startRecordingBotPlayback(prevRecs);

        this.updateExecuteUI();

        const recorded = this.activeRecords.length;
        TextUtil.printToConsole(`> Started recording ${this.slotRangeText(plan.start, recorded)}`);
        if (recorded < players.length) {
            TextUtil.printToConsole(`> Only ${recorded} of ${players.length} players fit into the free slots: the others are not recorded.`);
        }
    }

    /** The recording session of this pawn (null: it is not being recorded). */
    findRecordSession(pawn: unknown): RecordSession | null {
        for (const s of this.activeRecords) {
            if (s.controller.IsValid() && s.controller.GetPlayerPawn() === pawn) return s;
        }
        return null;
    }

    /** Keeps the toolbar's record button current: players join, die or switch noclip on and off while the toolbar is open. */
    refreshRecordLabel(now: number) {
        if (now - this.lastRecordLabelRefresh < 0.25) return;
        this.lastRecordLabelRefresh = now;
        if (Menus.isOpen("toolbar")) this.updateExecuteUI();
    }

    finishActiveRecording() { if (this.activeRecordSlot !== -1) this.handleRecordAction(); }

    /** Ends every playback: the replay (also one that is still being started) and the play-along of a recording. */
    stopAllPlayback() {
        this.cancelReplayStart();
        botPlayback.stopBotPlayback();
        botPlayback.stopRecordingBotPlayback();
    }

    handleRecordAction() {
        if (this.activeRecordSlot === -1) {
            const players = this.getRecordablePlayers();
            const plan = this.planRecording(players.length);
            if (!plan) { Feedback.error(ExecuteRecorder.getRecordError(players.length)); return; }
            // A replay that is still being started (its countdown) would lose its countdown to this one: it is dropped.
            // A replay that plays goes on until the recording starts (startNewRecording stops it).
            this.cancelReplayStart();
            this.recordPrevText = this.previousLengthText(plan.start);
            if (SETTINGS.exec_countdown.value) {
                // Everybody who is going to be recorded stands still during the countdown.
                const freeze = players.flatMap(c => { const pawn = c.GetPlayerPawn(); return playersService.isValidEnt(pawn) ? [pawn] : []; });
                this.recordReopenToolbar = this.startCountdownClosingToolbar(this.startNewRecording.bind(this), { showIndicator: "rec", freeze }) || this.recordReopenToolbar;
            } else {
                this.startNewRecording();
            }
            return;
        }

        for (const { slot, rec } of this.activeRecords) {
            let maxTime = 0;
            if (rec.frames.length > 0) maxTime = rec.frames[rec.frames.length - 1].t;
            for (const g of rec.grenades) maxTime = Math.max(maxTime, g.time);
            rec.duration = maxTime;

            if (rec.frames.length === 0 && rec.grenades.length === 0) {
                this.executeRecordings[slot] = null;
                TextUtil.printToConsole(`> Execute P${slot + 1} was empty. Discarded.`);
            } else {
                TextUtil.printToConsole(`> Finished Execute P${slot + 1} (${rec.frames.length} frames, ${rec.grenades.length} nades, ${rec.duration.toFixed(1)}s)`);
            }
        }
        botPlayback.stopRecordingBotPlayback();
        this.activeRecordSlot = -1;
        this.activeRecords = [];

        this.updateExecuteUI();   // first: the toolbar comes back with the right record button
        this.restoreToolbarAfterRecording();
    }

    /**
     * Starts the countdown in front of a recording. The toolbar closes right away: it used to stay on screen for the
     * whole countdown and only closed when the recording started. Returns whether it was open, i.e. whether it has to come back.
     */
    private startCountdownClosingToolbar(onComplete: () => void, options: CountdownOptions): boolean {
        const toolbarWasOpen = toolbar.hideToolbarForMenu();
        countdown.startCountdownThen(onComplete, options);
        hudLayouts.updatePersistentOverlay();
        return toolbarWasOpen;
    }

    // ---- replay indicator (pu_replay_status / pu_loop_status) --------------------------------------------------

    /**
     * Shows the replay's status panel during its countdown and while it runs: REPLAY, or LOOP while loop is on. Paused, its icon
     * is the pause icon (class `Paused`, see css section 5); the timer then stands still by itself.
     */
    refreshPlaybackIndicator() {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        const shown = botPlayback.botPlaybackState.active || countdown.isFor("replay");
        const paused = botPlayback.isPaused();
        layout.SetHasClass("pu_replay_status", "Hidden", !shown || this.loopEnabled);
        layout.SetHasClass("pu_loop_status",   "Hidden", !shown || !this.loopEnabled);
        layout.SetHasClass("pu_replay_status", "Paused", paused);
        layout.SetHasClass("pu_loop_status",   "Paused", paused);
    }

    /** The replay's countdown: its panel with "-:-- / 2:00" (both panels get the text, so switching LOOP meanwhile shows it too). */
    showCountdownIndicator(maxDuration: number) {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        const text = `-:-- / ${TextUtil.formatClock(maxDuration)}`;
        layout.SetDialogVariableString("pu_replay_timer", "replay_timer", text);
        layout.SetDialogVariableString("pu_loop_timer", "loop_timer", text);
        this.refreshPlaybackIndicator();
    }

    /** "0:12 / 0:39" on the panel that shows (LOOP or REPLAY). */
    setPlaybackTimer(layout: HudLayout, elapsed: number, maxLen: number) {
        const text = `${TextUtil.formatClock(elapsed)} / ${TextUtil.formatClock(maxLen)}`;
        if (this.loopEnabled) layout.SetDialogVariableString("pu_loop_timer", "loop_timer", text);
        else layout.SetDialogVariableString("pu_replay_timer", "replay_timer", text);
    }

    // ---- recordings ----------------------------------------------------------------------------------------------

    hasRecordings(): boolean { return this.executeRecordings.some(r => r !== null); }

    isRecordingActive(rec: Recording): boolean { return !this.inactiveRecordings.has(rec); }

    /** MANAGE: a replay that runs keeps its line-up; the change counts from its next start (or loop restart). */
    setRecordingActive(rec: Recording, active: boolean) {
        if (active) this.inactiveRecordings.delete(rec);
        else this.inactiveRecordings.add(rec);
        this.updateExecuteUI();
    }

    /** What a replay plays: the active recordings that have movement frames, in slot order. */
    getPlayableRecordings(): Recording[] {
        return this.executeRecordings.filter((r): r is Recording => r !== null && r.frames.length > 0 && this.isRecordingActive(r));
    }

    /**
     * MANAGE: deletes the recording in `slot`; the ones after it move up (P4 becomes P3, ...), so the slots stay packed and the
     * next recording goes behind the last one. A replay that runs plays on with it until its next start (or loop restart).
     */
    deleteRecording(slot: number): boolean {
        const rec = this.executeRecordings[slot];
        if (!rec) return false;
        this.finishActiveRecording();
        const rest = this.executeRecordings.filter((r, i): r is Recording => r !== null && i !== slot);
        this.executeRecordings = [...rest, ...new Array<Recording | null>(MAX_EXECUTE_SLOTS - rest.length).fill(null)];
        this.inactiveRecordings.delete(rec);
        const moved = rest.length > slot ? " The players after it moved up." : "";
        Feedback.report(`> Deleted P${slot + 1}.${moved}`, "cleared_position");
        this.updateExecuteUI();
        return true;
    }

    /**
     * Calls `fire` for every event of a time-sorted list from `index` on that is due at `elapsed`.
     * Returns the index of the first event still to come.
     */
    static fireDue<T extends { time: number }>(events: T[], index: number, elapsed: number, fire: (event: T) => void): number {
        while (index < events.length && events[index].time <= elapsed) fire(events[index++]);
        return index;
    }

    /** Replaces all recordings with imported ones (`recs` must have MAX_EXECUTE_SLOTS entries). */
    importRecordings(recs: (Recording | null)[]) {
        this.finishActiveRecording();
        this.stopAllPlayback();
        this.executeRecordings = recs;
        this.updateExecuteUI();
    }

    // ---- replay control ------------------------------------------------------------------------------------------

    /** A replay runs: it is being started (bots, countdown) or plays (also paused, or while its bots are handed out again). */
    isReplayRunning(): boolean { return this.replayStarting || botPlayback.botPlaybackState.active; }

    /** REPLAY / ABORT: starts a replay of the active recordings, or aborts the one that runs (also while its countdown runs). */
    handleReplayAction() {
        if (this.isReplayRunning()) {
            this.stopAllPlayback();
            Feedback.click("> Replay aborted.");
            return;
        }
        this.startReplay();
    }

    private startReplay() {
        // Its completion would replace the record countdown's.
        if (Menus.isActive("recordCountdown")) { Feedback.error("Can't replay during the record countdown."); return; }
        this.finishActiveRecording();
        this.stopAllPlayback();

        // Check right away that there is something to play: no countdown and no REPLAY indicator for an empty replay.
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
            botPlayback.startBotPlayback(recs);
        };

        if (SETTINGS.exec_countdown.value) {
            // The bots are put on their start spots first, so they stand there during the countdown.
            botPlayback.primeBotsForPlayback(recs, isCurrent).then((ok) => {
                if (!isCurrent()) return;
                if (!ok) {
                    this.replayStarting = false;
                    this.updateExecuteUI();
                    Feedback.error("Couldn't prepare the bots for playback.");
                    return;
                }
                countdown.startCountdownThen(begin, { showIndicator: "replay", maxDuration });
                this.updateExecuteUI();
            });
        } else {
            begin();
        }
        this.updateExecuteUI();
    }

    /** Drops a replay start that has not reached its playback yet (bots being prepared, or its countdown). */
    private cancelReplayStart() {
        this.replayToken++;
        if (!this.replayStarting) return;
        this.replayStarting = false;
        if (countdown.isFor("replay")) countdown.stopCountdown();
        this.refreshPlaybackIndicator();
        this.updateExecuteUI();
    }

    /** PAUSE / UNPAUSE: only while a replay plays; otherwise (no replay, or its countdown) nothing happens. */
    handlePauseAction() {
        if (!botPlayback.canPause()) return;
        const paused = botPlayback.togglePause();
        Feedback.click(paused ? "> Replay paused." : "> Replay unpaused.");
        this.refreshPlaybackIndicator();
        this.updateExecuteUI();
    }

    /** LOOP ON/OFF (`execute_loop [on/off]`). Counts for a replay that runs: it loops, or ends after this run. */
    handleLoopAction(argStr: string = "") {
        this.loopEnabled = TextUtil.parseToggleState(argStr, this.loopEnabled);
        Feedback.click(`> Loop ${this.loopEnabled ? "ON" : "OFF"}.`);
        botPlayback.refreshTimer();
        this.refreshPlaybackIndicator();
        this.updateExecuteUI();
    }

    handleClearLastAction() {
        this.finishActiveRecording();
        for (let i = this.executeRecordings.length - 1; i >= 0; i--) {
            if (this.executeRecordings[i] !== null) {
                this.executeRecordings[i] = null;
                Feedback.report(`> Cleared Execute P${i + 1}`, "cleared_position");
                break;
            }
        }
        this.updateExecuteUI();
    }

    handleClearAllAction() {
        this.finishActiveRecording();
        this.executeRecordings = this.newExecuteRecordings();
        Feedback.report("> Cleared all executes.", "cleared_all");
        this.updateExecuteUI();
    }

    private static readonly FRAME_FLOATS = ["x", "y", "z", "pitch", "yaw", "roll", "vx", "vy", "vz"] as const;
    private static readonly FRAME_FLAGS = ["duck", "defuser", "inputs"] as const;

    /** Same body state (floats within 0.0001, flags exactly): such a frame is not stored again. */
    private framesEqual(a: RecordingFrame | undefined, b: RecordingFrame | undefined): boolean {
        if (!a || !b) return false;
        return ExecuteRecorder.FRAME_FLOATS.every(k => Math.abs(a[k] - b[k]) < 0.0001)
            && ExecuteRecorder.FRAME_FLAGS.every(k => a[k] === b[k]);
    }

    private captureRecordingFrame(pawn: CSPlayerPawn, rec: Recording, elapsed: number) {
        const pos = pawn.GetAbsOrigin();
        const ang = pawn.GetEyeAngles();
        const vel = pawn.GetAbsVelocity();
        const newFrame = {
            t: elapsed,
            x: pos.x, y: pos.y, z: pos.z,
            pitch: ang.pitch, yaw: ang.yaw, roll: ang.roll,
            vx: vel.x, vy: vel.y, vz: vel.z,
            // The pawn's duck state, not the duck key: it is still ducked a moment after the key is let go.
            duck:    playersService.isPawnDucking(pawn) ? 1 : 0,
            defuser: pawn.HasDefuser() ? 1 : 0,
            inputs:  readInputs(pawn),
        };

        const last = rec.frames[rec.frames.length - 1];
        if (!this.framesEqual(last, newFrame)) rec.frames.push(newFrame);

        const active = pawn.GetActiveWeapon();
        if (playersService.isValidEnt(active)) {
            // GetWeaponDataName also reports knife/weapon subclasses correctly
            const wname = weapons.getWeaponDataName(active);
            const lastW = rec.weaponChanges[rec.weaponChanges.length - 1];
            if (!lastW || lastW.weapon !== wname) rec.weaponChanges.push({ time: elapsed, weapon: wname });
        }
    }

    /** The earlier recordings that play along while recording (their bots). */
    private playRecordingPreviews(now: number) {
        const preview = botPlayback.recordingBotPlayback;
        if (preview.sessions.length === 0) return;
        const elapsed = now - preview.startTime;
        for (const session of preview.sessions) botPlayback.updateBotSession(session, elapsed, true);
    }

    private updateRecording(hostPawn: CSPlayerPawn | null, now: number, layout: HudLayout) {
        const elapsed = now - this.recordStartTime;

        const maxLength = SETTINGS.exec_max_length.value;
        if (elapsed < maxLength) {
            for (const s of this.activeRecords) {
                const pawn = s.controller.IsValid() ? s.controller.GetPlayerPawn() : null;
                if (playersService.isValidEnt(pawn) && pawn.IsAlive()) this.captureRecordingFrame(pawn, s.rec, elapsed);
            }
        }

        if (elapsed >= maxLength) {
            this.handleRecordAction();
        } else {
            layout.SetDialogVariableString("pu_rec_timer", "rec_timer", TextUtil.formatClock(elapsed));
        }

        if (hostPawn) this.playRecordingPreviews(now);
    }

    updateExecuteState(pawn: CSPlayerPawn | null | undefined, now: number) {
        hudFeed.activeReplayTime = botPlayback.replayTime(now);

        const layout = hudLayouts.getHudLayout();
        if (!layout) return;

        // The recording goes on without the host's pawn (the host may be dead while others are recorded); playback needs it.
        if (this.activeRecordSlot !== -1) this.updateRecording(pawn ?? null, now, layout);
        if (!pawn) return;
        botPlayback.updateBotPlayback(now);
    }
}

/** Drives bots through recorded sessions during execute playback. */
class BotPlayback {
    /**
     * The replay. `active` from its start until it ends or is aborted. `waiting`: its bots are being added / handed out (at the
     * start, and at a loop restart after MANAGE changed which recordings play); it does not advance meanwhile. While `paused`
     * the replay time stands at `pausedAt - startTime`; unpausing moves `startTime` on by the length of the pause.
     */
    botPlaybackState: PlaybackSessions & { active: boolean, waiting: boolean, paused: boolean, pausedAt: number } = {
        active: false, waiting: false, paused: false, pausedAt: 0, sessions: [], startTime: 0, maxDuration: 0,
    };

    recordingBotPlayback: PlaybackSessions = { sessions: [], startTime: 0, maxDuration: 0 };

    /** Bumped when a replay starts or stops: bots that arrive for a replay that is over by then are not used for it. */
    private generation = 0;

    isPaused(): boolean { return this.botPlaybackState.active && this.botPlaybackState.paused; }

    /** A replay plays (its bots are there): only then PAUSE does something. */
    canPause(): boolean { return this.botPlaybackState.active && !this.botPlaybackState.waiting; }

    /** The replay time (it stands still while paused); null while no replay plays. */
    replayTime(now: number): number | null { return this.canPause() ? this.playbackElapsed(now) : null; }

    private playbackElapsed(now: number): number {
        const st = this.botPlaybackState;
        return (st.paused ? st.pausedAt : now) - st.startTime;
    }

    /** Writes the replay's timer right away (LOOP was switched: the other panel shows now). */
    refreshTimer() {
        const st = this.botPlaybackState;
        const layout = hudLayouts.getHudLayout();
        if (!layout || !st.active) return;
        const elapsed = st.waiting ? 0 : Math.max(0, this.playbackElapsed(Instance.GetGameTime()));
        recorder.setPlaybackTimer(layout, elapsed, st.maxDuration);
    }

    /** Puts a bot for each recording on its start spot (before the replay's countdown). Resolves whether there was a bot for any. */
    primeBotsForPlayback(recordings: Recording[], isCurrent: () => boolean): Promise<boolean> {
        if (recordings.length === 0) return Promise.resolve(false);

        return this.ensureBotsForPlayback(recordings).then((ok) => {
            if (!ok || !isCurrent()) return false;
            const { sessions } = this.buildBotSessions(recordings, { fallbackToFirstBot: true });
            for (const session of sessions) this.primeBotSession(session);
            return sessions.length > 0;
        });
    }

    private primeBotSession(session: BotSession): boolean {
        const pawn = session.botPawn;
        const rec = session.recording;
        if (!playersService.isValidEnt(pawn) || !pawn.IsAlive() || rec.frames.length === 0) return false;

        const frame = rec.frames[0];

        const initialWeapon = (rec.weaponChanges.length > 0 && rec.weaponChanges[0].time === 0)
            ? rec.weaponChanges[0].weapon
            : null;

        positions.doTeleport(pawn, {
            x: frame.x, y: frame.y, z: frame.z,
            pitch: frame.pitch, yaw: frame.yaw,
            ducking: !!frame.duck,
            weapon: initialWeapon,
        }, false);

        session.frameIdx = 0;
        session.weaponIdx = 0;
        session.grenadeIdx = 0;
        session.initialized = true;
        session.held = { ...NO_HELD_BUTTONS, duck: !!frame.duck };
        session.lastInspectState = false;
        // Only a kit the recording shows is given: older recordings (no kit bit) leave the bot's own kit alone.
        session.lastDefuserState = !!frame.defuser;
        if (frame.defuser) pawn.SetHasDefuser(true);
        session.planting = false;
        session.finished = false;
        session.equipWaitTicks = BotPlayback.EQUIP_SETTLE_TICKS;
        session.plantInputsOffUntil = 0;
        return true;
    }

    private createBotSession(recording: Recording, controller: CSPlayerController, pawn: CSPlayerPawn): BotSession {
        return {
            recording, botController: controller, botPawn: pawn,
            frameIdx: 0, weaponIdx: 0, grenadeIdx: 0,
            initialized: false,
            dead: false,
            held: { ...NO_HELD_BUTTONS }, lastInspectState: false, lastDefuserState: false, planting: false, finished: false, equipWaitTicks: 0,
            plantInputsOffUntil: 0,
        };
    }

    /** The bot may have respawned: the session takes its current pawn if that one is alive. Returns whether the session has a living pawn. */
    private refreshBotPawn(session: BotSession): boolean {
        const ctrl = session.botController;
        const fresh = playersService.isValidEnt(ctrl) ? ctrl.GetPlayerPawn() : null;
        if (playersService.isValidEnt(fresh) && fresh.IsAlive()) session.botPawn = fresh;
        return playersService.isValidEnt(session.botPawn) && session.botPawn.IsAlive();
    }

    private buildBotSessions(recordings: Recording[], { fallbackToFirstBot = false }: { fallbackToFirstBot?: boolean } = {}): { sessions: BotSession[], maxDuration: number } {
        const allBots = playersService.getBots();
        const used = new Set<CSPlayerController>();
        const sessions: BotSession[] = [];
        let maxDuration = 0;
        for (const rec of recordings) {
            const team = playersService.normalizeTeam(rec.team);
            let ctrl = allBots.find(b => b.GetTeamNumber() === team && !used.has(b))
                || allBots.find(b => !used.has(b));
            if (!ctrl && fallbackToFirstBot) ctrl = allBots[0];
            if (!playersService.isValidEnt(ctrl)) continue;
            used.add(ctrl);
            const pawn = ctrl.GetPlayerPawn();
            if (!playersService.isValidEnt(pawn)) continue;
            sessions.push(this.createBotSession(rec, ctrl, pawn));
            maxDuration = Math.max(maxDuration, rec.duration);
        }
        return { sessions, maxDuration };
    }

    startRecordingBotPlayback(recordings: Recording[]) {
        this.stopRecordingBotPlayback();
        if (recordings.length === 0) return;

        const expectedSlot = recorder.activeRecordSlot;
        this.ensureBotsForPlayback(recordings).then((ok) => {
            if (!ok) return;
            if (recorder.activeRecordSlot !== expectedSlot) return;

            const { sessions, maxDuration } = this.buildBotSessions(recordings);
            const primed = sessions.filter(s => this.primeBotSession(s));
            if (primed.length === 0) return;

            this.recordingBotPlayback.sessions = primed;
            this.recordingBotPlayback.startTime = Instance.GetGameTime();
            this.recordingBotPlayback.maxDuration = maxDuration;
            TextUtil.printToConsole(`> Replaying ${primed.length} previous bot recording(s) during new recording.`);
        });
    }

    // Frees every bot driven by `playback` (a bot-playback state object) and resets its timing.
    private releasePlaybackSessions(playback: PlaybackSessions) {
        for (const session of playback.sessions) {
            const ctrl = session.botController;
            if (playersService.isValidEnt(ctrl)) bots.clearBotStatesForSlot(ctrl.GetPlayerSlot());
        }
        playback.sessions = [];
        playback.startTime = 0;
        playback.maxDuration = 0;
    }

    stopRecordingBotPlayback() {
        this.releasePlaybackSessions(this.recordingBotPlayback);
    }

    private ensureBotsForPlayback(recordings: Recording[]): Promise<boolean> {
        return botManager.ensure(recordings.map(rec => playersService.normalizeTeam(rec.team)), n => `> Spawning ${n} bot(s) for playback...`);
    }

    /** Starts the replay of these recordings: it waits until their bots are there (they are added if needed), then plays from 0. */
    startBotPlayback(recordings: Recording[]) {
        this.stopBotPlayback();
        GrenadeCatalog.killAllGrenades();

        const st = this.botPlaybackState;
        this.generation++;
        st.active = true;
        st.waiting = true;
        st.paused = false;
        st.sessions = [];
        st.startTime = Instance.GetGameTime();
        st.maxDuration = Math.max(0, ...recordings.map(r => r.duration));
        this.refreshTimer();
        recorder.refreshPlaybackIndicator();
        recorder.updateExecuteUI();
        this.loadSessions(recordings, true);
    }

    /**
     * Hands a bot to every recording once there are enough, puts them on their start spots and lets the replay play from 0.
     * At the start a bot that can't be put there (it is dead) is left out; at a loop restart it joins once it is back.
     */
    private loadSessions(recordings: Recording[], firstRun: boolean) {
        const gen = this.generation;
        this.ensureBotsForPlayback(recordings).then((ok) => {
            const st = this.botPlaybackState;
            if (gen !== this.generation || !st.active) return;
            if (!ok) {
                Feedback.error("Could not obtain the bots needed for playback.");
                this.stopBotPlayback();
                return;
            }
            const { sessions, maxDuration } = this.buildBotSessions(recordings, { fallbackToFirstBot: true });
            const primed = sessions.filter(s => this.primeBotSession(s));
            if (sessions.length === 0 || (firstRun && primed.length === 0)) {
                Feedback.error(sessions.length === 0 ? "No usable bot available for playback." : "Could not prime any bot for playback.");
                this.stopBotPlayback();
                return;
            }
            st.sessions = firstRun ? primed : sessions;
            st.maxDuration = maxDuration;
            st.startTime = Instance.GetGameTime();
            st.waiting = false;
            if (firstRun) Feedback.success(`> Playing ${primed.length} bot execute(s)${recorder.loopEnabled ? " (LOOP)" : ""}...`);
            this.refreshTimer();
            recorder.updateExecuteUI();
        });
    }

    stopBotPlayback() {
        const st = this.botPlaybackState;
        if (!st.active) return;
        this.generation++;
        st.active = false;
        st.waiting = false;
        st.paused = false;

        this.releasePlaybackSessions(st);

        recorder.refreshPlaybackIndicator();
        recorder.updateExecuteUI();
    }

    updateBotPlayback(now: number) {
        const st = this.botPlaybackState;
        if (!st.active || st.waiting) return;
        const elapsed = this.playbackElapsed(now);

        const layout = hudLayouts.getHudLayout();
        if (layout) recorder.setPlaybackTimer(layout, elapsed, st.maxDuration);

        // Paused: the bots are held where they are; the replay neither advances nor ends.
        if (st.paused) {
            for (const session of st.sessions) this.holdPausedSession(session);
            return;
        }

        for (const session of st.sessions) this.updateBotSession(session, elapsed, false);

        const allDone = st.sessions.every(s =>
            s.dead || (s.frameIdx >= s.recording.frames.length - 1 && s.grenadeIdx >= s.recording.grenades.length)
        );
        if (!allDone && elapsed <= st.maxDuration + 1.0) return;
        if (recorder.loopEnabled) this.restartLoop(now);
        else this.stopBotPlayback();
    }

    /**
     * LOOP: the replay starts over, without a countdown. Changes made in the MANAGE menu count from here: if other recordings
     * are active now, the bots are handed out again (and added if needed).
     */
    private restartLoop(now: number) {
        const st = this.botPlaybackState;
        GrenadeCatalog.killAllGrenades();

        const wanted = recorder.getPlayableRecordings();
        if (wanted.length === 0) {
            Feedback.error("Loop stopped: no active recordings left.");
            this.stopBotPlayback();
            return;
        }
        const unchanged = wanted.length === st.sessions.length && wanted.every(rec => st.sessions.some(s => s.recording === rec));
        if (!unchanged) {
            this.releasePlaybackSessions(st);
            st.waiting = true;
            st.maxDuration = Math.max(...wanted.map(r => r.duration));
            this.refreshTimer();
            TextUtil.printToConsole(`> Loop: playing ${wanted.length} active recording(s) from now on.`);
            this.loadSessions(wanted, false);
            return;
        }

        for (const session of st.sessions) {
            // Whatever the bot still holds is let go first (a run that was cut off at its time limit can end with buttons down).
            if (playersService.isValidEnt(session.botController)) bots.clearBotStatesForSlot(session.botController.GetPlayerSlot());
            session.held = { ...NO_HELD_BUTTONS };
            session.dead = false;
            session.finished = false;
            session.initialized = false;   // a session that can't be primed now is primed once its bot is back
            this.refreshBotPawn(session);
            this.primeBotSession(session);
        }
        st.startTime = now;
    }

    // ---- pause -------------------------------------------------------------------------------------------------

    /** Pauses / unpauses the replay; returns whether it is paused now. */
    togglePause(): boolean {
        const st = this.botPlaybackState;
        const now = Instance.GetGameTime();
        if (st.paused) {
            // It goes on where it stood: its next frame comes next, and every grenade that came due meanwhile is that much later.
            // What the recording holds is pressed again on the next tick (applyHeld compares it with what the bot holds now).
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
     * A paused bot lets go of attack / attack2 / use (a spraying bot stops shooting) and keeps ducking. A plant goes on (attack and
     * use stay down until it completes, see `onPlantCompleted`), and so does a defuse (use). A grenade held with the pin pulled is
     * thrown by the release: OnGrenadeThrow removes it (its thrower plays a replay back), and `holdPausedSession` gives it back.
     */
    private releaseForPause(session: BotSession) {
        if (session.dead || session.finished || !session.initialized) return;
        const pawn = session.botPawn;
        if (!playersService.isValidEnt(pawn) || !pawn.IsAlive()) return;
        const keepUse = session.held.use && BotPlayback.isDefusing(pawn);
        this.applyHeld(session, { duck: session.held.duck, shoot: false, attack2: false, use: keepUse }, session.planting);
    }

    private static isDefusing(pawn: CSPlayerPawn): boolean {
        return (EntityUtil.findByClass("planted_c4") as CSPlantedC4[]).some(c => c.IsValid() && c.GetDefuser() === pawn);
    }

    /**
     * Every paused tick: the bot stays on the spot and view of its current frame, and keeps the recording's weapon in hand. That
     * gives it a new grenade when the release at the pause threw (and removed) the one it held. Not while it plants: switching
     * away from the C4 would cancel the plant.
     */
    private holdPausedSession(session: BotSession) {
        if (session.dead || session.finished || !session.initialized) return;
        const pawn = session.botPawn;
        if (!playersService.isValidEnt(pawn) || !pawn.IsAlive()) { session.dead = true; return; }
        const frame = session.recording.frames[session.frameIdx];
        if (!frame) return;
        pawn.Move({ position: { x: frame.x, y: frame.y, z: frame.z }, angles: { pitch: 0, yaw: frame.yaw, roll: 0 }, velocity: { x: 0, y: 0, z: 0 } });
        pawn.SetEyeAngles({ pitch: frame.pitch, yaw: frame.yaw, roll: frame.roll });
        if (!session.planting) this.keepRecordedWeapon(session, pawn);
    }

    /** The running session this pawn plays back, if any. */
    private sessionOf(pawn: Entity): BotSession | undefined {
        for (const list of [this.botPlaybackState.sessions, this.recordingBotPlayback.sessions]) {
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
     * OnBombPlant of a replaying bot. Normally it plants a little after the recording did. If the recording's plant is still to
     * come (the bot planted on while the replay was paused), attack / use stay up until then: the bot has its next weapon in
     * hand by now, and the recording's plant buttons would make it shoot.
     */
    onPlantCompleted(pawn: Entity) {
        const session = this.sessionOf(pawn);
        if (!session) return;
        session.planting = false;
        const now = Instance.GetGameTime();
        const elapsed = this.botPlaybackState.sessions.includes(session) ? this.playbackElapsed(now) : now - this.recordingBotPlayback.startTime;
        const recordedPlant = session.recording.plants.find(t => t >= elapsed - BotPlayback.PLANT_HOLD_BEFORE);
        if (recordedPlant === undefined || recordedPlant <= elapsed) return;
        session.plantInputsOffUntil = recordedPlant + BotPlayback.PLANT_HOLD_AFTER;
        this.applyHeld(session, { ...session.held, shoot: false, use: false });
    }

    /**
     * The bot's plant is held on from just before the recorded plant time (the recorded weapon switch / release can land in
     * the same tick) until this long after it, which covers the bot's few ticks of delay; then the recording takes over again.
     */
    private static readonly PLANT_HOLD_BEFORE = 0.1;
    private static readonly PLANT_HOLD_AFTER = 0.5;

    /**
     * The inputs the recording shows right now for a bot that plays one back (null: this pawn plays nothing back). Paused, only
     * what the bot still holds (it stands still).
     */
    getPlaybackInputs(pawn: CSPlayerPawn): number | null {
        const session = this.sessionOf(pawn);
        if (!session) return null;
        if (this.isPaused() && this.botPlaybackState.sessions.includes(session)) {
            const h = session.held;
            return (h.duck ? CSInputs.DUCK : 0) | (h.shoot ? CSInputs.ATTACK : 0) | (h.attack2 ? CSInputs.ATTACK2 : 0) | (h.use ? CSInputs.USE : 0);
        }
        return session.recording.frames[session.frameIdx]?.inputs ?? null;
    }

    updateBotSession(session: BotSession, elapsed: number, playSounds: boolean = false) {
        if (session.finished) return;
        this.playBotSession(session, elapsed, playSounds);
        // Past the end of its recording the bot lets go of what it still holds, while the other bots play on.
        if (elapsed > session.recording.duration) {
            session.finished = true;
            if (!session.dead) this.applyHeld(session, NO_HELD_BUTTONS);
        }
    }

    /**
     * Presses or lets go of each held button where `want` differs from what the bot holds. While a plant is held on
     * (`holdPlant`), attack and use are not let go.
     */
    private applyHeld(session: BotSession, want: Readonly<HeldButtons>, holdPlant = false) {
        const pawn = session.botPawn, ctrl = session.botController;
        const hasCtrl = playersService.isValidEnt(ctrl);
        for (const button of HELD_BUTTONS) {
            const on = want[button];
            if (on === session.held[button]) continue;
            if (!on && holdPlant && (button === "shoot" || button === "use")) continue;
            if (hasCtrl) bots.BotAnchors[button].set(pawn, ctrl, on);
            session.held[button] = on;
        }
    }

    /**
     * A bot's buttons go through anchors (BotService.BotAnchors), so it presses 4 ticks and lets go 2 ticks after it is told
     * (measured in game: `ent_create` 3 ticks, the Kill input 1, the bot's sensor 0-1 more). So the replay gives each held
     * button that much before the recording does it: down while the recording has it down in any frame from
     * RELEASE_LEAD_TICKS to PRESS_LEAD_TICKS ahead. A gap of 1-2 ticks between two presses is held through.
     */
    private static readonly PRESS_LEAD_TICKS = 4;
    private static readonly RELEASE_LEAD_TICKS = 2;

    /** Ticks a bot gets after an equip before its weapon is compared with the recording again. */
    private static readonly EQUIP_SETTLE_TICKS = 8;

    /**
     * Keeps the bot on the recording's current weapon. Its own real throws use its grenades up and the game then switches
     * weapons by itself, which the recording knows nothing about: it stores weapon names, so flash after flash is one entry.
     * Never the C4: a planted bomb is gone for good and must not be given again.
     */
    private keepRecordedWeapon(session: BotSession, pawn: CSPlayerPawn) {
        if (session.equipWaitTicks > 0) { session.equipWaitTicks--; return; }
        const weapon = session.recording.weaponChanges[session.weaponIdx - 1]?.weapon;
        if (!weapon || weapon === "weapon_c4" || weapons.isHoldingRecordedWeapon(pawn, weapon)) return;
        weapons.equipWeaponOnPawn(pawn, weapon);
        session.equipWaitTicks = BotPlayback.EQUIP_SETTLE_TICKS;
    }

    private playBotSession(session: BotSession, elapsed: number, playSounds: boolean) {
        const rec = session.recording;

        if (session.dead) return;

        const alive = playersService.isValidEnt(session.botPawn) && session.botPawn.IsAlive();
        if (!alive) {
            // A bot that dies mid-playback stays out; one that was not there yet at the start is picked up once it is.
            if (session.initialized) { session.dead = true; return; }
            if (!this.refreshBotPawn(session)) return;
        }
        if (!session.initialized && !this.primeBotSession(session)) return;
        const pawn = session.botPawn;

        // The bot plants a few ticks behind the recording (its sensors react late), so the recorded end of a plant would cut
        // the bot's plant off. While it plants and the recording has just completed a plant, what would cancel the plant
        // (switching away from the C4, releasing attack / use) waits until the bot's plant is over. A fake plant (no
        // completed plant in the recording) is cancelled as recorded.
        const holdPlant = session.planting && rec.plants.some(t =>
            elapsed >= t - BotPlayback.PLANT_HOLD_BEFORE && elapsed <= t + BotPlayback.PLANT_HOLD_AFTER);

        if (!holdPlant) {
            const weaponIdx = session.weaponIdx;
            session.weaponIdx = ExecuteRecorder.fireDue(rec.weaponChanges, weaponIdx, elapsed, wc => weapons.equipWeaponOnPawn(pawn, wc.weapon));
            if (session.weaponIdx !== weaponIdx) session.equipWaitTicks = BotPlayback.EQUIP_SETTLE_TICKS;
            else this.keepRecordedWeapon(session, pawn);
        }
        // the bot is the thrower
        session.grenadeIdx = ExecuteRecorder.fireDue(rec.grenades, session.grenadeIdx, elapsed, g => throws.spawnGrenadeWithRadio(pawn, g, playSounds));

        const frames = rec.frames;
        if (frames.length === 0) return;

        let frameIdx = session.frameIdx;
        while (frameIdx < frames.length - 1 && frames[frameIdx + 1].t <= elapsed) frameIdx++;
        const frame = frames[frameIdx];
        if (!frame) return;

        const down = (input: CSInputs) => (frame.inputs & input) !== 0;
        // Held buttons: the frames RELEASE_LEAD_TICKS to PRESS_LEAD_TICKS ahead (see PRESS_LEAD_TICKS).
        let aheadInputs = 0, aheadDuck = false;
        for (let k = BotPlayback.RELEASE_LEAD_TICKS, idx = frameIdx; k <= BotPlayback.PRESS_LEAD_TICKS; k++) {
            while (idx < frames.length - 1 && frames[idx + 1].t <= elapsed + k / 64) idx++;
            aheadInputs |= frames[idx].inputs;
            aheadDuck ||= !!frames[idx].duck;
        }
        const ahead = (input: CSInputs) => (aheadInputs & input) !== 0;
        const want: HeldButtons = { duck: aheadDuck, shoot: ahead(CSInputs.ATTACK), attack2: ahead(CSInputs.ATTACK2), use: ahead(CSInputs.USE) };
        // The bot's plant is already done (it planted on while paused): the recording's plant buttons stay up (see onPlantCompleted).
        if (elapsed < session.plantInputsOffUntil) { want.shoot = false; want.use = false; }
        this.applyHeld(session, want, holdPlant);

        // The defuse kit follows the recording's changes (bought, picked up, ...).
        const wantDefuser = !!frame.defuser;
        if (wantDefuser !== session.lastDefuserState) {
            pawn.SetHasDefuser(wantDefuser);
            session.lastDefuserState = wantDefuser;
        }

        // Inspecting is one press: each new press in the recording is one inspect.
        const ctrl = session.botController;
        const wantInspect = down(CSInputs.LOOK_AT_WEAPON);
        if (wantInspect && !session.lastInspectState && playersService.isValidEnt(ctrl)) bots.BotAnchors.inspect.pressOnce(pawn, ctrl);
        session.lastInspectState = wantInspect;

        const targetPos = { x: frame.x, y: frame.y, z: frame.z };
        const bodyAngles = { pitch: 0, yaw: frame.yaw, roll: 0 };
        const eyeAngles  = { pitch: frame.pitch, yaw: frame.yaw, roll: frame.roll };

        pawn.Move({ position: targetPos, angles: bodyAngles, velocity: { x: frame.vx, y: frame.vy, z: frame.vz } });
        pawn.SetEyeAngles(eyeAngles);

        session.frameIdx = frameIdx;
    }
}

/** Pre-recording / pre-playback countdown indicator. */
class Countdown {
    /** The ring around the number (pu_cd_seg_0..23, clockwise from the top): it empties once per second, with the beep. */
    private static readonly SEGMENTS = 24;

    COUNTDOWN_STATE = {
        active: false,
        startTime: 0,
        duration: 3,                 // seconds; set from the exec_countdown_seconds setting when a countdown starts
        onComplete: null as (() => void) | null,
        options: null as CountdownOptions | null,
        lastBeepSecond: -1,
    };

    private setupCountdownIndicator(options: CountdownOptions) {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        if (options.showIndicator === "rec") {
            layout.SetHasClass("pu_rec_status", "Hidden", false);
            layout.SetDialogVariableString("pu_rec_timer", "rec_timer", "--:--");
            recorder.setRecordPrev(layout);
        } else if (options.showIndicator === "replay") {
            // REPLAY or LOOP, whichever the replay is going to show.
            recorder.showCountdownIndicator(options.maxDuration ?? 0);
        }
    }

    /** The countdown runs in front of this (`showIndicator`: "rec" = a recording, "replay" = a replay). */
    isFor(indicator: string): boolean {
        return this.COUNTDOWN_STATE.active && this.COUNTDOWN_STATE.options?.showIndicator === indicator;
    }

    startCountdownThen(onComplete: () => void, options: CountdownOptions = {}) {
        if (!SETTINGS.exec_countdown.value) {
            onComplete();
            return;
        }
        const wasActive = this.COUNTDOWN_STATE.active;
        this.COUNTDOWN_STATE.active = true;
        this.COUNTDOWN_STATE.startTime = Instance.GetGameTime();
        this.COUNTDOWN_STATE.duration = SETTINGS.exec_countdown_seconds.value;
        this.COUNTDOWN_STATE.onComplete = onComplete;
        this.COUNTDOWN_STATE.lastBeepSecond = -1;
        this.COUNTDOWN_STATE.options = options;
        if (!wasActive) playersService.togglePlayerFreeze(true, options.freeze);
        this.setupCountdownIndicator(options);
        this.updateCountdownVisuals();
    }

    stopCountdown({ finished = false }: { finished?: boolean } = {}): (() => void) | null {
        if (!this.COUNTDOWN_STATE.active) return null;
        const onComplete = this.COUNTDOWN_STATE.onComplete;
        this.COUNTDOWN_STATE.active = false;
        this.COUNTDOWN_STATE.onComplete = null;
        this.COUNTDOWN_STATE.options = null;
        playersService.togglePlayerFreeze(false);
        if (finished) Sounds.playSound("counter_beep_done");
        hudLayouts.setHudClass("pu_countdown", "Show", false);
        return onComplete;
    }

    private updateCountdownVisuals() {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        if (!this.COUNTDOWN_STATE.active) {
            layout.SetHasClass("pu_countdown", "Show", false);
            return;
        }
        const left = Math.max(0, this.COUNTDOWN_STATE.duration - (Instance.GetGameTime() - this.COUNTDOWN_STATE.startTime));
        const second = Math.ceil(left);
        layout.SetDialogVariableString("pu_countdown", "countdown_text", String(second));
        const lit = Math.ceil(Countdown.SEGMENTS * (left - second + 1));   // the part of this second that is left
        for (let i = 0; i < Countdown.SEGMENTS; i++) hudLayouts.setCachedClass(layout, `pu_cd_seg_${i}`, "Off", i >= lit);
        layout.SetHasClass("pu_countdown", "Show", true);
    }

    updateCountdown(now: number) {
        if (!this.COUNTDOWN_STATE.active) return;
        const elapsed = now - this.COUNTDOWN_STATE.startTime;
        const remaining = this.COUNTDOWN_STATE.duration - elapsed;

        if (remaining <= 0) {
            const onComplete = this.stopCountdown({ finished: true });
            if (onComplete) onComplete();
            return;
        }

        const remainingInt = Math.ceil(remaining);
        if (remainingInt !== this.COUNTDOWN_STATE.lastBeepSecond) {
            Sounds.playSound("counter_beep");
            this.COUNTDOWN_STATE.lastBeepSecond = remainingInt;
        }
        this.updateCountdownVisuals();
    }
}

// ============================================================================
// SAVE DATA CODECS: compact binary packed into base64 strings
// ============================================================================
// Everything the script persists (saved positions, grenade history) is stored per map as one
// base64 string. Layout of both blobs (integers are LEB128 varints, signed ones zigzag-mapped):
//
//   positions: version | string table (weapons) | count | entries
//     entry  = x | y | z | pitch | yaw | flags   (flags = ducking | team << 1 | (weapon# + 1) << 3)
//
//   grenades:  version | string table (names, throw labels) | count | entries
//     entry  = type | thrower# | throwLabel# | airTime+1 (0 = unknown)
//              position | pitch | yaw | velocity | angularVelocity | throwYaw | throwPitch | throwerPos
//              trail length | trail residuals
//
// Roll is always 0 and is not stored. Numbers are quantised first, so everything after that is exact
// integer maths: a decode reproduces the quantised values bit-for-bit.
// Grenade trail points are stored as the residual of a linear extrapolation (2*p[n-1] - p[n-2]). A
// grenade arc is nearly linear between two ticks, so the residuals are tiny (1-2 bytes per axis).
const POSITION_SAVE_VERSION = 1;
const GRENADE_SAVE_PRECISION = 10000;   // step of 0.0001 -> max rounding error 0.00005
const GRENADE_SAVE_VERSION = 2;         // bump whenever the layout or the precision changes
const GRENADE_SAVE_MAX_CHARS = 262144;  // soft cap per map; the oldest grenades are dropped first
const GRENADE_SAVE_MIN_INTERVAL = 1.0;  // seconds between writes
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

    atEnd(): boolean { return this.pos >= this.bytes.length; }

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

                const def = GrenadeCatalog.grenadeDefByType(type);
                if (!def) continue;
                out.push({
                    type, nadeKey: def.key, nadeName: def.name ?? def.typeName,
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
 * Compact codec for one execute recording (movement frames, weapon changes, grenades), used by the replay
 * export/import. Same toolbox as the save data codecs: quantised integers -> zigzag varints -> URL-safe base64
 * (the alphabet has no spaces, quotes or semicolons, so a chunk can safely travel through a console line).
 *
 *   version | string table (weapon names) | team | duration
 *   weapon changes : count | (time delta, weapon)*
 *   grenades       : count | (time delta, type, position, angles, velocity, angular velocity)*
 *   frames         : count | (time step + "state changed" flag, [state,] position residual, angle deltas, velocity deltas)*
 *   plants         : count | (time delta)*
 *
 * A frame's state is one number: its inputs (the `CSInputs` bit mask, bits 0-12), the pawn's duck state (bit 13) and the
 * defuse kit (bit 14). It is only written in the frames where it differs from the frame before; whether it does sits in the
 * lowest bit of the time step (usually 0, so step and flag still take one byte together).
 *
 * Times are stored at 2^-24 s. Game time is a float32, so recorded times are exact multiples of that and survive
 * the round trip bit-for-bit. This matters: playback advances with `frames[i + 1].t <= elapsed`, so a time that is
 * merely rounded to e.g. 0.0001 s makes every second tick stall and the next one skip a frame (visible stutter).
 *
 * Frame positions are stored as the residual of a linear extrapolation (2*p[n-1] - p[n-2]); walking in a
 * straight line then costs about one byte per axis. Everything is quantised first, so a decode reproduces the
 * quantised values bit-for-bit. Shot events are not stored (nothing plays them back).
 */
class RecordingCodec {
    /** The bits of a frame's state above its inputs. */
    private static readonly STATE_DUCK = 1 << INPUT_MASK_BITS;
    private static readonly STATE_KIT  = 1 << (INPUT_MASK_BITS + 1);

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

        const team = playersService.normalizeTeam(r.uint());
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
            if (!GrenadeCatalog.grenadeDefByType(type)) throw new Error("unknown grenade type");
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

    /** 32-bit FNV-1a of the encoded text; stored in each recording's `end` line to catch damaged files. */
    static checksum(text: string): string {
        let h = 0x811c9dc5;
        for (let i = 0; i < text.length; i++) {
            h ^= text.charCodeAt(i);
            h = Math.imul(h, 0x01000193);
        }
        return (h >>> 0).toString(36);
    }
}

/** History of thrown grenades with trails and the re-throw menu. Persisted per map next to the saved positions. */
class GrenadeHistory {
    grenadeHistory: GrenadeHistoryEntry[] = [];

    // ---- persistence (per map, stored in the same save blob as the saved positions) ----
    // A save takes two ticks, so no tick has both costs: one encodes the history (pendingSave), the next has the game write
    // it. The grenades loaded from the save data are encoded ahead, one per tick (unencoded), so a save only adds new ones.
    private loaded = false;
    private saveDirty = false;
    private lastSaveTime = -Infinity;
    private pendingSave: { map: string, packed: string | undefined } | null = null;
    private unencoded: GrenadeHistoryEntry[] = [];

    /** Loads the saved history once (lazily; again after `unloadHistory`). */
    ensureLoaded() {
        if (this.loaded) return;
        this.loaded = true;
        const packed = positions.readMasterData()[Instance.GetMapName()]?.grenades;
        if (!packed) return;
        // decode() recovers what it can from damaged data and never throws.
        this.grenadeHistory = GrenadeHistoryCodec.decode(packed).slice(0, MAX_GRENADE_HISTORY);
        this.unencoded = [...this.grenadeHistory];
        this.GH_UI.index = 0;
    }

    /** Drops the in-memory history (a save that is already encoded is written first). The saved copy is reloaded on next use. */
    unloadHistory() {
        this.writePendingSave();
        this.grenadeHistory = [];
        this.grenadeHistoryTracking.clear();
        this.unencoded = [];
        this.loaded = false;
        this.saveDirty = false;
    }

    private hasGrenadeInFlight() {
        for (const entry of this.grenadeHistoryTracking.values()) if (entry.airTime === null) return true;
        return false;
    }

    /** The first tick of a save: encodes the history for the next tick to write (writePendingSave). */
    private encodeSave() {
        this.saveDirty = false;
        this.lastSaveTime = Instance.GetGameTime();
        const start  = Date.now();
        const packed = this.grenadeHistory.length > 0 ? GrenadeHistoryCodec.encode(this.grenadeHistory, GRENADE_SAVE_MAX_CHARS) : undefined;
        TextUtil.printToConsoleDebug(`[save] grenade history: ${this.grenadeHistory.length} grenades, ${((packed?.length ?? 0) / 1024).toFixed(0)} KB, ` +
            `encoded in ${Date.now() - start} ms`);
        this.pendingSave = { map: Instance.GetMapName(), packed };
    }

    /** The second tick of a save: the game writes what encodeSave made, for the map it was made on. */
    private writePendingSave() {
        if (!this.pendingSave) return;
        positions.writeMapData({ grenades: this.pendingSave.packed }, this.pendingSave.map);
        this.pendingSave = null;
    }

    /** Grenades still in the air -> their history entry (trail and air time are filled in while they fly). */
    grenadeHistoryTracking = new Map<Entity, GrenadeHistoryEntry>();

    GH_UI = {
        open: false,
        index: 0,
        reopenToolbar: false,
        reopenSubIdx: 6,
    };

    /** The new history entry of a thrown grenade (null: no known grenade type). */
    addGrenadeToHistory(projectile: GrenadeProjectile, thrower: CSPlayerPawn): GrenadeHistoryEntry | null {
        this.ensureLoaded();
        const type = projectile.GetGrenadeType();
        const def  = GrenadeCatalog.grenadeDefByType(type);
        if (!def) return null;

        const controller  = playersService.isValidEnt(thrower) ? thrower.GetPlayerController() : null;
        const throwerName = playersService.isValidEnt(controller) ? controller.GetPlayerName() : "Unknown";
        const slot        = playersService.isValidEnt(controller) ? controller.GetPlayerSlot() : -1;

        const anchor = throws.throwAnchor(slot, thrower);
        const info   = throws.classifyThrow(slot);
        const displayThrow = GrenadeCatalog.formatThrow(info);
        TextUtil.printToConsoleDebug(`[throw] ${throwerName}: ${displayThrow}${throws.pawnThrowInputTracker.has(slot) ? "" : " (no record: no pin pull seen)"}`);

        const pos = projectile.GetAbsOrigin();
        const now = Instance.GetGameTime();

        const entry: GrenadeHistoryEntry = {
            type: type,
            nadeKey: def.key,
            nadeName: def.name ?? def.typeName,
            ...GrenadeCatalog.motionOf(projectile),
            yaw: anchor.angles.yaw,
            pitch: anchor.angles.pitch,
            throwerName,
            throwerPos: MathUtil.vecCopy(anchor.origin),
            displayThrow,
            spawnTime: now,
            airTime: null,
            path: [MathUtil.vecCopy(pos)],
        };

        this.grenadeHistory.unshift(entry);
        if (this.grenadeHistory.length > MAX_GRENADE_HISTORY) this.grenadeHistory.pop();
        this.grenadeHistoryTracking.set(projectile, entry);
        this.saveDirty = true;

        if (this.GH_UI.open) this.GH_UI.index++;

        if (this.GH_UI.index >= this.grenadeHistory.length) this.GH_UI.index = Math.max(0, this.grenadeHistory.length - 1);
        if (this.GH_UI.open) this.updateGrenadeHistoryVisuals();
        return entry;
    }

    updateGrenadeHistoryTracking() {
        const now = Instance.GetGameTime();
        for (const [ent, entry] of this.grenadeHistoryTracking) {
            if (!ent.IsValid()) {
                if (entry.airTime === null) entry.airTime = now - entry.spawnTime;
                this.grenadeHistoryTracking.delete(ent);
                continue;
            }
            const trailLen = entry.path.length;
            playersService.appendIfMoved(entry.path, ent.GetAbsOrigin(), 2000);
            if (entry.path.length !== trailLen) this.saveDirty = true;
            if (entry.airTime === null && MathUtil.vecMag(ent.GetAbsVelocity()) < 0.1) entry.airTime = now - entry.spawnTime;
        }
        if (this.pendingSave) this.writePendingSave();
        else if (this.saveDirty && now - this.lastSaveTime >= GRENADE_SAVE_MIN_INTERVAL && !this.hasGrenadeInFlight()) this.encodeSave();
        else if (this.unencoded.length > 0) GrenadeHistoryCodec.prepare(this.unencoded.pop()!);
        if (this.GH_UI.open) this.updateGrenadeHistoryTime();
    }

    drawGrenadeHistoryTrail() {
        if (!this.GH_UI.open || this.grenadeHistory.length === 0) return;
        const entry = this.grenadeHistory[this.GH_UI.index];
        if (entry) GrenadeHistory.drawTrail(entry);
    }

    /** An entry's recorded trail in its grenade's colour, for one tick (drawn again every tick). */
    static drawTrail(entry: GrenadeHistoryEntry) {
        if (entry.path.length < 2) return;
        const [r, g, b] = GrenadeCatalog.grenadeDefByType(entry.type)?.trail ?? [245, 200, 65];
        for (let j = 0; j < entry.path.length - 1; j++) {
            DebugDraw.drawLine(entry.path[j], entry.path[j + 1], r, g, b, 0.15);
        }
    }

    /** Where an entry's grenade stopped: the last point of its recorded trail; null while it is still in flight. */
    static landingOf(entry: GrenadeHistoryEntry): Vec3 | null {
        if (entry.airTime === null) return null;
        return entry.path.length > 0 ? entry.path[entry.path.length - 1] : entry.position;
    }

    /** A spot and view, printpos style: "setpos x y z;setang pitch yaw 0". */
    static setposLine(pos: Vec3, pitch: number, yaw: number): string {
        const r = roundPosition;
        return `setpos ${r(pos.x)} ${r(pos.y)} ${r(pos.z)};setang ${r(pitch)} ${r(yaw)} 0`;
    }

    /** A landing position: "Position = [ x, y, z ]". */
    static positionLine(land: Vec3): string {
        const r = roundPosition;
        return `Position = [ ${r(land.x)}, ${r(land.y)}, ${r(land.z)} ]`;
    }

    openGrenadeHistoryMenu() {
        this.ensureLoaded();
        if (this.grenadeHistory.length === 0) {
            Feedback.error("No grenades in history.");
            return;
        }
        if (!Menus.requestOpen("grenadeHistory")) return;

        this.GH_UI.reopenToolbar = toolbar.hideToolbarForMenu();
        this.GH_UI.open = true;
        this.GH_UI.index = 0;
        this.updateGrenadeHistoryVisuals();
        hudLayouts.setMenuPanel("pu_rethrow_history", true);
    }

    closeGrenadeHistoryMenu() {
        if (!this.GH_UI.open) return;
        this.GH_UI.open = false;
        hudLayouts.setMenuPanel("pu_rethrow_history", false, {
            reopen: () => { if (this.GH_UI.reopenToolbar) toolbar.reopenToolbarAtRethrow(this.GH_UI.reopenSubIdx); },
        });
    }

    /** The selected history entry with the layout to show it in (null: nothing to show). */
    private selectedHistoryView(): { layout: HudLayout, entry: GrenadeHistoryEntry } | null {
        const layout = hudLayouts.getHudLayout();
        const entry = this.grenadeHistory[this.GH_UI.index];
        return layout && entry ? { layout, entry } : null;
    }

    private updateGrenadeHistoryTime() {
        const view = this.selectedHistoryView();
        if (!view) return;
        const { layout, entry } = view;
        const displayTime = (entry.airTime !== null)
            ? `${entry.airTime.toFixed(2)}s`
            : `${(Instance.GetGameTime() - entry.spawnTime).toFixed(2)}s`;
        layout.SetDialogVariableString("pu_rh_row_2", "rh_time", displayTime);
    }

    private updateGrenadeHistoryVisuals() {
        const view = this.selectedHistoryView();
        if (!view) return;
        const { layout, entry } = view;

        layout.SetDialogVariableString("pu_rh_row_0", "rh_index", TextUtil.ofTotal(this.GH_UI.index + 1, this.grenadeHistory.length));
        for (let i = 0; i < MAX_GRENADE_HISTORY; i++) {   // one dot per grenade, the selected one a gold dash
            hudLayouts.setCachedClass(layout, `pu_rh_dot_${i}`, "Hidden", i >= this.grenadeHistory.length);
            hudLayouts.setCachedClass(layout, `pu_rh_dot_${i}`, "Current", i === this.GH_UI.index);
        }
        layout.SetDialogVariableString("pu_rethrow_history", "rh_topinfo", entry.displayThrow);
        layout.SetDialogVariableString("pu_rh_row_0", "rh_nade", entry.nadeName);
        hudLayouts.setCachedOneOf(layout, "pu_rh_nade", "nade", GrenadeCatalog.cssClass(entry.nadeKey));
        layout.SetDialogVariableString("pu_rh_row_2", "rh_thrower", entry.throwerName);
        layout.SetDialogVariableString("pu_rh_row_2", "rh_yaw",   `${entry.yaw.toFixed(3)}°`);
        layout.SetDialogVariableString("pu_rh_row_2", "rh_pitch", `${entry.pitch.toFixed(3)}°`);
        this.updateGrenadeHistoryTime();
    }

    grenadeHistoryNavigate(dir: number) {
        if (this.grenadeHistory.length <= 1) return;
        this.GH_UI.index = MathUtil.cycleIndex(this.GH_UI.index, dir, this.grenadeHistory.length);
        this.updateGrenadeHistoryVisuals();
        hudLayouts.flashHudElement(dir < 0 ? "pu_rh_left" : "pu_rh_right", ARROW_BLINK_TICKS);
        Sounds.playSound("click");
    }

    /** Where the thrower of an entry is put back: the position its throw was made from (a few ticks before the throw, so not in mid-air after a jump-throw) and view. */
    throwerSpot(entry: GrenadeHistoryEntry): TeleportEntry {
        return { x: entry.throwerPos.x, y: entry.throwerPos.y, z: entry.throwerPos.z, pitch: entry.pitch, yaw: entry.yaw, ducking: false };
    }

    /** [RELOAD] closes, [INSPECT] teleports to the thrower's spot, [USE] rethrows the selected grenade. */
    grenadeHistoryInput(pawn: CSPlayerPawn) {
        const entry = this.grenadeHistory[this.GH_UI.index];
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
            this.closeGrenadeHistoryMenu();
        } else if (pawn.WasInputJustPressed(CSInputs.LOOK_AT_WEAPON)) {
            if (entry) {
                positions.doTeleport(pawn, this.throwerSpot(entry), false, { rememberBack: true });
                Sounds.playSound("teleported");
            }
        } else if (pawn.WasInputJustPressed(CSInputs.USE)) {
            if (entry) {
                throws.spawnRecordedGrenade(entry);
                this.printRethrowPositions(entry);
                Sounds.playSound("click");
            }
        } else {
            return;
        }
        playersService.closeBuyMenuForPawn(pawn);
    }

    /**
     * Console output for a rethrow from the history menu:
     *   setpos x y z;setang pitch yaw 0     (throwing position, printpos style)
     *   Position = [ x, y, z ]              (landing position = last point of the recorded trail)
     */
    private printRethrowPositions(entry: GrenadeHistoryEntry) {
        TextUtil.printToConsole(GrenadeHistory.setposLine(entry.throwerPos, entry.pitch, entry.yaw));
        const land = GrenadeHistory.landingOf(entry);
        TextUtil.printToConsole(land ? GrenadeHistory.positionLine(land) : "> Landing position not available yet: the grenade is still in flight.");
    }
}

/** Saved positions and spawns: persistence, teleporting and floating bots. */
class PositionStore {
    currentSpawns: Spawn[] = [];

    // PRACTICE: SAVED POSITIONS
    private saveCache: { raw: string | undefined, data: Record<string, MapSave> } | null = null;

    /** Per-map save data. Anything not in the current format (e.g. the old JSON layout) is ignored and dropped on the next write. */
    readMasterData(): Record<string, MapSave> {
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
     * Updates fields of a map's save data (`undefined` removes a field; the current map unless `map` is given) and writes
     * everything back. Only this script writes its save data, so the copy it last read or wrote is still what is saved: no
     * need to read it from the game again.
     */
    writeMapData(patch: Partial<MapSave>, map = Instance.GetMapName()) {
        const start  = Date.now();
        const master = this.saveCache?.data ?? this.readMasterData();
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
        TextUtil.printToConsoleDebug(`[save] save data (all maps): ${(json.length / 1024).toFixed(0)} KB, built in ${built - start} ms, ` +
            `written by the game in ${Date.now() - built} ms`);
    }

    /** Saved positions of the current map, newest first (returns a fresh array each call). */
    getHistory(): TeleportEntry[] {
        const packed = this.readMasterData()[Instance.GetMapName()]?.positions;
        return packed ? PositionCodec.decode(packed) : [];
    }

    setHistory(history: TeleportEntry[]) {
        this.writeMapData({ positions: history.length > 0 ? PositionCodec.encode(history) : undefined });
        positionManager.onPositionsChanged();
    }

    getSpawns() {
        if (this.currentSpawns.length > 0) return this.currentSpawns;
        return this.generateSpawnsFromEntities();
    }

    private generateSpawnsFromEntities() {
        const terroristSpawns = EntityUtil.findByClass("info_player_terrorist");
        const counterterroristSpawns = EntityUtil.findByClass("info_player_counterterrorist");
        const allTeams = [
            { entities: terroristSpawns, prefix: "T" },
            { entities: counterterroristSpawns, prefix: "CT" },
        ];
        const result: Spawn[] = [];
        allTeams.forEach(team => {
            for (let i = 0; i < team.entities.length; i++) {
                const spawnEnt = team.entities[i];
                const rawPos = spawnEnt.GetAbsOrigin();
                const angle = spawnEnt.GetAbsAngles();
                const floorPos = playersService.getFloorPosition(rawPos);
                const spawnZ = floorPos.z + 0.0000001;
                const label = `[${team.prefix}] Spawn ${i+1}`;
                result.push({
                    label,
                    pos: { x: floorPos.x, y: floorPos.y, z: spawnZ },
                    ang: { yaw: angle.yaw, pitch: angle.pitch },
                    color: team.prefix == "T" ? { r: 222, g: 155, b: 53, a: 100 } : { r: 93, g: 121, b: 174, a: 75 },
                });
            }
        });
        return result;
    }

    recordPosition(origin: Vec3, angles: Ang3, ducking: boolean = false) {
        const history = this.getHistory();
        const hostPawn = playersService.getHostPawn();
        let weaponName = null;
        let team = 0;
        if (playersService.isValidEnt(hostPawn)) {
            const active = hostPawn.GetActiveWeapon();
            if (playersService.isValidEnt(active)) {
                const cls = active.GetClassName();
                if (cls && cls.startsWith("weapon_")) weaponName = cls;
            }
            const controller = hostPawn.GetPlayerController();
            if (playersService.isValidEnt(controller)) {
                const rawTeam = controller.GetTeamNumber();
                team = playersService.normalizeTeam(rawTeam, TEAM_UNASSIGNED);
            }
        }
        const newEntry = {
            x: roundPosition(origin.x), y: roundPosition(origin.y), z: roundPosition(origin.z),
            pitch: roundPosition(angles.pitch), yaw: roundPosition(angles.yaw),
            ducking: !!ducking,
            weapon: weaponName,
            team: team,
        };
        history.unshift(newEntry);
        if (history.length > MAX_SAVED_POSITIONS) history.pop();
        this.setHistory(history);
        const coords = `X: ${newEntry.x} Y: ${newEntry.y} Z: ${newEntry.z} Pitch: ${newEntry.pitch} Yaw: ${newEntry.yaw}`;
        TextUtil.printToConsole(`> Saved position [${playersService.teamLabel(team)}]: ${coords}${TextUtil.positionTags(newEntry)}; (Total Slots: ${history.length})`);
        markers.syncPosTriangles();
    }

    // PRACTICE: TELEPORT HELPER
    pawnToTeleportEntry(pawn: CSPlayerPawn): TeleportEntry {
        const p = pawn.GetAbsOrigin();
        const a = pawn.GetEyeAngles();
        return { x: p.x, y: p.y, z: p.z, pitch: a.pitch, yaw: a.yaw, ducking: playersService.isPawnDucking(pawn) };
    }

    /** A state from the state history as a teleport target (where a player stood, how it looked, whether it ducked). */
    stateToTeleportEntry(state: PlayerState): TeleportEntry {
        return { x: state.origin.x, y: state.origin.y, z: state.origin.z, pitch: state.angles.pitch, yaw: state.angles.yaw, ducking: state.ducking };
    }

    private reseatFloatingBot(pawn: CSPlayerPawn, entry: TeleportEntry) {
        scheduler.waitForTicks(4).then(() => {
            if (!pawn.IsValid() || pawn.GetGroundEntity() !== undefined) return;
            TextUtil.printToConsoleDebug(`${pawn.GetPlayerController()?.GetPlayerName() ?? "A bot"} is floating: moved down onto its spot.`);
            const forceMove = (ticksLeft: number) => {
                if (ticksLeft <= 0 || !pawn.IsValid()) return;
                const z = ticksLeft > 1 ? entry.z + 2 : entry.z;
                pawn.Move({ position: { x: entry.x, y: entry.y, z } });
                scheduler.waitForTicks(1).then(() => forceMove(ticksLeft - 1));
            };
            forceMove(16);
        });
    }

    /** @param opts.duckHint show "Press [Duck]" for a ducking entry (default true; off when the caller already showed a combined hint). */
    /** `opts.velocity`: the pawn moves on with it after the teleport (the team switch); without it the pawn is stopped. */
    /**
     * BACK (POS UTIL, console backpos): where the host stood before its last teleport with `rememberBack`, the teleports a
     * player picks (LOAD POS, TP, swap, triangles and spawn squares, POS MANAGE, the RETHROW HISTORY thrower spot, lineup
     * results); not the returns after a scan, Follow nades, spectating or a team switch, nor teleports of anyone else.
     * Position, view and crouch (the duck hint, like LOAD POS); the weapon in hand stays. BACK remembers too, so pressing it
     * again goes back there.
     */
    private backSpot: TeleportEntry | null = null;

    teleportBack(pawn: CSPlayerPawn) {
        if (!this.backSpot) { Feedback.error("No teleport to go back from yet."); return; }
        this.doTeleport(pawn, this.backSpot, false, { rememberBack: true });
        Sounds.playSound("teleported");
    }

    doTeleport(targetPawn: CSPlayerPawn, entry: TeleportEntry, keepAngle: boolean, opts: { duckHint?: boolean, velocity?: Vec3, rememberBack?: boolean } = {}) {
        if (!entry) return;
        if (opts.rememberBack && playersService.getPawnSlot(targetPawn) === HOST_SLOT) this.backSpot = this.pawnToTeleportEntry(targetPawn);
        // On purpose: the negated angular velocity cancels the pawn's momentum. A zero velocity leaves the player sliding.
        const oldVelocity = targetPawn.GetAbsAngularVelocity();
        const eyeAngles = { pitch: entry.pitch, yaw: entry.yaw, roll: 0 };
        const moveConfig: { position: Vec3, velocity: Vec3, angles?: Ang3 } = {
            position: { x: entry.x, y: entry.y, z: entry.z },
            velocity: opts.velocity ?? { x: -oldVelocity.x, y: -oldVelocity.y, z: -oldVelocity.z },
        };
        if (!keepAngle) moveConfig.angles = { pitch: 0, yaw: entry.yaw, roll: 0 };
        targetPawn.Teleport(moveConfig);
        if (entry.weapon) weapons.equipWeaponOnPawn(targetPawn, entry.weapon, { exactKnife: false });
        if (!keepAngle) targetPawn.SetEyeAngles(eyeAngles);
        const controller = targetPawn.GetPlayerController();
        if (playersService.isValidEnt(controller)) {
            if (controller.IsBot()) {
                bots.BotAnchors.duck.set(targetPawn, controller, !!entry.ducking);
                this.reseatFloatingBot(targetPawn, entry);
            } else {
                if (targetPawn.IsNoclipping()) playersService.setNoclip(targetPawn, false);
                if (entry.ducking && (opts.duckHint ?? true)) bots.showDuckHint(targetPawn);
            }
        }

        EntityUtil.fireOn(targetPawn, "SetHealth", { value: 100 });
    }

    savePawnPosition(pawn: CSPlayerPawn) {
        this.recordPosition(pawn.GetAbsOrigin(), pawn.GetEyeAngles(), playersService.isPawnDucking(pawn));
        Sounds.playSound("saved_position");
    }

    handleAddSpawn(argStr: string) {
        const parsed = TextUtil.parseAddSpawnArgs(argStr);
        if (!parsed) {
            TextUtil.printToConsole(
                "> Usage: settings --addspawn { label \"...\" id \"...\" origin \"x y z\" angles \"pitch yaw roll\" " +
                "color \"r g b a\" [idangle \"pitch yaw roll\"] [idcolor \"r g b a\"] }"
            );
            return;
        }
        const { label, id, origin: originStr, angles: anglesStr, color: colorStr } = parsed;
        if (!label || !id || !originStr || !anglesStr || !colorStr) {
            TextUtil.printToConsole("> Missing required fields: label, id, origin, angles, color");
            return;
        }
        const origin = TextUtil.parseNumberList(originStr, 3);
        const angles = TextUtil.parseNumberList(anglesStr, 3);
        const color  = TextUtil.parseNumberList(colorStr, 4, parseInt);
        if (!origin || !angles || !color) {
            TextUtil.printToConsole("> Invalid format for origin (3 floats), angles (3 floats), or color (4 ints)");
            return;
        }
        if ([...origin, ...angles, ...color].some(n => isNaN(n))) {
            TextUtil.printToConsole("> Invalid numeric values.");
            return;
        }
        const [x, y, z] = origin;
        const [pitch, yaw, roll] = angles;
        const [r, g, b, a] = color;

        const idAngList   = parsed.idangle ? TextUtil.parseNumberList(parsed.idangle, 3) : null;
        const idColorList = parsed.idcolor ? TextUtil.parseNumberList(parsed.idcolor, 4, parseInt) : null;
        const idAng   = (idAngList   && !idAngList.some(n => isNaN(n)))   ? { pitch: idAngList[0], yaw: idAngList[1], roll: idAngList[2] } : null;
        const idColor = (idColorList && !idColorList.some(n => isNaN(n))) ? { r: idColorList[0], g: idColorList[1], b: idColorList[2], a: idColorList[3] } : null;

        const newSpawn = {
            label, id: parseInt(id) || 0,
            pos: { x, y, z }, ang: { pitch, yaw, roll }, color: { r, g, b, a },
            idAng: idAng || { pitch: 0, yaw: 0, roll: 0 },
            idColor: idColor || { r: 255, g: 255, b: 255, a: Math.trunc(a * 0.5) },
        };
        const wasEmpty = this.currentSpawns.length === 0;
        this.currentSpawns.push(newSpawn);
        TextUtil.printToConsole(`> Added spawn '${label}' with id '${id}'.`);
        if (wasEmpty) markers.renderSpawnSquares();
        else markers.updateSpawnSquare(newSpawn, this.currentSpawns.length - 1);
    }
}

/**
 * Spreads the creation of marker entities over ticks: first the create commands, then (once those entities exist) the
 * moves that put the beams onto their corners, then `onDone` (which shows or hides what was built).
 * Entries carry a tag so those of a marker that is removed in the meantime can be dropped (`cancel`).
 */
class MarkerBuildQueue {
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
            for (const { command } of this.commands.splice(0, MAX_SPAWN_COMMANDS_PER_TICK)) Console.ServerCommand(command);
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
            for (const { name, position: p } of this.moves.splice(0, MAX_TELEPORT_COMMANDS_PER_TICK)) {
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

/** World markers for saved positions (triangles) and spawn squares. */
class PositionMarkers {
    private squareQueue = new MarkerBuildQueue(() => this.applySpawnSquareVisibility());

    private triangleQueue = new MarkerBuildQueue(() => this.applyPosTriangleVisibility());

    // PRACTICE: SPAWN SQUARES
    private spawnSquareData: (SpawnSquare | null)[] = [];

    /** Beam helper points of rotated squares, keyed by rotation (see getSpawnSquareHelpers). */
    private spawnSquareHelperSets = new Map<string, string[]>();

    applySpawnSquareVisibility() {
        const enabled = SETTINGS.spawnsquares.value;
        Console.ServerCommand(`ent_fire #spawn_square_number_* ${enabled ? "Enable" : "Disable"}`);
        for (const sq of this.spawnSquareData) {
            if (!sq) continue;
            const alpha = enabled ? (sq.spawn.color?.a ?? 255) : 0;
            for (const bn of sq.beamNames) Console.ServerCommand(`ent_fire ${bn} Alpha ${alpha}`);
        }
    }

    /** Rounded for console commands (avoids exponent notation like 6.1e-15 and "-0"). */
    private static fmtCoord(n: number): string { return String(Math.round(n * 1000) / 1000); }

    /** A beam is a fixed segment from its helper point to the shared anchor at 0 0 0; it is created there and then moved onto its corner. */
    private static beamCommand(name: string, helper: string, color: { r: number, g: number, b: number }): string {
        return `ent_create env_beam { ` +
            `targetname "${name}" origin "0 0 0" parentname ${BEAM_ANCHOR_NAME} ` +
            `LightningStart ${helper} LightningEnd ${BEAM_ANCHOR_NAME} ` +
            `rendercolor "${color.r} ${color.g} ${color.b}" renderamt 0 ` +
            `BoltWidth 1 life 0 texture "materials/effects/yellowflare.vmat" spawnflags 1 }`;
    }

    private static beamHelperCommand(name: string, x: number, y: number): string {
        return `ent_create info_target {targetname "${name}" origin "${PositionMarkers.fmtCoord(x)} ${PositionMarkers.fmtCoord(y)} 0" };`;
    }

    /** Companion of a marker hint for ducking spots: "<label>   ·   Press [Duck]" in one hint (two hints would replace each other). */
    private static duckHintName(hintName: string): string { return `${hintName}_duck`; }

    private static duckHintMessage(label: string): string {
        const gap = NBSP.repeat(3);
        return `${label}${gap}·${gap}Press [Duck]`;
    }

    /**
     * Names of the 4 beam helper points for a square rotated by `rot` radians (see SQUARE_BEAM_OFFSETS).
     * Unrotated squares use the global helpers created at startup; rotated ones get their own set, shared by all
     * squares with the same rotation (the set is created once, before the first beam that needs it).
     */
    private getSpawnSquareHelpers(rot: number): string[] {
        if (Math.abs(rot) < 1e-4) return SQUARE_BEAM_OFFSETS.map((_, i) => `${BEAM_HELPER_NAME}_${i}`);
        const key = String(Math.round(rot / DEG2RAD * 100)).replace("-", "m");     // rotation in 1/100 degree
        const known = this.spawnSquareHelperSets.get(key);
        if (known) return known;
        const cos = Math.cos(rot), sin = Math.sin(rot);
        const names = SQUARE_BEAM_OFFSETS.map(([x, y], i) => {
            const name = `${BEAM_HELPER_NAME}_sq${key}_${i}`;
            const rx = x * cos - y * sin, ry = x * sin + y * cos;
            this.squareQueue.addCommand(PositionMarkers.beamHelperCommand(name, rx, ry));
            return name;
        });
        this.spawnSquareHelperSets.set(key, names);
        return names;
    }

    private createSpawnSquareEntities(spawn: Spawn, idx: number): { hintName: string, beamNames: string[], center: Vec3, rot: number } {
        const center = { x: spawn.pos.x, y: spawn.pos.y, z: spawn.pos.z + SQUARE_HEIGHT_OFFSET };
        const half = SQUARE_SIZE / 2;
        // The square is turned like its number text (idAng); spawns without a number angle stay axis-aligned.
        const rot = spawn.idAng ? MathUtil.flatRotationFromAngles(spawn.idAng) : 0;
        const cos = Math.cos(rot), sin = Math.sin(rot);
        const corners = SQUARE_CORNER_SIGNS.map(([sx, sy]) => {
            const ox = sx * half, oy = sy * half;
            return {
                x: center.x + ox * cos - oy * sin,
                y: center.y + ox * sin + oy * cos,
                z: center.z,
            };
        });
        const helpers = this.getSpawnSquareHelpers(rot);
        const color = spawn.color || { r: 255, g: 0, b: 0, a: 255 };
        const label = (spawn.id != null) ? `${spawn.label} ${spawn.id}` : `${spawn.label}`;
        const id = spawn.id;
        const hintName = `#spawn_square_${idx}_hint`;
        const beamNames = [];

        this.squareQueue.addCommand(EntityUtil.hudHintCommand(hintName, label));
        if (spawn.ducking) {
            this.squareQueue.addCommand(EntityUtil.hudHintCommand(PositionMarkers.duckHintName(hintName), PositionMarkers.duckHintMessage(label)));
        }

        for (let i = 0; i < 4; i++) {
            const beamName = `#spawn_square_beam_${idx}_${i}`;
            beamNames.push(beamName);
            const helper = helpers[i];
            this.squareQueue.addCommand(PositionMarkers.beamCommand(beamName, helper, color));
            this.squareQueue.addMove(beamName, corners[i]);
        }

        if (id != null) {
            const idAng = spawn.idAng || { pitch: 0, yaw: 0, roll: 0 };
            const idColor = spawn.idColor || { r: 255, g: 255, b: 255, a: Math.trunc(color.a * 0.5) };
            const worldtextName = `#spawn_square_number_${idx+1}`;
            this.squareQueue.addCommand(
                `ent_create point_worldtext { targetname "${worldtextName}" ` +
                `message "${NBSP}${NBSP}${id}${NBSP}" origin "${center.x} ${center.y} ${center.z}" ` +
                `enabled 0 fullbright 1 font_size 256 ` +
                `color "${idColor.r} ${idColor.g} ${idColor.b} ${idColor.a}" ` +
                `world_units_per_pixel 0.125 justify_horizontal 1 justify_vertical 1 ` +
                `texture "materials/effects/yellowflare.vmat" spawnflags 1 ` +
                `angles "${idAng.pitch} ${idAng.yaw} ${idAng.roll}" }`
            );
            this.squareQueue.addMove(worldtextName, center);
        }

        return { hintName, beamNames, center, rot };
    }

    resetSpawnSquareState() {
        this.spawnSquareData = [];
        this.spawnSquareHelperSets.clear();
        this.squareQueue.reset();
    }

    /** Forgets every marker (their entities are destroyed elsewhere). */
    resetMarkerState() {
        this.resetSpawnSquareState();
        this.posTriangles = [];
        this.placedLabels = [];
        this.triangleQueue.reset();
    }

    private buildSpawnSquare(spawn: Spawn, idx: number): SpawnSquare {
        const data = this.createSpawnSquareEntities(spawn, idx);
        return { spawn, center: data.center, hintName: data.hintName, beamNames: data.beamNames, rot: data.rot };
    }

    renderSpawnSquares() {
        EntityUtil.killByName(`#spawn_square_*`);
        EntityUtil.killByName(`${BEAM_HELPER_NAME}_sq*`);     // helper points of rotated squares (the global ones stay)
        this.resetSpawnSquareState();
        const spawns = positions.getSpawns();
        if (spawns.length === 0) return;
        this.spawnSquareData = spawns.map((spawn, idx) => this.buildSpawnSquare(spawn, idx));
    }

    updateSpawnSquare(spawn: Spawn, idx: number) {
        const old = this.spawnSquareData[idx];
        if (old) {
            EntityUtil.killByName(old.hintName);
            EntityUtil.killByName(PositionMarkers.duckHintName(old.hintName));
            for (const bn of old.beamNames) EntityUtil.killByName(bn);
        }
        this.spawnSquareData[idx] = this.buildSpawnSquare(spawn, idx);
    }

    processMarkerQueues() {
        this.squareQueue.process();
        this.triangleQueue.process();
    }

    findAimedSpawnSquare(pawn: CSPlayerPawn): SpawnSquare | null {
        if (!SETTINGS.spawnsquares.value) return null;
        if (this.spawnSquareData.length === 0) return null;
        const eyePos  = pawn.GetEyePosition();
        const forward = playersService.getEyeForward(pawn);
        const distance = 200;
        if (Math.abs(forward.z) < 0.0001) return null;
        const half = SQUARE_SIZE / 2;
        for (const sq of this.spawnSquareData) {
            if (!sq) continue;
            const center = sq.center;
            const t = (center.z - eyePos.z) / forward.z;
            if (t < 0 || t > distance) continue;
            const hitX = eyePos.x + forward.x * t;
            const hitY = eyePos.y + forward.y * t;
            // into the square's own frame (undo its rotation), then a plain axis-aligned check
            const dx = hitX - center.x, dy = hitY - center.y;
            const cos = Math.cos(sq.rot), sin = Math.sin(sq.rot);
            if (Math.abs(dx * cos + dy * sin) > half) continue;
            if (Math.abs(-dx * sin + dy * cos) > half) continue;
            return sq;
        }
        return null;
    }

    // PRACTICE: POSITION TRIANGLES
    private posTriangles: PosTriangle[] = [];

    private posTriangleCount = 0;

    /** For each number label, the key of the triangle it was last moved to. */
    private placedLabels: string[] = [];

    private static posTriangleKey(entry: TeleportEntry): string { return `${entry.x}_${entry.y}_${entry.z}_${entry.yaw}`; }

    private static posLabelName(n: number): string { return `#pos_triangle_label_${n}`; }

    private static posHintName(n: number): string { return `${PositionMarkers.posLabelName(n)}_hint`; }

    /** The number labels 1..MAX_SAVED_POSITIONS (a world text and a hud hint each) exist once and are moved to the triangle that has their number. Call once at the start. */
    createPosLabels() {
        for (let n = 1; n <= MAX_SAVED_POSITIONS; n++) {
            this.triangleQueue.addCommand(
                `ent_create point_worldtext { targetname "${PositionMarkers.posLabelName(n)}" ` +
                `message "${NBSP}${NBSP}${n}${NBSP}" origin "0 0 0" ` +
                `enabled 0 fullbright 1 font_size ${POS_TRIANGLE_LABEL_FONT_SIZE} ` +
                `color "255 255 255 75" ` +
                `world_units_per_pixel 0.125 justify_horizontal 1 justify_vertical 1 ` +
                `texture "materials/effects/yellowflare.vmat" spawnflags 1 }`
            );
            this.triangleQueue.addCommand(EntityUtil.hudHintCommand(PositionMarkers.posHintName(n), `Position ${n}`));
            this.triangleQueue.addCommand(EntityUtil.hudHintCommand(
                PositionMarkers.duckHintName(PositionMarkers.posHintName(n)), PositionMarkers.duckHintMessage(`Position ${n}`)));
        }
    }

    /** Shows or hides the beams and number labels, and moves each label (flat, turned like its triangle) onto its triangle. */
    applyPosTriangleVisibility() {
        const enabled = SETTINGS.postriangles.value;
        for (const tri of this.posTriangles) {
            for (const bn of tri.beamNames) Console.ServerCommand(`ent_fire ${bn} Alpha ${enabled ? 255 : 0}`);
        }
        for (let n = 1; n <= MAX_SAVED_POSITIONS; n++) {
            const tri = this.posTriangles[n - 1];
            const name = PositionMarkers.posLabelName(n);
            const text = tri ? EntityUtil.findByName(name) : undefined;
            if (tri && text && this.placedLabels[n - 1] !== tri.key) {
                text.Teleport({ position: tri.center, angles: { pitch: 0, yaw: tri.entry.yaw + POS_TRIANGLE_LABEL_YAW_OFFSET, roll: 0 } });
                this.placedLabels[n - 1] = tri.key;
            }
            Console.ServerCommand(`ent_fire ${name} ${enabled && tri ? "Enable" : "Disable"}`);
        }
    }

    /**
     * Brings the triangles in line with the saved positions. A triangle is kept as long as its position (coordinates and
     * yaw) is still saved, wherever it moved in the list; the number labels are then moved to the triangles they belong
     * to. Triangles exist even while the setting is off, they are just hidden.
     */
    syncPosTriangles() {
        const old = new Map(this.posTriangles.map(tri => [tri.key, tri]));
        const seen = new Map<string, number>();
        const next: PosTriangle[] = [];
        positions.getHistory().forEach((entry, idx) => {
            const base = PositionMarkers.posTriangleKey(entry);
            const copy = seen.get(base) ?? 0;                   // the same position may be saved twice
            seen.set(base, copy + 1);
            const key = `${base}#${copy}`;
            const known = old.get(key);
            if (!known) { next.push(this.buildPosTriangle(entry, key, idx + 1)); return; }
            old.delete(key);
            known.entry = entry;
            known.label = idx + 1;
            next.push(known);
        });
        for (const gone of old.values()) this.destroyPosTriangle(gone);
        this.posTriangles = next;
        this.triangleQueue.requestDone();
    }

    private buildPosTriangle(entry: TeleportEntry, key: string, label: number): PosTriangle {
        this.posTriangleCount++;
        const tag = `pos_triangle_${this.posTriangleCount}`;
        const center = { x: entry.x, y: entry.y, z: entry.z + POS_TRIANGLE_HEIGHT_OFFSET };
        const corners = [0, 1, 2].map(k => {
            const angle = (entry.yaw + k * 120) * DEG2RAD;      // corner 0 points the way the position was saved looking
            return { x: center.x + Math.cos(angle) * POS_TRIANGLE_RADIUS, y: center.y + Math.sin(angle) * POS_TRIANGLE_RADIUS, z: center.z };
        });
        const beamNames = corners.map((corner, k) => {
            const next = corners[(k + 1) % corners.length];
            const beamName = `#${tag}_beam_${k}`;
            const helperName = `${BEAM_HELPER_NAME}_${tag}_${k}`;
            // The beam spans (anchor - helper) from its corner to the next one, so its helper sits at minus that side vector.
            this.triangleQueue.addCommand(PositionMarkers.beamHelperCommand(helperName, corner.x - next.x, corner.y - next.y), tag);
            this.triangleQueue.addCommand(PositionMarkers.beamCommand(beamName, helperName, POS_TRIANGLE_COLOR), tag);
            this.triangleQueue.addMove(beamName, corner, tag);
            return beamName;
        });
        return { tag, key, entry, center, label, beamNames };
    }

    private destroyPosTriangle(tri: PosTriangle) {
        this.triangleQueue.cancel(tri.tag);
        EntityUtil.killByName(`#${tri.tag}_*`);                              // beams
        EntityUtil.killByName(`${BEAM_HELPER_NAME}_${tri.tag}_*`);
    }

    /** Whether the player aims at a spawn square or position triangle (what USE / ATTACK would teleport to). */
    isAimedAtMarker(pawn: CSPlayerPawn): boolean {
        return !!(this.findAimedSpawnSquare(pawn) || this.findAimedPosTriangle(pawn));
    }

    /** The nearest triangle the view ray crosses (in its plane, like findAimedSpawnSquare) with nothing solid in between. */
    findAimedPosTriangle(pawn: CSPlayerPawn): PosTriangle | null {
        if (!SETTINGS.postriangles.value) return null;
        const eyePos  = pawn.GetEyePosition();
        const forward = playersService.getEyeForward(pawn);
        if (Math.abs(forward.z) < 0.0001) return null;
        const inradius = POS_TRIANGLE_RADIUS / 2;
        let best: PosTriangle | null = null;
        let bestDistance = SETTINGS.postriangles_reach.value;
        for (const tri of this.posTriangles) {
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

    // PRACTICE: MARKER INTERACTION
    /** USE or ATTACK at a spawn square or position triangle teleports the player there. */
    processMarkerInteractions() {
        if (Menus.isBlocked("markerTeleport")) return;
        for (const player of playersService.getValidPlayers()) {
            const pawn = player.GetPlayerPawn();
            if (!pawn || player.IsBot()) continue;
            if (!pawn.WasInputJustPressed(CSInputs.USE) && !pawn.WasInputJustPressed(CSInputs.ATTACK)) continue;
            const sq = this.findAimedSpawnSquare(pawn);
            if (sq) {
                const entry = {
                    x: sq.spawn.pos.x, y: sq.spawn.pos.y, z: sq.spawn.pos.z,
                    pitch: sq.spawn.ang?.pitch ?? 0,
                    yaw:   sq.spawn.ang?.yaw   ?? 0,
                    ducking: !!sq.spawn.ducking,
                };
                this.teleportToMarker(player, pawn, entry, sq.hintName, SETTINGS.spawnsquares_keepangle.value);
                continue;
            }
            const tri = this.findAimedPosTriangle(pawn);
            if (tri) {
                // Keep Weapon: the position without its weapon, so the one in hand stays.
                const entry = SETTINGS.postriangles_keepweapon.value ? { ...tri.entry, weapon: null } : tri.entry;
                this.teleportToMarker(player, pawn, entry, PositionMarkers.posHintName(tri.label), SETTINGS.postriangles_keepangle.value);
            }
        }
    }

    private teleportToMarker(controller: CSPlayerController, pawn: CSPlayerPawn, entry: TeleportEntry, hintName: string, keepAngle: boolean) {
        playersService.closeBuyMenu(controller.GetPlayerSlot());
        // A ducking spot shows one combined hint ("Position X   ·   Press [Duck]") instead of the marker hint plus the duck hint.
        const duckHint = entry.ducking ? EntityUtil.findByName(PositionMarkers.duckHintName(hintName)) : undefined;
        const hint = duckHint ?? EntityUtil.findByName(hintName);
        if (hint) EntityUtil.fireOn(hint, "ShowHudHint", { activator: pawn });
        if (duckHint) bots.cancelDuckHintHide();   // a pending hide of an earlier duck hint must not take this one down
        positions.doTeleport(pawn, entry, keepAngle, { duckHint: !duckHint, rememberBack: true });
        if (controller.GetPlayerSlot() === HOST_SLOT) Sounds.playSound("teleported");
    }
}

/** Player glow outlines used by the teleport menu. */
class GlowService {
    createdGlowProxies: Record<string, boolean> = {};

    // PRACTICE: GLOW SYSTEM
    getGlowIds(controller: CSPlayerController): { uniqueId: string, bridgeName: string, proxyName: string } {
        const safeName = controller.GetPlayerName().replace(/[^a-zA-Z0-9]/g, "_");
        const uniqueId = safeName + "_" + controller.GetPlayerSlot();
        return { uniqueId, bridgeName: "#bridge_" + uniqueId, proxyName: "#glowproxy_" + uniqueId };
    }

    /** Removes the player's glow entities (they are created again on the next update). */
    removeGlow(controller: CSPlayerController) {
        const { uniqueId, bridgeName, proxyName } = this.getGlowIds(controller);
        delete this.createdGlowProxies[uniqueId];
        Console.ServerCommand(`ent_fire ${bridgeName} kill`);
        Console.ServerCommand(`ent_fire ${proxyName} kill`);
    }

    updatePawnGlow(controller: CSPlayerController, forceRebuild: boolean = false) {
        if (forceRebuild) this.removeGlow(controller);
        const { uniqueId, bridgeName, proxyName } = this.getGlowIds(controller);
        const isTargeted = teleportMenu.getTeleportHighlightedController() === controller;
        // A spectating player's parked body must not show up anywhere.
        const shouldGlow = !spectator.isSpectating(controller.GetPlayerSlot()) && (SETTINGS.xray.value || isTargeted);
        const color = isTargeted ? "255 0 0" : (controller.GetTeamNumber() === TEAM_T ? "222 155 53" : "93 121 174");
        if (!this.createdGlowProxies[uniqueId]) {
            const pawn = controller.GetPlayerPawn();
            if (!playersService.isValidEnt(pawn)) return;
            const pawnName = pawn.GetEntityName() || ("pawn_" + uniqueId);
            pawn.SetEntityName(pawnName);
            this.createdGlowProxies[uniqueId] = true;
            const stateFlag = shouldGlow ? "" : "StartDisabled 1";
            Console.ServerCommand(
                `ent_create prop_dynamic { targetname ${bridgeName} model ${pawn.GetModelName()} ` +
                `disableshadows 1 parentname ${pawnName} parentAttachmentName !bonemerge ` +
                `rendercolor "255 255 255" renderamt 0 solid 0 ${stateFlag} }`
            );
            Console.ServerCommand(
                `ent_create prop_dynamic { targetname ${proxyName} model ${pawn.GetModelName()} ` +
                `glowstate 3 glowcolor "${color}" disableshadows 1 ` +
                `parentname ${bridgeName} parentAttachmentName !bonemerge ` +
                `rendercolor "255 255 255" renderamt 0 solid 0 ${stateFlag} }`
            );
        } else {
            if (shouldGlow) {
                EntityUtil.fireByName(bridgeName, "TurnOn");
                EntityUtil.fireByName(proxyName, "TurnOn");
                EntityUtil.fireByName(proxyName, "SetGlowOverride", { value: color });
            } else {
                EntityUtil.fireByName(bridgeName, "TurnOff");
                EntityUtil.fireByName(proxyName, "TurnOff");
            }
        }
    }

    updateAllGlows(forceRebuild: boolean = false) {
        for (const controller of playersService.getValidPlayers()) this.updatePawnGlow(controller, forceRebuild);
    }
}

/** Flashbang line-of-sight evaluation and tracking. */
class FlashbangTracker {
    private activeFlashes: ActiveFlash[] = [];

    /** Flashbang -> name of the noblind balloon that travels with it. */
    noblindBalloons = new Map<Entity, string>();

    private noblindBalloonId = 0;

    /** The noblind setting changed: every balloon goes; while it is on, `updateFlashbangTracking` gives each flash a new one. */
    resetNoblindBalloons() {
        EntityUtil.killByName("noblind_balloon_*");
        this.noblindBalloons.clear();
    }

    /** A solid balloon around `pos` (invisible, semitransparent in debug mode): a flash inside it cannot be seen through it, so it blinds nobody outside. Returns its name. */
    spawnNoblindBalloon(pos: Vec3): string {
        const name = `noblind_balloon_${++this.noblindBalloonId}`;
        Console.ServerCommand(
            `ent_create prop_door_rotating { targetname "${name}" ` +
            `model "${BALLOON_MODEL}" origin "${pos.x} ${pos.y} ${pos.z - NOBLIND_BALLOON_DROP}" ` +
            `solid 6 rendercolor "255 255 255" disableshadows 1 modelscale 2 renderamt ${SETTINGS.debugmode.value ? NOBLIND_BALLOON_DEBUG_ALPHA : 0} }`
        );
        return name;
    }

    moveNoblindBalloon(name: string, pos: Vec3) {
        EntityUtil.findByName(name)?.Teleport({ position: { x: pos.x, y: pos.y, z: pos.z - NOBLIND_BALLOON_DROP } });
    }

    private checkFlashLineOfSight(startPos: Vec3, endPos: Vec3): boolean {
        const ignoredEntities: Entity[] = [];
        for (let i = 0; i < 5; i++) {
            const tr = Instance.TraceLine({ start: startPos, end: endPos, ignorePlayers: true, ignoreEntity: ignoredEntities });
            if (tr.fraction >= 0.95) return true;
            if (tr.hitEntity && tr.hitEntity.IsValid()) {
                const className = tr.hitEntity.GetClassName() || "";
                let modelName = "";
                const hitModelEntity = tr.hitEntity as Entity & { GetModelName?: () => string };
                if (typeof hitModelEntity.GetModelName === "function") modelName = hitModelEntity.GetModelName().toLowerCase();
                const isGlass = className === "func_breakable_surf" || className === "func_breakable" ||
                    modelName.includes("glass") || modelName.includes("window");
                if (isGlass) { ignoredEntities.push(tr.hitEntity); continue; }
            }
            return false;
        }
        return false;
    }

    private evaluateFlashbang(flashPos: Vec3) {
        playersService.getValidPlayers().forEach(controller => {
            const pawn = controller.GetPlayerPawn();
            if (!playersService.isValidEnt(pawn)) return;
            const eyePos = pawn.GetEyePosition();
            if (!this.checkFlashLineOfSight(eyePos, flashPos)) return;
            const dirToFlash = MathUtil.vecSub(flashPos, eyePos);
            const dist = MathUtil.vecMag(dirToFlash);
            if (dist > FLASH_MAX_DISTANCE) return;
            const playerForward = playersService.getEyeForward(pawn);
            const dirNorm = MathUtil.vecNorm(dirToFlash);
            const dot = MathUtil.vecDot(playerForward, dirNorm);
            const clampedDot = MathUtil.clamp(dot, -1, 1);
            const angle = Math.acos(clampedDot) * (180 / Math.PI);
            const tier = FLASH_ANGLE_TIERS.find(t => angle <= t.maxAngle);
            const maxDuration = tier ? tier.duration : FLASH_MIN_DURATION;
            const distFactor = Math.max(0, 1.0 - (dist / FLASH_MAX_DISTANCE));
            const finalDuration = maxDuration * distFactor;
            if (finalDuration > FLASH_REPORT_THRESHOLD) {
                const durClass = MathUtil.getSeverityColor(finalDuration, 0.0, 4.0, false);
                hudFeed.addHudMessage([
                    [controller.GetPlayerName() + " ", "Grey"],
                    ["was flashed for ", "Default"],
                    [`${finalDuration.toFixed(2)}s `, durClass],
                    [`(Dist: ${Math.round(dist)}u, Ang: ${Math.round(angle)}°)`, "Grey"],
                ], "flash_hit");
            }
        });
    }

    updateFlashbangTracking() {
        if (scanner.isScanning) return;
        if (!SETTINGS.print_flash.value && !SETTINGS.noblind.value &&
            this.activeFlashes.length === 0 && this.noblindBalloons.size === 0) return;
        for (const proj of EntityUtil.findByClass("flashbang_projectile")) {
            if (!this.activeFlashes.some(f => f.ent === proj)) this.activeFlashes.push({ ent: proj, lastPos: null });
        }
        for (let i = this.activeFlashes.length - 1; i >= 0; i--) {
            const flash = this.activeFlashes[i];
            if (flash.ent && flash.ent.IsValid()) flash.lastPos = flash.ent.GetAbsOrigin();
            else {
                const balloonName = this.noblindBalloons.get(flash.ent);
                if (balloonName) {
                    EntityUtil.findByName(balloonName)?.Kill();
                    this.noblindBalloons.delete(flash.ent);
                }
                if (SETTINGS.print_flash.value && flash.lastPos) this.evaluateFlashbang(flash.lastPos);
                this.activeFlashes.splice(i, 1);
            }
        }
        if (SETTINGS.noblind.value) {
            for (const flashData of this.activeFlashes) {
                const flash = flashData.ent;
                if (!playersService.isValidEnt(flash)) continue;
                const balloonName = this.noblindBalloons.get(flash);
                if (!balloonName) this.noblindBalloons.set(flash, this.spawnNoblindBalloon(flash.GetAbsOrigin()));
                else this.moveNoblindBalloon(balloonName, flash.GetAbsOrigin());
            }
        } else if (this.noblindBalloons.size > 0) {
            this.resetNoblindBalloons();
        }
    }
}

/** Field-of-view based spotted detection between players. */
class SpottedDetector {
    private spottedTickCounter = 0;

    spottedLastSeen = new Map();

    private spottedState = new Map();

    private pawnStates = new Map();

    private pairData = new Map();

    private canSeePawn(viewerPawn: CSPlayerPawn, targetPawn: CSPlayerPawn): boolean {
        if (viewerPawn === targetPawn) return false;
        if (!viewerPawn.IsAlive() || !targetPawn.IsAlive()) return false;
        if (viewerPawn.IsNoclipping() || targetPawn.IsNoclipping()) return false;

        const viewerEye = viewerPawn.GetEyePosition();
        const viewerFwd = playersService.getEyeForward(viewerPawn);
        const targetOrigin = targetPawn.GetAbsOrigin();
        const duck = playersService.isPawnDucking(targetPawn);

        const dx = targetOrigin.x - viewerEye.x;
        const dy = targetOrigin.y - viewerEye.y;
        const dz = (targetOrigin.z + (duck ? SPOTTED_TARGET_HEIGHT_CROUCH : SPOTTED_TARGET_HEIGHT_STAND)) - viewerEye.z;
        const distSq = dx*dx + dy*dy + dz*dz;
        if (distSq < 1 || distSq > SPOTTED_MAX_DIST_SQ) return false;

        const dot = dx * viewerFwd.x + dy * viewerFwd.y + dz * viewerFwd.z;
        if (dot <= 0 || dot * dot < SPOTTED_HALF_FOV_COS_SQ * distSq) return false;

        const traceStart = MathUtil.pointAhead(viewerEye, viewerFwd, 4);

        const yaw = targetPawn.GetAbsAngles().yaw * DEG2RAD;
        const fwdX = Math.cos(yaw);
        const fwdY = Math.sin(yaw);
        const rightX = Math.sin(yaw);
        const rightY = -Math.cos(yaw);

        const localPoints = duck ? SPOTTED_POINTS_CROUCH : SPOTTED_POINTS_STAND;
        const samplePoints = [{ pos: targetPawn.GetEyePosition(), traceHitboxes: false }];

        for (const [f, r, u, useHitboxes] of localPoints) {
            samplePoints.push({
                pos: {
                    x: targetOrigin.x + fwdX * f + rightX * r,
                    y: targetOrigin.y + fwdY * f + rightY * r,
                    z: targetOrigin.z + u,
                },
                traceHitboxes: useHitboxes,
            });
        }

        let anyHit = false;
        for (const pt of samplePoints) {
            let ignore: Entity[] = [viewerPawn];
            let isHullHit = false;

            for (let step = 0; step < 4; step++) {
                const trHull = Instance.TraceLine({
                    start: traceStart,
                    end: pt.pos,
                    ignoreEntity: ignore,
                    traceHitboxes: pt.traceHitboxes,
                });
                if (trHull.didHit) {
                    if (trHull.hitEntity === targetPawn) { isHullHit = true; break; }
                    const name = trHull.hitEntity?.GetEntityName() || "";
                    if (name.includes("#bridge_") || name.includes("#glowproxy_")) {
                        if (!ignore.includes(trHull.hitEntity!)) ignore.push(trHull.hitEntity!);
                        continue;
                    }
                }
                break;
            }

            if (isHullHit) anyHit = true;

            if (SETTINGS.debugmode.value) {
                Instance.DebugSphere({
                    center: pt.pos,
                    radius: 1.2,
                    color: isHullHit ? { r: 0, g: 255, b: 0 } : { r: 255, g: 0, b: 0 },
                    duration: 0
                });
            }

            if (anyHit && !SETTINGS.debugmode.value) return true;
        }

        return anyHit;
    }

    private keepSpottedAlive(key: string, now: number) {
        if (this.spottedState.get(key)) this.spottedLastSeen.set(key, now);
    }

    updateSpottedDetection(now: number) {
        if (!SETTINGS.print_spotted.value && !SETTINGS.debugmode.value) {
            for (const map of [this.spottedLastSeen, this.spottedState, this.pawnStates, this.pairData]) map.clear();
            return;
        }
        if (scanner.isScanning) return;

        if (++this.spottedTickCounter < SPOTTED_CHECK_INTERVAL && !SETTINGS.debugmode.value) return;
        this.spottedTickCounter = 0;

        const controllers = playersService.getValidPlayers();
        const activeViewers = [];
        let anyMoved = false;

        for (const ctrl of controllers) {
            const pawn = ctrl.GetPlayerPawn();
            if (playersService.isValidEnt(pawn) && pawn.IsAlive() && !pawn.IsNoclipping()) {
                const slot = ctrl.GetPlayerSlot();
                const pos = pawn.GetAbsOrigin();
                const ang = pawn.GetEyeAngles();
                const state = this.pawnStates.get(slot);

                let moved = false;
                if (!state) {
                    moved = true;
                } else {
                    moved = (Math.abs(pos.x - state.x) > 0.1 ||
                        Math.abs(pos.y - state.y) > 0.1 ||
                        Math.abs(pos.z - state.z) > 0.1 ||
                        Math.abs(ang.pitch - state.pitch) > 0.1 ||
                        Math.abs(ang.yaw - state.yaw) > 0.1);
                }

                if (moved) {
                    this.pawnStates.set(slot, { x: pos.x, y: pos.y, z: pos.z, pitch: ang.pitch, yaw: ang.yaw });
                    anyMoved = true;
                }
                activeViewers.push({ ctrl, pawn, slot, moved });
            }
        }

        if (!anyMoved && activeViewers.length > 0 && !SETTINGS.debugmode.value) {
            for (let i = 0; i < activeViewers.length; i++) {
                for (let j = 0; j < activeViewers.length; j++) {
                    if (i === j) continue;
                    this.keepSpottedAlive(`${activeViewers[i].slot}|${activeViewers[j].slot}`, now);
                }
            }
            return;
        }

        for (let i = 0; i < activeViewers.length; i++) {
            const viewer = activeViewers[i];

            for (let j = 0; j < activeViewers.length; j++) {
                if (i === j) continue;
                const target = activeViewers[j];

                const key = `${viewer.slot}|${target.slot}`;
                const pairKey = viewer.slot < target.slot ? `${viewer.slot}|${target.slot}` : `${target.slot}|${viewer.slot}`;

                if (!viewer.moved && !target.moved && !SETTINGS.debugmode.value) {
                    this.keepSpottedAlive(key, now);
                    continue;
                }

                const canSee = this.canSeePawn(viewer.pawn, target.pawn);
                this.spottedState.set(key, canSee);

                if (!canSee) continue;

                const last = this.spottedLastSeen.get(key);
                if (last === undefined || (now - last) > SPOTTED_STICKY_SECONDS) {
                    const viewerName = viewer.ctrl.GetPlayerName();
                    const targetName = target.ctrl.GetPlayerName();

                    let data = this.pairData.get(pairKey);

                    if (data) {
                        if (data.firstSeenBy !== viewer.slot) {
                            const delta = now - data.firstSeenAt;
                            if (delta >= 0 && delta < SPOTTED_PAIR_WINDOW_SECONDS) {
                                const firstController = Instance.GetPlayerController(data.firstSeenBy);
                                const firstName = firstController ? firstController.GetPlayerName() : "Someone";

                                hudFeed.addHudMessage([
                                    [firstName, "Green"],
                                    [" spotted ", "Default"],
                                    [viewerName, "LRed"],
                                    [" first", "Default"],
                                    [` [+${delta.toFixed(3)}s]`, "Olive"],
                                ], "spotted", null, pairKey);

                                this.pairData.delete(pairKey);
                            }
                        }
                    } else {
                        this.pairData.set(pairKey, { firstSeenBy: viewer.slot, firstSeenAt: now });
                        hudFeed.addHudMessage([
                            [viewerName, "Green"],
                            [" spotted ", "Default"],
                            [targetName, "LRed"],
                            [" first", "Default"],
                        ], "spotted", null, pairKey);
                    }
                }
                this.spottedLastSeen.set(key, now);
            }
        }

        if (this.spottedLastSeen.size > 0) {
            for (const [key, t] of this.spottedLastSeen) {
                if (now - t > SPOTTED_STICKY_SECONDS) {
                    this.spottedLastSeen.delete(key);
                    this.spottedState.delete(key);
                }
            }
        }
        if (this.pairData.size > 0) {
            for (const [pairKey, data] of this.pairData) {
                if (now - data.firstSeenAt > SPOTTED_PAIR_WINDOW_SECONDS) this.pairData.delete(pairKey);
            }
        }
    }

    clearSpottedForSlot(slot: number) {
        const prefix = `${slot}|`;
        const suffix = `|${slot}`;
        for (const map of [this.spottedLastSeen, this.spottedState, this.pairData]) {
            for (const key of Array.from(map.keys())) {
                if (key.startsWith(prefix) || key.endsWith(suffix)) map.delete(key);
            }
        }
        this.pawnStates.delete(slot);
    }
}

/**
 * The 7-slot carousels of the bottom menus (teleport menu, lineup zone picker): slot 3 is the selected item. A move slides the
 * track one slot (ShiftLeft / ShiftRight), then snaps it back without a transition and shows the new labels.
 */
/**
 * PrintCounterStrafe (setting print_counterstrafe): for the first shot of each burst of a human player, one line in the message
 * feed with the speed it was fired at, and how long before it the player got slow enough for an accurate shot:
 *   "Leiti shot at 4 u/s (31 ms after stopping)"   green: accurate, stopped at most COUNTER_STRAFE_GOOD_MS before
 *   "Leiti shot at 0 u/s (372 ms after stopping)"  orange: accurate, but the shot could have come sooner
 *   "Leiti shot at 96 u/s (still moving)"          red: too fast for an accurate first bullet
 * The weapon's icon follows. While the setting is on, every human's horizontal speed is sampled once a tick.
 */
class CounterStrafeReporter {
    /** Per player slot: its speed samples of the last COUNTER_STRAFE_HISTORY seconds, oldest first. */
    private speeds = new Map<number, { t: number, speed: number }[]>();
    /** Per player slot: the game time of its last shot. */
    private lastShot = new Map<number, number>();

    /** The fastest a player may move with this weapon for an accurate shot; null: not a gun of WEAPON_TOP_SPEEDS. */
    static accurateSpeed(weaponName: string, scoped: boolean): number | null {
        const top = WEAPON_TOP_SPEEDS[weaponName];
        if (!top) return null;
        return (scoped && top.scoped !== undefined ? top.scoped : top.run) * COUNTER_STRAFE_ACCURATE;
    }

    private static horizontalSpeed(pawn: CSPlayerPawn): number {
        const v = pawn.GetAbsVelocity();
        return Math.hypot(v.x, v.y);
    }

    /** Adds this tick's speed of the player (once per tick) and drops what is older than COUNTER_STRAFE_HISTORY. */
    private sample(slot: number, pawn: CSPlayerPawn, now: number) {
        let list = this.speeds.get(slot);
        if (!list) {
            list = [];
            this.speeds.set(slot, list);
        }
        if (list.length === 0 || list[list.length - 1].t !== now) list.push({ t: now, speed: CounterStrafeReporter.horizontalSpeed(pawn) });
        while (now - list[0].t > COUNTER_STRAFE_HISTORY) list.shift();
        return list;
    }

    /** Every tick: one speed sample per human player while the setting is on. */
    update(now: number) {
        if (!SETTINGS.print_counterstrafe.value) {
            this.speeds.clear();
            return;
        }
        for (const ctrl of playersService.getValidPlayers()) {
            if (ctrl.IsBot()) continue;
            const pawn = ctrl.GetPlayerPawn();
            const slot = ctrl.GetPlayerSlot();
            if (!playersService.isValidEnt(pawn) || slot === -1) continue;
            this.sample(slot, pawn, now);
        }
    }

    forget(slot: number) {
        this.speeds.delete(slot);
        this.lastShot.delete(slot);
    }

    onGunFire(weapon: CSWeaponBase) {
        if (!SETTINGS.print_counterstrafe.value) return;
        const pawn = weapon.GetOwner();
        if (!playersService.isValidEnt(pawn)) return;
        const ctrl = pawn.GetPlayerController();
        if (!playersService.isValidEnt(ctrl) || ctrl.IsBot()) return;
        const slot = ctrl.GetPlayerSlot();
        const now = Instance.GetGameTime();
        const previousShot = this.lastShot.get(slot) ?? -Infinity;
        this.lastShot.set(slot, now);
        if (now - previousShot < COUNTER_STRAFE_BURST_GAP) return;
        const weaponName = weapons.getWeaponDataName(weapon) ?? "";
        const limit = CounterStrafeReporter.accurateSpeed(weaponName, pawn.IsScoped());
        if (limit === null) return;
        const list = this.sample(slot, pawn, now);
        const speed = CounterStrafeReporter.horizontalSpeed(pawn);
        let detail: string;
        let colour: string;
        if (speed > limit) {
            detail = " (still moving)";
            colour = "LRed";
        } else {
            // The last sample faster than the limit; the one after it is where the player got slow enough.
            let i = list.length - 1;
            while (i >= 0 && list[i].speed <= limit) i--;
            if (i < 0) return;                                  // slow for the whole history: standing still
            const ms = (now - (list[i + 1]?.t ?? now)) * 1000;
            if (ms > COUNTER_STRAFE_MAX_MS) return;
            detail = ` (${Math.round(ms)} ms after stopping)`;
            colour = ms <= COUNTER_STRAFE_GOOD_MS ? "Green" : "Orange";
        }
        TextUtil.printToConsoleDebug(`[strafe] ${ctrl.GetPlayerName()}: ${weaponName}${pawn.IsScoped() ? " scoped" : ""}, ${speed.toFixed(1)} u/s, ` +
            `accurate under ${limit.toFixed(1)}${detail}`);
        hudFeed.addHudMessage([
            [`${ctrl.GetPlayerName()} `, "Grey"],
            ["shot at ", "Default"],
            [`${Math.round(speed)} u/s`, colour],
            [detail, "Default"],
            [null, null, hudFeed.getWeaponIconClass(weapon, undefined)],
        ], "strafe");
    }
}

class Carousel {
    static readonly SLOTS = 7;
    private static readonly CENTER = 3;
    private static readonly SLIDE_TICKS = 16;

    /** A slide is running: the menus ignore further moves until it is done. */
    static animating = false;

    /** Writes the labels around `selectedIndex` (wrapped into range, and returned) into `${varPrefix}0..6` of the track. */
    static fill<T>(layout: HudLayout, trackId: string, varPrefix: string, items: T[], selectedIndex: number, getName: (item: T) => string, maxLen: number): number {
        const idx = items.length > 0 ? MathUtil.wrapIndex(selectedIndex, items.length) : selectedIndex;
        for (let i = 0; i < Carousel.SLOTS; i++) {
            const item = Carousel.itemAt(items, idx, i - Carousel.CENTER);
            const name = item !== null ? getName(item) : "";
            layout.SetDialogVariableString(trackId, `${varPrefix}${i}`, name ? TextUtil.truncateName(name, maxLen) : "");
        }
        return idx;
    }

    /** The item `offset` slots from the selected one (wrapping around); a single item is only shown in the center. */
    private static itemAt<T>(items: T[], selectedIndex: number, offset: number): T | null {
        if (items.length === 0 || (items.length === 1 && offset !== 0)) return null;
        return items[MathUtil.wrapIndex(selectedIndex + offset, items.length)];
    }

    private static resetShift(layout: HudLayout, trackId: string) {
        layout.SetHasClass(trackId, "NoTransition", true);
        layout.SetHasClass(trackId, "ShiftLeft", false);
        layout.SetHasClass(trackId, "ShiftRight", false);
    }

    /** Slides the track one slot (`dir` > 0: to the left), then calls `onDone` to show the new labels. */
    static async animate(trackId: string, dir: number, onDone: () => void) {
        const layout = hudLayouts.getHudLayout();
        if (!layout) { onDone(); return; }
        Carousel.animating = true;
        Carousel.resetShift(layout, trackId);
        await scheduler.waitForTicks(1);
        const sliding = hudLayouts.getHudLayout();
        if (!sliding) { Carousel.animating = false; onDone(); return; }
        sliding.SetHasClass(trackId, "NoTransition", false);
        sliding.SetHasClass(trackId, dir > 0 ? "ShiftLeft" : "ShiftRight", true);
        Sounds.playSound("click");
        await scheduler.waitForTicks(Carousel.SLIDE_TICKS);
        const done = hudLayouts.getHudLayout();
        if (!done) { Carousel.animating = false; onDone(); return; }
        Carousel.resetShift(done, trackId);
        onDone();
        await scheduler.waitForTicks(1);
        hudLayouts.getHudLayout()?.SetHasClass(trackId, "NoTransition", false);
        Carousel.animating = false;
    }
}

/** Teleport menu: destination carousel, selection and execution. */
class TeleportMenu {
    TP_STATE = {
        open: false,
        phase: 0,
        selectedSourceIndex: 0,
        mode: 'player',
        selectedDestIndex: 0,
        reopenToolbar: false,
    };

    private teleportLastHighlighted: CSPlayerController | null | undefined = null;

    private getTeleportSources() { return playersService.getValidPlayers(); }

    private getTeleportDestinations(): { type: string, displayName: string, controller?: CSPlayerController, entry?: TeleportEntry }[] {
        if (this.TP_STATE.mode === 'player') {
            const sources = this.getTeleportSources();
            return sources.map((ctrl) => ({
                type: 'player',
                controller: ctrl,
                displayName: ctrl.GetPlayerName(),
            }));
        } else {
            const history = positions.getHistory();
            return history.map((entry, idx) => ({
                type: 'position',
                entry,
                displayName: `POS ${idx + 1}`,
            }));
        }
    }

    getTeleportHighlightedController(): CSPlayerController | null | undefined {
        if (!this.TP_STATE.open) return null;
        const sources = this.getTeleportSources();
        if (this.TP_STATE.phase === 0) return sources[this.TP_STATE.selectedSourceIndex] || null;
        if (this.TP_STATE.phase === 2 && this.TP_STATE.mode === 'player') {
            const dests = this.getTeleportDestinations();
            const dest = dests[this.TP_STATE.selectedDestIndex];
            return dest ? dest.controller : null;
        }
        return null;
    }

    private syncTeleportGlows() {
        const newHighlight = this.getTeleportHighlightedController();
        if (newHighlight === this.teleportLastHighlighted) return;
        const old = this.teleportLastHighlighted;
        this.teleportLastHighlighted = newHighlight;
        if (playersService.isValidEnt(old)) glow.updatePawnGlow(old);
        if (playersService.isValidEnt(newHighlight)) glow.updatePawnGlow(newHighlight);
    }

    private hidePositionVisualizer() {
        const vis = EntityUtil.findByName(MASTER_POSVIS_NAME);
        if (vis) EntityUtil.fireOn(vis, "TurnOff");
    }

    private updateTeleportPositionVisualizer() {
        const vis = EntityUtil.findByName(MASTER_POSVIS_NAME);
        if (!vis) return;
        if (this.TP_STATE.phase === 2 && this.TP_STATE.mode === 'position') {
            const dests = this.getTeleportDestinations();
            const dest = dests[this.TP_STATE.selectedDestIndex];
            if (dest && dest.entry) {
                vis.Teleport({ position: { x: dest.entry.x, y: dest.entry.y, z: dest.entry.z - 36.5 } });
                EntityUtil.fireOn(vis, "TurnOn");
                return;
            }
        }
        EntityUtil.fireOn(vis, "TurnOff");
    }

    private updateTeleportVisuals() {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        hudLayouts.setFocusedRow(layout, "pu_tp_row_", 3, this.TP_STATE.phase);

        const sources = this.getTeleportSources();
        this.TP_STATE.selectedSourceIndex = Carousel.fill(layout, "pu_tp_r0_track", "tp_r0_",
            sources, this.TP_STATE.selectedSourceIndex, ctrl => ctrl.GetPlayerName(), 16);

        layout.SetHasClass("pu_tp_mode_player", "Selected", this.TP_STATE.mode === 'player');
        layout.SetHasClass("pu_tp_mode_position", "Selected", this.TP_STATE.mode === 'position');

        const dests = this.getTeleportDestinations();
        this.TP_STATE.selectedDestIndex = Carousel.fill(layout, "pu_tp_r2_track", "tp_r2_",
            dests, this.TP_STATE.selectedDestIndex, d => d.displayName, 20);

        // The title says what [USE] does in the end: who goes where.
        const who = sources[this.TP_STATE.selectedSourceIndex]?.GetPlayerName();
        const where = dests[this.TP_STATE.selectedDestIndex]?.displayName;
        hudLayouts.setCachedText(layout, "pu_teleport", "tp_topinfo",
            `TELEPORT  ·  ${TextUtil.truncateName(who, 20) || "-"}  ➔  ${TextUtil.truncateName(where, 20) || "-"}`);

        this.syncTeleportGlows();
        this.updateTeleportPositionVisualizer();
    }

    openTeleportMenu() {
        if (!Menus.requestOpen("teleport")) return;
        this.TP_STATE.reopenToolbar = Menus.isOpen("toolbar");
        this.TP_STATE.open = true;
        this.TP_STATE.phase = 0;
        this.TP_STATE.mode = 'player';
        this.TP_STATE.selectedDestIndex = 0;
        // The host is preselected as the one who is teleported.
        const hostIdx = this.getTeleportSources().findIndex(c => c.GetPlayerSlot() === HOST_SLOT);
        this.TP_STATE.selectedSourceIndex = Math.max(0, hostIdx);
        this.teleportLastHighlighted = null;
        if (!hudLayouts.getHudLayout()) return;
        toolbar.hideToolbarForMenu();
        this.setPanelsActive(true);
        this.updateTeleportVisuals();
        hudLayouts.updatePersistentOverlay();
        Sounds.playSound("click");
    }

    closeTeleportMenu(reopenToolbar?: boolean) {
        if (!this.TP_STATE.open) return;
        this.TP_STATE.open = false;
        this.setPanelsActive(false);
        if (playersService.isValidEnt(this.teleportLastHighlighted)) glow.updatePawnGlow(this.teleportLastHighlighted);
        this.teleportLastHighlighted = null;
        this.hidePositionVisualizer();
        if (reopenToolbar) toolbar.reopenToolbarAtButton("cat_pos", "pu_btn_tp");
        hudLayouts.updatePersistentOverlay();
        Sounds.playSound("click");
    }

    /** The menu and its row titles are two panels. */
    private setPanelsActive(active: boolean) {
        hudLayouts.setHostHudClass("pu_teleport", "Active", active);
        hudLayouts.setHostHudClass("pu_teleport_titles", "Active", active);
    }

    moveTeleportSelection(dir: number) {
        if (!this.TP_STATE.open || Carousel.animating) return;
        if (this.TP_STATE.phase === 0) {
            const sources = this.getTeleportSources();
            if (sources.length <= 1) return;
            this.TP_STATE.selectedSourceIndex = MathUtil.cycleIndex(this.TP_STATE.selectedSourceIndex, dir, sources.length);
            Carousel.animate("pu_tp_r0_track", dir, () => this.updateTeleportVisuals());
        } else if (this.TP_STATE.phase === 1) {
            this.TP_STATE.mode = this.TP_STATE.mode === 'player' ? 'position' : 'player';
            this.TP_STATE.selectedDestIndex = 0;
            this.updateTeleportVisuals();
            Sounds.playSound("click");
        } else {
            const dests = this.getTeleportDestinations();
            if (dests.length <= 1) return;
            this.TP_STATE.selectedDestIndex = MathUtil.cycleIndex(this.TP_STATE.selectedDestIndex, dir, dests.length);
            Carousel.animate("pu_tp_r2_track", dir, () => this.updateTeleportVisuals());
        }
    }

    activateTeleportSelection() {
        if (!this.TP_STATE.open) return;
        if (this.TP_STATE.phase === 0) {
            const sources = this.getTeleportSources();
            if (sources.length === 0) { Sounds.playSound("error"); return; }
            this.TP_STATE.phase = 1;
            this.updateTeleportVisuals();
            Sounds.playSound("click");
        } else if (this.TP_STATE.phase === 1) {
            this.TP_STATE.phase = 2;
            this.TP_STATE.selectedDestIndex = 0;
            this.updateTeleportVisuals();
            Sounds.playSound("click");
        } else this.executeTeleport();
    }

    backTeleportSelection() {
        if (!this.TP_STATE.open) return;
        if (this.TP_STATE.phase === 0) this.closeTeleportMenu(this.TP_STATE.reopenToolbar);
        else {
            this.TP_STATE.phase--;
            this.updateTeleportVisuals();
            Sounds.playSound("click");
        }
    }

    private executeTeleport() {
        const sources = this.getTeleportSources();
        const source = sources[this.TP_STATE.selectedSourceIndex];
        if (!source) { Sounds.playSound("error"); return; }
        const sourcePawn = source.GetPlayerPawn();
        if (!sourcePawn) { Sounds.playSound("error"); return; }
        const dests = this.getTeleportDestinations();
        const dest = dests[this.TP_STATE.selectedDestIndex];
        if (!dest) { Sounds.playSound("error"); return; }
        if (dest.type === 'player' && dest.controller === source) { Sounds.playSound("error"); return; }
        let targetEntry: TeleportEntry;
        if (dest.type === 'player') {
            const destPawn = dest.controller!.GetPlayerPawn();
            if (!destPawn) { Sounds.playSound("error"); return; }
            targetEntry = positions.pawnToTeleportEntry(destPawn);
        } else targetEntry = dest.entry!;
        positions.doTeleport(sourcePawn, targetEntry, false, { rememberBack: true });
        Sounds.playSound("teleported");
    }
}

/** Lineup scan menus: target zones, scan setup, results and progress. */
class LineupMenus {
    newZones(): Zone[] { return Array.from({ length: MAX_ZONES }, () => ({ points: [], min: null, max: null })); }

    zones = this.newZones();

    activeZoneIndex = 0;

    foundLineups: Lineup[] = [];

    scanOrigin: Vec3 | null = null;

    isWaitingForReference = false;

    LU_UI = {
        targetOpen: false,
        targetRow: 0,
        targetZoneIdx: 0,
        targetZoneBackup: null as Zone | null,
        targetReopenToolbar: false,

        scanSetupOpen: false,
        scanRow: 0,
        scanYawRange: 5,
        scanPitchRange: 5,
        scanStepSize: 0.2,
        scanReopenToolbar: false,
        scanReopenSubIdx: 1,

        resultOpen: false,
        resultIndex: 0,
        resultReopenToolbar: false,
        resultReopenSubIdx: 2,
    };

    // LINEUP MENUS (Target / Scan Setup / Result)
    openTargetMenu(preferredZoneIdx?: number) {
        if (!Menus.requestOpen("lineupTarget")) return;
        this.LU_UI.targetReopenToolbar = toolbar.hideToolbarForMenu();
        this.LU_UI.targetOpen = true;
        this.LU_UI.targetRow = 0;
        this.LU_UI.targetZoneIdx = (preferredZoneIdx !== undefined) ? preferredZoneIdx : this.activeZoneIndex;
        this.activeZoneIndex = this.LU_UI.targetZoneIdx;
        this.LU_UI.targetZoneBackup = null;
        this.updateTargetMenuVisuals();
        hudLayouts.setMenuPanel("pu_lineup_target", true);
    }

    /**
     * Aborts an unfinished zone (fewer than 3 points): the previous zone comes back if there was one, otherwise
     * the partial points are dropped so the zone is back at 0 points and no half-drawn preview stays on screen.
     */
    private abortZoneEdit() {
        const idx = this.LU_UI.targetZoneIdx;
        const z = this.zones[idx];
        const backup = this.LU_UI.targetZoneBackup;
        this.LU_UI.targetZoneBackup = null;
        if (z.points.length >= 3) return;
        if (backup) {
            z.points = backup.points;
            z.min    = backup.min;
            z.max    = backup.max;
            TextUtil.printToConsole(`> Zone ${idx+1} restored.`);
        } else {
            z.points = [];
            z.min    = null;
            z.max    = null;
            TextUtil.printToConsole(`> Zone ${idx+1} aborted.`);
        }
    }

    closeTargetMenu() {
        if (!this.LU_UI.targetOpen) return;
        if (this.LU_UI.targetRow === 1) this.abortZoneEdit();
        this.LU_UI.targetOpen = false;
        this.LU_UI.targetRow = 0;
        this.LU_UI.targetZoneBackup = null;
        hudLayouts.setMenuPanel("pu_lineup_target", false, {
            reopen: () => { if (this.LU_UI.targetReopenToolbar) toolbar.reopenToolbarAtLineup(0); },
        });
    }

    /** Tints a label with the in-world color of a zone (classes ZoneGreen, ZoneCyan, ... from ZONE_NAMES). */
    private setZoneColor(layout: HudLayout, labelId: string, zoneIdx: number) {
        for (let z = 0; z < MAX_ZONES; z++) layout.SetHasClass(labelId, `Zone${ZONE_NAMES[z]}`, z === zoneIdx);
    }

    private updateTargetMenuVisuals() {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        this.LU_UI.targetZoneIdx = Carousel.fill(
            layout, "pu_lt_zone_carousel", "lt_zone_",
            ZONE_NAMES, this.LU_UI.targetZoneIdx,
            name => name.toUpperCase(), 16
        );
        // carousel slot i shows zone (center + i - 3)
        for (let slot = 0; slot < Carousel.SLOTS; slot++) {
            this.setZoneColor(layout, `pu_lt_zone_lbl_${slot}`, MathUtil.wrapIndex(this.LU_UI.targetZoneIdx + slot - 3, MAX_ZONES));
        }
        const pts = this.zones[this.LU_UI.targetZoneIdx].points.length;
        layout.SetDialogVariableString("pu_lt_row_1", "lt_points", `[ ${pts} / 3 ] points defined`);
        hudLayouts.setFocusedRow(layout, "pu_lt_row_", 2, this.LU_UI.targetRow);
    }

    targetMenuNavigate(dir: number) {
        if (this.LU_UI.targetRow !== 0) return;
        if (Carousel.animating) return;
        this.LU_UI.targetZoneIdx = MathUtil.cycleIndex(this.LU_UI.targetZoneIdx, dir, MAX_ZONES);
        this.activeZoneIndex = this.LU_UI.targetZoneIdx;
        Carousel.animate("pu_lt_zone_carousel", dir, () => this.updateTargetMenuVisuals());
    }

    targetMenuInput(pawn: CSPlayerPawn) {
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
            if (this.LU_UI.targetRow === 1) {
                this.abortZoneEdit();
                this.LU_UI.targetRow = 0;
                this.updateTargetMenuVisuals();
                Sounds.playSound("click");
            } else {
                this.closeTargetMenu();
            }
            playersService.closeBuyMenuForPawn(pawn);
            return;
        }

        if (!pawn.WasInputJustPressed(CSInputs.USE)) return;

        const zoneIdx = this.LU_UI.targetZoneIdx;
        const z = this.zones[zoneIdx];
        const addAimPoint = () => {
            const sp = playersService.getAimTraceEnd(pawn);
            z.points.push(sp);
            TextUtil.printToConsole(`> Zone ${zoneIdx+1} point ${z.points.length}/3 at ${Math.round(sp.x)},${Math.round(sp.y)},${Math.round(sp.z)}`);
        };
        if (this.LU_UI.targetRow === 0) {
            // Start (re)drawing this zone; the old one is kept until the new one is complete.
            this.LU_UI.targetZoneBackup = (z.points.length > 0 || z.min)
                ? { points: z.points.slice(), min: z.min ? { ...z.min } : null, max: z.max ? { ...z.max } : null }
                : null;
            z.points = [];
            z.min = null;
            z.max = null;
            this.activeZoneIndex = zoneIdx;
            addAimPoint();
            this.LU_UI.targetRow = 1;
            Feedback.click(`> Editing zone ${zoneIdx+1} (${ZONE_NAMES[zoneIdx]}).`);
            this.updateTargetMenuVisuals();
        } else {
            if (z.points.length >= 3) { Sounds.playSound("error"); return; }
            addAimPoint();
            Sounds.playSound("click");
            if (z.points.length === 3) {
                const [p1, p2, p3] = z.points;
                const pad = SETTINGS.lineup_zone_padding.value;
                z.min = { x: Math.min(p1.x,p2.x,p3.x)-pad, y: Math.min(p1.y,p2.y,p3.y)-pad, z: Math.min(p1.z,p2.z,p3.z)-pad };
                z.max = { x: Math.max(p1.x,p2.x,p3.x)+pad, y: Math.max(p1.y,p2.y,p3.y)+pad, z: Math.max(p1.z,p2.z,p3.z)+pad };
                Sounds.playSound("success");
                TextUtil.printToConsole(`> Zone ${zoneIdx+1} complete.`);
                this.LU_UI.targetRow = 0;
                this.LU_UI.targetZoneBackup = null;
            }
            playersService.closeBuyMenuForPawn(pawn);
            this.updateTargetMenuVisuals();
        }
    }

    openScanSetupMenu() {
        const hasAnyZone = this.zones.some(z => z.min !== null);
        if (!hasAnyZone) {
            Feedback.error("Define at least one target zone first.");
            return;
        }
        if (!Menus.requestOpen("lineupScanSetup")) return;
        this.LU_UI.scanReopenToolbar = toolbar.hideToolbarForMenu();
        if (this.LU_UI.scanReopenToolbar) this.LU_UI.scanReopenSubIdx = 1;
        this.LU_UI.scanSetupOpen = true;
        this.LU_UI.scanRow = 0;

        scanner.resetRefThrow();
        throws.knownProjectileEntities = scanner.snapshotAllGrenades();
        this.isWaitingForReference = true;

        this.updateScanSetupVisuals();
        hudLayouts.setMenuPanel("pu_lineup_scan", true);
    }

    closeScanSetupMenu(reopen: boolean) {
        if (!this.LU_UI.scanSetupOpen) return;
        this.LU_UI.scanSetupOpen = false;
        this.isWaitingForReference = false;
        hudLayouts.setMenuPanel("pu_lineup_scan", false, {
            click: false,
            reopen: () => { if (reopen && this.LU_UI.scanReopenToolbar) toolbar.reopenToolbarAtLineup(this.LU_UI.scanReopenSubIdx); },
        });
    }

    private updateScanSetupVisuals() {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        layout.SetDialogVariableString("pu_ls_row_0", "ls_yaw",   String(this.LU_UI.scanYawRange));
        layout.SetDialogVariableString("pu_ls_row_1", "ls_pitch", String(this.LU_UI.scanPitchRange));
        layout.SetDialogVariableString("pu_ls_row_2", "ls_step",  this.LU_UI.scanStepSize.toFixed(2));
        layout.SetDialogVariableString("pu_lineup_scan", "ls_topinfo",
            `SCANS: ${scanner.computeScanCount()} - THROW A NADE TO START`);
        hudLayouts.setFocusedRow(layout, "pu_ls_row_", 3, this.LU_UI.scanRow);
    }

    scanSetupMenuNavigate(dir: number) {
        if (this.LU_UI.scanRow === 0) {
            this.LU_UI.scanYawRange = MathUtil.clamp(this.LU_UI.scanYawRange + dir * SCAN_YAW_STEP, SCAN_YAW_MIN, SCAN_YAW_MAX);
        } else if (this.LU_UI.scanRow === 1) {
            this.LU_UI.scanPitchRange = MathUtil.clamp(this.LU_UI.scanPitchRange + dir * SCAN_PITCH_STEP, SCAN_PITCH_MIN, SCAN_PITCH_MAX);
        } else {
            this.LU_UI.scanStepSize = MathUtil.clamp(+(this.LU_UI.scanStepSize + dir * SCAN_STEP_STEP).toFixed(2), SCAN_STEP_MIN, SCAN_STEP_MAX);
        }
        this.updateScanSetupVisuals();
        hudLayouts.flashHudElement(`pu_ls_row_${this.LU_UI.scanRow}_${dir < 0 ? "left" : "right"}`, ARROW_BLINK_TICKS);
        Sounds.playSound("click");
    }

    scanSetupMenuInput(pawn: CSPlayerPawn) {
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
            if (this.LU_UI.scanRow === 0) {
                this.closeScanSetupMenu(true);
            } else {
                this.LU_UI.scanRow--;
                this.updateScanSetupVisuals();
                Sounds.playSound("click");
            }
            playersService.closeBuyMenuForPawn(pawn);
            return;
        }
        if (pawn.WasInputJustPressed(CSInputs.USE)) {
            if (markers.findAimedSpawnSquare(pawn)) return;
            this.LU_UI.scanRow = (this.LU_UI.scanRow + 1) % 3;
            this.updateScanSetupVisuals();
            Sounds.playSound("click");
            playersService.closeBuyMenuForPawn(pawn);
        }
    }

    openResultMenu(reopenSubIdx: number) {
        if (this.foundLineups.length === 0) return;
        this.LU_UI.resultOpen = true;
        this.LU_UI.resultIndex = 0;
        this.LU_UI.resultReopenSubIdx = reopenSubIdx !== undefined ? reopenSubIdx : 2;

        this.LU_UI.resultReopenToolbar = toolbar.hideToolbarForMenu() || this.LU_UI.scanReopenToolbar;
        this.LU_UI.scanReopenToolbar = false;

        this.updateResultMenuVisuals();
        hudLayouts.setMenuPanel("pu_lineup_result", true, { click: false });
    }

    closeResultMenu() {
        if (!this.LU_UI.resultOpen) return;
        this.LU_UI.resultOpen = false;
        hudLayouts.setMenuPanel("pu_lineup_result", false, {
            reopen: () => { if (this.LU_UI.resultReopenToolbar) toolbar.reopenToolbarAtLineup(this.LU_UI.resultReopenSubIdx); },
        });
    }

    private updateResultMenuVisuals() {
        const layout = hudLayouts.getHudLayout();
        if (!layout || this.foundLineups.length === 0) return;
        const lu = this.foundLineups[this.LU_UI.resultIndex];
        const zoneName = ZONE_NAMES[lu.zoneIndex ?? 0];
        const throwStr = GrenadeCatalog.formatThrowName(scanner.throwType, scanner.throwClick);

        layout.SetDialogVariableString("pu_lr_row_0", "lr_index", TextUtil.ofTotal(this.LU_UI.resultIndex + 1, this.foundLineups.length));
        layout.SetDialogVariableString("pu_lineup_result", "lr_topinfo", throwStr);
        layout.SetDialogVariableString("pu_lr_row_2", "lr_time",  `${lu.duration.toFixed(2)}s`);
        layout.SetDialogVariableString("pu_lr_row_2", "lr_zone",  zoneName.toUpperCase());
        this.setZoneColor(layout, "pu_lr_zone", lu.zoneIndex ?? 0);
        layout.SetDialogVariableString("pu_lr_row_2", "lr_yaw",   `${lu.yaw.toFixed(3)}°`);
        layout.SetDialogVariableString("pu_lr_row_2", "lr_pitch", `${lu.pitch.toFixed(3)}°`);
    }

    resultMenuNavigate(dir: number) {
        if (this.foundLineups.length <= 1) return;
        this.LU_UI.resultIndex = MathUtil.cycleIndex(this.LU_UI.resultIndex, dir, this.foundLineups.length);
        this.updateResultMenuVisuals();
        hudLayouts.flashHudElement(dir < 0 ? "pu_lr_left" : "pu_lr_right", ARROW_BLINK_TICKS);
        Sounds.playSound("click");
    }

    resultMenuInput(pawn: CSPlayerPawn) {
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) { this.closeResultMenu(); return; }
        if (pawn.WasInputJustPressed(CSInputs.USE)) {
            const lu = this.foundLineups[this.LU_UI.resultIndex];
            if (this.scanOrigin && lu) {
                positions.doTeleport(pawn, {
                    x: this.scanOrigin.x, y: this.scanOrigin.y, z: this.scanOrigin.z,
                    pitch: lu.pitch, yaw: lu.yaw,
                }, false, { rememberBack: true });
            }
            Sounds.playSound("click");
            playersService.closeBuyMenu(playersService.getPawnSlot(pawn));
        }
    }

    lastFoundCount = -1;

    lastProgressTimeSec = -1;

    scanHintKeepAliveCounter = 0;

    showScanProgressPanel() {
        hudLayouts.setHudClass("pu_scan_status", "Hidden", false);
        this.lastFoundCount = -1;
        this.lastProgressTimeSec = -1;
        this.scanHintKeepAliveCounter = 0;
        hudLayouts.refreshHud("LineupScanUI", "Found 0 lineups");
        this.updateScanProgressPanel();
    }

    hideScanProgressPanel() {
        hudLayouts.setHudClass("pu_scan_status", "Hidden", true);
        hudLayouts.closeHud("LineupScanUI");
    }

    updateScanProgressPanel() {
        if (!scanner.isScanning) return;

        if (++this.scanHintKeepAliveCounter >= SCAN_HINT_KEEPALIVE_TICKS) {
            this.scanHintKeepAliveCounter = 0;
            EntityUtil.fireByName("LineupScanUI", "ShowHudHint", { activator: playersService.getHostPawn() ?? undefined });
        }

        const elapsedSec = (Date.now() - scanner.scanStartRealMs) / 1000;
        const elapsedInt = Math.floor(elapsedSec);
        if (elapsedInt === this.lastProgressTimeSec) return;

        const done = scanner.totalScanAngles - scanner.scanQueue.length - scanner.activeProjectiles.length;
        const layout = hudLayouts.getHudLayout();
        if (layout) {
            const total = scanner.totalScanAngles;
            // The estimate needs a few seconds of progress to mean anything.
            const eta = done > 0 && elapsedSec >= 3 ? TextUtil.formatClock(Math.ceil(elapsedSec * (total - done) / done)) : "--:--";
            layout.SetDialogVariableString("pu_scan_status", "scan_progress", TextUtil.ofTotal(done, total));
            layout.SetDialogVariableString("pu_scan_status", "scan_elapsed", `${TextUtil.formatClock(elapsedInt)} elapsed`);
            layout.SetDialogVariableString("pu_scan_status", "scan_eta", `~${eta} left`);
        }
        this.lastProgressTimeSec = elapsedInt;

        if (this.foundLineups.length !== this.lastFoundCount) {
            this.lastFoundCount = this.foundLineups.length;
            hudLayouts.refreshHud("LineupScanUI", `Found ${this.foundLineups.length} lineups`);
        }
    }

    closeLineupAndHistoryMenus() {
        if (this.LU_UI.targetOpen) this.closeTargetMenu();
        if (this.LU_UI.scanSetupOpen) this.closeScanSetupMenu(false);
        if (this.LU_UI.resultOpen) this.closeResultMenu();
        if (Menus.isOpen("grenadeHistory")) grenadeHistoryService.closeGrenadeHistoryMenu();
    }
}

/**
 * Progress bar fill that eases toward its target instead of jumping. Panorama can't set a width from the script, so
 * the fill is a CSS class P0..P100 (1% steps, see css section 7f) and the css `transition` blends the steps.
 * Call `advance` once per tick: the fill moves at least REPLAY_BAR_MIN_STEP % per tick and eases out near the target.
 */
class SmoothBar {
    private shown = 0;      // fill in percent (fractional)
    private cssStep = 0;    // P-class currently set on the panel

    constructor(private readonly panelId: string) {}

    get percent(): number { return Math.round(this.shown); }

    reset(layout: HudLayout | null) {
        this.shown = 0;
        if (layout) this.applyStep(layout, 0);
    }

    /** Moves the fill toward `target` (0..100). Returns true once the fill has reached it. */
    advance(layout: HudLayout, target: number): boolean {
        target = Math.max(0, Math.min(REPLAY_BAR_STEPS, target));
        if (this.shown > target) this.shown = target;   // restarted / failed: snap back
        else if (this.shown < target) this.shown = Math.min(target, this.shown + Math.max(REPLAY_BAR_MIN_STEP, (target - this.shown) * REPLAY_BAR_EASE));
        this.applyStep(layout, Math.round(this.shown));
        return this.shown >= target;
    }

    private applyStep(layout: HudLayout, step: number) {
        if (step === this.cssStep) return;
        layout.SetHasClass(this.panelId, `P${this.cssStep}`, false);
        layout.SetHasClass(this.panelId, `P${step}`, true);
        this.cssStep = step;
    }
}

/**
 * Replay export / import (toolbar > REPLAY > EXPORT / IMPORT).
 *
 * EXPORT silences the engine log channels (log_flags ... +donotecho), clears the console and writes every recorded
 * execute into it as `echoln practiceutils --recimport ...` lines, a few per tick. The toolbar closes and only a
 * progress bar is shown meanwhile (pu_replay_export_bar). When the bar is full it vanishes, the instruction panel
 * (pu_replay_export) and the console open so the player can "Save to Log". Closing the menu (RELOAD) restores the
 * log channels and brings the toolbar back.
 * File layout (every line is one console command, max 510 chars):
 *
 *   // This replay was generated by PracticeUtils <version>. ...          (comment line: skipped when it runs)
 *   practiceutils --recimport_start <map> <number of lines that follow, including recimport_end>
 *   practiceutils --recimport p1 start
 *   practiceutils --recimport p1 <data chunk>           (as many as needed)
 *   practiceutils --recimport p1 end <checksum>
 *   practiceutils --recimport p2 start ...
 *   practiceutils --recimport_end
 *
 * IMPORT shows the instruction panel (pu_replay_import) and asks for the file name in the chat ("name" and
 * "name.log" both work). Only once the import has started successfully the panel is swapped for the progress bar
 * (pu_replay_import_bar); when it is finished the menu closes and the toolbar comes back. It runs `exec_async practiceutils/replays/<name>.log` and rebuilds
 * the recordings from the `practiceutils --recimport ...` commands that file triggers (see `handleImportCommand`).
 * While either menu is open the toolbar is hidden; closing the menu (RELOAD) aborts a running import.
 */
class ReplayTransfer {
    exportOpen = false;
    importOpen = false;

    private reopenToolbar = false;
    /** The toolbar button (EXPORT / IMPORT) that is selected when the toolbar comes back. */
    private reopenButton = "pu_btn_exec_export";
    private tickCounter = 0;

    // ---- export state ----
    private exportLines: string[] = [];
    private exportIndex = 0;
    private exportDelayTicks = 0;
    private exportHoldTicks = 0;
    private exportConsoleOpened = false;
    private readonly exportBar = new SmoothBar("pu_rx_fill");

    // ---- import state ----
    private importPhase: "idle" | "awaitName" | "awaitStart" | "loading" | "finishing" = "idle";
    private importFileName = "";
    private importStartDeadline = 0;
    private importLastLineTime = 0;
    private importTotal = 0;
    private importReceived = 0;
    private importPending = new Map<number, string[]>();
    private importDecoded: (Recording | null)[] = [];
    private importHoldTicks = 0;
    private importBarShown = false;     // true while the progress bar panel (not the instruction panel) is visible
    private readonly importBar = new SmoothBar("pu_ri_fill");

    // ========================================================================
    // menus
    // ========================================================================
    openExportMenu() {
        if (!recorder.executeRecordings.some(r => r !== null)) { Feedback.error("No replays to export."); return; }
        if (!Menus.requestOpen("replayExport")) return;

        let lines: string[];
        try {
            lines = this.buildExportLines(recorder.executeRecordings);
        } catch (e) {
            Console.Log(`> Replay export failed: ${e}`);
            Feedback.error("Replay export failed!");
            return;
        }

        this.reopenToolbar = toolbar.hideToolbarForMenu();
        this.reopenButton = "pu_btn_exec_export";
        this.exportOpen = true;
        this.exportLines = lines;
        this.exportIndex = 0;
        this.exportDelayTicks = CONSOLE_CLEAR_DELAY_TICKS;
        this.exportHoldTicks = REPLAY_EXPORT_CONSOLE_HOLD_TICKS;
        this.exportConsoleOpened = false;

        const layout = hudLayouts.getHudLayout();
        this.exportBar.reset(layout);
        if (layout) layout.SetHasClassForPlayer(HOST_SLOT, "pu_replay_export_bar", "Active", true);

        // Silence the engine log channels, then clear the console. update() writes the lines a few per tick; once the
        // progress bar is full it swaps the bar for the instruction panel and opens the console.
        for (const cmd of REPLAY_LOG_QUIET_COMMANDS) Console.ServerCommand(cmd);
        TextUtil.hostCommand("clear");

        hudLayouts.updatePersistentOverlay();
        Sounds.playSound("click");
    }

    openImportMenu() {
        if (!Menus.requestOpen("replayImport")) return;

        this.reopenToolbar = toolbar.hideToolbarForMenu();
        this.reopenButton = "pu_btn_exec_import";
        this.importOpen = true;
        this.resetImportSession();

        const layout = hudLayouts.getHudLayout();
        this.importBar.reset(layout);
        this.importBarShown = false;
        if (layout) {
            layout.SetHasClassForPlayer(HOST_SLOT, "pu_replay_import_bar", "Active", false);
            layout.SetHasClassForPlayer(HOST_SLOT, "pu_replay_import", "Active", true);
        }
        this.refreshImportUi();

        hudLayouts.updatePersistentOverlay();
        Sounds.playSound("click");
    }

    /**
     * Closes whichever menu is open. Closing the import menu aborts the import: later lines of a file that is
     * still being executed are ignored. `quiet` skips the click sound, `reopenToolbar` brings the toolbar back.
     */
    closeMenu(quiet: boolean = false, reopenToolbar: boolean = true) {
        if (!this.exportOpen && !this.importOpen) return;
        const wasExport = this.exportOpen;
        this.exportOpen = false;
        this.importOpen = false;
        this.exportLines = [];
        this.exportIndex = 0;
        this.importPhase = "idle";
        this.importPending.clear();
        this.importDecoded = [];

        const layout = hudLayouts.getHudLayout();
        if (layout) {
            layout.SetHasClassForPlayer(HOST_SLOT, "pu_replay_export_bar", "Active", false);
            layout.SetHasClassForPlayer(HOST_SLOT, "pu_replay_export", "Active", false);
            layout.SetHasClassForPlayer(HOST_SLOT, "pu_replay_import_bar", "Active", false);
            layout.SetHasClassForPlayer(HOST_SLOT, "pu_replay_import", "Active", false);
        }
        this.exportBar.reset(layout);
        this.importBar.reset(layout);
        this.importBarShown = false;
        if (wasExport) for (const cmd of REPLAY_LOG_RESTORE_COMMANDS) Console.ServerCommand(cmd);

        const reopen = this.reopenToolbar;
        this.reopenToolbar = false;
        if (reopen && reopenToolbar) toolbar.reopenToolbarAtButton("cat_execute", this.reopenButton);
        hudLayouts.updatePersistentOverlay();
        if (!quiet) Sounds.playSound("click");
    }

    // ========================================================================
    // per tick
    // ========================================================================
    update(now: number) {
        this.tickCounter++;
        this.updateExport();
        this.updateImport(now);
    }

    private updateExport() {
        if (!this.exportOpen || this.exportConsoleOpened) return;
        if (this.exportDelayTicks > 0) { this.exportDelayTicks--; return; }

        const total = this.exportLines.length;
        const end = Math.min(total, this.exportIndex + MAX_EXPORT_COMMANDS_PER_TICK);
        for (; this.exportIndex < end; this.exportIndex++) {
            // A comment line is quoted: unquoted, the console would take its "//" for a comment and print nothing.
            const line = this.exportLines[this.exportIndex];
            Console.ServerCommand(line.startsWith("//") ? `echoln "${line}"` : `echoln ${line}`);
        }

        const layout = hudLayouts.getHudLayout();
        const barFull = layout ? this.exportBar.advance(layout, 100 * this.exportIndex / Math.max(1, total)) : true;

        // All lines written and the bar is full: show it for a moment, then swap it for the instructions and open the console.
        if (this.exportIndex >= total && barFull && --this.exportHoldTicks <= 0) {
            this.exportConsoleOpened = true;
            if (layout) {
                layout.SetHasClassForPlayer(HOST_SLOT, "pu_replay_export_bar", "Active", false);
                layout.SetHasClassForPlayer(HOST_SLOT, "pu_replay_export", "Active", true);
            }
            TextUtil.hostCommand("showconsole");
        }
    }

    private updateImport(now: number) {
        if (!this.importOpen) return;
        if (this.importPhase === "awaitStart" && this.tickCounter >= this.importStartDeadline) {
            this.failImport(`${this.importFileLabel()} not found!`);
            return;
        }
        if (this.importPhase === "loading" && now - this.importLastLineTime > REPLAY_IMPORT_STALL_SECONDS) {
            this.failImport(`${this.importFileLabel()} is incomplete!`);
            return;
        }
        // Every tick: the bar eases toward the real progress between the (bursty) lines of the exec'd file.
        const barFull = this.refreshImportUi();
        if (this.importPhase === "finishing" && barFull && --this.importHoldTicks <= 0) this.closeMenu(true);
    }

    // ========================================================================
    // export
    // ========================================================================
    /** Splits the encoded text into console-sized chunks. */
    private static splitChunks(data: string): string[] {
        const chunks: string[] = [];
        for (let i = 0; i < data.length; i += REPLAY_EXPORT_CHUNK_CHARS) chunks.push(data.substring(i, i + REPLAY_EXPORT_CHUNK_CHARS));
        // A tiny last chunk could be mistaken for the `start` / `end` keyword on import: merge it into the previous one.
        if (chunks.length > 1 && chunks[chunks.length - 1].length < 8) {
            const tail = chunks.pop()!;
            chunks[chunks.length - 1] += tail;
        }
        return chunks;
    }

    private buildExportLines(recs: (Recording | null)[]): string[] {
        const body: string[] = [];
        recs.forEach((rec, i) => {
            if (!rec) return;
            const tag = `p${i + 1}`;
            const data = RecordingCodec.encode(rec);
            body.push(`practiceutils --recimport ${tag} start`);
            for (const chunk of ReplayTransfer.splitChunks(data)) body.push(`practiceutils --recimport ${tag} ${chunk}`);
            body.push(`practiceutils --recimport ${tag} end ${RecordingCodec.checksum(data)}`);
        });
        body.push(`practiceutils --recimport_end`);

        const lines = [
            ...generatedFileComment("This replay", "Import it with REPLAY > IMPORT."),
            `practiceutils --recimport_start ${Instance.GetMapName()} ${body.length}`,
            ...body,
        ];
        for (const line of lines) {
            if (`echoln ${line}`.length > MAX_CONSOLE_COMMAND_LENGTH) throw new Error("console line too long");
        }
        return lines;
    }

    // ========================================================================
    // import
    // ========================================================================
    private resetImportSession() {
        this.importPhase = this.importOpen ? "awaitName" : "idle";
        this.importFileName = "";
        this.importTotal = 0;
        this.importReceived = 0;
        this.importPending.clear();
        this.importDecoded = [];
    }

    /** `Replay File "name.log"` for the import error messages. */
    private importFileLabel(): string {
        return `Replay File "${this.importFileName}.log"`;
    }

    private failImport(message: string) {
        Feedback.error(message);
        this.resetImportSession();
        this.refreshImportUi();
    }

    private static sanitizeFileName(text: string): string | null {
        let name = text.trim();
        if (name.length >= 2 && name.startsWith("\"") && name.endsWith("\"")) name = name.slice(1, -1).trim();
        name = name.replace(/\.log$/i, "").trim();   // "myreplay" and "myreplay.log" are the same file
        // The name ends up in a quoted console command: allow plain file name characters and spaces only (no paths, `;` or quotes).
        if (!/^[A-Za-z0-9_.\- ]{1,100}$/.test(name) || name.includes("..")) return null;
        return name;
    }

    /** Chat hook: while the import menu waits for a file name, the host's next chat message is that name. */
    onChat(player: CSPlayerController | undefined, text: string) {
        if (!this.importOpen || this.importPhase !== "awaitName") return;
        const hostPawn = playersService.getHostPawn();
        const host = hostPawn ? hostPawn.GetPlayerController() : null;
        if (!player || !playersService.isValidEnt(host) || player.GetPlayerSlot() !== host.GetPlayerSlot()) return;

        const name = ReplayTransfer.sanitizeFileName(text);
        if (!name) { Feedback.error("Invalid file name!"); return; }

        this.importFileName = name;
        this.importPhase = "awaitStart";
        this.importStartDeadline = this.tickCounter + REPLAY_IMPORT_START_TIMEOUT_TICKS;
        this.refreshImportUi();
        Console.ServerCommand(`exec_async "${REPLAY_DIR}/${name}.log"`);
    }

    /**
     * `practiceutils --recimport...` lines coming out of the exec'd file. Returns false if `argStr` is not a
     * replay import line (the caller then treats it as the normal `practiceutils` help command).
     */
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

        // Anything else only counts while an import is running. After an abort / failure the rest of the file
        // keeps arriving for a moment; those lines are dropped here.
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
            // The map name comes out of the file and ends up in a console command (HUD hint): keep plain characters only.
            const fileMap = (args[1] ?? "").replace(/[^A-Za-z0-9_.\-]/g, "").substring(0, 64) || "another map";
            this.failImport(`${this.importFileLabel()} is for ${fileMap}!`);
            return;
        }

        const total = parseInt(args[2] ?? "", 10);
        if (isNaN(total) || total < 1 || total > REPLAY_MAX_IMPORT_LINES) throw new Error("bad line count");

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
            if (RecordingCodec.checksum(data) !== args[3]) throw new Error(`p${slot} checksum mismatch`);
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

        recorder.importRecordings(this.importDecoded);
        Feedback.success(`> Replay imported (${count} recording${count === 1 ? "" : "s"}).`);

        // Let the bar run up to 100% before the menu closes (updateImport closes it).
        this.importPhase = "finishing";
        this.importHoldTicks = REPLAY_IMPORT_FINISH_HOLD_TICKS;
    }

    // ---- import UI ----
    /**
     * Shows the instruction panel until the import has started, then only the progress bar (and the instruction
     * panel again if the import fails). Advances the bar. Returns true once the bar has reached its target.
     */
    private refreshImportUi(): boolean {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return true;

        const wantBar = this.importPhase === "loading" || this.importPhase === "finishing";
        if (wantBar !== this.importBarShown) {
            this.importBarShown = wantBar;
            layout.SetHasClassForPlayer(HOST_SLOT, "pu_replay_import_bar", "Active", wantBar);
            layout.SetHasClassForPlayer(HOST_SLOT, "pu_replay_import", "Active", !wantBar);
        }

        let target = 0;
        if (this.importPhase === "loading") target = 100 * this.importReceived / Math.max(1, this.importTotal);
        else if (this.importPhase === "finishing") target = 100;
        const barFull = this.importBar.advance(layout, target);

        if (!wantBar) {
            const text = this.importPhase === "awaitStart" ? `Looking for  ${this.importFileName}.log ...` : "Waiting for the file name...";
            hudLayouts.setCachedText(layout, "pu_replay_import", "ri_status", text);
        }
        return barFull;
    }
}

/** The practice toolbar: categories, selection, buttons and actions. */
class Toolbar {
    zoomState = false;

    hideToolbarForMenu() {
        if (!this.PU_STATE.toolbarOpen) return false;
        this.PU_STATE.toolbarOpen = false;
        hudLayouts.setHostHudClass("pu_toolbar", "Hidden", true);
        return true;
    }

    /**
     * Opens the toolbar with button `subIdx` of category `catIdx` selected (a menu that replaced it closes). The focus goes to the
     * button row, unless the category has no buttons (TEAM, weapon menu, settings): then it stays on the category row.
     */
    reopenToolbarAtCategory(catIdx: number, subIdx: number = 0) {
        this.reopenToolbarWith({ category: catIdx, sub: subIdx, focus: "sub" });
    }

    /** Where the toolbar stands right now (category, button and focus row), to bring it back like that later (`reopenToolbarWith`). */
    selectionSnapshot(): ToolbarSelection {
        return { category: this.PU_STATE.selectedCategoryIndex, sub: this.PU_STATE.selectedSubIndex, focus: this.PU_STATE.focus };
    }

    /** Opens the toolbar on this selection. A focus on the button row of a category without buttons goes to the category row. */
    reopenToolbarWith(selection: ToolbarSelection) {
        const hasButtons = (PU_TOOLBAR_CATEGORIES[selection.category]?.buttons.length ?? 0) > 0;
        this.PU_STATE.toolbarOpen = true;
        this.PU_STATE.selectedCategoryIndex = selection.category;
        this.PU_STATE.selectedSubIndex = selection.sub;
        this.PU_STATE.focus = selection.focus === "sub" && hasButtons ? "sub" : "category";
        this.showToolbar();
        hudLayouts.updatePersistentOverlay();
    }

    private static categoryIndex(categoryId: string): number {
        return Math.max(0, PU_TOOLBAR_CATEGORIES.findIndex(c => c.id === categoryId));
    }

    private static buttonIndex(categoryId: string, buttonId: string): number {
        return Math.max(0, PU_TOOLBAR_CATEGORIES.find(c => c.id === categoryId)?.buttons.indexOf(buttonId) ?? 0);
    }

    /** Opens the toolbar with this button selected. */
    reopenToolbarAtButton(categoryId: string, buttonId: string) {
        this.reopenToolbarAtCategory(Toolbar.categoryIndex(categoryId), Toolbar.buttonIndex(categoryId, buttonId));
    }

    reopenToolbarAtLineup(subIdx: number) { this.reopenToolbarAtCategory(Toolbar.categoryIndex("cat_lineup"), subIdx); }

    reopenToolbarAtRethrow(subIdx: number) { this.reopenToolbarAtCategory(Toolbar.categoryIndex("cat_rethrow"), subIdx); }

    reopenToolbarAtExecute(subIdx: number) { this.reopenToolbarAtCategory(Toolbar.categoryIndex("cat_execute"), subIdx); }

    /** Shows the toolbar again exactly as it was left (category, button and focus row), after a menu that hid it closes. */
    restoreToolbar() {
        this.PU_STATE.toolbarOpen = true;
        this.showToolbar();
        hudLayouts.updatePersistentOverlay();
    }

    /** Brings every toolbar label up to date and shows the toolbar panel. */
    private showToolbar() {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        settings.updateSettingsLayout();
        this.updateDynamicToolbarStates();
        this.updateToolbarSelection();
        recorder.updateExecuteUI();
        layout.SetHasClassForPlayer(HOST_SLOT, "pu_toolbar", "Hidden", false);
    }

    PU_STATE: ToolbarState = {
        settingsOpen: false, toolbarOpen: false, focus: "category",
        selectedCategoryIndex: 0, selectedSubIndex: 0, categorySubIndices: {},
    };

    // HUD UI: TOOLBAR
    updateDynamicToolbarStates() {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        hudLayouts.setCachedText(layout, "pu_btn_zoom", "zoom_value_tb", TextUtil.boolText(this.zoomState));
        const target = TeamSwitcher.otherTeam(playersService.getHostPawn()?.GetTeamNumber());
        hudLayouts.setCachedText(layout, "cat_team", "team_target", target === TEAM_T ? "T" : "CT");
        hudLayouts.setCachedText(layout, "pu_group_team", "team_hint", target === TEAM_T ? "Switch to Terrorist" : "Switch to Counter-Terrorist");
        const pawn = playersService.getHostPawn();
        hudLayouts.setCachedText(layout, "pu_btn_noclip", "noclip_value_tb", TextUtil.boolText(!!(pawn && pawn.IsNoclipping())));
        hudLayouts.setCachedText(layout, "pu_btn_c4_dmg_tb", "c4_dmg_value_tb", ["OFF", "A", "B"][cvars.c4DmgMode]);
        hudLayouts.setCachedText(layout, "pu_btn_impact_tb", "impact_value_tb", TextUtil.boolText(cvars.impactEnabled()));
        hudLayouts.setCachedText(layout, "pu_btn_bot_mimic_tb", "bot_mimic_value_tb", TextUtil.boolText(cvars.botMimicOn()));
        hudLayouts.setCachedText(layout, "pu_btn_mimic_yaw_tb", "mimic_yaw_value_tb", String(Math.round(cvars.mimicYawOffset() * 100) / 100));
    }

    updateToolbarSelection() {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        layout.SetHasClass("pu_row_categories",    "Focused", this.PU_STATE.focus === "category");
        layout.SetHasClass("pu_row_subcategories", "Focused", this.PU_STATE.focus === "sub");
        PU_TOOLBAR_CATEGORIES.forEach((cat, i) => layout.SetHasClass(cat.id, "Selected", i === this.PU_STATE.selectedCategoryIndex));
        PU_TOOLBAR_CATEGORIES.forEach((cat, catIdx) => {
            const isCurrent = catIdx === this.PU_STATE.selectedCategoryIndex;
            layout.SetHasClass(cat.group, "Hidden", !isCurrent);
            cat.buttons.forEach((btnId, i) => layout.SetHasClass(btnId, "Selected", isCurrent && i === this.PU_STATE.selectedSubIndex));
        });
        const cat = PU_TOOLBAR_CATEGORIES[this.PU_STATE.selectedCategoryIndex];
        const selectedId = this.PU_STATE.focus === "sub" && cat.buttons.length > 0 ? cat.buttons[this.PU_STATE.selectedSubIndex] : cat.id;
        // Not while the weapon menu is open: the window reaches down to where the line is.
        const help = SETTINGS.toolbar_help.value && !weapons.isWeaponMenuOpen(HOST_SLOT) ? TOOLBAR_HELP[selectedId] ?? "" : "";
        hudLayouts.setCachedText(layout, "pu_toolbar_help", "toolbar_help", help);
        hudLayouts.setCachedClass(layout, "pu_toolbar_help", "Hidden", help === "");
    }

    private navigateOpenMenu(dir: number): boolean {
        if (Menus.isOpen("lineupTarget"))    { lineupMenus.targetMenuNavigate(dir);     return true; }
        if (Menus.isOpen("lineupScanSetup")) { lineupMenus.scanSetupMenuNavigate(dir); return true; }
        if (Menus.isOpen("lineupResult"))    { lineupMenus.resultMenuNavigate(dir);     return true; }
        if (Menus.isOpen("grenadeHistory")) {
            grenadeHistoryService.grenadeHistoryNavigate(dir);
            return true;
        }
        if (Menus.isOpen("grenadeVisuals")) { grenadeVisuals.navigate(dir); return true; }
        if (Menus.isOpen("replayManage"))   { replayManager.navigate(dir); return true; }
        if (Menus.isOpen("positionManage")) { positionManager.navigate(dir); return true; }
        if (Menus.isOpen("csafapExport"))   { csafap.navigate(dir); return true; }
        return false;
    }

    moveToolbarSelection(dir: number) {
        if (Menus.isOpen("teleport")) { teleportMenu.moveTeleportSelection(dir); return; }
        if (this.navigateOpenMenu(dir)) return;
        if (!Menus.isOpen("toolbar") || Menus.isOpen("settings")) return;
        if (this.PU_STATE.focus === "category") {
            this.PU_STATE.categorySubIndices[this.PU_STATE.selectedCategoryIndex] = this.PU_STATE.selectedSubIndex;
            this.PU_STATE.selectedCategoryIndex = MathUtil.cycleIndex(this.PU_STATE.selectedCategoryIndex, dir, PU_TOOLBAR_CATEGORIES.length);
            this.PU_STATE.selectedSubIndex = this.PU_STATE.categorySubIndices[this.PU_STATE.selectedCategoryIndex] || 0;
        } else {
            const cat = PU_TOOLBAR_CATEGORIES[this.PU_STATE.selectedCategoryIndex];
            if (cat && cat.buttons.length > 0) {
                this.PU_STATE.selectedSubIndex = MathUtil.cycleIndex(this.PU_STATE.selectedSubIndex, dir, cat.buttons.length);
            }
        }
        this.updateToolbarSelection();
        Sounds.playSound("click");
    }

    activateToolbarSelection() {
        if (Menus.isOpen("teleport")) { teleportMenu.activateTeleportSelection(); return; }
        if (Menus.isBlocked("toolbarInput")) return;
        if (!Menus.isOpen("toolbar") || Menus.isOpen("settings")) return;
        if (this.PU_STATE.focus === "category") {
            const cat = PU_TOOLBAR_CATEGORIES[this.PU_STATE.selectedCategoryIndex];
            if (!cat) return;
            hudLayouts.flashHudElement(cat.id, BUTTON_FLASH_TICKS);
            if (cat.id === "cat_team") {
                const host = playersService.getHostPawn()?.GetPlayerController();
                if (playersService.isValidEnt(host)) teamSwitcher.switchTeam(host); else Feedback.error("Can't switch team: join a team first.");
                return;
            }
            if (cat.id === "cat_weaponmenu") { weapons.openWeaponMenu(); return; }
            if (cat.id === "cat_settings")    { settings.openSettingsMenu(); return; }
            this.PU_STATE.focus = "sub";
            this.updateToolbarSelection();
            Sounds.playSound("click");
        } else {
            const cat = PU_TOOLBAR_CATEGORIES[this.PU_STATE.selectedCategoryIndex];
            if (cat && cat.buttons.length > 0) {
                const btnId = cat.buttons[this.PU_STATE.selectedSubIndex];
                hudLayouts.flashHudElement(btnId, BUTTON_FLASH_TICKS);
                this.handleToolbarAction(btnId);
            }
        }
    }

    toggleToolbarFocus() {
        if (!this.PU_STATE.toolbarOpen) return;
        this.PU_STATE.focus = this.PU_STATE.focus === "category" ? "sub" : "category";
        this.updateToolbarSelection();
        Sounds.playSound("click");
    }

    openToolbar() {
        if (!Menus.requestOpen("toolbar")) return;
        this.PU_STATE.toolbarOpen = true;
        if (!hudLayouts.getHudLayout()) return;
        this.showToolbar();
        hudLayouts.updatePersistentOverlay();
        Sounds.playSound("click");
    }

    closeToolbar() {
        recorder.finishActiveRecording();
        this.PU_STATE.toolbarOpen = false;
        if (!hudLayouts.getHudLayout()) return;
        hudLayouts.setHostHudClass("pu_toolbar", "Hidden", true);
        hudLayouts.updatePersistentOverlay();
        Sounds.playSound("click");
    }

    toggleToolbar() {
        if (Menus.isOpen("settings") || Menus.isOpen("weaponMenu")) return;
        if (Menus.isAnyOpen("replay")) { replayTransfer.closeMenu(); return; }
        if (Menus.isActive("recording")) return;
        if (Menus.isOpen("teleport")) { teleportMenu.closeTeleportMenu(teleportMenu.TP_STATE.reopenToolbar); return; }
        if (Menus.isAnyOpen("lineup")) return;
        if (Menus.isOpen("grenadeHistory")) { grenadeHistoryService.closeGrenadeHistoryMenu(); return; }
        if (Menus.isOpen("grenadeVisuals")) { grenadeVisuals.closeMenu(); return; }
        if (Menus.isOpen("replayManage")) { replayManager.closeMenu(); return; }
        if (Menus.isOpen("positionManage")) { positionManager.closeMenu(); return; }
        if (Menus.isOpen("csafapExport")) { csafap.closeMenu(); return; }
        if (Menus.isOpen("toolbar")) this.closeToolbar(); else this.openToolbar();
    }

    private handleToolbarAction(buttonId: string) {
        const cmd = TOOLBAR_COMMAND_BUTTONS.get(buttonId);
        if (cmd) { commands.invokeCommand(cmd[0], cmd[1]); return; }
        const action = TOOLBAR_ACTION_BUTTONS.get(buttonId);
        if (action) { action(playersService.getHostPawn()); return; }
        const m = /^pu_toggle_(.+)_tb$/.exec(buttonId);
        if (m && (PU_TOOLBAR_TOGGLES as readonly string[]).includes(m[1])) settings.handleToggleSetting(m[1]);
    }
}

/**
 * A menu that takes the toolbar's place while it is open (GRENADE VISUALS, REPLAY > MANAGE, POS UTIL > MANAGE, RETHROW > EXPORT
 * TO CSAFAP). Opening hides
 * the toolbar; closing brings it back on the button that opened the menu. [RELOAD] closes, [USE] and [INSPECT] are the menu's.
 */
abstract class ToolbarSubmenu {
    open = false;
    private reopenToolbar = false;

    constructor(private readonly menuId: MenuId, private readonly panelId: string,
                private readonly returnTo: { category: string, button: string }) {}

    /** Asked before the menu opens: false keeps it closed (and says why). */
    protected canOpen(): boolean { return true; }
    /** Sets the rows up, after `open` is set and before the panel shows. */
    protected abstract onOpen(): void;
    /** Undoes what the menu changed while it was open, as it closes (`open` is false already, the panel still shows). */
    protected onClose(): void {}

    openMenu() {
        if (this.open || !this.canOpen() || !Menus.requestOpen(this.menuId)) return;
        this.reopenToolbar = toolbar.hideToolbarForMenu();
        this.open = true;
        this.onOpen();
        hudLayouts.setMenuPanel(this.panelId, true);
    }

    /** `reopenToolbar` false: closing everything (the toolbar stays hidden). */
    closeMenu(reopenToolbar: boolean = true) {
        if (!this.open) return;
        this.open = false;
        this.onClose();
        hudLayouts.setMenuPanel(this.panelId, false, {
            reopen: () => { if (reopenToolbar && this.reopenToolbar) toolbar.reopenToolbarAtButton(this.returnTo.category, this.returnTo.button); },
        });
    }

    toggleMenu() { if (this.open) this.closeMenu(); else this.openMenu(); }

    /** [RELOAD] closes, [USE] / [INSPECT] run `onUse` / `onInspect`; a handled key also closes the buy menu it opened. */
    protected handleKeys(pawn: CSPlayerPawn, onUse: () => void, onInspect?: () => void) {
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) this.closeMenu();
        else if (pawn.WasInputJustPressed(CSInputs.USE)) onUse();
        else if (onInspect && pawn.WasInputJustPressed(CSInputs.LOOK_AT_WEAPON)) onInspect();
        else return;
        playersService.closeBuyMenuForPawn(pawn);
    }
}

/** The GRENADE VISUALS submenu: replaces the toolbar with one row of three toggles (opened by the GRENADES button of the VISUALS tab). */
class GrenadeVisualsMenu extends ToolbarSubmenu {
    private static readonly BUTTONS = [
        { id: "pu_toggle_pip_preview_tb",   setting: "pip_preview" },
        { id: "pu_toggle_grenade_trails_tb", setting: "grenade_trails" },
        { id: "pu_toggle_follow_nades_tb",  setting: "follow_nades" },
    ] as const;

    private index = 0;

    constructor() { super("grenadeVisuals", "pu_grenade_visuals", { category: "cat_visuals", button: "pu_btn_grenades" }); }

    protected onOpen() {
        this.index = 0;
        settings.updateSettingsLayout();
        this.updateSelection();
    }

    navigate(dir: number) {
        this.index = MathUtil.cycleIndex(this.index, dir, GrenadeVisualsMenu.BUTTONS.length);
        this.updateSelection();
        Sounds.playSound("click");
    }

    /** [RELOAD] returns, [USE] switches the selected toggle. */
    input(pawn: CSPlayerPawn) {
        this.handleKeys(pawn, () => {
            const button = GrenadeVisualsMenu.BUTTONS[this.index];
            hudLayouts.flashHudElement(button.id, BUTTON_FLASH_TICKS);
            settings.handleToggleSetting(button.setting);
        });
    }

    private updateSelection() {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        GrenadeVisualsMenu.BUTTONS.forEach((button, i) => layout.SetHasClass(button.id, "Selected", i === this.index));
    }
}

/**
 * The replay MANAGE menu (toolbar > REPLAY > MANAGE): replaces the toolbar with one row per recorded player (P1..P10; the rows
 * of empty slots are hidden). menu_left / menu_right select a row, [USE] switches it on / off, [INSPECT] deletes it (the
 * players after it move up), [RELOAD] returns to the toolbar. Each row has the player's timeline (`showTimeline`): a line as long
 * as the recording with a mark where each grenade was thrown. While the menu is open the paths are drawn with debug lines, with a triangle and view arrow on the start (like a
 * saved position in POS UTIL > MANAGE) and a smaller one on every spot a grenade was thrown from, pointing the way it was
 * thrown, each in the colour of its row (MANAGE_ROW_COLORS): the selected player's opaque (also when it is
 * inactive), every other active player's mostly see-through. A replay that runs meanwhile keeps its line-up: the changes
 * count from its next start (or loop restart).
 */
class ReplayManageMenu extends ToolbarSubmenu {
    /** How far (units) the simplified path may leave the recorded one: a straight walk becomes one line. */
    private static readonly PATH_TOLERANCE = 2;
    /** Recorded points closer together than this are merged before the path is simplified. */
    private static readonly PATH_MIN_STEP = 4;
    /** Faster than this between two frames (units/s) is a teleport: the path is not drawn across it. */
    private static readonly PATH_MAX_SPEED = 3500;

    /** The selected row: its slot index (P1 = 0). */
    private slot = 0;
    /** Recordings do not change once finished: each path is worked out once. */
    private paths = new WeakMap<Recording, RecordingPath>();

    constructor() { super("replayManage", "pu_replay_manage", { category: "cat_execute", button: "pu_btn_exec_manage" }); }

    protected canOpen() {
        if (!recorder.hasRecordings()) { Feedback.error("No recordings to manage."); return false; }
        return true;
    }

    protected onOpen() {
        this.slot = this.filledSlots()[0] ?? 0;
        this.refresh();
    }

    private filledSlots(): number[] {
        const slots: number[] = [];
        recorder.executeRecordings.forEach((rec, i) => { if (rec) slots.push(i); });
        return slots;
    }

    /** menu_left: the row above, menu_right: the row below (wrapping around). */
    navigate(dir: number) {
        const slots = this.filledSlots();
        if (slots.length <= 1) return;
        const pos = Math.max(0, slots.indexOf(this.slot));
        this.slot = slots[MathUtil.cycleIndex(pos, dir, slots.length)];
        this.refresh();
        Sounds.playSound("click");
    }

    /** [RELOAD] returns, [USE] switches the selected player on / off, [INSPECT] deletes it. */
    input(pawn: CSPlayerPawn) {
        this.handleKeys(pawn, () => this.toggleSelected(), () => this.deleteSelected());
    }

    private toggleSelected() {
        const rec = recorder.executeRecordings[this.slot];
        if (!rec) return;
        const active = !recorder.isRecordingActive(rec);
        const later = recorder.isReplayRunning() ? " (from the next start of the replay)" : "";
        Feedback.click(`> P${this.slot + 1} is ${active ? "ACTIVE" : "INACTIVE"}${later}.`);
        recorder.setRecordingActive(rec, active);   // refreshes the rows
        hudLayouts.flashHudElement(`pu_rm_row_${this.slot}`, BUTTON_FLASH_TICKS);
    }

    private deleteSelected() {
        recorder.deleteRecording(this.slot);   // refreshes the rows (and closes the menu after the last one)
    }

    /** Brings the rows up to date. Called by `recorder.updateExecuteUI` while the menu is open; closes it once nothing is left. */
    refresh() {
        const slots = this.filledSlots();
        if (slots.length === 0) { this.closeMenu(); return; }
        // After a delete the next player has moved into the selected row; after the last one the row above is selected.
        if (!slots.includes(this.slot)) this.slot = slots.filter(s => s < this.slot).pop() ?? slots[0];

        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        let active = 0;
        for (let i = 0; i < MAX_EXECUTE_SLOTS; i++) {
            const rec = recorder.executeRecordings[i];
            const rowId = `pu_rm_row_${i}`;
            hudLayouts.setCachedClass(layout, rowId, "Hidden", !rec);
            hudLayouts.setCachedClass(layout, `pu_rm_bg_${i}`, "Hidden", !rec);
            if (!rec) continue;
            const on = recorder.isRecordingActive(rec);
            if (on) active++;
            hudLayouts.setCachedClass(layout, rowId, "Focused", i === this.slot);
            hudLayouts.setCachedClass(layout, rowId, "Inactive", !on);
            hudLayouts.setCachedOneOf(layout, rowId, "team", playersService.teamClass(rec.team));
            hudLayouts.setCachedText(layout, rowId, `rm_team_${i}`, playersService.teamLabel(rec.team));
            hudLayouts.setCachedText(layout, rowId, `rm_len_${i}`, TextUtil.formatClock(rec.duration));
            hudLayouts.setCachedText(layout, rowId, `rm_status_${i}`, on ? "ON" : "OFF");
        }
        this.showTimeline(layout, recorder.executeRecordings);
        const info = recorder.isReplayRunning() ? "APPLIES ON NEXT START" : `${TextUtil.ofTotal(active, slots.length)} ACTIVE`;
        hudLayouts.setCachedText(layout, "pu_replay_manage", "rm_topinfo", `MANAGE REPLAY  ·  ${info}`);
    }

    /**
     * The TIMELINE column: its full width is MANAGE_TIMELINE_INTERVALS steps of whole seconds, the fewest that hold the
     * longest recording (2:07 -> 4 x 0:32 = 2:08), with a tick in the header at every step. Each row's span is as long as its recording; its first
     * MANAGE_TIMELINE_MARKS grenades get a mark at the time they were thrown, tinted like their trail.
     */
    private showTimeline(layout: HudLayout, recs: readonly (Recording | null | undefined)[]) {
        const longest = Math.max(...recs.map(rec => rec?.duration ?? 0));
        const step = Math.max(1, Math.ceil(longest / MANAGE_TIMELINE_INTERVALS));
        const full = step * MANAGE_TIMELINE_INTERVALS;
        const pct = (t: number) => `P${Math.round(MathUtil.clamp(t / full, 0, 1) * 100)}`;
        for (let k = 0; k <= MANAGE_TIMELINE_INTERVALS; k++) hudLayouts.setCachedText(layout, "pu_rm_ticks", `rm_tick_${k}`, TextUtil.formatClock(k * step));
        recs.forEach((rec, i) => {
            if (!rec) return;
            hudLayouts.setCachedOneOf(layout, `pu_rm_span_${i}`, "pct", pct(rec.duration));
            for (let j = 0; j < MANAGE_TIMELINE_MARKS; j++) {
                const id = `pu_rm_mark_${i}_${j}`;
                const grenade = rec.grenades[j];
                const def = grenade ? GrenadeCatalog.grenadeDefByType(grenade.type) : undefined;
                hudLayouts.setCachedClass(layout, id, "Hidden", !def);
                if (!grenade || !def) continue;
                hudLayouts.setCachedOneOf(layout, id, "pct", pct(grenade.time));
                hudLayouts.setCachedOneOf(layout, id, "nade", GrenadeCatalog.cssClass(def.key));
            }
        });
    }

    /**
     * Every tick while the menu is open: the other active players' paths see-through (MANAGE_OTHER_ALPHA), then the selected
     * player's opaque, drawn last so it lies on top where paths cross.
     */
    drawPaths() {
        if (!this.open) return;
        recorder.executeRecordings.forEach((rec, i) => {
            if (!rec || i === this.slot || !recorder.isRecordingActive(rec)) return;
            this.drawPath(this.pathOf(rec), MANAGE_ROW_COLORS[i], MANAGE_OTHER_ALPHA, MANAGE_SEE_THROUGH_LINE_SECONDS);
        });
        const selected = recorder.executeRecordings[this.slot];
        if (selected) this.drawPath(this.pathOf(selected), MANAGE_ROW_COLORS[this.slot], 255, DebugDraw.TICK_LINE_SECONDS);
    }

    private drawPath(path: RecordingPath, [r, g, b]: readonly [number, number, number], alpha: number, duration: number) {
        for (const run of path.runs) {
            for (let j = 0; j < run.length - 1; j++) DebugDraw.drawLine(run[j], run[j + 1], r, g, b, duration, alpha);
        }
        // The start like a saved position (POS UTIL > MANAGE), each throw spot smaller; both point the way the player looked.
        const start = path.start;
        if (start) DebugDraw.drawViewTriangle(start.pos, start.yaw, MANAGE_MARK_RADIUS, MANAGE_MARK_ARROW, MANAGE_MARK_ARROW_HEAD, r, g, b, duration, alpha);
        for (const spot of path.throws) {
            DebugDraw.drawViewTriangle(spot.pos, spot.yaw, MANAGE_THROW_RADIUS, MANAGE_THROW_ARROW, MANAGE_THROW_ARROW_HEAD, r, g, b, duration, alpha);
        }
    }

    private pathOf(rec: Recording): RecordingPath {
        let path = this.paths.get(rec);
        if (!path) this.paths.set(rec, path = ReplayManageMenu.buildPath(rec));
        return path;
    }

    /**
     * The recorded feet positions (lifted a little, so the floor does not swallow them), split where the player was teleported,
     * thinned out and simplified; plus the start and the throw spots with the way the player looked there.
     */
    private static buildPath(rec: Recording): RecordingPath {
        const M = ReplayManageMenu;
        const lift = (f: RecordingFrame): Vec3 => ({ x: f.x, y: f.y, z: f.z + MANAGE_PATH_LIFT });
        const mark = (f: RecordingFrame): PathMark => ({ pos: lift(f), yaw: f.yaw });
        const runs: Vec3[][] = [];
        let run: Vec3[] = [];
        const endRun = () => { if (run.length > 1) runs.push(M.simplify(run, M.PATH_TOLERANCE)); run = []; };
        let prev: RecordingFrame | null = null;
        for (const f of rec.frames) {
            if (prev) {
                const dt = Math.max(f.t - prev.t, 1 / 64);
                const dist = Math.hypot(f.x - prev.x, f.y - prev.y, f.z - prev.z);
                if (dist > M.PATH_MAX_SPEED * dt + 64) endRun();
            }
            const p = lift(f);
            const last = run[run.length - 1];
            if (!last || Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) >= M.PATH_MIN_STEP) run.push(p);
            prev = f;
        }
        // The last recorded spot always ends the path.
        const lastFrame = rec.frames[rec.frames.length - 1];
        if (lastFrame && run.length > 0) {
            const end = lift(lastFrame), tail = run[run.length - 1];
            if (end.x !== tail.x || end.y !== tail.y || end.z !== tail.z) run.push(end);
        }
        endRun();

        const throws: PathMark[] = [];
        for (const g of rec.grenades) {
            const f = M.frameAt(rec.frames, g.time);
            if (f) throws.push(mark(f));
        }
        return { runs, start: rec.frames.length > 0 ? mark(rec.frames[0]) : null, throws };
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
 * The position MANAGE menu (toolbar > POS UTIL > MANAGE): replaces the toolbar with one row per saved position of this map
 * (Position 1 = the newest, as for LOAD POS and the position triangles). Each row: a number badge in the row's colour, the
 * team and stance it was saved with, the weapon in hand, X / Y / Z and yaw / pitch. menu_left / menu_right select a row,
 * [USE] teleports the host there exactly like LOAD POS (saved view angle, saved weapon taken out), [INSPECT] deletes it (the
 * positions after it move up), [RELOAD] returns to the toolbar. While it is open every position is marked in the world with
 * a triangle around its position triangle and an arrow in its view direction, in the row's colour: the selected one opaque,
 * the others see-through (like the paths in the REPLAY MANAGE menu).
 */
class PositionManageMenu extends ToolbarSubmenu {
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

    constructor() { super("positionManage", "pu_pos_manage", { category: "cat_pos", button: "pu_btn_pos_manage" }); }

    protected canOpen() {
        if (positions.getHistory().length === 0) { Feedback.error("No saved positions on this map."); return false; }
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
        const layout = hudLayouts.getHudLayout();
        if (layout) hudLayouts.setCachedClass(layout, "pu_btn_pos_manage", "Unavailable", positions.getHistory().length === 0);
    }

    /** menu_left: the row above, menu_right: the row below (wrapping around). */
    navigate(dir: number) {
        if (this.entries.length <= 1) return;
        this.index = MathUtil.cycleIndex(this.index, dir, this.entries.length);
        this.refresh();
        Sounds.playSound("click");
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
        positions.doTeleport(pawn, entry, false, { duckHint: false, rememberBack: true });
        Sounds.playSound("teleported");
        hudLayouts.flashHudElement(`pu_pm_row_${this.index}`, BUTTON_FLASH_TICKS);
    }

    private deleteSelected() {
        const index = this.index;   // the refresh below may move the selection
        const history = positions.getHistory();
        if (index >= history.length) return;
        history.splice(index, 1);
        const moved = history.length > index ? " The positions after it moved up." : "";
        positions.setHistory(history);   // refreshes the rows (and closes the menu after the last one)
        markers.syncPosTriangles();
        Feedback.report(`> Deleted position ${index + 1}.${moved}`, "cleared_position");
    }

    /** Brings the rows up to date; closes the menu once nothing is left. */
    refresh() {
        this.entries = positions.getHistory();
        const count = this.entries.length;
        if (count === 0) { this.closeMenu(); return; }
        // After a delete the next position has moved into the selected row; after the last one the row above is selected.
        if (this.index >= count) this.index = count - 1;

        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        const fmt = PositionManageMenu.formatNumber;
        for (let i = 0; i < MAX_SAVED_POSITIONS; i++) {
            const entry = this.entries[i];
            const rowId = `pu_pm_row_${i}`;
            hudLayouts.setCachedClass(layout, rowId, "Hidden", !entry);
            hudLayouts.setCachedClass(layout, `pu_pm_bg_${i}`, "Hidden", !entry);
            if (!entry) continue;
            hudLayouts.setCachedClass(layout, rowId, "Focused", i === this.index);
            hudLayouts.setCachedClass(layout, rowId, "Crouched", !!entry.ducking);
            hudLayouts.setCachedOneOf(layout, rowId, "team", playersService.teamClass(entry.team));
            hudLayouts.setCachedText(layout, rowId, `pm_team_${i}`, playersService.teamLabel(entry.team));
            const icon = PositionManageMenu.weaponIcon(entry.weapon);
            hudLayouts.setCachedClass(layout, rowId, "HasIcon", icon !== null);
            hudLayouts.setCachedOneOf(layout, `pu_pm_wicon_${i}`, "icon", icon);
            hudLayouts.setCachedText(layout, rowId, `pm_stance_${i}`, entry.ducking ? "CROUCH" : "STAND");
            hudLayouts.setCachedText(layout, rowId, `pm_weapon_${i}`, PositionManageMenu.weaponName(entry.weapon));
            hudLayouts.setCachedText(layout, rowId, `pm_x_${i}`, fmt(entry.x));
            hudLayouts.setCachedText(layout, rowId, `pm_y_${i}`, fmt(entry.y));
            hudLayouts.setCachedText(layout, rowId, `pm_z_${i}`, fmt(entry.z));
            hudLayouts.setCachedText(layout, rowId, `pm_yaw_${i}`, `${fmt(entry.yaw)}°`);
            hudLayouts.setCachedText(layout, rowId, `pm_pitch_${i}`, `${fmt(entry.pitch)}°`);
        }
        hudLayouts.setCachedText(layout, "pu_pos_manage", "pm_topinfo", `MANAGE POSITIONS  ·  ${TextUtil.ofTotal(count, MAX_SAVED_POSITIONS)} SAVED`);
    }

    /** Three decimals, always ("123.400"); no "-0.000". */
    private static formatNumber(n: number): string {
        const rounded = Math.round(n * 1000) / 1000;
        return (rounded === 0 ? 0 : rounded).toFixed(3);
    }

    /** The weapon's icon class (css section 3): every weapon of WEAPON_NAMES and the knives have one; anything else shows its name. */
    private static weaponIcon(weapon: string | null | undefined): string | null {
        if (!weapon) return null;
        return WeaponService.isKnifeName(weapon) || PositionManageMenu.WEAPON_NAMES[weapon] ? TextUtil.weaponIconClass(weapon) : null;
    }

    private static weaponName(weapon: string | null | undefined): string {
        if (!weapon) return "-";
        const known = PositionManageMenu.WEAPON_NAMES[weapon];
        if (known) return known;
        if (weapon.startsWith("weapon_knife") || weapon === "weapon_bayonet") return "KNIFE";
        return weapon.replace(/^weapon_/, "").toUpperCase();
    }

    /** Every tick while the menu is open: the other positions see-through (MANAGE_OTHER_ALPHA), then the selected one opaque, on top. */
    drawMarks() {
        if (!this.open) return;
        this.entries.forEach((entry, i) => {
            if (i !== this.index) PositionManageMenu.drawMark(entry, MANAGE_ROW_COLORS[i], MANAGE_OTHER_ALPHA, MANAGE_SEE_THROUGH_LINE_SECONDS);
        });
        const selected = this.entries[this.index];
        if (selected) PositionManageMenu.drawMark(selected, MANAGE_ROW_COLORS[this.index], 255, DebugDraw.TICK_LINE_SECONDS);
    }

    /**
     * A triangle around the spot's position triangle (same height and direction, sides MANAGE_MARK_GAP units further out),
     * with an arrow on its front corner in the saved view direction.
     */
    private static drawMark(entry: TeleportEntry, [r, g, b]: readonly [number, number, number], alpha: number, duration: number) {
        const center = { x: entry.x, y: entry.y, z: entry.z + MANAGE_MARK_LIFT };
        DebugDraw.drawViewTriangle(center, entry.yaw, MANAGE_MARK_RADIUS, MANAGE_MARK_ARROW, MANAGE_MARK_ARROW_HEAD, r, g, b, duration, alpha);
    }
}

/**
 * The EXPORT TO CSAFAP menu (toolbar > RETHROW > Export to CSAFAP): replaces the toolbar with a checklist for one lineup on
 * csafap, one row per step (CSAFAP_STEPS): the reference throw, the pictures (the script sets each one up, the player takes
 * it with F12) and the positions. menu_left / menu_right select a step, [RELOAD] returns to the toolbar; [USE] and
 * [INSPECT] depend on the step (`hint`). A step that is done selects the next one; a row is done again with [USE] on it and
 * skipped by moving on. The progress stays while the map runs, also with the menu closed; a new reference throw starts the
 * list again. The other steps need a reference throw.
 *
 * REFERENCE THROW: while it is selected the host's next throw is taken, any throw with a line-up (`waitingForThrow`; the menu
 * navigation is off from the pin to the throw, so every bind works). [INSPECT] takes the last one, only if it also is a known
 * throw type (no MOVING / UNKNOWN) and no W / A / S / D throw. A reference taken selects LINE-UP. The line-up:
 *   LINE-UP spot: the first tick of the last stretch the host stood still (on the ground, 0 ± CSAFAP_STILL_SPEED u/s) with
 *     the aim it had at the release, within CSAFAP_LINEUP_SECONDS before the release; with its stance then (a crouched
 *     line-up stays crouched). From there to the release the aim may not change (CSAFAP_AIM_TOLERANCE).
 *   RELEASE HERE: where the host was one tick before the click was let go (−attack / −attack2), with the stance then, in the
 *     air or not. Within CSAFAP_SPOT_TOLERANCE of the line-up spot in the same stance it is not needed: the row is gone.
 * The state history only goes back 15 ticks, so the host's ticks are kept here (`samples`).
 *
 * A picture: [USE] sets it up and starts photo mode at once: the whole HUD hidden (PracticeUtils' and the game's:
 * cl_draw_only_deathnotices keeps the crosshair; the build info in the bottom left corner: r_show_build_info 0, given back as
 * it was when the menu opened), +photomode sent (-photomode when it ends: like +remapmouse, for the player's cfg) and the
 * crosshair CSAFAP_CROSSHAIR (zoomed in: CSAFAP_CROSSHAIR_ZOOM; the host's own, read when the menu opened (CrosshairReader),
 * is set back when photo mode ends; not read completely: the host's stays), for F12. [INSPECT] in photo mode toggles its colour
 * red (CSAFAP_CROSSHAIR_RED) or back; red stays for the next pictures until the script restarts (`redCrosshair`). The RESULT
 * photo mode keeps the crosshair hidden, [INSPECT] does nothing there. screenshot_callback (bound together with the
 * screenshot key) ends it
 * CSAFAP_AFTER_SCREENSHOT later with the success sound: the row is TAKEN and the next row is selected. Without it, photo
 * mode ticks every second and times out after the csafap_photo_timeout setting with the failed sound, like [RELOAD]: the
 * row stays as it was. The end of photo mode and leaving the step undo the set-up (fov, noclip, crouch).
 *   LINE-UP: line-up spot and aim, the grenade in hand, crouched (+duck) if the line-up was.
 *   CLOSE-UP: the same at fov ZOOM_FOV.     RELEASE HERE: release spot, aim and stance at fov ZOOM_FOV (noclip in the air).
 *   RESULT: from where the host is. While it is selected the trail is drawn like in the RETHROW HISTORY. [USE] rethrows a
 *     smoke, molotov or incendiary and starts photo mode when it pops (the reference's air time later); other grenades are
 *     not thrown, photo mode starts at once.
 *     Its photo mode also hides the rest of the HUD with the crosshair and the weapon (cl_drawhud 0, r_drawviewmodel 0; 1
 *     again after it), so the crosshair isn't switched, and the host's legs: the pawn at alpha 254 (`hideHost`; 255 again
 *     after it).
 *   STAND HERE: the line-up spot, standing, looking at the feet (`feetView`: into the corner or at the wall next to it).
 * POSITION: a line about the lineup (the script's own print), setpos;setang of the line-up and where the grenade stopped
 * between two rule lines (echoln); then the console opens.
 */
class CsafapExportMenu extends ToolbarSubmenu {
    /** The detail of a picture step while it runs. */
    private static readonly PHASE_TEXT = { waitingForPop: "WAITING FOR THE POP", photo: "PRESS F12" } as const;

    /** The selected step (CSAFAP_STEPS). */
    private index = 0;
    /** The host's ticks, oldest first: CSAFAP_LINEUP_SECONDS and one more (the grenade appears a little after the release). */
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
    /** When screenshot_callback arrived in photo mode (null: not yet): photo mode ends CSAFAP_AFTER_SCREENSHOT later. */
    private screenshotAt: number | null = null;
    /**
     * r_show_build_info when the menu opened, given back when photo mode ends. The script can't read client cvars: `toggle`
     * passes it to pu_build_info (`onBuildInfo`); on (the game's default) until that arrives.
     */
    private buildInfoShown = true;
    /** The host's crosshair while photo mode shows CSAFAP_CROSSHAIR(_ZOOM): its end sets it back. */
    private ownCrosshair: Map<string, string> | null = null;
    /** Photo mode's crosshair red (CSAFAP_CROSSHAIR_RED), toggled by [INSPECT] in photo mode; not saved. */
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

    constructor() { super("csafapExport", "pu_csafap", { category: "cat_rethrow", button: "pu_btn_csafap" }); }

    /**
     * The PIP preview and the game's grenade trails off until the menu closes. The host's crosshair and r_show_build_info are
     * read every time (quietly, with CrosshairReader): photo mode sets them back.
     */
    protected onOpen() {
        this.syncGameVisuals();
        crosshairReader.read();
        this.buildInfoShown = true;
        // While the reader keeps the Console channel quiet. toggle goes to the value after the current one: ";pu_build_info
        // <current>" (the cvar itself is only printed). "1" first: the game's default is found before an entry that isn't a bool.
        Console.ServerCommand('toggle r_show_build_info "1" ";pu_build_info true" "0" ";pu_build_info false"');
        this.refresh();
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
    get pinPulledWhileWaiting(): boolean { return this.waitingForThrow && throws.pawnThrowInputTracker.get(HOST_SLOT)?.pinPulled === true; }

    // ---- the reference throw ----
    // ---- the reference throw ----
    /** Once per tick, after the state histories and before the throw inputs (the tick of the release is in then). */
    sampleHost(now: number) {
        const pawn = playersService.getHostPawn();
        const state = playersService.stateHistoryOf(HOST_SLOT).at(-1);
        if (!pawn || !pawn.IsAlive() || !state) { this.samples.length = 0; return; }
        this.samples.push({ t: now, state, speed: MathUtil.vecMag(pawn.GetAbsVelocity()), onGround: pawn.GetGroundEntity() !== undefined });
        while (this.samples[0].t < now - CSAFAP_LINEUP_SECONDS - 1) this.samples.shift();
    }

    /**
     * The line-up spot of a throw let go like `release` (see the class comment), or why there is none. Debug mode prints
     * what decided it: the tick that broke a rule (how long before the release, on the ground or not, speed, how far the aim
     * was off the aim at the release).
     */
    private findLineup(release: ThrowRelease): CsafapSpot | string {
        const aimOff = (s: LineupSample) => [Math.abs(s.state.angles.pitch - release.angles.pitch), Math.abs(MathUtil.angleDelta(s.state.angles.yaw, release.angles.yaw))];
        const aimed = (s: LineupSample) => aimOff(s).every(off => off <= CSAFAP_AIM_TOLERANCE);
        const still = (s: LineupSample) => s.onGround && s.speed <= CSAFAP_STILL_SPEED;
        const describe = (s: LineupSample) => `${(release.time - s.t).toFixed(3)} s before the release: ${s.onGround ? "on the ground" : "in the air"}, ` +
            `${s.speed.toFixed(3)} u/s, aim ${aimOff(s).map(off => off.toFixed(3)).join("° / ")}° off (pitch / yaw)`;
        const debug = (text: string) => TextUtil.printToConsoleDebug(`[csafap] ${text}`);
        debug(`release: pitch ${release.angles.pitch.toFixed(3)}°, yaw ${release.angles.yaw.toFixed(3)}°, ${release.inAir ? "in the air" : "on the ground"}`);
        let lineup: LineupSample | null = null;
        let slowest: LineupSample | null = null;
        for (let i = this.samples.length - 1; i >= 0; i--) {
            const s = this.samples[i];
            if (s.t > release.time) continue;
            if (s.t < release.time - CSAFAP_LINEUP_SECONDS) break;
            if (!lineup) {
                // Back from the release to the last tick of standing still: the aim may not differ on the way.
                if (!aimed(s)) { debug(`AIM MOVED, ${describe(s)}`); return "AIM MOVED"; }
                if (still(s)) lineup = s;
                else if (s.onGround && (!slowest || s.speed < slowest.speed)) slowest = s;
            } else {
                // The stretch goes on back while the host stands still on the same spot with that aim.
                if (!still(s) || !aimed(s) || MathUtil.vecMag(MathUtil.vecSub(s.state.origin, lineup.state.origin)) > CSAFAP_SPOT_TOLERANCE) {
                    debug(`before the line-up, ${describe(s)}`);
                    break;
                }
                lineup = s;
            }
        }
        if (!lineup) {
            debug(`NO STANDSTILL, slowest on the ground: ${slowest ? describe(slowest) : `none (never on the ground in ${CSAFAP_LINEUP_SECONDS} s)`}`);
            return `NO STANDSTILL IN ${CSAFAP_LINEUP_SECONDS} S`;
        }
        debug(`line-up, ${describe(lineup)}`);
        const { origin, angles, ducking } = lineup.state;
        return { origin: MathUtil.vecCopy(origin), pitch: angles.pitch, yaw: angles.yaw, ducking: !!ducking };
    }

    /** The host's throw that made `entry`, as a reference; or why it is none. */
    private checkThrow(entry: GrenadeHistoryEntry): CsafapReference | string {
        const release = throws.pawnThrowInputTracker.get(HOST_SLOT)?.release;
        if (!release) return "NO RELEASE SEEN";
        const lineup = this.findLineup(release);
        if (typeof lineup === "string") return lineup;
        const thrown = throws.classifyThrow(HOST_SLOT);
        const def = GrenadeCatalog.grenadeDefByType(entry.type);
        // RELEASE HERE: one tick before the click was let go.
        let before: LineupSample | undefined;
        for (const s of this.samples) if (s.t < release.time) before = s;
        const releaseSpot = before
            ? { origin: MathUtil.vecCopy(before.state.origin), pitch: before.state.angles.pitch, yaw: before.state.angles.yaw,
                ducking: !!before.state.ducking, inAir: !before.onGround }
            : { ...lineup, inAir: release.inAir };
        return {
            entry,
            title: `${entry.nadeName} · ${entry.displayThrow}`,
            weapon: def ? `weapon_${def.cls.replace(/_projectile$/, "")}` : null,
            inspectable: thrown.status === "ok" && GrenadeCatalog.parseThrowType(thrown.typeStr).moveDir === "",
            rethrown: def !== undefined && CSAFAP_RESULT_RETHROWN.has(def.cls),
            lineup,
            release: releaseSpot,
            releaseNeeded: releaseSpot.ducking !== lineup.ducking
                || MathUtil.vecMag(MathUtil.vecSub(releaseSpot.origin, lineup.origin)) > CSAFAP_SPOT_TOLERANCE,
        };
    }

    /** A grenade the host threw (`entry`: its RETHROW HISTORY entry). While REFERENCE THROW is selected it is the next reference, if it can be one. */
    onHostThrow(entry: GrenadeHistoryEntry | null) {
        if (!entry) return;
        this.lastThrow = this.checkThrow(entry);
        if (this.waitingForThrow) {
            if (typeof this.lastThrow === "string") { this.rejected = this.lastThrow; Sounds.playSound("error"); }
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
        Sounds.playSound("click");
    }

    /**
     * [RELOAD] returns, or cancels a picture that runs (the failed sound, the row stays); [USE] and [INSPECT]: see `hint`.
     * [INSPECT] in a photo mode with CSAFAP_CROSSHAIR(_ZOOM) toggles its colour red.
     */
    input(pawn: CSPlayerPawn) {
        if (this.phase === "idle") { this.handleKeys(pawn, () => this.use(pawn), () => this.inspect()); return; }
        if (this.ownCrosshair && pawn.WasInputJustPressed(CSInputs.LOOK_AT_WEAPON)) this.toggleRedCrosshair();
        if (!pawn.WasInputJustPressed(CSInputs.RELOAD)) return;
        this.failPicture();
        playersService.closeBuyMenuForPawn(pawn);
    }

    private use(pawn: CSPlayerPawn) {
        const step = CSAFAP_STEPS[this.index];
        const ref = this.reference;
        if (step.key === "reference") return;
        if (!ref) { Feedback.error("Throw a reference grenade first."); return; }
        if (step.key === "position" ? !this.printPosition(ref) : !this.takePicture(pawn, step, ref)) return;
        hudLayouts.flashHudElement(`pu_ce_row_${this.index}`, BUTTON_FLASH_TICKS);
        this.refresh();
    }

    /** [INSPECT] on REFERENCE THROW: the last thrown grenade, if it can be taken. */
    private inspect() {
        const last = CSAFAP_STEPS[this.index].key === "reference" ? this.takeableLastThrow() : null;
        if (!last) return;
        hudLayouts.flashHudElement(`pu_ce_row_${this.index}`, BUTTON_FLASH_TICKS);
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
        } else if (!this.reference) {
            // nothing to do before the reference throw
        } else if (step.key === "position") {
            keys.push("[USE] Dump Position to Console");
        } else if (step.key === "result" && this.reference.rethrown) {
            keys.push("[USE] Rethrow & Photo Mode");
        } else {
            keys.push("[USE] Photo Mode");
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
            throws.spawnRecordedGrenade(ref.entry);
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
     * way. The walls: CSAFAP_WALL_RAYS level traces out to CSAFAP_WALL_RANGE, grouped by their normals, the nearest first.
     */
    private static feetView(spot: CsafapSpot): { pitch: number, yaw: number } {
        const start = { x: spot.origin.x, y: spot.origin.y, z: spot.origin.z + CSAFAP_WALL_TRACE_HEIGHT };
        /** Per wall: its level normal (towards the spot) and its distance from the spot. */
        const walls: { normal: Vec3, dist: number }[] = [];
        for (let k = 0; k < CSAFAP_WALL_RAYS; k++) {
            const a = (k / CSAFAP_WALL_RAYS) * 2 * Math.PI;
            const end = { x: start.x + Math.cos(a) * CSAFAP_WALL_RANGE, y: start.y + Math.sin(a) * CSAFAP_WALL_RANGE, z: start.z };
            const tr = Instance.TraceLine({ start, end, ignorePlayers: true });
            if (!tr.didHit || tr.startedInSolid || Math.abs(tr.normal.z) > CSAFAP_WALL_MAX_NORMAL_Z) continue;
            const normal = MathUtil.vecNorm({ x: tr.normal.x, y: tr.normal.y, z: 0 });
            const dist = MathUtil.vecDot(MathUtil.vecSub(start, tr.end), normal);
            const same = walls.find(w => MathUtil.vecDot(w.normal, normal) > CSAFAP_SAME_WALL_COS);
            if (!same) walls.push({ normal, dist });
            else if (dist < same.dist) same.dist = dist;
        }
        walls.sort((p, q) => p.dist - q.dist);
        const first = walls[0];
        if (!first) return { pitch: CSAFAP_FEET_PITCH, yaw: spot.yaw };
        const second = walls.find(w => Math.abs(MathUtil.vecDot(w.normal, first.normal)) < CSAFAP_CORNER_COS);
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
        const pitch = Math.min(CSAFAP_FEET_PITCH, Math.atan2(CSAFAP_EYE_HEIGHT, Math.hypot(dx, dy)) / DEG2RAD);
        return { pitch, yaw: Math.atan2(dy, dx) / DEG2RAD };
    }

    private placeHost(pawn: CSPlayerPawn, spot: CsafapSpot, weapon: string | null) {
        const { x, y, z } = spot.origin;
        positions.doTeleport(pawn, { x, y, z, pitch: spot.pitch, yaw: spot.yaw, ducking: spot.ducking, weapon }, false, { rememberBack: true, duckHint: false });
        Sounds.playSound("teleported");
    }

    /**
     * A release in the air: noclip holds the host there. The host's noclip starts after this tick, so it is put back on the
     * spot once noclip is on (it may have dropped a little before).
     */
    private holdInAir(pawn: CSPlayerPawn, spot: CsafapSpot) {
        playersService.setNoclip(pawn, true);
        this.noclipped = true;
        const token = this.setupToken;
        scheduler.waitForTicks(2).then(() => {
            if (token !== this.setupToken || !playersService.isValidEnt(pawn)) return;
            pawn.Teleport({ position: MathUtil.vecCopy(spot.origin), velocity: { x: 0, y: 0, z: 0 } });
            pawn.SetEyeAngles({ pitch: spot.pitch, yaw: spot.yaw, roll: 0 });
        });
    }

    /** fov ZOOM_FOV for a picture; off again: back to the toolbar's ZOOM. */
    private setZoom(on: boolean) {
        this.zoomed = on;
        TextUtil.hostCommand(`fov_cs_debug ${on || toolbar.zoomState ? ZOOM_FOV : 0}`);
    }

    /** A crouched spot: the host crouches (+duck) until the picture is over. */
    private setDuck(on: boolean) {
        this.ducked = on;
        TextUtil.hostCommand(on ? "+duck" : "-duck");
    }

    /** Photo mode: everything hidden, +photomode; `update` ticks every second and ends it. */
    private startPhoto() {
        this.phase = "photo";
        this.photoAt = Instance.GetGameTime();
        this.ticksPlayed = 0;
        this.screenshotAt = null;
        hudLayouts.setHostHudClass("pu_hud", "PhotoHidden", true);
        TextUtil.hostCommand("cl_draw_only_deathnotices 1");
        TextUtil.hostCommand("r_show_build_info 0");
        this.hudOff = CSAFAP_STEPS[this.index].key === "result";
        if (this.hudOff) {
            for (const command of ["cl_drawhud 0", "r_drawviewmodel 0"]) TextUtil.hostCommand(command);
            this.hideHost();
        }
        this.ownCrosshair = this.hudOff ? null : crosshairReader.crosshair;
        if (this.ownCrosshair) CsafapExportMenu.setCrosshair(this.photoCrosshair());
        Console.ServerCommand("+photomode");
    }

    /** RESULT's photo mode: the host's legs out of the picture, the pawn at alpha 254. */
    private hideHost() {
        const pawn = playersService.getHostPawn();
        if (!pawn) return;
        this.hiddenPawn = pawn;
        EntityUtil.fireOn(pawn, "Alpha", { value: 254 });
    }

    /** `hideHost` undone: alpha 255. */
    private showHost() {
        if (this.hiddenPawn?.IsValid()) EntityUtil.fireOn(this.hiddenPawn, "Alpha", { value: 255 });
        this.hiddenPawn = null;
    }

    /** `name value` commands, in this order (the screen height first). */
    private static setCrosshair(commands: string[]) {
        for (const command of commands) TextUtil.hostCommand(command);
    }

    /** Photo mode's crosshair: CSAFAP_CROSSHAIR(_ZOOM), its colour from CSAFAP_CROSSHAIR_RED if `redCrosshair`. */
    private photoCrosshair(): string[] {
        const commands = (this.zoomed ? CSAFAP_CROSSHAIR_ZOOM : CSAFAP_CROSSHAIR).split(";");
        if (!this.redCrosshair) return commands;
        const red = new Map(CSAFAP_CROSSHAIR_RED.split(";").map(c => c.split(" ") as [string, string]));
        return commands.map(c => { const name = c.split(" ")[0]; return red.has(name) ? `${name} ${red.get(name)}` : c; });
    }

    /** [INSPECT] in photo mode: the crosshair's colour red (CSAFAP_CROSSHAIR_RED) or back to CSAFAP_CROSSHAIR(_ZOOM)'s. */
    private toggleRedCrosshair() {
        this.redCrosshair = !this.redCrosshair;
        const colour = CSAFAP_CROSSHAIR_RED.split(";").map(c => c.split(" ")[0]);
        CsafapExportMenu.setCrosshair(this.redCrosshair ? CSAFAP_CROSSHAIR_RED.split(";")
            : this.photoCrosshair().filter(c => colour.includes(c.split(" ")[0])));
    }

    /** Photo mode ends after screenshot_callback: the success sound, the row is TAKEN, its set-up undone and the next shown row selected. */
    private finishPhoto() {
        Sounds.playSound("success");
        this.done[this.index] = "TAKEN";
        let next = this.index;
        while (next < CSAFAP_STEPS.length - 1 && !this.shown(++next));
        this.select(next);
        this.refresh();
    }

    /** A picture that ends without a screenshot (timeout, [RELOAD]): the failed sound, its set-up undone, the row stays as it was. */
    private failPicture() {
        Sounds.playSound("error");
        this.endSetup();
        this.refresh();
    }

    /** Photo mode is over: the HUD, the build info, the crosshair (as they were) and RESULT's weapon and legs are back, -photomode. */
    private leavePhoto() {
        hudLayouts.setHostHudClass("pu_hud", "PhotoHidden", false);
        TextUtil.hostCommand("cl_draw_only_deathnotices 0");
        TextUtil.hostCommand(`r_show_build_info ${this.buildInfoShown ? 1 : 0}`);
        const own = this.ownCrosshair;
        if (own) CsafapExportMenu.setCrosshair(CSAFAP_CROSSHAIR.split(";").map(c => c.split(" ")[0]).map(name => `${name} ${own.get(name)}`));
        this.ownCrosshair = null;
        if (this.hudOff) {
            for (const command of ["cl_drawhud 1", "r_drawviewmodel 1"]) TextUtil.hostCommand(command);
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
            const pawn = playersService.getHostPawn();
            if (pawn) playersService.setNoclip(pawn, false);
        }
    }

    /** POSITION; false: the grenade is still in flight. */
    private printPosition(ref: CsafapReference): boolean {
        const land = GrenadeHistory.landingOf(ref.entry);
        if (!land) { Feedback.error("The grenade has not landed yet."); return false; }
        TextUtil.printToConsole(`> EXPORT TO CSAFAP · ${Instance.GetMapName()} · ${ref.title}`);
        // The lines to copy, between two rule lines as long as the longer one: echoln (no [cs_script] in front), quoted (else
        // setpos;setang would run).
        const lines = [GrenadeHistory.setposLine(ref.lineup.origin, ref.lineup.pitch, ref.lineup.yaw), GrenadeHistory.positionLine(land)];
        const rule = "=".repeat(Math.max(...lines.map(line => line.length)));
        for (const line of [rule, ...lines, rule]) Console.ServerCommand(`echoln "${line}"`);
        TextUtil.hostCommand("showconsole");
        this.done[this.index] = "PRINTED";
        Sounds.playSound("click");
        return true;
    }

    // ---- RESULT and photo mode ----
    /** RESULT is selected (with a reference). */
    private get onResult(): boolean {
        return this.open && this.reference !== null && CSAFAP_STEPS[this.index].key === "result";
    }

    /**
     * When the menu opens and closes: while it is open the PIP preview and the game's grenade trails are off (the settings stay
     * as they are; CvarSync leaves them alone meanwhile), back as set when it closes.
     */
    private syncGameVisuals() {
        const off = this.open;
        if (off === this.gameVisualsOff) return;
        this.gameVisualsOff = off;
        cvars.applyPipPreview(off ? false : SETTINGS.pip_preview.value);
        cvars.applyGrenadeTrails(off ? false : SETTINGS.grenade_trails.value);
    }

    /** pu_build_info false/true: r_show_build_info as it was when the menu opened (`onOpen`). */
    onBuildInfo(value: string) {
        if (value === "true" || value === "false") this.buildInfoShown = value === "true";
    }

    /** screenshot_callback: in photo mode the screenshot is taken, photo mode ends CSAFAP_AFTER_SCREENSHOT later (`update`). */
    onScreenshot() {
        if (this.phase === "photo" && this.screenshotAt === null) this.screenshotAt = Instance.GetGameTime();
    }

    /**
     * Every tick: RESULT's trail, the menu navigation, photo mode: its start at RESULT's pop, a tick at every second up to the
     * csafap_photo_timeout setting (none once the screenshot is taken), its end (after the screenshot or the timeout).
     */
    update(now: number) {
        menuInput.updateMenuNav();
        if (!this.open) return;
        if (this.onResult) GrenadeHistory.drawTrail(this.reference!.entry);
        if (this.phase === "waitingForPop" && now >= this.photoAt) { this.startPhoto(); this.refresh(); }
        if (this.phase !== "photo") return;
        if (this.screenshotAt !== null) {
            if (now >= this.screenshotAt + CSAFAP_AFTER_SCREENSHOT) this.finishPhoto();
            return;
        }
        const elapsed = now - this.photoAt;
        if (elapsed >= SETTINGS.csafap_photo_timeout.value) { this.failPicture(); return; }
        if (elapsed >= this.ticksPlayed + 1) { this.ticksPlayed++; Sounds.playSound("counter_beep"); }
    }

    // ---- rows ----
    /** Brings the rows and the hint line up to date. */
    private refresh() {
        const layout = hudLayouts.getHudLayout();
        if (layout) {
            CSAFAP_STEPS.forEach((step, i) => this.showStep(layout, step, i));
            hudLayouts.setCachedText(layout, "pu_csafap", "ce_topinfo", "EXPORT TO CSAFAP");
        }
        hudLayouts.updatePersistentOverlay();
    }

    /** One row: shown or not, the dot (to do, done, running, invalid), the detail and OPTIONAL / RECOMMENDED. */
    private showStep(layout: HudLayout, step: CsafapStep, i: number) {
        const rowId = `pu_ce_row_${i}`;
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
            hudLayouts.setCachedClass(layout, `pu_ce_bg_${i}`, "Hidden", !this.shown(i));
        }
        hudLayouts.setCachedClass(layout, rowId, "Focused", selected);
        hudLayouts.setCachedClass(layout, rowId, "Locked", step.key !== "reference" && !ref);
        hudLayouts.setCachedClass(layout, rowId, "Optional", step.optional);
        hudLayouts.setCachedClass(layout, rowId, "Done", step.key === "reference" ? ref !== null : state === "TAKEN" || state === "PRINTED");
        hudLayouts.setCachedClass(layout, rowId, "Running", waiting || (selected && this.phase !== "idle"));
        hudLayouts.setCachedClass(layout, rowId, "Invalid", waiting && this.rejected !== "");
        hudLayouts.setCachedClass(layout, rowId, "Recommended", recommended);
        hudLayouts.setCachedText(layout, rowId, `ce_detail_${i}`, detail);
        hudLayouts.setCachedText(layout, rowId, `ce_tag_${i}`, recommended ? "RECOMMENDED" : step.optional ? "OPTIONAL" : "");
    }
}

type NadeFollowSession = {
    pawn: CSPlayerPawn,
    camera: ReturnType<CSPlayerPawn["GetCustomCamera"]>,
    projectile: GrenadeProjectile,
    /** Game time the current grenade was thrown. */
    since: number,
    /** Where the thrower is put back at the end: the spot the grenade history teleports to. */
    saved: TeleportEntry,
};

/**
 * FOLLOW NADES: the view of a player who throws a grenade by hand is attached to that grenade until it has landed (the grenade
 * history tracking says so: the projectile is gone, or it came to rest), then goes straight back to the player. The thrower's
 * body is frozen meanwhile (the countdown's freeze); [RELOAD] cancels. A grenade thrown while another is still being followed takes the view over.
 * Grenades the script itself throws (rethrow, replays, the lineup scan) and grenades of bots are not followed.
 * Sessions are per player slot.
 */
class NadeFollow {
    /** Safety net: a grenade that never lands does not keep the view for ever. */
    private static readonly MAX_SECONDS = 30;
    private static readonly CAMERA_BACK = 100;
    private static readonly CAMERA_UP = 8;

    private sessions = new Map<number, NadeFollowSession>();
    /** Slots whose [RELOAD] ended a session this tick: the menu input must not read that press again. */
    private cancelled = new Set<number>();

    /** True while the slot's controls belong to the follow (a session runs, or its [RELOAD] was just used). */
    ownsInput(slot: number): boolean { return this.sessions.has(slot) || this.cancelled.has(slot); }

    isFollowing(slot: number): boolean { return this.sessions.has(slot); }

    start(pawn: CSPlayerPawn, projectile: GrenadeProjectile) {
        if (!pawn.IsValid() || !pawn.IsAlive() || !projectile.IsValid()) return;
        const controller = pawn.GetPlayerController();
        if (!playersService.isValidEnt(controller) || controller.IsBot()) return;
        const slot = controller.GetPlayerSlot();
        // A body in noclip cannot be frozen (togglePlayerFreeze skips it), and it would fly on while the view follows the grenade.
        if (spectator.isSpectating(slot) || pawn.IsNoclipping()) return;

        // A throw while another grenade is followed switches to the new one (the frozen body and the saved view stay as they were).
        const running = this.sessions.get(slot);
        if (running) { this.attach(running, projectile); return; }

        // The view goes back to where the history puts the thrower of this grenade (the entry is made by the throw hook before this runs).
        const entry: GrenadeHistoryEntry | undefined = grenadeHistoryService.grenadeHistoryTracking.get(projectile);
        if (!entry) return;

        const camera = pawn.GetCustomCamera();
        const session: NadeFollowSession = {
            pawn, camera, projectile,
            since: 0,
            saved: grenadeHistoryService.throwerSpot(entry),
        };
        this.attach(session, projectile);
        camera.SetMode(CustomCameraMode.FOLLOW_POSITION);
        playersService.togglePlayerFreeze(true, [pawn]);
        this.sessions.set(slot, session);
        if (slot === HOST_SLOT) hudLayouts.updatePersistentOverlay();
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
            const tracked = grenadeHistoryService.grenadeHistoryTracking.get(s.projectile);
            const landed = !s.projectile.IsValid() || !tracked || tracked.airTime !== null;
            if (landed || now - s.since > NadeFollow.MAX_SECONDS) this.stop(slot, s);
        }
    }

    stopAll() {
        for (const [slot, s] of [...this.sessions]) this.stop(slot, s);
    }

    /** Points the session's camera at a grenade (the first one, or the one thrown after it). */
    private attach(s: NadeFollowSession, projectile: GrenadeProjectile) {
        s.projectile = projectile;
        s.since = Instance.GetGameTime();
        s.camera.SetFollowConfig({
            followEntity: projectile,
            followOffset: { x: 0, y: 0, z: NadeFollow.CAMERA_UP },
            cameraOffset: { x: -NadeFollow.CAMERA_BACK, y: 0, z: NadeFollow.CAMERA_UP },
            // With noblind on, a flash carries a solid balloon that would pull a clipped camera in, so its view is not clipped.
            clipCameraOffset: !(SETTINGS.noblind.value && projectile.GetGrenadeType() === CSGrenadeType.FLASHBANG),
            cameraOffsetReturnStrength: 0.2,
        });
    }

    private stop(slot: number, s: NadeFollowSession) {
        this.sessions.delete(slot);
        if (s.camera.IsValid()) s.camera.SetMode(CustomCameraMode.DISABLED);
        if (s.pawn.IsValid()) {
            playersService.togglePlayerFreeze(false, [s.pawn]);
            if (s.pawn.IsAlive()) positions.doTeleport(s.pawn, s.saved, false);
        }
        if (slot === HOST_SLOT) hudLayouts.updatePersistentOverlay();
    }
}

/** Routes input to whichever menu is currently open. */
class MenuInput {
    menuNavActive = false;

    hideScanGrenade = false;

    /** Off while EXPORT TO CSAFAP's reference throw is under way (pin pulled): it may need every key and the mouse wheel (jump binds). */
    private shouldMenuNavBeActive() {
        if (Menus.isActive("scanning") || Menus.isActive("recording") || csafap.pinPulledWhileWaiting) return false;
        return Menus.isAnyOpen("all");
    }

    updateMenuNav() {
        const active = this.shouldMenuNavBeActive();
        if (active === this.menuNavActive) return;
        this.menuNavActive = active;
        Console.ServerCommand(active ? "+menu_nav" : "-menu_nav");
    }

    dispatchMenuInput(pawn: CSPlayerPawn) {

        const playerSlot = playersService.getPawnSlot(pawn);
        if (playerSlot === -1) return;

        if (nadeFollow.ownsInput(playerSlot)) return;

        if (Menus.isActive("scanning")) {
            if (pawn.WasInputJustPressed(CSInputs.RELOAD)) scanner.finalizeScan(true);
            if (pawn.WasInputJustPressed(CSInputs.LOOK_AT_WEAPON)) this.hideScanGrenade = !this.hideScanGrenade;
            return;
        }

        if (Menus.isActive("keypositioning")) {
            keypresses.handlePositionInput(pawn);
            return;
        }

        if (Menus.isActive("recording")) {
            if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
                recorder.handleRecordAction();
                playersService.closeBuyMenu(playerSlot);
            }
            return;
        }

        if (Menus.isAnyOpen("replay")) {
            if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
                replayTransfer.closeMenu();
                playersService.closeBuyMenu(playerSlot);
            }
            return;
        }

        if (Menus.isOpen("settings")) {
            // [RELOAD] closes the export bar first, then the window.
            if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
                if (settingsTransfer.exportOpen) settingsTransfer.closeExport();
                else settings.closeSettingsMenu();
            }
            if (pawn.WasInputJustPressed(CSInputs.USE)) playersService.closeBuyMenu(playerSlot);
            return;
        }

        if (Menus.isOpen("weaponMenu")) {
            if (pawn.WasInputJustPressed(CSInputs.RELOAD)) weapons.closeWeaponMenu();
            return;
        }

        if (Menus.isOpen("teleport")) {
            if (pawn.WasInputJustPressed(CSInputs.USE))    {
                teleportMenu.activateTeleportSelection();
                playersService.closeBuyMenu(playerSlot);
            }
            if (pawn.WasInputJustPressed(CSInputs.RELOAD)) teleportMenu.backTeleportSelection();
            return;
        }

        if (Menus.isOpen("lineupTarget"))    { lineupMenus.targetMenuInput(pawn);    return; }
        if (Menus.isOpen("lineupScanSetup")) { lineupMenus.scanSetupMenuInput(pawn); return; }
        if (Menus.isOpen("lineupResult"))    { lineupMenus.resultMenuInput(pawn);    return; }
        if (Menus.isOpen("grenadeHistory"))  { grenadeHistoryService.grenadeHistoryInput(pawn); return; }
        if (Menus.isOpen("grenadeVisuals"))  { grenadeVisuals.input(pawn); return; }
        if (Menus.isOpen("replayManage"))    { replayManager.input(pawn); return; }
        if (Menus.isOpen("positionManage"))  { positionManager.input(pawn); return; }
        if (Menus.isOpen("csafapExport"))    { csafap.input(pawn); return; }

        if (!Menus.isOpen("toolbar")) {
            if (pawn.WasInputJustPressed(CSInputs.RELOAD)) toolbar.openToolbar();
            return;
        }
        if (Menus.isBlocked("toolbarInput")) return;

        // At a spawn square or position triangle USE teleports there, so it must not also press the toolbar button.
        if (pawn.WasInputJustPressed(CSInputs.USE) && !markers.isAimedAtMarker(pawn)) {
            playersService.closeBuyMenu(playerSlot);
            toolbar.activateToolbarSelection();
        }
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
            if (toolbar.PU_STATE.focus === "sub") {
                toolbar.PU_STATE.focus = "category";
                toolbar.updateToolbarSelection();
                Sounds.playSound("click");
            } else toolbar.closeToolbar();
        }
    }
}

/** Routes clicks on the custom HUD layout (settings window, weapon menu, toolbar buttons). */
class HudClickRouter {
    static register() {
        Instance.OnCustomHudClicked(({ player, layout, buttonId }) => {
            if (layout !== hudLayouts.getHudLayout() || !playersService.isValidEnt(player)) return;
            HudClickRouter.route(buttonId, player.GetPlayerSlot());
        });
    }

    private static route(buttonId: string, slot: number) {
        // Every player has its own weapon menu; everything else is the host's.
        if (buttonId === "pu_wm_close") { weapons.closeWeaponMenu(slot); return; }
        if (buttonId.startsWith("pu_wm_")) {
            weapons.handleWeaponMenuClick(buttonId.substring("pu_wm_".length), slot);
            return;
        }
        if (slot !== HOST_SLOT) return;
        if (buttonId === "pu_keys_box" || buttonId === "pu_keys_catcher") { keypresses.handleBoxClick(); return; }
        if (buttonId === "pu_settings_close") { settings.closeSettingsMenu(); return; }
        if (settingsWindow.handleClick(buttonId)) return;
        if (buttonId === "pu_btn_tp") { teleportMenu.openTeleportMenu(); return; }
        if (buttonId === "pu_btn_rethrow_history") { grenadeHistoryService.openGrenadeHistoryMenu(); return; }
    }
}

/**
 * Reads the host's crosshair (CROSSHAIR_CVARS) when EXPORT TO CSAFAP opens; photo mode puts it back with it. The script
 * can't read client cvars, so `toggle` does: `toggle <cvar> ";xm <t>" v1 ";xc<i> v1" v2 ";xc<i> v2" ...` goes to the entry
 * after the current value, which runs xc<i> with it; a value that isn't listed goes to the first entry, xm with the toggle's
 * number, and the cvar keeps its value. Every whole number of the cvar's range is listed, as many per toggle as the game
 * takes (64 arguments, MAX_LENGTH characters); they go out in batches of BATCH_CHARACTERS per tick (241 toggles, 8 ticks).
 * Every toggle answers once. Each toggle prints two lines: without debug mode the Console log channel is quiet meanwhile;
 * with it everything is printed, and in the end what was read.
 */
class CrosshairReader {
    private static readonly MAX_ARGS = 64;
    /** The game ignored toggles of exactly 512 characters ("Command too long"): its 512 bytes hold the terminating zero. */
    private static readonly MAX_LENGTH = 511;
    /** The game ran the first 67 toggles (33,155 characters) sent in one tick and dropped the rest: about half of that per tick. */
    private static readonly BATCH_CHARACTERS = 16000;
    /** No answer for this long after the last batch: what came back is all there is. */
    private static readonly TIMEOUT_TICKS = 128;

    private running = false;
    private toggles: CrosshairToggle[] = [];
    /** The next toggle to send. */
    private next = 0;
    private answered = new Set<number>();
    /** Ticks since the first batch, the tick of the last batch and of the last answer. */
    private ticks = 0;
    private lastBatchTick = 0;
    private lastAnswerTick = 0;
    private values: (string | undefined)[] = [];
    /** The Console log channel was quieted for this read. */
    private quieted = false;
    /** The host's crosshair from the last read, by cvar; null while reading or when a cvar wasn't found. */
    crosshair: Map<string, string> | null = null;

    /** The toggles that read every cvar of CROSSHAIR_CVARS. */
    static buildToggles(): CrosshairToggle[] {
        const toggles: CrosshairToggle[] = [];
        CROSSHAIR_CVARS.forEach(([name, min, max], cvar) => {
            let value = min;
            while (value <= max) {
                const from = value;
                let line = `toggle ${name} ";xm ${toggles.length}"`;
                let args = 3;
                while (value <= max) {
                    const pair = ` ${value} ";xc${cvar} ${value}"`;
                    if (args + 2 > CrosshairReader.MAX_ARGS || line.length + pair.length > CrosshairReader.MAX_LENGTH) break;
                    line += pair;
                    args += 2;
                    value++;
                }
                toggles.push({ line, cvar, from, to: value - 1 });
            }
        });
        return toggles;
    }

    /** Starts a read (one that runs goes on). */
    read() {
        if (this.running) return;
        this.running = true;
        this.crosshair = null;
        this.toggles = CrosshairReader.buildToggles();
        this.next = 0;
        this.answered.clear();
        this.values = CROSSHAIR_CVARS.map(() => undefined);
        this.ticks = 0;
        this.lastAnswerTick = 0;
        this.quieted = !SETTINGS.debugmode.value;
        if (this.quieted) Console.ServerCommand("log_flags Console +donotecho");
        this.sendBatch();
    }

    /** The next toggles, up to BATCH_CHARACTERS (at least one). */
    private sendBatch() {
        let characters = 0;
        while (this.next < this.toggles.length) {
            const line = this.toggles[this.next].line;
            if (characters > 0 && characters + line.length > CrosshairReader.BATCH_CHARACTERS) break;
            characters += line.length;
            Console.ServerCommand(line);
            this.next++;
        }
        this.lastBatchTick = this.ticks;
    }

    /** xc<cvar> <value>: the cvar has this value (its toggle is the one listing it). */
    onValue(cvar: number, value: string) {
        if (!this.running) return;
        this.values[cvar] = value;
        const n = parseInt(value, 10);
        this.answer(this.toggles.findIndex(t => t.cvar === cvar && t.from <= n && n <= t.to));
    }

    /** xm <toggle>: the cvar's value isn't in that toggle. */
    onMiss(toggle: string) {
        if (this.running) this.answer(parseInt(toggle, 10));
    }

    /** Every tick: the next batch; gives up TIMEOUT_TICKS after the last one. */
    update() {
        if (!this.running) return;
        this.ticks++;
        if (this.next < this.toggles.length) this.sendBatch();
        else if (this.ticks - this.lastBatchTick >= CrosshairReader.TIMEOUT_TICKS) this.finish();
    }

    private answer(toggle: number) {
        if (toggle < 0 || toggle >= this.toggles.length) return;
        this.answered.add(toggle);
        this.lastAnswerTick = this.ticks;
        if (this.answered.size === this.toggles.length) this.finish();
    }

    private finish() {
        this.running = false;
        if (this.quieted) Console.ServerCommand("log_flags Console -donotecho");
        const crosshair = new Map<string, string>();
        const missing: string[] = [];
        CROSSHAIR_CVARS.forEach(([name, min, max], i) => {
            const value = this.values[i] ?? (name === "cl_crosshair_gap" ? "0" : undefined);
            if (this.values[i] === undefined) missing.push(`${name} (not ${min}-${max}${value !== undefined ? `, ${value} used` : ""})`);
            if (value !== undefined) crosshair.set(name, value);
        });
        const complete = crosshair.size === CROSSHAIR_CVARS.length;
        this.crosshair = complete ? crosshair : null;
        if (!complete) TextUtil.printToConsole("> EXPORT TO CSAFAP: your crosshair could not be read completely, so the pictures keep it.");
        if (!SETTINGS.debugmode.value) return;
        const debug = (text: string) => TextUtil.printToConsoleDebug(`[crosshair] ${text}`);
        const characters = this.toggles.reduce((n, t) => n + t.line.length, 0);
        debug(`${this.toggles.length} toggles (${characters} characters) sent over ${this.lastBatchTick + 1} ticks, `
            + `${this.answered.size} answered, the last ${this.lastAnswerTick} ticks after the first batch.`);
        CROSSHAIR_CVARS.forEach(([name], i) => debug(`${name} = ${this.values[i] ?? "(not read)"}`));
        const silent = this.toggles.filter((_, i) => !this.answered.has(i)).map(t => `${CROSSHAIR_CVARS[t.cvar][0]} ${t.from}-${t.to}`);
        if (silent.length > 0) debug(`no answer from the toggles for ${silent.join(", ")}`);
        if (missing.length > 0) debug(`not found: ${missing.join(", ")}`);
        if (crosshair.size > 0) Console.ServerCommand(`echoln "${[...crosshair].map(([name, value]) => `${name} ${value}`).join(";")}"`);
    }
}

/** One toggle of CrosshairReader: it lists the values from..to of CROSSHAIR_CVARS[cvar]. */
type CrosshairToggle = { line: string, cvar: number, from: number, to: number };

/** Registers every console command, grouped by topic. Handlers are small static methods. */
class ConsoleCommands {
    static registerAll() {
        ConsoleCommands.registerLineupCommands();
        ConsoleCommands.registerRethrowCommands();
        ConsoleCommands.registerPositionCommands();
        ConsoleCommands.registerMarkerCommands();
        ConsoleCommands.registerBotCommands();
        ConsoleCommands.registerToggleCommands();
        ConsoleCommands.registerExecuteCommands();
        ConsoleCommands.registerSettingsCommand();
        ConsoleCommands.registerCrosshairCommand();
        ConsoleCommands.registerUiCommands();
        ConsoleCommands.registerCleanupCommands();
        ConsoleCommands.registerHelpCommand();
    }

    private static registerLineupCommands() {
        commands.registerCommand("lineup_target", ConsoleCommands.lineupTarget);
        commands.registerCommand("lineup_scan", ConsoleCommands.lineupScan);
        commands.registerCommand("lineup_abort", ConsoleCommands.lineupAbort);
        commands.registerCommand("lineup_menu", ConsoleCommands.lineupMenu);
        commands.registerCommand("lineup_dump", ConsoleCommands.lineupDump);
        commands.registerCommand("lineup_clear", ConsoleCommands.lineupClear);
    }

    private static registerRethrowCommands() {
        commands.registerCommand("rethrow_history", ConsoleCommands.rethrowHistory);
        commands.registerCommand("screenshot_callback", () => csafap.onScreenshot());
        commands.registerCommand("pu_build_info", (argStr) => csafap.onBuildInfo(argStr.trim()));
        commands.registerCommand("rethrow", (argStr) => {
            const pawn = playersService.getHostPawn();
            if (!pawn) return;
            throws.doRethrow(pawn, argStr);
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
        commands.registerCommand("managepos", () => positionManager.toggleMenu());
        commands.registerCommand("listspawns", ConsoleCommands.listSpawns);
        commands.registerCommand("swap", ConsoleCommands.swapPositions);
        commands.registerCommand("tp", ConsoleCommands.teleportTo);
    }

    private static registerMarkerCommands() {
        commands.registerMarkerToggleCommand("spawnsquares", "spawnsquares", "spawnsquares_keepangle", "Spawn squares",     markers.applySpawnSquareVisibility.bind(markers));
        commands.registerMarkerToggleCommand("postriangles", "postriangles", "postriangles_keepangle", "Position triangles", markers.applyPosTriangleVisibility.bind(markers));
    }

    private static registerBotCommands() {
        commands.registerCommand("placebots", ConsoleCommands.placeBots);
        commands.registerBotStateCommand("bot_duck",   bots.BotAnchors.duck,  "now ducking",  "no longer ducking");
        commands.registerBotStateCommand("bot_attack", bots.BotAnchors.shoot, "now shooting", "no longer shooting");
        commands.registerBotStateCommand("bot_attack2", bots.BotAnchors.attack2, "now holding attack2", "no longer holding attack2");
        commands.registerBotStateCommand("bot_use",     bots.BotAnchors.use,     "now holding use",     "no longer holding use");
        commands.registerBotPressCommand("bot_attack2_tap", bots.BotAnchors.attack2, "pressed attack2 once");
        commands.registerBotPressCommand("bot_inspect",     bots.BotAnchors.inspect, "inspects its weapon");
        commands.registerCommand("bot_place2", ConsoleCommands.botPlace);
        commands.registerCommand("bot_weapon", ConsoleCommands.botWeapon);
        commands.registerCommand("banish", ConsoleCommands.banish);
        commands.registerCommand("spectate", (argStr) => {
            const host = playersService.getHostController();
            if (host) spectator.request(host, argStr.trim() || undefined);
        });
        commands.registerCommand("spectate_stop", ConsoleCommands.spectateStop);
        commands.registerCommand("kickbots", ConsoleCommands.kickBots);
    }

    private static registerToggleCommands() {
        commands.registerToggleCommand("noblind", "noblind", "Noblind");
        commands.registerToggleCommand("xray",      "xray",      "X-Ray (Global)");
        commands.registerToggleCommand("godmode",   "godmode",   "Godmode",   { feedback: true });
        commands.registerToggleCommand("autoregen", "autoregen", "AutoRegen", { feedback: true });
        commands.registerToggleCommand("mending",   "mending",   "Mending",   { feedback: true });
        commands.registerToggleCommand("autorepair_props", "autorepair_props", "Autorepair Props", { feedback: true });
        commands.registerToggleCommand("printflash",   "print_flash",   "Print Flash");
        commands.registerToggleCommand("printnade",    "print_nade",    "Print Nade flight time");
        commands.registerToggleCommand("printdamage",  "print_damage",  "Print Damage (OnPlayerDamage)");
        commands.registerToggleCommand("printspotted", "print_spotted", "Print Spotted");
        commands.registerToggleCommand("printcounterstrafe", "print_counterstrafe", "Print Counter-strafe");
    }

    private static registerExecuteCommands() {
        const EXECUTE_COMMANDS = {
            execute_record:     recorder.handleRecordAction.bind(recorder),
            execute_play:       recorder.handleReplayAction.bind(recorder),
            execute_pause:      recorder.handlePauseAction.bind(recorder),
            execute_manage:     replayManager.toggleMenu.bind(replayManager),
            execute_clear_last: recorder.handleClearLastAction.bind(recorder),
            execute_clear_all:  recorder.handleClearAllAction.bind(recorder),
        };
        for (const [name, fn] of Object.entries(EXECUTE_COMMANDS)) commands.registerCommand(name, () => fn());
        // `execute_loop` toggles, `execute_loop on` / `off` sets it.
        commands.registerCommand("execute_loop", (argStr) => recorder.handleLoopAction(argStr));
    }

    private static registerUiCommands() {
        const UI_COMMANDS = {
            prac_toolbar:       toolbar.toggleToolbar.bind(toolbar),
            prac_settings:      settings.toggleSettingsMenu.bind(settings),
            menu_left:          () => toolbar.moveToolbarSelection(-1),
            menu_right:         () => toolbar.moveToolbarSelection(1),
            menu_use:           toolbar.activateToolbarSelection.bind(toolbar),
            prac_toolbar_focus: toolbar.toggleToolbarFocus.bind(toolbar),
            prac_teleport:      () => { if (Menus.isOpen("teleport")) teleportMenu.closeTeleportMenu(teleportMenu.TP_STATE.reopenToolbar); else teleportMenu.openTeleportMenu(); },
        };
        for (const [name, fn] of Object.entries(UI_COMMANDS)) commands.registerCommand(name, () => fn());
        for (const alias of ["weaponmenu", "wmenu", "prac_weaponmenu"]) commands.registerCommand(alias, () => weapons.toggleWeaponMenu());
        // Fired many times per tick by the cfg-remapped mouse axes (+remapmouse); the first argument is the movement.
        commands.registerCommand("pu_mouse_x", (argStr) => keypresses.addMouseDelta(parseFloat(TextUtil.splitArgs(argStr)[0] ?? ""), 0));
        commands.registerCommand("pu_mouse_y", (argStr) => keypresses.addMouseDelta(0, parseFloat(TextUtil.splitArgs(argStr)[0] ?? "")));
    }

    private static registerSettingsCommand() {
        commands.registerCommand("settings", ConsoleCommands.settingsCommand);
    }

    private static registerCrosshairCommand() {
        // The answers of CrosshairReader's toggles: xc<i> <value> for CROSSHAIR_CVARS[i], xm <toggle> for a value that isn't
        // listed (short names: thousands of them).
        CROSSHAIR_CVARS.forEach((_, i) => commands.registerCommand(`xc${i}`, (argStr) => crosshairReader.onValue(i, argStr.trim())));
        commands.registerCommand("xm", (argStr) => crosshairReader.onMiss(argStr.trim()));
    }

    private static registerCleanupCommands() {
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
        if (Menus.isOpen("lineupTarget")) { lineupMenus.closeTargetMenu(); return; }
        const n = parseInt(argStr?.toString().trim() ?? "");
        if (!isNaN(n) && n >= 1 && n <= MAX_ZONES) lineupMenus.openTargetMenu(n - 1);
        else lineupMenus.openTargetMenu(lineupMenus.activeZoneIndex);
    }

    private static lineupScan() {
        if (Menus.isOpen("lineupScanSetup")) { lineupMenus.closeScanSetupMenu(true); return; }
        if (scanner.isScanning || lineupMenus.isWaitingForReference) return;
        lineupMenus.openScanSetupMenu();
    }

    private static lineupAbort() {
        if (scanner.isScanning) {
            scanner.finalizeScan(true);
            TextUtil.printToConsole("> Scan aborted.");
        } else TextUtil.printToConsole("> No scan in progress.");
    }

    private static lineupMenu() {
        if (Menus.isOpen("lineupResult")) { lineupMenus.closeResultMenu(); return; }
        if (lineupMenus.foundLineups.length === 0) { Feedback.error("No lineups."); return; }
        lineupMenus.openResultMenu(2);
    }

    private static lineupDump() {
        if (!lineupMenus.foundLineups.length) {
            TextUtil.printToConsole("> No lineups to dump. Run lineup_scan first.");
            return;
        }
        if (!lineupMenus.scanOrigin) {
            TextUtil.printToConsole("> No scan origin recorded — can't dump positions.");
            return;
        }
        TextUtil.printToConsole(`\n> ══════ LINEUP DUMP (${lineupMenus.foundLineups.length}) ══════`);
        for (const lu of lineupMenus.foundLineups) TextUtil.printToConsole(`;${playersService.setPosCommand(lineupMenus.scanOrigin, { pitch: lu.pitch, yaw: lu.yaw, roll: 0 })};`);
        TextUtil.printToConsole(`> ═══════════════════════════════════`);
    }

    private static lineupClear() {
        lineupMenus.foundLineups = [];
        lineupMenus.zones = lineupMenus.newZones();
        lineupMenus.activeZoneIndex = 0;
        lineupMenus.LU_UI.targetZoneIdx = 0;
        lineupMenus.LU_UI.resultIndex = 0;
        TextUtil.printToConsole("> Cleared all zones and lineups.");
    }

    private static rethrowHistory() {
        if (Menus.isOpen("grenadeHistory")) { grenadeHistoryService.closeGrenadeHistoryMenu(); return; }
        grenadeHistoryService.openGrenadeHistoryMenu();
    }

    private static loadPos(argStr: string) {
        const args = settings.parseSettingsArgs(argStr);
        let posIndex = null, playerName = null;
        for (const { key, raw } of args) {
            if (key.toLowerCase() === "pos") {
                const idx = parseInt(raw as string);
                if (!isNaN(idx) && idx >= 1 && idx <= MAX_SAVED_POSITIONS) posIndex = idx - 1;
                else { TextUtil.printToConsole(`> Invalid position index. Must be 1-${MAX_SAVED_POSITIONS}.`); return; }
            } else if (key.toLowerCase() === "player") playerName = raw || "me";
            else { TextUtil.printToConsole(`> Unknown argument: --${key}`); return; }
        }

        if (posIndex === null || playerName === null) {
            TextUtil.printToConsole("> Usage: loadpos --pos <1-10> --player <name|me>");
            TextUtil.printToConsole("> For interactive selection, use the TP menu (prac_teleport).");
            return;
        }

        const history = positions.getHistory();
        let targetController = null;
        if (playerName.toLowerCase() === "me") {
            const hostPawn = playersService.getHostPawn();
            if (hostPawn) targetController = hostPawn.GetPlayerController();
        } else {
            targetController = playersService.findPlayerByName(playerName);
        }
        if (!playersService.isValidEnt(targetController)) {
            TextUtil.printToConsole(`> Could not find player: ${playerName}`);
            return;
        }

        const targetEntry = (posIndex >= 0 && posIndex < history.length) ? history[posIndex] : null;
        if (!targetEntry) {
            TextUtil.printToConsole(`> Position ${posIndex+1} does not exist (${history.length} saved).`);
            return;
        }

        const pawn = targetController.GetPlayerPawn();
        if (!pawn) { TextUtil.printToConsole("> Target player has no pawn."); return; }
        positions.doTeleport(pawn, targetEntry, false, { rememberBack: true });
        Sounds.playSound("teleported");
    }

    private static savePos() {
        const pawn = playersService.getHostPawn();
        if (pawn) positions.savePawnPosition(pawn);
    }

    private static backPos() {
        const pawn = playersService.getHostPawn();
        if (pawn) positions.teleportBack(pawn);
    }

    private static listPos() {
        const history = positions.getHistory();
        TextUtil.printToConsole(`> Total saved positions: ${history.length}`);
        history.forEach((entry, i) => {
            TextUtil.printToConsole(
                `> [${i}] [${playersService.teamLabel(entry.team)}] ;${playersService.setPosCommand(entry, entry)}${TextUtil.positionTags(entry)}`
            );
        });
    }

    private static printPos() {
        const pawn = playersService.getHostPawn();
        if (pawn) {
            const pos = pawn.GetAbsOrigin();
            const ang = pawn.GetEyeAngles();
            TextUtil.printToConsole(playersService.setPosCommand(pos, ang));
        }
    }

    private static printPlayerPos() {
        const players = playersService.getValidPlayers();
        if (players.length === 0) { TextUtil.printToConsole("> No players connected."); return; }
        for (const controller of players) {
            const pawn = controller.GetPlayerPawn();
            if (!playersService.isValidEnt(pawn)) continue;
            const pos = pawn.GetAbsOrigin();
            const ang = pawn.GetEyeAngles();
            const team = controller.GetTeamNumber();
            TextUtil.printToConsole(`[${playersService.teamLabel(team, "SPEC")}] ${controller.GetPlayerName()}: ${playersService.setPosCommand(pos, ang)}`);
        }
    }

    private static clearPos(argStr: string) {
        const history = positions.getHistory();
        if (history.length === 0) {
            TextUtil.printToConsole("> No positions saved for this map.");
            return;
        }
        const val = argStr ? argStr.toString().trim() : "";
        if (val === "") {
            positions.setHistory([]);
            Feedback.report("> Cleared ALL saved positions for this map.", "cleared_all");
        }
        else {
            const index = parseInt(val, 10) - 1;
            if (!isNaN(index) && index >= 0 && index < history.length) {
                history.splice(index, 1);
                positions.setHistory(history);
                Feedback.report(`> Cleared position [${index + 1}].`, "cleared_position");
            }
            else {
                TextUtil.printToConsole(`> Invalid index. Please provide a number between 1 and ${history.length}.`);
                return;
            }
        }
        markers.syncPosTriangles();
    }

    private static listSpawns() {
        let spawns = positions.getSpawns();
        if (spawns.length === 0) { TextUtil.printToConsole("> No spawns found for this map."); return; }
        TextUtil.printToConsole(`> Spawns for ${Instance.GetMapName()}:`);
        spawns.forEach((sp, i) => {
            const pos = `pos(${sp.pos.x.toFixed(1)}, ${sp.pos.y.toFixed(1)}, ${sp.pos.z.toFixed(1)})`;
            const ang = `ang(pitch=${sp.ang.pitch.toFixed(1)}, yaw=${sp.ang.yaw.toFixed(1)})`;
            const color = `color(${sp.color.r},${sp.color.g},${sp.color.b},${sp.color.a})`;
            TextUtil.printToConsole(`> [${i+1}] ${sp.label} : ${pos} ${ang} ${color}`);
        });
    }

    private static swapPositions(argStr: string) {
        const hostPawn = playersService.getHostPawn();
        if (!hostPawn) return;
        let targetPawn = null;
        const arg = argStr ? argStr.toString().trim() : "";
        if (arg !== "") {
            targetPawn = playersService.findPlayerByName(arg)?.GetPlayerPawn() ?? null;
            if (!playersService.isValidEnt(targetPawn)) { TextUtil.printToConsole(`> Swap failed: Could not find player/bot named '${arg}'.`); return; }
        } else {
            const found = bots.findAimedPlayer(hostPawn);
            if (found) targetPawn = found.GetPlayerPawn();
            if (!targetPawn) { TextUtil.printToConsole("> Swap failed: No player directly in crosshair."); return; }
        }
        const hostEntry   = positions.pawnToTeleportEntry(hostPawn);
        const targetEntry = positions.pawnToTeleportEntry(targetPawn);
        positions.doTeleport(hostPawn, targetEntry, false, { rememberBack: true });
        positions.doTeleport(targetPawn, hostEntry, false);
        Feedback.report("> Swapped positions.", "teleported");
    }

    private static teleportTo(argStr: string) {
        const args = TextUtil.splitArgs(argStr);
        if (args.length === 0) { TextUtil.printToConsole("> Usage: tp <target> OR tp <source> <target>"); return; }
        const sourceStr = args.length > 1 ? args[0] : null;
        const targetStr = args.length > 1 ? args[1] : args[0];
        const targetController = playersService.findPlayerByName(targetStr);
        if (!targetController) { TextUtil.printToConsole(`> Could not find target player: ${targetStr}`); return; }
        const targetPawn = targetController.GetPlayerPawn();
        if (!targetPawn) { TextUtil.printToConsole(`> Target ${targetStr} has no valid pawn.`); return; }
        let sourcePawn;
        if (sourceStr) {
            const sourceController = playersService.findPlayerByName(sourceStr);
            if (!sourceController) { TextUtil.printToConsole(`> Could not find source player: ${sourceStr}`); return; }
            sourcePawn = sourceController.GetPlayerPawn();
        } else sourcePawn = playersService.getHostPawn();
        if (!sourcePawn) { TextUtil.printToConsole("> Source player has no pawn."); return; }
        positions.doTeleport(sourcePawn, positions.pawnToTeleportEntry(targetPawn), false, { rememberBack: true });
        Feedback.report(`> Teleported to ${targetController.GetPlayerName()}.`, "teleported");
    }

    private static placeBots(argStr: string) {
        const history = positions.getHistory();
        if (history.length === 0) { TextUtil.printToConsole("> No positions saved for this map."); return; }
        const arg = argStr ? argStr.toString().trim().toUpperCase() : "";
        let teamFilter: PlayableTeam | null = null;
        if (arg === "T") teamFilter = TEAM_T;
        else if (arg === "CT") teamFilter = TEAM_CT;
        else if (arg !== "") { TextUtil.printToConsole("> Usage: placebots [T/CT]"); return; }
        // Every saved position is played by a bot of the team it was saved for; `placebots T` / `placebots CT` only
        // uses the positions saved for that team.
        const entries = history.slice(0, MAX_PLACED_BOTS).filter(e => teamFilter === null || e.team === teamFilter);
        if (entries.length === 0) { TextUtil.printToConsole(`> No positions saved for ${arg}.`); return; }

        // Teamless positions (saved while unassigned / spectating) take any bot that no T / CT position needs.
        const needs = entries.map(e => playersService.isPlayableTeam(e.team ?? 0) ? e.team as PlayableTeam : null);
        botManager.ensure(needs, n => `> Adding ${n} bot(s), waiting for spawn...`).then(() => bots.placeBotsOnHistory(entries));
    }

    private static botPlace() {
        TextUtil.printToConsole("> Adding bot for placement...");
        botManager.add([null]).then((ok) => {
            if (ok) {
                Console.ServerCommand("bot_place");
                Sounds.playSound("click");
            } else {
                Feedback.error("Failed to spawn bot.");
            }
        });
    }

    private static botWeapon(argStr: string) {
        const host = playersService.getHostController();
        if (host) bots.giveWeaponCommand(host, argStr);
    }

    /**
     * The player or bot in the crosshair: a bot is kicked, a player is moved to the spectators watching the host (a spectate
     * session like [TAB]: the player can switch whom it watches, and SPACE brings it back to its spot).
     */
    private static banish() {
        const hostPawn = playersService.getHostPawn();
        if (!hostPawn) return;
        const found = bots.findAimedPlayer(hostPawn);
        if (!found) { Feedback.error("Banish failed: No player in crosshair."); return; }
        const name = found.GetPlayerName();
        if (found.IsBot()) {
            botManager.kick(found);
            TextUtil.printToConsole(`> Banished bot: ${name}`);
        } else {
            const host = hostPawn.GetPlayerController();
            if (!host || !spectator.banish(found, host)) return;
            TextUtil.printToConsole(`> Banished ${name} to the spectators.`);
        }
        Sounds.playSound("success");
    }

    private static spectateStop() {
        if (!spectator.hasSessions()) { TextUtil.printToConsole("> Nobody is spectating."); return; }
        spectator.stopAll("command");
    }

    private static kickBots() {
        bots.clearAllBotStates();
        botManager.kickAll();
        Feedback.click("> Kicked all bots.");
    }

    private static settingsCommand(argStr: string) {
        if (argStr && argStr.trim().startsWith("--addspawn")) {
            positions.handleAddSpawn(argStr.trim().substring("--addspawn".length).trim());
            return;
        }
        if (argStr && argStr.trim().startsWith("--clearspawns")) {
            positions.currentSpawns = [];
            TextUtil.printToConsole(`> Cleared custom spawns for this map.`);
            markers.renderSpawnSquares();
            return;
        }
        // While TEST reads settings.log, its lines are only compared (SettingsTransfer), not applied.
        if (settingsTransfer.captureSettingsLine(argStr)) return;
        const pairs = settings.parseSettingsArgs(argStr);
        if (pairs.length === 0) { settings.printSettingsHelp(); return; }
        const lookup = new Map<string, SettingKey>(SETTING_KEYS.map(k => [k.toLowerCase(), k]));
        for (const { key, raw } of pairs) {
            const canonical = lookup.get(key.toLowerCase());
            if (!canonical) { TextUtil.printToConsole(`> ✗ Unknown setting: "${key}".`); continue; }
            const result = settings.parseSettingValue(canonical, SETTINGS[canonical], raw);
            if (result.error) { TextUtil.printToConsole(result.error); continue; }
            if (result.value === undefined) continue;
            settings.assignSetting(canonical, result.value);
            TextUtil.printToConsole(`> ✓ ${canonical} = ${result.value}`);
            if (isBoolSettingKey(canonical) && typeof result.value === "boolean") settings.applySettingEffect(canonical, result.value);
        }
    }

    /** `-prac_hud`: every menu closes, the settings window and the toolbar too. */
    private static closeHud() {
        ConsoleCommands.closeMenus(false);
        settings.closeSettingsMenu(false);
        toolbar.closeToolbar();
    }

    /** `-practiceutils`: closes every menu, stops playback/scans and removes all entities the script created. */
    private static shutdown() {
        spectator.stopAll("shutdown");
        targetHints.hideAll();
        ConsoleCommands.closeMenus(true);
        ConsoleCommands.stopPlaybackAndRecording();
        ConsoleCommands.hideToolbarAndSettings();
        ConsoleCommands.resetScanState();
        ConsoleCommands.resetGrenadeHistory();
        ConsoleCommands.destroyScriptEntities();
        for (const a of bots.ALL_BOT_ANCHORS) a.anchors.clear();
        floatingTexts.clearFloatingTexts();
        Console.ServerCommand("ent_fire practiceutils* kill");
        markers.resetMarkerState();

        menuInput.updateMenuNav();
    }

    /** Every menu but the settings window and the toolbar; none of them brings the toolbar back. `quiet`: no messages (shutdown). */
    private static closeMenus(quiet: boolean) {
        keypresses.abortPositioning(false);
        replayTransfer.closeMenu(quiet, false);
        replayManager.closeMenu(false);
        positionManager.closeMenu(false);
        csafap.closeMenu(false);
        grenadeVisuals.closeMenu(false);
        if (Menus.isOpen("teleport")) teleportMenu.closeTeleportMenu(false);
        if (Menus.isOpen("weaponMenu")) weapons.closeWeaponMenu();
        lineupMenus.closeLineupAndHistoryMenus();
    }

    private static stopPlaybackAndRecording() {
        recorder.stopAllPlayback();
        countdown.stopCountdown();

        if (recorder.activeRecordSlot !== -1) {
            recorder.activeRecordSlot = -1;
            recorder.activeRecords = [];
            recorder.recordReopenToolbar = false;
        }
    }

    private static hideToolbarAndSettings() {
        if (Menus.isOpen("toolbar")) {
            toolbar.PU_STATE.toolbarOpen = false;
            hudLayouts.setHostHudClass("pu_toolbar", "Hidden", true);
        }
        if (Menus.isOpen("settings")) {
            toolbar.PU_STATE.settingsOpen = false;
            hudLayouts.setHostHudClass("pu_settings", "Hidden", true);
        }
    }

    private static resetScanState() {
        lineupMenus.lastFoundCount = -1;
        lineupMenus.lastProgressTimeSec = -1;
        lineupMenus.scanHintKeepAliveCounter = 0;

        if (scanner.isScanning) {
            scanner.isScanning = false;
            scanner.scanQueue = [];
            scanner.activeProjectiles = [];
            if (scanner.scanPreState) scanner.restoreScanPreState();
        } else {
            scanner.scanPreState = null;
        }
    }

    private static resetGrenadeHistory() {
        grenadeHistoryService.unloadHistory();
        throws.pawnThrowInputTracker.clear();
        csafap.reset();
    }

    private static destroyScriptEntities() {
        for (const name of ["#pos_triangle_*", "#spawn_square_*", MASTER_POSVIS_NAME, "LineupScanUI", "LineupEmptyUI"]) EntityUtil.fireByName(name, "kill");
        for (const name of ["#bridge_*", "#glowproxy_*", "noblind_balloon_*", BEAM_ANCHOR_NAME, BEAM_HELPER_NAME + "*"]) {
            EntityUtil.fireByName(name, "kill");
        }
        for (const a of bots.ALL_BOT_ANCHORS) EntityUtil.fireByName(`${a.prefix}_*`, "kill");
        EntityUtil.fireByName("pu_duck_hint", "kill");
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
        TextUtil.printToConsole(`\n> ═══════════════════════════════════════`);
        TextUtil.printToConsole(`> Available practiceutils commands:`);
        TextUtil.printToConsole(`> ═══════════════════════════════════════`);
        for (const [command, description] of COMMAND_HELP) TextUtil.printToConsole(`> ${command.padEnd(34)} ${description}`);
        TextUtil.printToConsole(`> ═══════════════════════════════════════`);
    }
}

/**
 * Keypress overlay (setting `keypresses`: off / spec-only (default) / on): lights up the HUD keys (`pu_key_*` panels in the layout)
 * while the host holds the matching input. Only class changes are sent, and the state is re-sent periodically
 * so a re-created HUD layout cannot stay out of sync. A key stays lit for RELEASE_HOLD_TICKS ticks after its
 * input is released (pressing it again within that time keeps it lit and restarts the wait), and a press that
 * starts and ends inside a single tick (`+attack;-attack`) still lights it.
 *
 * Position: `keypresses_x` / `keypresses_y` (HUD px from the top-left; the host's own, everybody else's overlay is at KEYPRESS_DEFAULT_X / _Y) are shown as binary numbers:
 * `pu_keys_xb0..12` / `pu_keys_yb0..12` are spacer panels 1, 2, 4 ... 4096 px wide/high that are visible while
 * their bit is set, so every pixel position needs only 26 panels and no per-pixel CSS classes.
 *
 * "Change Position" (settings menu): hides the toolbar, closes the settings menu, enables input capture (the mouse
 * cursor appears) and shows a grey box around the overlay. The box is a button: clicking it picks the overlay up
 * (the box turns red, `+remapmouse`), the mouse deltas received through `pu_mouse_x` / `pu_mouse_y` (several per
 * tick, summed here and applied on the next tick) move it, and the next click anywhere drops it (`-remapmouse`).
 * (The engine only reports clicks, not button down/up, so a hold-and-drag gesture is not possible.)
 * USE confirms, RELOAD aborts; both restore the toolbar and reopen the settings menu.
 *
 * Who sees it: with "on" the host sees its own keys (the state set for all players, shown only on the host's screen). With "on" and
 * "spec-only" a player that spectates (the host too) sees the keys, speed and position of the player or bot it is watching, through
 * its own per-player overrides. (While the host moves the overlay with "Change Position" it is shown in every mode.)
 * A bot that plays a recording back shows the keys stored in it; everybody else is read from the pawn.
 */
class KeypressDisplay {
    private static readonly ROOT_PANEL = "pu_keys";
    private static readonly BOX_PANEL = "pu_keys_box";
    private static readonly CATCHER_PANEL = "pu_keys_catcher";
    private static readonly RESYNC_TICKS = 64;
    private static readonly POSITION_BITS = 13;

    /** The largest x / y the position bits can hold. The screen size is not known to the script, so the overlay is not kept inside it. */
    private static readonly MAX_POSITION = (1 << KeypressDisplay.POSITION_BITS) - 1;

    /** Ticks a key stays lit after its input was released (a press inside that time restarts the count). */
    private static readonly RELEASE_HOLD_TICKS = 4;

    /** Overlay pixels per unit received from pu_mouse_x / pu_mouse_y. Negate a value to invert that axis. */
    private static readonly DRAG_SCALE_X = 1;
    private static readonly DRAG_SCALE_Y = 1;

    /** The host's own overlay (the all-player state; only the host's screen shows the overlay's panel). */
    private readonly ownView = new KeyOverlayView(null);

    /** The host's position bits: its own override of the default position every other player gets. */
    private readonly hostPositionView = new KeyOverlayView(HOST_SLOT);

    /** The overlay of every player that spectates right now, by player slot. */
    private readonly viewerViews = new Map<number, KeyOverlayView>();

    private shownVisible: boolean | null = null;

    private shownBoxText = "";

    private ticksSinceSync = 0;

    private positioning = false;

    /** The overlay is picked up and follows the mouse (box shown in red). */
    private carrying = false;

    /** The settings menu had hidden the toolbar: it comes back with the settings menu (confirm / abort). */
    private reopenToolbar = false;

    /** Working position while positioning (fractional so slow mouse movement is not lost). */
    private dragX = 0;

    private dragY = 0;

    /** Position before positioning started (restored on abort). */
    private startX = 0;

    private startY = 0;

    /** pu_mouse_x / pu_mouse_y fire several times per tick: they are summed here, applied on the next tick, then cleared. */
    private mouseDx = 0;

    private mouseDy = 0;

    get isPositioning(): boolean { return this.positioning; }

    addMouseDelta(dx: number, dy: number) {
        if (!this.carrying) return;
        if (Number.isFinite(dx)) this.mouseDx += dx;
        if (Number.isFinite(dy)) this.mouseDy += dy;
    }

    startPositioning() {
        if (this.positioning) return;
        if (Menus.isActive("scanning") || Menus.isActive("recording") || Menus.isActive("countdown")) {
            Feedback.error("> Cannot change the keypress overlay position right now.");
            return;
        }
        this.startX = this.clamp(SETTINGS.keypresses_x.value);
        this.startY = this.clamp(SETTINGS.keypresses_y.value);
        this.dragX = this.startX;
        this.dragY = this.startY;
        this.carrying = false;
        this.mouseDx = 0;
        this.mouseDy = 0;
        this.reopenToolbar = settings.closeSettingsMenu(false);
        this.positioning = true;
        hudLayouts.getHudLayout()?.SetInputCaptureEnabled(HOST_SLOT, true);
        hudLayouts.updatePersistentOverlay();
    }

    /** Click on the box (pick up) or on the full-screen catcher that exists while the overlay is picked up (drop). */
    handleBoxClick() {
        if (!this.positioning) return;
        if (this.carrying) this.stopCarrying();
        else this.startCarrying();
    }

    private startCarrying() {
        if (this.carrying) return;
        this.carrying = true;
        this.mouseDx = 0;
        this.mouseDy = 0;
        Console.ServerCommand("+remapmouse");
    }

    private stopCarrying() {
        if (!this.carrying) return;
        this.carrying = false;
        this.mouseDx = 0;
        this.mouseDy = 0;
        Console.ServerCommand("-remapmouse");
    }

    /** Ends positioning mode. `confirm` keeps the dragged position, otherwise the old one is restored. */
    private finishPositioning(confirm: boolean, reopenSettings: boolean) {
        if (!this.positioning) return;
        this.stopCarrying();
        this.positioning = false;
        hudLayouts.getHudLayout()?.SetInputCaptureEnabled(HOST_SLOT, false);
        const x = this.clamp(confirm ? this.dragX : this.startX);
        const y = this.clamp(confirm ? this.dragY : this.startY);
        SETTINGS.keypresses_x.value = x;
        SETTINGS.keypresses_y.value = y;
        if (confirm) TextUtil.printToConsole(`> ✓ Keypress overlay position saved. To keep it: settings --keypresses_x ${x} --keypresses_y ${y}`);
        else TextUtil.printToConsole("> Keypress overlay position unchanged.");
        const restoreToolbar = this.reopenToolbar;
        this.reopenToolbar = false;
        hudLayouts.updatePersistentOverlay();
        if (reopenSettings) settings.openSettingsMenu(restoreToolbar);
    }

    /** For script shutdown / closing every menu: leaves positioning mode without reopening the settings menu. */
    abortPositioning(reopenSettings: boolean) { this.finishPositioning(false, reopenSettings); }

    /** Called from the menu input dispatch while positioning is active. */
    handlePositionInput(pawn: CSPlayerPawn) {
        if (pawn.WasInputJustPressed(CSInputs.USE)) this.finishPositioning(true, true);
        else if (pawn.WasInputJustPressed(CSInputs.RELOAD)) this.finishPositioning(false, true);
    }

    private clamp(v: number): number { return Math.round(MathUtil.clamp(v, 0, KeypressDisplay.MAX_POSITION)); }

    /** Sets a class on a panel for one view (and remembers it: only changes are sent). */
    private setClass(layout: HudLayout, view: KeyOverlayView, panelId: string, cls: string, on: boolean) {
        const key = `${panelId}.${cls}`;
        if (view.sent.get(key) === on) return;
        view.sent.set(key, on);
        if (view.slot === null) layout.SetHasClass(panelId, cls, on);
        else layout.SetHasClassForPlayer(view.slot, panelId, cls, on);
    }

    private setText(layout: HudLayout, view: KeyOverlayView, panelId: string, varName: string, text: string) {
        const key = `${panelId}.${varName}`;
        if (view.texts.get(key) === text) return;
        view.texts.set(key, text);
        if (view.slot === null) layout.SetDialogVariableString(panelId, varName, text);
        else layout.SetDialogVariableStringForPlayer(view.slot, panelId, varName, text);
    }

    private applyDrag() {
        if (this.carrying) {
            this.dragX = MathUtil.clamp(this.dragX + this.mouseDx * KeypressDisplay.DRAG_SCALE_X, 0, KeypressDisplay.MAX_POSITION);
            this.dragY = MathUtil.clamp(this.dragY + this.mouseDy * KeypressDisplay.DRAG_SCALE_Y, 0, KeypressDisplay.MAX_POSITION);
        }
        this.mouseDx = 0;
        this.mouseDy = 0;
    }

    /** Horizontal (x/y) speed in whole units per second, shown in the free space left of W (the "u/s" label is static in the layout). */
    private syncSpeed(layout: HudLayout, view: KeyOverlayView, pawn: CSPlayerPawn | null) {
        let speed = 0;
        if (pawn !== null) {
            const v = pawn.GetAbsVelocity();
            speed = Math.round(Math.hypot(v.x, v.y));
            if (!Number.isFinite(speed)) speed = 0;
        }
        this.setText(layout, view, KeypressDisplay.ROOT_PANEL, "keys_speed", `${speed}`);
    }

    /** Decimal places of the X / Y / Z readout: "-9999.99" is the widest text the cell right of W holds. */
    private static readonly COORD_DECIMALS = 2;

    private static formatCoord(value: number): string {
        if (!Number.isFinite(value)) return "--";
        const text = value.toFixed(KeypressDisplay.COORD_DECIMALS);
        return Number(text) === 0 ? text.replace("-", "") : text;
    }

    /** X / Y / Z world position of the pawn (three rows), shown in the free space right of W. */
    private syncCoords(layout: HudLayout, view: KeyOverlayView, pawn: CSPlayerPawn | null) {
        let x = "--";
        let y = "--";
        let z = "--";
        if (pawn !== null) {
            const pos = pawn.GetAbsOrigin();
            x = KeypressDisplay.formatCoord(pos.x);
            y = KeypressDisplay.formatCoord(pos.y);
            z = KeypressDisplay.formatCoord(pos.z);
        }
        this.setText(layout, view, KeypressDisplay.ROOT_PANEL, "keys_x", x);
        this.setText(layout, view, KeypressDisplay.ROOT_PANEL, "keys_y", y);
        this.setText(layout, view, KeypressDisplay.ROOT_PANEL, "keys_z", z);
    }

    /** The overlay's position (the host's own, everybody else's is the default one) and the positioning box (only ever used by the host). */
    private syncPosition(layout: HudLayout) {
        const view = this.ownView;
        const x = this.positioning ? this.clamp(this.dragX) : this.clamp(SETTINGS.keypresses_x.value);
        const y = this.positioning ? this.clamp(this.dragY) : this.clamp(SETTINGS.keypresses_y.value);
        for (let bit = 0; bit < KeypressDisplay.POSITION_BITS; bit++) {
            this.setClass(layout, view, `pu_keys_xb${bit}`, "On", ((KEYPRESS_DEFAULT_X >> bit) & 1) === 1);
            this.setClass(layout, view, `pu_keys_yb${bit}`, "On", ((KEYPRESS_DEFAULT_Y >> bit) & 1) === 1);
            this.setClass(layout, this.hostPositionView, `pu_keys_xb${bit}`, "On", ((x >> bit) & 1) === 1);
            this.setClass(layout, this.hostPositionView, `pu_keys_yb${bit}`, "On", ((y >> bit) & 1) === 1);
        }
        this.setClass(layout, view, KeypressDisplay.BOX_PANEL, "On", this.positioning);
        this.setClass(layout, view, KeypressDisplay.BOX_PANEL, "Selected", this.positioning && this.carrying);
        this.setClass(layout, view, KeypressDisplay.CATCHER_PANEL, "On", this.positioning && this.carrying);
        const text = this.positioning ? `X ${x}   Y ${y}` : "";
        if (text !== this.shownBoxText) {
            this.shownBoxText = text;
            layout.SetDialogVariableString(KeypressDisplay.BOX_PANEL, "keys_pos", text);
        }
    }

    /** Shows the speed and position of `pawn` and the keys of `inputs` (a `CSInputs` bit mask) in one view. */
    private renderView(layout: HudLayout, view: KeyOverlayView, pawn: CSPlayerPawn | null, inputs: number) {
        this.syncSpeed(layout, view, pawn);
        this.syncCoords(layout, view, pawn);
        for (const { panelId, input } of KEYPRESS_KEYS) {
            const down = (inputs & input) !== 0;
            const left = view.holdLeft.get(panelId) ?? 0;
            view.holdLeft.set(panelId, down ? KeypressDisplay.RELEASE_HOLD_TICKS : Math.max(0, left - 1));
            this.setClass(layout, view, panelId, "Pressed", down || left > 0);
        }
    }

    /**
     * The overlay of everybody who spectates: what the watched player or bot does. A bot that plays a recording back shows the keys
     * of the recording, everybody else is read from the pawn. A viewer that stops watching gets the plain state back.
     */
    private updateViewers(layout: HudLayout, watching: { slot: number, pawn: CSPlayerPawn }[]) {
        for (const [slot, view] of this.viewerViews) {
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
            // The host's panel is switched with its own settings (below); everybody else's is only open while it watches.
            if (slot !== HOST_SLOT) this.setClass(layout, view, KeypressDisplay.ROOT_PANEL, "Hidden", false);
            this.renderView(layout, view, pawn, botPlayback.getPlaybackInputs(pawn) ?? readInputs(pawn));
        }
    }

    /** Takes back everything `updateViewers` set for one player (no value: back to the all-player state). */
    private clearViewer(layout: HudLayout, slot: number) {
        for (const key of KEYPRESS_KEYS) layout.SetHasClassForPlayer(slot, key.panelId, "Pressed");
        for (const name of ["keys_speed", "keys_x", "keys_y", "keys_z"]) {
            layout.SetDialogVariableStringForPlayer(slot, KeypressDisplay.ROOT_PANEL, name);
        }
        if (slot !== HOST_SLOT) layout.SetHasClassForPlayer(slot, KeypressDisplay.ROOT_PANEL, "Hidden");
    }

    update(pawn: CSPlayerPawn | null | undefined) {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        if (++this.ticksSinceSync >= KeypressDisplay.RESYNC_TICKS) {
            this.ticksSinceSync = 0;
            this.ownView.resend();
            this.hostPositionView.resend();
            for (const view of this.viewerViews.values()) view.resend();
            this.shownVisible = null;
            this.shownBoxText = "";
        }
        if (this.positioning) this.applyDrag();
        const mode = SETTINGS.keypresses.value;
        const watching = mode !== KEYPRESS_OFF ? spectator.getWatched() : [];
        const hostSpectating = spectator.isSpectating(HOST_SLOT);
        const showOwn = mode === KEYPRESS_ON || this.positioning;
        // While the host spectates, its panel is only there once it watches somebody (before and after it would show stale values).
        const hostVisible = hostSpectating ? watching.some(w => w.slot === HOST_SLOT) : showOwn;
        if (this.shownVisible !== hostVisible) {
            this.shownVisible = hostVisible;
            // The host's panel (everybody else's is opened per viewer, see updateViewers).
            layout.SetHasClassForPlayer(HOST_SLOT, KeypressDisplay.ROOT_PANEL, "Hidden", !hostVisible);
        }
        this.syncPosition(layout);
        this.updateViewers(layout, watching);
        // While the host spectates, its panel shows what it watches (see updateViewers) instead of its own keys.
        if (!showOwn || hostSpectating) return;
        const livePawn = pawn && pawn.IsValid() ? pawn : null;
        this.renderView(layout, this.ownView, livePawn, livePawn !== null ? readInputs(livePawn) : 0);
    }
}

/** What one overlay shows and what was last sent for it, so that only changes go to the HUD. `slot` null: the all-player state. */
class KeyOverlayView {
    /** Last class state sent per panel (`Pressed` for keys, `On` for position bits). */
    readonly sent = new Map<string, boolean>();

    /** Last text sent per dialog variable. */
    readonly texts = new Map<string, string>();

    /** Per key: ticks left until it is shown as released (reset to RELEASE_HOLD_TICKS on every tick the input is down). */
    readonly holdLeft = new Map<string, number>();

    constructor(readonly slot: number | null) {}

    /** Forgets what was sent, so that everything is sent again. */
    resend() {
        this.sent.clear();
        this.texts.clear();
    }
}

/** What a player carries (see WeaponService.loadoutOf): kept over a respawn by spectating and by the team switch. */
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
    /** The team class last put on the hint line (the colour of its side lines). */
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
 * Spectate a player or bot: aim at it from up to MAX_DISTANCE units and press SHOW_SCORES.
 *
 * The viewer joins the spectators, its old pawn is parked out of sight, and its observer pawn is pointed at the target in first
 * person (`SetObserverTarget` + `CSObserverMode.IN_EYE`). After that the game's own spectator controls are left alone
 * (left/right click switch the player). Changing the observer mode (SPACE) leaves: the viewer rejoins its old team and,
 * once the game has respawned it, is put back on its old spot with its old rifle, pistol, grenades and active weapon.
 * A team change by the player itself and the `spectate_stop` command leave as well.
 *
 * Sessions are per player slot. Only the host has menus: its toolbar is closed while spectating and comes back after.
 */
class ObserverSpectator {
    /** How close the target must be (also decides when the hint under the target text shows). */
    static readonly MAX_DISTANCE = 2500;
    /** The observer pawn may only appear a tick or more after the team change. */
    /** Where the old pawn waits, far outside the map. */
    static readonly PARK_POSITION: Vec3 = { x: 50000, y: 50000, z: -50000 };
    private static readonly ZERO: Vec3 = { x: 0, y: 0, z: 0 };
    private static readonly JOIN_TIMEOUT = 1.5;
    /** Ticks to wait at most, after a player's death, for the game to move it to the spectators it picked in the team menu. */
    private static readonly SPECTATOR_WAIT_TICKS = 128;
    private static readonly RETURN_TIMEOUT = 5;
    private static readonly HINT_RESYNC_TICKS = 64;
    private static readonly HINT_PANEL = "pu_hint";
    /** Blurred, dotted background behind the hint text (a separate panel, like the game's own blurred panels). */
    private static readonly HINT_BG_PANEL = "pu_hint_bg";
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
            const watched = playersService.getValidPlayers().find(c => c.GetPlayerPawn() === s.lastTarget)?.GetPlayerPawn();
            if (playersService.isValidEnt(watched) && watched.IsAlive()) out.push({ slot, pawn: watched });
        }
        return out;
    }

    /** Once per tick. */
    update(now: number) {
        for (const [slot, session] of [...this.sessions]) {
            try {
                this.tickSession(slot, session, now);
            } catch (error) {
                this.report("update", error);
                this.finish(slot, session, "error");
            }
        }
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
        for (const controller of playersService.getValidPlayers()) {
            if (controller.IsBot() || this.sessions.has(controller.GetPlayerSlot())) continue;
            const pawn = controller.GetPlayerPawn();
            if (!playersService.isValidEnt(pawn) || !pawn.IsAlive()) continue;
            if (!pawn.WasInputJustPressed(CSInputs.SHOW_SCORES)) continue;
            // SHOW_SCORES is also the scoreboard key: without a target in reach it is not a request, so nothing is reported.
            const target = bots.findAimedPlayer(pawn, ObserverSpectator.MAX_DISTANCE);
            if (target && target !== controller) this.tryStart(controller, pawn, target, false, now);
        }
    }

    /** Banish: the player goes to the spectators watching `watch` (the host), and stays there even if nobody can be watched. */
    banish(viewer: CSPlayerController, watch: CSPlayerController): boolean {
        const pawn = viewer.GetPlayerPawn();
        if (!playersService.isValidEnt(pawn) || !pawn.IsAlive() || this.sessions.has(viewer.GetPlayerSlot())) return false;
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
        if (!playersService.isValidEnt(pawn) || !pawn.IsAlive()) { Feedback.toPlayer(slot, "Can't spectate: you are not alive.", "error"); return; }
        const target = name ? playersService.findPlayerByName(name) : bots.findAimedPlayer(pawn, ObserverSpectator.MAX_DISTANCE);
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
        if (!playersService.isValidEnt(targetPawn) || !targetPawn.IsAlive()) return fail("Can't spectate: target is dead.");
        if (!playersService.isPlayableTeam(team)) return fail("Can't spectate: join a team first.");
        // Everybody who is about to be recorded is frozen in place, so nobody may leave their body now.
        if (Menus.isActive("recordCountdown")) return fail("Can't spectate during the record countdown.");
        // Only the host has menus; they must be closed (the toolbar is closed by the spectate itself).
        if (slot === HOST_SLOT && Menus.isBlocked("spectateEnter")) return fail("Can't spectate: close the menu first.");

        // A replay countdown keeps running while spectating; its freeze (the body is parented to the world) must not follow the body.
        if (slot === HOST_SLOT && Menus.isActive("countdown")) playersService.togglePlayerFreeze(false, [pawn]);
        // Registered before the team change, so every way out below goes through finish().
        const session = this.beginSession(viewer, pawn, target, staysSpectator, team, positions.pawnToTeleportEntry(pawn), weapons.loadoutOf(pawn), now);
        TextUtil.printToConsoleDebug(`[spectate] ${viewer.GetPlayerName()} -> ${target.GetPlayerName()}: joining the spectators (team ${team})`);
        // The switch kills the pawn, and the death sound and animation belong to the place it dies at: it is moved out of
        // earshot and sight first. (The position to come back to was saved above.)
        pawn.Teleport({ position: ObserverSpectator.PARK_POSITION, velocity: ObserverSpectator.ZERO });
        try {
            viewer.JoinTeam(TEAM_SPECTATOR);
        } catch (error) {
            this.report("JoinTeam", error);
            this.unpark(session);
            this.finish(slot, session, "join-error");
            return false;
        }
        return true;
    }

    /**
     * OnPlayerKill: a player who joins the spectators itself (team menu) gets a session too, with the same view, bar and way
     * back (SPACE, spectate_stop, picking a team) as one started with [TAB]. The game kills the pawn for it and moves the
     * player a little later ("is joining the Spectators"); the team change event is not reliable for this, so a human who
     * dies and is on the spectators shortly after has joined them. Its spot comes from its state history, its loadout from
     * the last tick it was alive (the game strips the body before the death is reported).
     */
    onPlayerKill(body: CSPlayerPawn) {
        const viewer = body.GetOriginalPlayerController();
        const oldTeam = body.GetTeamNumber();
        if (!playersService.isValidEnt(viewer) || viewer.IsBot() || !playersService.isPlayableTeam(oldTeam)) return;
        const slot = viewer.GetPlayerSlot();
        // The script's own team changes ([TAB], banish) already belong to a session.
        if (this.sessions.has(slot)) return;
        const last = playersService.stateHistoryOf(slot).at(-1);
        const saved = last ? positions.stateToTeleportEntry(last) : positions.pawnToTeleportEntry(body);
        const kit = weapons.lastLoadoutOf(slot);
        // An ordinary death ends with the respawn instead.
        const moved = () => !viewer.IsValid() || viewer.GetTeamNumber() !== oldTeam || body.IsAlive();
        scheduler.waitUntil(moved, ObserverSpectator.SPECTATOR_WAIT_TICKS).then(() => {
            if (!viewer.IsValid() || this.sessions.has(slot) || viewer.GetTeamNumber() !== TEAM_SPECTATOR) return;
            TextUtil.printToConsoleDebug(`[spectate] ${viewer.GetPlayerName()}: joined the spectators itself (team ${oldTeam})`);
            this.beginSession(viewer, body, null, true, oldTeam, saved, kit, Instance.GetGameTime());
        });
    }

    /** Registers a session for a viewer that is joining (or has just joined) the spectators. */
    private beginSession(viewer: CSPlayerController, body: CSPlayerPawn, target: CSPlayerController | null, staysSpectator: boolean,
                         team: PlayableTeam, saved: TeleportEntry, kit: Loadout | null, now: number): SpectateSession {
        const slot = viewer.GetPlayerSlot();
        const toolbarWasOpen = slot === HOST_SLOT && toolbar.hideToolbarForMenu();
        const session: SpectateSession = {
            viewer, target, staysSpectator,
            body, bodyHidden: false,
            phase: "joining", since: now, pawnSeen: false, graceTicks: 1, lastTarget: undefined, direction: 1, bodyJumps: 0, hintTeam: -1,
            team, saved, kit, noclip: body.IsAlive() && body.IsNoclipping(),
            reopenToolbar: toolbarWasOpen ? toolbar.selectionSnapshot() : null,
            hintTicks: 0,
        };
        this.sessions.set(slot, session);
        hudLayouts.updatePersistentOverlay();
        glow.updatePawnGlow(viewer);
        return session;
    }

    /** The team change did not happen, so the pawn is still alive: back to where it was taken from. */
    private unpark(s: SpectateSession) {
        if (!s.body.IsValid() || !s.body.IsAlive()) return;
        try {
            positions.doTeleport(s.body, s.saved, false);
        } catch (error) {
            this.report("unpark", error);
        }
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
            const watched = playersService.isValidEnt(observer) ? this.aim(s, observer) : null;
            if (watched) {
                s.phase = "watching";
                s.since = now;
                this.showHint(slot, s);
                TextUtil.printToConsole(`> Spectating ${watched.GetPlayerController()?.GetPlayerName() ?? "a player"}. Switch the observer mode (SPACE) to leave, or run spectate_stop.`);
                return;
            }
        }
        if (now - s.since <= ObserverSpectator.JOIN_TIMEOUT) return;
        if (s.viewer.GetTeamNumber() !== TEAM_SPECTATOR) {
            // Nothing changed for the player: no pawn was lost, so there is nothing to put back.
            Feedback.error("Can't join the spectators.");
            TextUtil.printToConsole("> Check mp_spectators_max and mp_allowspectators.");
            this.unpark(s);
            this.finish(slot, s, "join-refused");
            return;
        }
        // A player who joined the spectators itself stays there when nobody can be watched (only the session ends).
        if (s.staysSpectator) { this.finish(slot, s, "nobody-to-watch"); return; }
        Feedback.error("Can't spectate this target.");
        this.leave(slot, "observe-failed");
    }

    private tickWatching(slot: number, s: SpectateSession, now: number) {
        const team = s.viewer.GetTeamNumber();
        if (team !== TEAM_SPECTATOR) {
            // The player picked a team itself (team menu): nothing to join, only the old spot to go back to.
            if (!playersService.isPlayableTeam(team)) { this.finish(slot, s, "team-changed"); return; }
            s.team = team;
            this.beginReturn(slot, s, now, false, "team-changed");
            return;
        }
        const observer = s.viewer.GetObserverPawn();
        if (playersService.isValidEnt(observer) && !this.keepViewing(slot, s, observer)) return;
        // The game's own hint line comes back with a layout reload: say it again now and then.
        if (++s.hintTicks % ObserverSpectator.HINT_RESYNC_TICKS === 0) this.showHint(slot, s);
    }

    private tickReturning(slot: number, s: SpectateSession, now: number) {
        const pawn = s.viewer.GetPlayerPawn();
        if (playersService.isValidEnt(pawn) && pawn.IsAlive() && s.viewer.GetTeamNumber() === s.team) {
            // One tick after it appeared, so the spawn's own setup is done.
            if (!s.pawnSeen) { s.pawnSeen = true; return; }
            this.restore(s, pawn);
            this.finish(slot, s, "restored");
            return;
        }
        s.pawnSeen = false;
        if (now - s.since <= ObserverSpectator.RETURN_TIMEOUT) return;
        Feedback.error("Not respawned: pick a team to play again.");
        this.finish(slot, s, "respawn-timeout");
    }

    /** Longest run of jumps over the body without a normal view in between before the session gives up. */
    private static readonly MAX_BODY_JUMPS = 4;

    /**
     * Checks what the observer looks at. The dead body of the viewer is no view (it has no first person): the view jumps
     * over it, in the direction the player is cycling. Any other change of the observer mode ends the session.
     * Returns false when it ended.
     */
    private keepViewing(slot: number, s: SpectateSession, observer: NonNullable<ReturnType<CSPlayerController["GetObserverPawn"]>>): boolean {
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

    private jumpOverBody(slot: number, s: SpectateSession, observer: NonNullable<ReturnType<CSPlayerController["GetObserverPawn"]>>): boolean {
        const others = this.livingPawns(s);
        if (others.length === 0 || ++s.bodyJumps > ObserverSpectator.MAX_BODY_JUMPS) {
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
        TextUtil.printToConsoleDebug(`[spectate] the view was on the dead body: moved ${s.direction === 1 ? "up" : "down"}`);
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
        return playersService.getValidPlayers()
            .filter(c => c !== s.viewer)
            .sort((a, b) => a.GetPlayerSlot() - b.GetPlayerSlot())
            .map(c => c.GetPlayerPawn())
            .filter((pawn): pawn is CSPlayerPawn => playersService.isValidEnt(pawn) && pawn.IsAlive() && pawn !== s.body);
    }

    /**
     * Points the observer view at the target in first person (the start only). A player who joined the spectators itself
     * falls back to whoever its observer already watches, else the first living player. Returns the pawn now watched, or null.
     */
    private aim(s: SpectateSession, observer: NonNullable<ReturnType<CSPlayerController["GetObserverPawn"]>>): CSPlayerPawn | null {
        const current = observer.GetObserverTarget();
        let targetPawn = s.target?.GetPlayerPawn();
        if (s.staysSpectator && !(playersService.isValidEnt(targetPawn) && targetPawn.IsAlive())) {
            const living = this.livingPawns(s);
            targetPawn = living.find(pawn => pawn === current) ?? living[0];
        }
        if (!playersService.isValidEnt(targetPawn) || !targetPawn.IsAlive()) return null;
        const accepted = current === targetPawn || observer.SetObserverTarget(targetPawn);
        if (accepted) s.lastTarget = targetPawn;
        if (observer.GetObserverMode() !== CSObserverMode.IN_EYE) observer.SetObserverMode(CSObserverMode.IN_EYE);
        return accepted ? targetPawn : null;
    }

    /**
     * Joining the spectators leaves the old pawn lying in the level, with its gloves and glow. It must NOT be removed:
     * the controller keeps pointing at it and the game reuses it on the respawn, so removing it crashed the game when
     * the player rejoined a team. It is parked far away and frozen to the world instead (what is attached to it, the
     * gloves and the glow proxies, goes with it), and released again before the player rejoins.
     */
    private hideBody(s: SpectateSession) {
        if (s.bodyHidden || !s.body.IsValid()) return;
        s.bodyHidden = true;
        s.body.Teleport({ position: ObserverSpectator.PARK_POSITION, velocity: ObserverSpectator.ZERO });
        // Teleport first, parent second: a parented entity's position is relative to its parent.
        if (playersService.isValidEnt(playersService.worldEntity)) s.body.SetParent(playersService.worldEntity);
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
        TextUtil.printToConsoleDebug(`[spectate] ${s.viewer.GetPlayerName()}: leaving (${reason})`);
        if (!joinTeam || s.viewer.GetTeamNumber() === s.team) return;
        try {
            s.viewer.JoinTeam(s.team);
        } catch (error) {
            this.report("JoinTeam (back)", error);
            this.finish(slot, s, "join-back-error");
        }
    }

    /** Ends the session for good. Safe to call whatever state it is in. */
    private finish(slot: number, s: SpectateSession, reason: string) {
        this.hideHint(slot);
        this.showBody(s);
        // The glow was off while the viewer spectated.
        if (s.viewer.IsValid()) glow.updatePawnGlow(s.viewer);
        if (this.sessions.get(slot) === s) this.sessions.delete(slot);
        TextUtil.printToConsoleDebug(`[spectate] slot ${slot}: session ended (${reason})`);
        if (s.reopenToolbar && s.viewer.IsValid()) {
            // Back exactly as it was left: the focus too (it used to land on the button row every time).
            toolbar.reopenToolbarWith(s.reopenToolbar);
            s.reopenToolbar = null;
        }
        hudLayouts.updatePersistentOverlay();
    }

    private restore(s: SpectateSession, pawn: CSPlayerPawn) {
        try {
            positions.doTeleport(pawn, s.saved, false);
            if (s.kit) weapons.giveLoadout(pawn, s.kit);
            if (s.noclip) playersService.setNoclip(pawn, true);
        } catch (error) {
            this.report("restore", error);
        }
    }

    // ---- hint line (per player) -------------------------------------------------------------
    /**
     * Our own line sits on the game's spectator hint at the bottom edge and covers it. The `Spectating` class gives it the
     * width of the game's player bar, whose team coloured side lines it continues; `TeamT` switches them to the T colour.
     */
    private showHint(slot: number, s: SpectateSession) {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        layout.SetDialogVariableStringForPlayer(slot, ObserverSpectator.HINT_PANEL, "hint_text", ObserverSpectator.HINT_TEXT);
        layout.SetHasClassForPlayer(slot, ObserverSpectator.HINT_PANEL, "Spectating", true);
        layout.SetHasClassForPlayer(slot, ObserverSpectator.HINT_BG_PANEL, "Spectating", true);
        s.hintTeam = -1;
        this.setHintTeam(slot, s, (s.lastTarget ?? s.target?.GetPlayerPawn())?.GetTeamNumber() ?? TEAM_CT);
    }

    private setHintTeam(slot: number, s: SpectateSession, team: number) {
        if (s.hintTeam === team) return;
        s.hintTeam = team;
        const layout = hudLayouts.getHudLayout();
        if (layout) layout.SetHasClassForPlayer(slot, ObserverSpectator.HINT_BG_PANEL, "TeamT", team === TEAM_T);
    }

    private hideHint(slot: number) {
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        // No value: back to the all-player state.
        layout.SetDialogVariableStringForPlayer(slot, ObserverSpectator.HINT_PANEL, "hint_text");
        layout.SetHasClassForPlayer(slot, ObserverSpectator.HINT_PANEL, "Spectating");
        layout.SetHasClassForPlayer(slot, ObserverSpectator.HINT_BG_PANEL, "Spectating");
        layout.SetHasClassForPlayer(slot, ObserverSpectator.HINT_BG_PANEL, "TeamT");
    }

    private report(where: string, error: unknown) {
        TextUtil.printToConsole(`> Spectate error (${where}): ${error}`);
    }
}

/**
 * The lines under the game's "Enemy: ..." text: what the player or bot in the crosshair offers. [TAB] spectates anybody within
 * reach; [USE] (give the held weapon) only works on bots, so only for those the line is shown. A line whose setting is off
 * (tab_spectate, use_equip_weapon) is not shown; with nothing to offer there is no text at all.
 */
class TargetHints {
    private static readonly PANEL = "pu_target_hint";
    /**
     * How long the same target has to stay in the crosshair before the text comes up, and how long the text stays after the
     * target left it. Both measured from 60 fps recordings of the game's own "Enemy: ..." text next to this one:
     * with 0.5s / 0s ours came up 8 frames (0.13s) after the game's text and went away 4 to 6 frames (about 0.07s) before it.
     * Checked again at host_timescale 0.1 (where one server tick, 1/64s, is about 9 video frames): the delays are counted in game
     * time, like the game's own, and with 0.375s / 0.07s ours still came up and went away one tick (about 0.016s) before the
     * game's text. So both are one tick longer now: 25 ticks (0.390625s) and 6 ticks (0.09375s), the values below sit between
     * the tick before and that tick, because the script only runs on ticks.
     */
    private static readonly SHOW_DELAY = 0.385;
    private static readonly HIDE_DELAY = 0.086;
    /** The layout can be reloaded without telling the script: everything is sent again now and then. */
    private static readonly RESYNC_TICKS = 128;

    private ticks = 0;
    /** What the panel of each player was last told. */
    private shown = new Map<number, { show: boolean, spectate: boolean, bot: boolean }>();
    /** Since when each player has had the same target in the crosshair. */
    private aiming = new Map<number, { target: number, since: number }>();
    /** Since when each player has had nobody in the crosshair (only while the text is still up). */
    private lost = new Map<number, number>();

    /**
     * The delays are counted here and not with a CSS transition-delay: the panel is only told to show once the target has been
     * in the crosshair long enough, and told to hide a moment after it left, so the only timing left to CSS is the short slide.
     */
    update() {
        this.ticks++;
        const layout = hudLayouts.getHudLayout();
        if (!layout) return;
        if (this.ticks % TargetHints.RESYNC_TICKS === 0) this.shown.clear();
        const now = Instance.GetGameTime();

        const seen = new Set<number>();
        for (const controller of playersService.getValidPlayers()) {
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
                show = now - aim.since >= TargetHints.SHOW_DELAY;
            } else {
                this.aiming.delete(slot);
                if (last?.show) {
                    let lostAt = this.lost.get(slot);
                    if (lostAt === undefined) { lostAt = now; this.lost.set(slot, lostAt); }
                    show = now - lostAt < TargetHints.HIDE_DELAY;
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
        const layout = hudLayouts.getHudLayout();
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
        if (spectator.isSpectating(slot) || !playersService.isPlayableTeam(controller.GetTeamNumber())) return none;
        const pawn = controller.GetPlayerPawn();
        if (!playersService.isValidEnt(pawn) || !pawn.IsAlive()) return none;
        // Only offered where it would work: the same checks as the actions themselves (menus exist for the host only).
        const host = slot === HOST_SLOT;
        if (host && Menus.isBlocked("spectateEnter")) return none;
        const target = bots.findAimedPlayer(pawn, ObserverSpectator.MAX_DISTANCE);
        if (!target || target === controller) return none;
        const targetPawn = target.GetPlayerPawn();
        if (!playersService.isValidEnt(targetPawn) || !targetPawn.IsAlive()) return none;
        const bot = equipOn && target.IsBot() && !(host && Menus.isBlocked("botWeaponEquip"));
        if (!spectateOn && !bot) return none;
        return { target: target.GetPlayerSlot(), spectate: spectateOn, bot };
    }
}

/** The per-tick think function. */
class GameLoop {
    private static lastWeaponMenuRefresh = 0;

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
        scheduler.runSchedulerTick();
        const pawn = playersService.getHostPawn();
        const now = Instance.GetGameTime();

        countdown.updateCountdown(now);
        replayTransfer.update(now);
        settingsTransfer.update(now);
        crosshairReader.update();
        spectator.update(now);
        nadeFollow.update(now);

        if (scanner.isScanning) {
            GameLoop.tickWhileScanning(pawn, now);
        } else {
            targetHints.update();
            GameLoop.tickNormally(pawn, now);
            // Frozen during a scan: the host does not move, and the overlay shows the last values.
            keypresses.update(pawn);
        }
    }

    /** While a lineup scan runs only the scan itself (with its progress panel), the state history and menu input are serviced. */
    private static tickWhileScanning(pawn: CSPlayerPawn | null | undefined, now: number) {
        hudFeed.activeReplayTime = null;
        playersService.updateStateHistories();
        if (pawn) menuInput.dispatchMenuInput(pawn);
        scanner.drawZonesWhileScanning();
        scanner.processScanPhysics(now);
    }

    private static tickNormally(pawn: CSPlayerPawn | null | undefined, now: number) {
        recorder.updateExecuteState(pawn, now);
        recorder.refreshRecordLabel(now);
        playersService.updateStateHistories();
        csafap.sampleHost(now);
        weapons.updateLastLoadouts();
        throws.updateAllPawnThrowInputs();
        counterStrafes.update(now);
        floatingTexts.updateFloatingTexts();
        grenadeHistoryService.updateGrenadeHistoryTracking();

        if (pawn && lineupMenus.isWaitingForReference) throws.trackAndCatchReferenceThrow(pawn);

        if (pawn) throws.processGrenades(now);
        flashbangs.updateFlashbangTracking();
        spottedService.updateSpottedDetection(now);
        if (pawn) menuInput.dispatchMenuInput(pawn);
        throws.pruneDeadEntities();
        scanner.drawTargetZone(pawn);
        scanner.drawLineupOverlay();
        grenadeHistoryService.drawGrenadeHistoryTrail();
        replayManager.drawPaths();
        positionManager.drawMarks();
        csafap.update(now);
        scanner.processScanPhysics(now);

        markers.processMarkerInteractions();
        markers.processMarkerQueues();
        bots.processBotWeaponEquip();

        cvars.syncCvarsFromEngine();

        GameLoop.refreshWeaponMenusPeriodically(now);

        settings.tickSettingsSync();
        hudFeed.updateHudMessages();
        settingsWindow.tickFeed();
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
        for (const controller of playersService.getValidPlayers()) {
            const pawn = controller.GetPlayerPawn();
            if (!playersService.isValidEnt(pawn)) continue;
            for (const [input, name] of GameLoop.LOGGED_INPUTS) {
                if (pawn.WasInputJustPressed(input))  TextUtil.printToConsoleDebug(`[input] ${controller.GetPlayerName()}: +${name}`);
                if (pawn.WasInputJustReleased(input)) TextUtil.printToConsoleDebug(`[input] ${controller.GetPlayerName()}: -${name}`);
            }
        }
    }

    private static refreshWeaponMenusPeriodically(now: number) {
        if (now - GameLoop.lastWeaponMenuRefresh < WEAPON_MENU_REFRESH_INTERVAL) return;
        GameLoop.lastWeaponMenuRefresh = now;
        weapons.refreshOpenWeaponMenus();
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
type ModelEntity = Entity & { GetModelName?(): string, GetModelScale?(): number, GetColor?(): Color4 };
/** A single prop, or both doors of a pair: spawned in one `Entities.Spawn` call. */
type PropSpawnJob = { snaps: PropSnapshot[], resolve: (result: { placed: number, failed: number }) => void };
type SpawnKeyValues = Parameters<typeof Entities.Spawn>[0][number];

/**
 * Brings back map props that were destroyed (e.g. the breakable windows on Nuke, breakable doors) without restarting the match.
 * The map's prop_dynamic and prop_door_rotating entities are recorded ONCE, when the script first activates.
 * - "Repair Props" respawns every recorded prop whose current entity is gone AND that has no stand-in on its spot: a prop of
 *   the same model within MATCH_DIST units of the recorded origin (e.g. the map's own prop after a round restart).
 * - "Autorepair Props" (setting `autorepair_props`) respawns a recorded prop as soon as it fires OnKilled, the original as well as
 *   every copy the script placed.
 * Both go through one spawn queue that spawns copies side by side; a spot that already has a copy queued is never queued twice.
 * Double doors (two prop_door_rotating found side by side at startup, see `pairDoors`) are restored as a pair: if one of them
 * needs fixing, the other is removed too and both are respawned together, linked again with `slavename`.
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
    private static readonly MATCH_DIST = 2;
    /** Props the script makes itself (position preview, glow bridges / proxies, noblind balloons): never recorded. */
    private static readonly SCRIPT_NAME_PREFIXES = [MASTER_POSVIS_NAME, "#bridge_", "#glowproxy_", "noblind_balloon_"];
    /**
     * Double door detection (a script cannot read `slavename`): two prop_door_rotating with the same model, hinges at the
     * same height and at most PAIR_MAX_DIST apart, facing opposite ways (yaw 180 +- PAIR_YAW_TOL apart), and the line
     * between the hinges running along the door panels (at most PAIR_MAX_ALIGN = |cos| between it and the doors' facing).
     */
    private static readonly PAIR_MAX_DIST = 160;
    private static readonly PAIR_MAX_DZ = 1;
    private static readonly PAIR_YAW_TOL = 5;
    private static readonly PAIR_MAX_ALIGN = 0.25;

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
        TextUtil.printToConsoleDebug(`> PropRestorer: recorded ${snapshot.length} props, ${pairs} double door${pairs === 1 ? "" : "s"}.`);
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
            if (failed === 0) Feedback.success(`> Repair Props: restored ${PropRestorer.plural(placed)}.`);
            else Feedback.error(`Repair Props: restored ${PropRestorer.plural(placed)}, ${PropRestorer.plural(failed)} did not spawn.`);
        });
    }

    /**
     * `list_props [filter]`: one console line per recorded prop. The optional filter keeps only the lines that contain it
     * (case-insensitive), e.g. `list_props broken`, `list_props door`, `list_props glass`.
     */
    listProps(argStr: string = "") {
        if (!this.snapshot) { Feedback.error("No props recorded yet."); return; }
        const filter = (argStr ?? "").toString().trim().toLowerCase();
        const counts = { orig: 0, copy: 0, pending: 0, broken: 0 };
        const lines: string[] = [];
        for (const s of this.snapshot) {
            const status = PropRestorer.statusOf(s);
            counts[status.kind]++;
            const line = PropRestorer.formatLine(s, status.text);
            if (!filter || line.toLowerCase().includes(filter)) lines.push(line);
        }
        TextUtil.printToConsole(
            `> Tracked props: ${this.snapshot.length} (${counts.orig} original, ${counts.copy} copy, ` +
            `${counts.pending} restoring, ${counts.broken} broken) | Autorepair ${SETTINGS.autorepair_props.value ? "ON" : "OFF"}` +
            (filter ? ` | filter "${filter}": ${lines.length} shown` : "")
        );
        TextUtil.printToConsole(
            `  ${"#".padStart(4)} ${"STATUS".padEnd(7)} ${"CLASS".padEnd(24)} ${"MODEL".padEnd(36)} ` +
            `${"ORIGIN".padEnd(26)} ${"ANGLES".padEnd(20)} ${"SCALE".padEnd(5)} ${"RGBA".padEnd(15)} ${"PAIR".padEnd(6)} NAME`
        );
        for (const line of lines) TextUtil.printToConsole(line);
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
                if (r.placed > 0) TextUtil.printToConsoleDebug(`> Autorepair Props: restored #${snap.index} ${snap.model}${snap.partner ? ` (+ partner #${snap.partner.index})` : ""}.`);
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
     * Runs while there is work. Each round it
     *   0. removes what still stands of a queued job (the surviving door of a double door, or a prop that is just dying),
     *      and waits a tick so the old entities are really gone (a door copy must not link to the old partner by name),
     *   1. spawns every queued job with one `Entities.Spawn` call per job, DISABLED (invisible, no collision), and
     *   2. one tick later places them: the spawn may push a new prop upwards when it thinks the prop is inside something,
     *      so every copy is teleported onto its recorded origin / angles, then enabled and made solid.
     * Copies queued at the same time (one Repair Props press, or several windows breaking together) are spawned side by side.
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
                    for (const s of job.snaps) TextUtil.printToConsole(`> Repair Props: copy of #${s.index} ${s.model} did not spawn.`);
                    PropRestorer.finish(job, 0);
                }
                if (this.placing.length === 0) continue;

                await scheduler.waitForTicks(1);

                for (const { job, ents } of this.placing.splice(0)) {
                    let placed = 0;
                    job.snaps.forEach((s, i) => {
                        const ent = ents[i];
                        if (!ent.IsValid()) {
                            TextUtil.printToConsole(`> Repair Props: copy of #${s.index} ${s.model} was removed before it could be placed.`);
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
        let spawned: Entity[];
        try {
            spawned = Entities.Spawn(snaps.map(s => PropRestorer.spawnKeyValues(s))).filter(e => e && e.IsValid());
        } catch (e) {
            Console.Log(`> Repair Props: Spawn failed for ${snaps.map(s => `${s.className} ${s.model}`).join(", ")}: ${e}`);
            return null;
        }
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
        for (const cls of PropRestorer.CLASSES) for (const ent of EntityUtil.findByClass(cls)) if (ent && ent.IsValid()) seen.add(ent);
        return Array.from(seen);
    }

    private snapshotOf(ent: Entity, index: number): PropSnapshot | null {
        // A parented prop moves with its parent (and the glow proxies are bone-merged onto pawns): no fixed spot to restore it to.
        if (ent.GetParent()) return null;
        const name = ent.GetEntityName() || "";
        if (PropRestorer.SCRIPT_NAME_PREFIXES.some(p => name.startsWith(p))) return null;
        const model = PropRestorer.modelOf(ent);
        if (!model || model === BALLOON_MODEL) return null;
        const m = ent as ModelEntity;
        const o = ent.GetAbsOrigin();
        const a = ent.GetAbsAngles();
        return {
            index,
            className: ent.GetClassName() || "prop_dynamic",
            name, model,
            origin: { x: o.x, y: o.y, z: o.z },
            angles: { pitch: a.pitch, yaw: a.yaw, roll: a.roll },
            scale: typeof m.GetModelScale === "function" ? m.GetModelScale() : 1,
            color: typeof m.GetColor === "function" ? m.GetColor() : null,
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
                if (Math.abs(a.origin.z - b.origin.z) > PropRestorer.PAIR_MAX_DZ) continue;
                const dx = b.origin.x - a.origin.x, dy = b.origin.y - a.origin.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < 1 || dist > PropRestorer.PAIR_MAX_DIST) continue;
                const yawDiff = ((b.angles.yaw - a.angles.yaw) % 360 + 360) % 360;
                if (Math.abs(yawDiff - 180) > PropRestorer.PAIR_YAW_TOL) continue;
                const yaw = a.angles.yaw * Math.PI / 180;
                const align = Math.abs((Math.cos(yaw) * dx + Math.sin(yaw) * dy) / dist);
                if (align > PropRestorer.PAIR_MAX_ALIGN) continue;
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
        const maxSq = PropRestorer.MATCH_DIST * PropRestorer.MATCH_DIST;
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

    private static modelOf(ent: Entity): string {
        const m = ent as ModelEntity;
        return typeof m.GetModelName === "function" ? (m.GetModelName() || "") : "";
    }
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
 * Team switches between T and CT keep a player's spot, view and duck state (teamswitch_keepposition) and its loadout
 * (teamswitch_keepweapon). Started by the toolbar's team button (the host) or `.switch` in the chat (any player), or made by
 * the player itself through the game's team menu. Either way the game respawns the pawn on the new team; that respawn is
 * where everything is put back. A team menu switch is recognised by the team in the state history (the last tick the
 * player was alive), which also has its spot; its loadout is the one from that tick (WeaponService.lastLoadoutOf), and it
 * does not keep its speed. Bots stay where they are: a bot the game removes for the team limit is gone, and none joins instead.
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
        if (!playersService.isValidEnt(pawn) || !pawn.IsAlive() || !playersService.isPlayableTeam(pawn.GetTeamNumber())) {
            Feedback.toPlayer(slot, "Can't switch team: join a team first.", "error"); return;
        }
        if (Menus.isActive("recording") || Menus.isActive("recordCountdown")) { Feedback.toPlayer(slot, "Can't switch team while recording.", "error"); return; }

        const p: PendingTeamSwitch = {
            controller, team: TeamSwitcher.otherTeam(pawn.GetTeamNumber()),
            spot: positions.pawnToTeleportEntry(pawn), velocity: pawn.GetAbsVelocity(), loadout: weapons.loadoutOf(pawn),
            noclip: pawn.IsNoclipping(), botsBefore: new Set(playersService.getBots()),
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
        if (!playersService.isValidEnt(controller) || controller.IsBot()) return;
        TextUtil.printToConsoleDebug(`[teamswitch] ${controller.GetPlayerName()} died (team ${body.GetTeamNumber()})`);
        this.botsAtDeath.set(controller.GetPlayerSlot(), new Set(playersService.getBots()));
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
        if (!playersService.isValidEnt(controller) || controller.IsBot() || !pawn.IsAlive()) return;
        const slot = controller.GetPlayerSlot();
        const team = pawn.GetTeamNumber();
        const p = this.pending.get(slot);
        const last = playersService.stateHistoryOf(slot).at(-1);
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
        TextUtil.printToConsoleDebug(`[teamswitch] ${controller.GetPlayerName()} reset (team ${team}, last seen alive on team ${last?.team ?? "-"})`);
        if (!last || last.team === team || !playersService.isPlayableTeam(team) || !playersService.isPlayableTeam(last.team)) return;
        // Back from spectating: ObserverSpectator puts the player back itself.
        if (spectator.isSpectating(slot)) return;
        this.restore(pawn, slot, team, {
            spot: positions.stateToTeleportEntry(last), loadout: weapons.lastLoadoutOf(slot),
            botsBefore: botsBefore ?? new Set(playersService.getBots()),
        });
    }

    private restore(pawn: CSPlayerPawn, slot: number, team: number, r: TeamSwitchRestore) {
        Instance.QueueAfterThinks(() => {
            if (!pawn.IsValid() || !pawn.IsAlive()) return;
            if (SETTINGS.teamswitch_keepposition.value) positions.doTeleport(pawn, r.spot, false, { velocity: r.velocity });
            if (SETTINGS.teamswitch_keepweapon.value && r.loadout) weapons.giveLoadout(pawn, r.loadout);
            if (r.noclip) playersService.setNoclip(pawn, true);
            // No bot may join for one the game removed: newcomers go again, and the quota follows the bots that are left.
            for (const bot of playersService.getBots()) if (!r.botsBefore.has(bot)) botManager.kick(bot);
            botManager.requestSync();
            Feedback.toPlayer(slot, `> Switched to ${team === TEAM_T ? "Terrorist" : "Counter-Terrorist"}.`, "success");
        });
    }
}

/**
 * Bomb sites can be planted at again without a new round. A site allows one plant per round (it is "consumed"; warmup has no
 * new round) and no input resets that, but a new site is not consumed. So the map's sites are recorded once, when the
 * script first activates, and after a bomb exploded or was defused they are removed and spawned again from the record, all
 * of them in their recorded order: the game names them A / B by entity index.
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
        TextUtil.printToConsoleDebug(`> BombSiteRestorer: recorded ${this.snapshot.length} bomb site(s).`);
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
    static registerAll() {
        GameEvents.registerActivate();
        GameEvents.registerGrenadeThrow();
        GameEvents.registerPlayerLifecycle();
        GameEvents.registerPlayerDamage();
        GameEvents.registerGunFire();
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
            recorder.findRecordSession(pawn)?.rec.plants.push(Instance.GetGameTime() - recorder.recordStartTime);
        });
        // Bomb sites are usable again after every bomb (warmup has no new round).
        Instance.OnBombExplode(() => bombSites.respawnSites());
        Instance.OnBombDefuse(() => bombSites.respawnSites());
    }

    // ---- shots: PrintCounterStrafe ----------------------------------------------------------
    private static registerGunFire() {
        Instance.OnGunFire(({ weapon }) => counterStrafes.onGunFire(weapon));
    }

    // ---- chat: commands for every player; the replay import takes its file name from here ----
    private static registerChat() {
        chatCommands.register([".weaponsmenu", ".weaponmenu"], (player) => weapons.toggleWeaponMenu(player.GetPlayerSlot()));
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
        bombSites.captureSnapshot();

        GameEvents.precacheResources();

        playersService.worldEntity = EntityUtil.findFirstByClass("worldent");
        glow.updateAllGlows(true);
        GameEvents.createHelperEntities();
        GameEvents.applyConvarDefaults();

        hudLayouts.ensureHudLayout();
        scheduler.waitForTicks(5).then(() => {
            settings.updateSettingsLayout();
            toolbar.updateDynamicToolbarStates();
            for (const ctrl of playersService.getValidPlayers()) hudLayouts.showWelcomeText(ctrl.GetPlayerSlot());
        });

        menuInput.menuNavActive = false;
        Console.ServerCommand("-menu_nav");
        Console.ServerCommand("-remapmouse");

        positions.currentSpawns = [];
        grenadeHistoryService.ensureLoaded();
        Console.ServerCommand(`OnActivateCallback; execifexists practiceutils/maps/${mapName}.cfg; execifexists ${SettingsTransfer.FILE}`);
        markers.renderSpawnSquares();
        markers.createPosLabels();
        markers.syncPosTriangles();
    }

    private static precacheResources() {
        try {
            Instance.Precache({
                resources: [BALLOON_MODEL, ...Sounds.getCustomSoundResources()],
                entities: Object.keys(KNIFE_SUBCLASSES),
            });
        } catch (e) {
            Console.Log(`> Precache skipped: ${e}`);
        }
    }

    /** Hidden helper entities the script relies on (position preview, beam anchors, duck hint). */
    private static createHelperEntities() {
        Console.ServerCommand(
            `ent_create prop_dynamic { targetname "${MASTER_POSVIS_NAME}" ` +
            `model "${POSVIS_MODEL}" ` +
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
        cvars.applyPipPreview(SETTINGS.pip_preview.value);
        cvars.applyGrenadeTrails(SETTINGS.grenade_trails.value);
    }

    // ---- grenades & guns ------------------------------------------------------------
    private static registerGrenadeThrow() {
        Instance.OnGrenadeThrow(({ projectile }) => {
            if (scanner.isScanning) return;
            // Only real throws by humans count. The script's own grenades are skipped: replays and rethrows have no owner
            // or a replaying bot as thrower.
            const thrower = projectile.GetThrower();
            if (!playersService.isValidEnt(thrower)) return;
            const throwerController = thrower.GetPlayerController();
            if (!playersService.isValidEnt(throwerController)) return;
            if (throwerController.IsBot()) {
                // A replaying bot really throws (for the animation), but its grenade flies from the recorded spot at the
                // recorded time: that one is spawned by the replay, the real one goes. Other bot throws (bot_attack) stay.
                if (!throws.isOwnNade(projectile) && botPlayback.isPlayingBack(thrower)) projectile.Remove();
                return;
            }
            const type = projectile.GetGrenadeType();
            const typeStr = GrenadeCatalog.getGrenadeTypeString(type);

            const nadeData: NadeData = { type, ...GrenadeCatalog.motionOf(projectile) };
            const hostPawn = playersService.getHostPawn();
            if (thrower === hostPawn) {
                throws.lastGrenades[typeStr] = nadeData;
                throws.lastGrenades["last"]  = nadeData;
            }
            // Only throws of a player who is being recorded go into a recording.
            const recordSession = recorder.findRecordSession(thrower);
            if (recordSession) {
                recordSession.rec.grenades.push({ time: Instance.GetGameTime() - recorder.recordStartTime, ...nadeData });
            }

            const entry = grenadeHistoryService.addGrenadeToHistory(projectile, thrower);
            if (thrower === hostPawn) csafap.onHostThrow(entry);

            // A recording needs the player's own body, so a recorded throw is not followed.
            if (SETTINGS.follow_nades.value && !recordSession) nadeFollow.start(thrower, projectile);
        });
    }

    // ---- player lifecycle --------------------------------------------------------------
    private static registerPlayerLifecycle() {
        // The bot count only changes when somebody connects or disconnects: that is when bot_quota is checked.
        botManager.requestSync();
        Instance.OnPlayerConnect(() => botManager.requestSync());
        Instance.OnPlayerTeamChanged(({ player }) => {
            // The team button names the other team: on the next tick the controller reports the new one.
            if (player?.GetOriginalPlayerController()?.GetPlayerSlot() === HOST_SLOT) scheduler.waitForTicks(1).then(() => toolbar.updateDynamicToolbarStates());
        });
        Instance.OnPlayerKill(({ player }) => {
            if (!player?.IsValid()) return;
            spectator.onPlayerKill(player);
            teamSwitcher.onPlayerKill(player);
        });
        Instance.OnPlayerActivate((event) => {
            if (event && event.player) hudLayouts.showWelcomeText(event.player.GetPlayerSlot());
        });
        Instance.OnPlayerReset((event) => {
            if (!event || !event.player || !event.player.IsValid()) return;
            teamSwitcher.onPlayerReset(event.player);
            const controller = event.player.GetPlayerController();
            if (!playersService.isValidEnt(controller)) return;
            const slot = controller.GetPlayerSlot();
            bots.clearBotStatesForSlot(slot);
            scheduler.waitForTicks(3).then(() => {
                if (controller.IsValid()) glow.updatePawnGlow(controller, true);
            });
        });
        Instance.OnPlayerDisconnect((event) => {
            botManager.requestSync();
            const slot = event?.playerSlot;
            if (slot !== undefined) {
                spectator.onDisconnect(slot);
                weapons.onDisconnect(slot);
                teamSwitcher.onDisconnect(slot);
                hudLayouts.forgetPlayer(slot);
                playersService.clearStateHistory(slot);
                bots.clearBotStatesForSlot(slot);
                spottedService.clearSpottedForSlot(slot);
                throws.pawnThrowInputTracker.delete(slot);
                counterStrafes.forget(slot);
                const controller = Instance.GetPlayerController(slot);
                if (controller) glow.removeGlow(controller);
            }
        });
    }

    // ---- damage ---------------------------------------------------------------------------
    private static registerPlayerDamage() {
        Instance.OnPlayerDamage(({ player, damage, inflictor, weapon, hitGroup }) => {
            if (!player) return;
            if (SETTINGS.godmode.value) player.SetHealth(100);
            armorMending.onDamage(player);

            if (SETTINGS.floating_damage_text.value) {
                const pos = player.GetAbsOrigin();
                const isDucking = playersService.isPawnDucking(player);
                floatingTexts.spawnFloatingDamageText(pos, damage, isDucking);
            }

            if (!SETTINGS.print_damage.value) return;

            const dmgAmount  = Math.floor(damage);
            const targetName = player.GetPlayerController()!.GetPlayerName();
            const weaponIcon = hudFeed.getWeaponIconClass(weapon, inflictor);
            const hitGroupName = (hitGroup != -1 && CSHitGroup[hitGroup]) ? CSHitGroup[hitGroup] : "";

            const parts: HudPart[] = [
                [`${targetName}`, "Grey"],
                [" received ", "Default"],
                [dmgAmount + " ", "Red"],
                ["damage:", "Default"],     // no trailing space: the gap to the icon is the icon's left margin
                [null, null, weaponIcon],
                [hitGroupName ? `(${hitGroupName})` : "", "Olive"],
            ];

            if (weaponIcon === "IconInferno") {
                hudFeed.addHudMessage(parts, "damage", { key: `fire|${targetName}`, accum: 2 });
            } else {
                hudFeed.addHudMessage(parts, "damage");
            }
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
const playersService = new PlayerService();
const commands = new CommandRegistry();
const chatCommands = new ChatCommands();
const settings = new SettingsService();
const settingsWindow = new SettingsWindow();
const settingsTransfer = new SettingsTransfer();
const cvars = new CvarService();
const weapons = new WeaponService();
const botManager = new BotManager();
const bots = new BotService();
const hudLayouts = new HudLayouts();
const keypresses = new KeypressDisplay();
const hudFeed = new HudMessageFeed();
const floatingTexts = new FloatingTexts();
const armorMending = new ArmorMending();
const scanner = new LineupScanner();
const throws = new ThrowTracker();
const recorder = new ExecuteRecorder();
const botPlayback = new BotPlayback();
const countdown = new Countdown();
const grenadeHistoryService = new GrenadeHistory();
const positions = new PositionStore();
const markers = new PositionMarkers();
const glow = new GlowService();
const flashbangs = new FlashbangTracker();
const spottedService = new SpottedDetector();
const counterStrafes = new CounterStrafeReporter();
const teleportMenu = new TeleportMenu();
const lineupMenus = new LineupMenus();
const toolbar = new Toolbar();
const menuInput = new MenuInput();
const replayTransfer = new ReplayTransfer();
const spectator = new ObserverSpectator();
const grenadeVisuals = new GrenadeVisualsMenu();
const replayManager = new ReplayManageMenu();
const positionManager = new PositionManageMenu();
const csafap = new CsafapExportMenu();
const crosshairReader = new CrosshairReader();
const nadeFollow = new NadeFollow();
const targetHints = new TargetHints();
const propRestorer = new PropRestorer();
const bombSites = new BombSiteRestorer();
const teamSwitcher = new TeamSwitcher();

Bootstrap.start();