#!/usr/bin/env python3
"""Check a production sheet and render it to a Standard MIDI File.

A production sheet is a Markdown file that carries fenced ```pattern```,
```arrangement``` and ```automation``` blocks in the notation described in references/notation.md.
No third-party dependency: the MIDI writer is a few dozen lines.

Usage:
  python sheet_tool.py check  SHEET.md
  python sheet_tool.py render SHEET.md --out SONG.mid [--tempo 120]

Meters: a section (`section B 25-48 meter=6/8 : ...`) or a pattern (`meter=6/8`) may declare a
meter other than 4/4; bars, grids and bar.beat positions then count in that meter.

`check` exits 1 on structural errors (wrong step counts, unknown pattern in a
section, unparsable token, an automation out of range, out of order, past the end of
the arrangement or aimed at a missing part). Out-of-key notes and contour remarks are reported
as warnings, because they may be deliberate, but each one must be a decision.
"""
from __future__ import annotations

import argparse
import re
import struct
import sys
from dataclasses import dataclass, field

PPQ = 480
MAX_BAR = 9999  # a bar number beyond this is a typo; the timeline walks bar by bar
NOTE_PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
ACC = {"#": 1, "♯": 1, "b": -1, "♭": -1, "": 0}
SCALES = {
    "major": [0, 2, 4, 5, 7, 9, 11], "ionian": [0, 2, 4, 5, 7, 9, 11],
    "minor": [0, 2, 3, 5, 7, 8, 10], "aeolian": [0, 2, 3, 5, 7, 8, 10],
    "dorian": [0, 2, 3, 5, 7, 9, 10], "phrygian": [0, 1, 3, 5, 7, 8, 10],
    "lydian": [0, 2, 4, 6, 7, 9, 11], "mixolydian": [0, 2, 4, 5, 7, 9, 10],
    "locrian": [0, 1, 3, 5, 6, 8, 10],
    "harmonic minor": [0, 2, 3, 5, 7, 8, 11], "melodic minor": [0, 2, 3, 5, 7, 9, 11],
    "minor pentatonic": [0, 3, 5, 7, 10], "major pentatonic": [0, 2, 4, 7, 9],
    "blues": [0, 3, 5, 6, 7, 10], "whole tone": [0, 2, 4, 6, 8, 10],
    "chromatic": list(range(12)),
}
DRUM_NOTES = {
    "kick": 36, "bd": 36, "kick2": 35, "rim": 37, "rimshot": 37, "snare": 38, "sd": 38,
    "clap": 39, "snare2": 40, "ltom": 45, "lowtom": 45, "mtom": 47, "midtom": 47,
    "htom": 50, "hightom": 50, "chat": 42, "closedhat": 42, "hh": 42, "hihat": 42,
    "phat": 44, "pedalhat": 44, "ohat": 46, "openhat": 46, "crash": 49, "ride": 51,
    "ridebell": 53, "tamb": 54, "tambourine": 54, "cowbell": 56, "shaker": 70,
    "clave": 75, "perc": 76, "perc2": 77, "conga": 63, "bongo": 60, "noise": 81,
}
VEL = {"x": 100, "X": 127, "o": 60}
# Parameter names an automation block may use instead of cc=<n> (General MIDI controller numbers).
CC_NAMES = {
    "modulation": 1, "breath": 2, "volume": 7, "balance": 8, "pan": 10, "expression": 11,
    "resonance": 71, "release": 72, "attack": 73, "cutoff": 74, "decay": 75,
    "reverb": 91, "chorus": 93, "delay": 94,
}
CURVES = ("step", "linear", "ease-in", "ease-out", "smooth")

TOKEN_RE = re.compile(r"^([A-G])([#♯b♭]?)(-?\d)?$")


@dataclass(frozen=True)
class Meter:
    num: int = 4
    den: int = 4

    @property
    def unit(self) -> float:
        """Length of one beat (the denominator's note value), in quarter notes."""
        return 4.0 / self.den

    @property
    def bar_beats(self) -> float:
        """Length of one bar, in quarter notes."""
        return self.num * self.unit

    @property
    def sixteenths(self) -> int:
        """Sixteenths per beat."""
        return 16 // self.den

    @property
    def grid(self) -> int:
        """Default number of steps per bar: one per sixteenth."""
        return self.num * self.sixteenths

    def __str__(self) -> str:
        return f"{self.num}/{self.den}"


def parse_meter(text: str) -> Meter | None:
    m = re.fullmatch(r"\s*(\d+)\s*/\s*(\d+)\s*", text)
    if not m:
        return None
    num, den = int(m.group(1)), int(m.group(2))
    if not 1 <= num <= 32 or den not in (2, 4, 8, 16):
        return None
    return Meter(num, den)


class Timeline:
    """Maps bars to quarter-note offsets, bar by bar, in the meter of the section that holds each bar."""

    def __init__(self, sections=(), default: Meter = Meter()):
        self.default = default
        self.by_bar: dict[int, Meter] = {}
        for s in sections:
            for b in range(s.start_bar, s.end_bar + 1):
                self.by_bar.setdefault(b, s.meter)
        self.starts = [0.0]

    def meter(self, bar: int) -> Meter:
        return self.by_bar.get(bar, self.default)

    def start(self, bar: int) -> float:
        while len(self.starts) < bar:
            self.starts.append(self.starts[-1] + self.meter(len(self.starts)).bar_beats)
        return self.starts[bar - 1]

    def locate(self, offset: float) -> tuple[int, float]:
        """(bar, beat) of an offset, both counted from 1."""
        bar = 1
        while self.start(bar + 1) <= offset + 1e-9:
            bar += 1
        return bar, (offset - self.start(bar)) / self.meter(bar).unit + 1


@dataclass
class Note:
    start: float  # in beats from pattern start
    dur: float    # in beats
    pitch: int
    vel: int


@dataclass
class Pattern:
    kind: str
    name: str
    bars: int
    grid: int
    params: dict
    notes: list = field(default_factory=list)
    errors: list = field(default_factory=list)
    warnings: list = field(default_factory=list)
    line_no: int = 0
    meter: Meter = Meter()

    @property
    def beats(self) -> float:
        return self.bars * self.meter.bar_beats


@dataclass
class Automation:
    name: str
    part: str
    cc: int | None
    param: str
    curve: str
    points: list = field(default_factory=list)  # (beat offset from bar 1, value 0-127, curve of the segment to the next point)
    errors: list = field(default_factory=list)
    line_no: int = 0


@dataclass
class Part:
    name: str
    start: float | None = None   # absolute beat offset (0 = bar 1 beat 1), inclusive
    end: float | None = None     # absolute beat offset, exclusive
    mutes: list = field(default_factory=list)  # (start_beat, end_beat) windows to silence
    raw: str = ""
    specs: list = field(default_factory=list)  # (key, text) as written, resolved once every section's meter is known


@dataclass
class Section:
    name: str
    start_bar: int
    end_bar: int
    parts: list
    meter: Meter = Meter()

    @property
    def patterns(self):
        return [p.name for p in self.parts]


def parse_position(text: str):
    """'65' -> (65, 1, 1, 0); '65.2' -> (65, 2, 1, 1); '64.4.3' -> (64, 4, 3, 2): bar, beat, sixteenth, dots written."""
    m = re.match(r"^\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?\s*$", text)
    if not m:
        return None
    return (int(m.group(1)), int(m.group(2) or 1), int(m.group(3) or 1), text.count("."))


def resolve_position(pos, tl: Timeline) -> float | None:
    """Beats from bar 1 beat 1, counting each bar in its own meter; None when the beat or sixteenth does not exist there."""
    if pos is None:
        return None
    bar, beat, six, _ = pos
    if not 1 <= bar <= MAX_BAR:
        return None
    m = tl.meter(bar)
    if not (1 <= beat <= m.num and 1 <= six <= m.sixteenths):
        return None
    return tl.start(bar) + (beat - 1) * m.unit + (six - 1) * 0.25


def span_end(pos, start: float, tl: Timeline) -> float:
    """A bare bar number spans the whole bar; bar.beat spans one beat; bar.beat.sixteenth one sixteenth."""
    dots = pos[3]
    m = tl.meter(pos[0])
    return start + (m.bar_beats if dots == 0 else m.unit if dots == 1 else 0.25)


def parse_part(text: str, errors: list, where: str) -> Part:
    m = re.match(r"^\s*([^\[]+?)\s*(?:\[(.*)\])?\s*$", text)
    name, opts = m.group(1), (m.group(2) or "")
    part = Part(name=name, raw=text.strip())
    pattern = r"(from|to|mute)\s*=\s*([^\s,;\]]+(?:\s*,\s*(?!(?:from|to|mute)\s*=)[^\s,;\]]+)*)"
    part.specs = re.findall(pattern, opts)
    leftover = re.sub(pattern, "", opts).strip(" ,;")
    if leftover:
        errors.append(f"{where}: unknown option {leftover!r} in [{opts}] (known: from=, to=, mute=)")
    return part


def resolve_part(part: Part, tl: Timeline, errors: list, where: str):
    """Turn the window options as written into absolute beats, now that every section's meter is known."""
    for key, val in part.specs:
        if key == "mute":
            for item in [x.strip() for x in val.split(",")]:
                a, _, b = item.partition("-")
                pa, pb = parse_position(a), parse_position(b) if b else None
                sa = resolve_position(pa, tl)
                sb = None
                if sa is not None:
                    if b:
                        sb0 = resolve_position(pb, tl)
                        sb = span_end(pb, sb0, tl) if sb0 is not None else None
                    else:
                        sb = span_end(pa, sa, tl)
                if sa is None or sb is None:
                    errors.append(f"{where}: bad mute {item!r} (use mute=27 or mute=10-11 or mute=12.4)"); continue
                part.mutes.append((sa, sb))
        else:
            pos = resolve_position(parse_position(val), tl)
            if pos is None:
                errors.append(f"{where}: bad position {val!r} for {key}= (use bar, bar.beat or bar.beat.sixteenth)"); continue
            if key == "from":
                part.start = pos
            else:
                part.end = pos


def parse_params(s: str) -> dict:
    out = {}
    for m in re.finditer(r'(\w+)=("([^"]*)"|\S+)', s):
        out[m.group(1)] = m.group(3) if m.group(3) is not None else m.group(2)
    return out


def pitch_of(token: str, default_octave: int) -> int | None:
    m = TOKEN_RE.match(token)
    if not m:
        return None
    letter, acc, octv = m.groups()
    octave = int(octv) if octv is not None else default_octave
    return 12 * (octave + 1) + NOTE_PC[letter] + ACC[acc]


def parse_key(key: str | None):
    """'E minor' -> (4, [0,2,3,...]) or None."""
    if not key:
        return None
    m = re.match(r"^\s*([A-G])([#♯b♭]?)\s+(.+?)\s*$", key)
    if not m or m.group(3).lower() not in SCALES:
        return None
    root = (NOTE_PC[m.group(1)] + ACC[m.group(2)]) % 12
    return root, SCALES[m.group(3).lower()]


def parse_drums(p: Pattern, body: list[str]):
    steps = p.bars * p.grid
    beat_len = p.meter.bar_beats / p.grid
    for ln in body:
        if not ln.strip() or ln.strip().startswith("#"):
            continue
        if "|" not in ln:
            p.errors.append(f"drum line without '|': {ln.strip()!r}")
            continue
        name, rest = ln.split("|", 1)
        name = name.strip()
        midi = None
        if "=" in name:
            name, num = [x.strip() for x in name.split("=", 1)]
            if num.isdigit():
                midi = int(num)
        key = re.sub(r"[^a-z0-9]", "", name.lower())
        if midi is None:
            midi = DRUM_NOTES.get(key)
        if midi is None:
            p.warnings.append(f"unknown drum lane {name!r}: mapped to 37 (add '=NN' to set a MIDI note)")
            midi = 37
        cells = re.sub(r"[\s|]", "", rest)
        if len(cells) != steps:
            p.errors.append(f"lane {name!r}: {len(cells)} steps, expected {steps} (bars={p.bars} x grid={p.grid})")
            continue
        for i, c in enumerate(cells):
            if c in VEL:
                p.notes.append(Note(i * beat_len, beat_len * 0.5, midi, VEL[c]))
            elif c not in ".-":
                p.errors.append(f"lane {name!r}: unknown step character {c!r}")
                break


def parse_notes(p: Pattern, body: list[str]):
    steps = p.bars * p.grid
    beat_len = p.meter.bar_beats / p.grid
    default_octave = int(p.params.get("octave", 4))
    default_vel = int(p.params.get("vel", 100))
    tokens = []
    for ln in body:
        if ln.strip().startswith("#"):
            continue
        tokens += [t for t in ln.replace("|", " ").split() if t]
    if len(tokens) != steps:
        p.errors.append(f"{len(tokens)} tokens, expected {steps} (bars={p.bars} x grid={p.grid})")
        return
    open_notes: list[Note] = []
    for i, tok in enumerate(tokens):
        if tok == "-":
            for n in open_notes:
                n.dur += beat_len
            continue
        open_notes = []
        if tok == ".":
            continue
        vel = default_vel
        if "@" in tok:
            tok, v = tok.split("@", 1)
            if not v.isdigit():
                p.errors.append(f"bad velocity in token {tok!r}@{v}")
                return
            vel = int(v)
        for part in tok.split("+"):
            pitch = pitch_of(part, default_octave)
            if pitch is None:
                p.errors.append(f"unparsable note token {part!r} at step {i + 1}")
                return
            n = Note(i * beat_len, beat_len, pitch, vel)
            p.notes.append(n)
            open_notes.append(n)


def parse_automation(a: Automation, body: list[str], tl: Timeline):
    """Points are 'bar.beat value [curve]' items, separated by commas, semicolons or line breaks."""
    items = []
    for ln in body:
        if ln.strip().startswith("#"):
            continue
        items += [x.strip() for x in re.split(r"[,;]", ln) if x.strip()]
    if not items:
        a.errors.append("no points (expected e.g. 1.1 20, 17.1 100)")
    for item in items:
        f = item.split()
        if len(f) not in (2, 3):
            a.errors.append(f"cannot parse point {item!r} (expected: <bar.beat> <value 0-127> [curve])")
            continue
        pos = resolve_position(parse_position(f[0]), tl)
        if pos is None:
            a.errors.append(f"bad position {f[0]!r} in point {item!r} (use bar, bar.beat or bar.beat.sixteenth)")
            continue
        if not re.fullmatch(r"\d+", f[1]):
            a.errors.append(f"bad value {f[1]!r} in point {item!r} (an integer from 0 to 127)")
            continue
        val = int(f[1])
        if not 0 <= val <= 127:
            a.errors.append(f"value {val} at {f[0]} is outside 0-127")
            continue
        curve = f[2].lower() if len(f) == 3 else a.curve
        if curve not in CURVES:
            a.errors.append(f"unknown curve {curve!r} at {f[0]} (known: {', '.join(CURVES)})")
            continue
        if a.points and pos <= a.points[-1][0]:
            a.errors.append(f"point {f[0]} is not after the previous point (points must be in increasing order; use curve step for a jump)")
            continue
        a.points.append((pos, val, curve))


def parse_sheet(text: str):
    patterns: dict[str, Pattern] = {}
    automations: list[Automation] = []
    auto_bodies: list = []
    sections: list[Section] = []
    arr_params: dict = {}
    errors: list[str] = []
    lines = text.splitlines()
    i = 0
    while i < len(lines):
        m = re.match(r"^\s*```(pattern|arrangement|automation)\b(.*)$", lines[i])
        if not m:
            i += 1
            continue
        start = i
        i += 1
        body = []
        while i < len(lines) and not re.match(r"^\s*```\s*$", lines[i]):
            body.append(lines[i])
            i += 1
        i += 1
        head = m.group(2).strip()
        if m.group(1) == "pattern":
            hm = re.match(r'^(drums|notes)\s+"([^"]+)"\s*(.*)$', head)
            if not hm:
                errors.append(f"line {start + 1}: pattern header must be: pattern drums|notes \"Name\" bars=N ...")
                continue
            kind, name, rest = hm.groups()
            params = parse_params(rest)
            if "bars" not in params or not params["bars"].isdigit():
                errors.append(f"line {start + 1}: pattern {name!r} needs bars=N")
                continue
            meter = Meter()
            if "meter" in params:
                meter = parse_meter(params["meter"])
                if meter is None:
                    errors.append(f"line {start + 1}: pattern {name!r}: bad meter {params['meter']!r} (use meter=6/8; denominator 2, 4, 8 or 16)")
                    continue
            grid = int(params.get("grid", meter.grid))
            p = Pattern(kind, name, int(params["bars"]), grid, params, line_no=start + 1, meter=meter)
            (parse_drums if kind == "drums" else parse_notes)(p, body)
            if name in patterns:
                errors.append(f"line {start + 1}: duplicate pattern name {name!r}")
            patterns[name] = p
        elif m.group(1) == "automation":
            hm = re.match(r'^"([^"]+)"\s*(.*)$', head)
            if not hm:
                errors.append(f"line {start + 1}: automation header must be: automation \"Name\" part=\"Pattern\" cc=N|param=NAME [curve=...]")
                continue
            name, rest = hm.groups()
            params = parse_params(rest)
            param = params.get("param", "")
            cc = None
            if "cc" in params:
                cc = int(params["cc"]) if re.fullmatch(r"[0-9]+", params["cc"]) else None
            elif param.lower() in CC_NAMES:
                cc = CC_NAMES[param.lower()]
            a = Automation(name, params.get("part", ""), cc, param or (f"cc{cc}" if cc is not None else ""),
                           params.get("curve", "linear").lower(), line_no=start + 1)
            if not a.part:
                a.errors.append('needs part="<pattern name>"')
            if cc is None:
                a.errors.append(f"needs cc=<0-127> or param=<{'|'.join(CC_NAMES)}> (got cc={params.get('cc')!r} param={param!r})")
            elif not 0 <= cc <= 127:
                a.errors.append(f"cc {cc} is outside 0-127")
            if a.curve not in CURVES:
                a.errors.append(f"unknown curve {a.curve!r} (known: {', '.join(CURVES)})")
                a.curve = "linear"
            auto_bodies.append((a, body))
            if any(x.name == name for x in automations):
                errors.append(f"line {start + 1}: duplicate automation name {name!r}")
            automations.append(a)
        else:
            arr_params.update(parse_params(head))
            for ln in body:
                if not ln.strip() or ln.strip().startswith("#"):
                    continue
                sm = re.match(r"^\s*section\s+(.+?)\s+(\d+)\s*-\s*(\d+)(?:\s+meter\s*=\s*(\S+))?\s*:\s*(.*)$", ln)
                if not sm:
                    errors.append(f"arrangement: cannot parse {ln.strip()!r} (expected: section Name 1-8 [meter=6/8] : Pattern A, Pattern B)")
                    continue
                if not 1 <= int(sm.group(2)) <= int(sm.group(3)) <= MAX_BAR:
                    errors.append(f"arrangement, section {sm.group(1).strip()!r}: bars {sm.group(2)}-{sm.group(3)} must satisfy 1 <= first <= last <= {MAX_BAR}")
                    continue
                meter = Meter()
                if sm.group(4):
                    meter = parse_meter(sm.group(4))
                    if meter is None:
                        errors.append(f"arrangement, section {sm.group(1).strip()!r}: bad meter {sm.group(4)!r} (use meter=6/8; denominator 2, 4, 8 or 16)")
                        continue
                chunks = [x for x in re.split(r",(?![^\[]*\])", sm.group(5)) if x.strip()]
                where = f"arrangement, section {sm.group(1).strip()!r}"
                parts = [parse_part(x, errors, where) for x in chunks]
                sections.append(Section(sm.group(1).strip(), int(sm.group(2)), int(sm.group(3)), parts, meter))
    tl = Timeline(sections)
    for s in sections:
        for part in s.parts:
            resolve_part(part, tl, errors, f"arrangement, section {s.name!r}")
    for a, body in auto_bodies:
        target = patterns.get(a.part)
        parse_automation(a, body, tl if sections else Timeline((), target.meter if target else Meter()))
    return patterns, sections, arr_params, errors, automations


# ---------------------------------------------------------------- checks

def contour_report(p: Pattern) -> list[str]:
    """Remarks for a monophonic line: range, peak uniqueness, steps vs leaps, direction balance."""
    by_start: dict[float, list[Note]] = {}
    for n in p.notes:
        by_start.setdefault(n.start, []).append(n)
    if any(len(v) > 1 for v in by_start.values()):
        return []  # chords: contour rules do not apply
    seq = [v[0].pitch for _, v in sorted(by_start.items())]
    if len(seq) < 3:
        return []
    out = []
    rng = max(seq) - min(seq)
    peaks = seq.count(max(seq))
    ints = [b - a for a, b in zip(seq, seq[1:]) if b != a]
    steps = sum(1 for d in ints if abs(d) <= 2)
    leaps = sum(1 for d in ints if abs(d) > 2)
    up = sum(d for d in ints if d > 0)
    down = -sum(d for d in ints if d < 0)
    out.append(f"contour: range {rng} semitones, highest note occurs {peaks}x, steps {steps} / leaps {leaps}, up {up} / down {down} semitones, {len(seq) / p.bars:.1f} notes per bar")
    if peaks > 1 and p.kind == "notes" and p.params.get("role", "").lower() in ("melody", "lead", "hook"):
        out.append("contour: the highest note repeats; a memorable line usually has a single peak")
    if ints and (steps == 0 or leaps == 0):
        out.append("contour: all steps or all leaps; strong lines balance the two")
    return out


def key_report(p: Pattern) -> list[str]:
    key = p.params.get("key")
    if not key:
        return []
    parsed = parse_key(key)
    if not parsed:
        return [f"key {key!r} not understood (use e.g. key=\"E minor\"; known scales: {', '.join(SCALES)})"]
    root, scale = parsed
    allowed = {(root + d) % 12 for d in scale}
    bad = [(n.start, n.pitch) for n in p.notes if n.pitch % 12 not in allowed]
    if not bad:
        return [f"all {len(p.notes)} notes are in {key}"]
    names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    where = ", ".join(f"{names[pc % 12]}{pc // 12 - 1} at bar {int(st // p.meter.bar_beats) + 1} beat {st % p.meter.bar_beats / p.meter.unit + 1:g}" for st, pc in bad[:8])
    more = "" if len(bad) <= 8 else f" (+{len(bad) - 8} more)"
    return [f"{len(bad)} note(s) outside {key}: {where}{more}. Keep each one only if it is a decision."]


def check(patterns, sections, arr_params, errors, automations=()) -> int:
    rc = 0
    for e in errors:
        print(f"ERROR  {e}")
        rc = 1
    for p in patterns.values():
        print(f"\n[{p.kind}] {p.name!r}  bars={p.bars} grid={p.grid} notes={len(p.notes)}"
              + (f" meter={p.meter}" if p.meter != Meter() else ""))
        for e in p.errors:
            print(f"  ERROR  {e}")
            rc = 1
        for w in p.warnings:
            print(f"  WARN   {w}")
        if p.kind == "drums" and not p.errors:
            pulse = [n for n in p.notes if n.pitch in (35, 36)]
            if not pulse:
                print("  NOTE   no kick in this pattern: fine if another part carries the pulse")
        if p.kind == "notes" and not p.errors:
            for r in key_report(p):
                print(f"  {'OK    ' if r.startswith('all ') else 'WARN  '} {r}")
            for r in contour_report(p):
                print(f"  INFO   {r}")
    if sections:
        print("\n[arrangement]", " ".join(f"{k}={v}" for k, v in arr_params.items()))
        last_end = 0
        for s in sections:
            length = s.end_bar - s.start_bar + 1
            flags = []
            if length % 4:
                flags.append("length not a multiple of 4 bars")
            if s.start_bar != last_end + 1:
                flags.append(f"starts at bar {s.start_bar}, previous section ended at {last_end}")
            for pt in s.parts:
                pat = patterns.get(pt.name)
                if pat and pat.meter.bar_beats != s.meter.bar_beats:
                    flags.append(f"pattern {pt.name!r} is {pat.meter} but the section is {s.meter}: its bars will not line up with the section's")
            missing = [n for n in s.patterns if n not in patterns]
            if missing:
                flags.append("unknown pattern(s): " + ", ".join(repr(n) for n in missing))
                rc = 1
            last_end = s.end_bar
            edits = [pt.raw for pt in s.parts if pt.start is not None or pt.end is not None or pt.mutes]
            print(f"  {s.name:<14} bars {s.start_bar:>3}-{s.end_bar:<3} ({length:>2}) {len(s.parts)} parts"
                  + (f" meter={s.meter}" if s.meter != Meter() else "")
                  + (f"  <- {'; '.join(flags)}" if flags else "")
                  + (f"\n{'':17}edits: " + "; ".join(edits) if edits else ""))
        print(f"  total {last_end} bars")
    else:
        print("\n[arrangement] none: render will lay every pattern once from bar 1")
    total_bars = max((s.end_bar for s in sections), default=0)
    tl = Timeline(sections)
    total_beats = tl.start(total_bars + 1) if total_bars else 0.0
    for a in automations:
        print(f"\n[automation] {a.name!r}  part={a.part!r} cc={a.cc} ({a.param}) curve={a.curve} points={len(a.points)}")
        errs = list(a.errors)
        target = patterns.get(a.part)
        if a.part and target is None:
            errs.append(f"target part {a.part!r} is not a pattern in this sheet")
        limit = total_beats if sections else (target.beats if target else 0.0)
        atl = tl if sections else Timeline((), target.meter if target else Meter())
        where = "the arrangement" if sections else f"pattern {a.part!r}"
        if a.points and limit and a.points[-1][0] >= limit:
            bad = next(p for p in a.points if p[0] >= limit)
            bar, beat = atl.locate(bad[0])
            nbars = total_bars if sections else target.bars
            errs.append(f"point at bar {bar} beat {beat:g} lies outside {where} ({nbars} bars)")
        if sections and target and not any(pt.name == a.part for s in sections for pt in s.parts):
            print(f"  WARN   part {a.part!r} is in no section: this automation will move nothing audible")
        if target and target.kind == "drums":
            print("  NOTE   target is a drum pattern: the CC goes to MIDI channel 10")
        for e in errs:
            print(f"  ERROR  {e}")
            rc = 1
        if not errs and len(a.points) < 2:
            print("  NOTE   a single point is a constant value, not a move")
        a.errors = errs
    print("\nRESULT", "errors" if rc else "ok")
    return rc


# ---------------------------------------------------------------- MIDI

def vlq(n: int) -> bytes:
    out = [n & 0x7F]
    n >>= 7
    while n:
        out.append(0x80 | (n & 0x7F))
        n >>= 7
    return bytes(reversed(out))


def track_bytes(events: list[tuple[int, bytes]]) -> bytes:
    events.sort(key=lambda e: e[0])
    data = bytearray()
    t = 0
    for tick, msg in events:
        data += vlq(tick - t) + msg
        t = tick
    data += vlq(0) + b"\xff\x2f\x00"
    return b"MTrk" + struct.pack(">I", len(data)) + bytes(data)


def place(p: Pattern, from_beat: float, until_beat: float, channel: int, events: list, part: "Part | None" = None):
    """Loop p over [from_beat, until_beat), aligned to from_beat; keep only onsets inside the part's window and outside its mutes."""
    lo = from_beat if part is None or part.start is None else max(from_beat, part.start)
    hi = until_beat if part is None or part.end is None else min(until_beat, part.end)
    mutes = part.mutes if part else []
    pos = from_beat
    while pos < until_beat - 1e-9:
        for n in p.notes:
            s = pos + n.start
            if s < lo - 1e-9 or s >= hi - 1e-9:
                continue
            if any(a - 1e-9 <= s < b - 1e-9 for a, b in mutes):
                continue
            e = min(s + n.dur, hi)
            on = int(round(s * PPQ))
            off = max(on + 1, int(round(e * PPQ)))
            events.append((on, bytes([0x90 | channel, n.pitch & 0x7F, n.vel & 0x7F])))
            events.append((off, bytes([0x80 | channel, n.pitch & 0x7F, 0])))
        pos += p.beats


def curve_value(v0: int, v1: int, t: float, curve: str) -> float:
    """Value at fraction t (0-1) of a segment from v0 to v1."""
    if curve == "step":
        return v0
    shaped = {"linear": t, "ease-in": t * t, "ease-out": 1 - (1 - t) ** 2, "smooth": t * t * (3 - 2 * t)}[curve]
    return v0 + (v1 - v0) * shaped


def automation_events(a: Automation, channel: int, events: list):
    """Write a's points as CC messages on channel: one at each point, and one per sixteenth where the value moves."""
    last = None

    def emit(beat: float, value: float):
        nonlocal last
        v = max(0, min(127, int(round(value))))
        if v != last:
            events.append((int(round(beat * PPQ)), bytes([0xB0 | channel, a.cc & 0x7F, v])))
            last = v

    for (b0, v0, curve), (b1, v1, _) in zip(a.points, a.points[1:]):
        emit(b0, v0)
        if curve != "step":
            k = 1
            while b0 + k * 0.25 < b1 - 1e-9:
                emit(b0 + k * 0.25, curve_value(v0, v1, k * 0.25 / (b1 - b0), curve))
                k += 1
    if a.points:
        emit(a.points[-1][0], a.points[-1][1])


def time_signature_event(m: Meter) -> bytes:
    """FF 58 04 nn dd cc bb. Compound meters (6/8, 9/8, 12/8) click on the dotted quarter."""
    cc = 36 if m.den == 8 and m.num % 3 == 0 and m.num > 3 else 24
    return b"\xff\x58\x04" + bytes([m.num, m.den.bit_length() - 1, cc, 8])


def meter_changes(patterns, sections) -> list:
    """[(tick, Meter)]: the meter in force at bar 1, then each bar where the meter changes."""
    if not sections:
        ms = {p.meter for p in patterns.values()}
        return [(0, ms.pop() if len(ms) == 1 else Meter())]
    tl = Timeline(sections)
    out = []
    for bar in range(1, max(s.end_bar for s in sections) + 1):
        m = tl.meter(bar)
        if not out or out[-1][1] != m:
            out.append((int(round(tl.start(bar) * PPQ)), m))
    return out


def render(patterns, sections, arr_params, out_path: str, tempo: float | None, automations=()):
    bpm = tempo or float(arr_params.get("tempo", 120))
    tl = Timeline(sections)
    tracks = []
    meta = [(0, b"\xff\x51\x03" + struct.pack(">I", int(60_000_000 / bpm))[1:])]
    for tick, m in meter_changes(patterns, sections):
        meta.append((tick, time_signature_event(m)))
    tracks.append(track_bytes(meta))
    melodic_channel = 0
    for p in patterns.values():
        channel = 9 if p.kind == "drums" else melodic_channel
        if p.kind == "notes":
            melodic_channel = (melodic_channel + 1) % 16
            if melodic_channel == 9:
                melodic_channel = 10
        events: list = [(0, b"\xff\x03" + vlq(len(p.name.encode())) + p.name.encode())]
        prog = p.params.get("program")
        if prog and prog.isdigit() and p.kind == "notes":
            events.append((0, bytes([0xC0 | channel, int(prog) & 0x7F])))
        for a in automations:  # before the notes: a CC on a note's tick applies to that note
            if a.part == p.name:
                automation_events(a, channel, events)
        if sections:
            for s in sections:
                for part in s.parts:
                    if part.name == p.name:
                        place(p, tl.start(s.start_bar), tl.start(s.end_bar + 1), channel, events, part)
        else:
            place(p, 0.0, p.beats, channel, events)
        tracks.append(track_bytes(events))
    header = b"MThd" + struct.pack(">IHHH", 6, 1, len(tracks), PPQ)
    with open(out_path, "wb") as f:
        f.write(header + b"".join(tracks))
    total = max([s.end_bar for s in sections], default=max([p.bars for p in patterns.values()], default=0))
    print(f"wrote {out_path}: {len(tracks) - 1} part tracks, {total} bars at {bpm:g} bpm"
          + (f", {len(automations)} automation lane(s) as CC" if automations else ""))


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("check"); c.add_argument("sheet")
    r = sub.add_parser("render"); r.add_argument("sheet"); r.add_argument("--out", required=True); r.add_argument("--tempo", type=float)
    a = ap.parse_args(argv)
    with open(a.sheet, encoding="utf-8") as f:
        text = f.read()
    patterns, sections, arr_params, errors, automations = parse_sheet(text)
    if not patterns:
        print("no ```pattern``` block found")
        return 1
    rc = check(patterns, sections, arr_params, errors, automations)
    if a.cmd == "render":
        if rc:
            print("not rendering: fix the errors above")
            return rc
        render(patterns, sections, arr_params, a.out, a.tempo, automations)
    return rc


if __name__ == "__main__":
    sys.exit(main())
