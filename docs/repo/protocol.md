# Protocol v6 — server ↔ client wire contract

The bridge speaks a **JSON, serde-shaped** protocol over a single WebSocket. It
mirrors the `riichi_mahjong_rs` Rust server so the vendored WASM client in
`server/public/` works unchanged.

| | |
| --- | --- |
| Transport | WebSocket, path `/ws`, default `ws://127.0.0.1:24141/ws` (`PORT` env) |
| Encoding | UTF-8 JSON, one message per frame |
| Version | `PROTOCOL_VERSION = 6` (`server/protocol.js`) |
| Reference impl | `server/protocol.js` (encode/decode) |
| Type mirror | `web-client/src/net/protocol-types.ts` (authoritative TS types) |
| Round-trip test | `server/test/bridge.test.js` (mock client, full match to `GameOver`) |

> This contract was previously undocumented — `server/README.md` said only
> "protocol v6 serde". If you change a payload, update **both**
> `server/protocol.js` and `protocol-types.ts`.

---

## 1. Envelope convention

Rust serde's externally-tagged enum representation, three shapes:

| Shape | Encoding | Example |
| --- | --- | --- |
| Unit variant | bare string | `"Pass"` |
| Newtype variant | `{ Variant: value }` | `{"Dora":"RedDora"}` |
| Struct variant | `{ Variant: { …fields } }` | `{"TileDrawn":{"tile":{…}}}` |

Every message is exactly one of these objects at the top level. Game events are
nested one level deeper inside `{ "Event": { … } }`.

Field naming is **snake_case**, matching serde. Tile representation is described in §2.

---

## 2. Tile codec

```jsonc
{ "index": 0..33, "red_dora": false }
```

`index` is the **kind**, not the physical tile. Layout:

| Range | Suit |
| --- | --- |
| `0..8` | man (`1m`..`9m`) |
| `9..17` | pin (`1p`..`9p`) |
| `18..26` | sou (`1s`..`9s`) |
| `27..33` | honours (`1z` East .. `7z` Red) |

Red (aka) dora are **not separate indices**. They are `{ index: <index of 5>, red_dora: true }`,
so `0m` == `{index:4, red_dora:true}`, `0p` == `{index:13, …}`, `0s` == `{index:22, …}`.
Honours have no red variant.

Internally the engine uses string codes (`"5m"`, `"0p"`, `"1z"`). Conversion:

```
sakiToTile("0p")   -> { index: 13, red_dora: true }
tileToSaki({13,true}) -> "0p"
```

Client-side equivalents live in `web-client/src/tiles/tile-utils.ts`
(`tileToFace`, `faceToTile`). Note the engine's own 37-kind normalisation
(`engine/tiles.js`) is a *different, internal* model — do not leak it onto the wire.

---

## 3. Handshake

```
client -> {"Hello":{"display_name":"tungv","protocol_version":6}}
server -> {"Welcome":{"session_token":"tok_…","protocol_version":6}}
```

`Hello` is validated in `server/index.js` before a `Welcome` is sent. An explicit
`protocol_version` that is not `PROTOCOL_VERSION` (6) is rejected with
`Error { code: 'VersionMismatch', message: ... }` and no `Welcome` is sent; the check
is `!==`, so only the numeric version 6 passes. `protocol_version` is optional —
omitting it (or sending `null`) is accepted, per the protocol. `session_token` is
generated per-connection and is not used for reconnection: the server has no session
resume (KI-26 in [`known-issues.md`](known-issues.md#ki-26)).

---

## 4. Client → server

```ts
type ClientMessage =
  | { Hello: { display_name: string; protocol_version?: number } }
  | { CreateRoom: { length: 'Hanchan'; rules: Record<string, unknown> } }
  | { JoinRoom: { code: string } }
  | 'LeaveRoom'
  | { SetCpuConfigs: { cpu_configs: Array<{ level: string; personality: string }> } }
  | { SetPowers: { power_seats: string[] } }
  | { SelectPowerTier: { tier: number } }
  | { UsePower: { tile?: string | ProtocolTile; target?: number } }
  | { StartGame: Record<string, unknown> }
  | { Action: ClientAction }
  | 'ReadyNextRound'
  | 'ReturnToLobby';
```

### Actions (always wrapped in `{ "Action": … }`)

```ts
type ClientAction =
  | { Discard: { tile: ProtocolTile } }
  | { Riichi: { tile: ProtocolTile } }
  | { Tsumo } | { Ron } | 'Pass'
  | { Chi: { tiles: ProtocolTile[] } }
  | { Pon: { tiles: ProtocolTile[] } }
  | { Kan: { tile_index: number } }
  | { NineTerminals: { declare: boolean } }
  | { SelectPowerTier: { tier: number } };
```

`SelectPowerTier` is special-cased at the top level in `server/index.js`: it is
routed to the room even inside an `Action`, before `submitAction`.

`UsePower` is the top-level one-shot activation channel for normal-type powers
(Kuro Matsumi's Dora Send and Myeonghwa Choe's Windsong). For Kuro, `tile` is a
saki tile string (`"0m"`, `"5p"`, …) or a protocol tile object and `target` is an
opponent seat index 0–3. For activation-only powers such as Myeonghwa, send
`{ UsePower: {} }` (a payload with `target` but no `tile` is still rejected).
The server replies with `Error { code: 'InvalidAction', message: <reason> }`
when the power is disabled/used, the target is invalid or reserved, no live
copy of that dora exists, or the round is between hands; success broadcasts
`PowerActivated` (`event_type: 'DORA_SEND'` or `'WINDSONG'`).

### Room rules and seat constraints

Enforced in `server/index.js`; violations return `{ Error: { code, message } }`:

| Condition | `code` |
| --- | --- |
| `CreateRoom`/`JoinRoom` while already in a room | `RoomFull` |
| `JoinRoom` for an unknown code, or a finished room | `RoomNotFound` |
| `JoinRoom` into a room with a game in progress, or no free seat | `RoomFull` |
| Any message requiring a room when not in one | `NotInRoom` |
| `Action` with no game running | `InvalidAction` |
| Unrecognised top-level message | `InvalidMessage` |

`CreateRoom.length` must be `'Hanchan'` (the server default); `'EastOnly'` is rejected with `InvalidRules`.

`SetPowers` must arrive **before** `StartGame` — the roster is assigned at game
creation. `power_seats` is a 4-element array of roster keys
(`saki`, `saki-normal`, `koromo`, `koromo-normal`, `hisa`, `yuuki`, `yuuki-normal`, `mako`, `nodoka`, `yuu`, `kuro`, `takami`, `myeonghwa`, `suzu`, `none`),
positionally mapped to seats 0–3. The accepted set is the `ROSTERS` registry in
`server/rosters.js` plus `none` (a blank or missing entry also means `none`); an unknown
key is replaced with `none` and reported with `InvalidPower`. The room pre-fills it with
`['saki','nodoka','koromo','yuuki']` unless `SAKI_POWER_SEATS` overrides it.

---

## 5. Server → client

```ts
type ServerMessage =
  | { Welcome: { session_token: string; protocol_version: number } }
  | { RoomState: RoomStatePayload }
  | { Event: ServerEvent }
  | { GameOver: { final_scores: number[] } }
  | { Error: { code: string; message: string } }
  | { TurnTimer: { seconds: number; extra_seconds?: number } };
```

### Events (always wrapped in `{ "Event": { … } }`)

| Event | Payload highlights |
| --- | --- |
| `GameStarted` | `seat_wind`, `hand` (your 13), `scores`, `round_wind`, `dora_indicators`, `round_number`, `total_rounds`, `honba`, `riichi_sticks`, `three_player`, `nuki_dora` |
| `TileDrawn` | `tile`, `remaining_tiles`, `can_tsumo`, `can_riichi`, `is_furiten`, `furiten_reason?` |
| `OtherPlayerDrew` | `player`, `remaining_tiles` |
| `TileDiscarded` | `player`, `tile`, `is_tsumogiri?`, `hand_index?` |
| `CallAvailable` | `tile`, `discarder`, `calls`: strings such as `'Ron'`/`'Daiminkan'` and shaped options `{Pon:{options:ProtocolTile[][]}}`, `{Chi:{options:ProtocolTile[][]}}` |
| `PlayerCalled` | `player`, `call_type`, `called_tile`, `tiles`, `from_player?` |
| `DoraIndicatorsUpdated` | `dora_indicators` (after a kan) |
| `PlayerRiichi` | `player`, `scores`, `riichi_sticks` |
| `HandUpdated` | `hand` |
| `RoundWon` | `winner`, `loser?`, `winning_tile`, `scores`, `yaku_list`, `han`, `fu`, `score_points`, `rank?`, `uradora_indicators?`, `riichi_sticks?`, `honba?`, `honba_points?`, `player_hands?` |
| `RoundDraw` | `scores`, `reason`, `tenpai?`, `riichi_sticks?`, `declarer?` |

`TileDrawn.is_furiten` is true for both discard furiten (any current
winning-shape wait in own discards or called discards) and temporary/passed-ron
furiten (permanent while in riichi). Server-emitted `TileDrawn` also carries the
optional additive field `furiten_reason`: `'discard'`, `'temp'` or `null`
(`'temp'` wins when both apply). It is not a new event variant; producers that
omit it leave the key absent. The reason is computed at draw time from the
13-tile concealed hand.

`CallAvailable.Chi.options` lists each legal chi as a pair of actual hand
`ProtocolTile`s. A red five is `{index: 4, red_dora: true}` and a normal five
is `{index: 4, red_dora: false}`, so a hand holding both gets two distinct
options for the same sequence. `Action.Chi.tiles` must echo one offered pair
in `ProtocolTile` form; the server matches the physical red/plain tile, not
just its rank. `CallAvailable.Pon.options` is likewise an array of physical
hand-tile pairs.
| `SuperpowerIndicator` | **Saki extension** — see below |
| `PowerActivated` | **Saki extension** — `player`, `power`, `tier?`, `event_type?` |

`SuperpowerIndicator` and `PowerActivated` are **not part of upstream protocol v6** —
they are Saki additions that let the stock WASM client ignore them gracefully.

### Saki's power extensions

```ts
interface SuperpowerIndicatorEvent {
  seat: number;
  power: string;
  active: boolean;
  type?: 'flow' | 'normal';        // power economy class
  gauge?: number | null;           // 0..100 percentage of the 0..150 Flow gauge, or null for normal-type
  description?: string;
  armed_tier?: number;             // 0 = unarmed
  available_tiers?: Array<{
    tier: number; name: string; cost: number;
    canAfford: boolean; canActivate: boolean;
  }>;
  status?: string;                 // roster HUD status line
  activation_available?: boolean;  // normal-type one-shot power ready (Kuro / Myeonghwa)
}
```

Two power types, distinguished by `type` (`docs/references/abilities.md` has the full rules):

- **`flow`** — Gauge economy. The raw Flow gauge runs `0..150`; tier costs are raw Flow
  (`25 / 50 / 100 / 150`), and `description` shows the raw value (e.g. `Flow: 50 / 150`).
  The wire `gauge` field is an integer **percentage 0..100**: `server/table-powers.js`
  sends `round(flow / 150 * 100)` (so Flow 50 shows as `gauge: 33`). The client treats
  it as a percentage (`web-client/src/components/power-badge.ts` clamps it to 0..100
  and compares tiers via `gauge >= round(cost / 150 * 100)`); it is not raw Flow.
- **`normal`** — passive. No gauge, no tiers. **`gauge` is `null`** and the
  client renders a dashed `PASSIVE` pill instead of a meter
  (`web-client/src/components/power-badge.ts`). Roster-specific feedback rides in
  `description` (`getHudAdvice`) and `status` (`getStatus`): for example Suzu Ueshige
  (`power: 'suzu'`) reports `Inactive — N/30,000 opponent points` while dormant and
  switches to `Active — 6-9 Surge` (or her current Junchan/Chanta mode) once her passive
  awakens. A normal power may therefore start with `active: false` and flip to `true`
  without any `PowerActivated` event.

Getting this wrong is the easiest client bug to make: `gauge: null` vs `gauge: 0` are
different states, and `armed_tier: 0` means *no tier armed*, not *tier zero*.

### Yaku encoding

`RoundWon.yaku_list` is a `yaku`/`han` pair array, and the two elements use
different shapes depending on whether the entry is a yaku or a dora:

```ts
yaku_list: Array<
  { name: string; han: number }                  // yaku
  | [{ Yaku?: string; Dora?: string }, number]   // dora
>;
```

`server/yaku-map.js` translates Japanese yaku names from the `riichi` npm package into
the protocol's `Kind` enum and `DoraLabel`. Round and wind names are strings
(`'East' | 'South' | 'West' | 'North'`), see `seatWind()` in `server/protocol.js`.

---

## 6. Round lifecycle (happy path)

```
Hello          -> Welcome
CreateRoom     -> RoomState
SetCpuConfigs  -> RoomState
SetPowers      -> RoomState
StartGame      -> Event(GameStarted)
                  Event(TileDrawn)            x N, per turn
                  Event(SuperpowerIndicator)  when power state changes
                  Event(PowerActivated)       on activation
                  Event(TileDiscarded)
                  Event(CallAvailable)        when a call window opens
   <- Action(Discard|Riichi|Chi|Pon|Kan|Tsumo|Ron|Pass|NineTerminals|SelectPowerTier)
                  Event(PlayerCalled) / Event(PlayerRiichi)
                  Event(DoraIndicatorsUpdated) after a kan
                  Event(RoundWon) | Event(RoundDraw)
ReadyNextRound -> Event(GameStarted) ... or GameOver
ReturnToLobby  -> RoomState
```

CPU seats are driven internally with a `BOT_DELAY_MS` pacing timer; the human seat
blocks on `Action`.

---

## 7. Server capabilities

The server plays **full hanchan (8 rounds, East + South), 1 human + 3 CPU** and deliberately omits
pao, sanma, reconnection, and oka/uma. See `server/README.md` §"Excluded features"
and the rules table in the root README.

`TurnTimer` is sent to the acting human when a turn opens, carrying that seat's
base character clock (`getTurnClock`, default 5 s) and `extra_seconds: 20`, the
extra time bank for the entire hand. The client counts down the per-turn base
clock first, then draws from the round bank second-by-second; the bank persists
across turns in that hand and resets on the next `GameStarted`. Once both reach
zero on the player's own turn the client auto-discards. There is no server-side
timeout, so enforcement is advisory.

---

## 8. Changing the protocol

1. Edit the encoder/decoder in `server/protocol.js`.
2. Mirror the change in `web-client/src/net/protocol-types.ts`.
3. Extend `server/test/bridge.test.js` — it drives a real match and will catch
   payload drift.
4. If you change a Saki extension (`SuperpowerIndicator`, `PowerActivated`), note that
   the vendored WASM client in `server/public/` must keep tolerating its absence.
