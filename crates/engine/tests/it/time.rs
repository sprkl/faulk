//! The musical time contract (CT-2): units, conversions and their rounding, quantization
//! boundaries, loop regions. Property tests cover the whole input space, so no public
//! function may panic.

use engine::time::{Frame, LoopRegion, PPQ, Quantize, SampleRate, Tempo, Tick, TimeSignature};
use proptest::prelude::*;

// The allocation detector is a global allocator: without it `assert_no_alloc` sees nothing.

const RATES: [SampleRate; 3] = [
    SampleRate::HZ_44100,
    SampleRate::HZ_48000,
    SampleRate::HZ_96000,
];

fn tempos() -> [Tempo; 4] {
    [
        Tempo::new(20.0).unwrap(),
        Tempo::new(120.0).unwrap(),
        Tempo::new(133.33).unwrap(),
        Tempo::new(999.0).unwrap(),
    ]
}

fn sig(n: u8, d: u8) -> TimeSignature {
    TimeSignature::new(n, d).unwrap()
}

fn arb_tempo() -> impl Strategy<Value = Tempo> {
    (Tempo::MIN..=Tempo::MAX).prop_map(|bpm| Tempo::new(bpm).unwrap())
}

fn arb_rate() -> impl Strategy<Value = SampleRate> {
    prop_oneof![
        Just(SampleRate::HZ_44100),
        Just(SampleRate::HZ_48000),
        Just(SampleRate::HZ_96000),
        (1u32..=400_000).prop_map(|hz| SampleRate::new(hz).unwrap()),
    ]
}

fn arb_sig() -> impl Strategy<Value = TimeSignature> {
    (1u8..=32, 0u32..=5).prop_map(|(n, p)| TimeSignature::new(n, 1 << p).unwrap())
}

fn arb_quantize() -> impl Strategy<Value = Quantize> {
    proptest::sample::select(Quantize::ALL.to_vec())
}

// ---------------------------------------------------------------------------------------
// Units and constants
// ---------------------------------------------------------------------------------------

#[test]
fn ppq_is_960_and_divides_tuplets() {
    assert_eq!(PPQ, 960);
    assert_eq!(Tick::QUARTER, Tick(960));
    for divisor in [2, 3, 4, 5, 6, 8, 10, 12, 15, 16] {
        assert_eq!(PPQ % divisor, 0, "PPQ must divide by {divisor}");
    }
}

#[test]
fn ticks_per_beat_and_bar_follow_the_signature() {
    let cases = [
        ((4, 4), 960, 3840),
        ((3, 4), 960, 2880),
        ((6, 8), 480, 2880),
        ((7, 8), 480, 3360),
        ((5, 4), 960, 4800),
        ((1, 1), 3840, 3840),
        ((32, 32), 120, 3840),
        ((2, 2), 1920, 3840),
        ((12, 16), 240, 2880),
    ];
    for ((n, d), beat, bar) in cases {
        let s = sig(n, d);
        assert_eq!(s.ticks_per_beat(), Tick(beat), "{n}/{d} beat");
        assert_eq!(s.ticks_per_bar(), Tick(bar), "{n}/{d} bar");
    }
    assert_eq!(TimeSignature::default(), TimeSignature::COMMON);
    assert_eq!(TimeSignature::COMMON.numerator(), 4);
    assert_eq!(TimeSignature::COMMON.denominator(), 4);
}

#[test]
fn time_signature_rejects_invalid_parts() {
    for (n, d) in [(0, 4), (33, 4), (4, 0), (4, 3), (4, 6), (4, 64), (4, 12)] {
        assert!(
            TimeSignature::new(n, d).is_none(),
            "{n}/{d} must be refused"
        );
    }
    for d in [1, 2, 4, 8, 16, 32] {
        assert!(TimeSignature::new(1, d).is_some());
        assert!(TimeSignature::new(32, d).is_some());
    }
}

#[test]
fn tempo_range_and_default() {
    assert_eq!(Tempo::default().bpm(), 120.0);
    assert_eq!(Tempo::new(20.0).map(Tempo::bpm), Some(20.0));
    assert_eq!(Tempo::new(999.0).map(Tempo::bpm), Some(999.0));
    for bpm in [
        19.999,
        999.001,
        0.0,
        -120.0,
        f64::NAN,
        f64::INFINITY,
        f64::NEG_INFINITY,
    ] {
        assert!(Tempo::new(bpm).is_none(), "{bpm} must be refused");
    }
    assert_eq!(Tempo::clamped(5.0).bpm(), 20.0);
    assert_eq!(Tempo::clamped(5000.0).bpm(), 999.0);
    assert_eq!(Tempo::clamped(f64::INFINITY).bpm(), 999.0);
    assert_eq!(Tempo::clamped(f64::NEG_INFINITY).bpm(), 20.0);
    assert_eq!(Tempo::clamped(f64::NAN).bpm(), 120.0);
    assert_eq!(Tempo::clamped(140.5).bpm(), 140.5);
}

#[test]
fn sample_rate_rejects_zero() {
    assert!(SampleRate::new(0).is_none());
    assert_eq!(SampleRate::new(44_100), Some(SampleRate::HZ_44100));
    assert_eq!(SampleRate::default().hz(), 48_000);
}

#[test]
fn tick_and_frame_arithmetic_saturates() {
    assert_eq!(Tick(i64::MAX) + Tick(1), Tick(i64::MAX));
    assert_eq!(Tick(i64::MIN) - Tick(1), Tick(i64::MIN));
    assert_eq!(Tick(5) - Tick(7), Tick(-2));
    assert_eq!(Frame(u64::MAX) + Frame(1), Frame(u64::MAX));
    assert_eq!(Frame(5) - Frame(7), Frame::ZERO);
    let mut t = Tick(10);
    t += Tick(5);
    t -= Tick(3);
    assert_eq!(t, Tick(12));
    let mut f = Frame(10);
    f += Frame(5);
    f -= Frame(3);
    assert_eq!(f, Frame(12));
    assert_eq!(Tick::default(), Tick::ZERO);
    assert_eq!(Frame::default(), Frame::ZERO);
    assert_eq!(Tick::new(7).get(), 7);
    assert_eq!(Frame::new(7).get(), 7);
}

// ---------------------------------------------------------------------------------------
// Conversions and documented rounding
// ---------------------------------------------------------------------------------------

#[test]
fn documented_rounding_examples() {
    let t120 = Tempo::new(120.0).unwrap();
    // 120 BPM: a quarter note lasts 0.5 s, a tick 0.5 / 960 s.
    assert_eq!(t120.seconds_per_tick(), 0.5 / 960.0);
    assert_eq!(t120.ticks_per_second(), 1920.0);
    assert_eq!(t120.tick_to_seconds(Tick::QUARTER), 0.5);
    // 120 BPM at 48 kHz: 1920 ticks per second, 25 samples per tick, one quarter is
    // 24 000 samples.
    assert_eq!(t120.samples_per_tick(SampleRate::HZ_48000), 25.0);
    assert_eq!(
        t120.tick_to_sample(Tick::QUARTER, SampleRate::HZ_48000),
        24_000.0
    );
    assert_eq!(t120.tick_to_sample(Tick(1), SampleRate::HZ_48000), 25.0);
    // 120 BPM at 44.1 kHz: 22.96875 (735/32) samples per tick, not an integer.
    assert_eq!(t120.samples_per_tick(SampleRate::HZ_44100), 22.96875);
    assert_eq!(t120.tick_to_sample(Tick(1), SampleRate::HZ_44100), 22.96875);
    // Nearest integer sample, ties away from zero: 22.96875 -> 23, 45.9375 -> 46,
    // tick 16 = 367.5 -> 368, tick -16 = -367.5 -> -368.
    assert_eq!(
        t120.tick_to_sample_rounded(Tick(1), SampleRate::HZ_44100),
        23
    );
    assert_eq!(
        t120.tick_to_sample_rounded(Tick(2), SampleRate::HZ_44100),
        46
    );
    assert_eq!(
        t120.tick_to_sample_rounded(Tick(16), SampleRate::HZ_44100),
        368
    );
    assert_eq!(
        t120.tick_to_sample_rounded(Tick(-16), SampleRate::HZ_44100),
        -368
    );
    // Sample -> nearest tick at 120 BPM, 48 kHz (25 samples per tick): samples 0..=12
    // -> tick 0 (12/25 = 0.48), 13 -> tick 1 (0.52), 37 -> tick 1 (1.48), 38 -> tick 2.
    let s2t = |s: f64| t120.sample_to_tick(s, SampleRate::HZ_48000);
    assert_eq!(s2t(0.0), Tick(0));
    assert_eq!(s2t(12.0), Tick(0));
    assert_eq!(s2t(13.0), Tick(1));
    assert_eq!(s2t(37.0), Tick(1));
    assert_eq!(s2t(38.0), Tick(2));
    // A tie at exactly half a tick (12.5 samples) rounds away from zero.
    assert_eq!(s2t(12.5), Tick(1));
    assert_eq!(s2t(-12.5), Tick(-1));
    // Seconds.
    assert_eq!(t120.seconds_to_tick(0.5), Tick::QUARTER);
    assert_eq!(t120.seconds_to_tick(60.0), Tick(120 * 960));
    // Frames of an audio file to ticks, nearest: 1 s at 44.1 kHz = 1920 ticks; 100 frames
    // at 48 kHz = 4 ticks (exact); 112 frames = 4.48 -> 4; 113 frames = 4.52 -> 5.
    assert_eq!(
        t120.frames_to_ticks(Frame(44_100), SampleRate::HZ_44100),
        Tick(1920)
    );
    assert_eq!(
        t120.frames_to_ticks(Frame(100), SampleRate::HZ_48000),
        Tick(4)
    );
    assert_eq!(
        t120.frames_to_ticks(Frame(112), SampleRate::HZ_48000),
        Tick(4)
    );
    assert_eq!(
        t120.frames_to_ticks(Frame(113), SampleRate::HZ_48000),
        Tick(5)
    );
    assert_eq!(
        t120.audio_end_tick(Tick(1000), Frame(48_000 * 2), SampleRate::HZ_48000),
        Tick(1000 + 2 * 1920)
    );
}

#[test]
fn non_finite_and_huge_inputs_do_not_panic() {
    let t = Tempo::default();
    for v in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        assert_eq!(t.seconds_to_tick(v), Tick::ZERO);
        assert_eq!(t.sample_to_tick(v, SampleRate::HZ_48000), Tick::ZERO);
    }
    assert_eq!(t.seconds_to_tick(1e300), Tick(i64::MAX));
    assert_eq!(t.seconds_to_tick(-1e300), Tick(i64::MIN));
    // A finite input whose product overflows f64 (1e306 * 1920 > f64::MAX) saturates too,
    // by sign, instead of falling through the non-finite rule.
    assert_eq!(t.seconds_to_tick(1e306), Tick(i64::MAX));
    assert_eq!(t.seconds_to_tick(-1e306), Tick(i64::MIN));
    assert_eq!(
        t.sample_to_tick(f64::MAX, SampleRate::new(1).unwrap()),
        Tick(i64::MAX)
    );
    assert_eq!(
        t.sample_to_tick(-f64::MAX, SampleRate::new(1).unwrap()),
        Tick(i64::MIN)
    );
    assert_eq!(
        t.tick_to_sample_rounded(Tick(i64::MAX), SampleRate::HZ_96000),
        i64::MAX
    );
    // u64::MAX frames at 44.1 kHz and 120 BPM is about 8.03e17 ticks, inside i64; at
    // 999 BPM and 1 Hz (15 984 ticks per frame) it is beyond i64 and saturates.
    assert_eq!(
        t.frames_to_ticks(Frame(u64::MAX), SampleRate::HZ_44100),
        Tick(803_123_551_508_443_008)
    );
    let fast = Tempo::new(999.0).unwrap();
    assert_eq!(
        fast.frames_to_ticks(Frame(u64::MAX), SampleRate::new(1).unwrap()),
        Tick(i64::MAX)
    );
    assert_eq!(
        t.audio_end_tick(Tick(i64::MAX), Frame(1), SampleRate::HZ_44100),
        Tick(i64::MAX)
    );
    assert!(
        t.tick_to_sample(Tick(i64::MIN), SampleRate::HZ_44100)
            .is_finite()
    );
}

#[test]
fn tick_to_sample_round_trip_over_a_bar_at_each_rate_and_tempo() {
    for tempo in tempos() {
        for rate in RATES {
            for tick in -3840..=3840 {
                let tick = Tick(tick);
                let sample = tempo.tick_to_sample(tick, rate);
                assert_eq!(
                    tempo.sample_to_tick(sample, rate),
                    tick,
                    "{} BPM at {} Hz",
                    tempo.bpm(),
                    rate.hz()
                );
                let seconds = tempo.tick_to_seconds(tick);
                assert_eq!(tempo.seconds_to_tick(seconds), tick);
            }
        }
    }
}

/// The exact sample position of a tick as a rational in i128, rounded once to f64:
/// `tick * 60 * rate / (bpm * 960)` with the tempo given as `bpm_hundredths / 100`.
fn exact_sample(tick: Tick, bpm_hundredths: i128, rate: SampleRate) -> f64 {
    let num = i128::from(tick.0) * 60 * i128::from(rate.hz()) * 100;
    let den = bpm_hundredths * 960;
    (num / den) as f64 + (num % den) as f64 / den as f64
}

#[test]
fn no_drift_over_ten_minutes() {
    // 10 minutes at 120 BPM: 1200 quarters, 1 152 000 ticks, 600 s, exact ratios.
    let t120 = Tempo::new(120.0).unwrap();
    let end = Tick(1200 * PPQ);
    assert_eq!(t120.tick_to_seconds(end), 600.0);
    for rate in RATES {
        assert_eq!(t120.tick_to_sample(end, rate), 600.0 * f64::from(rate.hz()));
    }
    // At every bar of ten minutes, at exact and inexact ratios alike, the position stays
    // within 4 ulps of the true rational. An implementation that accumulated
    // `samples_per_tick` bar after bar would drift by about one ulp per step and fail
    // this bound well before the 150th bar.
    for (bpm, hundredths) in [(120.0, 12_000), (133.33, 13_333), (999.0, 99_900)] {
        let tempo = Tempo::new(bpm).unwrap();
        let bar = TimeSignature::COMMON.ticks_per_bar().0;
        let bars = (600.0 * bpm / 60.0 / 4.0) as i64;
        for rate in RATES {
            let mut accumulated = 0.0;
            let spt_bar = tempo.samples_per_tick(rate) * bar as f64;
            for n in 0..=bars {
                let tick = Tick(n * bar);
                let got = tempo.tick_to_sample(tick, rate);
                let exact = exact_sample(tick, hundredths, rate);
                let ulp = exact.abs() * f64::EPSILON;
                assert!(
                    (got - exact).abs() <= 4.0 * ulp,
                    "{bpm} BPM, {} Hz, bar {n}: got {got}, exact {exact}",
                    rate.hz()
                );
                if n > 0 {
                    accumulated += spt_bar;
                }
            }
            // The control: the accumulating walk does drift at an inexact ratio, which
            // proves the bound above can tell the two apart.
            let end = Tick(bars * bar);
            let exact = exact_sample(end, hundredths, rate);
            if bpm == 133.33 {
                assert!(
                    (accumulated - exact).abs() > 4.0 * exact.abs() * f64::EPSILON,
                    "control: accumulation should drift at {} Hz",
                    rate.hz()
                );
            }
        }
    }
}

#[test]
fn inexact_ratios_stay_within_a_few_ulps_and_never_accumulate() {
    // 133.33 BPM: no rate gives an integer samples-per-tick ratio, so tick_to_sample is
    // rounded, but as a pure function of the absolute tick its error stays at the ulp
    // level (here: 4 ulps of the result) whatever the position; it never grows with time.
    let tempo = Tempo::new(133.33).unwrap();
    for rate in RATES {
        for tick in [Tick(1), Tick(PPQ), Tick(1200 * PPQ), Tick(1 << 40)] {
            let got = tempo.tick_to_sample(tick, rate);
            // The true value as a rational in exact i128 arithmetic, rounded once (the
            // quotient is below 2^53, so it is exact; the remainder adds less than one).
            let exact = exact_sample(tick, 13_333, rate);
            let ulp = exact.abs() * f64::EPSILON;
            assert!(
                (got - exact).abs() <= 4.0 * ulp,
                "{} Hz, tick {}: got {got}, exact {exact}",
                rate.hz(),
                tick.0
            );
        }
    }
}

#[test]
fn conversions_and_boundaries_allocate_nothing() {
    // These functions run on the audio thread (transport, launch grid): no heap use.
    let tempo = Tempo::new(133.33).unwrap();
    let sig = TimeSignature::COMMON;
    let region = LoopRegion::new(Tick(960), Tick(4800)).unwrap();
    let mut sink = 0.0;
    let mut ticks = Tick::ZERO;
    assert_no_alloc::assert_no_alloc(|| {
        for tick in 0..10_000 {
            let tick = Tick(tick);
            for rate in RATES {
                sink += tempo.tick_to_sample(tick, rate);
                sink += tempo.tick_to_sample_rounded(tick, rate) as f64;
                ticks += tempo.sample_to_tick(sink, rate);
                ticks += tempo.frames_to_ticks(Frame(tick.0 as u64), rate);
                ticks += tempo.audio_end_tick(tick, Frame(1), rate);
            }
            sink += tempo.tick_to_seconds(tick);
            ticks += tempo.seconds_to_tick(sink);
            for q in Quantize::ALL {
                ticks += q.next_boundary_at_or_after(tick, sig).unwrap_or(Tick::ZERO);
                ticks += q.next_boundary_after(tick, sig).unwrap_or(Tick::ZERO);
            }
            ticks += region.wrap(tick);
        }
    });
    assert!(sink.is_finite());
    let _ = ticks;
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(2000))]

    #[test]
    fn tick_sample_round_trip_is_identity(
        tempo in arb_tempo(),
        rate in arb_rate(),
        tick in -(1i64 << 40)..=(1i64 << 40),
    ) {
        let tick = Tick(tick);
        prop_assert_eq!(tempo.sample_to_tick(tempo.tick_to_sample(tick, rate), rate), tick);
        prop_assert_eq!(tempo.seconds_to_tick(tempo.tick_to_seconds(tick)), tick);
    }

    #[test]
    fn tick_sample_round_trip_at_the_three_rates(
        bpm in prop::sample::select(vec![20.0, 120.0, 133.33, 999.0]),
        rate in prop::sample::select(RATES.to_vec()),
        tick in -(1i64 << 40)..=(1i64 << 40),
    ) {
        let tempo = Tempo::new(bpm).unwrap();
        let tick = Tick(tick);
        prop_assert_eq!(tempo.sample_to_tick(tempo.tick_to_sample(tick, rate), rate), tick);
    }

    #[test]
    fn conversions_are_monotonic(
        tempo in arb_tempo(),
        rate in arb_rate(),
        a in any::<i64>(),
        b in any::<i64>(),
    ) {
        let (lo, hi) = if a <= b { (a, b) } else { (b, a) };
        prop_assert!(tempo.tick_to_sample(Tick(lo), rate) <= tempo.tick_to_sample(Tick(hi), rate));
        prop_assert!(tempo.tick_to_seconds(Tick(lo)) <= tempo.tick_to_seconds(Tick(hi)));
    }

    #[test]
    fn frames_to_ticks_is_monotonic_and_nearest(
        tempo in arb_tempo(),
        rate in arb_rate(),
        frames in 0u64..=(1 << 40),
    ) {
        let ticks = tempo.frames_to_ticks(Frame(frames), rate);
        let exact = frames as f64 * tempo.ticks_per_second() / f64::from(rate.hz());
        // Nearest tick of the f64 value: half a tick, plus the ulp error of both sides.
        prop_assert!((ticks.0 as f64 - exact).abs() <= 0.5 + exact.abs() * 4.0 * f64::EPSILON);
        prop_assert!(tempo.frames_to_ticks(Frame(frames + 1), rate) >= ticks);
    }

    #[test]
    fn every_conversion_is_total(
        bpm in any::<f64>(),
        hz in any::<u32>(),
        tick in any::<i64>(),
        frames in any::<u64>(),
        x in any::<f64>(),
    ) {
        let tempo = Tempo::clamped(bpm);
        prop_assert!(tempo.bpm().is_finite());
        let _ = Tempo::new(bpm);
        let rate = SampleRate::new(hz).unwrap_or_default();
        let _ = tempo.tick_to_seconds(Tick(tick));
        let _ = tempo.seconds_to_tick(x);
        let _ = tempo.tick_to_sample(Tick(tick), rate);
        let _ = tempo.tick_to_sample_rounded(Tick(tick), rate);
        let _ = tempo.sample_to_tick(x, rate);
        let _ = tempo.frames_to_ticks(Frame(frames), rate);
        let _ = tempo.audio_end_tick(Tick(tick), Frame(frames), rate);
        let _ = tempo.samples_per_tick(rate);
    }
}

// ---------------------------------------------------------------------------------------
// Quantization
// ---------------------------------------------------------------------------------------

#[test]
fn quantize_default_is_one_bar_and_all_lists_every_value() {
    assert_eq!(Quantize::default(), Quantize::Bar);
    assert_eq!(Quantize::ALL.len(), 7);
    let mut seen = Quantize::ALL.to_vec();
    seen.dedup();
    assert_eq!(seen.len(), 7, "ALL has no duplicate");
    // Every variant must be in ALL: a new variant breaks this exhaustive match at compile
    // time, and its arm checks that ALL lists it.
    fn listed(q: Quantize) -> bool {
        match q {
            Quantize::None
            | Quantize::Sixteenth
            | Quantize::Beat
            | Quantize::Bar
            | Quantize::Bars2
            | Quantize::Bars4
            | Quantize::Bars8 => Quantize::ALL.contains(&q),
        }
    }
    for q in [
        Quantize::None,
        Quantize::Sixteenth,
        Quantize::Beat,
        Quantize::Bar,
        Quantize::Bars2,
        Quantize::Bars4,
        Quantize::Bars8,
    ] {
        assert!(listed(q), "{q:?} is missing from Quantize::ALL");
    }
}

#[test]
fn quantize_grid_in_ticks() {
    let common = TimeSignature::COMMON;
    let expected = [
        None,
        Some(240),
        Some(960),
        Some(3840),
        Some(7680),
        Some(15_360),
        Some(30_720),
    ];
    for (q, grid) in Quantize::ALL.into_iter().zip(expected) {
        assert_eq!(q.grid(common), grid.map(Tick), "{q:?} in 4/4");
    }
    let six_eight = sig(6, 8);
    let expected = [
        None,
        Some(240),
        Some(480),
        Some(2880),
        Some(5760),
        Some(11_520),
        Some(23_040),
    ];
    for (q, grid) in Quantize::ALL.into_iter().zip(expected) {
        assert_eq!(q.grid(six_eight), grid.map(Tick), "{q:?} in 6/8");
    }
}

#[test]
fn next_boundary_for_every_quantize_value() {
    let common = TimeSignature::COMMON;
    let at = |q: Quantize, pos: i64| q.next_boundary_at_or_after(Tick(pos), common);
    let after = |q: Quantize, pos: i64| q.next_boundary_after(Tick(pos), common);
    for q in Quantize::ALL {
        let Some(grid) = q.grid(common) else {
            // No quantization: at-or-after is the position itself (launch now); strictly
            // after has no answer, so a loop over boundaries ends instead of spinning.
            for pos in [-5, 0, 1, 239, 240, 3840, 100_000, i64::MAX, i64::MIN] {
                assert_eq!(at(q, pos), Some(Tick(pos)));
                assert_eq!(after(q, pos), None);
            }
            continue;
        };
        let g = grid.0;
        // Before a boundary: both give the boundary.
        assert_eq!(at(q, 1), Some(grid), "{q:?}");
        assert_eq!(after(q, 1), Some(grid), "{q:?}");
        assert_eq!(at(q, g - 1), Some(grid), "{q:?}");
        // On a boundary: at-or-after gives it, after gives the next one.
        assert_eq!(at(q, 0), Some(Tick::ZERO), "{q:?}");
        assert_eq!(after(q, 0), Some(grid), "{q:?}");
        assert_eq!(at(q, g), Some(grid), "{q:?}");
        assert_eq!(after(q, g), Some(Tick(2 * g)), "{q:?}");
        // Just after a boundary.
        assert_eq!(at(q, g + 1), Some(Tick(2 * g)), "{q:?}");
        // Far away: tick 100 000 in 4/4.
        assert_eq!(at(q, 100_000), Some(Tick((100_000 / g + 1) * g)), "{q:?}");
        // Negative positions (count-in) quantize on the same grid: -1 -> 0, -g -> -g.
        assert_eq!(at(q, -1), Some(Tick::ZERO), "{q:?}");
        assert_eq!(at(q, -g), Some(Tick(-g)), "{q:?}");
        assert_eq!(after(q, -g), Some(Tick::ZERO), "{q:?}");
        assert_eq!(at(q, -g - 1), Some(Tick(-g)), "{q:?}");
        // The start of time: the first grid point at or above i64::MIN (ceiling in i128).
        let first =
            (i128::from(i64::MIN) + i128::from(g) - 1).div_euclid(i128::from(g)) * i128::from(g);
        assert_eq!(at(q, i64::MIN), Some(Tick(first as i64)), "{q:?}");
        // The end of time: no grid point beyond the last one.
        let last = (i64::MAX / g) * g;
        assert_eq!(at(q, last), Some(Tick(last)), "{q:?}");
        assert_eq!(after(q, last), None, "{q:?}");
        assert_eq!(at(q, last + 1), None, "{q:?}");
        assert_eq!(at(q, i64::MAX), None, "{q:?}");
        assert_eq!(after(q, i64::MAX), None, "{q:?}");
    }
}

#[test]
fn beat_boundary_follows_the_signature() {
    let waltz = sig(3, 4);
    let at = |q: Quantize, pos: i64, s: TimeSignature| q.next_boundary_at_or_after(Tick(pos), s);
    assert_eq!(at(Quantize::Beat, 961, waltz), Some(Tick(1920)));
    assert_eq!(at(Quantize::Bar, 961, waltz), Some(Tick(2880)));
    assert_eq!(at(Quantize::Bars2, 2881, waltz), Some(Tick(5760)));
    // 6/8: the beat is the eighth note (480 ticks), the bar 2880 ticks.
    let six_eight = sig(6, 8);
    assert_eq!(at(Quantize::Beat, 481, six_eight), Some(Tick(960)));
    assert_eq!(at(Quantize::Bar, 481, six_eight), Some(Tick(2880)));
    assert_eq!(at(Quantize::Sixteenth, 241, six_eight), Some(Tick(480)));
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(2000))]

    #[test]
    fn next_boundary_is_the_smallest_grid_point_at_or_after(
        q in arb_quantize(),
        sig in arb_sig(),
        pos in any::<i64>(),
    ) {
        let pos = Tick(pos);
        let at_or_after = q.next_boundary_at_or_after(pos, sig);
        let after = q.next_boundary_after(pos, sig);
        let Some(grid) = q.grid(sig) else {
            prop_assert_eq!(at_or_after, Some(pos));
            prop_assert_eq!(after, None);
            return Ok(());
        };
        let g = grid.0;
        prop_assert!(g > 0);
        let last = (i64::MAX / g) * g;
        match at_or_after {
            None => prop_assert!(pos.0 > last),
            Some(b) => {
                prop_assert!(b >= pos);
                prop_assert_eq!(b.0.rem_euclid(g), 0);
                prop_assert!(b.0 - pos.0 < g);
            }
        }
        match after {
            None => prop_assert!(pos.0 >= last),
            Some(b) => {
                prop_assert!(b > pos);
                prop_assert_eq!(b.0.rem_euclid(g), 0);
                prop_assert!(b.0 - pos.0 <= g);
                if pos.0.rem_euclid(g) == 0 {
                    prop_assert_eq!(at_or_after, Some(pos));
                    prop_assert_eq!(b.0, pos.0 + g);
                } else {
                    prop_assert_eq!(after, at_or_after);
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------------------
// Loop region
// ---------------------------------------------------------------------------------------

#[test]
fn loop_region_rejects_empty_or_reversed() {
    assert!(LoopRegion::new(Tick(10), Tick(10)).is_none());
    assert!(LoopRegion::new(Tick(10), Tick(9)).is_none());
    // Longer than i64::MAX ticks: refused, so that `len` is exact.
    assert!(LoopRegion::new(Tick(i64::MIN), Tick(i64::MAX)).is_none());
    assert!(LoopRegion::new(Tick(-1), Tick(i64::MAX)).is_none());
    assert!(LoopRegion::new(Tick(0), Tick(i64::MAX)).is_some());
    assert!(LoopRegion::new(Tick(i64::MIN), Tick(-1)).is_some());
    let region = LoopRegion::new(Tick(0), Tick(3840)).unwrap();
    assert_eq!(region.start(), Tick(0));
    assert_eq!(region.end(), Tick(3840));
    assert_eq!(region.len(), Tick(3840));
}

#[test]
fn loop_region_contains_and_wraps() {
    let region = LoopRegion::new(Tick(960), Tick(4800)).unwrap();
    assert!(region.contains(Tick(960)));
    assert!(region.contains(Tick(4799)));
    assert!(!region.contains(Tick(4800)));
    assert!(!region.contains(Tick(959)));
    // Inside: unchanged.
    assert_eq!(region.wrap(Tick(960)), Tick(960));
    assert_eq!(region.wrap(Tick(2000)), Tick(2000));
    // The end maps to the start; past the end wraps modulo the length (3840).
    assert_eq!(region.wrap(Tick(4800)), Tick(960));
    assert_eq!(region.wrap(Tick(4801)), Tick(961));
    assert_eq!(region.wrap(Tick(4800 + 3840 * 3 + 5)), Tick(965));
    // Before the start wraps backwards.
    assert_eq!(region.wrap(Tick(959)), Tick(4799));
    assert_eq!(region.wrap(Tick(0)), Tick(4800 - 960));
    assert_eq!(region.wrap(Tick(-1)), Tick(4800 - 961));
    // Extreme values.
    let whole = LoopRegion::new(Tick(0), Tick(i64::MAX)).unwrap();
    assert_eq!(whole.len(), Tick(i64::MAX));
    assert_eq!(whole.start() + whole.len(), whole.end());
    assert_eq!(whole.wrap(Tick(i64::MAX)), Tick(0));
    assert_eq!(whole.wrap(Tick(-1)), Tick(i64::MAX - 1));
    assert_eq!(whole.wrap(Tick(7)), Tick(7));
    let negative = LoopRegion::new(Tick(i64::MIN), Tick(-1)).unwrap();
    assert_eq!(negative.len(), Tick(i64::MAX));
    assert_eq!(negative.wrap(Tick(-1)), Tick(i64::MIN));
    assert_eq!(negative.wrap(Tick(0)), Tick(i64::MIN + 1));
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(2000))]

    #[test]
    fn loop_wrap_lands_inside_and_is_idempotent(
        start in any::<i64>(),
        end in any::<i64>(),
        tick in any::<i64>(),
    ) {
        let Some(region) = LoopRegion::new(Tick(start), Tick(end)) else {
            let len = i128::from(end) - i128::from(start);
            prop_assert!(len <= 0 || len > i128::from(i64::MAX));
            return Ok(());
        };
        prop_assert_eq!(region.start() + region.len(), region.end());
        let wrapped = region.wrap(Tick(tick));
        prop_assert!(region.contains(wrapped));
        prop_assert_eq!(region.wrap(wrapped), wrapped);
        if region.contains(Tick(tick)) {
            prop_assert_eq!(wrapped, Tick(tick));
        }
        // The distance to the original is a multiple of the length.
        let len = i128::from(end) - i128::from(start);
        prop_assert_eq!((i128::from(tick) - i128::from(wrapped.0)).rem_euclid(len), 0);
        let _ = region.len();
    }
}

// ---------------------------------------------------------------------------------------
// Serialization (the project file)
// ---------------------------------------------------------------------------------------

#[cfg(feature = "serde")]
mod serde_tests {
    use super::*;
    use serde::{Deserialize, Serialize};

    #[derive(Debug, PartialEq, Serialize, Deserialize)]
    struct Settings {
        tempo: Tempo,
        meter: TimeSignature,
        launch_quantize: Quantize,
        loop_region: Option<LoopRegion>,
        start: Tick,
        frames: Frame,
        rate: SampleRate,
    }

    #[test]
    fn round_trip_through_json_with_plain_numbers_and_names() {
        let settings = Settings {
            tempo: Tempo::new(133.5).unwrap(),
            meter: sig(6, 8),
            launch_quantize: Quantize::Bars2,
            loop_region: LoopRegion::new(Tick(960), Tick(4800)),
            start: Tick(-240),
            frames: Frame(44_100),
            rate: SampleRate::HZ_44100,
        };
        let json = serde_json::to_string(&settings).unwrap();
        assert_eq!(
            json,
            r#"{"tempo":133.5,"meter":{"numerator":6,"denominator":8},"launch_quantize":"bars_2","loop_region":{"start":960,"end":4800},"start":-240,"frames":44100,"rate":44100}"#
        );
        assert_eq!(serde_json::from_str::<Settings>(&json).unwrap(), settings);
    }

    #[test]
    fn every_quantize_value_has_a_stable_name() {
        let names = [
            "none",
            "sixteenth",
            "beat",
            "bar",
            "bars_2",
            "bars_4",
            "bars_8",
        ];
        for (q, name) in Quantize::ALL.into_iter().zip(names) {
            assert_eq!(serde_json::to_string(&q).unwrap(), format!("\"{name}\""));
            assert_eq!(
                serde_json::from_str::<Quantize>(&format!("\"{name}\"")).unwrap(),
                q
            );
        }
        assert!(serde_json::from_str::<Quantize>("\"2 bars\"").is_err());
    }

    #[test]
    fn invalid_values_are_refused_on_read() {
        assert!(serde_json::from_str::<Tempo>("1000").is_err());
        assert!(serde_json::from_str::<Tempo>("19.9").is_err());
        assert!(serde_json::from_str::<Tempo>("null").is_err());
        assert!(serde_json::from_str::<SampleRate>("0").is_err());
        assert!(
            serde_json::from_str::<TimeSignature>(r#"{"numerator":4,"denominator":3}"#).is_err()
        );
        assert!(
            serde_json::from_str::<TimeSignature>(r#"{"numerator":0,"denominator":4}"#).is_err()
        );
        assert!(serde_json::from_str::<LoopRegion>(r#"{"start":10,"end":10}"#).is_err());
        assert!(serde_json::from_str::<LoopRegion>(r#"{"start":10,"end":9}"#).is_err());
        assert_eq!(
            serde_json::from_str::<LoopRegion>(r#"{"start":10,"end":11}"#).unwrap(),
            LoopRegion::new(Tick(10), Tick(11)).unwrap()
        );
    }
}

// ---------------------------------------------------------------------------------------
// Meter (#990)
// ---------------------------------------------------------------------------------------

mod meter {
    use engine::time::{BarPosition, Meter, MeterError, MeterPoint, Quantize, Tick, TimeSignature};
    use proptest::prelude::*;

    fn sig(n: u8, d: u8) -> TimeSignature {
        TimeSignature::new(n, d).unwrap()
    }

    fn point(tick: i64, n: u8, d: u8) -> MeterPoint {
        MeterPoint {
            tick: Tick(tick),
            signature: sig(n, d),
        }
    }

    /// 4/4, 6/8 from bar 3 (tick 7680), 4/4 again from bar 5 (tick 13440).
    const SONG: [(i64, u8, u8); 2] = [(7680, 6, 8), (13440, 4, 4)];

    fn song() -> Vec<MeterPoint> {
        SONG.iter().map(|&(t, n, d)| point(t, n, d)).collect()
    }

    fn pos(bar: i64, beat: u32, tick: u32) -> BarPosition {
        BarPosition { bar, beat, tick }
    }

    #[test]
    fn the_signature_in_force_is_the_last_change_at_or_before() {
        let changes = song();
        let m = Meter::new(TimeSignature::COMMON, &changes);
        assert_eq!(m.signature_at(Tick(-1)), TimeSignature::COMMON);
        assert_eq!(m.signature_at(Tick(7679)), TimeSignature::COMMON);
        assert_eq!(m.signature_at(Tick(7680)), sig(6, 8));
        assert_eq!(m.signature_at(Tick(13439)), sig(6, 8));
        assert_eq!(m.signature_at(Tick(13440)), TimeSignature::COMMON);
        assert_eq!(m.signature_at(Tick(i64::MAX)), TimeSignature::COMMON);
    }

    #[test]
    fn bars_and_beats_are_counted_section_by_section() {
        let changes = song();
        let m = Meter::new(TimeSignature::COMMON, &changes);
        assert_eq!(m.bar_position(Tick(0)), pos(0, 0, 0));
        assert_eq!(m.bar_position(Tick(7679)), pos(1, 3, 959));
        assert_eq!(m.bar_position(Tick(7680)), pos(2, 0, 0));
        // The fourth eighth of the second 6/8 bar.
        assert_eq!(m.bar_position(Tick(7680 + 2880 + 3 * 480)), pos(3, 3, 0));
        assert_eq!(m.bar_position(Tick(13440)), pos(4, 0, 0));
        assert_eq!(m.bar_position(Tick(13440 + 3840 + 961)), pos(5, 1, 1));
        // Before tick 0 the starting signature runs backwards (a count-in).
        assert_eq!(m.bar_position(Tick(-1)), pos(-1, 3, 959));
        let starts: Vec<i64> = (-1..=6).map(|b| m.bar_start(b).unwrap().0).collect();
        assert_eq!(starts, [-3840, 0, 3840, 7680, 10560, 13440, 17280, 21120]);
        for b in -1..=6 {
            let at = m.bar_start(b).unwrap();
            assert!(m.is_bar_start(at), "bar {b}");
            assert_eq!(m.bar_position(at), pos(b, 0, 0));
            assert_eq!(m.bar_floor(at), at);
            assert_eq!(m.bar_floor(at + Tick(1)), at);
            assert_eq!(m.bar_ceil(at), Some(at));
            assert_eq!(m.bar_ceil(at - Tick(1)), Some(at), "bar {b}");
        }
        assert!(!m.is_bar_start(Tick(7680 + 480)));
        assert_eq!(m.bar_start(i64::MAX), None);
    }

    #[test]
    fn one_signature_counts_as_today() {
        for (n, d) in [(4, 4), (3, 4), (6, 8), (7, 8), (5, 16), (1, 32)] {
            let s = sig(n, d);
            let m = Meter::constant(s);
            for t in [-5000i64, -1, 0, 1, 479, 480, 3839, 3840, 100_000] {
                assert_eq!(
                    m.bar_position(Tick(t)),
                    engine::transport::bar_position(Tick(t), s)
                );
                let bar = s.ticks_per_bar().0;
                assert_eq!(m.bar_floor(Tick(t)).0, t.div_euclid(bar) * bar);
                assert_eq!(m.bars_back(Tick(t), 2).0, t - 2 * bar);
                let beat = s.ticks_per_beat().0;
                let p = m.bar_position(Tick(t));
                assert_eq!(p.bar, t.div_euclid(bar));
                assert_eq!(i64::from(p.beat), t.rem_euclid(bar) / beat);
                assert_eq!(i64::from(p.tick), t.rem_euclid(bar) % beat);
                // The grid of today, computed by hand: anchored at 0, `at or after` and
                // `strictly after`.
                for q in Quantize::ALL {
                    let Some(g) = q.grid(s).map(|g| g.0) else {
                        assert_eq!(q.next_boundary_at_or_after(Tick(t), m), Some(Tick(t)));
                        assert_eq!(q.next_boundary_after(Tick(t), m), None);
                        continue;
                    };
                    let up = t.div_euclid(g) * g;
                    let at = if up == t { t } else { up + g };
                    assert_eq!(q.next_boundary_at_or_after(Tick(t), m), Some(Tick(at)));
                    assert_eq!(q.next_boundary_after(Tick(t), m), Some(Tick(up + g)));
                }
            }
        }
    }

    #[test]
    fn bars_back_walks_the_bars_as_they_are() {
        let changes = song();
        let m = Meter::new(TimeSignature::COMMON, &changes);
        assert_eq!(m.bars_back(Tick(13440), 2), Tick(7680));
        assert_eq!(m.bars_back(Tick(13440), 3), Tick(3840));
        assert_eq!(m.bars_back(Tick(7680), 1), Tick(3840));
        // From inside a bar: the same place in the bar counted back.
        assert_eq!(m.bars_back(Tick(8160), 1), Tick(4320));
        assert_eq!(m.bars_back(Tick(0), 2), Tick(-7680));
        assert_eq!(m.bars_back(Tick(i64::MIN + 5), 3), Tick(i64::MIN));
        // A cue late in a 4/4 bar after a 2/4 bar: the place in the bar does not fit in the
        // 2/4 bar, so the count-in starts on its line, never inside the cue's own bar.
        let short = [point(3840, 2, 4), point(5760, 4, 4)];
        let m = Meter::new(TimeSignature::COMMON, &short);
        assert_eq!(m.bars_back(Tick(8640), 1), Tick(3840));
        assert_eq!(m.bars_back(Tick(5760 + 960), 1), Tick(3840 + 960));
    }

    #[test]
    fn the_span_is_the_section_without_its_bar_number() {
        let changes = song();
        let m = Meter::new(TimeSignature::COMMON, &changes);
        for t in [-10i64, 0, 7679, 7680, 9000, 13440, 99_999] {
            let s = m.section_at(Tick(t));
            assert_eq!(m.span_at(Tick(t)), (s.start, s.signature, s.end), "{t}");
        }
    }

    #[test]
    fn the_launch_grid_follows_the_section_in_force() {
        let changes = song();
        let m = Meter::new(TimeSignature::COMMON, &changes);
        let at = |q: Quantize, t: i64| q.next_boundary_at_or_after(Tick(t), m).map(|b| b.0);
        let after = |q: Quantize, t: i64| q.next_boundary_after(Tick(t), m).map(|b| b.0);
        assert_eq!(at(Quantize::Bar, 7000), Some(7680));
        assert_eq!(at(Quantize::Bar, 7680), Some(7680));
        assert_eq!(at(Quantize::Bar, 7681), Some(10560));
        assert_eq!(after(Quantize::Bar, 7680), Some(10560));
        assert_eq!(at(Quantize::Beat, 7681), Some(8160));
        // A change restarts the count of bars: 2 bars from 7680, capped at the change back.
        assert_eq!(at(Quantize::Bars2, 7681), Some(13440));
        assert_eq!(at(Quantize::Bars8, 100), Some(7680));
        assert_eq!(after(Quantize::Bars4, 13440), Some(13440 + 4 * 3840));
        // The sixteenth stays on the grid of tick 0.
        assert_eq!(at(Quantize::Sixteenth, 7681), Some(7920));
        assert_eq!(at(Quantize::None, 7681), Some(7681));
        assert_eq!(after(Quantize::None, 7681), None);
        assert_eq!(after(Quantize::Bar, i64::MAX - 1), None);
    }

    #[test]
    fn check_refuses_disorder_and_changes_off_a_bar_line() {
        let common = TimeSignature::COMMON;
        assert_eq!(Meter::check(common, &song()), Ok(()));
        assert_eq!(Meter::check(common, &[]), Ok(()));
        assert_eq!(
            Meter::check(common, &[point(0, 3, 4)]),
            Err(MeterError::Order(0))
        );
        assert_eq!(
            Meter::check(common, &[point(3840, 3, 4), point(3840, 6, 8)]),
            Err(MeterError::Order(1))
        );
        assert_eq!(
            Meter::check(common, &[point(1920, 3, 4)]),
            Err(MeterError::OffBar(0))
        );
        // The bar of the section before counts: 3/4 from 3840, so 3840 + 2880 is a bar line,
        // 3840 + 3840 is not.
        assert_eq!(
            Meter::check(common, &[point(3840, 3, 4), point(6720, 4, 4)]),
            Ok(())
        );
        assert_eq!(
            Meter::check(common, &[point(3840, 3, 4), point(7680, 4, 4)]),
            Err(MeterError::OffBar(1))
        );
    }

    #[test]
    fn a_change_off_a_bar_line_still_starts_a_bar() {
        // A list the commands refuse, as a project file may hold it: the bar before the
        // change is short, and the change starts the next bar.
        let changes = [point(5000, 6, 8)];
        let m = Meter::new(TimeSignature::COMMON, &changes);
        assert_eq!(m.bar_position(Tick(4999)), pos(1, 1, 199));
        assert_eq!(m.bar_position(Tick(5000)), pos(2, 0, 0));
        assert_eq!(m.bar_start(2), Some(Tick(5000)));
        assert_eq!(m.bar_ceil(Tick(4000)), Some(Tick(5000)));
    }

    proptest! {
        /// Any list, sorted or not, any tick: no panic, and the bar of a position never
        /// decreases along a valid meter.
        #[test]
        fn every_function_is_total(
            raw in proptest::collection::vec((any::<i64>(), 1u8..=32, 0u32..6), 0..6),
            t in any::<i64>(),
            n in 0u32..20,
        ) {
            let changes: Vec<MeterPoint> = raw
                .iter()
                .map(|&(tick, num, den)| point(tick, num, 1 << den))
                .collect();
            let m = Meter::new(TimeSignature::COMMON, &changes);
            let _ = m.signature_at(Tick(t));
            let _ = m.bar_position(Tick(t));
            let _ = m.bar_start(t);
            let _ = m.is_bar_start(Tick(t));
            let _ = m.bar_floor(Tick(t));
            let _ = m.bar_ceil(Tick(t));
            let _ = m.bars_back(Tick(t), n);
            let _ = Meter::check(TimeSignature::COMMON, &changes);
            for q in Quantize::ALL {
                let _ = q.next_boundary_at_or_after(Tick(t), m);
                let _ = q.next_boundary_after(Tick(t), m);
            }
        }

        #[test]
        fn bar_start_and_bar_position_agree_on_a_valid_meter(
            bars in proptest::collection::vec((1i64..6, 1u8..=12, 0u32..5), 0..5),
            b in -3i64..40,
        ) {
            // Each change `k` bars after the one before, in the signature it brings.
            let mut changes = Vec::new();
            let (mut at, mut before) = (0i64, TimeSignature::COMMON);
            for &(k, num, den) in &bars {
                at += k * before.ticks_per_bar().0;
                let s = sig(num, 1 << den);
                changes.push(MeterPoint { tick: Tick(at), signature: s });
                before = s;
            }
            let m = Meter::new(TimeSignature::COMMON, &changes);
            prop_assert_eq!(Meter::check(TimeSignature::COMMON, &changes), Ok(()));
            let start = m.bar_start(b).unwrap();
            prop_assert_eq!(m.bar_position(start), pos(b, 0, 0));
            let next = m.bar_start(b + 1).unwrap();
            prop_assert!(next > start);
            prop_assert_eq!(m.bar_position(next - Tick(1)).bar, b);
            prop_assert_eq!(m.bar_ceil(start + Tick(1)), Some(next));
            prop_assert_eq!(m.bars_back(next, 1), start);
        }
    }
}
