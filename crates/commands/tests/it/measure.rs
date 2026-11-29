//! `project.measure_audio` (#1005): the host renders the range (twice with `without`) and
//! stages the readings; the command checks them against the project and answers. The render
//! itself is measured on known signals in `crates/test-support/tests/it/measure.rs`.

use commands::levels::{MAX_ANALYZE_SECS, MeasureReading, MeasureStage, MeasuredMix, MeterReading};
use commands::testing::{check_refusal, context};
use commands::{Command, CommandError, Output, project};

use crate::arrangement_examples;

fn reading(peak: f32, rms: f32) -> MeterReading {
    MeterReading {
        peak_l: peak,
        peak_r: peak,
        rms_l: rms,
        rms_r: rms,
    }
}

fn measure(from_bar: u32, to_bar: u32, without: Vec<::project::TrackId>) -> Command {
    Command::Project(project::Command::MeasureAudio {
        from_bar,
        to_bar,
        without,
    })
}

fn measured(master: MeterReading, silenced: u64, reduction: f64) -> MeasureReading {
    MeasureReading {
        master,
        silenced_frames: silenced,
        reduction,
    }
}

/// What a host stages after rendering bars `from..=to`, muting `without` in a second render.
pub fn stage(
    state: &commands::State,
    from: u32,
    to: u32,
    without: &[::project::TrackId],
) -> MeasureStage {
    let (plan, muted) = commands::export::measure_plan(&state.project, from, to, without).unwrap();
    MeasureStage {
        start_tick: plan.start_tick,
        end_tick: plan.end_tick,
        slots: commands::export::track_slots(&state.project, &state.session),
        without_mix: (!muted.is_empty()).then(|| measured(reading(0.25, 0.125), 0, 0.0)),
        without: muted,
        mix: measured(reading(1.0, 0.5), 2, 0.5),
    }
}

type Answer = (
    MeasuredMix,
    Vec<::project::TrackId>,
    Option<MeasuredMix>,
    Option<f64>,
);

fn answer(out: Output) -> Answer {
    let Output::Project(project::Output::MeasureAudio {
        mix,
        without,
        without_mix,
        rms_gap_db,
        ..
    }) = out
    else {
        panic!("{out:?}")
    };
    (mix, without, without_mix, rms_gap_db)
}

#[test]
fn a_measure_answers_the_staged_levels_in_db_and_changes_nothing() {
    let f = arrangement_examples::fx();
    let mut state = f.state.clone();
    let before = state.clone();
    let mut ctx = context();
    ctx.measure = Some(stage(&state, 1, 2, &[]));
    let out = measure(1, 2, vec![]).apply(&mut state, &mut ctx).unwrap();
    assert_eq!(
        state, before,
        "the project, the session and the history are unchanged"
    );
    assert!(out.events.is_empty() && out.control.is_empty());
    assert!(matches!(out.undo, commands::Undo::None));
    let Output::Project(project::Output::MeasureAudio {
        start_tick,
        end_tick,
        duration_secs,
        ..
    }) = &out.output
    else {
        panic!()
    };
    let bar = state.project.time_signature().ticks_per_bar().0;
    assert_eq!((start_tick.0, end_tick.0), (0, 2 * bar));
    assert!((duration_secs - 4.0).abs() < 1e-9, "{duration_secs}");
    let (mix, without, without_mix, gap) = answer(out.output);
    assert_eq!(mix.peak_db, Some(0.0));
    assert!((mix.rms_db.unwrap() - 20.0 * 0.5f64.log10()).abs() < 1e-9);
    assert_eq!(mix.silenced_frames, 2);
    assert!((mix.limiter_reduction_db - 6.0206).abs() < 1e-3);
    assert!(without.is_empty());
    assert_eq!((without_mix, gap), (None, None));
    // Taken: a second call without a new render is refused, and changes nothing either.
    assert!(matches!(
        measure(1, 2, vec![]).apply(&mut state, &mut ctx),
        Err(CommandError::Invalid { .. })
    ));
    assert_eq!(state, before);
}

#[test]
fn a_measure_without_tracks_gives_the_second_render_and_the_rms_gap() {
    let f = arrangement_examples::fx();
    let mut state = f.state.clone();
    let before = state.clone();
    // Both tracks, the audio one first and listed twice: the answer names each once, in
    // display order.
    let asked = vec![
        f.audio_track.clone(),
        f.track.clone(),
        f.audio_track.clone(),
    ];
    let mut ctx = context();
    // The page stages the list as the agent sent it; the command reads it as the jobs did.
    let mut staged = stage(&state, 1, 2, &asked);
    staged.without = asked.clone();
    ctx.measure = Some(staged);
    let out = measure(1, 2, asked).apply(&mut state, &mut ctx).unwrap();
    assert_eq!(state, before);
    let (mix, without, without_mix, gap) = answer(out.output);
    let order: Vec<_> = state
        .project
        .tracks_in_order()
        .into_iter()
        .map(|(id, _)| id.clone())
        .filter(|id| *id == f.track || *id == f.audio_track)
        .collect();
    assert_eq!(order.len(), 2);
    assert_eq!(without, order);
    let without_mix = without_mix.unwrap();
    assert!((without_mix.peak_db.unwrap() - 20.0 * 0.25f64.log10()).abs() < 1e-9);
    assert_eq!(without_mix.limiter_reduction_db, 0.0);
    // 0.5 against 0.125 RMS: 12.04 dB.
    let expected = mix.rms_db.unwrap() - without_mix.rms_db.unwrap();
    assert!((gap.unwrap() - expected).abs() < 1e-12);
    assert!((gap.unwrap() - 20.0 * 4f64.log10()).abs() < 1e-9);
}

#[test]
fn a_silent_second_render_has_no_gap() {
    let f = arrangement_examples::fx();
    let mut state = f.state.clone();
    let mut ctx = context();
    let mut staged = stage(&state, 1, 1, std::slice::from_ref(&f.track));
    staged.without_mix = Some(measured(MeterReading::default(), 0, 0.0));
    ctx.measure = Some(staged);
    let out = measure(1, 1, vec![f.track.clone()])
        .apply(&mut state, &mut ctx)
        .unwrap();
    let (_, _, without_mix, gap) = answer(out.output);
    assert_eq!(without_mix.unwrap().rms_db, None);
    assert_eq!(gap, None);
}

#[test]
fn a_bad_range_an_unknown_track_or_an_empty_arrangement_is_refused_before_any_render() {
    let f = arrangement_examples::fx();
    let state = f.state.clone();
    // Nothing staged: the refusals come from the project alone, as the page's job builder
    // gives them before it renders.
    let ctx = context();
    for (from, to, field) in [(3, 2, "to_bar"), (0, 1, "from_bar"), (900, 901, "from_bar")] {
        match check_refusal(&measure(from, to, vec![]), &state, &ctx).unwrap() {
            CommandError::Invalid {
                field: got,
                message,
            } => {
                assert_eq!(got, field, "{from}..{to}: {message}");
                assert!(!message.contains("export"), "{message}");
            }
            other => panic!("{from} {to}: {other:?}"),
        }
        assert!(commands::export::measure_plan(&state.project, from, to, &[]).is_err());
    }
    let mut ids = ::project::IdGenerator::new(1, 7);
    let gone = ::project::TrackId::generate(&mut ids);
    match check_refusal(&measure(1, 2, vec![gone.clone()]), &state, &ctx).unwrap() {
        CommandError::NotFound { entity, id } => {
            assert_eq!((entity.as_str(), id), ("track", gone.to_string()))
        }
        other => panic!("{other:?}"),
    }
    let mut empty = state.clone();
    for track in empty.project.tracks.values_mut() {
        track.placements.clear();
    }
    match check_refusal(&measure(1, 1, vec![]), &empty, &ctx).unwrap() {
        CommandError::Invalid { message, .. } => assert_eq!(
            message,
            "the arrangement is empty: there is nothing to measure"
        ),
        other => panic!("{other:?}"),
    }
}

#[test]
fn the_bound_is_ten_minutes_rendered_so_five_with_a_second_render() {
    let f = arrangement_examples::fx();
    let mut state = f.state.clone();
    // At 120 BPM in 4/4 a bar is 2 s.
    let bar = state.project.time_signature().ticks_per_bar().0;
    let track = state.project.tracks.get_mut(&f.track).unwrap();
    let placement = track.placements.get_mut(&f.a).unwrap();
    placement.span = ::project::Span::Ticks {
        length: ::project::Tick(bar * 1000),
        offset: ::project::Tick(0),
    };
    let ctx = context();
    let limit = |command: Command| match check_refusal(&command, &state, &ctx).unwrap() {
        CommandError::Limit { entity, max } => {
            assert_eq!(entity, "analyze seconds");
            max
        }
        other => panic!("{other:?}"),
    };
    let lead = || vec![f.track.clone()];
    // 300 bars are 600 s: measured alone, refused with a second render; 150 likewise.
    assert!(commands::export::measure_plan(&state.project, 1, 300, &[]).is_ok());
    assert_eq!(limit(measure(1, 301, vec![])), MAX_ANALYZE_SECS);
    assert!(commands::export::measure_plan(&state.project, 1, 150, &lead()).is_ok());
    assert_eq!(limit(measure(1, 151, lead())), MAX_ANALYZE_SECS / 2);
    // Past the export's own bound (1800 s), the measure's refusal still.
    assert_eq!(limit(measure(1, 950, vec![])), MAX_ANALYZE_SECS);
}

#[test]
fn a_measure_of_another_render_than_the_one_asked_is_refused() {
    let f = arrangement_examples::fx();
    let state = f.state.clone();
    let lead = vec![f.track.clone()];
    let with = |edit: &dyn Fn(&mut MeasureStage), command: Command| {
        let mut staged = stage(&state, 1, 2, &lead);
        edit(&mut staged);
        let mut ctx = context();
        ctx.measure = Some(staged);
        check_refusal(&command, &state, &ctx).unwrap()
    };
    let stale = |e: CommandError| {
        assert!(
            matches!(e, CommandError::Invalid { ref field, .. } if field == "render"),
            "{e:?}"
        )
    };
    // Another range.
    stale(with(&|_| {}, measure(1, 1, lead.clone())));
    // Other tracks in the render's slots.
    stale(with(&|s| s.slots.reverse(), measure(1, 2, lead.clone())));
    stale(with(
        &|s| s.slots.pop().map(drop).unwrap_or(()),
        measure(1, 2, lead.clone()),
    ));
    // Another track muted, none muted, or the second reading missing.
    stale(with(
        &|s| s.without = vec![f.audio_track.clone()],
        measure(1, 2, lead.clone()),
    ));
    stale(with(&|_| {}, measure(1, 2, vec![])));
    stale(with(&|s| s.without_mix = None, measure(1, 2, lead.clone())));
    // A second reading where none was asked for.
    let mut staged = stage(&state, 1, 2, &[]);
    staged.without_mix = Some(staged.mix);
    let mut ctx = context();
    ctx.measure = Some(staged);
    stale(check_refusal(&measure(1, 2, vec![]), &state, &ctx).unwrap());
}
