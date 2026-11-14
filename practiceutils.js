import { Instance, Entities, Console, CSInputs, CSHitGroup, CSGrenadeType, CSGearSlot, Entity, CSPlayerPawn, CSPlayerController, CSWeaponBase } from 'cs_script/point_script';

// ============================================================================
// SOUNDS
// ============================================================================
const SOUNDS = {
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

function PlaySound(/** @type {string} */ name) {
    if (!SETTINGS.play_sounds.value) return;
    const path = SOUNDS[name];
    if (!path) return;
    Console.ServerCommand(`play ${ResolveSoundPath(path)}`);
}

function ResolveSoundPath(/** @type {string} */ path) { return path.startsWith("sounds/") ? path : `cfg/${path}`; }
function GetCustomSoundResources() {
    return Object.values(SOUNDS).filter(p => !p.startsWith("sounds/")).map(ResolveSoundPath);
}

// ============================================================================
// SETTINGS
// ============================================================================
const SETTINGS = {
    debugmode:              { value: false, type: "bool", desc: "Development Debug Mode" },
    debug_logs:             { value: true,  type: "bool", desc: "Print debug logs to the console." },
    lineup_max_projectiles: { value: 200,   type: "int",   min: 1,    max: 400,  desc: "[Lineup] Max simulated grenades in flight at once during a scan." },
    lineup_scan_speed:      { value: 3.0,   type: "float", min: 1.0,  max: 8.0, desc: "[Lineup] host_timescale used while a scan is running." },
    lineup_zone_padding:    { value: 8.0,   type: "float", min: 0.0,  max: 64.0, desc: "[Lineup] Units added around each target zone's 3 defined corners." },
    xray:                   { value: true,  type: "bool", desc: "See all players through walls via glow outline." },
    godmode:                { value: true,  type: "bool", desc: "Godmode — players/bots are healed to 100 after taking damage." },
    autoregen:              { value: false, type: "bool", desc: "Auto-regeneration via sv_regeneration_force_on." },
    pip_preview:            { value: true,  type: "bool", desc: "Show grenade throw prediction arc (sv_grenade_trajectory_prac_pipreview)." },
    grenade_trails:         { value: true,  type: "bool", desc: "Show grenade flight trails (sv_grenade_trajectory_prac_trailtime 0/8)." },
    print_damage:           { value: true,  type: "bool", desc: "Print damage taken by players to team radio chat." },
    print_flash:            { value: true,  type: "bool", desc: "Print flashbang exposure duration to team radio chat." },
    print_nade:             { value: true,  type: "bool", desc: "Print grenade flight time to team radio chat." },
    print_spotted:          { value: false, type: "bool", desc: "Print a chat message when a player spots an enemy (FOV + body-point traces)." },
    posballoons:            { value: false, type: "bool", desc: "Show teleportation balloon markers at saved positions." },
    posballoons_keepangle:  { value: false, type: "bool", desc: "When teleporting via position balloon, keep player's current view angle." },
    spawnsquares:           { value: false, type: "bool", desc: "Show teleportation squares at spawn points." },
    spawnsquares_keepangle: { value: false, type: "bool", desc: "When teleporting via spawn square, keep player's current view angle." },
    play_sounds:            { value: true,  type: "bool", desc: "Play UI sound effects (clicks, confirmations, teleport, etc.)." },
    autosave_lineups:       { value: false, type: "bool", desc: "Automatically save position/angles when throwing a grenade." },
    floating_damage_text:   { value: true,  type: "bool", desc: "Show floating damage numbers in the world when dealing damage." },
    noblind:                { value: true,  type: "bool", desc: "Prevent flashbangs from blinding players." },
    bot_mimic:              { value: false, type: "bool", desc: "Enable bot_mimic — bots mirror your movement/aim." },
    exec_countdown:         { value: true,  type: "bool", desc: "Play a 3-second countdown before recording/replay starts (not loop)." },
};

function parseSettingsArgs(/** @type {string} */ argStr) {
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

// ============================================================================
// SHARED CONSTANTS
// ============================================================================
const GRENADE_DEFS = [
    { cls: "smokegrenade_projectile", match: "smoke",      typeName: "SMOKE",      key: "smoke",   voice: "vo_smoke"      },
    { cls: "hegrenade_projectile",    match: "hegrenade",  typeName: "HE",         key: "he",      voice: "vo_he"         },
    { cls: "decoy_projectile",        match: "decoy",      typeName: "DECOY",      key: "decoy",   voice: "vo_decoy"      },
    { cls: "flashbang_projectile",    match: "flash",      typeName: "FLASHBANG",  key: "flash",   voice: "vo_flash"      },
    { cls: "molotov_projectile",      match: "molotov",    typeName: "MOLOTOV",    key: "molotov", voice: "vo_molotov"    },
    { cls: "incgrenade_projectile",   match: "incgrenade", typeName: "INCENDIARY", key: "molotov", voice: "vo_incendiary" },
];
const GRENADE_CLASSES = GRENADE_DEFS.map(d => d.cls);

const LONG_WEAPONS   = ["IconAk47", "IconAwp", "IconM4a1", "IconM4a1Silencer", "IconM4a1SilencerOff", "IconSg556", "IconAug", "IconGalilar", "IconFamas", "IconScar20", "IconG3sg1", "IconSsg08", "IconM249", "IconNegev", "IconNova", "IconXm1014", "IconSawedoff"];
const MEDIUM_WEAPONS = ["IconMp9", "IconMp7", "IconMp5sd", "IconUmp45", "IconP90", "IconBizon", "IconMac10", "IconMag7"];
const SHORT_WEAPONS  = ["IconGlock", "IconUspSilencer", "IconUspSilencerOff", "IconHkp2000", "IconP250", "IconDeagle", "IconRevolver", "IconElite", "IconFiveseven", "IconTec9", "IconCz75a", "IconInferno", "IconTaser", "IconExplosion", "IconFall"];

const KILL_ALL_GRENADES_CMD =
    "ent_fire smokegrenade_projectile kill;" +
    "ent_fire molotov_projectile kill;" +
    "ent_fire flashbang_projectile kill;" +
    "ent_fire hegrenade_projectile kill;" +
    "ent_fire decoy_projectile kill;" +
    "ent_fire inferno kill;";

const THROW_TYPE_RE = /^(w|a|s|d|wa|aw|wd|dw|sa|as|sd|ds)?(stand|jump)(duck)?$/;

function KillAllGrenades() { Console.ServerCommand(KILL_ALL_GRENADES_CMD); }

function GrenadeDefByClass(/** @type {string} */ className) { return className ? GRENADE_DEFS.find(d => className.includes(d.match)) : undefined; }
function GrenadeDefByType(/** @type {CSGrenadeType} */ type)       { return GRENADE_DEFS.find(d => CSGrenadeType[d.typeName] === type); }
function GrenadeTypeOf(/** @type {{ typeName: string }} */ def)           { return CSGrenadeType[def.typeName]; }

function GetGrenadeIconType(/** @type {string} */ className) { return GrenadeDefByClass(className)?.key ?? "message"; }
function GetGrenadeTypeString(/** @type {CSGrenadeType} */ type)    { return GrenadeDefByType(type)?.key ?? "last"; }

function getIconSizeClass(/** @type {string} */ iconClass) {
    if (LONG_WEAPONS.includes(iconClass)) return "Long";
    if (MEDIUM_WEAPONS.includes(iconClass)) return "Medium";
    if (SHORT_WEAPONS.includes(iconClass)) return "Short";
    return "Square";
}

// ============================================================================
// KNIFE SUBCLASSES
// ============================================================================
const KNIFE_SUBCLASSES = {
    "weapon_knife":                null,
    "weapon_knife_bayonet":        500,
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

let currentKnifeKey = "weapon_knife";

// ============================================================================
// WEAPON MENU ITEMS
// ============================================================================
const WEAPON_MENU_ITEMS = [
    "item_kevlar", "item_assaultsuit", "item_defuser",
    "weapon_healthshot", "weapon_taser", "weapon_c4",
    "weapon_glock", "weapon_usp_silencer", "weapon_hkp2000", "weapon_p250",
    "weapon_fiveseven", "weapon_tec9", "weapon_cz75a", "weapon_deagle",
    "weapon_revolver", "weapon_elite",
    "weapon_mac10", "weapon_mp9", "weapon_mp7", "weapon_mp5sd",
    "weapon_ump45", "weapon_p90", "weapon_bizon",
    "weapon_nova", "weapon_xm1014", "weapon_sawedoff", "weapon_mag7",
    "weapon_m249", "weapon_negev",
    "weapon_galilar", "weapon_famas", "weapon_ak47", "weapon_m4a1",
    "weapon_m4a1_silencer", "weapon_sg556", "weapon_aug", "weapon_ssg08",
    "weapon_awp", "weapon_g3sg1", "weapon_scar20",
    "weapon_smokegrenade", "weapon_flashbang", "weapon_hegrenade",
    "weapon_molotov", "weapon_incgrenade", "weapon_decoy",
];

const WEAPON_MENU_DIRECT_ITEMS = new Set([
    "weapon_taser", "weapon_healthshot", "weapon_c4",
    "weapon_smokegrenade", "weapon_flashbang", "weapon_hegrenade",
    "weapon_molotov", "weapon_incgrenade", "weapon_decoy",
]);

let lastWeaponMenuRefresh = 0;

// ============================================================================
// CHEAT COMMAND REGISTRY
// ============================================================================
const CheatCommandRegistry = {};
function RegisterCommand(/** @type {string} */ name, /** @type {(argStr: string) => void} */ callback) {
    CheatCommandRegistry[name] = callback;
    Console.RegisterCheatCommand(name, callback);
}

// ============================================================================
// GLOBAL STATE
// ============================================================================
// ---- Core ----
let worldEntity = null;
let tickTasks = [];
let playerStateHistory = [];
const NBSP = "\u00A0";
let menuNavActive = false;
let currentSpawns = [];

// ---- Lineups: target zones, scan and reference throw ----
let throwType = "stand";
let throwClick = "left";
const MAX_ZONES = 6;
const ZONE_COLORS = [[0, 255, 0], [0, 255, 255], [255, 255, 0], [255, 128, 0], [255, 0, 255], [255, 80, 80]];
const ZONE_NAMES = ["Green", "Cyan", "Yellow", "Orange", "Magenta", "Red"];
const NewZones = () => Array.from({ length: MAX_ZONES }, () => ({ points: [], min: null, max: null }));
let zones = NewZones();
let activeZoneIndex = 0;
let foundLineups = [];
let isScanning = false;
let scanQueue = [];
let activeProjectiles = [];
let scanTicksElapsed = 0;
let scanOrigin = null;
let scanEyePos = null;
let totalScanAngles = 0;
let scanStartRealMs = 0;
let hideScanGrenade = false;
let isWaitingForReference = false;
let capturedRefState = null;
let scannedGrenadeClass = "smokegrenade_projectile";
let scanPreState = null;

const refThrow = {
    eyeZ: null, jumpVelZ: null, posOffset: null, fwdVel: null,
    worldPosX: null, worldPosY: null, worldVelX: null, worldVelY: null,
    throwType: null, throwClick: null,
};

function ResetRefThrow() { for (const k of Object.keys(refThrow)) refThrow[k] = null; }

let knownProjectileEntities = new Set();
const SCAN_YAW_STEP    = 1;
const SCAN_PITCH_STEP  = 1;
const SCAN_STEP_STEP   = 0.02;
const SCAN_YAW_MIN     = 1,    SCAN_YAW_MAX   = 90;
const SCAN_PITCH_MIN   = 1,    SCAN_PITCH_MAX = 90;
const SCAN_STEP_MIN    = 0.02, SCAN_STEP_MAX  = 5;

const LU_UI = {
    targetOpen: false,
    targetRow: 0,
    targetZoneIdx: 0,
    targetZoneBackup: null,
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

// ---- Grenade tracking and history ----
const MAX_GRENADE_HISTORY = 50;
let grenadeHistory = [];
let grenadeHistoryTracking = new Map();
let scriptGrenadeSuppressUntil = 0;
const pawnThrowInputTracker = new Map();

const GH_UI = {
    open: false,
    index: 0,
    reopenToolbar: false,
    reopenSubIdx: 6,
};

let autosaveRefState = null;
let grenadeTracker = new Map();
let lastGrenades = { last: null, smoke: null, flash: null, he: null, molotov: null, decoy: null };
let activeFlashes = [];
let noblindBalloons = new Map();
let noblindBalloonId = 0;
let createdGlowProxies = {};

// ---- Execute: recording and playback ----
const MAX_EXECUTE_SLOTS = 10;
const NewExecuteRecordings = () => new Array(MAX_EXECUTE_SLOTS).fill(null);
let executeRecordings = NewExecuteRecordings();
let activeRecordSlot = -1;
let recordReopenToolbar = false;
let recordStartTime = 0;
let executeMode = "bot";
let loopPlaybackActive = false;
let playbackGrenades = [];
let playbackStartTime = 0;
let playbackEndTime = 0;
let playbackIndex = 0;
let timingPlaybackGrenades = [];
let timingPlaybackStartTime = 0;
let timingPlaybackIndex = 0;

const botPlaybackState = {
    active: false, loop: false, sessions: [], startTime: 0, maxDuration: 0,
};

const recordingBotPlayback = { sessions: [], startTime: 0, maxDuration: 0 };
let activeReplayTime = null;

const COUNTDOWN_STATE = {
    active: false,
    startTime: 0,
    duration: 3,
    onComplete: null,
    options: null,
    lastBeepSecond: -1,
    indicatorSetup: false,
};

// ---- HUD message feed and floating text ----
const MAX_MESSAGES = 20;
let hudMessages = [];
let nextMsgId = 0;
let hudDirty = false;
let structuralDirty = false;
const dirtyCells = new Set();
let hudTickCounter = 0;
let lastHudSyncTick = 0;
let lastExpiryCheckTime = 0;
const HUD_SYNC_RATE = 3;
const MESSAGE_LIFETIME = 8.0;
const EXPIRY_CHECK_INTERVAL = 0.5;

const layoutCache = {
    rowsVisible: Array(MAX_MESSAGES).fill(null),
    icons:       Array(MAX_MESSAGES).fill(null),
    times:       Array(MAX_MESSAGES).fill(null),
    parts:       Array(MAX_MESSAGES).fill(null).map(() => Array(6).fill(null)),
};

let floatingTextCounter = 0;
let activeFloatingTexts = [];
let duckHintToken = 0;

// ---- Menus and misc. UI state ----
const TP_STATE = {
    open: false,
    phase: 0,
    selectedSourceIndex: 0,
    mode: 'player',
    selectedDestIndex: 0,
    reopenToolbar: false,
};

let teleportLastHighlighted = null;
let tpAnimating = false;
let zoomState = false;
let c4DmgMode = 0;

// ---- Helper entity names and cvar polling ----
const MASTER_POSVIS_NAME = "prac_master_posvis";
const BEAM_ANCHOR_NAME   = "prac_beam_anchor";
const BEAM_HELPER_NAME   = "prac_beam_helper";
let lastCvarReadTime = 0;
const CVAR_READ_INTERVAL = 1.0;

// ============================================================================
// HELPERS
// ============================================================================
const DEG2RAD = Math.PI / 180;

let _cachedHostPawn = null;
let _cachedHostPawnTime = -1;

function GetHostPawn() {
    const now = Instance.GetGameTime();
    if (_cachedHostPawnTime === now) return _cachedHostPawn;
    _cachedHostPawnTime = now;
    const c = Instance.GetPlayerController(0);
    _cachedHostPawn = (IsValidEnt(c) && c.GetPlayerPawn()?.IsValid()) ? c.GetPlayerPawn() : null;
    return _cachedHostPawn;
}

function GetValidPlayers() {
    return Instance.GetAllPlayerControllers().filter(p => p.IsValid() && p.IsConnected());
}

function GetBots() { return GetValidPlayers().filter(c => c.IsBot()); }

function IsValidEnt(/** @type {Entity | null | undefined} */ e)        { return !!(e && e.IsValid()); }
function IsPawnDucking(/** @type {CSPlayerPawn} */ pawn)  { return pawn.IsDucking() || pawn.IsDucked(); }
function IsPlayableTeam(/** @type {number} */ team) { return team === 2 || team === 3; }
function NormalizeTeam(/** @type {number} */ team, /** @type {number} */ fallback = 2) { return IsPlayableTeam(team) ? team : fallback; }
function TeamLabel(/** @type {number} */ team, /** @type {string} */ other = "-") { return team === 2 ? "T" : (team === 3 ? "CT" : other); }
function BotAddCommand(/** @type {number} */ team) { return team === 2 ? "bot_add_t" : (team === 3 ? "bot_add_ct" : "bot_add"); }
function VecCopy(/** @type {{ x: number, y: number, z: number }} */ v) { return { x: v.x, y: v.y, z: v.z }; }
function SplitArgs(/** @type {string */ argStr)    { return (argStr ?? "").toString().trim().split(/\s+/).filter(Boolean); }
function WrapIndex(/** @type {number} */ i, /** @type {number} */ n)      { return ((i % n) + n) % n; }
// Console snippet that puts a player at `pos` looking along `ang`, ready to paste into the console.
function SetPosCommand(/** @type {{ x: number, y: number, z: number }} */ pos, /** @type {{ pitch: number, yaw: number, roll: number }} */ ang) {
    return `setpos ${pos.x} ${pos.y} ${pos.z}; setang ${ang.pitch} ${ang.yaw} ${ang.roll}`;
}

function PointAhead(/** @type {{ x: number, y: number, z: number }} */ origin, /** @type {{ x: number, y: number, z: number }} */ dir, /** @type {number} */ dist) {
    return { x: origin.x + dir.x * dist, y: origin.y + dir.y * dist, z: origin.z + dir.z * dist };
}

function FindPlayerByName(/** @type {string} */ nameFragment) {
    if (!nameFragment) return null;
    const searchStr = nameFragment.toString().toLowerCase();
    return GetValidPlayers().find(p => p.GetPlayerName().toLowerCase().includes(searchStr));
}

function AppendIfMoved(/** @type {{ x: number, y: number, z: number }[]} */ path, /** @type {{ x: number, y: number, z: number }} */ pos, /** @type {number} */ maxLen = Infinity) {
    const last = path[path.length - 1];
    if (last && last.x === pos.x && last.y === pos.y && last.z === pos.z) return;
    if (path.length < maxLen) path.push(VecCopy(pos));
}

function GetPawnSlot(/** @type {CSPlayerPawn} */ pawn) {
    if (!IsValidEnt(pawn)) return -1;
    const pc = pawn.GetPlayerController();
    if (!IsValidEnt(pc)) return -1;
    return pc.GetPlayerSlot();
}

function CloseBuyMenu(/** @type {number} */ slot) {
    if (!Number.isInteger(slot) || slot < 0) return;
    waitForTicks(1).then(() => Console.ClientCommand(slot, "buymenu 0"));
}

function CloseBuyMenuForPawn(/** @type {CSPlayerPawn} */ pawn) {
    if (!IsValidEnt(pawn)) return;
    CloseBuyMenu(GetPawnSlot(pawn));
}

function GetFloorPosition(/** @type {{ x: number, y: number, z: number }} */ startPos) {
    const endPos = { x: startPos.x, y: startPos.y, z: startPos.z - 3000 };
    const tr = Instance.TraceLine({ start: startPos, end: endPos, ignorePlayers: true });
    if (tr.didHit) return tr.end;
    return { x: startPos.x, y: startPos.y, z: startPos.z - 105 };
}

function GetAimTraceEnd(/** @type {CSPlayerPawn} */ pawn) {
    const eye = pawn.GetEyePosition();
    const fwd = GetEyeForward(pawn);
    const far = PointAhead(eye, fwd, 100);
    const hit = Instance.TraceLine({ start: eye, end: far, ignorePlayers: true });
    return hit.didHit ? hit.end : far;
}

function TogglePlayerFreeze(/** @type {boolean} */ freeze) {
    const pawn = GetHostPawn();
    if (!pawn) return null;
    if (freeze && pawn.IsNoclipping()) return pawn;
    pawn.SetParent(freeze ? worldEntity : undefined);
    return pawn;
}

function waitForTicks(/** @type {number} */ n) {
    return new Promise(r => tickTasks.push({ ticksRemaining: n, callback: r }));
}

function WaitUntil(/** @type {() => boolean} */ done, /** @type {number} */ maxAttempts, /** @type {number} */ initialDelay = 1) {
    return new Promise(resolve => {
        let attempts = 0;
        const poll = () => {
            attempts++;
            const ok = done();
            if (ok || attempts >= maxAttempts) resolve(ok);
            else waitForTicks(1).then(poll);
        };
        waitForTicks(initialDelay).then(poll);
    });
}

function runSchedulerTick() {
    for (let i = tickTasks.length - 1; i >= 0; i--) {
        if (--tickTasks[i].ticksRemaining <= 0) {
            const cb = tickTasks[i].callback;
            tickTasks.splice(i, 1);
            try { cb(); } catch (e) { Console.Log(`> Scheduler error: ${e}\n`); }
        }
    }
}

function updatePlayerStateHistory(/** @type {CSPlayerPawn} */ pawn) {
    if (!pawn) return;
    playerStateHistory.push({
        eyePos: pawn.GetEyePosition(),
        origin: pawn.GetAbsOrigin(),
        angles: pawn.GetEyeAngles(),
        ducking: IsPawnDucking(pawn),
    });
    if (playerStateHistory.length > 15) playerStateHistory.shift();
}

function PrintToConsole(/** @type {string} */ text) { Console.Log(text); }

function Clamp(/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) { return Math.max(lo, Math.min(hi, v)); }
function CycleIndex(/** @type {number} */ cur, /** @type {number} */ d, /** @type {number} */ tot) { return tot === 0 ? 0 : (cur + d + tot) % tot; }

function GetEyeForward(/** @type {CSPlayerPawn} */ pawn) { return QAngleToForward(pawn.GetEyeAngles()); }

function QAngleToForward(/** @type {{ pitch: number, yaw: number }} */ q) {
    const p = q.pitch * DEG2RAD, y = q.yaw * DEG2RAD;
    return { x: Math.cos(y) * Math.cos(p), y: Math.sin(y) * Math.cos(p), z: -Math.sin(p) };
}

function formatDuration(/** @type {number} */ totalSeconds) {
    if (totalSeconds < 60) return `${totalSeconds}s`;
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = Math.floor(totalSeconds % 60);
    return `${minutes}m ${seconds}s`;
}

function ParseToggleState(/** @type {string | null | undefined} */ argStr, /** @type {boolean} */ currentState) {
    const val = argStr ? argStr.toString().trim().toLowerCase() : "";
    if (val === "") return !currentState;
    return (val === "true" || val === "1");
}

function VecSub(/** @type {{ x: number, y: number, z: number }} */ a, /** @type {{ x: number, y: number, z: number }} */ b)   { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
function VecMag(/** @type {{ x: number, y: number, z: number }} */ v)      { return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z); }
function VecNorm(/** @type {{ x: number, y: number, z: number }} */ v)     { const m = VecMag(v); return m === 0 ? { x: 0, y: 0, z: 0 } : { x: v.x / m, y: v.y / m, z: v.z / m }; }
function VecDot(/** @type {{ x: number, y: number, z: number }} */ a, /** @type {{ x: number, y: number, z: number }} */ b)   { return a.x * b.x + a.y * b.y + a.z * b.z; }

function ParseThrowType(/** @type {string | null | undefined} */ typeStr) {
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

function formatThrowName(/** @type {string | null} */ typeStr, /** @type {string | null} */ clickStr) {
    const info = ParseThrowType(typeStr);
    if (!info.valid) return "Throw";
    const parts = [];
    if (info.moveDir) parts.push(info.moveDir.toUpperCase());
    if (info.isDuck) parts.push("Duck");
    if (info.isJump) parts.push("Jump");
    if (info.isStand && parts.length === 0) parts.push("Stand");
    const clickPart = (clickStr || "").charAt(0).toUpperCase() + (clickStr || "").slice(1).toLowerCase() + "Click";
    return `${clickPart} ${parts.join("")}Throw`;
}

function ShouldMenuNavBeActive() {
    if (isScanning) return false;
    if (activeRecordSlot !== -1) return false;
    return PU_STATE.toolbarOpen
        || PU_STATE.settingsOpen
        || PU_STATE.weaponMenuOpen
        || TP_STATE.open
        || AnyLineupMenuOpen()
        || GH_UI.open;
}

function UpdateMenuNav() {
    const active = ShouldMenuNavBeActive();
    if (active === menuNavActive) return;
    menuNavActive = active;
    Console.ServerCommand(active ? "+menu_nav" : "-menu_nav");
}

// ============================================================================
// CVAR SYNC / APPLY
// ============================================================================
function SyncCvarsFromEngine() {
    const now = Instance.GetGameTime();
    if (now - lastCvarReadTime < CVAR_READ_INTERVAL) return;
    lastCvarReadTime = now;
    if (isScanning) return;

    const regen = Console.GetConvarBoolean("sv_regeneration_force_on");
    if (regen !== undefined && regen !== SETTINGS.autoregen.value) SETTINGS.autoregen.value = regen;

    const pip = Console.GetConvarBoolean("sv_grenade_trajectory_prac_pipreview");
    if (pip !== undefined && pip !== SETTINGS.pip_preview.value) SETTINGS.pip_preview.value = pip;

    const trailsNum = Console.GetConvarNumber("sv_grenade_trajectory_prac_trailtime");
    if (trailsNum !== undefined) {
        const hasTrails = trailsNum > 0;
        if (hasTrails !== SETTINGS.grenade_trails.value) SETTINGS.grenade_trails.value = hasTrails;
    }
}

function ApplyAutoregen(/** @type {boolean | number | undefined} */ value)      { Console.SetConvar("sv_regeneration_force_on", value ? 1 : 0); }
function ApplyPipPreview(/** @type {boolean | number | undefined} */ value)     { Console.SetConvar("sv_grenade_trajectory_prac_pipreview", value ? 1 : 0); }
function ApplyGrenadeTrails(/** @type {boolean | number | undefined} */ value)  { Console.SetConvar("sv_grenade_trajectory_prac_trailtime", value ? 8 : 0); }
function ApplyBotMimic(/** @type {boolean | number | undefined} */ value)       { Console.ServerCommand(`bot_mimic ${value ? 1 : 0}`); }
function ApplyRadioRelaxation() {
    Console.SetConvar("sv_playerradio_use_allowlist", false);
    Console.SetConvar("sv_radio_throttle_window", 0);
}

function ToggleC4Dmg() {
    c4DmgMode = (c4DmgMode + 1) % 3;
    Console.ServerCommand(`alias pu_c4_dmg_debug cl_bake_bomb_damage_debug ${c4DmgMode}; pu_c4_dmg_debug`);
    PrintToConsole(`> C4 damage debug: ${["OFF", "A", "B"][c4DmgMode]}`);
    UpdateDynamicToolbarStates();
    PlaySound("click");
}

// ============================================================================
// FLOATING DAMAGE TEXT
// ============================================================================
function ClearFloatingTexts() {
    for (const text of activeFloatingTexts) Instance.EntFireAtName({ name: text.name, input: "Kill" });
    activeFloatingTexts = [];
}

function SpawnFloatingDamageText(/** @type {{ x: number, y: number, z: number }} */ position, /** @type {number} */ damageAmount, /** @type {boolean} */ isDucking = false) {
    const id = ++floatingTextCounter;
    const textName = `pu_float_dmg_${id}`;
    const heightOffset = isDucking ? 48 : 64;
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
        `color "255 0 69 255" ` +
        `font_size 80 ` +
        `world_units_per_pixel 0.125 ` +
        `justify_horizontal 1 justify_vertical 1 ` +
        `reorient_mode 1 ` +
        `enabled 1 ` +
        `fullbright 1 ` +
        `spawnflags 1 ` +
        `angles "0 0 90" }`
    );
    activeFloatingTexts.push({
        name: textName,
        startTime: Instance.GetGameTime(),
        startX: spawnPos.x, startY: spawnPos.y, startZ: spawnPos.z,
    });
}

function UpdateFloatingTexts() {
    if (activeFloatingTexts.length === 0) return;
    const now = Instance.GetGameTime();
    for (let i = activeFloatingTexts.length - 1; i >= 0; i--) {
        const text = activeFloatingTexts[i];
        const elapsed = now - text.startTime;
        const lifespan = 1.1;
        if (elapsed >= lifespan) {
            Instance.EntFireAtName({ name: text.name, input: "Kill" });
            activeFloatingTexts.splice(i, 1);
            continue;
        }
        const progress = elapsed / lifespan;
        const newZ = text.startZ + (progress * 55);
        Instance.EntFireAtName({ name: text.name, input: "SetAbsOrigin", value: `${text.startX} ${text.startY} ${newZ}` });
    }
}

// ============================================================================
// CUSTOM HUD MESSAGE FEED
// ============================================================================
const MAX_MSG_PARTS = 6;
const MSG_ICON_SLOT = 4;
const HUD_TYPE_CLASSES = {
    damage: "Damage", spotted: "Spotted", flash_hit: "FlashHit",
    smoke: "Smoke", flash: "Flash", he: "HE", molotov: "Molotov", decoy: "Decoy",
};

function clearLayoutCache() {
    layoutCache.rowsVisible.fill(null);
    layoutCache.icons.fill(null);
    layoutCache.times.fill(null);
    for (let i = 0; i < MAX_MESSAGES; i++) layoutCache.parts[i].fill(null);
}

function getWeaponIconClass(/** @type {CSWeaponBase | null | undefined} */ weapon, /** @type {Entity | null | undefined} */ inflictor) {
    if (IsValidEnt(weapon)) {
        const cls = GetWeaponDataName(weapon) || "";

        if (cls.startsWith("weapon_")) {
            if (cls === "weapon_m4a1_silencer") return "IconM4a1Silencer";
            if (cls === "weapon_usp_silencer") return "IconUspSilencer";
            if (cls === "weapon_m4a1_silencer_off") return "IconM4a1SilencerOff";
            if (cls === "weapon_usp_silencer_off") return "IconUspSilencerOff";

            const name = cls.replace("weapon_", "");
            const pascal = name.split('_').filter(p => p.length > 0).map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join('');
            return `Icon${pascal}`;
        }
    }
    if (IsValidEnt(inflictor)) {
        const cls = inflictor.GetClassName() || "";
        if (cls === "molotov_projectile" || cls === "incgrenade_projectile" || cls === "inferno") return "IconInferno";
        if (cls === "hegrenade_projectile") return "IconExplosion";
        if (cls.indexOf("taser") !== -1 || cls.indexOf("shock") !== -1 || cls.indexOf("lightning") !== -1) return "IconTaser";
        if (cls.indexOf("c4") !== -1 || cls.indexOf("bomb") !== -1) return "IconExplosion";
    }
    return "IconFall";
}

function markDirtyCell(/** @type {number} */ row, /** @type {number} */ part) { dirtyCells.add(row + "_" + part); hudDirty = true; }
function markDirtyRow(/** @type {number} */ row) { markDirtyCell(row, -1); }

/**
 * @param {string | (string | null)[][]} parts
 * @param {string} type
 * @param {{ key: string, accum?: number | null } | null} [agg]
 * @param {string} [replaceKey]
 */
function AddHudMessage(parts, type, agg, replaceKey) {
    if (typeof parts === "string") parts = [[parts, "Default"]];
    const now = Instance.GetGameTime();
    const replayTime = activeReplayTime;

    if (replaceKey) {
        for (let i = hudMessages.length - 1; i >= 0; i--) {
            const m = hudMessages[i];
            if (m.replaceKey === replaceKey) {
                m.parts = parts;
                m.time = now;
                m.replayTime = replayTime;
                markDirtyRow(hudMessages.length - 1 - i);
                return;
            }
        }
    }

    if (agg && agg.key && agg.accum != null) {
        for (let i = hudMessages.length - 1; i >= 0; i--) {
            const m = hudMessages[i];
            if (m.type === type && m.aggKey === agg.key) {
                if (now - m.time < 0.5) {
                    const prevVal = parseInt(String(m.parts[agg.accum]?.[0] || "0"), 10) || 0;
                    const newVal  = parseInt(String(parts[agg.accum]?.[0] || "0"), 10) || 0;
                    const newParts = m.parts.slice();
                    newParts[agg.accum] = [(prevVal + newVal) + " ", parts[agg.accum][1]];
                    m.parts = newParts;
                    m.time = now;
                    m.replayTime = replayTime;
                    markDirtyRow(hudMessages.length - 1 - i);
                    return;
                }
                break;
            }
        }
    }
    hudMessages.push({
        parts, type, time: now, replayTime,
        id: ++nextMsgId,
        aggKey: agg?.key || null,
        replaceKey: replaceKey || null,
    });
    if (hudMessages.length > MAX_MESSAGES) hudMessages.shift();
    structuralDirty = true;
    hudDirty = true;
}

function ReportGrenadeAirTime(/** @type {string | null | undefined} */ className, /** @type {number} */ spawnTime, /** @type {string} */ ownerName, /** @type {number} */ now) {
    const iconType = GetGrenadeIconType(className);
    const flightTime = now - spawnTime;
    AddHudMessage([
        ["Air Time: ", "Default"],
        [`${flightTime.toFixed(2)}s `, "Yellow"],
        [`[Thrown by ${ownerName}]`, "Grey"],
    ], iconType);
}

function renderPart(/** @type {Entity} */ layout, /** @type {number} */ i, /** @type {number} */ p, /** @type {(string | null)[] | null | undefined} */ part) {
    const cached = layoutCache.parts[i][p];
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
        const sizeClass = getIconSizeClass(part[2]);
        layout.SetHasClass(imgId, part[2], true);
        layout.SetHasClass(imgId, sizeClass, true);
        layout.SetHasClass(imgId, "Visible", true);
        layout.SetHasClass(labelId, "Hidden", true);
        layoutCache.parts[i][p] = { isIcon: true, isText: false, iconClass: part[2], sizeClass, text: null, color: null };
    } else if (isText) {
        if (!cached || cached.text !== part[0]) layout.SetDialogVariableString(labelId, `msg_p${p}_${i}`, part[0]);
        const color = part[1] || "Default";
        layout.SetHasClass(labelId, color, true);
        layout.SetHasClass(labelId, "Hidden", false);
        if (hasImgPanel) layout.SetHasClass(imgId, "Visible", false);
        layoutCache.parts[i][p] = { isIcon: false, isText: true, text: part[0], color, iconClass: null, sizeClass: null };
    } else {
        layout.SetHasClass(labelId, "Hidden", true);
        if (hasImgPanel) layout.SetHasClass(imgId, "Visible", false);
        layoutCache.parts[i][p] = { isIcon: false, isText: false, text: null, color: null, iconClass: null, sizeClass: null };
    }
}

function renderRow(/** @type {Entity} */ layout, /** @type {number} */ i) {
    const msg = hudMessages[hudMessages.length - 1 - i];
    const rowId = `pu_msg_${i}`;
    if (!msg) {
        if (layoutCache.rowsVisible[i] !== false) {
            layout.SetHasClass(rowId, "Visible", false);
            layoutCache.rowsVisible[i] = false;
        }
        if (layoutCache.times[i] !== false) {
            layout.SetHasClass(`pu_msg_time_${i}`, "Hidden", true);
            layoutCache.times[i] = false;
        }
        for (let p = 0; p < MAX_MSG_PARTS; p++) renderPart(layout, i, p, null);
        return;
    }
    if (layoutCache.rowsVisible[i] !== true) {
        layout.SetHasClass(rowId, "Visible", true);
        layoutCache.rowsVisible[i] = true;
    }
    const iconId = `pu_msg_icon_${i}`;
    const typeClass = HUD_TYPE_CLASSES[msg.type] ?? "";
    if (layoutCache.icons[i] !== typeClass) {
        if (layoutCache.icons[i]) layout.SetHasClass(iconId, layoutCache.icons[i], false);
        if (typeClass)            layout.SetHasClass(iconId, typeClass, true);
        layoutCache.icons[i] = typeClass;
    }

    const timeLabelId = `pu_msg_time_${i}`;
    const hasTime = (msg.replayTime !== null && msg.replayTime !== undefined);
    if (layoutCache.times[i] !== hasTime) {
        layout.SetHasClass(timeLabelId, "Hidden", !hasTime);
        layoutCache.times[i] = hasTime;
    }
    if (hasTime) {
        layout.SetDialogVariableString(timeLabelId, `msg_time_${i}`, `${msg.replayTime.toFixed(2)}s`);
    }

    for (let p = 0; p < MAX_MSG_PARTS; p++) renderPart(layout, i, p, msg.parts[p]);
}

function UpdateHudMessages() {
    hudTickCounter++;
    const now = Instance.GetGameTime();
    if (now - lastExpiryCheckTime >= EXPIRY_CHECK_INTERVAL) {
        lastExpiryCheckTime = now;
        const initialLen = hudMessages.length;
        hudMessages = hudMessages.filter(m => now - m.time < MESSAGE_LIFETIME);
        if (hudMessages.length !== initialLen) { structuralDirty = true; hudDirty = true; }
    }
    if (!hudDirty) return;
    if (!structuralDirty) {
        const sinceLast = hudTickCounter - lastHudSyncTick;
        if (sinceLast < HUD_SYNC_RATE) return;
    }
    lastHudSyncTick = hudTickCounter;
    hudDirty = false;
    const layout = GetHudLayout();
    if (!layout) return;
    if (structuralDirty) {
        structuralDirty = false;
        dirtyCells.clear();
        for (let i = 0; i < MAX_MESSAGES; i++) renderRow(layout, i);
    } else {
        for (const key of dirtyCells) {
            const sep = key.indexOf("_");
            const i = parseInt(key.slice(0, sep), 10);
            const p = parseInt(key.slice(sep + 1), 10);
            if (p === -1) renderRow(layout, i);
            else {
                const msg = hudMessages[hudMessages.length - 1 - i];
                renderPart(layout, i, p, msg ? msg.parts[p] : null);
            }
        }
        dirtyCells.clear();
    }
}

// ============================================================================
// HUD HELPERS
// ============================================================================
function RefreshHud(/** @type {string} */ name, /** @type {string} */ msg) {
    const lines = msg.split('\n');
    const maxLen = lines.reduce((max, line) => Math.max(max, line.length), 0);
    const paddedLines = lines.map(line => {
        const pad = maxLen - line.length;
        const left = Math.floor(pad / 2);
        const right = pad - left;
        return ' '.repeat(left) + line + ' '.repeat(right);
    });
    const combined = paddedLines.join('\n');
    const s = combined.replace(/ /g, NBSP).replace(/\n/g, " ");
    Instance.EntFireAtName({ name: name, input: "Kill" });
    Console.ServerCommand(`ent_create env_hudhint { "message" "${s}" "targetname" "${name}" };`);
    waitForTicks(1).then(() => {
        Instance.EntFireAtName({ name, input: "ShowHudHint", activator: GetHostPawn() });
    });
}

function CloseHud(/** @type {string} */ name) {
    Console.ServerCommand(`ent_fire ${name} HideHudHint`);
    Console.ServerCommand(`ent_fire_delay ${name} kill 1`);
}

function ShowWelcomeText(/** @type {number} */ slot) {
    const layout = GetHudLayout();
    if (!layout) return;
    layout.SetHasClassForPlayer(slot, "pu_welcome", "Show", true);
    waitForTicks(256).then(() => {
        const l = GetHudLayout();
        if (l) l.SetHasClassForPlayer(slot, "pu_welcome", "Show", false);
    });
}

// ============================================================================
// BOT DUCK + SHOOT + ATTACK2 STATE
// ============================================================================
function CreateBotAnchorState(/** @type {string} */ prefix, /** @type {string} */ entityClass) {
    const anchors = new Map();
    return {
        prefix,
        anchors,
        set(/** @type {CSPlayerPawn} */ pawn, /** @type {CSPlayerController} */ controller, /** @type {boolean | number} */ enabled) {
            if (!IsValidEnt(pawn) || !IsValidEnt(controller)) return;
            const slot = controller.GetPlayerSlot();
            const anchorName = `${prefix}_${slot}`;
            Instance.EntFireAtName({ name: anchorName, input: "Kill" });
            anchors.delete(slot);
            if (!enabled) return;
            const pawnName = EnsurePawnName(pawn, slot);
            Console.ServerCommand(
                `ent_create ${entityClass} { targetname "${anchorName}" parentname "${pawnName}" parentAttachmentName weapon_center }`
            );
            anchors.set(slot, anchorName);
        },
        clear(/** @type {number} */ slot) {
            if (!anchors.has(slot)) return;
            Instance.EntFireAtName({ name: anchors.get(slot), input: "Kill" });
            anchors.delete(slot);
        },
        isActive(/** @type {CSPlayerController} */ controller) {
            if (!IsValidEnt(controller)) return false;
            const slot = controller.GetPlayerSlot();
            if (!anchors.has(slot)) return false;
            const anchor = Instance.FindEntityByName(anchors.get(slot));
            if (!IsValidEnt(anchor)) { anchors.delete(slot); return false; }
            return true;
        },
    };
}

const BotAnchors = {
    duck:    CreateBotAnchorState("pu_duckhelper",    "info_choreo_anchor"),
    shoot:   CreateBotAnchorState("pu_shoothelper",   "info_target_choreo"),
    attack2: CreateBotAnchorState("pu_attack2helper", "info_data"),
};
const ALL_BOT_ANCHORS = [BotAnchors.duck, BotAnchors.shoot, BotAnchors.attack2];

function ClearBotStatesForSlot(/** @type {number} */ slot) { for (const a of ALL_BOT_ANCHORS) a.clear(slot); }
function ClearAllBotStates() {
    for (const a of ALL_BOT_ANCHORS) for (const slot of Array.from(a.anchors.keys())) a.clear(slot);
}

function DoOneShotAttack2(/** @type {CSPlayerPawn} */ pawn, /** @type {CSPlayerController} */ controller) {
    if (!IsValidEnt(pawn) || !IsValidEnt(controller)) return;
    BotAnchors.attack2.set(pawn, controller, true);
    const slot = controller.GetPlayerSlot();
    let attempts = 0;
    const poll = () => {
        if (!controller.IsValid() || !pawn.IsValid()) { BotAnchors.attack2.clear(slot); return; }
        if (pawn.WasInputJustPressed(CSInputs.ATTACK2) || pawn.IsInputPressed(CSInputs.ATTACK2)) {
            BotAnchors.attack2.clear(slot);
            return;
        }
        if (++attempts >= 30) { BotAnchors.attack2.clear(slot); return; }
        waitForTicks(1).then(poll);
    };
    waitForTicks(1).then(poll);
}

function BotHoldingGrenade(/** @type {CSPlayerPawn} */ pawn) {
    if (!IsValidEnt(pawn)) return false;
    const active = pawn.GetActiveWeapon();
    if (!IsValidEnt(active)) return false;
    try {
        const data = active.GetData();
        if (!data) return false;
        return data.GetGearSlot() === CSGearSlot.GRENADES;
    } catch (e) { return false; }
}

function ShowDuckHint(/** @type {CSPlayerPawn} */ pawn) {
    if (!IsValidEnt(pawn)) return;
    Instance.EntFireAtName({ name: "pu_duck_hint", input: "ShowHudHint", activator: pawn });
    const token = ++duckHintToken;
    waitForTicks(240).then(() => {
        if (token === duckHintToken) Instance.EntFireAtName({ name: "pu_duck_hint", input: "HideHudHint" });
    });
}

// ============================================================================
// BOT / WEAPON HELPERS
// ============================================================================
function FindAimedPlayer(/** @type {CSPlayerPawn} */ pawn, /** @type {number} */ maxDistance = 8192) {
    if (!IsValidEnt(pawn)) return null;
    const eyePos = pawn.GetEyePosition();
    const end = PointAhead(eyePos, GetEyeForward(pawn), maxDistance);
    const tr = Instance.TraceLine({ start: eyePos, end, ignoreEntity: pawn, traceHitboxes: true });
    if (!tr.didHit || !tr.hitEntity || !tr.hitEntity.IsValid()) return null;
    const hitPawn = tr.hitEntity;
    return GetValidPlayers().find(c => c.GetPlayerPawn() === hitPawn) || null;
}

function FindAimedBot(/** @type {CSPlayerPawn} */ pawn, /** @type {number} */ maxDistance = 8192) {
    const controller = FindAimedPlayer(pawn, maxDistance);
    return controller && controller.IsBot() ? controller : null;
}

function FindBotByName(/** @type {string | null | undefined} */ nameFragment) {
    if (!nameFragment) return null;
    const searchStr = nameFragment.toString().toLowerCase();
    return GetValidPlayers().find(p => p.IsBot() && p.GetPlayerName().toLowerCase().includes(searchStr)) || null;
}

function FindAimedBotOrReport(/** @type {CSPlayerPawn} */ hostPawn) {
    const controller = FindAimedBot(hostPawn);
    if (!controller) { PrintToConsole("> No bot in crosshair."); PlaySound("error"); }
    return controller;
}

function FindBotByNameOrReport(/** @type {string | null | undefined} */ name) {
    const controller = FindBotByName(name);
    if (!controller) { PrintToConsole(`> No bot named '${name}'.`); PlaySound("error"); }
    return controller;
}

function GetWeaponDataName(/** @type {CSWeaponBase | null | undefined} */ weapon) {
    if (!IsValidEnt(weapon)) return null;
    try {
        const data = weapon.GetData();
        if (data) {
            const name = data.GetName();
            if (name) return name;
        }
    } catch (e) {}
    return weapon.GetClassName();
}

const PRIMARY_WEAPON_NAMES = new Set([
    "weapon_galilar", "weapon_famas", "weapon_ak47", "weapon_m4a1", "weapon_m4a1_silencer",
    "weapon_sg556", "weapon_aug", "weapon_ssg08", "weapon_awp", "weapon_g3sg1", "weapon_scar20",
    "weapon_nova", "weapon_xm1014", "weapon_sawedoff", "weapon_mag7",
    "weapon_m249", "weapon_negev",
    "weapon_mac10", "weapon_mp9", "weapon_mp7", "weapon_mp5sd", "weapon_ump45",
    "weapon_p90", "weapon_bizon",
]);

const SECONDARY_WEAPON_NAMES = new Set([
    "weapon_glock", "weapon_usp_silencer", "weapon_hkp2000", "weapon_p250",
    "weapon_fiveseven", "weapon_tec9", "weapon_cz75a", "weapon_deagle",
    "weapon_revolver", "weapon_elite",
]);

const MOLOTOV_NAMES = new Set(["weapon_molotov", "weapon_incgrenade"]);

function ClearSameSlotFor(/** @type {CSPlayerPawn} */ pawn, /** @type {string} */ fullName) {
    const destroy = (/** @type {CSWeaponBase | null | undefined} */ w) => {
        if (IsValidEnt(w)) {
            try { pawn.DestroyWeapon(w); } catch (e) {}
        }
    };

    if (PRIMARY_WEAPON_NAMES.has(fullName)) {
        for (const oldName of PRIMARY_WEAPON_NAMES) destroy(pawn.FindWeapon(oldName));
    } else if (SECONDARY_WEAPON_NAMES.has(fullName)) {
        for (const oldName of SECONDARY_WEAPON_NAMES) destroy(pawn.FindWeapon(oldName));
    } else if (MOLOTOV_NAMES.has(fullName)) {
        for (const oldName of MOLOTOV_NAMES) destroy(pawn.FindWeapon(oldName));
    }
}

// Gives the pawn an entity name (needed for parentname lookups) if it has none yet.
function EnsurePawnName(/** @type {CSPlayerPawn} */ pawn, /** @type {number} */ slot, /** @type {string} */ prefix = "pu_botpawn") {
    let pawnName = pawn.GetEntityName();
    if (!pawnName || pawnName === "") {
        pawnName = `${prefix}_${slot}`;
        pawn.SetEntityName(pawnName);
    }
    return pawnName;
}

function SwitchToWeaponSafe(/** @type {CSPlayerPawn} */ pawn, /** @type {CSWeaponBase | null | undefined} */ weapon) {
    if (!IsValidEnt(weapon)) return;
    try { pawn.SwitchToWeapon(weapon); } catch (e) {}
}

// Freshly created weapons only exist on the next tick, so the switch has to wait for it.
function SwitchToKnifeNextTick(/** @type {CSPlayerPawn} */ pawn) {
    waitForTicks(1).then(() => {
        if (!IsValidEnt(pawn)) return;
        SwitchToWeaponSafe(pawn, pawn.FindWeaponBySlot(CSGearSlot.KNIFE));
    });
}

function EquipWeaponOnPawn(/** @type {CSPlayerPawn} */ pawn, /** @type {string | null | undefined} */ weaponName) {
    if (!IsValidEnt(pawn) || !weaponName) return false;
    const fullName = weaponName.startsWith("weapon_") ? weaponName : `weapon_${weaponName}`;

    if (fullName.startsWith("weapon_knife")) {
        return EquipKnifeForPawn(pawn, fullName);
    }

    ClearSameSlotFor(pawn, fullName);

    try {
        pawn.GiveNamedItem(fullName, true);
        waitForTicks(1).then(() => {
            if (!IsValidEnt(pawn)) return;
            SwitchToWeaponSafe(pawn, pawn.FindWeapon(fullName));
        });
        return true;
    } catch (e) {
        return false;
    }
}

function EquipKnifeForPawn(/** @type {CSPlayerPawn} */ pawn, /** @type {string} */ fullName) {
    if (!IsValidEnt(pawn)) return false;
    const controller = pawn.GetPlayerController();
    if (!IsValidEnt(controller)) return false;
    const isHost = controller.GetPlayerSlot() === 0;

    

    if (controller.IsBot()) {
        if (!IsValidEnt(pawn.FindWeaponBySlot(CSGearSlot.KNIFE))) {
            pawn.GiveNamedItem("weapon_knife", true);
        }
        SwitchToKnifeNextTick(pawn);
        return true;
    }
    else{
    // Search all knife entities and kill them if their parent is the pawn
        const knives = Entities.FindByClass("weapon_knife");
        for (const knife of knives) {
            if (knife.GetParent() === pawn) {
                try { knife.Kill(); } catch (e) {}
            }
        }
    }

    const pawnName = EnsurePawnName(pawn, controller.GetPlayerSlot(), "pu_pawn");

    waitForTicks(1).then(() => {
        if (!IsValidEnt(pawn)) return;
        Console.ServerCommand(
            `ent_create ${fullName} { parentname "${pawnName}" parentAttachmentName weapon_centre }`
        );
        SwitchToKnifeNextTick(pawn);
    });

    if (isHost) currentKnifeKey = fullName;
    if (PU_STATE.weaponMenuOpen) RefreshWeaponMenuState();
    return true;
}

// ============================================================================
// RENDERING
// ============================================================================
function DrawLine(/** @type {{ x: number, y: number, z: number }} */ v1, /** @type {{ x: number, y: number, z: number }} */ v2, /** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b, /** @type {number} */ dur = 0.05) {
    Instance.DebugLine({ start: v1, end: v2, duration: dur, color: { r, g, b } });
}

function DrawBoxEdges(/** @type {{ x: number, y: number, z: number }} */ mn, /** @type {{ x: number, y: number, z: number }} */ mx, /** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) {
    const c = [
        {x:mn.x,y:mn.y,z:mn.z}, {x:mx.x,y:mn.y,z:mn.z},
        {x:mx.x,y:mx.y,z:mn.z}, {x:mn.x,y:mx.y,z:mn.z},
        {x:mn.x,y:mn.y,z:mx.z}, {x:mx.x,y:mn.y,z:mx.z},
        {x:mx.x,y:mx.y,z:mx.z}, {x:mn.x,y:mx.y,z:mx.z},
    ];
    DrawLine(c[0],c[1],r,g,b); DrawLine(c[1],c[2],r,g,b);
    DrawLine(c[2],c[3],r,g,b); DrawLine(c[3],c[0],r,g,b);
    DrawLine(c[4],c[5],r,g,b); DrawLine(c[5],c[6],r,g,b);
    DrawLine(c[6],c[7],r,g,b); DrawLine(c[7],c[4],r,g,b);
    DrawLine(c[0],c[4],r,g,b); DrawLine(c[1],c[5],r,g,b);
    DrawLine(c[2],c[6],r,g,b); DrawLine(c[3],c[7],r,g,b);
}

// ============================================================================
// LINEUP: PHYSICS CONSTANTS
// ============================================================================
const THROW_SPEED_LEFT    = 675.0;
const THROW_SPEED_RIGHT   = 202.5;
const THROW_SPEED_BOTH    = 438.75;
const JUMP_HEIGHT         = 25.90625;
const JUMP_HEIGHT_DUCK    = 26.21875;
const JUMP_VEL_Z          = 273.48783;
const JUMP_VEL_Z_DUCK     = 277.39408;
const JUMP_FORWARD_OFFSET = 2.89310;
const JUMP_FORWARD_VEL    = 37.5;
const ARM_REACH_DISTANCE  = 16.0;
const GRENADE_MAX_LIFETIME_G = 15.0;
const MAX_SCAN_TICKS         = 800;

function GetThrowArmSpeed(/** @type {string} */ click) {
    return click === "right" ? THROW_SPEED_RIGHT : click === "middle" ? THROW_SPEED_BOTH : THROW_SPEED_LEFT;
}

// ============================================================================
// LINEUP: PHYSICS HELPERS
// ============================================================================
function getAdjustedForward(/** @type {number} */ pitch, /** @type {number} */ yaw) {
    let p = pitch;
    if (p <= 90.0) { if (p < -90.0) p += 360.0; } else { p -= 360.0; }
    p -= (90.0 - Math.abs(p)) * 10.0 / 90.0;
    return QAngleToForward({ pitch: p, yaw });
}

function moveDirToYawOffset(/** @type {string} */ moveDir) {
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

function buildThrow(/** @type {{ pitch: number, yaw: number }} */ targetAngles, /** @type {{ x: number, y: number, z: number }} */ eyePos) {
    const fwd    = getAdjustedForward(targetAngles.pitch, targetAngles.yaw);
    const info   = ParseThrowType(throwType);
    const isJump = info.isJump;
    const isDuck = info.isDuck;
    const isMoving = info.moveDir !== "" && isJump;

    const moveRad = (targetAngles.yaw + moveDirToYawOffset(info.moveDir)) * DEG2RAD;
    const armSpeed = GetThrowArmSpeed(throwClick);

    const posOffset  = isMoving ? JUMP_FORWARD_OFFSET : 0;
    const forwardVel = isMoving ? JUMP_FORWARD_VEL    : 0;

    const dynOk = refThrow.eyeZ !== null && refThrow.throwType === throwType && refThrow.throwClick === throwClick;

    let spawnEyeZ;
    if (dynOk) spawnEyeZ = refThrow.eyeZ;
    else {
        let viewOffsetZ = 0;
        if (throwClick === "middle") viewOffsetZ -= 6.0;
        if (throwClick === "right")  viewOffsetZ -= 12.0;
        spawnEyeZ = eyePos.z + viewOffsetZ + (isJump ? (isDuck ? JUMP_HEIGHT_DUCK : JUMP_HEIGHT) : 0);
    }

    const jumpV = isJump ? (dynOk && refThrow.jumpVelZ !== null ? refThrow.jumpVelZ : (isDuck ? JUMP_VEL_Z_DUCK : JUMP_VEL_Z)) : 0;

    const effPosOffset = dynOk && isMoving && refThrow.posOffset !== null ? refThrow.posOffset : posOffset;
    const effFwdVel    = dynOk && isMoving && refThrow.fwdVel    !== null ? refThrow.fwdVel    : forwardVel;

    const worldPosX = dynOk && !isMoving && refThrow.worldPosX !== null ? refThrow.worldPosX : 0;
    const worldPosY = dynOk && !isMoving && refThrow.worldPosY !== null ? refThrow.worldPosY : 0;
    const worldVelX = dynOk && !isMoving && refThrow.worldVelX !== null ? refThrow.worldVelX : 0;
    const worldVelY = dynOk && !isMoving && refThrow.worldVelY !== null ? refThrow.worldVelY : 0;

    const throwOrigin = {
        x: eyePos.x + (isMoving ? Math.cos(moveRad) * effPosOffset : 0) + worldPosX,
        y: eyePos.y + (isMoving ? Math.sin(moveRad) * effPosOffset : 0) + worldPosY,
        z: spawnEyeZ,
    };
    const spawn = PointAhead(throwOrigin, fwd, ARM_REACH_DISTANCE);
    const velocity = {
        x: fwd.x * armSpeed + (isMoving ? Math.cos(moveRad) * effFwdVel : 0) + worldVelX,
        y: fwd.y * armSpeed + (isMoving ? Math.sin(moveRad) * effFwdVel : 0) + worldVelY,
        z: fwd.z * armSpeed + jumpV,
    };
    return { spawn, velocity };
}

// ============================================================================
// LINEUP: GRENADE HELPERS
// ============================================================================
function GrenadeClassToType(/** @type {string} */ className) {
    const def = GrenadeDefByClass(className);
    return def ? GrenadeTypeOf(def) : CSGrenadeType.SMOKE;
}

function GetAllGrenades() {
    const a = [];
    for (const cls of GRENADE_CLASSES) {
        for (const e of Instance.FindEntitiesByClass(cls)) {
            const name = e.GetEntityName() || "";
            if (name.startsWith("sim_nade_") || name.startsWith("sim_smk_")) continue;
            a.push(e);
        }
    }
    return a;
}

function SnapshotAllGrenades() { return new Set(GetAllGrenades()); }

// ============================================================================
// LINEUP: SCAN PRE-STATE CAPTURE / RESTORE
// ============================================================================
function CaptureScanPreState() {
    const snapshot = {
        trajectoryTimeSpectator: Console.GetConvarNumber("sv_grenade_trajectory_time_spectator") ?? 0,
        pawns: [],
    };
    for (const ctrl of GetValidPlayers()) {
        const pawn = ctrl.GetPlayerPawn();
        if (!IsValidEnt(pawn)) continue;
        const pos = pawn.GetAbsOrigin();
        const ang = pawn.GetEyeAngles();
        const active = pawn.GetActiveWeapon();
        snapshot.pawns.push({
            slot: ctrl.GetPlayerSlot(),
            isBot: ctrl.IsBot(),
            team: ctrl.GetTeamNumber(),
            x: pos.x, y: pos.y, z: pos.z,
            pitch: ang.pitch, yaw: ang.yaw, roll: ang.roll,
            ducking: IsPawnDucking(pawn),
            weapon: (IsValidEnt(active)) ? active.GetClassName() : null,
        });
    }
    return snapshot;
}

async function RestoreScanPreState() {
    const preState = scanPreState;
    scanPreState = null;
    if (!preState) return;

    Console.SetConvar("sv_grenade_trajectory_time_spectator", preState.trajectoryTimeSpectator);

    const humans   = preState.pawns.filter(p => !p.isBot && IsPlayableTeam(p.team));
    const tBotSnaps  = preState.pawns.filter(p => p.isBot && p.team === 2);
    const ctBotSnaps = preState.pawns.filter(p => p.isBot && p.team === 3);

    for (let i = 0; i < tBotSnaps.length; i++)  Console.ServerCommand("bot_add_t");
    for (let i = 0; i < ctBotSnaps.length; i++) Console.ServerCommand("bot_add_ct");

    const expectedBots = tBotSnaps.length + ctBotSnaps.length;
    for (let i = 0; i < 60; i++) {
        let playerPawns = 0;
        for (const p of humans) {
            const ctrl = Instance.GetPlayerController(p.slot);
            if (!IsValidEnt(ctrl)) continue;
            const pawn = ctrl.GetPlayerPawn();
            if (IsValidEnt(pawn) && pawn.IsAlive()) playerPawns++;
        }
        if (playerPawns === humans.length && GetBots().length === expectedBots) break;
        await waitForTicks(1);
    }
    await waitForTicks(2);

    const placePawn = (/** @type {CSPlayerPawn} */ pawn, /** @type {{ slot: number, isBot: boolean, team: number, x: number, y: number, z: number, pitch: number, yaw: number, roll: number, ducking: boolean, weapon: string | null }} */ snap, /** @type {{ x: number, y: number, z: number }} */ pos = snap) => {
        DoTeleport(pawn, {
            x: pos.x, y: pos.y, z: pos.z,
            pitch: snap.pitch, yaw: snap.yaw, roll: snap.roll,
            ducking: snap.ducking,
            weapon: snap.weapon,
        }, false);
    };

    for (const p of humans) {
        const ctrl = Instance.GetPlayerController(p.slot);
        if (!IsValidEnt(ctrl)) continue;
        const pawn = ctrl.GetPlayerPawn();
        if (!IsValidEnt(pawn)) continue;
        placePawn(pawn, p, (p.slot === 0 && scanOrigin) ? scanOrigin : p);
    }

    const allBots = GetBots();
    const placeBots = (/** @type {number} */ team, /** @type {{ slot: number, isBot: boolean, team: number, x: number, y: number, z: number, pitch: number, yaw: number, roll: number, ducking: boolean, weapon: string | null }[]} */ snaps) => {
        const ctrls = allBots.filter(b => b.GetTeamNumber() === team);
        for (let i = 0; i < snaps.length && i < ctrls.length; i++) {
            const ctrl = ctrls[i];
            const pawn = IsValidEnt(ctrl) ? ctrl.GetPlayerPawn() : null;
            if (!IsValidEnt(pawn)) continue;
            placePawn(pawn, snaps[i]);
            if (snaps[i].ducking) BotAnchors.duck.set(pawn, ctrl, true);
        }
    };
    placeBots(2, tBotSnaps);
    placeBots(3, ctBotSnaps);

    UpdateAllGlows(true);
    RenderPosBalloons();
}

// ============================================================================
// LINEUP: SCAN ENGINE
// ============================================================================
function startScanExecution(/** @type {{ yawRange: number, pitchRange: number, stepSize: number }} */ params) {
    const pawn = GetHostPawn();
    if (!pawn) return;

    scanPreState = CaptureScanPreState();

    Console.SetConvar("sv_grenade_trajectory_time_spectator", 0);
    Console.ServerCommand("bot_kick");

    const yR = params.yawRange;
    const pR = params.pitchRange;
    let   st = params.stepSize;
    if (st < 0.01) st = 0.01;
    const ang  = pawn.GetEyeAngles();
    const sy = ang.yaw   - yR, ey = ang.yaw   + yR;
    const sp = ang.pitch - pR, ep = ang.pitch + pR;
    const numY = ((ey - sy) / st) + 1;
    const numP = ((ep - sp) / st) + 1;
    foundLineups = []; scanQueue = []; activeProjectiles = [];
    scanTicksElapsed = 0;
    grenadeTracker.clear();
    knownProjectileEntities = SnapshotAllGrenades();
    for (let yi = 0; yi < numY; yi++) {
        const y = sy + yi * st;
        for (let pi = 0; pi < numP; pi++) {
            const p = sp + pi * st;
            const r = buildThrow({ pitch: p, yaw: y }, scanEyePos);
            scanQueue.push({ pitch: p, yaw: y, vx: r.velocity.x, vy: r.velocity.y, vz: r.velocity.z, spawn: r.spawn });
        }
    }
    totalScanAngles  = scanQueue.length;
    scanStartRealMs  = Date.now();
    ShowScanProgressPanel();
    ApplyPipPreview(false);
    ApplyGrenadeTrails(false);
    Console.SetConvar("host_timescale", SETTINGS.lineup_scan_speed.value);
    Console.ServerCommand(`volume 0`);
    PrintToConsole(`> Scan [${formatThrowName(throwType, throwClick)}]: ${totalScanAngles} projections.`);
    isScanning = true;
    UpdatePersistentOverlay();
}

async function FinalizeScan(/** @type {boolean} */ wasAborted) {
    for (const p of activeProjectiles) {
        const e = Instance.FindEntityByName(p.id);
        if (IsValidEnt(e)) e.Kill();
    }
    Console.ServerCommand(`ent_fire sim_nade_* kill`);
    Console.ServerCommand(`ent_fire sim_smk_* kill`);
    Console.SetConvar("host_timescale", 1.0);
    ApplyPipPreview(SETTINGS.pip_preview.value);
    ApplyGrenadeTrails(SETTINGS.grenade_trails.value);
    const done = totalScanAngles - scanQueue.length - activeProjectiles.length;
    isScanning = false; scanQueue = []; activeProjectiles = [];
    UpdatePersistentOverlay();

    PrintToConsole(wasAborted
        ? `> Scan aborted — ${done}/${totalScanAngles} angles, ${foundLineups.length} lineups.`
        : `> Scan done: ${foundLineups.length} valid paths.`);

    HideScanProgressPanel();

    await RestoreScanPreState();

    if (foundLineups.length > 0) {
        foundLineups.sort((a, b) => a.duration - b.duration);
        OpenResultMenu(2);
    } else if (wasAborted) {
        if (LU_UI.scanReopenToolbar) ReopenToolbarAtLineup(LU_UI.scanReopenSubIdx);
    } else {
        RefreshHud("LineupEmptyUI", "No lineups found");
        waitForTicks(120).then(() => {
            CloseHud("LineupEmptyUI");
            if (LU_UI.scanReopenToolbar) ReopenToolbarAtLineup(LU_UI.scanReopenSubIdx);
        });
    }

    await waitForTicks(32);
    Console.ServerCommand(`stopsound`);
    Console.ServerCommand(`volume 1`);
    PlaySound(wasAborted && foundLineups.length === 0 ? "error" : "success");
}

function processScanPhysics(/** @type {number} */ now) {
    if (!isScanning) return;
    scanTicksElapsed++;
    UpdateScanProgressPanel();

    const nadeType    = GrenadeClassToType(scannedGrenadeClass);
    const maxInFlight = SETTINGS.lineup_max_projectiles.value;

    const spawnThisTick = (scanTicksElapsed % 2) === 0;
    if (spawnThisTick && scanQueue.length > 0 && activeProjectiles.length < maxInFlight) {
        const node = scanQueue.shift();
        const id   = `sim_nade_${scanTicksElapsed}_${activeProjectiles.length}_${scanQueue.length}`;
        let spawned = null;
        try {
            spawned = Instance.SpawnGrenadeProjectile({
                type: nadeType,
                position: node.spawn,
                velocity: { x: node.vx, y: node.vy, z: node.vz },
            });
        } catch (e) {
            Console.Log(`> Scan grenade spawn failed: ${e}`);
        }
        if (IsValidEnt(spawned)) {
            spawned.SetEntityName(id);
            Instance.EntFireAtTarget({ target: spawned, input: "DisableShadow" });
            if (hideScanGrenade) {
                Instance.EntFireAtTarget({ target: spawned, input: "setscale", value: "0" });
                Instance.EntFireAtTarget({ target: spawned, input: "Alpha", value: "0" });
            }
            activeProjectiles.push({
                id, ent: spawned,
                pitch: node.pitch, yaw: node.yaw,
                vx: node.vx, vy: node.vy, vz: node.vz,
                age: 0, spawnGameTime: now, path: [],
            });
        }
    }

    for (let i = activeProjectiles.length - 1; i >= 0; i--) {
        const item = activeProjectiles[i];
        item.age++;
        const ent = item.ent;
        if (IsValidEnt(ent)) {
            if (item.spawnGameTime !== null) AppendIfMoved(item.path, ent.GetAbsOrigin());
            if (item.age < 5) continue;
            const stopped  = VecMag(ent.GetAbsVelocity()) < 0.1;
            const timedOut = item.spawnGameTime !== null && (now - item.spawnGameTime) >= GRENADE_MAX_LIFETIME_G;
            if (stopped || timedOut) {
                checkAndAddLineup(item, ent.GetAbsOrigin(), now);
                Instance.EntFireAtTarget({ target: ent, input: "kill" });
                activeProjectiles.splice(i, 1);
            } else if (item.age > MAX_SCAN_TICKS) {
                Instance.EntFireAtTarget({ target: ent, input: "kill" });
                activeProjectiles.splice(i, 1);
            }
        } else if (item.spawnGameTime !== null) {
            Instance.EntFireAtName({ name: "inferno", input: "kill" });
            if (item.path.length > 0) checkAndAddLineup(item, item.path[item.path.length - 1], now);
            activeProjectiles.splice(i, 1);
        } else if (item.age > 10) {
            activeProjectiles.splice(i, 1);
        }
    }
    if (scanQueue.length === 0 && activeProjectiles.length === 0) FinalizeScan(false);
}

function checkAndAddLineup(/** @type {{ id: string, ent: Entity, pitch: number, yaw: number, vx: number, vy: number, vz: number, age: number, spawnGameTime: number | null, path: { x: number, y: number, z: number }[] }} */ item, /** @type {{ x: number, y: number, z: number }} */ pos, /** @type {number} */ now) {
    for (let i = 0; i < MAX_ZONES; i++) {
        const z = zones[i];
        if (!z.min || !z.max) continue;
        if (pos.x >= z.min.x && pos.x <= z.max.x &&
            pos.y >= z.min.y && pos.y <= z.max.y &&
            pos.z >= z.min.z && pos.z <= z.max.z) {
            const airTime = item.spawnGameTime !== null ? (now - item.spawnGameTime) : 0;
            foundLineups.push({ pitch: item.pitch, yaw: item.yaw, path: [...item.path], duration: airTime, zoneIndex: i });
            return;
        }
    }
}

// ============================================================================
// LINEUP: ZONE RENDERING
// ============================================================================
function drawTargetZone(/** @type {CSPlayerPawn} */ pawn) {
    const focusIdx = (LU_UI.targetOpen && LU_UI.targetRow === 1) ? LU_UI.targetZoneIdx : activeZoneIndex;
    for (let i = 0; i < MAX_ZONES; i++) {
        const z = zones[i];
        const [r, g, b] = ZONE_COLORS[i];
        if (z.min && z.max) DrawBoxEdges(z.min, z.max, r, g, b);
        if (i === focusIdx && z.points.length > 0 && z.points.length < 3 && pawn) {
            const sp = GetAimTraceEnd(pawn);
            if (z.points.length === 1) {
                const p1 = z.points[0];
                DrawLine(p1, {x:sp.x,y:sp.y,z:p1.z}, r, g, b);
                DrawLine(sp, {x:sp.x,y:sp.y,z:p1.z}, Math.max(0, r-55), Math.max(0, g-55), Math.max(0, b-55));
                DrawLine({x:p1.x,y:p1.y,z:p1.z},{x:sp.x,y:p1.y,z:p1.z}, r, g, b);
                DrawLine({x:sp.x,y:p1.y,z:p1.z},{x:sp.x,y:sp.y,z:p1.z}, r, g, b);
                DrawLine({x:sp.x,y:sp.y,z:p1.z},{x:p1.x,y:sp.y,z:p1.z}, r, g, b);
                DrawLine({x:p1.x,y:sp.y,z:p1.z},{x:p1.x,y:p1.y,z:p1.z}, r, g, b);
            } else if (z.points.length === 2) {
                const [p1, p2] = z.points;
                const zLo = Math.min(p1.z, p2.z, sp.z);
                const zHi = Math.max(p1.z, p2.z, sp.z);
                DrawBoxEdges(
                    { x: Math.min(p1.x,p2.x), y: Math.min(p1.y,p2.y), z: zLo },
                    { x: Math.max(p1.x,p2.x), y: Math.max(p1.y,p2.y), z: zHi },
                    r, g, b
                );
            }
        }
    }
}

// ============================================================================
// LINEUP: PREVIEW / REFERENCE
// ============================================================================
function NewThrowInputState() {
    return { leftclick: false, rightclick: false, forward: false, backward: false, left: false, right: false, duck: false, jump: false };
}
const DEFAULT_THROW_INPUT = Object.freeze({ ...NewThrowInputState(), leftclick: true });

function CaptureThrowInputs(/** @type {CSPlayerPawn} */ pawn, /** @type {{ leftclick: boolean, rightclick: boolean, forward: boolean, backward: boolean, left: boolean, right: boolean, duck: boolean, jump: boolean } | null | undefined} */ state) {
    const throwing = pawn.WasInputJustReleased(CSInputs.ATTACK) || pawn.WasInputJustReleased(CSInputs.ATTACK2) ||
                     pawn.IsInputPressed(CSInputs.ATTACK)       || pawn.IsInputPressed(CSInputs.ATTACK2);
    if (!throwing) return state;
    const s = state ?? NewThrowInputState();
    if (pawn.IsInputPressed(CSInputs.ATTACK))  s.leftclick  = true;
    if (pawn.IsInputPressed(CSInputs.ATTACK2)) s.rightclick = true;
    if (pawn.IsInputPressed(CSInputs.FORWARD)) s.forward    = true;
    if (pawn.IsInputPressed(CSInputs.BACK))    s.backward   = true;
    if (pawn.IsInputPressed(CSInputs.LEFT))    s.left       = true;
    if (pawn.IsInputPressed(CSInputs.RIGHT))   s.right      = true;
    if (pawn.IsInputPressed(CSInputs.DUCK))    s.duck       = true;
    if (pawn.IsInputPressed(CSInputs.JUMP) || pawn.WasInputJustPressed(CSInputs.JUMP)) s.jump = true;
    return s;
}

function ThrowInputMoveString(/** @type {NonNullable<Parameters<typeof CaptureThrowInputs>[1]>} */ s) {
    const yAxis = (s.forward ? 1 : 0) - (s.backward ? 1 : 0);
    const xAxis = (s.left    ? 1 : 0) - (s.right    ? 1 : 0);
    let moveStr = "";
    if (yAxis ===  1) moveStr += "w"; else if (yAxis === -1) moveStr += "s";
    if (xAxis ===  1) moveStr += "a"; else if (xAxis === -1) moveStr += "d";
    return moveStr;
}

function DetermineThrowTypeFromState(/** @type {Parameters<typeof CaptureThrowInputs>[1]} */ state) {
    if (!state) return { typeStr: null, clickStr: null, valid: false };
    const moveStr = ThrowInputMoveString(state);
    if (moveStr !== "" && !state.jump) return { typeStr: null, clickStr: null, valid: false };
    const clickStr = (state.leftclick && state.rightclick) ? "middle" : (state.rightclick ? "right" : "left");
    const typeStr  = moveStr + (state.jump ? "jump" : "stand") + (state.duck ? "duck" : "");
    return { typeStr, clickStr, valid: true };
}

function UpdateAllPawnThrowInputs() {
    for (const ctrl of GetValidPlayers()) {
        const pawn = ctrl.GetPlayerPawn();
        if (!IsValidEnt(pawn)) continue;
        const slot = ctrl.GetPlayerSlot();
        if (slot === -1) continue;
        const prev = pawnThrowInputTracker.get(slot) || null;
        const updated = CaptureThrowInputs(pawn, prev);
        if (updated) pawnThrowInputTracker.set(slot, updated);
    }
}

function FindNewGrenadeProjectile() {
    for (const cls of GRENADE_CLASSES) {
        for (const ent of Instance.FindEntitiesByClass(cls)) {
            if (!knownProjectileEntities.has(ent)) return { ent, cls };
        }
    }
    return null;
}

function TrackAndCatchReferenceThrow(/** @type {CSPlayerPawn} */ pawn) {
    if (!pawn) return;
    capturedRefState = CaptureThrowInputs(pawn, capturedRefState);

    const found = FindNewGrenadeProjectile();
    if (!found || !found.ent.IsValid()) return;

    const engineSpawn = found.ent.GetAbsOrigin();
    const engineVel   = found.ent.GetAbsVelocity();
    found.ent.Kill();

    const thrown = DetermineThrowTypeFromState(capturedRefState ?? DEFAULT_THROW_INPUT);
    if (!thrown.valid) {
        PlaySound("error");
        capturedRefState = null;
        return;
    }

    scannedGrenadeClass = found.cls;
    throwClick = thrown.clickStr;
    throwType  = thrown.typeStr;

    const anchor = playerStateHistory[0] || {
        eyePos: pawn.GetEyePosition(),
        origin: pawn.GetAbsOrigin(),
        angles: pawn.GetEyeAngles(),
    };
    const currentAngles = pawn.GetEyeAngles();
    const fwdRef      = getAdjustedForward(currentAngles.pitch, currentAngles.yaw);
    const armSpeedRef = GetThrowArmSpeed(throwClick);

    const info       = ParseThrowType(throwType);
    const isMoveRef  = info.moveDir !== "";
    const moveRadRef = (currentAngles.yaw + moveDirToYawOffset(info.moveDir)) * DEG2RAD;

    const eyeX = engineSpawn.x - fwdRef.x * ARM_REACH_DISTANCE;
    const eyeY = engineSpawn.y - fwdRef.y * ARM_REACH_DISTANCE;
    const velX = engineVel.x   - fwdRef.x * armSpeedRef;
    const velY = engineVel.y   - fwdRef.y * armSpeedRef;

    refThrow.eyeZ     = engineSpawn.z - fwdRef.z * ARM_REACH_DISTANCE;
    refThrow.jumpVelZ = info.isJump ? (engineVel.z - fwdRef.z * armSpeedRef) : null;

    if (isMoveRef) {
        refThrow.posOffset = (eyeX - anchor.eyePos.x) * Math.cos(moveRadRef) + (eyeY - anchor.eyePos.y) * Math.sin(moveRadRef);
        refThrow.fwdVel    = velX * Math.cos(moveRadRef) + velY * Math.sin(moveRadRef);
        refThrow.worldPosX = refThrow.worldPosY = refThrow.worldVelX = refThrow.worldVelY = null;
    } else {
        refThrow.posOffset = null;
        refThrow.fwdVel    = null;
        refThrow.worldPosX = eyeX - anchor.eyePos.x;
        refThrow.worldPosY = eyeY - anchor.eyePos.y;
        refThrow.worldVelX = velX;
        refThrow.worldVelY = velY;
    }
    refThrow.throwType  = throwType;
    refThrow.throwClick = throwClick;
    scanOrigin = anchor.origin;
    scanEyePos = anchor.eyePos;

    isWaitingForReference = false;
    CloseScanSetupMenu(false);
    startScanExecution({
        yawRange:  LU_UI.scanYawRange,
        pitchRange: LU_UI.scanPitchRange,
        stepSize:  LU_UI.scanStepSize,
    });
}

// ============================================================================
// LINEUP: RENDERING OVERLAYS
// ============================================================================
function drawLineupOverlay() {
    if (!LU_UI.resultOpen || !foundLineups.length) return;
    const lu = foundLineups[LU_UI.resultIndex];
    if (lu?.path?.length > 1) {
        const baseColor = ZONE_COLORS[lu.zoneIndex ?? 0];
        const r = Math.min(255, baseColor[0] + 100);
        const g = Math.min(255, baseColor[1] + 100);
        const b = Math.min(255, baseColor[2] + 100);

        for (let j = 0; j < lu.path.length - 1; j++) {
            DrawLine(lu.path[j], lu.path[j+1], r, g, b, 0.15);
        }
    }
}

function pruneDeadEntities(/** @type {number} */ now) {
    if (Math.floor(now * 640) % 10 === 0) {
        const dead = [];
        for (const e of knownProjectileEntities) if (!e.IsValid()) dead.push(e);
        for (const e of dead) knownProjectileEntities.delete(e);
    }
}

// ============================================================================
// AUTOSAVE STATE
// ============================================================================
function UpdateAutosaveState(/** @type {CSPlayerPawn} */ pawn) {
    if (!SETTINGS.autosave_lineups.value) return;
    if (isScanning) return;
    if (!pawn) return;
    autosaveRefState = CaptureThrowInputs(pawn, autosaveRefState);
}

// ============================================================================
// NOBLIND
// ============================================================================
function UpdateNoblindState() {
    Instance.EntFireAtName({ name: "noblind_balloon_*", input: "Kill" });
    noblindBalloons.clear();
    if (!SETTINGS.noblind.value) return;
    const projectiles = Instance.FindEntitiesByClass("flashbang_projectile");
    for (const flash of projectiles) {
        if (!flash.IsValid()) continue;
        noblindBalloonId++;
        const pos = flash.GetAbsOrigin();
        const balloonName = `noblind_balloon_${noblindBalloonId}`;
        Console.ServerCommand(`ent_create prop_door_rotating { targetname "${balloonName}" model "models/props/de_overpass/balloon.vmdl" origin "${pos.x} ${pos.y} ${pos.z}" solid 6 rendercolor "255 255 255" disableshadows 1 }`);
        noblindBalloons.set(flash, balloonName);
    }
}

// ============================================================================
// RECORDING / PLAYBACK
// ============================================================================
function SpawnRecordedGrenade(/** @type {CSPlayerPawn} */ pawn, /** @type {{ type: CSGrenadeType, position: { x: number, y: number, z: number }, angles: { pitch: number, yaw: number, roll: number }, velocity: { x: number, y: number, z: number }, angularVelocity: { x: number, y: number, z: number } }} */ g) {
    scriptGrenadeSuppressUntil = Instance.GetGameTime() + 0.2;
    Instance.SpawnGrenadeProjectile({
        type: g.type,
        thrower: pawn,
        position: g.position,
        angles: g.angles,
        velocity: g.velocity,
        angularVelocity: g.angularVelocity,
    });
}

function SpawnGrenadeWithRadio(/** @type {CSPlayerPawn} */ pawn, /** @type {Parameters<typeof SpawnRecordedGrenade>[1]} */ g, /** @type {boolean} */ forceVoice = false) {
    SpawnRecordedGrenade(pawn, g);
    if (executeMode === "bot" && !forceVoice) return;
    const def = GrenadeDefByType(g.type);
    if (def) PlaySound(def.voice);
}

function DoRethrow(/** @type {CSPlayerPawn} */ pawn, /** @type {string | null | undefined} */ typeStr) {
    if (!pawn) return;
    const key = typeStr ? typeStr.toLowerCase().trim() : "last";
    const rec = lastGrenades[key];
    if (!rec) { PrintToConsole(`> No recorded ${key} to rethrow.`); PlaySound("error"); return; }
    SpawnRecordedGrenade(pawn, rec);
    PlaySound("click");
}

const uiCache = new Map();
function SetCachedText(/** @type {Entity} */ layout, /** @type {string} */ panelId, /** @type {string} */ varName, /** @type {string} */ text) {
    const key = `${panelId}|${varName}`;
    if (uiCache.get(key) === text) return;
    layout.SetDialogVariableString(panelId, varName, text);
    uiCache.set(key, text);
}
function SetCachedClass(/** @type {Entity} */ layout, /** @type {string} */ panelId, /** @type {string} */ cls, /** @type {boolean} */ on) {
    const key = `${panelId}|.${cls}`;
    if (uiCache.get(key) === on) return;
    layout.SetHasClass(panelId, cls, on);
    uiCache.set(key, on);
}

function UpdateExecuteUI() {
    const layout = GetHudLayout();
    if (!layout) return;

    SetCachedClass(layout, "pu_rec_status", "Hidden", activeRecordSlot === -1);

    let recordText;
    if (activeRecordSlot !== -1) {
        recordText = `Finish P${activeRecordSlot + 1}`;
    } else {
        const nextEmpty = executeRecordings.findIndex(r => r === null);
        recordText = nextEmpty !== -1 ? `Record P${nextEmpty + 1}` : `Overwrite P1`;
    }
    SetCachedText(layout, "pu_group_execute", "exec_record_text", recordText);
    SetCachedText(layout, "pu_group_execute", "exec_mode_text", executeMode === "bot" ? "MODE: BOT" : "MODE: UTIL");
    SetCachedText(layout, "pu_group_execute", "exec_loop_text", loopPlaybackActive ? "STOP" : "LOOP");
}

function StartNewRecording() {
    StopAllPlayback();

    let nextSlot = executeRecordings.findIndex(r => r === null);
    if (nextSlot === -1) nextSlot = 0;

    activeRecordSlot = nextSlot;
    executeRecordings[nextSlot] = {
        grenades: [],
        weaponChanges: [],
        frames: [],
        shots: [],
        team: 2,
        duration: 0,
    };
    recordStartTime = Instance.GetGameTime();

    recordReopenToolbar = HideToolbarForMenu();
    UpdatePersistentOverlay();

    const hostPawn = GetHostPawn();
    if (IsValidEnt(hostPawn)) {
        const rawTeam = hostPawn.GetTeamNumber();
        executeRecordings[nextSlot].team = NormalizeTeam(rawTeam);
        const active = hostPawn.GetActiveWeapon();
        if (IsValidEnt(active)) {
            // GetWeaponDataName also reports knife/weapon subclasses correctly
            executeRecordings[nextSlot].weaponChanges.push({ time: 0, weapon: GetWeaponDataName(active) });
        }
    }

    if (nextSlot > 0) {
        const prevRecs = [];
        for (let i = 0; i < nextSlot; i++) if (executeRecordings[i]) prevRecs.push(executeRecordings[i]);
        if (executeMode === "bot") {
            StartRecordingBotPlayback(prevRecs);
        } else {
            timingPlaybackGrenades = [];
            for (const rec of prevRecs) {
                for (const g of rec.grenades) timingPlaybackGrenades.push({ ...g });
            }
            timingPlaybackGrenades.sort((a, b) => a.time - b.time);
            timingPlaybackIndex = 0;
            timingPlaybackStartTime = recordStartTime;
        }
    }

    playbackGrenades = [];
    SetPlaybackIndicator(null);
    UpdateExecuteUI();

    PrintToConsole(`> Started recording P${nextSlot + 1}`);
}

function FinishActiveRecording() { if (activeRecordSlot !== -1) HandleRecordAction(); }
function StopAllPlayback() {
    if (loopPlaybackActive) StopLoopPlayback();
    if (botPlaybackState.active) StopBotPlayback();
    StopRecordingBotPlayback();
}

function HandleRecordAction() {
    if (activeRecordSlot === -1) {
        if (SETTINGS.exec_countdown.value) {
            StartCountdownThen(StartNewRecording, { showIndicator: "rec" });
        } else {
            StartNewRecording();
        }
        return;
    }

    const rec = executeRecordings[activeRecordSlot];

    let maxTime = 0;
    if (rec.frames.length > 0) maxTime = rec.frames[rec.frames.length - 1].t;
    for (const g of rec.grenades) maxTime = Math.max(maxTime, g.time);
    rec.duration = maxTime;

    if (rec.frames.length === 0 && rec.grenades.length === 0) {
        executeRecordings[activeRecordSlot] = null;
        PrintToConsole(`> Execute P${activeRecordSlot + 1} was empty. Discarded.`);
    } else {
        PrintToConsole(`> Finished Execute P${activeRecordSlot + 1} (${rec.frames.length} frames, ${rec.grenades.length} nades, ${rec.duration.toFixed(1)}s)`);
    }
    StopRecordingBotPlayback();
    activeRecordSlot = -1;
    timingPlaybackGrenades = [];

    if (recordReopenToolbar) {
        recordReopenToolbar = false;
        ReopenToolbarAtExecute(0);
    } else {
        UpdateExecuteUI();
        UpdatePersistentOverlay();
    }
}

function SetPlaybackIndicator(/** @type {string | null} */ mode) {
    const layout = GetHudLayout();
    if (!layout) return;
    layout.SetHasClass("pu_replay_status", "Hidden", mode !== "replay");
    layout.SetHasClass("pu_loop_status",   "Hidden", mode !== "loop");
}

function GetExecuteRecordings() { return executeRecordings.filter(r => r !== null); }

function PrepareUtilPlayback() {
    playbackGrenades = [];
    let maxDuration = 1;
    for (const rec of GetExecuteRecordings()) {
        maxDuration = Math.max(maxDuration, rec.duration);
        for (const g of rec.grenades) playbackGrenades.push({ ...g });
    }
    if (playbackGrenades.length === 0) return false;
    playbackGrenades.sort((a, b) => a.time - b.time);
    playbackStartTime = Instance.GetGameTime();
    playbackEndTime = maxDuration;
    playbackIndex = 0;
    return true;
}

function PrimeBotsForPlayback(/** @type {Parameters<typeof CreateBotSession>[0][]} */ recordings) {
    const botRecordings = recordings.filter(r => r.frames.length > 0);
    if (botRecordings.length === 0) return Promise.resolve(false);

    return EnsureBotsForPlayback(botRecordings).then((ok) => {
        if (!ok) return false;
        const { sessions } = BuildBotSessions(botRecordings, { fallbackToFirstBot: true });
        for (const session of sessions) PrimeBotSession(session);
        return sessions.length > 0;
    });
}

function PrimeBotSession(/** @type {ReturnType<typeof CreateBotSession>} */ session) {
    const pawn = session.botPawn;
    const rec = session.recording;
    if (!IsValidEnt(pawn) || !pawn.IsAlive() || rec.frames.length === 0) return false;

    const frame = rec.frames[0];

    const initialWeapon = (rec.weaponChanges.length > 0 && rec.weaponChanges[0].time === 0)
        ? rec.weaponChanges[0].weapon
        : null;

    DoTeleport(pawn, {
        x: frame.x, y: frame.y, z: frame.z,
        pitch: frame.pitch, yaw: frame.yaw, roll: frame.roll,
        ducking: !!frame.duck,
        weapon: initialWeapon,
    }, false);

    session.frameIdx = 0;
    session.weaponIdx = 0;
    session.grenadeIdx = 0;
    session.initialized = true;
    session.lastDuckState = !!frame.duck;
    session.lastShootState = false;
    session.lastAttack2State = false;
    return true;
}

function StartBotExecutes(/** @type {boolean} */ loopMode, /** @type {string} */ verb) {
    const botRecordings = GetExecuteRecordings().filter(r => r.frames.length > 0);
    if (botRecordings.length === 0) {
        PrintToConsole(`> No frame data to ${verb}.`);
        PlaySound("error");
        return false;
    }
    StartBotPlayback(botRecordings, loopMode);
    return true;
}

function HandleReplayAction() {
    FinishActiveRecording();
    StopAllPlayback();

    const doPlayback = () => {
        KillAllGrenades();
        if (executeMode === "bot") { StartBotExecutes(false, "play"); return; }
        if (!PrepareUtilPlayback()) { PrintToConsole("> No UTIL executes to play."); PlaySound("error"); return; }
        SetPlaybackIndicator("replay");
        PrintToConsole(`> Playing ${playbackGrenades.length} grenades...`);
        PlaySound("success");
    };

    if (SETTINGS.exec_countdown.value) {
        const recs = GetExecuteRecordings();
        let maxDur = 0;
        for (const r of recs) maxDur = Math.max(maxDur, r.duration);

        const startCountdown = () => {
            StartCountdownThen(doPlayback, { showIndicator: "replay", maxDuration: maxDur });
        };

        if (executeMode === "bot") {
            PrimeBotsForPlayback(recs).then(startCountdown);
        } else {
            startCountdown();
        }
    } else {
        doPlayback();
    }
}

function HandleLoopAction() {
    if (loopPlaybackActive) { StopLoopPlayback(); PlaySound("click"); return; }
    FinishActiveRecording();

    if (executeMode === "bot") {
        if (!StartBotExecutes(true, "loop")) return;
    } else {
        if (!PrepareUtilPlayback()) { PrintToConsole("> No UTIL executes to loop."); PlaySound("error"); return; }
        loopPlaybackActive = true;
        SetPlaybackIndicator("loop");
        PrintToConsole(`> Looping ${playbackGrenades.length} grenades...`);
        PlaySound("success");
    }
    UpdateExecuteUI();
}

function StopLoopPlayback() {
    loopPlaybackActive = false;
    playbackGrenades = [];
    playbackIndex = 0;
    if (botPlaybackState.active) StopBotPlayback();
    StopRecordingBotPlayback();
    for (const ctrl of GetBots()) {
        if (IsValidEnt(ctrl)) ClearBotStatesForSlot(ctrl.GetPlayerSlot());
    }
    SetPlaybackIndicator(null);
    UpdateExecuteUI();
}

function ToggleExecuteMode() {
    FinishActiveRecording();
    StopAllPlayback();
    executeMode = executeMode === "bot" ? "util" : "bot";
    PrintToConsole(`> Execute mode: ${executeMode.toUpperCase()}`);
    PlaySound("click");
    UpdateExecuteUI();
}

function HandleClearLastAction() {
    FinishActiveRecording();
    for (let i = executeRecordings.length - 1; i >= 0; i--) {
        if (executeRecordings[i] !== null) {
            executeRecordings[i] = null;
            PrintToConsole(`> Cleared Execute P${i + 1}`);
            PlaySound("cleared_position");
            break;
        }
    }
    UpdateExecuteUI();
}

function HandleClearAllAction() {
    FinishActiveRecording();
    executeRecordings = NewExecuteRecordings();
    PrintToConsole("> Cleared all executes.");
    PlaySound("cleared_all");
    UpdateExecuteUI();
}

// ============================================================================
// COUNTDOWN
// ============================================================================
function SetupCountdownIndicator(/** @type {{ showIndicator?: string, maxDuration?: number }} */ options) {
    const layout = GetHudLayout();
    if (!layout) return;
    if (options.showIndicator === "rec") {
        layout.SetHasClass("pu_rec_status", "Hidden", false);
        layout.SetDialogVariableString("pu_rec_timer", "rec_timer", "--:--");
    } else if (options.showIndicator === "replay") {
        layout.SetHasClass("pu_replay_status", "Hidden", false);
        const maxDur = options.maxDuration ?? 0;
        layout.SetDialogVariableString("pu_replay_timer", "replay_timer", `-- / ${maxDur.toFixed(1)}`);
    }
}

function StartCountdownThen(/** @type {() => void} */ onComplete, /** @type {{ showIndicator?: string, maxDuration?: number }} */ options = {}) {
    if (!SETTINGS.exec_countdown.value) {
        onComplete();
        return;
    }
    const wasActive = COUNTDOWN_STATE.active;
    COUNTDOWN_STATE.active = true;
    COUNTDOWN_STATE.startTime = Instance.GetGameTime();
    COUNTDOWN_STATE.onComplete = onComplete;
    COUNTDOWN_STATE.lastBeepSecond = -1;
    COUNTDOWN_STATE.options = options;
    COUNTDOWN_STATE.indicatorSetup = false;
    if (!wasActive) TogglePlayerFreeze(true);
    SetupCountdownIndicator(options);
    UpdateCountdownVisuals();
}

function StopCountdown(/** @type {{ finished?: boolean }} */ { finished = false } = {}) {
    if (!COUNTDOWN_STATE.active) return null;
    const onComplete = COUNTDOWN_STATE.onComplete;
    COUNTDOWN_STATE.active = false;
    COUNTDOWN_STATE.onComplete = null;
    COUNTDOWN_STATE.options = null;
    TogglePlayerFreeze(false);
    if (finished) PlaySound("counter_beep_done");
    SetHudClass("pu_countdown", "Show", false);
    return onComplete;
}

function UpdateCountdownVisuals() {
    const layout = GetHudLayout();
    if (!layout) return;
    if (!COUNTDOWN_STATE.active) {
        layout.SetHasClass("pu_countdown", "Show", false);
        return;
    }
    const elapsed = Instance.GetGameTime() - COUNTDOWN_STATE.startTime;
    const remaining = Math.max(0, Math.ceil(COUNTDOWN_STATE.duration - elapsed));
    layout.SetDialogVariableString("pu_countdown", "countdown_text", String(remaining));
    layout.SetHasClass("pu_countdown", "Show", true);
}

function UpdateCountdown(/** @type {number} */ now) {
    if (!COUNTDOWN_STATE.active) return;
    const elapsed = now - COUNTDOWN_STATE.startTime;
    const remaining = COUNTDOWN_STATE.duration - elapsed;

    if (remaining <= 0) {
        const onComplete = StopCountdown({ finished: true });
        if (onComplete) onComplete();
        return;
    }

    const remainingInt = Math.ceil(remaining);
    if (remainingInt !== COUNTDOWN_STATE.lastBeepSecond) {
        PlaySound("counter_beep");
        COUNTDOWN_STATE.lastBeepSecond = remainingInt;
    }
    UpdateCountdownVisuals();
}

// ============================================================================
// BOT-MODE RECORDING HELPERS
// ============================================================================
function CreateBotSession(/** @type {{ grenades: ({ type: CSGrenadeType, position: { x: number, y: number, z: number }, angles: { pitch: number, yaw: number, roll: number }, velocity: { x: number, y: number, z: number }, angularVelocity: { x: number, y: number, z: number } } & { time: number })[], weaponChanges: { time: number, weapon: string | null }[], frames: { t: number, x: number, y: number, z: number, pitch: number, yaw: number, roll: number, vx: number, vy: number, vz: number, duck: number, shooting: number, attacking2: number }[], shots: unknown[], team: number, duration: number }} */ recording, /** @type {CSPlayerController} */ controller, /** @type {CSPlayerPawn} */ pawn) {
    return {
        recording, botController: controller, botPawn: pawn,
        frameIdx: 0, weaponIdx: 0, grenadeIdx: 0,
        initialized: false,
        dead: false,
        lastDuckState: false, lastShootState: false, lastAttack2State: false,
    };
}

function ResetBotSessionFlags(/** @type {ReturnType<typeof CreateBotSession>} */ session) {
    session.initialized = false;
    session.lastDuckState = false;
    session.lastShootState = false;
    session.lastAttack2State = false;
}

function BuildBotSessions(/** @type {Parameters<typeof CreateBotSession>[0][]} */ recordings, /** @type {{ fallbackToFirstBot?: boolean }} */ { fallbackToFirstBot = false } = {}) {
    const allBots = GetBots();
    const used = new Set();
    const sessions = [];
    let maxDuration = 0;
    for (const rec of recordings) {
        const team = NormalizeTeam(rec.team);
        let ctrl = allBots.find(b => b.GetTeamNumber() === team && !used.has(b))
                || allBots.find(b => !used.has(b));
        if (!ctrl && fallbackToFirstBot) ctrl = allBots[0];
        if (!IsValidEnt(ctrl)) continue;
        used.add(ctrl);
        const pawn = ctrl.GetPlayerPawn();
        if (!IsValidEnt(pawn)) continue;
        sessions.push(CreateBotSession(rec, ctrl, pawn));
        maxDuration = Math.max(maxDuration, rec.duration);
    }
    return { sessions, maxDuration };
}


function StartRecordingBotPlayback(/** @type {Parameters<typeof CreateBotSession>[0][]} */ recordings) {
    StopRecordingBotPlayback();
    if (recordings.length === 0) return;

    const expectedSlot = activeRecordSlot;
    EnsureBotsForPlayback(recordings).then((ok) => {
        if (!ok) return;
        if (activeRecordSlot !== expectedSlot) return;

        const { sessions, maxDuration } = BuildBotSessions(recordings);
        const primed = sessions.filter(s => PrimeBotSession(s));
        if (primed.length === 0) return;

        recordingBotPlayback.sessions = primed;
        recordingBotPlayback.startTime = Instance.GetGameTime();
        recordingBotPlayback.maxDuration = maxDuration;
        PrintToConsole(`> Replaying ${primed.length} previous bot recording(s) during new recording.`);
    });
}

// Frees every bot driven by `playback` (a bot-playback state object) and resets its timing.
function ReleasePlaybackSessions(/** @type {{ sessions: ReturnType<typeof CreateBotSession>[], startTime: number, maxDuration: number }} */ playback) {
    for (const session of playback.sessions) {
        const ctrl = session.botController;
        if (IsValidEnt(ctrl)) ClearBotStatesForSlot(ctrl.GetPlayerSlot());
    }
    playback.sessions = [];
    playback.startTime = 0;
    playback.maxDuration = 0;
}

function StopRecordingBotPlayback() {
    ReleasePlaybackSessions(recordingBotPlayback);
}

// ============================================================================
// BOT-MODE EXECUTE PLAYBACK
// ============================================================================
function EnsureBotsForPlayback(/** @type {Parameters<typeof CreateBotSession>[0][]} */ recordings) {
    const neededByTeam = new Map();
    for (const rec of recordings) {
        const team = NormalizeTeam(rec.team);
        neededByTeam.set(team, (neededByTeam.get(team) || 0) + 1);
    }

    const missingFor = (/** @type {number} */ team, /** @type {number} */ needed) =>
        Math.max(0, needed - GetBots().filter(b => b.GetTeamNumber() === team).length);
    const countMissing = () => {
        let missing = 0;
        for (const [team, needed] of neededByTeam) missing += missingFor(team, needed);
        return missing;
    };

    if (countMissing() === 0) return Promise.resolve(true);

    for (const [team, needed] of neededByTeam) {
        const toSpawn = missingFor(team, needed);
        for (let i = 0; i < toSpawn; i++) Console.ServerCommand(BotAddCommand(team));
    }
    PrintToConsole(`> Spawning ${countMissing()} bot(s) for playback...`);
    return WaitUntil(() => countMissing() === 0, 90, 2);
}

function StartBotPlayback(/** @type {Parameters<typeof CreateBotSession>[0][]} */ recordings, /** @type {boolean} */ loopMode) {
    StopBotPlayback();
    KillAllGrenades();

    EnsureBotsForPlayback(recordings).then((ok) => {
        if (!ok) {
            PrintToConsole("> Could not obtain the bots needed for playback.");
            PlaySound("error");
            return;
        }
        FinalizeStartBotPlayback(recordings, loopMode);
    });
}

function FinalizeStartBotPlayback(/** @type {Parameters<typeof CreateBotSession>[0][]} */ recordings, /** @type {boolean} */ loopMode) {
    const { sessions, maxDuration } = BuildBotSessions(recordings, { fallbackToFirstBot: true });

    if (sessions.length === 0) {
        PrintToConsole("> No usable bot available for playback.");
        PlaySound("error");
        return;
    }

    const primed = sessions.filter(s => PrimeBotSession(s));

    if (primed.length === 0) {
        PrintToConsole("> Could not prime any bot for playback.");
        PlaySound("error");
        return;
    }

    botPlaybackState.active = true;
    botPlaybackState.loop = !!loopMode;
    botPlaybackState.sessions = primed;
    botPlaybackState.startTime = Instance.GetGameTime();
    botPlaybackState.maxDuration = maxDuration;
    loopPlaybackActive = !!loopMode;

    SetPlaybackIndicator(loopMode ? "loop" : "replay");

    PrintToConsole(`> Playing ${primed.length} bot execute(s)${loopMode ? " (LOOP)" : ""}...`);
    PlaySound("success");
    UpdateExecuteUI();
}

function StopBotPlayback() {
    if (!botPlaybackState.active) return;
    botPlaybackState.active = false;
    botPlaybackState.loop = false;
    loopPlaybackActive = false;

    ReleasePlaybackSessions(botPlaybackState);

    SetPlaybackIndicator(null);
    UpdateExecuteUI();
}

function UpdateBotPlayback(/** @type {number} */ now) {
    if (!botPlaybackState.active) return;
    const elapsed = now - botPlaybackState.startTime;

    const layout = GetHudLayout();
    if (layout) SetPlaybackTimer(layout, botPlaybackState.loop, elapsed, botPlaybackState.maxDuration);

    for (const session of botPlaybackState.sessions) UpdateBotSession(session, elapsed, false);

    const allDone = botPlaybackState.sessions.every(s =>
        s.dead || (s.frameIdx >= s.recording.frames.length - 1 && s.grenadeIdx >= s.recording.grenades.length)
    );

    if (allDone || elapsed > botPlaybackState.maxDuration + 1.0) {
        if (botPlaybackState.loop) {
            KillAllGrenades();
            for (const session of botPlaybackState.sessions) {
                session.dead = false;
                ResetBotSessionFlags(session);
                const ctrl = session.botController;
                if (IsValidEnt(ctrl)) {
                    const p = ctrl.GetPlayerPawn();
                    if (IsValidEnt(p) && p.IsAlive()) session.botPawn = p;
                }
                PrimeBotSession(session);
            }
            botPlaybackState.startTime = now;
        } else {
            StopBotPlayback();
        }
    }
}

function UpdateBotSession(/** @type {ReturnType<typeof CreateBotSession>} */ session, /** @type {number} */ elapsed, /** @type {boolean} */ playSounds = false) {
    const rec = session.recording;

    if (session.dead) return;

    let pawn = session.botPawn;
    if (!IsValidEnt(pawn) || !pawn.IsAlive()) {
        if (session.initialized) {
            session.dead = true;
            return;
        }
        const ctrl = session.botController;
        if (IsValidEnt(ctrl)) {
            const fresh = ctrl.GetPlayerPawn();
            if (IsValidEnt(fresh) && fresh.IsAlive()) {
                session.botPawn = fresh;
                pawn = fresh;
            }
        }
        if (!IsValidEnt(pawn) || !pawn.IsAlive()) return;
    }

    if (!session.initialized) {
        if (!PrimeBotSession(session)) return;
        pawn = session.botPawn;
    }

    while (session.weaponIdx < rec.weaponChanges.length &&
           rec.weaponChanges[session.weaponIdx].time <= elapsed) {
        const wc = rec.weaponChanges[session.weaponIdx++];
        EquipWeaponOnPawn(pawn, wc.weapon);
    }

    while (session.grenadeIdx < rec.grenades.length &&
           rec.grenades[session.grenadeIdx].time <= elapsed) {
        const g = rec.grenades[session.grenadeIdx++];
        SpawnGrenadeWithRadio(pawn, g, playSounds);
    }

    const frames = rec.frames;
    if (frames.length === 0) return;

    let frameIdx = session.frameIdx;
    while (frameIdx < frames.length - 1 && frames[frameIdx + 1].t <= elapsed) frameIdx++;
    const frame = frames[frameIdx];
    if (!frame) return;

    if (frame.duck !== session.lastDuckState) {
        const ctrl = session.botController;
        if (IsValidEnt(ctrl)) BotAnchors.duck.set(pawn, ctrl, frame.duck);
        session.lastDuckState = frame.duck;
    }

    const ctrl = session.botController;
    const holdingGrenade = BotHoldingGrenade(pawn);
    if (!holdingGrenade) {
        const wantShoot   = !!frame.shooting;
        const wantAttack2 = !!frame.attacking2;
        if (wantShoot !== session.lastShootState) {
            if (IsValidEnt(ctrl)) BotAnchors.shoot.set(pawn, ctrl, wantShoot);
            session.lastShootState = wantShoot;
        }
        if (wantAttack2 && !session.lastAttack2State) {
            if (IsValidEnt(ctrl)) DoOneShotAttack2(pawn, ctrl);
        }
        session.lastAttack2State = wantAttack2;
    } else {
        if (session.lastShootState) {
            if (IsValidEnt(ctrl)) BotAnchors.shoot.set(pawn, ctrl, false);
            session.lastShootState = false;
        }
        session.lastAttack2State = false;
    }

    const targetPos = { x: frame.x, y: frame.y, z: frame.z };
    const bodyAngles = { pitch: 0, yaw: frame.yaw, roll: 0 };
    const eyeAngles  = { pitch: frame.pitch, yaw: frame.yaw, roll: frame.roll };

    pawn.Move({ position: targetPos, angles: bodyAngles, velocity: { x: frame.vx, y: frame.vy, z: frame.vz } });
    try { pawn.SetEyeAngles(eyeAngles); } catch (e) {}

    session.frameIdx = frameIdx;
}

function GetReplayTime(/** @type {number} */ now) {
    if (botPlaybackState.active) return now - botPlaybackState.startTime;
    if (playbackGrenades.length > 0 && now >= playbackStartTime) return now - playbackStartTime;
    return null;
}

function SetPlaybackTimer(/** @type {Entity} */ layout, /** @type {boolean} */ isLoop, /** @type {number} */ elapsed, /** @type {number} */ maxLen) {
    layout.SetDialogVariableString(
        isLoop ? "pu_loop_timer" : "pu_replay_timer",
        isLoop ? "loop_timer"    : "replay_timer",
        `${elapsed.toFixed(1)} / ${maxLen.toFixed(1)}`);
}

function FramesEqual(/** @type {Parameters<typeof CreateBotSession>[0]['frames'][number] | undefined} */ a, /** @type {Parameters<typeof CreateBotSession>[0]['frames'][number] | undefined} */ b) {
    if (!a || !b) return false;
    return Math.abs(a.x - b.x) < 0.0001 &&
           Math.abs(a.y - b.y) < 0.0001 &&
           Math.abs(a.z - b.z) < 0.0001 &&
           Math.abs(a.pitch - b.pitch) < 0.0001 &&
           Math.abs(a.yaw - b.yaw) < 0.0001 &&
           Math.abs(a.roll - b.roll) < 0.0001 &&
           Math.abs(a.vx - b.vx) < 0.0001 &&
           Math.abs(a.vy - b.vy) < 0.0001 &&
           Math.abs(a.vz - b.vz) < 0.0001 &&
           a.duck === b.duck &&
           a.shooting === b.shooting &&
           a.attacking2 === b.attacking2;
}

function CaptureRecordingFrame(/** @type {CSPlayerPawn} */ pawn, /** @type {Parameters<typeof CreateBotSession>[0]} */ rec, /** @type {number} */ elapsed) {
    const pos = pawn.GetAbsOrigin();
    const ang = pawn.GetEyeAngles();
    const vel = pawn.GetAbsVelocity();
    const newFrame = {
        t: elapsed,
        x: pos.x, y: pos.y, z: pos.z,
        pitch: ang.pitch, yaw: ang.yaw, roll: ang.roll,
        vx: vel.x, vy: vel.y, vz: vel.z,
        duck:       IsPawnDucking(pawn) ? 1 : 0,
        shooting:   pawn.IsInputPressed(CSInputs.ATTACK) ? 1 : 0,
        attacking2: pawn.WasInputJustPressed(CSInputs.ATTACK2) ? 1 : 0,
    };

    const last = rec.frames[rec.frames.length - 1];
    if (!FramesEqual(last, newFrame)) rec.frames.push(newFrame);

    const active = pawn.GetActiveWeapon();
    if (IsValidEnt(active)) {
        // GetWeaponDataName also reports knife/weapon subclasses correctly
        const wname = GetWeaponDataName(active);
        const lastW = rec.weaponChanges[rec.weaponChanges.length - 1];
        if (!lastW || lastW.weapon !== wname) rec.weaponChanges.push({ time: elapsed, weapon: wname });
    }
}

function PlayRecordingPreviews(/** @type {CSPlayerPawn} */ pawn, /** @type {number} */ now) {
    if (executeMode === "util" && timingPlaybackIndex < timingPlaybackGrenades.length) {
        const targetElapsed = now - timingPlaybackStartTime;
        while (timingPlaybackIndex < timingPlaybackGrenades.length &&
               timingPlaybackGrenades[timingPlaybackIndex].time <= targetElapsed) {
            const g = timingPlaybackGrenades[timingPlaybackIndex++];
            SpawnGrenadeWithRadio(pawn, g);
        }
    }

    if (recordingBotPlayback.sessions.length > 0) {
        const bElapsed = now - recordingBotPlayback.startTime;
        for (const session of recordingBotPlayback.sessions) UpdateBotSession(session, bElapsed, true);
    }
}

function UpdateRecording(/** @type {CSPlayerPawn} */ pawn, /** @type {number} */ now, /** @type {Entity} */ layout) {
    const elapsed = now - recordStartTime;
    const rec = executeRecordings[activeRecordSlot];

    if (rec && elapsed < 60) CaptureRecordingFrame(pawn, rec, elapsed);

    if (elapsed >= 60) {
        HandleRecordAction();
    } else {
        const m = Math.floor(elapsed / 60);
        const s = Math.floor(elapsed % 60);
        layout.SetDialogVariableString("pu_rec_timer", "rec_timer", `${m}:${s.toString().padStart(2, '0')}`);
    }

    PlayRecordingPreviews(pawn, now);
}

function UpdateUtilPlayback(/** @type {CSPlayerPawn} */ pawn, /** @type {number} */ now, /** @type {Entity} */ layout) {
    const elapsed = now - playbackStartTime;
    const maxLen = playbackEndTime;
    SetPlaybackTimer(layout, loopPlaybackActive, elapsed, maxLen);

    while (playbackIndex < playbackGrenades.length &&
           playbackGrenades[playbackIndex].time <= elapsed) {
        const g = playbackGrenades[playbackIndex++];
        SpawnRecordedGrenade(pawn, g);
    }

    if (elapsed > maxLen) {
        if (loopPlaybackActive) {
            KillAllGrenades();
            playbackStartTime = now;
            playbackIndex = 0;
        } else {
            playbackGrenades = [];
            SetPlaybackIndicator(null);
        }
    }
}

function UpdateExecuteState(/** @type {CSPlayerPawn} */ pawn, /** @type {number} */ now) {
    if (!pawn) return;

    activeReplayTime = GetReplayTime(now);

    const layout = GetHudLayout();
    if (!layout) return;

    if (activeRecordSlot !== -1)        UpdateRecording(pawn, now, layout);
    if (playbackGrenades.length > 0)    UpdateUtilPlayback(pawn, now, layout);
    if (botPlaybackState.active)        UpdateBotPlayback(now);
}

// ============================================================================
// GRENADE PROCESSING
// ============================================================================
function processGrenades(/** @type {CSPlayerPawn} */ pawn, /** @type {number} */ now) {
    if (!pawn) return;
    if (isScanning) return;

    if (!SETTINGS.print_nade.value && !SETTINGS.autosave_lineups.value &&
        grenadeTracker.size === 0) return;

    const currentNades = GetAllGrenades();
    const currentSet = new Set(currentNades);

    for (const [ent, data] of grenadeTracker) {
        if (!currentSet.has(ent) || !ent.IsValid()) {
            if (!data.isSimulated && SETTINGS.print_nade.value && !data.reported) {
                ReportGrenadeAirTime(data.className, data.spawnTime, data.ownerName, now);
            }
            grenadeTracker.delete(ent);
        }
    }

    for (const ent of currentNades) {
        if (!ent.IsValid()) continue;
        const existing = grenadeTracker.get(ent);
        if (existing) {
            if (existing.isSimulated) continue;
            if (!existing.reported && SETTINGS.print_nade.value) {
                const vel = ent.GetAbsVelocity();
                if (VecMag(vel) < 0.1) {
                    ReportGrenadeAirTime(existing.className, existing.spawnTime, existing.ownerName, now);
                    existing.reported = true;
                }
            }
            continue;
        }

        let ownerName = "Unknown";
        const className = ent.GetClassName();

        if (SETTINGS.autosave_lineups.value) {
            if (DetermineThrowTypeFromState(autosaveRefState ?? DEFAULT_THROW_INPUT).valid) {
                const anchor = playerStateHistory[0] || {
                    origin: pawn.GetAbsOrigin(),
                    angles: pawn.GetEyeAngles(),
                    ducking: IsPawnDucking(pawn),
                };
                const currentAngles = pawn.GetEyeAngles();
                const ducking = anchor.ducking !== undefined ? anchor.ducking : IsPawnDucking(pawn);
                RecordPosition(anchor.origin, currentAngles, ducking);
                PlaySound("saved_position");
            }
            autosaveRefState = null;
        }

        if (SETTINGS.print_nade.value) {
            try {
                const owner = ent.GetOwner();
                if (IsValidEnt(owner)) {
                    const controller = owner.GetPlayerController();
                    if (IsValidEnt(controller)) ownerName = controller.GetPlayerName();
                }
            } catch (_) {}
            grenadeTracker.set(ent, { spawnTime: now, ownerName, className, isSimulated: false, reported: false });
        } else {
            grenadeTracker.set(ent, { spawnTime: now, ownerName: "Unknown", className, isSimulated: false, reported: true });
        }
    }
}

// ============================================================================
// GRENADE HISTORY
// ============================================================================
function AddGrenadeToHistory(/** @type {Parameters<Parameters<typeof Instance.OnGrenadeThrow>[0]>[0]['projectile']} */ projectile, /** @type {CSPlayerPawn} */ thrower) {
    const type = projectile.GetGrenadeType();
    const def  = GrenadeDefByType(type);
    if (!def) return;

    const controller  = IsValidEnt(thrower) ? thrower.GetPlayerController() : null;
    const throwerName = IsValidEnt(controller) ? controller.GetPlayerName() : "Unknown";
    const slot        = IsValidEnt(controller) ? controller.GetPlayerSlot() : -1;

    const hostPawn = GetHostPawn();
    let anchor;
    if (thrower === hostPawn && playerStateHistory.length > 0) {
        anchor = playerStateHistory[0];
    } else {
        anchor = {
            origin: thrower.GetAbsOrigin(),
            eyePos: thrower.GetEyePosition(),
            angles: thrower.GetEyeAngles(),
            ducking: IsPawnDucking(thrower),
        };
    }

    const state = slot !== -1 ? pawnThrowInputTracker.get(slot) : null;
    const info  = DetermineThrowTypeFromState(state);
    const displayThrow = info.valid
        ? formatThrowName(info.typeStr, info.clickStr)
        : "UNKNOWN THROW";
    if (slot !== -1) pawnThrowInputTracker.delete(slot);

    const pos = projectile.GetAbsOrigin();
    const now = Instance.GetGameTime();

    const entry = {
        type: type,
        nadeKey: def.key,
        nadeName: def.typeName,
        position: pos,
        angles: projectile.GetAbsAngles(),
        velocity: projectile.GetAbsVelocity(),
        angularVelocity: projectile.GetAbsAngularVelocity(),
        yaw: anchor.angles.yaw,
        pitch: anchor.angles.pitch,
        throwerName,
        throwerPos: VecCopy(anchor.origin),
        displayThrow,
        spawnTime: now,
        airTime: null,
        path: [VecCopy(pos)],
    };

    grenadeHistory.unshift(entry);
    if (grenadeHistory.length > MAX_GRENADE_HISTORY) grenadeHistory.pop();
    grenadeHistoryTracking.set(projectile, entry);

    if (GH_UI.open) GH_UI.index++;

    if (GH_UI.index >= grenadeHistory.length) GH_UI.index = Math.max(0, grenadeHistory.length - 1);
    if (GH_UI.open) UpdateGrenadeHistoryVisuals();
}

function UpdateGrenadeHistoryTracking() {
    const now = Instance.GetGameTime();
    for (const [ent, entry] of grenadeHistoryTracking) {
        if (!ent.IsValid()) {
            if (entry.airTime === null) entry.airTime = now - entry.spawnTime;
            grenadeHistoryTracking.delete(ent);
            continue;
        }
        try {
            AppendIfMoved(entry.path, ent.GetAbsOrigin(), 2000);
            if (entry.airTime === null && VecMag(ent.GetAbsVelocity()) < 0.1) entry.airTime = now - entry.spawnTime;
        } catch (e) {
            grenadeHistoryTracking.delete(ent);
        }
    }
    if (GH_UI.open) UpdateGrenadeHistoryTime();
}

function drawGrenadeHistoryTrail() {
    if (!GH_UI.open || grenadeHistory.length === 0) return;
    const entry = grenadeHistory[GH_UI.index];
    if (!entry || entry.path.length < 2) return;
    for (let j = 0; j < entry.path.length - 1; j++) {
        DrawLine(entry.path[j], entry.path[j + 1], 245, 200, 65, 0.15);
    }
}

function OpenGrenadeHistoryMenu() {
    if (grenadeHistory.length === 0) {
        PrintToConsole("> No grenades in history.");
        PlaySound("error");
        return;
    }
    if (IsModalOpen() || AnyLineupMenuOpen()) return;

    GH_UI.reopenToolbar = HideToolbarForMenu();
    GH_UI.open = true;
    GH_UI.index = 0;
    SetHudClass("pu_rethrow_history", "Active", true);
    UpdateGrenadeHistoryVisuals();
    UpdatePersistentOverlay();
    PlaySound("click");
}

function CloseGrenadeHistoryMenu() {
    if (!GH_UI.open) return;
    GH_UI.open = false;
    SetHudClass("pu_rethrow_history", "Active", false);
    if (GH_UI.reopenToolbar) ReopenToolbarAtRethrow(GH_UI.reopenSubIdx);
    UpdatePersistentOverlay();
    PlaySound("click");
}

function UpdateGrenadeHistoryTime() {
    const layout = GetHudLayout();
    if (!layout || grenadeHistory.length === 0) return;
    const entry = grenadeHistory[GH_UI.index];
    if (!entry) return;
    const displayTime = (entry.airTime !== null)
        ? `${entry.airTime.toFixed(2)}s`
        : `${(Instance.GetGameTime() - entry.spawnTime).toFixed(2)}s`;
    layout.SetDialogVariableString("pu_rh_row_2", "rh_time", displayTime);
}

function UpdateGrenadeHistoryVisuals() {
    const layout = GetHudLayout();
    if (!layout || grenadeHistory.length === 0) return;
    const entry = grenadeHistory[GH_UI.index];
    if (!entry) return;

    layout.SetDialogVariableString("pu_rh_row_0", "rh_index", `${GH_UI.index + 1} / ${grenadeHistory.length}`);
    layout.SetDialogVariableString("pu_rethrow_history", "rh_topinfo", entry.displayThrow);
    layout.SetDialogVariableString("pu_rh_row_2", "rh_nade", entry.nadeName);
    layout.SetDialogVariableString("pu_rh_row_2", "rh_yaw",   `${entry.yaw.toFixed(3)}°`);
    layout.SetDialogVariableString("pu_rh_row_2", "rh_pitch", `${entry.pitch.toFixed(3)}°`);
    UpdateGrenadeHistoryTime();
}

function GrenadeHistoryNavigate(/** @type {number} */ dir) {
    if (grenadeHistory.length <= 1) return;
    GH_UI.index = CycleIndex(GH_UI.index, dir, grenadeHistory.length);
    UpdateGrenadeHistoryVisuals();
    FlashHudElement(dir < 0 ? "pu_rh_left" : "pu_rh_right", ARROW_BLINK_TICKS);
    PlaySound("click");
}

function GrenadeHistoryInput(/** @type {CSPlayerPawn} */ pawn) {
    if (!pawn) return;

    if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
        CloseGrenadeHistoryMenu();
        CloseBuyMenuForPawn(pawn);
        return;
    }

    if (pawn.WasInputJustPressed(CSInputs.LOOK_AT_WEAPON)) {
        const entry = grenadeHistory[GH_UI.index];
        if (entry && entry.throwerPos) {
            DoTeleport(pawn, {
                x: entry.throwerPos.x, y: entry.throwerPos.y, z: entry.throwerPos.z,
                pitch: entry.pitch, yaw: entry.yaw, roll: 0,
                ducking: false,
            }, false);
            PlaySound("teleported");
        }
        CloseBuyMenuForPawn(pawn);
        return;
    }

    if (pawn.WasInputJustPressed(CSInputs.USE)) {
        const entry = grenadeHistory[GH_UI.index];
        if (entry) {
            SpawnRecordedGrenade(pawn, entry);
            PlaySound("click");
        }
        CloseBuyMenuForPawn(pawn);
        return;
    }
}

// ============================================================================
// PRACTICE: SAVED POSITIONS
// ============================================================================
function ReadMasterData() {
    const raw = Instance.GetSaveData();
    let data = {};
    try { data = raw ? JSON.parse(raw) : {}; } catch { data = {}; }
    return data;
}

function GetHistory() {
    const masterData = ReadMasterData();
    return masterData[Instance.GetMapName()]?.history || [];
}

function GetSpawns() {
    if (currentSpawns.length > 0) return currentSpawns;
    return GenerateSpawnsFromEntities();
}

function GenerateSpawnsFromEntities() {
    const terroristSpawns = Instance.FindEntitiesByClass("info_player_terrorist");
    const counterterroristSpawns = Instance.FindEntitiesByClass("info_player_counterterrorist");
    const allTeams = [
        { entities: terroristSpawns, prefix: "T" },
        { entities: counterterroristSpawns, prefix: "CT" },
    ];
    const result = [];
    allTeams.forEach(team => {
        for (let i = 0; i < team.entities.length; i++) {
            const spawnEnt = team.entities[i];
            const rawPos = spawnEnt.GetAbsOrigin();
            const angle = spawnEnt.GetAbsAngles();
            const floorPos = GetFloorPosition(rawPos);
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

function RecordPosition(/** @type {{ x: number, y: number, z: number }} */ origin, /** @type {{ pitch: number, yaw: number, roll: number }} */ angles, /** @type {boolean} */ ducking = false) {
    const masterData = ReadMasterData();
    const map = Instance.GetMapName();
    if (!masterData[map]) masterData[map] = { history: [] };
    const history = masterData[map].history;
    const p = 100000;
    const hostPawn = GetHostPawn();
    let weaponName = null;
    let team = 0;
    if (IsValidEnt(hostPawn)) {
        const active = hostPawn.GetActiveWeapon();
        if (IsValidEnt(active)) {
            const cls = active.GetClassName();
            if (cls && cls.startsWith("weapon_")) weaponName = cls;
        }
        const controller = hostPawn.GetPlayerController();
        if (IsValidEnt(controller)) {
            const rawTeam = controller.GetTeamNumber();
            team = NormalizeTeam(rawTeam, 0);
        }
    }
    const newEntry = {
        x: (origin.x * p) / p, y: (origin.y * p) / p, z: (origin.z * p) / p,
        pitch: (angles.pitch * p) / p, yaw: (angles.yaw * p) / p, roll: (angles.roll * p) / p,
        ducking: !!ducking,
        weapon: weaponName,
        team: team,
    };
    history.unshift(newEntry);
    if (history.length > 10) history.pop();
    Instance.SetSaveData(JSON.stringify(masterData));
    PrintToConsole(`> Saved position [${TeamLabel(team)}]: X: ${newEntry.x} Y: ${newEntry.y} Z: ${newEntry.z} Pitch: ${newEntry.pitch} Yaw: ${newEntry.yaw} Roll: ${newEntry.roll}${newEntry.ducking ? " [DUCK]" : ""}${newEntry.weapon ? ` [${newEntry.weapon}]` : ""}; (Total Slots: ${history.length})`);
    RenderPosBalloons();
}

// ============================================================================
// PRACTICE: POSITION BALLOONS
// ============================================================================
let balloonData = new Map();

function RenderPosBalloons() {
    const prefix = '#pos_balloon_';
    Instance.EntFireAtName({ name: `${prefix}*`, input: "Kill" });
    for (const [ent, data] of balloonData) if (data.type === 'pos') balloonData.delete(ent);
    if (!SETTINGS.posballoons.value) return;
    const history = GetHistory();
    if (history.length === 0) return;
    history.forEach((entry, idx) => {
        const id = idx + 1;
        const tpName = `${prefix}${id}`;
        const pos = { x: entry.x, y: entry.y, z: entry.z };
        const label = `Position ${id}`;
        const color = { r: 255, g: 0, b: 0, a: 255 };
        Console.ServerCommand(`ent_create prop_door_rotating { targetname "${tpName}" model "models/props/de_overpass/balloon.vmdl" origin "${pos.x} ${pos.y} ${pos.z}" solid 4 health 1 rendercolor "${color.r} ${color.g} ${color.b}" renderamt ${color.a} distance "0" collisiongroup 2 damagefilter bullet_and_knife}`);
        Console.ServerCommand(`ent_create env_hudhint { "message" "${label}" "targetname" "${tpName}_hint" }`);
        waitForTicks(10).then(() => {
            const balloon = Instance.FindEntityByName(tpName);
            if (!balloon) return;
            const keepAngle = SETTINGS.posballoons_keepangle.value;
            balloonData.set(balloon, { type: 'pos', entry, keepAngle });
            const triggerTeleport = (/** @type {CSPlayerPawn | undefined} */ activator) => {
                if (!IsValidEnt(activator)) return;
                if (TP_STATE.open) return;
                const stored = balloonData.get(balloon);
                if (!stored || stored.type !== 'pos') return;
                DoTeleport(activator, stored.entry, stored.keepAngle);
                const slot = GetPawnSlot(activator);
                if (slot === 0) PlaySound("teleported");
                Instance.EntFireAtTarget({ target: Instance.FindEntityByName(`${tpName}_hint`), input: "ShowHudHint", activator });
                Instance.EntFireAtTarget({ target: balloon, input: "Close" });
            };
            Instance.ConnectOutput(balloon, "OnTakeDamage", (data) => triggerTeleport(data.activator));
            Instance.ConnectOutput(balloon, "OnOpen", (data) => triggerTeleport(data.activator));
        });
    });
}

// ============================================================================
// PRACTICE: SPAWN SQUARES
// ============================================================================
let spawnSquareCommandQueue = [];
const MAX_SPAWN_COMMANDS_PER_TICK    = 10;
const MAX_TELEPORT_COMMANDS_PER_TICK = 15;
const SQUARE_SIZE = 40;
const SQUARE_HEIGHT_OFFSET = 12;
let spawnSquareData = [];

let spawnSquareTeleportQueue = [];
let spawnSquareNeedsPostCreate = false;
let spawnSquarePostCreateDelay = 0;
let spawnSquareTeleportDoneDelay = 0;
let spawnSquareVisibilityPending = false;

function ApplySpawnSquareVisibility() {
    const enabled = SETTINGS.spawnsquares.value;
    Console.ServerCommand(`ent_fire #spawn_square_number_* ${enabled ? "Enable" : "Disable"}`);
    for (const sq of spawnSquareData) {
        if (!sq) continue;
        const alpha = enabled ? (sq.spawn.color?.a ?? 255) : 0;
        for (const bn of sq.beamNames) Console.ServerCommand(`ent_fire ${bn} Alpha ${alpha}`);
    }
}

function CreateSpawnSquareEntities(/** @type {{ label: string, id?: number, pos: { x: number, y: number, z: number }, ang: { pitch: number, yaw: number, roll?: number }, color: { r: number, g: number, b: number, a: number }, idAng?: { pitch: number, yaw: number, roll: number }, idColor?: { r: number, g: number, b: number, a: number }, ducking?: boolean }} */ spawn, /** @type {number} */ idx) {
    const center = { x: spawn.pos.x, y: spawn.pos.y, z: spawn.pos.z + SQUARE_HEIGHT_OFFSET };
    const half = SQUARE_SIZE / 2;
    const corners = [
        { x: center.x - half, y: center.y - half, z: center.z },
        { x: center.x - half, y: center.y + half, z: center.z },
        { x: center.x + half, y: center.y + half, z: center.z },
        { x: center.x + half, y: center.y - half, z: center.z },
    ];
    const color = spawn.color || { r: 255, g: 0, b: 0, a: 255 };
    const label = (spawn.id != null) ? `${spawn.label} ${spawn.id}` : `${spawn.label}`;
    const id = spawn.id;
    const hintName = `#spawn_square_${idx}_hint`;
    const beamNames = [];

    spawnSquareCommandQueue.push(`ent_create env_hudhint { "message" "${label}" "targetname" "${hintName}" }`);

    for (let i = 0; i < 4; i++) {
        const beamName = `#spawn_square_beam_${idx}_${i}`;
        beamNames.push(beamName);
        const helper = BEAM_HELPER_NAME + "_" + i;
        spawnSquareCommandQueue.push(
            `ent_create env_beam { ` +
            `targetname "${beamName}" origin "0 0 0" parentname ${BEAM_ANCHOR_NAME} ` +
            `LightningStart ${helper} LightningEnd ${BEAM_ANCHOR_NAME} ` +
            `rendercolor "${color.r} ${color.g} ${color.b}" renderamt 0 ` +
            `BoltWidth 1 life 0 texture "materials/effects/yellowflare.vmat" spawnflags 1 }`
        );
        spawnSquareTeleportQueue.push({ name: beamName, position: corners[i] });
    }

    if (id != null) {
        const idAng = spawn.idAng || { pitch: 0, yaw: 0, roll: 0 };
        const idColor = spawn.idColor || { r: 255, g: 255, b: 255, a: Math.trunc(color.a * 0.5) };
        const worldtextName = `#spawn_square_number_${idx+1}`;
        spawnSquareCommandQueue.push(
            `ent_create point_worldtext { targetname "${worldtextName}" ` +
            `message "${NBSP}${NBSP}${id}${NBSP}" origin "${center.x} ${center.y} ${center.z}" ` +
            `enabled 0 fullbright 1 font_size 256 ` +
            `color "${idColor.r} ${idColor.g} ${idColor.b} ${idColor.a}" ` +
            `world_units_per_pixel 0.125 justify_horizontal 1 justify_vertical 1 ` +
            `texture "materials/effects/yellowflare.vmat" spawnflags 1 ` +
            `angles "${idAng.pitch} ${idAng.yaw} ${idAng.roll}" }`
        );
        spawnSquareTeleportQueue.push({ name: worldtextName, position: center });
    }

    return { hintName, beamNames, center };
}

function ResetSpawnSquareState() {
    spawnSquareData = [];
    spawnSquareCommandQueue = [];
    spawnSquareTeleportQueue = [];
    spawnSquareNeedsPostCreate = false;
    spawnSquarePostCreateDelay = 0;
    spawnSquareTeleportDoneDelay = 0;
    spawnSquareVisibilityPending = false;
}

function BuildSpawnSquare(/** @type {Parameters<typeof CreateSpawnSquareEntities>[0]} */ spawn, /** @type {number} */ idx) {
    const data = CreateSpawnSquareEntities(spawn, idx);
    return { spawn, center: data.center, hintName: data.hintName, beamNames: data.beamNames };
}

function RenderSpawnSquares() {
    Instance.EntFireAtName({ name: `#spawn_square_*`, input: "Kill" });
    ResetSpawnSquareState();
    const spawns = GetSpawns();
    if (spawns.length === 0) return;
    spawns.forEach((spawn, idx) => {
        spawnSquareData[idx] = BuildSpawnSquare(spawn, idx);
    });
    spawnSquareVisibilityPending = true;
}

function UpdateSpawnSquare(/** @type {Parameters<typeof CreateSpawnSquareEntities>[0]} */ spawn, /** @type {number} */ idx) {
    if (spawnSquareData[idx]) {
        const old = spawnSquareData[idx];
        if (old.hintName) Instance.EntFireAtName({ name: old.hintName, input: "Kill" });
        if (old.beamNames) for (const bn of old.beamNames) Instance.EntFireAtName({ name: bn, input: "Kill" });
        spawnSquareData[idx] = null;
    }
    spawnSquareData[idx] = BuildSpawnSquare(spawn, idx);
    spawnSquareVisibilityPending = true;
}

function ProcessSpawnSquareQueue() {
    if (spawnSquareCommandQueue.length > 0) {
        const batch = spawnSquareCommandQueue.splice(0, MAX_SPAWN_COMMANDS_PER_TICK);
        for (const cmd of batch) Console.ServerCommand(cmd);
        if (spawnSquareCommandQueue.length === 0 && spawnSquareTeleportQueue.length > 0) {
            spawnSquareNeedsPostCreate = true;
            spawnSquarePostCreateDelay = 5;
        }
        return;
    }
    if (spawnSquareNeedsPostCreate) {
        if (spawnSquarePostCreateDelay > 0) { spawnSquarePostCreateDelay--; return; }
        spawnSquareNeedsPostCreate = false;
    }
    if (spawnSquareTeleportQueue.length > 0) {
        const batch = spawnSquareTeleportQueue.splice(0, MAX_TELEPORT_COMMANDS_PER_TICK);
        for (const a of batch) {
            const p = a.position;
            Console.ServerCommand(`ent_fire ${a.name} setabsorigin "${p.x} ${p.y} ${p.z}"`);
        }
        if (spawnSquareTeleportQueue.length > 0) return;
        spawnSquareTeleportDoneDelay = 1;
        return;
    }
    if (spawnSquareTeleportDoneDelay > 0) { spawnSquareTeleportDoneDelay--; return; }
    if (spawnSquareVisibilityPending) {
        spawnSquareVisibilityPending = false;
        ApplySpawnSquareVisibility();
    }
}

function FindAimedSpawnSquare(/** @type {CSPlayerPawn} */ pawn) {
    if (!SETTINGS.spawnsquares.value) return null;
    if (!pawn || spawnSquareData.length === 0) return null;
    const eyePos  = pawn.GetEyePosition();
    const forward = GetEyeForward(pawn);
    const distance = 200;
    if (Math.abs(forward.z) < 0.0001) return null;
    const half = SQUARE_SIZE / 2;
    for (const sq of spawnSquareData) {
        if (!sq) continue;
        const center = sq.center;
        const t = (center.z - eyePos.z) / forward.z;
        if (t < 0 || t > distance) continue;
        const hitX = eyePos.x + forward.x * t;
        const hitY = eyePos.y + forward.y * t;
        if (Math.abs(hitX - center.x) > half) continue;
        if (Math.abs(hitY - center.y) > half) continue;
        return sq;
    }
    return null;
}

function FindAimedPosBalloon(/** @type {CSPlayerPawn} */ pawn) {
    if (!SETTINGS.posballoons.value) return null;
    if (!pawn || balloonData.size === 0) return null;
    const eyePos  = pawn.GetEyePosition();
    const forward = GetEyeForward(pawn);
    const end = PointAhead(eyePos, forward, 300);
    const tr = Instance.TraceLine({ start: eyePos, end, ignorePlayers: true, ignoreEntity: pawn });
    if (!tr.didHit || !tr.hitEntity || !tr.hitEntity.IsValid()) return null;
    return balloonData.has(tr.hitEntity) ? tr.hitEntity : null;
}

function ProcessSpawnSquareInteractions() {
    if (!SETTINGS.spawnsquares.value) return;
    if (COUNTDOWN_STATE.active) return;
    if (TP_STATE.open || LU_UI.targetOpen || LU_UI.resultOpen || GH_UI.open) return;
    GetValidPlayers().forEach(validPlayer => {
        const pawn = validPlayer.GetPlayerPawn();
        if (!pawn || pawn.IsBot) return;
        const usePressed    = pawn.WasInputJustPressed(CSInputs.USE);
        const attackPressed = pawn.WasInputJustPressed(CSInputs.ATTACK);
        if (!usePressed && !attackPressed) return;
        const sq = FindAimedSpawnSquare(pawn);
        if (!sq) return;
        const entry = {
            x: sq.spawn.pos.x, y: sq.spawn.pos.y, z: sq.spawn.pos.z,
            pitch: sq.spawn.ang?.pitch ?? 0,
            yaw:   sq.spawn.ang?.yaw   ?? 0,
            roll:  0,
            ducking: !!sq.spawn.ducking,
        };
        CloseBuyMenu(validPlayer.GetPlayerSlot());
        const hint = Instance.FindEntityByName(sq.hintName);
        if (hint) Instance.EntFireAtTarget({ target: hint, input: "ShowHudHint", activator: pawn });
        DoTeleport(pawn, entry, SETTINGS.spawnsquares_keepangle.value);
        if (validPlayer.GetPlayerSlot() === 0) PlaySound("teleported");
    });
}

function ProcessBotWeaponEquip() {
    if (COUNTDOWN_STATE.active || AnyLineupMenuOpen() || GH_UI.open ||
        PU_STATE.settingsOpen || TP_STATE.open || PU_STATE.toolbarOpen) return;
    const hostPawn = GetHostPawn();
    if (!IsValidEnt(hostPawn)) return;
    if (!hostPawn.WasInputJustPressed(CSInputs.USE)) return;
    if (FindAimedSpawnSquare(hostPawn)) return;
    if (FindAimedPosBalloon(hostPawn))  return;
    const controller = FindAimedBot(hostPawn, 200);
    if (!controller) return;
    const myWeapon = hostPawn.GetActiveWeapon();
    if (!IsValidEnt(myWeapon)) return;

    const weaponName = GetWeaponDataName(myWeapon);

    const botPawn = controller.GetPlayerPawn();
    if (!IsValidEnt(botPawn)) return;
    if (EquipWeaponOnPawn(botPawn, weaponName)) {
        CloseBuyMenuForPawn(hostPawn);
        PlaySound("click");
        PrintToConsole(`> Gave ${weaponName} to ${controller.GetPlayerName()}.`);
    }
}

// ============================================================================
// PRACTICE: TELEPORT HELPER
// ============================================================================
function PawnToTeleportEntry(/** @type {CSPlayerPawn} */ pawn) {
    const p = pawn.GetAbsOrigin();
    const a = pawn.GetEyeAngles();
    return { x: p.x, y: p.y, z: p.z, pitch: a.pitch, yaw: a.yaw, roll: a.roll, ducking: IsPawnDucking(pawn) };
}

function ReseatFloatingBot(/** @type {CSPlayerPawn} */ pawn, /** @type {Parameters<typeof DoTeleport>[1]} */ entry) {
    waitForTicks(4).then(() => {
        if (pawn.GetGroundEntity() !== undefined) return;
        Console.Log(`${pawn.GetPlayerController().GetPlayerName()} is floating`);
        const forceMove = (/** @type {number} */ ticksLeft) => {
            if (ticksLeft <= 0 || !pawn.IsValid()) return;
            const z = ticksLeft > 1 ? entry.z + 2 : entry.z;
            pawn.Move({ position: { x: entry.x, y: entry.y, z } });
            waitForTicks(1).then(() => forceMove(ticksLeft - 1));
        };
        forceMove(16);
    });
}

function DoTeleport(/** @type {CSPlayerPawn} */ targetPawn, /** @type {{ x: number, y: number, z: number, pitch: number, yaw: number, roll: number, ducking?: boolean, weapon?: string | null, team?: number }} */ entry, /** @type {boolean} */ keepAngle) {
    if (!targetPawn || !entry) return;
    const oldVelocity = targetPawn.GetAbsAngularVelocity();
    const eyeAngles = { pitch: entry.pitch, yaw: entry.yaw, roll: entry.roll };
    const moveConfig = {
        position: { x: entry.x, y: entry.y, z: entry.z },
        velocity: { x: -oldVelocity.x, y: -oldVelocity.y, z: -oldVelocity.z },
    };
    if (!keepAngle) moveConfig.angles = { pitch: 0, yaw: entry.yaw, roll: 0 };
    targetPawn.Teleport(moveConfig);
    if (entry.weapon) EquipWeaponOnPawn(targetPawn, entry.weapon);
    if (!keepAngle) targetPawn.SetEyeAngles(eyeAngles);
    const controller = targetPawn.GetPlayerController();
    if (IsValidEnt(controller)) {
        if (controller.IsBot()) {
            BotAnchors.duck.set(targetPawn, controller, !!entry.ducking);
            ReseatFloatingBot(targetPawn, entry);
        } else{
            Console.ClientCommand(controller.GetPlayerSlot(), "noclip 0");
            if (entry.ducking) ShowDuckHint(targetPawn);
        }
    }

    Instance.EntFireAtTarget({ target: targetPawn, input: "SetHealth", value: 100 });
}

// ============================================================================
// PRACTICE: GLOW SYSTEM
// ============================================================================
function GetGlowIds(/** @type {CSPlayerController} */ controller) {
    const safeName = controller.GetPlayerName().replace(/[^a-zA-Z0-9]/g, "_");
    const uniqueId = safeName + "_" + controller.GetPlayerSlot();
    return { uniqueId, bridgeName: "#bridge_" + uniqueId, proxyName: "#glowproxy_" + uniqueId };
}

function UpdatePawnGlow(/** @type {CSPlayerController} */ controller, /** @type {boolean} */ forceRebuild = false) {
    if (!IsValidEnt(controller)) return;
    const { uniqueId, bridgeName, proxyName } = GetGlowIds(controller);
    if (forceRebuild) {
        delete createdGlowProxies[uniqueId];
        Console.ServerCommand(`ent_fire ${bridgeName} kill`);
        Console.ServerCommand(`ent_fire ${proxyName} kill`);
    }
    const isTeleportTargeted = GetTeleportHighlightedController() === controller;
    const isTargeted = isTeleportTargeted;
    const shouldGlow = SETTINGS.xray.value || isTargeted;
    const color = isTargeted ? "255 0 0" : (controller.GetTeamNumber() === 2 ? "222 155 53" : "93 121 174");
    if (!createdGlowProxies[uniqueId]) {
        const pawn = controller.GetPlayerPawn();
        if (!IsValidEnt(pawn)) return;
        const pawnName = pawn.GetEntityName() || ("pawn_" + uniqueId);
        pawn.SetEntityName(pawnName);
        createdGlowProxies[uniqueId] = true;
        const stateFlag = shouldGlow ? "" : "StartDisabled 1";
        Console.ServerCommand(`ent_create prop_dynamic { targetname ${bridgeName} model ${pawn.GetModelName()} disableshadows 1 parentname ${pawnName} parentAttachmentName !bonemerge rendercolor "255 255 255" renderamt 0 solid 0 ${stateFlag} }`);
        Console.ServerCommand(`ent_create prop_dynamic { targetname ${proxyName} model ${pawn.GetModelName()} glowstate 3 glowcolor "${color}" disableshadows 1 parentname ${bridgeName} parentAttachmentName !bonemerge rendercolor "255 255 255" renderamt 0 solid 0 ${stateFlag} }`);
    } else {
        if (shouldGlow) {
            Instance.EntFireAtName({ name: bridgeName, input: "TurnOn" });
            Instance.EntFireAtName({ name: proxyName, input: "TurnOn" });
            Instance.EntFireAtName({ name: proxyName, input: "SetGlowOverride", value: color });
        } else {
            Instance.EntFireAtName({ name: bridgeName, input: "TurnOff" });
            Instance.EntFireAtName({ name: proxyName, input: "TurnOff" });
        }
    }
}

function UpdateAllGlows(/** @type {boolean} */ forceRebuild = false) {
    GetValidPlayers().forEach(controller => UpdatePawnGlow(controller, forceRebuild));
}

// ============================================================================
// PRACTICE: FLASHBANG TRACKING
// ============================================================================
function GetSeverityColor(/** @type {number} */ value, /** @type {number} */ min, /** @type {number} */ max, /** @type {boolean} */ invert = false) {
    let t = Clamp((value - min) / (max - min), 0, 1);
    if (invert) t = 1.0 - t;
    if (t >= 0.75) return "Green";
    if (t >= 0.40) return "Yellow";
    if (t >= 0.15) return "Orange";
    return "Red";
}

function CheckFlashLineOfSight(/** @type {{ x: number, y: number, z: number }} */ startPos, /** @type {{ x: number, y: number, z: number }} */ endPos) {
    const ignoredEntities = [];
    for (let i = 0; i < 5; i++) {
        const tr = Instance.TraceLine({ start: startPos, end: endPos, ignorePlayers: true, ignoreEntity: ignoredEntities });
        if (tr.fraction >= 0.95) return true;
        if (tr.hitEntity && tr.hitEntity.IsValid()) {
            const className = tr.hitEntity.GetClassName() || "";
            let modelName = "";
            if (typeof tr.hitEntity.GetModelName === "function") modelName = tr.hitEntity.GetModelName().toLowerCase();
            const isGlass = className === "func_breakable_surf" || className === "func_breakable" ||
                            modelName.includes("glass") || modelName.includes("window");
            if (isGlass) { ignoredEntities.push(tr.hitEntity); continue; }
        }
        return false;
    }
    return false;
}

function EvaluateFlashbang(/** @type {{ x: number, y: number, z: number }} */ flashPos) {
    GetValidPlayers().forEach(controller => {
        const pawn = controller.GetPlayerPawn();
        if (!IsValidEnt(pawn)) return;
        const eyePos = pawn.GetEyePosition();
        if (!CheckFlashLineOfSight(eyePos, flashPos)) return;
        const dirToFlash = VecSub(flashPos, eyePos);
        const dist = VecMag(dirToFlash);
        if (dist > 1500) return;
        const playerForward = GetEyeForward(pawn);
        const dirNorm = VecNorm(dirToFlash);
        const dot = VecDot(playerForward, dirNorm);
        const clampedDot = Clamp(dot, -1, 1);
        const angle = Math.acos(clampedDot) * (180 / Math.PI);
        let maxDuration = 0;
        if (angle <= 53) maxDuration = 4.0;
        else if (angle <= 72) maxDuration = 1.0;
        else if (angle <= 101) maxDuration = 0.2;
        else maxDuration = 0.05;
        const distFactor = Math.max(0, 1.0 - (dist / 1500));
        const finalDuration = maxDuration * distFactor;
        if (finalDuration > 0.05) {
            const durClass = GetSeverityColor(finalDuration, 0.0, 4.0, false);
            AddHudMessage([
                [controller.GetPlayerName() + " ", "Grey"],
                ["was flashed for ", "Default"],
                [`${finalDuration.toFixed(2)}s `, durClass],
                [`(Dist: ${Math.round(dist)}u, Ang: ${Math.round(angle)}°)`, "Grey"],
            ], "flash_hit");
        }
    });
}

function updateFlashbangTracking() {
    if (isScanning) return;
    if (!SETTINGS.print_flash.value && !SETTINGS.noblind.value &&
        activeFlashes.length === 0 && noblindBalloons.size === 0) return;
    const projectiles = Instance.FindEntitiesByClass("flashbang_projectile");
    projectiles.forEach(proj => {
        if (!activeFlashes.find(f => f.ent === proj)) activeFlashes.push({ ent: proj, lastPos: null });
    });
    for (let i = activeFlashes.length - 1; i >= 0; i--) {
        const flash = activeFlashes[i];
        if (flash.ent && flash.ent.IsValid()) flash.lastPos = flash.ent.GetAbsOrigin();
        else {
            const balloonName = noblindBalloons.get(flash.ent);
            if (balloonName) {
                const balloon = Instance.FindEntityByName(balloonName);
                balloon?.Kill();
                noblindBalloons.delete(flash.ent);
            }
            if (SETTINGS.print_flash.value && flash.lastPos) EvaluateFlashbang(flash.lastPos);
            activeFlashes.splice(i, 1);
        }
    }
    if (SETTINGS.noblind.value) {
        for (const flashData of activeFlashes) {
            const flash = flashData.ent;
            if (!IsValidEnt(flash)) continue;
            let balloonName = noblindBalloons.get(flash);
            if (!balloonName) {
                noblindBalloonId++;
                const pos = flash.GetAbsOrigin();
                balloonName = `noblind_balloon_${noblindBalloonId}`;
                Console.ServerCommand(`ent_create prop_door_rotating { targetname "${balloonName}" model "models/props/de_overpass/balloon.vmdl" origin "${pos.x} ${pos.y} ${pos.z-210}" solid 6 rendercolor "255 255 255" disableshadows 1 modelscale 2 renderamt 0 }`);
                noblindBalloons.set(flash, balloonName);
            } else {
                let balloon = Instance.FindEntityByName(balloonName);
                if (!balloon) continue;
                const pos = flash.GetAbsOrigin();
                balloon.Teleport({ position: { x: pos.x, y: pos.y, z: pos.z - 210 } });
            }
        }
    } else {
        for (const [, balloonName] of noblindBalloons) Instance.EntFireAtName({ name: balloonName, input: "Kill" });
        noblindBalloons.clear();
    }
}

// ============================================================================
// PRINT SPOTTED
// ============================================================================
const SPOTTED_FOV_DEG        = 90;
const SPOTTED_HALF_FOV_COS   = Math.cos((SPOTTED_FOV_DEG / 2) * DEG2RAD);
const SPOTTED_HALF_FOV_COS_SQ= SPOTTED_HALF_FOV_COS * SPOTTED_HALF_FOV_COS;
const SPOTTED_CHECK_INTERVAL = 1;
const SPOTTED_STICKY_SECONDS = 0.5;
const SPOTTED_MAX_DISTANCE   = 8192;
const SPOTTED_MAX_DIST_SQ    = SPOTTED_MAX_DISTANCE * SPOTTED_MAX_DISTANCE;

let spottedTickCounter = 0;
const spottedLastSeen = new Map();
const spottedState    = new Map();
const pawnStates      = new Map();
const pairData        = new Map();

const SPOTTED_POINTS_CROUCH = [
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
const SPOTTED_POINTS_STAND = [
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

function CanSeePawn(/** @type {CSPlayerPawn} */ viewerPawn, /** @type {CSPlayerPawn} */ targetPawn) {
    if (!viewerPawn?.IsValid() || !targetPawn?.IsValid()) return false;
    if (viewerPawn === targetPawn) return false;
    if (!viewerPawn.IsAlive() || !targetPawn.IsAlive()) return false;
    if (viewerPawn.IsNoclipping() || targetPawn.IsNoclipping()) return false;

    const viewerEye = viewerPawn.GetEyePosition();
    const viewerFwd = GetEyeForward(viewerPawn);
    const targetOrigin = targetPawn.GetAbsOrigin();
    const duck = IsPawnDucking(targetPawn);

    const dx = targetOrigin.x - viewerEye.x;
    const dy = targetOrigin.y - viewerEye.y;
    const dz = (targetOrigin.z + (duck ? 27 : 36)) - viewerEye.z;
    const distSq = dx*dx + dy*dy + dz*dz;
    if (distSq < 1 || distSq > SPOTTED_MAX_DIST_SQ) return false;

    const dot = dx * viewerFwd.x + dy * viewerFwd.y + dz * viewerFwd.z;
    if (dot <= 0 || dot * dot < SPOTTED_HALF_FOV_COS_SQ * distSq) return false;

    const traceStart = PointAhead(viewerEye, viewerFwd, 4);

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
        let ignore = [viewerPawn];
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
                    if (!ignore.includes(trHull.hitEntity)) ignore.push(trHull.hitEntity);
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

function KeepSpottedAlive(/** @type {string} */ key, /** @type {number} */ now) {
    if (spottedState.get(key)) spottedLastSeen.set(key, now);
}

function UpdateSpottedDetection(/** @type {number} */ now) {
    if (!SETTINGS.print_spotted.value && !SETTINGS.debugmode.value) {
        for (const map of [spottedLastSeen, spottedState, pawnStates, pairData]) map.clear();
        return;
    }
    if (isScanning) return;

    if (++spottedTickCounter < SPOTTED_CHECK_INTERVAL && !SETTINGS.debugmode.value) return;
    spottedTickCounter = 0;

    const controllers = GetValidPlayers();
    const activeViewers = [];
    let anyMoved = false;

    for (const ctrl of controllers) {
        const pawn = ctrl.GetPlayerPawn();
        if (IsValidEnt(pawn) && pawn.IsAlive() && !pawn.IsNoclipping()) {
            const slot = ctrl.GetPlayerSlot();
            const pos = pawn.GetAbsOrigin();
            const ang = pawn.GetEyeAngles();
            const state = pawnStates.get(slot);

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
                pawnStates.set(slot, { x: pos.x, y: pos.y, z: pos.z, pitch: ang.pitch, yaw: ang.yaw });
                anyMoved = true;
            }
            activeViewers.push({ ctrl, pawn, slot, moved });
        }
    }

    if (!anyMoved && activeViewers.length > 0 && !SETTINGS.debugmode.value) {
        for (let i = 0; i < activeViewers.length; i++) {
            for (let j = 0; j < activeViewers.length; j++) {
                if (i === j) continue;
                KeepSpottedAlive(`${activeViewers[i].slot}|${activeViewers[j].slot}`, now);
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
                KeepSpottedAlive(key, now);
                continue;
            }

            const canSee = CanSeePawn(viewer.pawn, target.pawn);
            spottedState.set(key, canSee);

            if (!canSee) continue;

            const last = spottedLastSeen.get(key);
            if (last === undefined || (now - last) > SPOTTED_STICKY_SECONDS) {
                const viewerName = viewer.ctrl.GetPlayerName();
                const targetName = target.ctrl.GetPlayerName();

                let data = pairData.get(pairKey);

                if (data) {
                    if (data.firstSeenBy !== viewer.slot) {
                        const delta = now - data.firstSeenAt;
                        if (delta >= 0 && delta < 5.0) {
                            const firstController = Instance.GetPlayerController(data.firstSeenBy);
                            const firstName = firstController ? firstController.GetPlayerName() : "Someone";

                            AddHudMessage([
                                [firstName, "Green"],
                                [" spotted ", "Default"],
                                [viewerName, "LRed"],
                                [" first", "Default"],
                                [` [+${delta.toFixed(3)}s]`, "Olive"],
                            ], "spotted", null, pairKey);

                            pairData.delete(pairKey);
                        }
                    }
                } else {
                    pairData.set(pairKey, { firstSeenBy: viewer.slot, firstSeenAt: now });
                    AddHudMessage([
                        [viewerName, "Green"],
                        [" spotted ", "Default"],
                        [targetName, "LRed"],
                        [" first", "Default"],
                    ], "spotted", null, pairKey);
                }
            }
            spottedLastSeen.set(key, now);
        }
    }

    if (spottedLastSeen.size > 0) {
        for (const [key, t] of spottedLastSeen) {
            if (now - t > SPOTTED_STICKY_SECONDS) {
                spottedLastSeen.delete(key);
                spottedState.delete(key);
            }
        }
    }
    if (pairData.size > 0) {
        for (const [pairKey, data] of pairData) {
            if (now - data.firstSeenAt > 5.0) pairData.delete(pairKey);
        }
    }
}

function ClearSpottedForSlot(/** @type {number} */ slot) {
    const prefix = `${slot}|`;
    const suffix = `|${slot}`;
    for (const map of [spottedLastSeen, spottedState, pairData]) {
        for (const key of Array.from(map.keys())) {
            if (key.startsWith(prefix) || key.endsWith(suffix)) map.delete(key);
        }
    }
    pawnStates.delete(slot);
}

// ============================================================================
// TELEPORT MENU
// ============================================================================
function GetTeleportSources() { return GetValidPlayers(); }

function GetTeleportDestinations() {
    if (TP_STATE.mode === 'player') {
        const sources = GetTeleportSources();
        return sources.map((ctrl) => ({
            type: 'player',
            controller: ctrl,
            displayName: ctrl.GetPlayerName(),
        }));
    } else {
        const history = GetHistory();
        return history.map((entry, idx) => ({
            type: 'position',
            entry,
            displayName: `POS ${idx + 1}`,
        }));
    }
}

function TruncateName(/** @type {string | null | undefined} */ name, /** @type {number} */ max = 16) {
    if (!name) return "";
    return name.length > max ? name.slice(0, max - 1) + "…" : name;
}

function GetTeleportHighlightedController() {
    if (!TP_STATE.open) return null;
    const sources = GetTeleportSources();
    if (TP_STATE.phase === 0) return sources[TP_STATE.selectedSourceIndex] || null;
    if (TP_STATE.phase === 2 && TP_STATE.mode === 'player') {
        const dests = GetTeleportDestinations();
        const dest = dests[TP_STATE.selectedDestIndex];
        return dest ? dest.controller : null;
    }
    return null;
}

function SyncTeleportGlows() {
    const newHighlight = GetTeleportHighlightedController();
    if (newHighlight === teleportLastHighlighted) return;
    const old = teleportLastHighlighted;
    teleportLastHighlighted = newHighlight;
    if (IsValidEnt(old)) UpdatePawnGlow(old);
    if (IsValidEnt(newHighlight)) UpdatePawnGlow(newHighlight);
}

function HidePositionVisualizer() {
    const vis = Instance.FindEntityByName(MASTER_POSVIS_NAME);
    if (vis) Instance.EntFireAtTarget({ target: vis, input: "TurnOff" });
}

function UpdateTeleportPositionVisualizer() {
    const vis = Instance.FindEntityByName(MASTER_POSVIS_NAME);
    if (!vis) return;
    if (TP_STATE.phase === 2 && TP_STATE.mode === 'position') {
        const dests = GetTeleportDestinations();
        const dest = dests[TP_STATE.selectedDestIndex];
        if (dest && dest.entry) {
            vis.Teleport({ position: { x: dest.entry.x, y: dest.entry.y, z: dest.entry.z - 36.5 } });
            Instance.EntFireAtTarget({ target: vis, input: "TurnOn" });
            return;
        }
    }
    Instance.EntFireAtTarget({ target: vis, input: "TurnOff" });
}

/** @template T */
function FillCarouselTrack(/** @type {Entity} */ layout, /** @type {string} */ trackId, /** @type {string} */ varPrefix, /** @type {T[]} */ items, /** @type {number} */ selectedIndex, /** @type {(item: T) => string} */ getName, /** @type {number} */ maxLen) {
    let idx = selectedIndex;
    if (items.length > 0) {
        idx = WrapIndex(selectedIndex, items.length);
        const disp = GetCarouselDisplay(items, idx);
        for (let i = 0; i < 7; i++) {
            const name = disp[i] ? getName(disp[i]) : "";
            layout.SetDialogVariableString(trackId, `${varPrefix}${i}`, name ? TruncateName(name, maxLen) : "");
        }
    } else {
        for (let i = 0; i < 7; i++) layout.SetDialogVariableString(trackId, `${varPrefix}${i}`, "");
    }
    return idx;
}

function UpdateTeleportVisuals() {
    const layout = GetHudLayout();
    if (!layout) return;
    SetFocusedRow(layout, "pu_tp_row_", 3, TP_STATE.phase);

    TP_STATE.selectedSourceIndex = FillCarouselTrack(layout, "pu_tp_r0_track", "tp_r0_",
        GetTeleportSources(), TP_STATE.selectedSourceIndex, ctrl => ctrl.GetPlayerName(), 16);

    layout.SetHasClass("pu_tp_mode_player", "Selected", TP_STATE.mode === 'player');
    layout.SetHasClass("pu_tp_mode_position", "Selected", TP_STATE.mode === 'position');

    TP_STATE.selectedDestIndex = FillCarouselTrack(layout, "pu_tp_r2_track", "tp_r2_",
        GetTeleportDestinations(), TP_STATE.selectedDestIndex, d => d.displayName, 20);

    SyncTeleportGlows();
    UpdateTeleportPositionVisualizer();
}

/** @template T */
function GetCarouselDisplay(/** @type {T[]} */ items, /** @type {number} */ selectedIndex) {
    const total = items.length;
    if (total === 0) return [null, null, null, null, null, null, null];
    if (total === 1) return [null, null, null, items[0], null, null, null];
    const getItem = (/** @type {number} */ offset) => {
        const idx = WrapIndex(selectedIndex + offset, total);
        return items[idx];
    };
    return [getItem(-3), getItem(-2), getItem(-1), getItem(0), getItem(1), getItem(2), getItem(3)];
}

function ResetCarouselShift(/** @type {Entity} */ layout, /** @type {string} */ trackId) {
    layout.SetHasClass(trackId, "NoTransition", true);
    layout.SetHasClass(trackId, "ShiftLeft", false);
    layout.SetHasClass(trackId, "ShiftRight", false);
}

/**
 * @param {string} trackId
 * @param {number} dir
 * @param {() => void} [onComplete]
 */
function AnimateCarousel(trackId, dir, onComplete) {
    const layout = GetHudLayout();
    if (!layout) { if (onComplete) onComplete(); return; }
    tpAnimating = true;
    ResetCarouselShift(layout, trackId);
    waitForTicks(1).then(() => {
        const l = GetHudLayout();
        if (!l) { tpAnimating = false; if (onComplete) onComplete(); return; }
        l.SetHasClass(trackId, "NoTransition", false);
        l.SetHasClass(trackId, dir > 0 ? "ShiftLeft" : "ShiftRight", true);
        PlaySound("click");
        waitForTicks(16).then(() => {
            const l2 = GetHudLayout();
            if (!l2) { tpAnimating = false; if (onComplete) onComplete(); return; }
            ResetCarouselShift(l2, trackId);
            if (onComplete) onComplete(); else UpdateTeleportVisuals();
            waitForTicks(1).then(() => {
                const l3 = GetHudLayout();
                if (l3) l3.SetHasClass(trackId, "NoTransition", false);
                tpAnimating = false;
            });
        });
    });
}

function OpenTeleportMenu() {
    if (TP_STATE.open) return;
    if (AnyLineupMenuOpen()) return;
    if (GH_UI.open) return;
    TP_STATE.reopenToolbar = PU_STATE.toolbarOpen;
    TP_STATE.open = true;
    TP_STATE.phase = 0;
    TP_STATE.mode = 'player';
    TP_STATE.selectedDestIndex = 0;
    const sources = GetTeleportSources();
    const hostPawn = GetHostPawn();
    const hostController = hostPawn ? hostPawn.GetPlayerController() : null;
    let hostIdx = 0;
    if (hostController) {
        const idx = sources.indexOf(hostController);
        if (idx !== -1) hostIdx = idx;
    }
    TP_STATE.selectedSourceIndex = hostIdx;
    teleportLastHighlighted = null;
    const layout = GetHudLayout();
    if (!layout) return;
    HideToolbarForMenu();
    layout.SetHasClass("pu_teleport", "Active", true);
    layout.SetHasClass("pu_teleport_titles", "Active", true);
    UpdateTeleportVisuals();
    UpdatePersistentOverlay();
    PlaySound("click");
}

function CloseTeleportMenu(reopenToolbar) {
    if (!TP_STATE.open) return;
    TP_STATE.open = false;
    const layout = GetHudLayout();
    if (layout) {
        layout.SetHasClass("pu_teleport", "Active", false);
        layout.SetHasClass("pu_teleport_titles", "Active", false);
    }
    if (IsValidEnt(teleportLastHighlighted)) UpdatePawnGlow(teleportLastHighlighted);
    teleportLastHighlighted = null;
    HidePositionVisualizer();
    if (reopenToolbar) {
        const tpIdx = PU_TOOLBAR_CATEGORIES[0].buttons.indexOf("pu_btn_tp");
        ReopenToolbarAtCategory(0, tpIdx >= 0 ? tpIdx : 0);
    }
    UpdatePersistentOverlay();
    PlaySound("click");
}

function MoveTeleportSelection(/** @type {number} */ dir) {
    if (!TP_STATE.open || tpAnimating) return;
    if (TP_STATE.phase === 0) {
        const sources = GetTeleportSources();
        if (sources.length <= 1) return;
        TP_STATE.selectedSourceIndex = CycleIndex(TP_STATE.selectedSourceIndex, dir, sources.length);
        AnimateCarousel("pu_tp_r0_track", dir);
    } else if (TP_STATE.phase === 1) {
        TP_STATE.mode = TP_STATE.mode === 'player' ? 'position' : 'player';
        TP_STATE.selectedDestIndex = 0;
        UpdateTeleportVisuals();
        PlaySound("click");
    } else {
        const dests = GetTeleportDestinations();
        if (dests.length <= 1) return;
        TP_STATE.selectedDestIndex = CycleIndex(TP_STATE.selectedDestIndex, dir, dests.length);
        AnimateCarousel("pu_tp_r2_track", dir);
    }
}

function ActivateTeleportSelection() {
    if (!TP_STATE.open) return;
    if (TP_STATE.phase === 0) {
        const sources = GetTeleportSources();
        if (sources.length === 0) { PlaySound("error"); return; }
        TP_STATE.phase = 1;
        UpdateTeleportVisuals();
        PlaySound("click");
    } else if (TP_STATE.phase === 1) {
        TP_STATE.phase = 2;
        TP_STATE.selectedDestIndex = 0;
        UpdateTeleportVisuals();
        PlaySound("click");
    } else ExecuteTeleport();
}

function BackTeleportSelection() {
    if (!TP_STATE.open) return;
    if (TP_STATE.phase === 0) CloseTeleportMenu(TP_STATE.reopenToolbar);
    else {
        TP_STATE.phase--;
        UpdateTeleportVisuals();
        PlaySound("click");
    }
}

function ExecuteTeleport() {
    const sources = GetTeleportSources();
    const source = sources[TP_STATE.selectedSourceIndex];
    if (!source) { PlaySound("error"); return; }
    const sourcePawn = source.GetPlayerPawn();
    if (!sourcePawn) { PlaySound("error"); return; }
    const dests = GetTeleportDestinations();
    const dest = dests[TP_STATE.selectedDestIndex];
    if (!dest) { PlaySound("error"); return; }
    if (dest.type === 'player' && dest.controller === source) { PlaySound("error"); return; }
    let targetEntry;
    if (dest.type === 'player') {
        const destPawn = dest.controller.GetPlayerPawn();
        if (!destPawn) { PlaySound("error"); return; }
        targetEntry = PawnToTeleportEntry(destPawn);
    } else targetEntry = dest.entry;
    DoTeleport(sourcePawn, targetEntry, false);
    PlaySound("teleported");
}

// ============================================================================
// LINEUP MENUS (Target / Scan Setup / Result)
// ============================================================================
function AnyLineupMenuOpen() {
    return LU_UI.targetOpen || LU_UI.scanSetupOpen || LU_UI.resultOpen;
}

function ComputeScanCount() {
    const numY = Math.floor((2 * LU_UI.scanYawRange) / LU_UI.scanStepSize) + 1;
    const numP = Math.floor((2 * LU_UI.scanPitchRange) / LU_UI.scanStepSize) + 1;
    return numY * numP;
}

function HideToolbarForMenu() {
    if (!PU_STATE.toolbarOpen) return false;
    PU_STATE.toolbarOpen = false;
    SetHudClass("pu_toolbar", "Hidden", true);
    return true;
}

function IsModalOpen() { return TP_STATE.open || PU_STATE.settingsOpen || PU_STATE.weaponMenuOpen; }

function ReopenToolbarAtCategory(/** @type {number} */ catIdx, /** @type {number} */ subIdx = 0) {
    PU_STATE.toolbarOpen = true;
    PU_STATE.selectedCategoryIndex = catIdx;
    PU_STATE.selectedSubIndex = subIdx;
    PU_STATE.focus = 'sub';
    const layout = GetHudLayout();
    if (layout) {
        UpdateSettingsLayout();
        UpdateDynamicToolbarStates();
        UpdateToolbarSelection();
        UpdateExecuteUI();
        layout.SetHasClass("pu_toolbar", "Hidden", false);
    }
    UpdatePersistentOverlay();
}

function ReopenToolbarAtLineup(/** @type {number} */ subIdx)  { ReopenToolbarAtCategory(5, subIdx); }
function ReopenToolbarAtRethrow(/** @type {number} */ subIdx = 6) { ReopenToolbarAtCategory(3, subIdx); }
function ReopenToolbarAtExecute(/** @type {number} */ subIdx) { ReopenToolbarAtCategory(4, subIdx); }

/**
 * @param {number} [preferredZoneIdx]
 */
function OpenTargetMenu(preferredZoneIdx) {
    if (IsModalOpen() || GH_UI.open) return;
    LU_UI.targetReopenToolbar = HideToolbarForMenu();
    LU_UI.targetOpen = true;
    LU_UI.targetRow = 0;
    LU_UI.targetZoneIdx = (preferredZoneIdx !== undefined) ? preferredZoneIdx : activeZoneIndex;
    activeZoneIndex = LU_UI.targetZoneIdx;
    LU_UI.targetZoneBackup = null;
    SetHudClass("pu_lineup_target", "Active", true);
    UpdateTargetMenuVisuals();
    UpdatePersistentOverlay();
    PlaySound("click");
}

function CloseTargetMenu() {
    if (!LU_UI.targetOpen) return;
    LU_UI.targetOpen = false;
    LU_UI.targetRow = 0;
    LU_UI.targetZoneBackup = null;
    SetHudClass("pu_lineup_target", "Active", false);
    if (LU_UI.targetReopenToolbar) ReopenToolbarAtLineup(0);
    UpdatePersistentOverlay();
    PlaySound("click");
}

function UpdateTargetMenuVisuals() {
    const layout = GetHudLayout();
    if (!layout) return;
    LU_UI.targetZoneIdx = FillCarouselTrack(
        layout, "pu_lt_zone_carousel", "lt_zone_",
        ZONE_NAMES, LU_UI.targetZoneIdx,
        name => name.toUpperCase(), 16
    );
    const pts = zones[LU_UI.targetZoneIdx].points.length;
    layout.SetDialogVariableString("pu_lt_row_1", "lt_points", `[ ${pts} / 3 ] points defined`);
    SetFocusedRow(layout, "pu_lt_row_", 2, LU_UI.targetRow);
}

function TargetMenuNavigate(/** @type {number} */ dir) {
    if (LU_UI.targetRow !== 0) return;
    if (tpAnimating) return;
    LU_UI.targetZoneIdx = CycleIndex(LU_UI.targetZoneIdx, dir, MAX_ZONES);
    activeZoneIndex = LU_UI.targetZoneIdx;
    AnimateCarousel("pu_lt_zone_carousel", dir, () => {
        UpdateTargetMenuVisuals();
    });
}

function TargetMenuInput(/** @type {CSPlayerPawn} */ pawn) {
    if (!pawn) return;

    if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
        if (LU_UI.targetRow === 1) {
            if (zones[LU_UI.targetZoneIdx].points.length < 3 && LU_UI.targetZoneBackup) {
                zones[LU_UI.targetZoneIdx].points = LU_UI.targetZoneBackup.points;
                zones[LU_UI.targetZoneIdx].min    = LU_UI.targetZoneBackup.min;
                zones[LU_UI.targetZoneIdx].max    = LU_UI.targetZoneBackup.max;
                PrintToConsole(`> Zone ${LU_UI.targetZoneIdx+1} restored.`);
            }
            LU_UI.targetZoneBackup = null;
            LU_UI.targetRow = 0;
            UpdateTargetMenuVisuals();
            CloseBuyMenuForPawn(pawn);
            PlaySound("click");
        } else {
            CloseTargetMenu();
            CloseBuyMenuForPawn(pawn);
        }
        return;
    }

    if (!pawn.WasInputJustPressed(CSInputs.USE)) return;

    const zoneIdx = LU_UI.targetZoneIdx;
    if (LU_UI.targetRow === 0) {
        const z = zones[zoneIdx];
        LU_UI.targetZoneBackup = (z.points.length > 0 || z.min)
            ? { points: z.points.slice(), min: z.min ? { ...z.min } : null, max: z.max ? { ...z.max } : null }
            : null;
        z.points = []; z.min = null; z.max = null;
        activeZoneIndex = zoneIdx;

        const sp = GetAimTraceEnd(pawn);
        z.points.push(sp);
        PrintToConsole(`> Zone ${zoneIdx+1} point 1/3 at ${Math.round(sp.x)},${Math.round(sp.y)},${Math.round(sp.z)}`);

        LU_UI.targetRow = 1;
        PrintToConsole(`> Editing zone ${zoneIdx+1} (${ZONE_NAMES[zoneIdx]}).`);
        PlaySound("click");
        UpdateTargetMenuVisuals();
    } else {
        const z = zones[zoneIdx];
        if (z.points.length >= 3) { PlaySound("error"); return; }
        const sp = GetAimTraceEnd(pawn);
        z.points.push(sp);
        PlaySound("click");
        PrintToConsole(`> Zone ${zoneIdx+1} point ${z.points.length}/3 at ${Math.round(sp.x)},${Math.round(sp.y)},${Math.round(sp.z)}`);
        if (z.points.length === 3) {
            const [p1, p2, p3] = z.points;
            const pad = SETTINGS.lineup_zone_padding.value;
            z.min = { x: Math.min(p1.x,p2.x,p3.x)-pad, y: Math.min(p1.y,p2.y,p3.y)-pad, z: Math.min(p1.z,p2.z,p3.z)-pad };
            z.max = { x: Math.max(p1.x,p2.x,p3.x)+pad, y: Math.max(p1.y,p2.y,p3.y)+pad, z: Math.max(p1.z,p2.z,p3.z)+pad };
            PlaySound("success");
            PrintToConsole(`> Zone ${zoneIdx+1} complete.`);
            LU_UI.targetRow = 0;
            LU_UI.targetZoneBackup = null;
        }
        CloseBuyMenuForPawn(pawn);
        UpdateTargetMenuVisuals();
    }
}

function OpenScanSetupMenu() {
    const hasAnyZone = zones.some(z => z.min !== null);
    if (!hasAnyZone) {
        PrintToConsole("> Define at least one target zone first.");
        PlaySound("error"); return;
    }
    if (IsModalOpen() || GH_UI.open) return;
    LU_UI.scanReopenToolbar = HideToolbarForMenu();
    if (LU_UI.scanReopenToolbar) LU_UI.scanReopenSubIdx = 1;
    LU_UI.scanSetupOpen = true;
    LU_UI.scanRow = 0;

    ResetRefThrow();
    knownProjectileEntities = SnapshotAllGrenades();
    capturedRefState = null;
    isWaitingForReference = true;

    SetHudClass("pu_lineup_scan", "Active", true);
    UpdateScanSetupVisuals();
    UpdatePersistentOverlay();
    PlaySound("click");
}

function CloseScanSetupMenu(/** @type {boolean} */ reopen) {
    if (!LU_UI.scanSetupOpen) return;
    LU_UI.scanSetupOpen = false;
    isWaitingForReference = false;
    SetHudClass("pu_lineup_scan", "Active", false);
    if (reopen && LU_UI.scanReopenToolbar) ReopenToolbarAtLineup(LU_UI.scanReopenSubIdx);
    UpdatePersistentOverlay();
}

function UpdateScanSetupVisuals() {
    const layout = GetHudLayout();
    if (!layout) return;
    layout.SetDialogVariableString("pu_ls_row_0", "ls_yaw",   String(LU_UI.scanYawRange));
    layout.SetDialogVariableString("pu_ls_row_1", "ls_pitch", String(LU_UI.scanPitchRange));
    layout.SetDialogVariableString("pu_ls_row_2", "ls_step",  LU_UI.scanStepSize.toFixed(2));
    layout.SetDialogVariableString("pu_lineup_scan", "ls_topinfo",
        `SCANS: ${ComputeScanCount()} - THROW A NADE TO START`);
    SetFocusedRow(layout, "pu_ls_row_", 3, LU_UI.scanRow);
}

function ScanSetupMenuNavigate(/** @type {number} */ dir) {
    if (LU_UI.scanRow === 0) {
        LU_UI.scanYawRange = Clamp(LU_UI.scanYawRange + dir * SCAN_YAW_STEP, SCAN_YAW_MIN, SCAN_YAW_MAX);
    } else if (LU_UI.scanRow === 1) {
        LU_UI.scanPitchRange = Clamp(LU_UI.scanPitchRange + dir * SCAN_PITCH_STEP, SCAN_PITCH_MIN, SCAN_PITCH_MAX);
    } else {
        LU_UI.scanStepSize = Clamp(+(LU_UI.scanStepSize + dir * SCAN_STEP_STEP).toFixed(2), SCAN_STEP_MIN, SCAN_STEP_MAX);
    }
    UpdateScanSetupVisuals();
    FlashHudElement(`pu_ls_row_${LU_UI.scanRow}_${dir < 0 ? "left" : "right"}`, ARROW_BLINK_TICKS);
    PlaySound("click");
}

function ScanSetupMenuInput(/** @type {CSPlayerPawn} */ pawn) {
    if (!pawn) return;
    if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
        if (LU_UI.scanRow === 0) {
            CloseScanSetupMenu(true);
        } else {
            LU_UI.scanRow--;
            UpdateScanSetupVisuals();
            PlaySound("click");
        }
        CloseBuyMenuForPawn(pawn);
        return;
    }
    if (pawn.WasInputJustPressed(CSInputs.USE)) {
        if (FindAimedSpawnSquare(pawn)) return;
        LU_UI.scanRow = (LU_UI.scanRow + 1) % 3;
        UpdateScanSetupVisuals();
        PlaySound("click");
        CloseBuyMenuForPawn(pawn);
    }
}

function OpenResultMenu(/** @type {number} */ reopenSubIdx) {
    if (foundLineups.length === 0) return;
    LU_UI.resultOpen = true;
    LU_UI.resultIndex = 0;
    LU_UI.resultReopenSubIdx = reopenSubIdx !== undefined ? reopenSubIdx : 2;

    LU_UI.resultReopenToolbar = HideToolbarForMenu() || LU_UI.scanReopenToolbar;
    LU_UI.scanReopenToolbar = false;

    SetHudClass("pu_lineup_result", "Active", true);
    UpdateResultMenuVisuals();
    UpdatePersistentOverlay();
}

function CloseResultMenu() {
    if (!LU_UI.resultOpen) return;
    LU_UI.resultOpen = false;
    SetHudClass("pu_lineup_result", "Active", false);
    if (LU_UI.resultReopenToolbar) ReopenToolbarAtLineup(LU_UI.resultReopenSubIdx);
    UpdatePersistentOverlay();
    PlaySound("click");
}

function UpdateResultMenuVisuals() {
    const layout = GetHudLayout();
    if (!layout || foundLineups.length === 0) return;
    const lu = foundLineups[LU_UI.resultIndex];
    const zoneName = ZONE_NAMES[lu.zoneIndex ?? 0];
    const throwStr = formatThrowName(throwType, throwClick);

    layout.SetDialogVariableString("pu_lr_row_0", "lr_index", `${LU_UI.resultIndex+1} / ${foundLineups.length}`);
    layout.SetDialogVariableString("pu_lineup_result", "lr_topinfo", throwStr);
    layout.SetDialogVariableString("pu_lr_row_2", "lr_time",  `${lu.duration.toFixed(2)}s`);
    layout.SetDialogVariableString("pu_lr_row_2", "lr_zone",  zoneName.toUpperCase());
    layout.SetDialogVariableString("pu_lr_row_2", "lr_yaw",   `${lu.yaw.toFixed(3)}°`);
    layout.SetDialogVariableString("pu_lr_row_2", "lr_pitch", `${lu.pitch.toFixed(3)}°`);
}

function ResultMenuNavigate(/** @type {number} */ dir) {
    if (foundLineups.length <= 1) return;
    LU_UI.resultIndex = CycleIndex(LU_UI.resultIndex, dir, foundLineups.length);
    UpdateResultMenuVisuals();
    FlashHudElement(dir < 0 ? "pu_lr_left" : "pu_lr_right", ARROW_BLINK_TICKS);
    PlaySound("click");
}

function ResultMenuInput(/** @type {CSPlayerPawn} */ pawn) {
    if (!pawn) return;
    if (pawn.WasInputJustPressed(CSInputs.RELOAD)) { CloseResultMenu(); return; }
    if (pawn.WasInputJustPressed(CSInputs.USE)) {
        const lu = foundLineups[LU_UI.resultIndex];
        if (scanOrigin && lu) {
            DoTeleport(pawn, {
                x: scanOrigin.x, y: scanOrigin.y, z: scanOrigin.z,
                pitch: lu.pitch, yaw: lu.yaw, roll: 0,
            }, false);
        }
        PlaySound("click");
        CloseBuyMenu(GetPawnSlot(pawn));
    }
}

let lastFoundCount = -1;
let lastProgressTimeSec = -1;
let scanHintKeepAliveCounter = 0;

function ShowScanProgressPanel() {
    SetHudClass("pu_scan_status", "Hidden", false);
    lastFoundCount = -1;
    lastProgressTimeSec = -1;
    scanHintKeepAliveCounter = 0;
    RefreshHud("LineupScanUI", "Found 0 lineups");
    UpdateScanProgressPanel();
}

function HideScanProgressPanel() {
    SetHudClass("pu_scan_status", "Hidden", true);
    CloseHud("LineupScanUI");
}

function UpdateScanProgressPanel() {
    if (!isScanning) return;

    if (++scanHintKeepAliveCounter >= 30) {
        scanHintKeepAliveCounter = 0;
        Instance.EntFireAtName({ name: "LineupScanUI", input: "ShowHudHint", activator: GetHostPawn() });
    }

    const elapsedSec = (Date.now() - scanStartRealMs) / 1000;
    const elapsedInt = Math.floor(elapsedSec);
    if (elapsedInt === lastProgressTimeSec) return;

    const done = totalScanAngles - scanQueue.length - activeProjectiles.length;
    const layout = GetHudLayout();
    if (layout) {
        layout.SetDialogVariableString("pu_scan_status", "scan_progress", `${done} / ${totalScanAngles}`);
        layout.SetDialogVariableString("pu_scan_status", "scan_time", `Time passed: ${formatDuration(elapsedInt)}`);
    }
    lastProgressTimeSec = elapsedInt;

    if (foundLineups.length !== lastFoundCount) {
        lastFoundCount = foundLineups.length;
        RefreshHud("LineupScanUI", `Found ${foundLineups.length} lineups`);
    }
}

// ============================================================================
// HUD UI: LAYOUT HANDLE, STATE AND TABLES
// ============================================================================
const HUD_LAYOUT_NAME = "practiceutils_layout";

const HUD_LAYOUT_PATH = "cfg/practiceutils/practiceutils.vxml_c";

let CachedLayout = null;

let CachedLayoutTime = -1;

const PU_STATE = {
    settingsOpen: false, toolbarOpen: false, activeTab: "visuals", focus: "category",
    selectedCategoryIndex: 0, selectedSubIndex: 0, categorySubIndices: {},
    weaponMenuOpen: false,
};

const PU_SETTINGS_TABS = [
    { id: "game", label: "Game", page: "visuals" },
    { id: "lineup", label: "Lineup", page: "lineup" },
    { id: "lineups", label: "Lineups", page: "lineups" },
    { id: "print", label: "Chat & Print", page: "print" },
    { id: "advanced", label: "Advanced", page: "misc" },
    { id: "audio", label: "Audio", page: "audio" },
];

const PU_SETTINGS_PAGES = ["visuals", "lineup", "lineups", "print", "misc", "audio"];

const PU_TOOLBAR_CATEGORIES = [
    { id: "cat_pos", group: "pu_group_pos", buttons: [
        "pu_btn_savepos", "pu_btn_loadpos", "pu_btn_clear_last", "pu_btn_clear_all",
        "pu_btn_tp", "pu_btn_swap", "pu_btn_banish",
        "pu_btn_placebots", "pu_btn_kickbots",
    ]},
    { id: "cat_bots", group: "pu_group_bots", buttons: [
        "pu_btn_attack", "pu_btn_attack2", "pu_btn_duck", "pu_toggle_bot_mimic_tb",
        "pu_btn_place",
        "pu_btn_banish_b", "pu_btn_placebots_b", "pu_btn_kickbots_b",
    ]},
    { id: "cat_misc", group: "pu_group_misc", buttons: [
        "pu_btn_noclip", "pu_btn_clear_nades", "pu_toggle_godmode_tb", "pu_toggle_autoregen_tb",
        "pu_btn_zoom",
    ]},
    { id: "cat_rethrow", group: "pu_group_rethrow", buttons: [
        "pu_btn_rethrow_last", "pu_btn_rethrow_smoke", "pu_btn_rethrow_flash",
        "pu_btn_rethrow_he", "pu_btn_rethrow_molotov", "pu_btn_rethrow_decoy",
        "pu_btn_rethrow_history",
    ]},
    { id: "cat_execute", group: "pu_group_execute", buttons: [
        "pu_btn_exec_record", "pu_btn_exec_replay", "pu_btn_exec_loop",
        "pu_btn_exec_clear_last", "pu_btn_exec_clear_all", "pu_btn_exec_mode",
        "pu_toggle_exec_countdown_tb",
    ]},
    { id: "cat_lineup", group: "pu_group_lineup", buttons: [
        "pu_btn_lineup_target", "pu_btn_lineup_scan", "pu_btn_lineup_menu",
        "pu_btn_lineup_dump", "pu_btn_lineup_clear",
    ]},
    { id: "cat_visuals", group: "pu_group_visuals", buttons: [
        "pu_toggle_xray_tb", "pu_toggle_spawnsquares_tb", "pu_toggle_posballoons_tb",
        "pu_toggle_noblind_tb", "pu_toggle_pip_preview_tb",
        "pu_toggle_grenade_trails_tb", "pu_btn_c4_dmg_tb",
    ]},
    { id: "cat_logging", group: "pu_group_logging", buttons: [
        "pu_toggle_print_damage_tb", "pu_toggle_print_flash_tb", "pu_toggle_print_nade_tb",
        "pu_toggle_print_spotted_tb",
    ]},
    { id: "cat_weaponmenu", group: "pu_group_weaponmenu", buttons: [] },
    { id: "cat_settings", group: "pu_group_settings", buttons: [] },
];

const PU_TOOLBAR_TOGGLES = ["xray", "posballoons", "spawnsquares", "noblind", "print_damage", "print_flash", "print_nade", "print_spotted", "godmode", "autoregen", "pip_preview", "grenade_trails", "bot_mimic", "exec_countdown"];

// ============================================================================
// HUD UI: LAYOUT HELPERS
// ============================================================================
function GetHudLayout() {
    const now = Instance.GetGameTime();
    if (IsValidEnt(CachedLayout) && now - CachedLayoutTime < 1.0) return CachedLayout;
    CachedLayout = Instance.FindEntityByName(HUD_LAYOUT_NAME);
    CachedLayoutTime = now;
    return CachedLayout;
}

function EnsureHudLayout() {
    const existing = Instance.FindEntityByName(HUD_LAYOUT_NAME);
    if (existing === undefined || existing === null) {
        Console.ServerCommand(`ent_create custom_hud_layout { targetname "${HUD_LAYOUT_NAME}" layout "${HUD_LAYOUT_PATH}" }`);
        CachedLayout = null;
        clearLayoutCache();
    }
}

function BoolText(/** @type {boolean} */ v) { return v ? "On" : "Off"; }

function SetHudClass(/** @type {string} */ panelId, /** @type {string} */ cls, /** @type {boolean} */ on) {
    const layout = GetHudLayout();
    if (layout) layout.SetHasClass(panelId, cls, on);
}

// Marks exactly one of the numbered rows `${rowPrefix}0..N-1` as "Focused".
function SetFocusedRow(/** @type {Entity} */ layout, /** @type {string} */ rowPrefix, /** @type {number} */ rowCount, /** @type {number} */ focusedRow) {
    for (let row = 0; row < rowCount; row++) layout.SetHasClass(`${rowPrefix}${row}`, "Focused", focusedRow === row);
}

// Briefly lights up a HUD element ("Activated" class), e.g. a pressed arrow or toolbar button.
const ARROW_BLINK_TICKS = 20;

const BUTTON_FLASH_TICKS = 14;

function FlashHudElement(/** @type {string} */ elementId, /** @type {number} */ ticks) {
    const layout = GetHudLayout();
    if (!layout) return;
    layout.SetHasClass(elementId, "Activated", true);
    waitForTicks(ticks).then(() => {
        const l = GetHudLayout();
        if (l) l.SetHasClass(elementId, "Activated", false);
    });
}

// ============================================================================
// HUD UI: TOOLBAR
// ============================================================================
function UpdateDynamicToolbarStates() {
    const layout = GetHudLayout();
    if (!layout) return;
    SetCachedText(layout, "pu_btn_zoom", "zoom_value_tb", BoolText(zoomState));
    const pawn = GetHostPawn();
    SetCachedText(layout, "pu_btn_noclip", "noclip_value_tb", BoolText(!!(pawn && pawn.IsNoclipping())));
    SetCachedText(layout, "pu_btn_c4_dmg_tb", "c4_dmg_value_tb", ["OFF", "A", "B"][c4DmgMode]);
}

function UpdateToolbarSelection() {
    const layout = GetHudLayout();
    if (!layout) return;
    layout.SetHasClass("pu_row_categories",    "Focused", PU_STATE.focus === "category");
    layout.SetHasClass("pu_row_subcategories", "Focused", PU_STATE.focus === "sub");
    PU_TOOLBAR_CATEGORIES.forEach((cat, i) => layout.SetHasClass(cat.id, "Selected", i === PU_STATE.selectedCategoryIndex));
    PU_TOOLBAR_CATEGORIES.forEach((cat, catIdx) => {
        const isCurrent = catIdx === PU_STATE.selectedCategoryIndex;
        layout.SetHasClass(cat.group, "Hidden", !isCurrent);
        cat.buttons.forEach((btnId, i) => layout.SetHasClass(btnId, "Selected", isCurrent && i === PU_STATE.selectedSubIndex));
    });
}

function NavigateOpenMenu(/** @type {number} */ dir) {
    if (LU_UI.targetOpen)    { TargetMenuNavigate(dir);     return true; }
    if (LU_UI.scanSetupOpen) { ScanSetupMenuNavigate(dir); return true; }
    if (LU_UI.resultOpen)    { ResultMenuNavigate(dir);     return true; }
    if (GH_UI.open)          { GrenadeHistoryNavigate(dir); return true; }
    return false;
}

function MoveToolbarSelection(/** @type {number} */ dir) {
    if (TP_STATE.open) { MoveTeleportSelection(dir); return; }
    if (NavigateOpenMenu(dir)) return;
    if (!PU_STATE.toolbarOpen || PU_STATE.settingsOpen) return;
    if (PU_STATE.focus === "category") {
        PU_STATE.categorySubIndices[PU_STATE.selectedCategoryIndex] = PU_STATE.selectedSubIndex;
        PU_STATE.selectedCategoryIndex = CycleIndex(PU_STATE.selectedCategoryIndex, dir, PU_TOOLBAR_CATEGORIES.length);
        PU_STATE.selectedSubIndex = PU_STATE.categorySubIndices[PU_STATE.selectedCategoryIndex] || 0;
    } else {
        const cat = PU_TOOLBAR_CATEGORIES[PU_STATE.selectedCategoryIndex];
        if (cat && cat.buttons.length > 0) {
            PU_STATE.selectedSubIndex = CycleIndex(PU_STATE.selectedSubIndex, dir, cat.buttons.length);
        }
    }
    UpdateToolbarSelection(); PlaySound("click");
}

function ActivateToolbarSelection() {
    if (TP_STATE.open) { ActivateTeleportSelection(); return; }
    if (AnyLineupMenuOpen()) return;
    if (GH_UI.open) return;
    if (!PU_STATE.toolbarOpen || PU_STATE.settingsOpen) return;
    if (PU_STATE.focus === "category") {
        const cat = PU_TOOLBAR_CATEGORIES[PU_STATE.selectedCategoryIndex];
        if (!cat) return;
        FlashHudElement(cat.id, BUTTON_FLASH_TICKS);
        if (cat.id === "cat_weaponmenu") { OpenWeaponMenu(); return; }
        if (cat.id === "cat_settings")    { OpenSettingsMenu(); return; }
        PU_STATE.focus = "sub"; UpdateToolbarSelection(); PlaySound("click");
    } else {
        const cat = PU_TOOLBAR_CATEGORIES[PU_STATE.selectedCategoryIndex];
        if (cat && cat.buttons.length > 0) {
            const btnId = cat.buttons[PU_STATE.selectedSubIndex];
            FlashHudElement(btnId, BUTTON_FLASH_TICKS);
            HandleToolbarAction(btnId);
        }
    }
}

function ToggleToolbarFocus() {
    if (!PU_STATE.toolbarOpen) return;
    PU_STATE.focus = PU_STATE.focus === "category" ? "sub" : "category";
    UpdateToolbarSelection(); PlaySound("click");
}

function OpenToolbar() {
    if (AnyLineupMenuOpen()) return;
    if (GH_UI.open) return;
    PU_STATE.toolbarOpen = true;
    const layout = GetHudLayout();
    if (!layout) return;
    UpdateSettingsLayout(); UpdateDynamicToolbarStates();
    UpdateToolbarSelection(); UpdateExecuteUI();
    layout.SetHasClass("pu_toolbar", "Hidden", false);
    UpdatePersistentOverlay(); PlaySound("click");
}

function CloseToolbar() {
    FinishActiveRecording();
    PU_STATE.toolbarOpen = false;
    const layout = GetHudLayout();
    if (!layout) return;
    layout.SetHasClass("pu_toolbar", "Hidden", true);
    UpdatePersistentOverlay(); PlaySound("click");
}

function ToggleToolbar() {
    if (PU_STATE.settingsOpen) return;
    if (PU_STATE.weaponMenuOpen) return;
    if (activeRecordSlot !== -1) return;
    if (TP_STATE.open) { CloseTeleportMenu(TP_STATE.reopenToolbar); return; }
    if (AnyLineupMenuOpen()) return;
    if (GH_UI.open) { CloseGrenadeHistoryMenu(); return; }
    if (PU_STATE.toolbarOpen) CloseToolbar(); else OpenToolbar();
}

function IsToolbarInputBlocked(/** @type {CSPlayerPawn} */ pawn) {
    if (AnyLineupMenuOpen()) return true;
    if (GH_UI.open) return true;
    if (FindAimedSpawnSquare(pawn)) return true;
    if (FindAimedPosBalloon(pawn))  return true;
    return false;
}

// ============================================================================
// HUD UI: PERSISTENT OVERLAY (hint line, modal panels)
// ============================================================================
function UpdatePersistentOverlay() {
    const layout = GetHudLayout();
    if (!layout) return;
    SetCachedClass(layout, "pu_hint", "Hidden", PU_STATE.settingsOpen || PU_STATE.weaponMenuOpen);

    let hintText;
    if (COUNTDOWN_STATE.active) {
        hintText = "Get ready...";
    } else if (activeRecordSlot !== -1) {
        hintText = "[RELOAD] Finish Recording";
    } else if (isScanning) {
        hintText = "[RELOAD] Abort   ·   [INSPECT] Toggle Visibility";
    } else if (TP_STATE.open) {
        hintText = "[USE] Select/Confirm   ·   [RELOAD] Return/Close";
    } else if (LU_UI.targetOpen) {
        hintText = "[USE] Select/Add Point   ·   [RELOAD] Return/Close/Abort";
    } else if (LU_UI.scanSetupOpen) {
        hintText = "[USE] Next Row   ·   [RELOAD] Return/Close";
    } else if (LU_UI.resultOpen) {
        hintText = "[USE] Teleport to Lineup   ·   [RELOAD] Close";
    } else if (GH_UI.open) {
        hintText = "[USE] Rethrow   ·   [INSPECT] Teleport   ·   [RELOAD] Close";
    } else if (PU_STATE.toolbarOpen) {
        hintText = "[USE] Select/Execute/Toggle   ·   [RELOAD] Return/Close";
    } else {
        hintText = "[RELOAD] Enable PracticeUtils Toolbar";
    }
    SetCachedText(layout, "pu_hint", "hint_text", hintText);

    UpdateMenuNav();
}

function SetOverlayPanel(/** @type {'settingsOpen' | 'toolbarOpen' | 'weaponMenuOpen'} */ stateKey, /** @type {string} */ panelId, /** @type {boolean} */ open, /** @type {{ before?: () => void, after?: () => void }} */ { before, after } = {}) {
    PU_STATE[stateKey] = open;
    const layout = GetHudLayout();
    if (!layout) return;
    if (open && before) before();
    layout.SetHasClass(panelId, "Hidden", !open);
    layout.SetInputCaptureEnabled(0, open);
    if (open && after) after();
    UpdatePersistentOverlay(); PlaySound("click");
}

// ============================================================================
// HUD UI: SETTINGS WINDOW
// ============================================================================
function FormatNum(/** @type {string} */ name) {
    const s = SETTINGS[name];
    if (!s) return "";
    if (s.type === "int") return String(s.value);
    if (s.type === "float") {
        const n = Number(s.value);
        return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    }
    return String(s.value);
}

function UpdateSettingsLayout() {
    const layout = GetHudLayout();
    if (!layout) return;
    const windowBools = [
        "xray", "godmode", "autoregen",
        "posballoons", "posballoons_keepangle",
        "spawnsquares", "spawnsquares_keepangle",
        "noblind", "play_sounds", "autosave_lineups",
        "print_damage", "print_flash", "print_nade", "print_spotted",
        "debug_logs", "debugmode", "floating_damage_text",
    ];
    for (const name of windowBools) {
        layout.SetDialogVariableString(`pu_toggle_${name}`, `${name}_value`, BoolText(SETTINGS[name].value));
    }
    for (const name of PU_TOOLBAR_TOGGLES) {
        layout.SetDialogVariableString(`pu_toggle_${name}_tb`, `${name}_value_tb`, BoolText(SETTINGS[name].value));
    }
    for (const name of ["lineup_max_projectiles", "lineup_scan_speed", "lineup_zone_padding"]) {
        layout.SetDialogVariableString(`pu_dec_${name}`, `${name}_value`, FormatNum(name));
    }
}

function SetSettingsTab(/** @type {string} */ pageId) {
    if (!PU_SETTINGS_PAGES.includes(pageId)) return;
    PU_STATE.activeTab = pageId;
    const layout = GetHudLayout();
    if (!layout) return;
    for (const tab of PU_SETTINGS_TABS) layout.SetHasClass(`pu_cat_${tab.id}`, "Selected", tab.page === pageId);
    for (const p of PU_SETTINGS_PAGES) layout.SetHasClass(`pu_page_${p}`, "Active", p === pageId);
}

function OpenSettingsMenu() {
    if (PU_STATE.weaponMenuOpen) CloseWeaponMenu();
    if (AnyLineupMenuOpen()) return;
    if (GH_UI.open) return;
    SetOverlayPanel("settingsOpen", "pu_settings", true, {
        before() { UpdateSettingsLayout(); SetSettingsTab(PU_STATE.activeTab); },
    });
}

function CloseSettingsMenu() { SetOverlayPanel("settingsOpen", "pu_settings", false); }

function ToggleSettingsMenu() { if (PU_STATE.settingsOpen) CloseSettingsMenu(); else OpenSettingsMenu(); }

function ApplySettingEffect(/** @type {string} */ name, /** @type {boolean | number | undefined} */ value) {
    if (name === "xray") UpdateAllGlows();
    if (name === "posballoons" || name === "posballoons_keepangle") RenderPosBalloons();
    if (name === "spawnsquares") ApplySpawnSquareVisibility();
    if (name === "noblind") UpdateNoblindState();
    if (name === "autoregen") ApplyAutoregen(value);
    if (name === "pip_preview") ApplyPipPreview(value);
    if (name === "grenade_trails") ApplyGrenadeTrails(value);
    if (name === "floating_damage_text" && !value) ClearFloatingTexts();
    if (name === "bot_mimic") ApplyBotMimic(value);
    if (name === "print_spotted" && !value) spottedLastSeen.clear();
    if ((name === "print_damage" || name === "print_flash" || name === "print_nade" || name === "print_spotted") && value) {
        ApplyRadioRelaxation();
    }
}

function HandleToggleSetting(/** @type {string} */ name) {
    const s = SETTINGS[name];
    if (!s || s.type !== "bool") return;
    s.value = !s.value;
    PrintToConsole(`> ✓ ${name} = ${s.value}`);
    ApplySettingEffect(name, s.value);
    UpdateSettingsLayout(); PlaySound("click");
}

function HandleStepSetting(/** @type {string} */ name, /** @type {number} */ direction) {
    const s = SETTINGS[name];
    if (!s || (s.type !== "int" && s.type !== "float")) return;
    const step = s.type === "int" ? 1 : 1.0;
    let v = Number(s.value) + step * direction;
    if (s.type === "int") v = Math.round(v);
    if (s.min !== undefined) v = Math.max(v, s.min);
    if (s.max !== undefined) v = Math.min(v, s.max);
    if (v === s.value) return;
    s.value = v;
    PrintToConsole(`> ✓ ${name} = ${v}`);
    UpdateSettingsLayout(); PlaySound("click");
}

// ============================================================================
// HUD UI: WEAPON MENU
// ============================================================================
function OpenWeaponMenu() {
    if (PU_STATE.settingsOpen) CloseSettingsMenu();
    if (AnyLineupMenuOpen()) return;
    if (GH_UI.open) return;
    SetOverlayPanel("weaponMenuOpen", "pu_weaponmenu", true, { after: RefreshWeaponMenuState });
}

function CloseWeaponMenu() { SetOverlayPanel("weaponMenuOpen", "pu_weaponmenu", false); }

function ToggleWeaponMenu() {
    if (PU_STATE.weaponMenuOpen) CloseWeaponMenu(); else OpenWeaponMenu();
}

function RefreshWeaponMenuState() {
    if (!PU_STATE.weaponMenuOpen) return;
    const layout = GetHudLayout();
    if (!layout) return;
    const pawn = GetHostPawn();
    if (!IsValidEnt(pawn)) return;

    const activeName = GetWeaponDataName(pawn.GetActiveWeapon());

    const inventory = new Set();
    for (const w of WEAPON_MENU_ITEMS) {
        try {
            const found = pawn.FindWeapon(w);
            if (IsValidEnt(found)) inventory.add(w);
        } catch (e) {}
    }

    // Kevlar is tracked as an armor value rather than an inventory item.
    try {
        if ((pawn.GetArmor ? pawn.GetArmor() : 0) > 0) inventory.add("item_kevlar");
    } catch (e) {}

    for (const w of WEAPON_MENU_ITEMS) {
        const tileId = `pu_wm_${w}`;
        layout.SetHasClass(tileId, "Equipped", inventory.has(w));
        layout.SetHasClass(tileId, "Active",   w === activeName);
    }

    // Subclass knives report their own classname (weapon_knife_kukri, …).
    const isKnifeActive = !!activeName && activeName.startsWith("weapon_knife");
    for (const knifeKey of Object.keys(KNIFE_SUBCLASSES)) {
        if (KNIFE_SUBCLASSES[knifeKey] === null) continue; // default knife has no tile in the menu anymore
        const tileId = `pu_wm_${knifeKey}`;
        const isActive = isKnifeActive && (knifeKey === currentKnifeKey);
        layout.SetHasClass(tileId, "Equipped", isActive);
        layout.SetHasClass(tileId, "Active",   isActive);
    }
}

function HandleWeaponMenuClick(/** @type {string} */ itemKey) {
    const pawn = GetHostPawn();
    if (!IsValidEnt(pawn)) return;
    try {
        if (itemKey.startsWith("weapon_knife")) {
            if (EquipKnifeForPawn(pawn, itemKey)) {
                PrintToConsole(`> Gave ${itemKey}.`);
                PlaySound("click");
            } else {
                PrintToConsole(`> Failed to give ${itemKey}.`);
                PlaySound("error");
            }
            RefreshWeaponMenuState();
            return;
        }

        if (itemKey.startsWith("item_") || WEAPON_MENU_DIRECT_ITEMS.has(itemKey)) {
            pawn.GiveNamedItem(itemKey, true);
        } else {
            EquipWeaponOnPawn(pawn, itemKey);
        }
        PrintToConsole(`> Gave ${itemKey}.`);
        PlaySound("click");
        RefreshWeaponMenuState();
    } catch (e) {
        PrintToConsole(`> Failed to give ${itemKey}: ${e}`);
        PlaySound("error");
    }
}

// ============================================================================
// HUD UI: TOOLBAR BUTTON ACTIONS
// ============================================================================
function InvokeCommand(/** @type {string} */ name, /** @type {string} */ arg = "") {
    const handler = CheatCommandRegistry[name];
    if (handler) handler(arg);
}

function SavePawnPosition(/** @type {CSPlayerPawn} */ pawn) {
    RecordPosition(pawn.GetAbsOrigin(), pawn.GetEyeAngles(), IsPawnDucking(pawn));
    PlaySound("saved_position");
}

const TOOLBAR_COMMAND_BUTTONS = new Map([
    ["pu_btn_loadpos",        ["loadpos", "--pos 1 --player me"]],
    ["pu_btn_clear_last",     ["clearpos", "1"]],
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
    ["pu_btn_attack2",        ["bot_attack2"]],
    ["pu_btn_place",          ["bot_place2"]],
    ["pu_btn_rethrow_last",   ["rethrow"]],
    ["pu_btn_rethrow_smoke",  ["rethrow", "smoke"]],
    ["pu_btn_rethrow_flash",  ["rethrow", "flash"]],
    ["pu_btn_rethrow_he",     ["rethrow", "he"]],
    ["pu_btn_rethrow_molotov",["rethrow", "molotov"]],
    ["pu_btn_rethrow_decoy",  ["rethrow", "decoy"]],
    ["pu_btn_lineup_dump",    ["lineup_dump"]],
    ["pu_btn_lineup_clear",   ["lineup_clear"]],
]);

const TOOLBAR_ACTION_BUTTONS = new Map([
    ["pu_btn_savepos", (pawn) => { if (pawn) SavePawnPosition(pawn); }],
    ["pu_btn_tp",      () => OpenTeleportMenu()],
    ["pu_btn_noclip", (pawn) => {
        if (!pawn) return;
        const isNoclipping = pawn.IsNoclipping();
        Console.ServerCommand(`alias pu_noclip noclip; pu_noclip`);
        PrintToConsole(`> Noclip ${isNoclipping ? "OFF" : "ON"}.`);
        PlaySound("click");
    }],
    ["pu_btn_clear_nades", () => {
        KillAllGrenades();
        PrintToConsole("> Cleared all grenades."); PlaySound("click");
    }],
    ["pu_btn_zoom", (pawn) => {
        if (!pawn) return;
        zoomState = !zoomState;
        Console.ServerCommand(`alias pu_fov_cs_debug fov_cs_debug ${zoomState ? 35 : 90}; pu_fov_cs_debug`);
        PrintToConsole(`> Zoom ${zoomState ? "ON (fov 35)" : "OFF (fov 0)"}.`);
        PlaySound("click");
    }],
    ["pu_btn_c4_dmg_tb", () => ToggleC4Dmg()],
    ["pu_btn_rethrow_history", () => OpenGrenadeHistoryMenu()],
    ["pu_btn_exec_record",     () => HandleRecordAction()],
    ["pu_btn_exec_replay",     () => HandleReplayAction()],
    ["pu_btn_exec_loop",       () => HandleLoopAction()],
    ["pu_btn_exec_clear_last", () => HandleClearLastAction()],
    ["pu_btn_exec_clear_all",  () => HandleClearAllAction()],
    ["pu_btn_exec_mode",       () => ToggleExecuteMode()],
    ["pu_btn_lineup_target",   () => OpenTargetMenu()],
    ["pu_btn_lineup_scan",     () => OpenScanSetupMenu()],
    ["pu_btn_lineup_menu",     () => {
        if (foundLineups.length > 0) OpenResultMenu(2);
        else { PrintToConsole("> No lineups."); PlaySound("error"); }
    }],
]);

function HandleToolbarAction(/** @type {string} */ buttonId) {
    const cmd = TOOLBAR_COMMAND_BUTTONS.get(buttonId);
    if (cmd) { InvokeCommand(cmd[0], cmd[1]); return; }
    const action = TOOLBAR_ACTION_BUTTONS.get(buttonId);
    if (action) { action(GetHostPawn()); return; }
    const m = /^pu_toggle_(.+)_tb$/.exec(buttonId);
    if (m && PU_TOOLBAR_TOGGLES.includes(m[1])) HandleToggleSetting(m[1]);
}

Instance.OnCustomHudClicked(({ layout, buttonId }) => {
    if (layout !== GetHudLayout()) return;
    if (buttonId === "pu_wm_close") { CloseWeaponMenu(); return; }
    if (buttonId.startsWith("pu_wm_")) {
        HandleWeaponMenuClick(buttonId.substring("pu_wm_".length));
        return;
    }
    if (buttonId === "pu_settings_close") { CloseSettingsMenu(); return; }
    if (buttonId.startsWith("pu_cat_")) {
        const tab = PU_SETTINGS_TABS.find(t => buttonId === `pu_cat_${t.id}`);
        if (tab) SetSettingsTab(tab.page);
        return;
    }
    if (buttonId.startsWith("pu_toggle_") && !buttonId.endsWith("_tb")) { HandleToggleSetting(buttonId.replace("pu_toggle_", "")); return; }
    if (buttonId.startsWith("pu_dec_")) { HandleStepSetting(buttonId.replace("pu_dec_", ""), -1); return; }
    if (buttonId.startsWith("pu_inc_")) { HandleStepSetting(buttonId.replace("pu_inc_", ""), 1); return; }
    if (buttonId === "pu_btn_tp") { OpenTeleportMenu(); return; }
    if (buttonId === "pu_btn_rethrow_history") { OpenGrenadeHistoryMenu(); return; }
});

let LastSettingsSnapshot = "";
let settingsSyncTickCounter = 0;

function TickSettingsSync() {
    if (++settingsSyncTickCounter < 30) return;
    settingsSyncTickCounter = 0;
    const layout = GetHudLayout();
    if (!layout) return;
    let snap = "";
    for (const k of Object.keys(SETTINGS)) snap += k + "=" + String(SETTINGS[k].value) + ";";
    if (snap !== LastSettingsSnapshot) {
        LastSettingsSnapshot = snap;
        UpdateSettingsLayout();
    }
    UpdatePersistentOverlay();
    UpdateExecuteUI();
    UpdateDynamicToolbarStates();
}

// ============================================================================
// MENU INPUT DISPATCH
// ============================================================================
function CloseLineupAndHistoryMenus() {
    if (LU_UI.targetOpen) CloseTargetMenu();
    if (LU_UI.scanSetupOpen) CloseScanSetupMenu(false);
    if (LU_UI.resultOpen) CloseResultMenu();
    if (GH_UI.open) CloseGrenadeHistoryMenu();
}

function dispatchMenuInput(/** @type {CSPlayerPawn} */ pawn) {
    if (!pawn) return;

    const playerSlot = GetPawnSlot(pawn);
    if (playerSlot === -1) return;

    if (isScanning) {
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) FinalizeScan(true);
        if (pawn.WasInputJustPressed(CSInputs.LOOK_AT_WEAPON)) hideScanGrenade = !hideScanGrenade;
        return;
    }

    if (activeRecordSlot !== -1) {
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
            HandleRecordAction();
            CloseBuyMenu(playerSlot);
        }
        return;
    }

    if (PU_STATE.settingsOpen) {
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) CloseSettingsMenu();
        if (pawn.WasInputJustPressed(CSInputs.USE)) CloseBuyMenu(playerSlot);
        return;
    }

    if (PU_STATE.weaponMenuOpen) {
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) CloseWeaponMenu();
        return;
    }

    if (TP_STATE.open) {
        if (pawn.WasInputJustPressed(CSInputs.USE))    { ActivateTeleportSelection(); CloseBuyMenu(playerSlot); }
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) BackTeleportSelection();
        return;
    }

    if (LU_UI.targetOpen)    { TargetMenuInput(pawn);    return; }
    if (LU_UI.scanSetupOpen) { ScanSetupMenuInput(pawn); return; }
    if (LU_UI.resultOpen)    { ResultMenuInput(pawn);    return; }
    if (GH_UI.open)          { GrenadeHistoryInput(pawn); return; }

    if (!PU_STATE.toolbarOpen) {
        if (pawn.WasInputJustPressed(CSInputs.RELOAD)) OpenToolbar();
        return;
    }
    if (IsToolbarInputBlocked(pawn)) return;

    if (pawn.WasInputJustPressed(CSInputs.USE)) {
        CloseBuyMenu(playerSlot);
        ActivateToolbarSelection();
    }
    if (pawn.WasInputJustPressed(CSInputs.RELOAD)) {
        if (PU_STATE.focus === "sub") {
            PU_STATE.focus = "category";
            UpdateToolbarSelection();
            PlaySound("click");
        } else CloseToolbar();
    }
}

// ============================================================================
// CONSOLE COMMANDS
// ============================================================================

RegisterCommand("lineup_target", (argStr) => {
    if (LU_UI.targetOpen) { CloseTargetMenu(); return; }
    const n = parseInt(argStr?.toString().trim() ?? "");
    if (!isNaN(n) && n >= 1 && n <= MAX_ZONES) OpenTargetMenu(n - 1);
    else OpenTargetMenu(activeZoneIndex);
});

RegisterCommand("lineup_scan", () => {
    if (LU_UI.scanSetupOpen) { CloseScanSetupMenu(true); return; }
    if (isScanning || isWaitingForReference) return;
    OpenScanSetupMenu();
});

RegisterCommand("lineup_abort", () => {
    if (isScanning) {
        FinalizeScan(true);
        PrintToConsole("> Scan aborted.");
    } else PrintToConsole("> No scan in progress.");
});

RegisterCommand("lineup_menu", () => {
    if (LU_UI.resultOpen) { CloseResultMenu(); return; }
    if (foundLineups.length === 0) { PrintToConsole("> No lineups."); PlaySound("error"); return; }
    OpenResultMenu(2);
});

RegisterCommand("lineup_dump", () => {
    if (!foundLineups.length) { PrintToConsole("> No lineups to dump. Run lineup_scan first."); return; }
    if (!scanOrigin) { PrintToConsole("> No scan origin recorded — can't dump positions."); return; }
    PrintToConsole(`\n> ══════ LINEUP DUMP (${foundLineups.length}) ══════`);
    for (const lu of foundLineups) PrintToConsole(`;${SetPosCommand(scanOrigin, { pitch: lu.pitch, yaw: lu.yaw, roll: 0 })};`);
    PrintToConsole(`> ═══════════════════════════════════`);
});

RegisterCommand("lineup_clear", () => {
    foundLineups = [];
    zones = NewZones();
    activeZoneIndex = 0;
    LU_UI.targetZoneIdx = 0;
    LU_UI.resultIndex = 0;
    PrintToConsole("> Cleared all zones and lineups.");
});

RegisterCommand("rethrow_history", () => {
    if (GH_UI.open) { CloseGrenadeHistoryMenu(); return; }
    OpenGrenadeHistoryMenu();
});

RegisterCommand("loadpos", (argStr) => {
    const args = parseSettingsArgs(argStr);
    let posIndex = null, playerName = null;
    for (const { key, raw } of args) {
        if (key.toLowerCase() === "pos") {
            const idx = parseInt(raw);
            if (!isNaN(idx) && idx >= 1 && idx <= 10) posIndex = idx - 1;
            else { PrintToConsole("> Invalid position index. Must be 1-10."); return; }
        } else if (key.toLowerCase() === "player") playerName = raw || "me";
        else { PrintToConsole(`> Unknown argument: --${key}`); return; }
    }

    if (posIndex === null || playerName === null) {
        PrintToConsole("> Usage: loadpos --pos <1-10> --player <name|me>");
        PrintToConsole("> For interactive selection, use the TP menu (prac_teleport).");
        return;
    }

    const history = GetHistory();
    let targetController = null;
    if (playerName.toLowerCase() === "me") {
        const hostPawn = GetHostPawn();
        if (hostPawn) targetController = hostPawn.GetPlayerController();
    } else {
        targetController = FindPlayerByName(playerName);
    }
    if (!IsValidEnt(targetController)) { PrintToConsole(`> Could not find player: ${playerName}`); return; }

    const targetEntry = (posIndex >= 0 && posIndex < history.length) ? history[posIndex] : null;
    if (!targetEntry) { PrintToConsole(`> Position ${posIndex+1} does not exist (${history.length} saved).`); return; }

    const pawn = targetController.GetPlayerPawn();
    if (!pawn) { PrintToConsole("> Target player has no pawn."); return; }
    DoTeleport(pawn, targetEntry, false);
    PlaySound("teleported");
});

function RegisterToggleCommand(/** @type {string} */ cmdName, /** @type {string} */ settingKey, /** @type {string} */ label, /** @type {{ feedback?: boolean }} */ { feedback = false } = {}) {
    RegisterCommand(cmdName, (argStr) => {
        const s = SETTINGS[settingKey];
        s.value = ParseToggleState(argStr, s.value);
        PrintToConsole(`> ${label} is now ${s.value ? "ON" : "OFF"}.`);
        ApplySettingEffect(settingKey, s.value);
        if (feedback) { UpdateSettingsLayout(); PlaySound("click"); }
    });
}

function RegisterMarkerToggleCommand(/** @type {string} */ cmdName, /** @type {string} */ settingKey, /** @type {string} */ keepAngleKey, /** @type {string} */ label, /** @type {() => void} */ refresh) {
    RegisterCommand(cmdName, (argStr) => {
        const setting = SETTINGS[settingKey];
        const args = SplitArgs(argStr);
        if (args.length === 0) {
            setting.value = !setting.value;
            PrintToConsole(`> ${label} ${setting.value ? "ON" : "OFF"}.`);
            refresh();
            return;
        }
        setting.value = ParseToggleState(args[0], setting.value);
        if (args.length > 1 && args[1].toLowerCase() === 'keepangle') SETTINGS[keepAngleKey].value = true;
        PrintToConsole(`> ${label} ${setting.value ? "ON" : "OFF"}${SETTINGS[keepAngleKey].value ? " (keepAngle)" : ""}.`);
        refresh();
    });
}

RegisterMarkerToggleCommand("spawnsquares", "spawnsquares", "spawnsquares_keepangle", "Spawn squares",     ApplySpawnSquareVisibility);
RegisterMarkerToggleCommand("posballoons",  "posballoons",  "posballoons_keepangle",  "Position balloons", RenderPosBalloons);

RegisterCommand("listspawns", () => {
    let spawns = GetSpawns();
    if (spawns.length === 0) { PrintToConsole("> No spawns found for this map."); return; }
    PrintToConsole(`> Spawns for ${Instance.GetMapName()}:`);
    spawns.forEach((sp, i) => {
        PrintToConsole(`> [${i+1}] ${sp.label} : pos(${sp.pos.x.toFixed(1)}, ${sp.pos.y.toFixed(1)}, ${sp.pos.z.toFixed(1)}) ang(pitch=${sp.ang.pitch.toFixed(1)}, yaw=${sp.ang.yaw.toFixed(1)}) color(${sp.color.r},${sp.color.g},${sp.color.b},${sp.color.a})`);
    });
});

RegisterToggleCommand("noblind", "noblind", "Noblind");

RegisterCommand("swap", (argStr) => {
    const hostPawn = GetHostPawn();
    if (!hostPawn) return;
    let targetPawn = null;
    const arg = argStr ? argStr.toString().trim() : "";
    if (arg !== "") {
        const targetController = FindPlayerByName(arg);
        if (targetController && targetController.GetPlayerPawn()?.IsValid()) targetPawn = targetController.GetPlayerPawn();
        else { PrintToConsole(`> Swap failed: Could not find player/bot named '${arg}'.`); return; }
    } else {
        const found = FindAimedPlayer(hostPawn);
        if (found) targetPawn = found.GetPlayerPawn();
        if (!targetPawn) { PrintToConsole("> Swap failed: No player directly in crosshair."); return; }
    }
    const hostEntry   = PawnToTeleportEntry(hostPawn);
    const targetEntry = PawnToTeleportEntry(targetPawn);
    DoTeleport(hostPawn, targetEntry, false);
    DoTeleport(targetPawn, hostEntry, false);
    PrintToConsole("> Swapped positions."); PlaySound("teleported");
});

RegisterToggleCommand("xray",      "xray",      "X-Ray (Global)");
RegisterToggleCommand("godmode",   "godmode",   "Godmode",   { feedback: true });
RegisterToggleCommand("autoregen", "autoregen", "AutoRegen", { feedback: true });

RegisterCommand("banish", () => {
    const hostPawn = GetHostPawn();
    if (!hostPawn) return;
    const found = FindAimedPlayer(hostPawn);
    if (!found) { PrintToConsole("> Banish failed: No player in crosshair."); PlaySound("error"); return; }
    const name = found.GetPlayerName();
    if (found.IsBot()) { Console.ServerCommand(`bot_kick "${name}"`); PrintToConsole(`> Banished bot: ${name}`); }
    PlaySound("success");
});

RegisterCommand("kickbots", () => {
    ClearAllBotStates();
    Console.ServerCommand("bot_kick");
    PrintToConsole("> Kicked all bots.");
    PlaySound("click");
});

RegisterCommand("printpos", () => {
    const pawn = GetHostPawn();
    if (pawn) {
        const pos = pawn.GetAbsOrigin(); const ang = pawn.GetEyeAngles();
        PrintToConsole(SetPosCommand(pos, ang));
    }
});

RegisterCommand("savepos", () => {
    const pawn = GetHostPawn();
    if (pawn) SavePawnPosition(pawn);
});

RegisterCommand("listpos", () => {
    const history = GetHistory();
    PrintToConsole(`> Total saved positions: ${history.length}`);
    history.forEach((entry, i) => {
        PrintToConsole(
            `> [${i}] [${TeamLabel(entry.team)}] ;${SetPosCommand(entry, entry)}${entry.ducking ? " [DUCK]" : ""}${entry.weapon ? ` [${entry.weapon}]` : ""}`
        );
    });
});

RegisterCommand("printplayerpos", () => {
    const players = GetValidPlayers();
    if (players.length === 0) { PrintToConsole("> No players connected."); return; }
    for (const controller of players) {
        const pawn = controller.GetPlayerPawn();
        if (!IsValidEnt(pawn)) continue;
        const pos = pawn.GetAbsOrigin(); const ang = pawn.GetEyeAngles();
        const team = controller.GetTeamNumber();
        PrintToConsole(`[${TeamLabel(team, "SPEC")}] ${controller.GetPlayerName()}: ${SetPosCommand(pos, ang)}`);
    }
});

RegisterToggleCommand("printflash",   "print_flash",   "Print Flash");
RegisterToggleCommand("printnade",    "print_nade",    "Print Nade flight time");
RegisterToggleCommand("printdamage",  "print_damage",  "Print Damage (OnPlayerDamage)");
RegisterToggleCommand("printspotted", "print_spotted", "Print Spotted");

RegisterCommand("clearpos", (argStr) => {
    const masterData = ReadMasterData();
    const map = Instance.GetMapName();
    if (!masterData[map] || !masterData[map].history || masterData[map].history.length === 0) {
        PrintToConsole("> No positions saved for this map."); return;
    }
    const history = masterData[map].history;
    const val = argStr ? argStr.toString().trim() : "";
    if (val === "") { masterData[map].history = []; Instance.SetSaveData(JSON.stringify(masterData)); PrintToConsole("> Cleared ALL saved positions for this map."); PlaySound("cleared_all"); }
    else {
        const index = parseInt(val, 10) - 1;
        if (!isNaN(index) && index >= 0 && index < history.length) { history.splice(index, 1); Instance.SetSaveData(JSON.stringify(masterData)); PrintToConsole(`> Cleared position [${index + 1}].`); PlaySound("cleared_position"); }
        else { PrintToConsole(`> Invalid index. Please provide a number between 1 and ${history.length}.`); return; }
    }
    RenderPosBalloons();
});

function placeBotsOnHistory(/** @type {Parameters<typeof DoTeleport>[1][]} */ history, /** @type {number | null} */ teamFilter) {
    const allBots = GetBots();
    if (allBots.length === 0) { PrintToConsole("> No bots available to place."); return; }
    const used = new Set();
    let placed = 0;
    for (const entry of history) {
        const targetTeam = (teamFilter !== null) ? teamFilter : (entry.team || 0);
        let bot = null;
        if (targetTeam === 2 || targetTeam === 3) {
            bot = allBots.find(b => !used.has(b) && b.GetTeamNumber() === targetTeam);
        }
        if (!bot) bot = allBots.find(b => !used.has(b));
        if (!bot) break;
        used.add(bot);
        const botPawn = bot.GetPlayerPawn();
        if (!botPawn) continue;
        DoTeleport(botPawn, entry, false);
        placed++;
    }
    PlaySound("placed_bots");
    PrintToConsole(`> Placed ${placed} bot(s) on saved positions (team-matched).`);
}

RegisterCommand("placebots", (argStr) => {
    const history = GetHistory();
    if (history.length === 0) { PrintToConsole("> No positions saved for this map."); return; }
    const arg = argStr ? argStr.toString().trim().toUpperCase() : "";
    let teamFilter = null;
    if (arg === "T") teamFilter = 2;
    else if (arg === "CT") teamFilter = 3;
    else if (arg !== "") { PrintToConsole("> Usage: placebots [T/CT]"); return; }
    const teamBots = () => GetBots().filter(b => teamFilter === null || b.GetTeamNumber() === teamFilter);
    const targetCount = Math.min(history.length, 9);
    const needed = targetCount - teamBots().length;
    if (needed > 0) {
        for (let i = 0; i < needed; i++) Console.ServerCommand(BotAddCommand(teamFilter));
        PrintToConsole(`> Adding ${needed} bot(s), waiting for spawn...`);
        WaitUntil(() => teamBots().length >= targetCount, 60).then(() => placeBotsOnHistory(history, teamFilter));
    } else placeBotsOnHistory(history, teamFilter);
});

function ResolveBotFlagTarget(/** @type {string} */ argStr) {
    const args = SplitArgs(argStr);
    const hostPawn = GetHostPawn();
    if (!hostPawn) return null;
    let controller, flag = null;
    if (args.length === 0) {
        controller = FindAimedBotOrReport(hostPawn);
    } else if (args.length === 1) {
        if (args[0] === "0" || args[0] === "1") { controller = FindAimedBotOrReport(hostPawn); flag = args[0]; }
        else controller = FindBotByNameOrReport(args[0]);
    } else {
        controller = FindBotByNameOrReport(args[0]);
        flag = args[1].toLowerCase();
    }
    if (!controller) return null;
    const pawn = controller.GetPlayerPawn();
    if (!IsValidEnt(pawn)) { PrintToConsole("> Bot has no pawn."); PlaySound("error"); return null; }
    return { controller, pawn, flag };
}

function RegisterBotStateCommand(/** @type {string} */ name, /** @type {ReturnType<typeof CreateBotAnchorState>} */ anchorState, /** @type {string} */ onText, /** @type {string} */ offText) {
    RegisterCommand(name, (argStr) => {
        const t = ResolveBotFlagTarget(argStr);
        if (!t) return;
        const value = t.flag === null ? !anchorState.isActive(t.controller) : (t.flag === "1" || t.flag === "true" || t.flag === "on");
        anchorState.set(t.pawn, t.controller, value);
        PrintToConsole(`> Bot ${t.controller.GetPlayerName()} ${value ? onText : offText}.`);
        PlaySound("click");
    });
}
RegisterBotStateCommand("bot_duck",   BotAnchors.duck,  "now ducking",  "no longer ducking");
RegisterBotStateCommand("bot_attack", BotAnchors.shoot, "now shooting", "no longer shooting");

RegisterCommand("bot_attack2", (argStr) => {
    const t = ResolveBotFlagTarget(argStr);
    if (!t) return;
    const explicitOff = t.flag === "0" || t.flag === "false" || t.flag === "off";
    if (explicitOff) {
        BotAnchors.attack2.clear(t.controller.GetPlayerSlot());
        PrintToConsole(`> Bot ${t.controller.GetPlayerName()} attack2 cleared.`);
    } else {
        DoOneShotAttack2(t.pawn, t.controller);
        PrintToConsole(`> Bot ${t.controller.GetPlayerName()} attack2 triggered.`);
    }
    PlaySound("click");
});

RegisterCommand("bot_place2", () => {
    const beforeSlots = new Set(GetBots().map(b => b.GetPlayerSlot()));
    Console.ServerCommand("bot_add");
    PrintToConsole("> Adding bot for placement...");
    WaitUntil(
        () => GetBots().some(b => !beforeSlots.has(b.GetPlayerSlot())),
        90, 2
    ).then((ok) => {
        if (ok) {
            Console.ServerCommand("bot_place");
            PlaySound("click");
        } else {
            PrintToConsole("> Failed to spawn bot.");
            PlaySound("error");
        }
    });
});

RegisterCommand("bot_weapon", (argStr) => {
    const args = SplitArgs(argStr);
    const hostPawn = GetHostPawn();
    if (!hostPawn) return;
    const getMyWeaponName = () => {
        const w = hostPawn.GetActiveWeapon();
        if (!IsValidEnt(w)) { PrintToConsole("> You have no active weapon."); PlaySound("error"); return null; }
        let n = "";
        try {
            const d = w.GetData();
            if (d) n = d.GetName();
        } catch(e){}
        return n || w.GetClassName();
    };
    let controller = null;
    let weaponName = null;
    if (args.length === 0) {
        controller = FindAimedBotOrReport(hostPawn);
        if (!controller) return;
        weaponName = getMyWeaponName();
        if (!weaponName) return;
    } else if (args.length === 1) {
        const a = args[0];
        if (a.toLowerCase().startsWith("weapon_")) {
            controller = FindAimedBotOrReport(hostPawn);
            if (!controller) return;
            weaponName = a;
        } else {
            controller = FindBotByNameOrReport(a);
            if (!controller) return;
            weaponName = getMyWeaponName();
            if (!weaponName) return;
        }
    } else {
        controller = FindBotByNameOrReport(args[0]);
        if (!controller) return;
        const w = args[1];
        weaponName = w.toLowerCase().startsWith("weapon_") ? w : `weapon_${w}`;
    }
    const botPawn = controller.GetPlayerPawn();
    if (!IsValidEnt(botPawn)) { PrintToConsole("> Bot has no pawn."); PlaySound("error"); return; }
    if (EquipWeaponOnPawn(botPawn, weaponName)) {
        PrintToConsole(`> Gave ${weaponName} to ${controller.GetPlayerName()}.`);
        PlaySound("click");
    } else {
        PrintToConsole(`> Failed to give ${weaponName} to ${controller.GetPlayerName()}.`);
        PlaySound("error");
    }
});

RegisterCommand("tp", (argStr) => {
    const args = argStr ? argStr.toString().trim().split(/\s+/) : [];
    if (args.length === 0) { PrintToConsole("> Usage: tp <target> OR tp <source> <target>"); return; }
    const sourceStr = args.length > 1 ? args[0] : null;
    const targetStr = args.length > 1 ? args[1] : args[0];
    const targetController = FindPlayerByName(targetStr);
    if (!targetController) { PrintToConsole(`> Could not find target player: ${targetStr}`); return; }
    const targetPawn = targetController.GetPlayerPawn();
    if (!targetPawn) { PrintToConsole(`> Target ${targetStr} has no valid pawn.`); return; }
    let sourcePawn;
    if (sourceStr) {
        const sourceController = FindPlayerByName(sourceStr);
        if (!sourceController) { PrintToConsole(`> Could not find source player: ${sourceStr}`); return; }
        sourcePawn = sourceController.GetPlayerPawn();
    } else sourcePawn = GetHostPawn();
    if (!sourcePawn) { PrintToConsole("> Source player has no pawn."); return; }
    DoTeleport(sourcePawn, PawnToTeleportEntry(targetPawn), false);
    PrintToConsole(`> Teleported to ${targetController.GetPlayerName()}.`);
    PlaySound("teleported");
});

RegisterCommand("rethrow", (argStr) => { const pawn = GetHostPawn(); if (!pawn) return; DoRethrow(pawn, argStr); });
const EXECUTE_COMMANDS = {
    execute_record:     HandleRecordAction,
    execute_play:       HandleReplayAction,
    execute_loop:       HandleLoopAction,
    execute_mode:       ToggleExecuteMode,
    execute_clear_last: HandleClearLastAction,
    execute_clear_all:  HandleClearAllAction,
};
for (const [name, fn] of Object.entries(EXECUTE_COMMANDS)) RegisterCommand(name, () => fn());

function ParseNumberList(/** @type {string} */ str, /** @type {number} */ count, /** @type {(s: string) => number} */ parseFn = parseFloat) {
    const parts = str.trim().split(/\s+/);
    return parts.length === count ? parts.map(p => parseFn(p)) : null;
}

function parseAddSpawnArgs(/** @type {string} */ argStr) {
    const start = argStr.indexOf('{'); const end = argStr.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return null;
    const content = argStr.substring(start+1, end).trim();
    const tokens = []; let current = ''; let inQuotes = false;
    for (let i = 0; i < content.length; i++) {
        const ch = content[i];
        if (ch === '"') { inQuotes = !inQuotes; continue; }
        if (!inQuotes && ch === ' ') { if (current.length > 0) { tokens.push(current); current = ''; } continue; }
        current += ch;
    }
    if (current.length > 0) tokens.push(current);
    const result = {};
    for (let i = 0; i < tokens.length; i+=2) {
        const key = tokens[i].toLowerCase(); const value = tokens[i+1];
        if (key && value !== undefined) result[key] = value;
    }
    return result;
}

function HandleAddSpawn(/** @type {string} */ argStr) {
    const parsed = parseAddSpawnArgs(argStr);
    if (!parsed) { PrintToConsole("> Usage: settings --addspawn { label \"...\" id \"...\" origin \"x y z\" angles \"pitch yaw roll\" color \"r g b a\" [idangle \"pitch yaw roll\"] [idcolor \"r g b a\"] }"); return; }
    const { label, id, origin: originStr, angles: anglesStr, color: colorStr } = parsed;
    if (!label || !id || !originStr || !anglesStr || !colorStr) { PrintToConsole("> Missing required fields: label, id, origin, angles, color"); return; }
    const origin = ParseNumberList(originStr, 3);
    const angles = ParseNumberList(anglesStr, 3);
    const color  = ParseNumberList(colorStr, 4, parseInt);
    if (!origin || !angles || !color) { PrintToConsole("> Invalid format for origin (3 floats), angles (3 floats), or color (4 ints)"); return; }
    if ([...origin, ...angles, ...color].some(n => isNaN(n))) { PrintToConsole("> Invalid numeric values."); return; }
    const [x, y, z] = origin;
    const [pitch, yaw, roll] = angles;
    const [r, g, b, a] = color;

    const idAngList   = parsed.idangle ? ParseNumberList(parsed.idangle, 3) : null;
    const idColorList = parsed.idcolor ? ParseNumberList(parsed.idcolor, 4, parseInt) : null;
    const idAng   = (idAngList   && !idAngList.some(n => isNaN(n)))   ? { pitch: idAngList[0], yaw: idAngList[1], roll: idAngList[2] } : null;
    const idColor = (idColorList && !idColorList.some(n => isNaN(n))) ? { r: idColorList[0], g: idColorList[1], b: idColorList[2], a: idColorList[3] } : null;

    const newSpawn = {
        label, id: parseInt(id) || 0,
        pos: { x, y, z }, ang: { pitch, yaw, roll }, color: { r, g, b, a },
        idAng: idAng || { pitch: 0, yaw: 0, roll: 0 },
        idColor: idColor || { r: 255, g: 255, b: 255, a: Math.trunc(a * 0.5) },
    };
    const wasEmpty = currentSpawns.length === 0;
    currentSpawns.push(newSpawn);
    PrintToConsole(`> Added spawn '${label}' with id '${id}'.`);
    if (wasEmpty) RenderSpawnSquares();
    else UpdateSpawnSquare(newSpawn, currentSpawns.length - 1);
}

function PrintSettingsHelp() {
    PrintToConsole(`\n> ══════ SETTINGS ══════`);
    for (const [key, s] of Object.entries(SETTINGS)) PrintToConsole(`> --${key} ${s.value}   (${s.type}) ${s.desc}`);
    PrintToConsole(`> ═══════════════════════`);
    PrintToConsole(`> Usage:    settings --setting value [--setting value ...]`);
    PrintToConsole(`> ═══════════════════════`);
    PrintToConsole(`> Spawns:   settings --addspawn { ... }`);
    PrintToConsole(`>           settings --clearspawns`);
}

function ParseSettingValue(/** @type {string} */ canonical, /** @type {{ type: string, min?: number, max?: number }} */ s, /** @type {string | undefined} */ raw) {
    if (s.type === "bool") {
        if (raw === undefined) return { value: true };
        if (/^(true|1|on|yes)$/i.test(raw)) return { value: true };
        if (/^(false|0|off|no)$/i.test(raw)) return { value: false };
        return { error: `> ✗ --${canonical} expects true/false.` };
    }
    if (raw === undefined) return { error: `> ✗ --${canonical} requires a numeric value.` };
    const n = s.type === "int" ? parseInt(raw, 10) : parseFloat(raw);
    if (isNaN(n)) return { error: `> ✗ --${canonical} expects a number.` };
    if (s.min !== undefined && n < s.min) return { error: `> ✗ --${canonical} must be ≥ ${s.min}.` };
    if (s.max !== undefined && n > s.max) return { error: `> ✗ --${canonical} must be ≤ ${s.max}.` };
    return { value: n };
}

RegisterCommand("settings", (argStr) => {
    if (argStr && argStr.trim().startsWith("--addspawn")) {
        HandleAddSpawn(argStr.trim().substring("--addspawn".length).trim());
        return;
    }
    if (argStr && argStr.trim().startsWith("--clearspawns")) {
        currentSpawns = [];
        PrintToConsole(`> Cleared custom spawns for this map.`);
        RenderSpawnSquares();
        return;
    }
    const pairs = parseSettingsArgs(argStr);
    if (pairs.length === 0) { PrintSettingsHelp(); return; }
    const lookup = {};
    for (const key of Object.keys(SETTINGS)) lookup[key.toLowerCase()] = key;
    for (const { key, raw } of pairs) {
        const canonical = lookup[key.toLowerCase()];
        const s = canonical ? SETTINGS[canonical] : null;
        if (!s) { PrintToConsole(`> ✗ Unknown setting: "${key}".`); continue; }
        const result = ParseSettingValue(canonical, s, raw);
        if (result.error) { PrintToConsole(result.error); continue; }
        s.value = result.value;
        PrintToConsole(`> ✓ ${canonical} = ${result.value}`);
        ApplySettingEffect(canonical, result.value);
    }
});

const UI_COMMANDS = {
    prac_toolbar:       ToggleToolbar,
    prac_settings:      ToggleSettingsMenu,
    menu_left:          () => MoveToolbarSelection(-1),
    menu_right:         () => MoveToolbarSelection(1),
    menu_use:           ActivateToolbarSelection,
    prac_toolbar_focus: ToggleToolbarFocus,
    prac_teleport:      () => { if (TP_STATE.open) CloseTeleportMenu(TP_STATE.reopenToolbar); else OpenTeleportMenu(); },
};
for (const [name, fn] of Object.entries(UI_COMMANDS)) RegisterCommand(name, () => fn());

for (const alias of ["weaponmenu", "wmenu", "prac_weaponmenu"]) RegisterCommand(alias, () => ToggleWeaponMenu());

// ============================================================================
// CONSOLE COMMANDS: SHUTDOWN, CLEANUP AND HELP
// ============================================================================

RegisterCommand("-prac_hud", () => {
    if (TP_STATE.open) CloseTeleportMenu(false);
    CloseLineupAndHistoryMenus();
    CloseToolbar();
    CloseSettingsMenu();
    CloseWeaponMenu();
});

RegisterCommand("-practiceutils", () => {
    if (TP_STATE.open) CloseTeleportMenu(false);
    if (PU_STATE.weaponMenuOpen) CloseWeaponMenu();
    CloseLineupAndHistoryMenus();
    StopLoopPlayback();
    StopBotPlayback();
    StopRecordingBotPlayback();
    StopCountdown();

    if (activeRecordSlot !== -1) {
        activeRecordSlot = -1;
        timingPlaybackGrenades = [];
        recordReopenToolbar = false;
    }

    if (PU_STATE.toolbarOpen) {
        PU_STATE.toolbarOpen = false;
        SetHudClass("pu_toolbar", "Hidden", true);
    }
    if (PU_STATE.settingsOpen) {
        PU_STATE.settingsOpen = false;
        SetHudClass("pu_settings", "Hidden", true);
    }

    lastFoundCount = -1;
    lastProgressTimeSec = -1;
    scanHintKeepAliveCounter = 0;

    if (isScanning) {
        isScanning = false;
        scanQueue = [];
        activeProjectiles = [];
        if (scanPreState) RestoreScanPreState();
    } else {
        scanPreState = null;
    }

    grenadeHistory = [];
    grenadeHistoryTracking.clear();
    pawnThrowInputTracker.clear();

    for (const name of ["#pos_balloon_*", "#spawn_square_*", MASTER_POSVIS_NAME, "LineupScanUI", "LineupEmptyUI"]) Instance.EntFireAtName({ name, input: "kill" });
    for (const name of ["#bridge_*", "#glowproxy_*", "#bullet_and_knife*", "#noblind_balloon_*", BEAM_ANCHOR_NAME, BEAM_HELPER_NAME + "*"]) {
        Instance.EntFireAtName({ name, input: "kill" });
    }
    for (const a of ALL_BOT_ANCHORS) Instance.EntFireAtName({ name: `${a.prefix}_*`, input: "kill" });
    Instance.EntFireAtName({ name: "pu_duck_hint", input: "kill" });
    for (const a of ALL_BOT_ANCHORS) a.anchors.clear();
    ClearFloatingTexts();
    Console.ServerCommand("ent_fire practiceutils kill");
    ResetSpawnSquareState();

    UpdateMenuNav();
});

RegisterCommand("practiceutils", () => {
    PrintToConsole(`\n> ═══════════════════════════════════════`);
    PrintToConsole(`> Available practiceutils commands:`);
    PrintToConsole(`> ═══════════════════════════════════════`);
    const help = [
        ["practiceutils", "Show this help."],
        ["lineup_target [1-6]", "Open target zone editor (optionally preselects zone)."],
        ["lineup_scan", "Open scan setup (yaw/pitch/step). Throw a grenade to begin."],
        ["lineup_abort", "Abort a running scan (console command — use while scanning)."],
        ["lineup_menu", "Open/close the lineup results menu."],
        ["lineup_dump", "Print all found lineups into the console."],
        ["lineup_clear", "Clear all zones and lineup results."],
        ["rethrow_history", "Open/close the grenade rethrow history menu."],
        ["loadpos --pos <n> --player <name>", "Teleport a player to a saved position (use TP menu for interactive selection)."],
        ["spawnsquares [on/off] [keepangle]", "Toggle spawn squares (optional keepAngle)."],
        ["posballoons [on/off] [keepangle]", "Toggle position balloons (optional keepAngle)."],
        ["listspawns", "List spawn points for current map."],
        ["swap [player]", "Swap positions with target (crosshair or name)."],
        ["xray [on/off]", "Toggle global X-Ray glow."],
        ["godmode [on/off]", "Toggle godmode (players/bots are healed after damage)."],
        ["autoregen [on/off]", "Toggle auto-regeneration (sv_regeneration_force_on)."],
        ["banish", "Banish crosshair target (spectator for players, bot_kick for bots)."],
        ["noblind [on/off]", "Prevent flashbangs from blinding (spawns blocking balloons)."],
        ["printpos", "Print your current position/angles."],
        ["savepos", "Save current position/angles (+ duck state + weapon + team)."],
        ["listpos", "List saved positions."],
        ["printplayerpos", "Print positions of all players."],
        ["printflash [on/off]", "Toggle flashbang duration reporting."],
        ["printnade [on/off]", "Toggle grenade flight time reporting."],
        ["printdamage [on/off]", "Toggle damage reporting."],
        ["printspotted [on/off]", "Print a chat message when a player spots an enemy."],
        ["clearpos [index]", "Clear saved position(s). Without index clears all."],
        ["placebots [T/CT]", "Place bots on saved positions."],
        ["bot_duck [name] [0/1]", "Toggle/set bot duck state (crosshair or by name)."],
        ["bot_attack [name] [0/1]", "Toggle/set bot shooting state (crosshair or by name)."],
        ["bot_attack2 [name] [0/1]", "One-shot bot attack2 (crosshair or by name). Pass 0 to clear."],
        ["bot_place2", "Place a bot at crosshair (auto-adds one if none exist)."],
        ["bot_weapon [name] [weapon]", "Give a weapon to a bot (crosshair or by name)."],
        ["kickbots", "Kick all bots."],
        ["tp [source] <target>", "Teleport source to target (default source is you)."],
        ["rethrow [type]", "Rethrow the last grenade (or specific type)."],
        ["execute_record", "Start/stop recording an execute."],
        ["execute_play", "Play the recorded execute."],
        ["execute_loop", "Loop the recorded execute until stopped."],
        ["execute_mode", "Toggle execute mode between UTIL and BOT."],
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
        ["weaponmenu / wmenu", "Open/close the weapon/buy menu."],
    ];
    for (const [cmd, desc] of help) PrintToConsole(`> ${cmd.padEnd(34)} ${desc}`);
    PrintToConsole(`> ═══════════════════════════════════════`);
});

// ============================================================================
// MAIN LOOP AND GAME EVENTS
// ============================================================================

Instance.SetThink(() => {
    runSchedulerTick();
    const pawn = GetHostPawn();
    const now = Instance.GetGameTime();

    UpdateCountdown(now);

    if (isScanning) {
        activeReplayTime = null;
        updatePlayerStateHistory(pawn);
        processGrenades(pawn, now);
        dispatchMenuInput(pawn);
        drawTargetZone(pawn);
        processScanPhysics(now);
        UpdateScanProgressPanel();
        Instance.SetNextThink(Instance.GetGameTime());
        return;
    }

    UpdateExecuteState(pawn, now);
    updatePlayerStateHistory(pawn);
    UpdateAutosaveState(pawn);
    UpdateAllPawnThrowInputs();
    UpdateFloatingTexts();
    UpdateGrenadeHistoryTracking();

    if (isWaitingForReference) TrackAndCatchReferenceThrow(pawn);

    processGrenades(pawn, now);
    updateFlashbangTracking();
    UpdateSpottedDetection(now);
    dispatchMenuInput(pawn);
    pruneDeadEntities(now);
    drawTargetZone(pawn);
    drawLineupOverlay();
    drawGrenadeHistoryTrail();
    processScanPhysics(now);

    ProcessSpawnSquareInteractions();
    ProcessSpawnSquareQueue();
    ProcessBotWeaponEquip();

    SyncCvarsFromEngine();

    if (PU_STATE.weaponMenuOpen) {
        if (now - lastWeaponMenuRefresh >= 0.5) {
            lastWeaponMenuRefresh = now;
            RefreshWeaponMenuState();
        }
    }

    TickSettingsSync();
    UpdateHudMessages();

    Instance.SetNextThink(Instance.GetGameTime());
});

Instance.OnActivate(() => {
    const mapName = Instance.GetMapName();

    try {
        Instance.Precache({
            resources: ["models/props/de_overpass/balloon.vmdl", ...GetCustomSoundResources()],
            entities: Object.keys(KNIFE_SUBCLASSES),
        });
    } catch (e) {
        Console.Log(`> Precache skipped: ${e}`);
    }

    worldEntity = Instance.FindEntityByClass("worldent");
    UpdateAllGlows(true);
    Console.ServerCommand(`ent_create filter_damage_type { targetname "bullet_and_knife" damagetype 6 }`);
    Console.ServerCommand(`ent_create prop_dynamic { targetname "${MASTER_POSVIS_NAME}" model "models/props/de_nuke/hr_nuke/metal_pipe_001/metal_pipe_001c_valve_handle_low.vmdl" disableshadows 1 modelscale 5 solid 0 rendercolor "255 0 0" glowstate 3 glowcolor "255 0 0" StartDisabled 1 }`);
    Console.ServerCommand(`ent_create env_beam { targetname "${BEAM_ANCHOR_NAME}" origin "0 0 0" rendercolor "255 0 0" renderamt 0 BoltWidth 1 life 0 texture "materials/effects/yellowflare.vmat" spawnflags 1 }`);
    [[0, -SQUARE_SIZE], [-SQUARE_SIZE, 0], [0, SQUARE_SIZE], [SQUARE_SIZE, 0]].forEach(([x, y], i) => {
        Console.ServerCommand(`ent_create info_target {targetname "${BEAM_HELPER_NAME}_${i}" origin "${x} ${y} 0" };`);
    });

    Console.ServerCommand(`ent_create env_hudhint { targetname "pu_duck_hint" message "Press [Duck]" }`);

    ApplyAutoregen(SETTINGS.autoregen.value);
    ApplyPipPreview(SETTINGS.pip_preview.value);
    ApplyGrenadeTrails(SETTINGS.grenade_trails.value);
    ApplyBotMimic(SETTINGS.bot_mimic.value);

    EnsureHudLayout();
    waitForTicks(5).then(() => {
        UpdateSettingsLayout();
        UpdateDynamicToolbarStates();
        for (const ctrl of GetValidPlayers()) if (IsValidEnt(ctrl)) ShowWelcomeText(ctrl.GetPlayerSlot());
    });

    menuNavActive = false;
    Console.ServerCommand("-menu_nav");

    currentSpawns = [];
    Console.ServerCommand(`OnActivateCallback; execifexists practiceutils/maps/${mapName}.cfg; execifexists practiceutils/settings.cfg`);
    RenderSpawnSquares();
});

Instance.OnGrenadeThrow(({ projectile }) => {
    if (isScanning) return;
    if (Instance.GetGameTime() < scriptGrenadeSuppressUntil) return;
    const thrower = projectile.GetThrower();
    if (!thrower) return;
    const type = projectile.GetGrenadeType();
    const typeStr = GetGrenadeTypeString(type);

    const nadeData = {
        type: type,
        position: projectile.GetAbsOrigin(),
        angles: projectile.GetAbsAngles(),
        velocity: projectile.GetAbsVelocity(),
        angularVelocity: projectile.GetAbsAngularVelocity(),
    };
    const hostPawn = GetHostPawn();
    if (thrower === hostPawn) {
        lastGrenades[typeStr] = nadeData;
        lastGrenades["last"]  = nadeData;
    }
    if (activeRecordSlot !== -1) {
        const rec = executeRecordings[activeRecordSlot];
        if (rec) {
            rec.grenades.push({ time: Instance.GetGameTime() - recordStartTime, ...nadeData });
        }
    }

    AddGrenadeToHistory(projectile, thrower);
});

Instance.OnGunFire(({ weapon }) => {
    if (activeRecordSlot === -1) return;
    const rec = executeRecordings[activeRecordSlot];
    if (!rec) return;
    const owner = weapon ? weapon.GetOwner() : null;
    const hostPawn = GetHostPawn();
    if (!owner || !hostPawn || owner !== hostPawn) return;
    // GetWeaponDataName also reports knife/weapon subclasses correctly
    const name = GetWeaponDataName(weapon);
    if (!name) return;
    if (!Array.isArray(rec.shots)) rec.shots = [];
    rec.shots.push({ time: Instance.GetGameTime() - recordStartTime, weapon: name });
});

Instance.OnPlayerActivate((event) => { if (event && event.player) ShowWelcomeText(event.player.GetPlayerSlot()); });

Instance.OnPlayerReset((event) => {
    if (!event || !event.player || !event.player.IsValid()) return;
    const controller = event.player.GetPlayerController();
    if (!IsValidEnt(controller)) return;
    const slot = controller.GetPlayerSlot();
    ClearBotStatesForSlot(slot);
    waitForTicks(3).then(() => {
        if (controller.IsValid()) UpdatePawnGlow(controller, true);
    });
});

Instance.OnPlayerDisconnect((event) => {
    const slot = event?.playerSlot;
    if (slot !== undefined) {
        ClearBotStatesForSlot(slot);
        ClearSpottedForSlot(slot);
        pawnThrowInputTracker.delete(slot);
    }
    if (slot !== undefined) {
        const controller = Instance.GetPlayerController(slot);
        if (controller) {
            const { uniqueId, bridgeName, proxyName } = GetGlowIds(controller);
            delete createdGlowProxies[uniqueId];
            Instance.EntFireAtName({ name: bridgeName, input: "kill" });
            Instance.EntFireAtName({ name: proxyName, input: "kill" });
        }
    }
});

Instance.OnPlayerDamage(({ player, damage, inflictor, weapon, hitGroup }) => {
    if (!player) return;
    if (SETTINGS.godmode.value) player.SetHealth(100);

    if (SETTINGS.floating_damage_text.value) {
        const pos = player.GetAbsOrigin();
        const isDucking = IsPawnDucking(player);
        SpawnFloatingDamageText(pos, damage, isDucking);
    }

    if (!SETTINGS.print_damage.value) return;

    const dmgAmount  = Math.floor(damage);
    const targetName = player.GetPlayerController().GetPlayerName();
    const weaponIcon = getWeaponIconClass(weapon, inflictor);
    const hitGroupName = (hitGroup != -1 && CSHitGroup[hitGroup]) ? CSHitGroup[hitGroup] : "";

    const parts = [
        [`${targetName}`, "Grey"],
        [" received ", "Default"],
        [dmgAmount + " ", "Red"],
        ["damage: ", "Default"],
        [null, null, weaponIcon],
        [hitGroupName ? `(${hitGroupName})` : "", "Olive"],
    ];

    if (weaponIcon === "IconInferno") {
        AddHudMessage(parts, "damage", { key: `fire|${targetName}`, accum: 2 });
    } else {
        AddHudMessage(parts, "damage");
    }
});

Instance.SetNextThink(Instance.GetGameTime());