"""Tests for the automation block of sheet_tool.py. Run: python -m unittest test_sheet_tool (from this folder)."""
import contextlib
import io
import os
import struct
import tempfile
import unittest

import sheet_tool

BASE = '''
```pattern notes "Pad" bars=2 grid=4 octave=3 key="A minor" role=pad
A2+E3 - - - | C3+G3 - - -
```

```pattern drums "Beat" bars=1 grid=16
Kick |x...x...x...x...|
```

```arrangement tempo=120
section Intro 1-4 : Pad, Beat
section Main  5-8 : Pad, Beat
```
'''


def sheet(auto: str) -> str:
    return BASE + "\n" + auto


def run(argv):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        rc = sheet_tool.main(argv)
    return rc, out.getvalue()


class Fixture(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)

    def write(self, text: str) -> str:
        path = os.path.join(self.dir.name, "sheet.md")
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        return path

    def check(self, auto: str):
        return run(["check", self.write(sheet(auto))])

    def render(self, auto: str):
        out = os.path.join(self.dir.name, "song.mid")
        rc, text = run(["render", self.write(sheet(auto)), "--out", out])
        return rc, text, out


def midi_ccs(path):
    """[(track name, tick, channel, controller, value)] for every control change in a format-1 file."""
    with open(path, "rb") as f:
        data = f.read()
    ntracks = struct.unpack(">H", data[10:12])[0]
    pos, found = 14, []
    for _ in range(ntracks):
        size = struct.unpack(">I", data[pos + 4:pos + 8])[0]
        end, i, tick, name, status = pos + 8 + size, pos + 8, 0, "", 0
        while i < end:
            delta = 0
            while True:
                b = data[i]; i += 1
                delta = (delta << 7) | (b & 0x7F)
                if not b & 0x80:
                    break
            tick += delta
            if data[i] == 0xFF:
                n = data[i + 2]
                if data[i + 1] == 3:
                    name = data[i + 3:i + 3 + n].decode()
                i += 3 + n
                continue
            if data[i] & 0x80:
                status = data[i]; i += 1
            size_ = 1 if status >> 4 in (0xC, 0xD) else 2
            msg = data[i:i + size_]; i += size_
            if status >> 4 == 0xB:
                found.append((name, tick, status & 0x0F, msg[0], msg[1]))
        pos = end
    return found


class CheckTests(Fixture):
    def test_valid_block_passes(self):
        rc, out = self.check('```automation "Pad filter" part="Pad" param=cutoff curve=linear\n1.1 20, 5.1 100, 8.4 60\n```')
        self.assertEqual(rc, 0, out)
        self.assertIn("[automation] 'Pad filter'", out)
        self.assertIn("cc=74", out)

    def test_value_out_of_range(self):
        rc, out = self.check('```automation "A" part="Pad" cc=74\n1.1 20, 5.1 128\n```')
        self.assertEqual(rc, 1)
        self.assertIn("value 128 at 5.1 is outside 0-127", out)

    def test_cc_out_of_range(self):
        rc, out = self.check('```automation "A" part="Pad" cc=200\n1.1 20, 5.1 90\n```')
        self.assertEqual(rc, 1)
        self.assertIn("cc 200 is outside 0-127", out)

    def test_points_out_of_order(self):
        rc, out = self.check('```automation "A" part="Pad" cc=74\n5.1 20, 1.1 90\n```')
        self.assertEqual(rc, 1)
        self.assertIn("not after the previous point", out)

    def test_equal_positions_refused(self):
        rc, out = self.check('```automation "A" part="Pad" cc=74\n5.1 20, 5.1 90\n```')
        self.assertEqual(rc, 1)
        self.assertIn("not after the previous point", out)

    def test_point_after_the_arrangement(self):
        rc, out = self.check('```automation "A" part="Pad" cc=74\n1.1 20, 9.1 90\n```')
        self.assertEqual(rc, 1)
        self.assertIn("outside the arrangement (8 bars)", out)

    def test_last_beat_of_last_bar_is_inside(self):
        rc, out = self.check('```automation "A" part="Pad" cc=74\n1.1 20, 8.4.4 90\n```')
        self.assertEqual(rc, 0, out)

    def test_missing_target_part(self):
        rc, out = self.check('```automation "A" part="Ghost" cc=74\n1.1 20, 5.1 90\n```')
        self.assertEqual(rc, 1)
        self.assertIn("target part 'Ghost' is not a pattern", out)

    def test_no_part_given(self):
        rc, out = self.check('```automation "A" cc=74\n1.1 20, 5.1 90\n```')
        self.assertEqual(rc, 1)
        self.assertIn('needs part=', out)

    def test_no_controller_given(self):
        rc, out = self.check('```automation "A" part="Pad"\n1.1 20, 5.1 90\n```')
        self.assertEqual(rc, 1)
        self.assertIn("needs cc=", out)

    def test_unknown_param_name(self):
        rc, out = self.check('```automation "A" part="Pad" param=wobble\n1.1 20, 5.1 90\n```')
        self.assertEqual(rc, 1)
        self.assertIn("needs cc=", out)

    def test_unknown_curve(self):
        rc, out = self.check('```automation "A" part="Pad" cc=74 curve=zigzag\n1.1 20, 5.1 90\n```')
        self.assertEqual(rc, 1)
        self.assertIn("unknown curve 'zigzag'", out)

    def test_bad_point_syntax(self):
        rc, out = self.check('```automation "A" part="Pad" cc=74\n1.1, 5.7 90, 6.1 x\n```')
        self.assertEqual(rc, 1)
        self.assertIn("cannot parse point '1.1'", out)
        self.assertIn("bad position '5.7'", out)
        self.assertIn("bad value 'x'", out)

    def test_no_points(self):
        rc, out = self.check('```automation "A" part="Pad" cc=74\n```')
        self.assertEqual(rc, 1)
        self.assertIn("no points", out)

    def test_duplicate_name(self):
        block = '```automation "A" part="Pad" cc=74\n1.1 20, 5.1 90\n```\n'
        rc, out = self.check(block + block)
        self.assertEqual(rc, 1)
        self.assertIn("duplicate automation name 'A'", out)

    def test_without_arrangement_limit_is_the_pattern(self):
        text = '```pattern notes "Pad" bars=2 grid=4\nA3 - - - | C3 - - -\n```\n' \
               '```automation "A" part="Pad" cc=74\n1.1 20, 3.1 90\n```\n'
        rc, out = run(["check", self.write(text)])
        self.assertEqual(rc, 1)
        self.assertIn("outside pattern 'Pad' (2 bars)", out)

    def test_old_sheets_without_automation_still_pass(self):
        rc, out = run(["check", self.write(BASE)])
        self.assertEqual(rc, 0, out)
        self.assertNotIn("[automation]", out)


class RenderTests(Fixture):
    def test_linear_ramp_is_written_as_cc_on_the_parts_channel(self):
        rc, text, out = self.render('```automation "A" part="Pad" cc=74\n1.1 0, 2.1 100\n```')
        self.assertEqual(rc, 0, text)
        ccs = midi_ccs(out)
        self.assertTrue(ccs)
        self.assertTrue(all(c[0] == "Pad" and c[2] == 0 and c[3] == 74 for c in ccs))
        self.assertEqual(ccs[0][1:], (0, 0, 74, 0))
        self.assertEqual(ccs[-1][1:], (4 * sheet_tool.PPQ, 0, 74, 100))
        values = [c[4] for c in ccs]
        self.assertEqual(values, sorted(values))
        self.assertGreater(len(values), 10)
        self.assertIn("1 automation lane(s)", text)

    def test_step_curve_holds_the_value_until_the_next_point(self):
        rc, text, out = self.render('```automation "A" part="Pad" param=cutoff curve=step\n1.1 10, 2.1 80, 3.1 30\n```')
        self.assertEqual(rc, 0, text)
        ccs = [c[1:] for c in midi_ccs(out)]
        P = sheet_tool.PPQ
        self.assertEqual(ccs, [(0, 0, 74, 10), (4 * P, 0, 74, 80), (8 * P, 0, 74, 30)])

    def test_curve_per_point_overrides_the_block_curve(self):
        rc, text, out = self.render('```automation "A" part="Pad" cc=71 curve=linear\n1.1 0 step, 2.1 100\n```')
        self.assertEqual(rc, 0, text)
        self.assertEqual([c[1:] for c in midi_ccs(out)],
                         [(0, 0, 71, 0), (4 * sheet_tool.PPQ, 0, 71, 100)])

    def test_ease_in_stays_below_linear_and_ease_out_above(self):
        def mid(curve):
            return sheet_tool.curve_value(0, 100, 0.5, curve)
        self.assertLess(mid("ease-in"), mid("linear"))
        self.assertGreater(mid("ease-out"), mid("linear"))
        self.assertAlmostEqual(mid("smooth"), 50)
        for c in sheet_tool.CURVES:
            self.assertEqual(sheet_tool.curve_value(10, 90, 0.0, c), 10)

    def test_descending_ramp(self):
        rc, text, out = self.render('```automation "A" part="Pad" cc=74 curve=smooth\n1.1 120, 2.1 20\n```')
        self.assertEqual(rc, 0, text)
        values = [c[4] for c in midi_ccs(out)]
        self.assertEqual((values[0], values[-1]), (120, 20))
        self.assertEqual(values, sorted(values, reverse=True))

    def test_drum_part_uses_channel_10(self):
        rc, text, out = self.render('```automation "A" part="Beat" cc=7\n1.1 50, 2.1 100\n```')
        self.assertEqual(rc, 0, text)
        self.assertTrue(all(c[2] == 9 for c in midi_ccs(out)))

    def test_render_refuses_a_broken_automation(self):
        rc, text, out = self.render('```automation "A" part="Pad" cc=74\n1.1 20, 99.1 90\n```')
        self.assertEqual(rc, 1)
        self.assertIn("not rendering", text)
        self.assertFalse(os.path.exists(out))

    def test_cc_on_a_notes_tick_comes_before_the_note(self):
        rc, text, out = self.render('```automation "A" part="Pad" cc=74 curve=step\n1.1 10, 3.1 80\n```')
        self.assertEqual(rc, 0, text)
        with open(out, "rb") as f:
            data = f.read()
        cc = bytes([0xB0, 74, 10])
        note_on = bytes([0x90, 45, 100])  # A2 starts on bar 1 beat 1, the same tick as the first CC
        self.assertIn(cc, data)
        self.assertIn(note_on, data)
        self.assertLess(data.index(cc), data.index(note_on))

    def test_non_ascii_digits_in_cc_are_an_error_not_a_crash(self):
        rc, out = self.check('```automation "A" part="Pad" cc=\u00b2\n1.1 20, 5.1 90\n```')
        self.assertEqual(rc, 1)
        self.assertIn("needs cc=", out)

    def test_values_stay_in_midi_range(self):
        for curve in sheet_tool.CURVES:
            rc, text, out = self.render(f'```automation "A" part="Pad" cc=74 curve={curve}\n1.1 0, 3.1 127, 6.1 0\n```')
            self.assertEqual(rc, 0, text)
            self.assertTrue(all(0 <= c[4] <= 127 for c in midi_ccs(out)))


METER_SHEET = '''
```pattern drums "Beat A" bars=1 grid=16
Kick |x...x...x...x...|
```

```pattern drums "Pulse B" bars=2 meter=6/8
Kick |x.....x.....|x.....x.....|
```

```pattern notes "Bell B" bars=4 grid=6 octave=5 meter=6/8
A - C - E - | A - - - - - | C - E - G - | A - - - - - |
```

```pattern notes "Pad" bars=2 grid=4 octave=3
A2+E3 - - - | C3+G3 - - -
```

```arrangement tempo=88
section A   1-24  : Beat A, Pad
section B  25-48 meter=6/8 : Pulse B [to=48.4], Bell B [from=25.4 mute=30-31], Pad
section A2 49-72  : Beat A, Pad
```
'''


def time_signatures(path):
    """[(tick, numerator, denominator, clocks per click)] of the first track of a format-1 file."""
    with open(path, "rb") as f:
        data = f.read()
    size = struct.unpack(">I", data[18:22])[0]
    i, end, tick, found = 22, 22 + size, 0, []
    while i < end:
        delta = 0
        while True:
            b = data[i]; i += 1
            delta = (delta << 7) | (b & 0x7F)
            if not b & 0x80:
                break
        tick += delta
        assert data[i] == 0xFF
        kind, n = data[i + 1], data[i + 2]
        if kind == 0x58:
            found.append((tick, data[i + 3], 2 ** data[i + 4], data[i + 5]))
        i += 3 + n
    return found


class MeterTests(Fixture):
    def check_text(self, text):
        return run(["check", self.write(text)])

    def test_default_meter_is_unchanged(self):
        rc, text, out = self.render('```automation "A" part="Pad" cc=74\n1.1 20, 5.1 90\n```')
        self.assertEqual(rc, 0, text)
        self.assertEqual(time_signatures(out), [(0, 4, 4, 24)])
        with open(out, "rb") as f:
            self.assertIn(b"\xff\x58\x04\x04\x02\x18\x08", f.read())

    def test_meter_sheet_counts_seventy_two_bars(self):
        rc, out = self.check_text(METER_SHEET)
        self.assertEqual(rc, 0, out)
        self.assertIn("total 72 bars", out)
        self.assertIn("meter=6/8", out)
        self.assertNotIn("length not a multiple of 4 bars", out)
        self.assertIn("grid=12", out)  # the 6/8 default: one step per sixteenth

    def test_window_positions_count_in_the_sections_meter(self):
        patterns, sections, _, errors, _ = sheet_tool.parse_sheet(METER_SHEET)
        self.assertEqual(errors, [])
        b = sections[1]
        pulse, bell = b.parts[0], b.parts[1]
        # B starts at 96 quarters; 23 bars of 3 quarters, then beat 4 of an eighth-note beat is 1.5 quarters
        self.assertEqual(pulse.end, 96 + 23 * 3 + 1.5)
        self.assertEqual(bell.start, 96 + 1.5)  # bar 25 beat 4
        self.assertEqual(bell.mutes, [(96 + 5 * 3, 96 + 7 * 3)])  # bars 30 and 31
        # bar 49 starts after 24 bars of 4/4 and 24 bars of 6/8
        self.assertEqual(sheet_tool.Timeline(sections).start(49), 96 + 72)

    def test_beat_must_exist_in_the_meter(self):
        text = METER_SHEET.replace("[from=25.4 mute=30-31]", "[from=25.7]")
        rc, out = self.check_text(text)
        self.assertEqual(rc, 1)
        self.assertIn("bad position '25.7'", out)
        text = METER_SHEET.replace("[from=25.4 mute=30-31]", "[from=25.6]")
        self.assertEqual(self.check_text(text)[0], 0)
        # the same position in a 4/4 section is a beat that exists
        self.assertEqual(self.check_text(METER_SHEET.replace("[from=25.4 mute=30-31]", "[from=1.4]"))[0], 0)

    def test_counts_are_checked_in_the_declared_meter(self):
        text = METER_SHEET.replace("Kick |x.....x.....|x.....x.....|", "Kick |x...x...x...x...|")
        rc, out = self.check_text(text)
        self.assertEqual(rc, 1)
        self.assertIn("expected 24 (bars=2 x grid=12)", out)

    def test_pattern_of_another_meter_in_a_section_is_flagged(self):
        text = METER_SHEET.replace("Pulse B [to=48.4]", "Beat A")
        rc, out = self.check_text(text)
        self.assertEqual(rc, 0, out)
        self.assertIn("pattern 'Beat A' is 4/4 but the section is 6/8", out)

    def test_bad_meters_are_errors(self):
        for bad in ("6/7", "0/4", "x", "6/"):
            rc, out = self.check_text(METER_SHEET.replace("meter=6/8 :", f"meter={bad} :"))
            self.assertEqual(rc, 1, bad)
            self.assertIn("bad meter", out)
        rc, out = self.check_text(METER_SHEET.replace('bars=2 meter=6/8', 'bars=2 meter=6/7'))
        self.assertEqual(rc, 1)
        self.assertIn("bad meter '6/7'", out)

    def test_automation_points_count_in_the_sections_meter(self):
        auto = '```automation "Cut" part="Pad" cc=74\n24.4 10 step, 25.6 50 step, 49.1 90\n```'
        out = os.path.join(self.dir.name, "song.mid")
        rc, text = run(["render", self.write(METER_SHEET + auto), "--out", out])
        self.assertEqual(rc, 0, text)
        ticks = sorted({c[1] for c in midi_ccs(out) if c[3] == 74})
        self.assertEqual(ticks[0], int(23 * 4 + 3) * 480)               # bar 24 beat 4, 4/4
        self.assertIn((96 + 2.5) * 480, ticks)                          # bar 25 beat 6: five eighths in
        self.assertEqual(ticks[-1], (96 + 72) * 480)                    # bar 49 beat 1
        rc, text = run(["check", self.write(METER_SHEET + '```automation "Cut" part="Pad" cc=74\n1.1 10, 73.1 50\n```')])
        self.assertEqual(rc, 1)
        self.assertIn("point at bar 73 beat 1 lies outside the arrangement (72 bars)", text)

    def test_render_writes_the_time_signature_changes(self):
        out = os.path.join(self.dir.name, "song.mid")
        rc, text = run(["render", self.write(METER_SHEET), "--out", out])
        self.assertEqual(rc, 0, text)
        self.assertEqual(time_signatures(out), [(0, 4, 4, 24), (96 * 480, 6, 8, 36), (168 * 480, 4, 4, 24)])

    def test_first_section_in_another_meter_replaces_the_default(self):
        text = METER_SHEET.replace("section A   1-24  :", "section A   1-24 meter=3/4 :").replace("Beat A, Pad\nsection B", "Pad\nsection B", 1)
        out = os.path.join(self.dir.name, "song.mid")
        rc, msg = run(["render", self.write(text), "--out", out])
        self.assertEqual(rc, 0, msg)
        self.assertEqual(time_signatures(out)[0], (0, 3, 4, 24))
        self.assertEqual(len(time_signatures(out)), 3)

    def test_grid_steps_split_the_6_8_bar(self):
        patterns, *_ = sheet_tool.parse_sheet(METER_SHEET)
        bell = patterns["Bell B"]
        self.assertEqual(bell.beats, 12.0)
        # grid=6: one step per eighth, half a quarter each
        self.assertEqual([n.start for n in bell.notes][:3], [0.0, 1.0, 2.0])

    def test_absurd_bar_numbers_are_errors_not_a_hang(self):
        for bad in ("section A 1-4000000000 : Pad", "section A 0-4 : Pad"):
            rc, out = self.check_text(METER_SHEET.replace("section A   1-24  : Beat A, Pad", bad))
            self.assertEqual(rc, 1, bad)
            self.assertIn("must satisfy 1 <= first <= last", out)
        rc, out = self.check_text(METER_SHEET.replace("[from=25.4 mute=30-31]", "[from=99999999]"))
        self.assertEqual(rc, 1)
        self.assertIn("bad position '99999999'", out)

    def test_loop_material_in_6_8_without_arrangement(self):
        text = '''
```pattern notes "Bell" bars=2 grid=6 octave=5 meter=6/8 key="A minor"
A - C - E - | A - - - - -
```
```automation "Cut" part="Bell" cc=74
1.1 10 step, 2.6 90 step
```
'''
        out = os.path.join(self.dir.name, "loop.mid")
        rc, msg = run(["render", self.write(text), "--out", out])
        self.assertEqual(rc, 0, msg)
        self.assertEqual(time_signatures(out), [(0, 6, 8, 36)])
        self.assertEqual([c[1] for c in midi_ccs(out)], [0, int((3 + 2.5) * 480)])
        late = text.replace("2.6 90", "3.1 90")
        rc, msg = run(["check", self.write(late)])
        self.assertEqual(rc, 1)
        self.assertIn("point at bar 3 beat 1 lies outside pattern 'Bell' (2 bars)", msg)

    def test_mixed_meters_without_arrangement_fall_back_to_4_4(self):
        text = METER_SHEET.split("```arrangement")[0]
        out = os.path.join(self.dir.name, "mixed.mid")
        rc, msg = run(["render", self.write(text), "--out", out])
        self.assertEqual(rc, 0, msg)
        self.assertEqual(time_signatures(out), [(0, 4, 4, 24)])

    def test_out_of_key_note_is_located_in_the_patterns_meter(self):
        text = '''
```pattern notes "Bell" bars=2 grid=6 octave=5 meter=6/8 key="A minor"
A - C - E - | A - - D# - -
```
'''
        rc, out = self.check_text(text)
        self.assertEqual(rc, 0, out)
        self.assertIn("D#5 at bar 2 beat 4", out)


if __name__ == "__main__":
    unittest.main()
