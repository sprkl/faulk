//! The time-signature changes the audio side reads (#990): a sorted table of
//! [`MeterPoint`]s, a fixed size, built off the audio path (`prepare`) and swapped in whole by
//! `apply` (`RtMsg::SetSignatureChanges`). The audio side reads it through a
//! [`Meter`] view (the starting signature is the transport's): binary searches and walks over
//! at most [`MAX_SIGNATURE_CHANGES`] entries, no allocation, no lock, no panic.

use crate::msg::limits;
use crate::time::{Meter, MeterPoint, Tick, TimeSignature};

/// Most changes the table holds: the project's limit, enforced before a message is sent.
pub const MAX_SIGNATURE_CHANGES: usize = limits::MAX_SIGNATURE_CHANGES as usize;

/// The time-signature changes of the project, by tick (module doc).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SignatureTable {
    len: usize,
    points: [MeterPoint; MAX_SIGNATURE_CHANGES],
}

impl SignatureTable {
    /// A table of these changes, or `None` when they are not strictly increasing, not after
    /// tick 0, or more than [`MAX_SIGNATURE_CHANGES`]: the searches need the order, so a
    /// table that does not hold it is never built. Whether each change stands on a bar line
    /// is the project's rule; the audio side counts from each change whatever the bar before.
    pub fn new(changes: &[(Tick, TimeSignature)]) -> Option<Self> {
        if changes.len() > MAX_SIGNATURE_CHANGES {
            return None;
        }
        let mut table = SignatureTable {
            len: changes.len(),
            points: [MeterPoint {
                tick: Tick::ZERO,
                signature: TimeSignature::COMMON,
            }; MAX_SIGNATURE_CHANGES],
        };
        let mut previous = 0i64;
        for (i, &(tick, signature)) in changes.iter().enumerate() {
            if tick.0 <= previous {
                return None;
            }
            previous = tick.0;
            table.points[i] = MeterPoint { tick, signature };
        }
        Some(table)
    }

    /// Changes in the table.
    pub fn len(&self) -> usize {
        self.len
    }

    pub fn is_empty(&self) -> bool {
        self.len == 0
    }

    /// The changes, in tick order.
    pub fn changes(&self) -> &[MeterPoint] {
        &self.points[..self.len]
    }

    /// The meter of `start` (the transport's signature) and these changes.
    pub fn meter(&self, start: TimeSignature) -> Meter<'_> {
        Meter::new(start, self.changes())
    }
}
