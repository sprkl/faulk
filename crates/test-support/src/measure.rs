//! `project.measure_audio` (#1005) as a host runs it: the jobs the project gives
//! ([`commands::export::measure_plan`], [`commands::export::job_muting`]), each rendered
//! offline (natively or through the WASM module, [`crate::export`]), the readings staged in
//! the context, then the command, which answers. The page's export Worker does the same in
//! both modes (`web/src/lib/stores/dispatcher.ts`).

use ::project::TrackId;
use commands::export::{ExportJob, ExportRegion, ExportSettings, job_muting, measure_plan};
use commands::levels::{MeasureReading, MeasureStage, MeterReading};
use commands::{Command, CommandError, Output, State};

use crate::export::{Exported, export_job_native, export_job_wasm};
use crate::render::Disk;

/// Which engine renders the jobs.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Target {
    Native,
    Wasm,
}

/// The jobs of a measure: the range as it plays, then with the tracks of `without` muted
/// (`None` when it is empty). The refusal of the plan otherwise.
pub fn measure_jobs(
    state: &State,
    from_bar: u32,
    to_bar: u32,
    without: &[TrackId],
) -> Result<(ExportJob, Option<ExportJob>), CommandError> {
    let (plan, muted) = measure_plan(&state.project, from_bar, to_bar, without)?;
    let settings = ExportSettings {
        region: ExportRegion::Bars,
        ..plan.settings
    };
    let job = |muted: &[TrackId]| {
        job_muting(&state.project, &state.session, settings, muted).expect("the job is prepared")
    };
    let second = (!muted.is_empty()).then(|| job(&muted));
    Ok((job(&[]), second))
}

/// What a render measured of the output, as the page stages it.
pub fn reading_of(exported: &Exported) -> MeasureReading {
    let master = exported
        .levels
        .len()
        .checked_sub(4)
        .map_or(MeterReading::default(), |at| MeterReading {
            peak_l: exported.levels[at],
            peak_r: exported.levels[at + 1],
            rms_l: exported.levels[at + 2],
            rms_r: exported.levels[at + 3],
        });
    MeasureReading {
        master,
        silenced_frames: exported.silenced,
        reduction: f64::from(exported.reduction),
    }
}

/// A finished measure: the command's answer and the renders it came from.
pub struct Measured {
    pub output: Output,
    pub mix: Exported,
    pub without_mix: Option<Exported>,
}

/// Runs `project.measure_audio` on `state` as a host does, its renders on `target` with the
/// audio files of `disk`; `state` itself is left as it is (the command runs on a copy, which
/// the test compares). Panics on a refusal.
pub fn measure(
    state: &State,
    from_bar: u32,
    to_bar: u32,
    without: &[TrackId],
    disk: &Disk,
    target: Target,
) -> Measured {
    let (job, second) =
        measure_jobs(state, from_bar, to_bar, without).expect("the measure is planned");
    let render = |job: &ExportJob| match target {
        Target::Native => export_job_native(job, disk),
        Target::Wasm => export_job_wasm(job, disk),
    };
    let mix = render(&job);
    let without_mix = second.as_ref().map(render);
    let (_, muted) = measure_plan(&state.project, from_bar, to_bar, without).expect("planned");
    let mut ctx = commands::Context::new(
        commands::Author::User,
        project::IdGenerator::new(1_700_000_000_000, 1),
    );
    ctx.measure = Some(MeasureStage {
        start_tick: job.plan.start_tick,
        end_tick: job.plan.end_tick,
        slots: job.tracks.clone(),
        without: muted,
        mix: reading_of(&mix),
        without_mix: without_mix.as_ref().map(reading_of),
    });
    let mut after = state.clone();
    let outcome = Command::Project(commands::project::Command::MeasureAudio {
        from_bar,
        to_bar,
        without: without.to_vec(),
    })
    .apply(&mut after, &mut ctx)
    .expect("the measure answers");
    assert_eq!(
        &after, state,
        "the measure changed the project, the session or the history"
    );
    Measured {
        output: outcome.output,
        mix,
        without_mix,
    }
}
