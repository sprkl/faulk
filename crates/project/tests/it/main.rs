//! One integration-test binary for the crate (#599): every former `tests/<name>.rs` is the module `<name>`.

mod common;

mod folder;
mod folder_docs;
mod folder_errors;
mod folder_load;
mod folder_reference;
mod key_changes;
mod load_bench;
mod markers;
mod master_automation;
mod master_chain;
mod midi_effect_format;
mod migrate_v2;
mod migrate_v3;
mod model;
mod placement_fades;
mod presets;
mod properties;
mod scale;
mod scale_degrees;
mod signature_changes;

// The load bench's modules (compiled by `load_bench`) name `crate::synth`, as in the bench.
use load_bench::synth;
